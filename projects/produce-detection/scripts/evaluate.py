#!/usr/bin/env python3
"""Score one model's predictions against the ground truth.

    python scripts/evaluate.py --model yolo26
    python scripts/evaluate.py --model gemini-3.1-pro --mode class_agnostic

Reads  results/predictions/<model>.json  +  the COCO ground truth,
writes  results/tables/<model>.metrics.json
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
    ap.add_argument("--model", required=True)
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--predictions", default="results/predictions/{model}.json")
    ap.add_argument("--mode", choices=["class_aware", "class_agnostic"],
                    help="override dataset.yaml evaluation.mode")
    ap.add_argument("--out", default="results/tables/{model}.metrics.json")
    args = ap.parse_args()

    ds = load_yaml(args.dataset)
    ev = ds.get("evaluation", {})
    mode = args.mode or ev.get("mode", "class_aware")
    class_agnostic = mode == "class_agnostic"

    gt_samples = load_coco_groundtruth(
        ds["annotations"],
        ds.get("splits", {}).get("eval") or None,
        class_remap=ds.get("class_remap") or None,
        exclude_classes=set(ds.get("exclude_classes") or []),
    )
    groundtruth = {
        img_id: [(d.class_name, d.bbox) for d in s.detections]
        for img_id, s in gt_samples.items()
    }

    reverse = load_synonyms() if not class_agnostic else {}
    pred_payload = load_predictions(args.predictions.format(model=args.model))
    predictions = {}
    for img_id, dets in pred_payload["predictions"].items():
        rows = []
        for d in dets:
            name = d["class"] if class_agnostic else resolve_label(d["class"], reverse)
            rows.append((name, d["bbox"], d["confidence"]))
        predictions[img_id] = rows

    metrics = evaluate_detections(
        predictions,
        groundtruth,
        iou_range=ev.get("iou_range", [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95]),
        score_threshold=ev.get("score_threshold", 0.25),
        class_agnostic=class_agnostic,
    )
    metrics["model"] = args.model
    metrics["family"] = pred_payload.get("family", "")
    metrics["mode"] = mode

    out_path = resolve_path(args.out.format(model=args.model))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"[{args.model}] mode={mode}  "
          f"mAP@0.5={metrics['mAP@0.5']}  mAP@0.5:0.95={metrics['mAP@0.5:0.95']}  "
          f"P={metrics['precision']}  R={metrics['recall']}")
    print(f"Saved -> {out_path}")


if __name__ == "__main__":
    main()
