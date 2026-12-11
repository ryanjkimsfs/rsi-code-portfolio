#!/usr/bin/env python3
"""Aggregate every `*.metrics.json` into Table 1.

    python scripts/make_table1.py

Writes results/tables/table1.md and results/tables/table1.csv, grouped so the
paper's claim is easy to read off: traditional vs LVLM (and, later, zero- vs
few-shot). Row order follows configs/models.yaml.
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import load_yaml, resolve_path

COLUMNS = ["mAP@0.5", "mAP@0.5:0.95", "precision", "recall"]


def main():
    models_cfg = load_yaml("configs/models.yaml")
    order = [e["name"] for e in models_cfg["models"]]
    family_of = {e["name"]: e["family"] for e in models_cfg["models"]}
    shot_of = {e["name"]: e.get("shot", "zero") for e in models_cfg["models"]}

    tables_dir = resolve_path("results/tables")
    rows = []
    for name in order:
        f = tables_dir / f"{name}.metrics.json"
        if not f.exists():
            continue
        m = json.loads(f.read_text(encoding="utf-8"))
        rows.append({
            "model": name,
            "family": family_of.get(name, m.get("family", "")),
            "shot": shot_of.get(name, "zero"),
            **{c: m.get(c, "") for c in COLUMNS},
        })

    if not rows:
        raise SystemExit("No *.metrics.json found. Run scripts/evaluate.py first.")

    # CSV
    csv_path = tables_dir / "table1.csv"
    with open(csv_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["model", "family", "shot", *COLUMNS])
        w.writeheader()
        w.writerows(rows)

    # Markdown
    lines = ["# Table 1 — Detection performance", "",
             "| Model | Family | Shot | " + " | ".join(COLUMNS) + " |",
             "|" + "---|" * (3 + len(COLUMNS))]
    for r in rows:
        lines.append("| " + " | ".join([
            r["model"], r["family"], r["shot"],
            *[f"{r[c]}" for c in COLUMNS],
        ]) + " |")
    md_path = tables_dir / "table1.md"
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print("\n".join(lines))
    print(f"\nSaved -> {md_path}\n       -> {csv_path}")


if __name__ == "__main__":
    main()
