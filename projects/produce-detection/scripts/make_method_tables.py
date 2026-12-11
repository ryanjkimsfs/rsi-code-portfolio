#!/usr/bin/env python3
"""One table per method — the paper's per-method result blocks.

    python scripts/make_method_tables.py

For every method (zero-shot, the three published baselines, ours) emits a
class-aware and a class-agnostic table of Model / mAP@0.5 / mAP@0.5:0.95 /
Precision / Recall, sorted by mAP@0.5. Reads only results/tables/*.metrics.json,
so run scripts/evaluate_all.py first and every cell comes from one metric build.

Writes results/tables/method_tables.md.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import resolve_path

COLUMNS = ["mAP@0.5", "mAP@0.5:0.95", "precision", "recall"]
HEADERS = ["mAP@0.5", "mAP@0.5:0.95", "Precision", "Recall"]

# (section title, model-name suffix)
METHODS = [
    ("Zero-shot (closed-vocab prompt)", ""),
    ("방법 1 — Visual In-Context Learning (arXiv:2405.09798)", "__fewshot"),
    ("방법 2 — Set-of-Mark (arXiv:2310.11441)", "__som"),
    ("방법 3 — DetToolChain (arXiv:2403.12488)", "__dtc"),
    ("Ours — tool proposals + LVLM naming + score fusion", "__toolrank"),
    ("Ours (ablation) — accept/reject + freehand gap-fill", "__toolsom"),
]

# Fixed row order, shared by every table so rows line up when the blocks are
# read side by side. Do not sort per-table: a different order per method makes
# the tables impossible to compare by eye.
MODELS = ["gemini-3.5-flash", "gpt-5.5", "gemma-4-26b-a4b-it", "gemini-3.1-pro",
          "gemma-4-31b-it", "gpt-5.4-mini"]

TRADITIONAL = ["owlv2", "yolo-world", "grounding-dino", "rtdetrv2", "rtdetr",
               "yolo26"]

# Invalid runs kept only so the corrected numbers can be compared against what
# the earlier draft reported. See ANALYSIS_som_dtc_failure.md sections 1 and 3.
SUPERSEDED = [
    ("방법 3 DTC, before the ruler-cache fix (class-aware)",
     "__dtc.buggy-ruler-cache"),
    ("방법 2 SoM, before it was actually Set-of-Mark (class-aware)",
     "__som.not-actually-som"),
]


def read(model: str, agnostic: bool):
    tag = ".agnostic" if agnostic else ""
    f = resolve_path(f"results/tables/{model}{tag}.metrics.json")
    if not f.exists():
        return None
    return json.loads(f.read_text(encoding="utf-8"))


def table(names, suffix: str, agnostic: bool) -> list:
    rows = []
    for n in names:
        m = read(n + suffix, agnostic)
        rows.append((n, [m.get(c, 0.0) for c in COLUMNS] if m else None))
    if all(v is None for _, v in rows):
        rows = []
    if not rows:
        return ["_(not run yet)_", ""]
    out = ["| Model | " + " | ".join(HEADERS) + " |",
           "|" + "---|" * (1 + len(HEADERS))]
    for name, vals in rows:
        cells = " | ".join(f"{v:.4f}" for v in vals) if vals else " | ".join(["—"] * len(HEADERS))
        out.append(f"| {name} | {cells} |")
    return out + [""]


def main():
    lines = [
        "# Per-method results — test split (47 images, 467 GT boxes)", "",
        "All numbers produced by `scripts/evaluate_all.py` after the metric was",
        "made deterministic (tie-breaking used to depend on PYTHONHASHSEED, which",
        "moved mAP@0.5 by up to 0.022). Row order is fixed across every table.", "",
        "* **Class-aware** — the box must be localized AND named correctly.",
        "* **Class-agnostic** — localization only, labels collapsed.", "",
    ]
    for title, suffix in METHODS:
        lines += [f"## {title}", "", "### Class-aware", ""]
        lines += table(MODELS, suffix, agnostic=False)
        lines += ["### Class-agnostic", ""]
        lines += table(MODELS, suffix, agnostic=True)

    lines += ["## Traditional detectors (reference)", "", "### Class-aware", ""]
    lines += table(TRADITIONAL, "", agnostic=False)
    lines += ["### Class-agnostic", ""]
    lines += table(TRADITIONAL, "", agnostic=True)

    lines += [
        "---", "",
        "## Appendix — superseded runs (do not cite)", "",
        "Kept for the record in `results/predictions/_superseded/`. These are the",
        "numbers the earlier draft reported; both blocks are invalid.", "",
    ]
    for title, suffix in SUPERSEDED:
        lines += [f"### {title}", ""]
        lines += table(MODELS, suffix, agnostic=False)

    out = resolve_path("results/tables/method_tables.md")
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\nSaved -> {out}")


if __name__ == "__main__":
    main()
