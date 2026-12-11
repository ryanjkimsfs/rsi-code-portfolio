import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
import pandas as pd
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill
from docx import Document
from google import genai

# 1. Initialize API Client
# Ensure your GEMINI_API_KEY (or GOOGLE_API_KEY) environment variable is set to
# enable the AI back-translation / semantic QA. Without a key the script still
# runs and produces the aligned report plus all structural (numbering-integrity)
# findings; only the AI-generated cells are skipped.
API_KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
LLM_ENABLED = bool(API_KEY)
client = genai.Client(api_key=API_KEY) if LLM_ENABLED else None
MODEL_NAME = "gemini-flash-latest"
# Number of concurrent API requests. The calls are network-bound, so this is
# the main speed lever; lower it if you hit rate limits.
MAX_WORKERS = 24

# Matches a leading patent paragraph number such as [0001].
PARA_NUM_RE = re.compile(r"^\[(\d{4})\]")
# Claim markers: Korean 【청구항 N】 and English "N." (number then period).
CLAIM_KR_RE = re.compile(r"^【청구항\s*(\d+)】\s*(.*)")
CLAIM_EN_RE = re.compile(r"^(\d+)\.\s*(.*)")


def extract_text_from_docx(file_path):
    """Extracts paragraphs cleanly from a .docx file."""
    try:
        doc = Document(file_path)
        # Filter out empty lines/paragraphs
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        return paragraphs
    except Exception as e:
        print(f"Error reading {file_path}: {e}")
        sys.exit(1)


def parse_tail(lines):
    """
    Segments the post-specification lines (everything after the last numbered
    [dddd] paragraph) into keyed blocks: individual claims, the abstract, and an
    "OTHER" bucket for reference numerals / representative figure / drawings.

    Handles both Korean markers (【청구항 N】, 【요약】, 【대표도】, 【도면】) and
    English markers (N., ABSTRACT, REPRESENTATIVE FIGURE) so it can run over
    either document unchanged.
    """
    blocks = {}
    section = "OTHER"  # reference-numeral list appears before the claims header
    claim_key = None

    def append(key, text):
        if not text:
            return
        blocks[key] = (blocks[key] + "\n" + text) if key in blocks else text

    for ln in lines:
        stripped = ln.strip()
        up = stripped.upper()

        # --- Section switches (header lines are consumed, not stored) ---------
        if stripped.startswith("【청구범위】") or up in ("WE CLAIM", "WHAT IS CLAIMED IS:", "CLAIMS"):
            section, claim_key = "CLAIMS", None
            continue
        if stripped.startswith("【요약") or up == "ABSTRACT":
            section, claim_key = "ABSTRACT", None
            continue
        if (stripped.startswith("【대표도】") or stripped.startswith("【도면】")
                or up in ("REPRESENTATIVE FIGURE", "DRAWINGS")):
            section, claim_key = "OTHER", None
            continue

        # --- Content lines ----------------------------------------------------
        if section == "CLAIMS":
            m = CLAIM_KR_RE.match(stripped) or CLAIM_EN_RE.match(stripped)
            if m:
                claim_key = f"CLAIM-{int(m.group(1)):02d}"
                append(claim_key, m.group(2).strip())
            elif claim_key:
                append(claim_key, stripped)
            else:
                append("OTHER", stripped)
        elif section == "ABSTRACT":
            append("ABSTRACT", stripped)
        else:
            append("OTHER", stripped)

    return blocks


def build_numbered_blocks(paragraphs):
    """
    Groups a flat list of paragraphs into blocks keyed by alignment identity.

    - Numbered paragraphs are keyed by their 4-digit [dddd] number. Unnumbered
      section headers (【기술분야】 / TECHNICAL FIELD) attach as a prefix to the
      numbered paragraph that follows them.
    - Everything after the last numbered paragraph (claims, abstract, figures)
      is segmented by parse_tail() so claims align by claim number and the
      abstract aligns to the abstract.

    Returns:
        blocks: dict {key -> text}.
        duplicates: list of paragraph numbers that appeared more than once
                    (a numbering-integrity violation the prompt forbids).
    """
    blocks = {}
    duplicates = []
    pending = []  # unnumbered lines awaiting the next numbered paragraph

    for p in paragraphs:
        m = PARA_NUM_RE.match(p)
        if m:
            num = m.group(1)
            prefix = ("\n".join(pending) + "\n") if pending else ""
            pending = []
            if num in blocks:
                duplicates.append(num)
                blocks[num] += (
                    "\n\n[DUPLICATE PARAGRAPH NUMBER IN SOURCE DOCUMENT]\n"
                    + prefix + p
                )
            else:
                blocks[num] = prefix + p
        else:
            pending.append(p)

    # Everything trailing the final numbered paragraph is the claims/abstract/etc.
    if pending:
        for key, text in parse_tail(pending).items():
            blocks[key] = text

    return blocks, duplicates


def _sort_key(key):
    """Order: numbered paragraphs, then claims, then abstract, then other."""
    if key.isdigit():
        return (0, int(key))
    if key.startswith("CLAIM-"):
        return (1, int(key.split("-")[1]))
    return ({"ABSTRACT": 2, "OTHER": 3}.get(key, 9), 0)


def _label_for(key):
    if key.isdigit():
        return f"[{key}]"
    if key.startswith("CLAIM-"):
        return f"Claim {int(key.split('-')[1])}"
    if key == "ABSTRACT":
        return "Abstract"
    if key == "OTHER":
        return "Other (ref. numerals / figures)"
    return key


def analyze_patent_alignment(original_text, translated_text, translation_prompt):
    """
    Sends a paragraph pair to Gemini to back-translate and perform QA
    based strictly on the translation guidelines provided.
    """
    if not LLM_ENABLED:
        return "", "⚠ Semantic QA skipped — set GEMINI_API_KEY to enable AI back-translation and QA."

    qa_instruction = f"""
    You are an expert Patent QA system and a United States Patent Attorney.
    Your task is to analyze an original Korean patent paragraph, its AI-generated English translation, and evaluate them against the Translation Prompt Rules provided.

    [Translation Prompt Rules]
    {translation_prompt}

    [Original Korean Paragraph]
    {original_text}

    [AI Translated English Paragraph]
    {translated_text}

    Tasks to perform:
    1. Semantically back-translate the English text into Korean to check for drift.
    2. Conduct a strict QA evaluation checking for:
       - Omissions (missing details or sections).
       - Additions/Hallucinations (unwarranted insertions).
       - Mistranslations (incorrect technical/legal terminology matching).
       - Terminology Drift (lack of consistency across references).
       - Reference Numeral & Claim Number mismatches (ignoring bracket differences if the prompt instructed to remove them).
       - Grammar errors (e.g., "it is" instead of "it is/are", "include" instead of "comprise", etc.). 

    CRITICAL: If the translation prompt explicitly permitted or mandated a specific change (e.g., changing "comprise" to "include", removing brackets "【 】" around headers, converting "~수 있다" to "may + verb"), DO NOT mark it as an error.

    Return your output strictly in the following format:
    ---BACK_TRANSLATION---
    [Insert the Korean back-translation here]
    ---QA_COMMENTS---
    [Insert bullet points of specific issues found, or state "No issues detected." if it perfectly aligns with the guidelines]
    """

    # Retry with backoff on transient rate-limit / server errors.
    last_err = None
    for attempt in range(4):
        try:
            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=qa_instruction,
            )
            text = response.text or ""

            back_trans = ""
            qa_comments = ""

            if "---BACK_TRANSLATION---" in text and "---QA_COMMENTS---" in text:
                back_trans = text.split("---BACK_TRANSLATION---")[1].split("---QA_COMMENTS---")[0].strip()
                qa_comments = text.split("---QA_COMMENTS---")[1].strip()
            else:
                qa_comments = text.strip()

            return back_trans, qa_comments
        except Exception as e:
            last_err = e
            msg = str(e)
            if any(code in msg for code in ("429", "RESOURCE_EXHAUSTED", "503", "500", "UNAVAILABLE")):
                time.sleep(5 * (attempt + 1))
                continue
            break
    return "Error in execution", f"API Error: {str(last_err)}"


def process_patent_qa(original_docx, translated_docx, prompt_docx, output_excel_path):
    """
    Reads .docx files, aligns paragraphs by their [dddd] number (and claims by
    claim number), runs the LLM QA process, and generates a stylized spreadsheet.
    """
    if not LLM_ENABLED:
        print("WARNING: GEMINI_API_KEY not set — running in structural-only mode.")
        print("         Alignment + numbering-integrity findings will be produced,")
        print("         but AI back-translation / semantic QA cells will be skipped.\n")

    print("Extracting text from Word documents...")
    orig_paragraphs = extract_text_from_docx(original_docx)
    trans_paragraphs = extract_text_from_docx(translated_docx)

    # Read the prompt document and join lines as a single string
    prompt_paragraphs = extract_text_from_docx(prompt_docx)
    translation_prompt = "\n".join(prompt_paragraphs)

    # Align by identity (paragraph number / claim number) rather than by position:
    # the two documents have a different number of raw lines, so pairing by index
    # would shift everything out of alignment after the first structural gap.
    orig_blocks, orig_dups = build_numbered_blocks(orig_paragraphs)
    trans_blocks, trans_dups = build_numbered_blocks(trans_paragraphs)

    if orig_dups:
        print(f"WARNING: duplicate paragraph numbers in original: {sorted(set(orig_dups))}")
    if trans_dups:
        print(f"WARNING: duplicate paragraph numbers in translation: {sorted(set(trans_dups))}")

    all_keys = sorted(set(orig_blocks) | set(trans_blocks), key=_sort_key)
    total = len(all_keys)
    print(f"Starting Patent QA Processing for {total} aligned paragraphs/sections...\n")

    def qa_for(key):
        """Produce (back_translation, qa_comments) for one aligned block."""
        orig_p = orig_blocks.get(key, "")
        trans_p = trans_blocks.get(key, "")
        if orig_p and not trans_p:
            return "", f"OMISSION: {_label_for(key)} is present in the original but missing from the translation (numbering-integrity violation)."
        if trans_p and not orig_p:
            return "", f"ADDITION: {_label_for(key)} is present in the translation but has no matching section in the original."
        return analyze_patent_alignment(orig_p, trans_p, translation_prompt)

    # The calls are network-bound, so run them concurrently across a thread pool
    # while preserving document order in the final report.
    results = {}
    done = 0
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        futures = {pool.submit(qa_for, key): key for key in all_keys}
        for fut in as_completed(futures):
            key = futures[fut]
            results[key] = fut.result()
            done += 1
            print(f" -> Completed {done} of {total} ({_label_for(key)})", flush=True)

    data_rows = []
    for key in all_keys:
        back_trans, qa_comments = results[key]
        suggestions_content = f"[Back-Translation Reference]:\n{back_trans}\n\n[QA Findings]:\n{qa_comments}"
        data_rows.append({
            "Paragraph": _label_for(key),
            "Original Text (KR)": orig_blocks.get(key, ""),
            "AI Translated Text (EN)": trans_blocks.get(key, ""),
            "Suggestions / Comments": suggestions_content,
        })

    # Save to DataFrame and Excel
    df = pd.DataFrame(data_rows)
    df.to_excel(output_excel_path, index=False)

    # Apply structural and visual formatting via openpyxl
    wb = openpyxl.load_workbook(output_excel_path)
    ws = wb.active

    header_font = Font(name='Calibri', size=11, bold=True, color='FFFFFF')
    header_fill = PatternFill(start_color='1F4E78', end_color='1F4E78', fill_type='solid')  # Slate Navy Blue
    data_font = Font(name='Calibri', size=11)
    align_top = Alignment(vertical='top', wrap_text=True)

    # Header format
    for cell in ws[1]:
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal='center', vertical='center')
    ws.row_dimensions[1].height = 28

    # Body rows format
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=1, max_col=ws.max_column):
        for cell in row:
            cell.font = data_font
            cell.alignment = align_top

    # Professional column widths
    ws.column_dimensions['A'].width = 16
    ws.column_dimensions['B'].width = 50
    ws.column_dimensions['C'].width = 50
    ws.column_dimensions['D'].width = 60

    wb.save(output_excel_path)
    print(f"\nSuccess! Your final QA report is saved here: {output_excel_path}")


if __name__ == "__main__":
    # --- CONFIGURE YOUR FILE PATHS HERE ---
    # Put your actual .docx filenames inside these quotes:
    ORIGINAL_KOREAN_DOCX = "original_korean.docx"
    AI_TRANSLATED_ENGLISH_DOCX = "ai_translated_english.docx"
    TRANSLATION_PROMPT_DOCX = "translation_prompt.docx"
    OUTPUT_REPORT_EXCEL = "Patent_QA_Matrix.xlsx"

    process_patent_qa(
        original_docx=ORIGINAL_KOREAN_DOCX,
        translated_docx=AI_TRANSLATED_ENGLISH_DOCX,
        prompt_docx=TRANSLATION_PROMPT_DOCX,
        output_excel_path=OUTPUT_REPORT_EXCEL,
    )
