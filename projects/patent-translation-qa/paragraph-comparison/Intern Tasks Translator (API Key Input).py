"""KR.docx / EN.docx paragraph-matching tool.

Reads KR.docx (Korean specification) and EN.docx (English translation),
matches them paragraph by paragraph, and produces a two-column Korean/
English comparison table like compare.xlsx. Optionally reviews the EN
translation of each paragraph with the OpenAI API and adds the review (plus
a suggested fix) as a third column.

Usage:
  - CLI:       python "Intern Tasks Translator (API Key Input).py" [--review] [--api-key KEY]
               (reads KR.docx/EN.docx next to this script, writes compare.xlsx;
               --review also runs the AI review; the API key comes from
               --api-key, the OPENAI_API_KEY env var, or a hidden prompt)
  - Streamlit: streamlit run "Intern Tasks Translator (API Key Input).py"
               (upload KR.docx/EN.docx in the browser, or reuse the files
               next to this script; preview the table as a spreadsheet,
               enter your API key to run the AI review, and download the xlsx)

This variant is identical to "Intern Tasks Translator.py" except that no API
key is hard-coded - it must be entered at run time.

Requirements:
  pip install python-docx openpyxl openai streamlit pandas

Matching rules:
  - Description/body paragraphs (before the claims section) are matched
    1:1 by order and auto-numbered ("[0001]" for Korean, "[1]" for English)
    unless a paragraph is already numbered.
  - The claims section ("WHAT IS CLAIMED IS:" / "청구범위") is split into
    individual claims (Korean claims start with a "【청구항 N】" marker,
    English claims start with "N. "), matched 1:1 by claim number, with
    each claim's wrapped lines joined into a single cell.
  - The abstract section ("ABSTRACT" / "요약") header and the abstract body
    are joined into a single final cell per language.

Review rules:
  - Each row's KR/EN pair is reviewed in a single running conversation,
    in document order, so the model can recall terminology and phrasing
    choices from earlier paragraphs and flag inconsistent later translations.
  - The review (and, if a fix is needed, a suggested replacement for the EN
    text) is written to the third column.
  - Rows where the KR and EN paragraphs are the same text (e.g. section
    headers kept in English in the original, such as "BACKGROUND") are
    marked "No issue detected." directly, without an API call.
"""

import argparse
import json
import os
import re
import sys

from docx import Document
from openpyxl import Workbook
from openpyxl.styles import Alignment
from openpyxl.utils import get_column_letter

# ---------------------------------------------------------------------------
# No API key is stored in this file. The key is supplied at run time:
#   - Streamlit: type it into the "OpenAI API 키" box in the app.
#   - CLI:       pass --api-key KEY, set the OPENAI_API_KEY environment
#                variable, or just run with --review and you will be prompted
#                to type (or paste) the key without it being echoed.
# ---------------------------------------------------------------------------

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
KR_PATH = os.path.join(SCRIPT_DIR, "KR.docx")
EN_PATH = os.path.join(SCRIPT_DIR, "EN.docx")
OUT_PATH = os.path.join(SCRIPT_DIR, "compare.xlsx")

CLAIMS_HEADER_RE = re.compile(r"^(WHAT IS CLAIMED IS:?|CLAIMS?|청구범위|특허청구범위)$", re.IGNORECASE)
ABSTRACT_HEADER_RE = re.compile(r"^(ABSTRACT|요약서?)$", re.IGNORECASE)
NUMBERED_PARA_RE = re.compile(r"^\[\s*\d+\s*\]")
KR_CLAIM_MARKER_RE = re.compile(r"^[\[【]\s*청구항\s*\d+\s*[\]】]")
EN_CLAIM_MARKER_RE = re.compile(r"^\d+\.\s")

# OpenAI model used for the review. Change to any chat model you have access
# to (e.g. "gpt-4o", "gpt-4.1", "gpt-4o-mini" for a cheaper/faster run).
REVIEW_MODEL = "gpt-4o"


def resolve_api_key(explicit=None):
    """API key precedence: explicit (CLI/UI) > OPENAI_API_KEY env var."""
    return (explicit or "").strip() or os.environ.get("OPENAI_API_KEY", "").strip()


def prompt_api_key():
    """Ask for the API key on the terminal without echoing it."""
    import getpass

    try:
        return getpass.getpass("OpenAI API key: ").strip()
    except (EOFError, KeyboardInterrupt):
        return ""

REVIEW_SYSTEM_PROMPT = """You are an expert Korean-to-English patent translation reviewer.

You will be shown the KR/EN paragraph pairs of a single patent document one at a time, in document order (description paragraphs first, then the claims, then the abstract). For each pair, evaluate whether the English translation (EN) is an accurate, complete, and idiomatic rendering of the Korean source (KR).

Use the full conversation history to stay consistent: remember the English terms, phrases, and style choices already used for recurring Korean terms in this document, and flag it when a later paragraph translates the same Korean term or expression differently without reason. Prioritize terminology consistency, technical accuracy, and completeness (no omitted or added content) over minor stylistic preference.

Ignore paragraph-number brackets such as "[0006]" or "[6]" - these are reference numbers added for this review and are not part of the translation itself.

For each paragraph, respond with exactly these JSON fields:
- has_issue: true if the translation has any accuracy, terminology-consistency, omission, or grammar problem worth flagging; false if the translation is acceptable.
- comment: If has_issue is false, exactly "No issue detected." If has_issue is true, a concise explanation of the problem, including why it matters and, where applicable, which earlier paragraph established the conflicting terminology.
- suggested_revision: If has_issue is false, an empty string. If has_issue is true, the full corrected English paragraph text (matching the EN paragraph's formatting and numbering), ready to replace the original."""

REVIEW_SCHEMA = {
    "type": "object",
    "properties": {
        "has_issue": {"type": "boolean"},
        "comment": {"type": "string"},
        "suggested_revision": {"type": "string"},
    },
    "required": ["has_issue", "comment", "suggested_revision"],
    "additionalProperties": False,
}


def extract_paragraphs(path):
    doc = Document(path)
    return [p.text.strip() for p in doc.paragraphs if p.text.strip()]


def split_sections(paragraphs):
    """Split into (body, claims_header, claims_body, abstract_header, abstract_body)."""
    n = len(paragraphs)
    claims_idx = next((i for i, t in enumerate(paragraphs) if CLAIMS_HEADER_RE.match(t)), n)
    abstract_idx = next(
        (i for i, t in enumerate(paragraphs) if i > claims_idx and ABSTRACT_HEADER_RE.match(t)), n
    )

    body = paragraphs[:claims_idx]
    claims_header = paragraphs[claims_idx] if claims_idx < n else None
    claims_body = paragraphs[claims_idx + 1 : abstract_idx] if claims_idx < n else []
    abstract_header = paragraphs[abstract_idx] if abstract_idx < n else None
    abstract_body = paragraphs[abstract_idx + 1 :] if abstract_idx < n else []

    return body, claims_header, claims_body, abstract_header, abstract_body


def group_claims(paragraphs, marker_re):
    """Group claim paragraphs into per-claim blocks, one block per marker."""
    groups = []
    current = []
    for text in paragraphs:
        if marker_re.match(text) and current:
            groups.append(current)
            current = [text]
        else:
            current.append(text)
    if current:
        groups.append(current)
    return ["\n".join(g) for g in groups]


def number_body_paragraph(text, index, width):
    if NUMBERED_PARA_RE.match(text):
        return text
    return f"[{index:0{width}d}] {text}"


def build_rows(kr_paragraphs, en_paragraphs, warn=print):
    kr_body, kr_c_header, kr_claims, kr_a_header, kr_abstract = split_sections(kr_paragraphs)
    en_body, en_c_header, en_claims, en_a_header, en_abstract = split_sections(en_paragraphs)

    rows = []

    # 1) Numbered description/body paragraphs, matched 1:1 by order.
    body_len = max(len(kr_body), len(en_body))
    if len(kr_body) != len(en_body):
        warn(
            f"[WARN] Body paragraph count differs: KR={len(kr_body)} EN={len(en_body)}. "
            "Matching by order; extra rows will be left blank on the shorter side."
        )
    for i in range(body_len):
        kr_text = kr_body[i] if i < len(kr_body) else ""
        en_text = en_body[i] if i < len(en_body) else ""
        n = i + 1
        kr_out = number_body_paragraph(kr_text, n, 4) if kr_text else ""
        en_out = number_body_paragraph(en_text, n, 1) if en_text else ""
        rows.append((kr_out, en_out))

    # 2) Claims section header.
    if kr_c_header or en_c_header:
        rows.append((kr_c_header or "", en_c_header or ""))

    # 3) Individual claims, matched 1:1 by claim order.
    kr_claim_blocks = group_claims(kr_claims, KR_CLAIM_MARKER_RE) if kr_claims else []
    en_claim_blocks = group_claims(en_claims, EN_CLAIM_MARKER_RE) if en_claims else []
    if kr_claim_blocks and en_claim_blocks and len(kr_claim_blocks) != len(en_claim_blocks):
        warn(
            f"[WARN] Claim count differs: KR={len(kr_claim_blocks)} EN={len(en_claim_blocks)}. "
            "Matching by order; extra rows will be left blank on the shorter side."
        )
    claim_len = max(len(kr_claim_blocks), len(en_claim_blocks))
    for i in range(claim_len):
        kr_text = kr_claim_blocks[i] if i < len(kr_claim_blocks) else ""
        en_text = en_claim_blocks[i] if i < len(en_claim_blocks) else ""
        rows.append((kr_text, en_text))

    # 4) Abstract section: header + body joined into a single final row.
    kr_abstract_parts = ([kr_a_header] if kr_a_header else []) + kr_abstract
    en_abstract_parts = ([en_a_header] if en_a_header else []) + en_abstract
    if kr_abstract_parts or en_abstract_parts:
        rows.append(("\n".join(kr_abstract_parts), "\n".join(en_abstract_parts)))

    return rows


def build_workbook(rows, reviews=None):
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    wrap = Alignment(wrap_text=True, vertical="top")
    for r, (kr, en) in enumerate(rows, start=1):
        ws.cell(row=r, column=1, value=kr).alignment = wrap
        ws.cell(row=r, column=2, value=en).alignment = wrap
        if reviews is not None:
            ws.cell(row=r, column=3, value=reviews[r - 1]).alignment = wrap
    ws.column_dimensions[get_column_letter(1)].width = 70
    ws.column_dimensions[get_column_letter(2)].width = 70
    if reviews is not None:
        ws.column_dimensions[get_column_letter(3)].width = 70
    return wb


def write_xlsx(rows, out_path, reviews=None):
    build_workbook(rows, reviews=reviews).save(out_path)


def _paragraph_core(text):
    """Strip a leading numbering prefix like "[0006]" or "[6]" for comparison."""
    return NUMBERED_PARA_RE.sub("", text, count=1).strip()


def _format_review_comment(data):
    if not data.get("has_issue"):
        return "No issue detected."
    comment = (data.get("comment") or "").strip()
    suggestion = (data.get("suggested_revision") or "").strip()
    if suggestion:
        return f"{comment}\n\nSuggested revision: {suggestion}"
    return comment


def review_translations(rows, api_key, model=REVIEW_MODEL, on_progress=None, warn=print):
    """Review each row's EN translation against its KR source with OpenAI.

    Runs one growing conversation over all rows (in order) so the model can
    recall terminology/phrasing choices from earlier paragraphs and flag
    later paragraphs that translate the same term inconsistently. Returns a
    list of review-comment strings, aligned 1:1 with `rows`.
    """
    from openai import OpenAI

    client = OpenAI(api_key=api_key)
    system_message = {"role": "system", "content": REVIEW_SYSTEM_PROMPT}
    response_format = {
        "type": "json_schema",
        "json_schema": {"name": "translation_review", "strict": True, "schema": REVIEW_SCHEMA},
    }

    history = []
    reviews = []
    total = len(rows)
    for i, (kr, en) in enumerate(rows):
        if on_progress:
            on_progress(i, total)

        if not kr and not en:
            reviews.append("")
            continue

        kr_core = _paragraph_core(kr)
        if kr_core and kr_core == _paragraph_core(en):
            # KR and EN paragraphs are the same text (e.g. section headers kept
            # in English in the original) - nothing was translated, so skip the
            # API call and mark it clean directly.
            reviews.append("No issue detected.")
            continue

        user_text = f"Paragraph {i + 1}\nKR: {kr}\nEN: {en}"
        request_messages = [system_message] + history + [{"role": "user", "content": user_text}]

        try:
            response = client.chat.completions.create(
                model=model,
                messages=request_messages,
                response_format=response_format,
                max_tokens=4096,
            )
            text = response.choices[0].message.content
            data = json.loads(text)
            comment = _format_review_comment(data)
            history.append({"role": "user", "content": user_text})
            history.append({"role": "assistant", "content": text})
        except Exception as e:
            comment = f"[Review failed: {e}]"
            warn(f"[WARN] Review failed on paragraph {i + 1}: {e}")
            history.append({"role": "user", "content": user_text})
            history.append({"role": "assistant", "content": "No issue detected."})

        reviews.append(comment)

    if on_progress:
        on_progress(total, total)

    return reviews


def main_cli():
    parser = argparse.ArgumentParser(description="Match KR.docx/EN.docx paragraphs into compare.xlsx.")
    parser.add_argument("--review", action="store_true", help="Also run the AI translation review (column C).")
    parser.add_argument(
        "--api-key",
        default=None,
        help="OpenAI API key (falls back to the OPENAI_API_KEY env var, then an interactive prompt).",
    )
    args = parser.parse_args()

    if not os.path.exists(KR_PATH):
        sys.exit(f"KR.docx not found: {KR_PATH}")
    if not os.path.exists(EN_PATH):
        sys.exit(f"EN.docx not found: {EN_PATH}")

    kr_paragraphs = extract_paragraphs(KR_PATH)
    en_paragraphs = extract_paragraphs(EN_PATH)

    rows = build_rows(kr_paragraphs, en_paragraphs)

    reviews = None
    if args.review:
        api_key = resolve_api_key(args.api_key) or prompt_api_key()
        if not api_key:
            sys.exit(
                "--review requires an API key: pass --api-key, set the OPENAI_API_KEY "
                "env var, or enter it at the prompt."
            )

        def on_progress(done, total):
            print(f"Reviewing {done}/{total}...", end="\r")

        reviews = review_translations(rows, api_key, on_progress=on_progress)
        print()

    write_xlsx(rows, OUT_PATH, reviews=reviews)
    print(f"Done: {len(rows)} rows written to {OUT_PATH}")


def main_streamlit():
    import streamlit as st

    st.set_page_config(page_title="KR/EN 명세서 단락 비교", layout="wide")
    st.title("KR/EN 특허 명세서 단락 비교 생성기")
    st.caption("KR.docx(한글 명세서)와 EN.docx(영문 번역문)를 단락별로 매칭하여 compare.xlsx 형태의 비교표를 만듭니다.")

    default_kr_exists = os.path.exists(KR_PATH)
    default_en_exists = os.path.exists(EN_PATH)

    col1, col2 = st.columns(2)
    with col1:
        kr_file = st.file_uploader("KR.docx 업로드", type=["docx"])
        if kr_file is None and default_kr_exists:
            st.caption(f"업로드하지 않으면 폴더의 기본 파일을 사용합니다: {KR_PATH}")
    with col2:
        en_file = st.file_uploader("EN.docx 업로드", type=["docx"])
        if en_file is None and default_en_exists:
            st.caption(f"업로드하지 않으면 폴더의 기본 파일을 사용합니다: {EN_PATH}")

    if st.button("비교 테이블 생성", type="primary"):
        kr_source = kr_file if kr_file is not None else (KR_PATH if default_kr_exists else None)
        en_source = en_file if en_file is not None else (EN_PATH if default_en_exists else None)

        if kr_source is None:
            st.error("KR.docx 파일이 없습니다. 업로드하거나 프로그램과 같은 폴더에 두세요.")
            return
        if en_source is None:
            st.error("EN.docx 파일이 없습니다. 업로드하거나 프로그램과 같은 폴더에 두세요.")
            return

        kr_paragraphs = extract_paragraphs(kr_source)
        en_paragraphs = extract_paragraphs(en_source)
        rows = build_rows(kr_paragraphs, en_paragraphs, warn=st.warning)

        st.session_state["rows"] = rows
        st.session_state["reviews"] = None

    if "rows" not in st.session_state:
        return

    st.success(f"{len(st.session_state['rows'])}개 행 생성 완료")
    _render_results(st.session_state["rows"], st.session_state.get("reviews"))


SHEET_CSS = """
<style>
.sheet-wrap { overflow-x: auto; border: 1px solid #b0b0b0; max-height: 700px; overflow-y: auto; }
table.sheet { border-collapse: collapse; width: 100%; font-family: Calibri, "Malgun Gothic", sans-serif; font-size: 13px; table-layout: fixed; }
table.sheet th, table.sheet td { border: 1px solid #d0d0d0; padding: 4px 6px; vertical-align: top; white-space: pre-wrap; word-wrap: break-word; }
table.sheet thead th { position: sticky; top: 0; background: #f2f2f2; color: #333; font-weight: 600; text-align: center; z-index: 2; }
table.sheet td.rownum, table.sheet th.rownum { background: #f2f2f2; text-align: center; color: #666; width: 44px; font-weight: 600; position: sticky; left: 0; z-index: 1; }
table.sheet tbody tr:hover td { background: #eef5ff; }
</style>
"""


def _render_sheet(rows, reviews):
    """Render the rows as an xlsx-like spreadsheet grid (column letters, row
    numbers, cell borders, wrapped text)."""
    import html

    import streamlit as st

    has_review = reviews is not None
    headers = ["A", "B"] + (["C"] if has_review else [])
    labels = ["KR", "EN"] + (["Review"] if has_review else [])
    width = f"{100 / len(headers):.2f}%"

    parts = [SHEET_CSS, '<div class="sheet-wrap"><table class="sheet"><thead><tr><th class="rownum"></th>']
    for letter, label in zip(headers, labels):
        parts.append(f'<th style="width:{width}">{letter} &nbsp;·&nbsp; {label}</th>')
    parts.append("</tr></thead><tbody>")

    for i, (kr, en) in enumerate(rows, start=1):
        cells = [kr, en] + ([reviews[i - 1]] if has_review else [])
        parts.append(f'<tr><td class="rownum">{i}</td>')
        for cell in cells:
            parts.append(f"<td>{html.escape(cell or '')}</td>")
        parts.append("</tr>")
    parts.append("</tbody></table></div>")

    st.markdown("".join(parts), unsafe_allow_html=True)


def _render_results(rows, reviews):
    import streamlit as st

    _render_sheet(rows, reviews)

    st.divider()
    st.subheader("AI 번역 검토 (선택)")
    st.caption(
        f"OpenAI {REVIEW_MODEL} 모델이 각 단락의 한글/영문을 순서대로 비교 검토하며, "
        "이전 단락에서 사용한 용어와 표현을 기억해 전체 문서의 용어 일관성을 함께 확인합니다."
    )
    api_key = st.text_input(
        "OpenAI API 키",
        type="password",
        value=resolve_api_key(),
        placeholder="sk-...",
        help="키는 저장되지 않으며, 이 세션에서만 사용됩니다. OPENAI_API_KEY 환경변수가 설정되어 있으면 자동으로 채워집니다.",
    )
    if not api_key:
        st.info("AI 검토를 실행하려면 OpenAI API 키를 입력하세요.")

    if st.button("AI 번역 검토 실행", disabled=not api_key):
        progress = st.progress(0.0, text="검토 준비 중...")

        def on_progress(done, total):
            progress.progress(done / total if total else 1.0, text=f"검토 중... {done}/{total}")

        reviews = review_translations(rows, api_key, on_progress=on_progress, warn=st.warning)
        progress.empty()
        st.session_state["reviews"] = reviews
        st.rerun()

    import io

    buffer = io.BytesIO()
    build_workbook(rows, reviews=reviews).save(buffer)
    buffer.seek(0)
    st.download_button(
        "compare.xlsx 다운로드" if reviews is None else "compare.xlsx 다운로드 (검토 포함)",
        data=buffer,
        file_name="compare.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


def _running_under_streamlit():
    try:
        from streamlit.runtime.scriptrunner import get_script_run_ctx

        return get_script_run_ctx() is not None
    except ImportError:
        return False


if __name__ == "__main__":
    if _running_under_streamlit():
        main_streamlit()
    else:
        main_cli()
