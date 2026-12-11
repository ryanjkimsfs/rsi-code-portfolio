#!/usr/bin/env python3
"""Aggregate the per-method metrics into Table 2 (prompting / toolchain methods).

    python scripts/make_table2.py

Reads results/tables/<model><suffix>.metrics.json (+ .agnostic) and writes
results/tables/table2.md. Run scripts/evaluate_all.py first so every cell comes
from the same metric build.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import resolve_path

# (column header, model-name suffix)
METHODS = [
    ("Zero-shot", ""),
    ("방법1 ICL", "__fewshot"),
    ("방법2 SoM", "__som"),
    ("방법3 DTC", "__dtc"),
    ("Ours", "__toolrank"),
]

MODELS = ["gpt-5.5", "gemini-3.1-pro", "gemma-4-26b-a4b-it",
          "gemini-3.5-flash", "gemma-4-31b-it", "gpt-5.4-mini"]

TRADITIONAL = ["owlv2", "grounding-dino", "yolo-world", "rtdetrv2"]


def cell(model: str, suffix: str, agnostic: bool) -> str:
    tag = ".agnostic" if agnostic else ""
    f = resolve_path(f"results/tables/{model}{suffix}{tag}.metrics.json")
    if not f.exists():
        return "—"
    return f"{json.loads(f.read_text(encoding='utf-8'))['mAP@0.5']:.4f}"


def section(title: str, agnostic: bool) -> list:
    head = "| Model | " + " | ".join(h for h, _ in METHODS) + " |"
    lines = [f"## {title}", "", head, "|" + "---|" * (1 + len(METHODS))]
    for m in MODELS:
        lines.append("| " + " | ".join(
            [m] + [cell(m, s, agnostic) for _, s in METHODS]) + " |")
    return lines + [""]


def main():
    lines = ["# Table 2 — Prompting / toolchain methods (test split, mAP@0.5)", "",
             "Baselines: 방법1 Visual ICL (arXiv:2405.09798), 방법2 Set-of-Mark",
             "(arXiv:2310.11441), 방법3 DetToolChain (arXiv:2403.12488).",
             "**Ours** = OWLv2 proposals marked on the query image, scored and",
             "named by the LVLM, ranked by LVLM confidence x detector score.", ""]
    lines += section("Class-aware (localize AND name)", agnostic=False)
    lines += section("Class-agnostic (localization only)", agnostic=True)

    lines += ["## Traditional detectors, for reference", "",
              "| Model | class-aware | class-agnostic |", "|---|---|---|"]
    for m in TRADITIONAL:
        lines.append(f"| {m} | {cell(m, '', False)} | {cell(m, '', True)} |")

    out = resolve_path("results/tables/table2.md")
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\nSaved -> {out}")


if __name__ == "__main__":
    main()
