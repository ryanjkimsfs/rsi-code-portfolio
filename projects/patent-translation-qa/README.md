# Korean–English patent translation review

These tools match source paragraphs to their translations, flag passages for review and export findings to a spreadsheet. The three directories support different review workflows.

| Workflow | Starting point |
| --- | --- |
| Compare two documents | [Paragraph alignment and Streamlit interface](paragraph-comparison) |
| Review a batch and export a workbook | [Batch QA](batch-qa/patent_qa.py) and [dependencies](batch-qa/requirements.txt) |
| Compare model judgments or back-translations | [Experimental reviewers](qa-variants) |

Use authorized inputs and supply credentials at runtime. Select a model available in your account before using a hosted provider. Keep confidential documents and generated reports outside this repository.
