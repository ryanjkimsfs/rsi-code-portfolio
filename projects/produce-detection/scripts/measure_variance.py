#!/usr/bin/env python3
"""Run one or more models N times and report mean +/- std of their metrics.

LVLMs are stochastic: the same prompt on the same image gives different boxes on
different days. Without knowing how big that spread is, a 0.002 gap between two
methods on a 47-image test set means nothing. This measures the spread directly.

    python scripts/measure_variance.py --models gemini-3.5-flash__toolrank --repeats 3
    python scripts/measure_variance.py --models a b c --repeats 3 --workers 3

Repeat k is written to results/predictions/repeats/<model>.rep<k>.json, so the
canonical prediction files are never touched.
"""

from __future__ import annotations

import argparse
import json
import statistics as st
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import load_yaml, resolve_path
from src.dataset import list_images
from src.detectors import build_detector
from src.metrics import evaluate_detections, load_synonyms, resolve_label
from src.pipeline import run_detector, save_predictions
from src.dataset import load_coco_groundtruth

METRICS = ["mAP@0.5", "mAP@0.5:0.95", "precision", "recall"]


def score(predictions, groundtruth, reverse, ev, agnostic):
    preds = {}
    for img, dets in predictions.items():
        preds[img] = [(d["class"] if agnostic else resolve_label(d["class"], reverse),
                       d["bbox"], d["confidence"]) for d in dets]
    return evaluate_detections(preds, groundtruth,
                               iou_range=ev.get("iou_range", [0.5]),
                               score_threshold=ev.get("score_threshold", 0.25),
                               class_agnostic=agnostic)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--config", default="configs/models.yaml")
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    args = ap.parse_args()

    models_cfg = load_yaml(args.config)
    by_name = {e["name"]: e for e in models_cfg["models"]}
    ds = load_yaml(args.dataset)
    ev = ds.get("evaluation", {})
    samples = list_images(ds["images_dir"], ds.get("splits", {}).get("eval") or None)

    gt_samples = load_coco_groundtruth(
        ds["annotations"], ds.get("splits", {}).get("eval") or None,
        class_remap=ds.get("class_remap") or None,
        exclude_classes=set(ds.get("exclude_classes") or []))
    groundtruth = {i: [(d.class_name, d.bbox) for d in s.detections]
                   for i, s in gt_samples.items()}
    reverse = load_synonyms()

    summary = {}
    for name in args.models:
        entry = by_name.get(name)
        if entry is None:
            print(f"[skip] {name}: not in {args.config}")
            continue
        runs = []
        for k in range(1, args.repeats + 1):
            out = f"results/predictions/repeats/{name}.rep{k}.json"
            path = resolve_path(out)
            if path.exists():
                preds = json.loads(path.read_text(encoding="utf-8"))["predictions"]
                print(f"[cached] {name} rep{k}")
            else:
                det = build_detector(entry, models_cfg.get("defaults", {}))
                print(f"[run] {name} rep{k}")
                preds = run_detector(det, samples, ds["images_dir"],
                                     max_workers=args.workers)
                # Repeats are meant to differ from each other, so no overwrite guard.
                save_predictions(out, name, entry["family"], preds, force=True)
            runs.append({
                "aware": score(preds, groundtruth, reverse, ev, False),
                "agnostic": score(preds, groundtruth, reverse, ev, True),
            })
        summary[name] = runs

    print(f"\n{'model':34s}{'mode':10s}" + "".join(f"{m:>22s}" for m in METRICS))
    for name, runs in summary.items():
        for mode in ("aware", "agnostic"):
            cells = []
            for m in METRICS:
                vals = [r[mode][m] for r in runs]
                sd = st.stdev(vals) if len(vals) > 1 else 0.0
                cells.append(f"{st.mean(vals):.4f} ± {sd:.4f}")
            print(f"{name:34s}{mode:10s}" + "".join(f"{c:>22s}" for c in cells))

    out = resolve_path("results/tables/variance.json")
    out.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved -> {out}")


if __name__ == "__main__":
    main()
