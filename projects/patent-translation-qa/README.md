# Patent translation QA — source only

Python tools for Korean/English paragraph alignment, translation review, back-translation checks, cross-provider review, and spreadsheet output. Multiple experimental versions are preserved in separate folders rather than claiming they form one validated release.

## Contents

- `paragraph-comparison/`: document alignment with optional API review and Streamlit interface. Prefer the API Key Input version, which accepts runtime credentials.
- `batch-qa/`: batch review and spreadsheet generation; dependency list retained.
- `qa-variants/`: translation-QA, cross-checking and translation experiment variants. See each script's docstring and command-line parser.

## Data and credentials

No patent documents, client data, prompt documents, reports, spreadsheets, API credentials, or execution outputs are included. Any embedded API-key assignment in the published copies was cleared. Configure credentials through environment variables or the documented runtime input. Inputs referenced by scripts must be provided separately with permission. Review provider data-handling terms before sending any document to an external API.

Model identifiers are preserved from the original experiments and may not be available in your account. Select an available model before running. Dependencies vary by script and can include python-docx, openpyxl, pandas, streamlit, openai, anthropic, google-genai, and requests. Imports/CLI help are the source of truth.

Validation: Python syntax checked only. No client documents were processed and no paid API calls were made during packaging. This is software for review assistance, not a claim of legal validation or error-free translation.
