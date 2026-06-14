/*
 * Copyright 2026, Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { SfCommand, Flags } from '@salesforce/sf-plugins-core';
import { Connection, Messages, Org } from '@salesforce/core';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-plugin-debuglog-ai', 'debuglog.analyze');

export type DebugLogAnalyzeResult = {
  logId: string;
  explanation: string;
};

type ApexLogRecord = {
  Id: string;
  LogUserId: string;
  Operation: string;
  Status: string;
  Application: string;
  Location: string;
  StartTime: string;
  LogLength: number;
};

type GeminiPart = {
  text: string;
};

type GeminiContent = {
  parts: GeminiPart[];
};

type GeminiRequest = {
  contents: GeminiContent[];
  systemInstruction?: {
    parts: GeminiPart[];
  };
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
};

export default class Analyze extends SfCommand<DebugLogAnalyzeResult> {
  public static readonly summary = messages.getMessage('summary');
  public static readonly description = messages.getMessage('description');
  public static readonly examples = messages.getMessages('examples');

  public static readonly flags = {
    'target-org': Flags.requiredOrg({
      summary: messages.getMessage('flags.target-org.summary'),
      char: 'o',
    }),
    id: Flags.string({
      char: 'i',
      summary: messages.getMessage('flags.id.summary'),
    }),
    latest: Flags.boolean({
      char: 'l',
      summary: messages.getMessage('flags.latest.summary'),
    }),
  };

  public async run(): Promise<DebugLogAnalyzeResult> {
    const { flags } = await this.parse(Analyze);

    this.validateInputs(flags.id, flags.latest);

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      this.error('Error: GEMINI_API_KEY environment variable is not set. Please set it to call the Gemini API.');
    }

    const org: Org = flags['target-org'];
    const conn = org.getConnection(undefined);

    const logRecord = await this.getLogRecord(conn, flags.latest, flags.id);
    const logBody = await this.fetchLogBody(conn, logRecord.Id);
    const cleanedLog = this.cleanLogBody(logBody);

    const explanation = await this.analyzeLogWithAI(apiKey, logRecord, cleanedLog);

    this.log('\n=== AI Log Analysis ===');
    this.log(explanation);
    this.log('=======================\n');

    return {
      logId: logRecord.Id,
      explanation,
    };
  }

  private validateInputs(id?: string, latest?: boolean): void {
    if (!id && !latest) {
      this.error('Error: You must specify either --id <logId> or --latest.');
    }
    if (id && latest) {
      this.error('Error: You cannot specify both --id <logId> and --latest.');
    }
  }

  private async getLogRecord(conn: Connection, latest?: boolean, id?: string): Promise<ApexLogRecord> {
    let queryStr = '';
    if (id) {
      queryStr = `SELECT Id, LogUserId, Operation, Status, Application, Location, StartTime, LogLength FROM ApexLog WHERE Id = '${id}'`;
    } else {
      queryStr = 'SELECT Id, LogUserId, Operation, Status, Application, Location, StartTime, LogLength FROM ApexLog ORDER BY StartTime DESC, LastModifiedDate DESC LIMIT 1';
    }

    this.spinner.start(latest ? 'Querying the latest debug log metadata' : `Querying debug log metadata for ID: ${id ?? ''}`);
    try {
      const queryResult = await conn.tooling.query<ApexLogRecord>(queryStr);
      if (!queryResult.records || queryResult.records.length === 0) {
        this.spinner.stop('failed');
        this.error(id ? `Debug log with ID ${id} not found.` : 'No debug logs found in the target org.');
      }
      const record = queryResult.records[0];
      this.spinner.stop(`retrieved log metadata for ID: ${record.Id}`);
      return record;
    } catch (err) {
      this.spinner.stop('failed');
      this.error(`Error querying ApexLog: ${(err as Error).message}`);
    }
  }

  private async fetchLogBody(conn: Connection, logId: string): Promise<string> {
    this.spinner.start(`Fetching raw log body for ID: ${logId}`);
    const apiVersion = conn.getApiVersion() || '60.0';

    try {
      const response = await conn.request({
        method: 'GET',
        url: `/services/data/v${apiVersion}/tooling/sobjects/ApexLog/${logId}/Body/`,
        headers: {
          Accept: 'text/plain, application/json',
        },
      });
      const logBody = typeof response === 'string' ? response : JSON.stringify(response);
      this.spinner.stop('fetched successfully');
      return logBody;
    } catch (toolingError) {
      // Fallback path
      try {
        const response = await conn.request({
          method: 'GET',
          url: `/services/data/v${apiVersion}/sobjects/ApexLog/${logId}/Body/`,
          headers: {
            Accept: 'text/plain, application/json',
          },
        });
        const logBody = typeof response === 'string' ? response : JSON.stringify(response);
        this.spinner.stop('fetched successfully (fallback path)');
        return logBody;
      } catch (err) {
        this.spinner.stop('failed');
        this.error(
          `Failed to fetch debug log body: ${(err as Error).message}. (Tooling API error: ${(toolingError as Error).message})`
        );
      }
    }
  }

  private cleanLogBody(logBody: string): string {
    if (!logBody || logBody.trim().length === 0) {
      this.error('The debug log body is empty.');
    }

    this.spinner.start('Filtering debug log lines');
    const lines = logBody.split(/\r?\n/);
    const filteredLines = lines.filter(
      (line) =>
        line.includes('EXCEPTION') ||
        line.includes('FATAL_ERROR') ||
        line.includes('USER_DEBUG') ||
        line.includes('CODE_UNIT') ||
        line.includes('LIMIT_USAGE') ||
        line.includes('CUMULATIVE_LIMIT') ||
        line.trim().startsWith('Number of ') ||
        line.trim().startsWith('Maximum ')
    );
    const cleanedLog = filteredLines.join('\n');
    this.spinner.stop(`reduced log size from ${lines.length} to ${filteredLines.length} lines`);

    if (cleanedLog.trim().length === 0) {
      this.warn(
        'Warning: After filtering, no lines containing EXCEPTION, FATAL_ERROR, USER_DEBUG, CODE_UNIT, or LIMITS were found. Sending empty/minimal log to AI.'
      );
    }
    return cleanedLog;
  }

  private async analyzeLogWithAI(apiKey: string, metadata: ApexLogRecord, cleanedLog: string): Promise<string> {
    this.spinner.start('Analyzing debug log with Gemini AI');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

    const metadataText = [
      'Debug Log Metadata:',
      `- Log ID: ${metadata.Id}`,
      `- Triggered By User ID: ${metadata.LogUserId}`,
      `- Start Time: ${metadata.StartTime}`,
      `- Operation: ${metadata.Operation}`,
      `- Status: ${metadata.Status}`,
      `- Client Application: ${metadata.Application}`,
      `- Location: ${metadata.Location}`,
      `- Raw Log Length: ${metadata.LogLength} bytes`,
    ].join('\n');

    const reqBody: GeminiRequest = {
      contents: [
        {
          parts: [
            {
              text: `${metadataText}\n\nCleaned debug log:\n\n${cleanedLog}`,
            },
          ],
        },
      ],
      systemInstruction: {
        parts: [
          {
            text:
              'You are an expert Salesforce Apex developer and architect.\n' +
              'Analyze the provided Apex debug log and its metadata. Identify exactly where the code is breaking, performance bottlenecks, or governor limit issues.\n\n' +
              'Be specific and structured in your response:\n' +
              '1. **Error Analysis**: Class name, line number, error type, and a clear description of why the error occurred.\n' +
              '2. **Governor Limit Status**: Check the limit usage section. Call out any limits that are close to being exceeded (e.g. >80% usage of CPU, heap, SOQL queries, or DML).\n' +
              '3. **Productivity & Optimization Recommendations**: Provide actionable suggestions to optimize the code (such as bulkifying SOQL/DML, avoiding queries in loops, or using asynchronous processing) to prevent future failures.\n\n' +
              'Keep the response clear, structured, and highly actionable.',
          },
        ],
      },
    };

    try {
      const apiResponse = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(reqBody),
      });

      if (!apiResponse.ok) {
        const errorText = await apiResponse.text();
        throw new Error(`Status ${apiResponse.status}: ${errorText}`);
      }

      const data = (await apiResponse.json()) as GeminiResponse;

      if (data.error) {
        throw new Error(data.error.message);
      }

      const explanation = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (!explanation) {
        throw new Error('No explanation returned from Gemini API.');
      }
      this.spinner.stop('analysis complete');
      return explanation;
    } catch (err) {
      this.spinner.stop('failed');
      this.error(`Gemini API call failed: ${(err as Error).message}`);
    }
  }
}
