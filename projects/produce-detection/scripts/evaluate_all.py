#!/usr/bin/env python3
"""Score every saved prediction file, in both class-aware and class-agnostic mode.

    python scripts/evaluate_all.py
    python scripts/evaluate_all.py --only toolrank        # substring filter

Writes results/tables/<model>.metrics.json and <model>.agnostic.metrics.json,
then prints one row per model. Cheap to re-run — it touches no model, only the
prediction JSON already on disk — so run it after any change to the metric.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import load_yaml, resolve_path
from src.dataset import load_coco_groundtruth
from src.metrics import evaluate_detections, load_synonyms, resolve_label
from src.pipeline import load_predictions


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--only", default="", help="only models whose name contains this")
    ap.add_argument("--predictions-dir", default="results/predictions")
    args = ap.parse_args()

    ds = load_yaml(args.dataset)
    ev = ds.get("evaluation", {})
    iou_range = ev.get("iou_range", [0.5])
    thr = ev.get("score_threshold", 0.25)

    gt_samples = load_coco_groundtruth(
        ds["annotations"], ds.get("splits", {}).get("eval") or None,
        class_remap=ds.get("class_remap") or None,
        exclude_classes=set(ds.get("exclude_classes") or []))
    groundtruth = {i: [(d.class_name, d.bbox) for d in s.detections]
                   for i, s in gt_samples.items()}
    reverse = load_synonyms()

    files = sorted(resolve_path(args.predictions_dir).glob("*.json"))
    print(f"{'model':40s}{'aware':>9s}{'agnostic':>10s}{'P':>8s}{'R':>8s}")
    for path in files:
        model = path.stem
        if args.only and args.only not in model:
            continue
        payload = load_predictions(str(path))
        row = {}
        for mode in ("class_aware", "class_agnostic"):
            agnostic = mode == "class_agnostic"
            preds = {}
            for img, dets in payload["predictions"].items():
                preds[img] = [
                    (d["class"] if agnostic else resolve_label(d["class"], reverse),
                     d["bbox"], d["confidence"]) for d in dets]
            m = evaluate_detections(preds, groundtruth, iou_range=iou_range,
                                    score_threshold=thr, class_agnostic=agnostic)
            m.update(model=model, family=payload.get("family", ""), mode=mode)
            suffix = ".agnostic" if agnostic else ""
            out = resolve_path(f"results/tables/{model}{suffix}.metrics.json")
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(m, indent=2, ensure_ascii=False),
                           encoding="utf-8")
            row[mode] = m
        a, g = row["class_aware"], row["class_agnostic"]
        print(f"{model:40s}{a['mAP@0.5']:9.4f}{g['mAP@0.5']:10.4f}"
              f"{a['precision']:8.3f}{a['recall']:8.3f}")


if __name__ == "__main__":
    main()
