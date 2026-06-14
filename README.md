# sf-plugin-debuglog-ai

A Salesforce CLI (`sf`) plugin that retrieves Apex debug logs, cleans them, and utilizes Gemini AI to analyze exceptions and governor limits, providing clear, concise, and actionable recommendations.

[![License](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](https://opensource.org/license/apache-2-0)

---

## Features

- **Retrieve Log by ID or Latest**: Analyze a specific debug log by its Salesforce 15/18-character ID or fetch the most recent log automatically from your target org.
- **Log Cleaning**: Intelligently cleans the raw debug log (reducing size by up to 98%) by filtering to crucial event lines: `EXCEPTION`, `FATAL_ERROR`, `USER_DEBUG`, `CODE_UNIT`, and governor limit usage events.
- **Apex Expert Analysis**: Leverages Google Gemini AI to locate exactly where your code broke (class name, line number, error type, and why).
- **Governor Limit Flags**: Explicitly identifies any governor limits (CPU, heap, SOQL, DML, etc.) that exceed **80%** of their total threshold.
- **Productivity & Optimization Tips**: Recommends best-practice suggestions (e.g. bulkifying DML/SOQL, avoiding loop queries, caching) to prevent similar issues.

---

## Installation

### Local Installation (During Development or from Source)

1. Clone this repository:
   ```bash
   git clone https://github.com/smanglani/sf-debuglog-analyzer-ai.git
   cd sf-debuglog-analyzer-ai
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build/Compile TypeScript:
   ```bash
   npm run build
   ```

4. Link the plugin to your Salesforce CLI:
   ```bash
   sf plugins link .
   ```

Once linked, the `sf debuglog analyze` command is available globally on your machine.

---

## Configuration

The plugin calls the Gemini API to analyze debug logs. You need a Gemini API Key from Google AI Studio.

Set the key as an environment variable in your terminal session:

### macOS / Linux (Temporary)
```bash
export GEMINI_API_KEY="your-api-key-here"
```

### macOS / Linux (Permanent)
Add the export line to your shell profile (e.g. `~/.zshrc`):
```bash
echo 'export GEMINI_API_KEY="your-api-key-here"' >> ~/.zshrc
source ~/.zshrc
```

---

## Usage

Ensure you are logged into your target Salesforce org (verify via `sf org list`).

### 1. Analyze the Latest Debug Log
Fetch and analyze the most recent debug log from your default org or a specified target org:
```bash
sf debuglog analyze --latest
```

Specify a custom target org alias or username:
```bash
sf debuglog analyze --latest --target-org my-sandbox-alias
```

### 2. Analyze a Specific Log by ID
Fetch and analyze a specific log using its 15 or 18-character Salesforce ID:
```bash
sf debuglog analyze --id 07Lxxxxxxxxxxxx --target-org my-sandbox-alias
```

### 3. Output as JSON
To integrate with other scripts, output the result as a structured JSON object:
```bash
sf debuglog analyze --latest --json
```

---

## CLI Help Reference

```
USAGE
  $ sf debuglog analyze -o <value> [--json] [--flags-dir <value>] [-i <value>] [-l]

FLAGS
  -i, --id=<value>          The ID of the specific ApexLog to retrieve and analyze.
  -l, --latest              Retrieve the latest generated ApexLog for analysis.
  -o, --target-org=<value>  (required) The target org username or alias.

GLOBAL FLAGS
  --flags-dir=<value>       Import flag values from a directory.
  --json                    Format output as JSON.
```
