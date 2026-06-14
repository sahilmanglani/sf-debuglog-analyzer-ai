# summary

Analyze a Salesforce debug log using Gemini AI.

# description

Retrieves a Salesforce debug log (either the latest log or by a specified log ID) from the target org, filters the log to retain only crucial lines (EXCEPTION, FATAL_ERROR, USER_DEBUG, CODE_UNIT), and sends it to the Gemini API for a concise and actionable explanation of code breakage.

# flags.target-org.summary

The target org username or alias.

# flags.id.summary

The ID of the specific ApexLog to retrieve and analyze.

# flags.latest.summary

Retrieve the latest generated ApexLog for analysis.

# examples

- Retrieve and analyze the latest debug log in the default/specified org:

  <%= config.bin %> <%= command.id %> --latest --target-org my-org-alias

- Retrieve and analyze a specific debug log by its ID:

  <%= config.bin %> <%= command.id %> --id 07Lxxxxxxxxxxxx --target-org my-org-alias
