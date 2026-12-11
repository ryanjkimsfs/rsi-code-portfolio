#!/usr/bin/env python3
"""Oracle analysis: how good are the BOXES each source can supply?

Strips naming out of the problem. For a set of candidate boxes we ask: if an
oracle labeled every one of them perfectly, what recall would we get? That is
the ceiling any method built on those boxes can reach, and it is what motivates
using a detector's boxes instead of the LVLM's own.

    python scripts/analyze_proposals.py
    python scripts/analyze_proposals.py --budget 10 20 40

Everything is computed from prediction files already on disk — no model runs,
no API calls.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import load_yaml, resolve_path
from src.dataset import load_coco_groundtruth
from src.metrics import iou_xyxy

import numpy as np

TRADITIONAL = ["owlv2", "rtdetrv2", "rtdetr", "grounding-dino", "yolo-world", "yolo26"]
LVLM_REF = ["gemini-3.1-pro", "gpt-5.5", "gemini-3.5-flash", "gemma-4-26b-a4b-it"]
UNIONS = [("owlv2+rtdetrv2", ["owlv2", "rtdetrv2"]),
          ("owlv2+rtdetrv2+gdino", ["owlv2", "rtdetrv2", "grounding-dino"]),
          ("all 6 detectors", TRADITIONAL)]


def load_boxes(name: str):
    p = resolve_path(f"results/predictions/{name}.json")
    if not p.exists():
        return None
    payload = json.loads(p.read_text(encoding="utf-8"))
    return {img: [(d["bbox"], d["confidence"]) for d in dets]
            for img, dets in payload["predictions"].items()}


def nms(dets, thr=0.75):
    kept = []
    for box, score in sorted(dets, key=lambda t: -t[1]):
        if not kept or max(iou_xyxy(box, np.asarray([b for b, _ in kept],
                                                    dtype=float))) <= thr:
            kept.append((box, score))
    return kept


def oracle(by_img, gt, budget=None):
    """Greedy one-to-one GT<->proposal matching; returns (props/img, recall@.5, meanIoU)."""
    n_gt = n_prop = hits = 0
    total_iou = 0.0
    for img, sample in gt.items():
        if not sample.detections:
            continue
        props = [b for b, _ in nms(by_img.get(img, []))]
        if budget:
            props = props[:budget]
        n_gt += len(sample.detections)
        n_prop += len(props)
        if not props:
            continue
        pairs = sorted(
            (float(iou_xyxy(g.bbox, np.asarray(props, dtype=float))[pi]), gi, pi)
            for gi, g in enumerate(sample.detections) for pi in range(len(props)))
        best, used = {}, set()
        for v, gi, pi in reversed(pairs):
            if gi in best or pi in used or v <= 0:
                continue
            best[gi] = v
            used.add(pi)
        for gi in range(len(sample.detections)):
            v = best.get(gi, 0.0)
            total_iou += v
            hits += v >= 0.5
    n_img = sum(1 for s in gt.values() if s.detections)
    return n_prop / max(n_img, 1), 100 * hits / max(n_gt, 1), total_iou / max(n_gt, 1)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--budget", type=int, nargs="*", default=[40],
                    help="max proposals per image after NMS (0 = unlimited)")
    args = ap.parse_args()

    ds = load_yaml(args.dataset)
    gt = load_coco_groundtruth(ds["annotations"],
                               ds.get("splits", {}).get("eval") or None,
                               class_remap=ds.get("class_remap") or None,
                               exclude_classes=set(ds.get("exclude_classes") or []))

    sources = {n: load_boxes(n) for n in TRADITIONAL + LVLM_REF}

    def union(names):
        merged = {}
        for n in names:
            for img, dets in (sources.get(n) or {}).items():
                merged.setdefault(img, []).extend(dets)
        return merged

    for budget in args.budget:
        b = budget or None
        print(f"\n=== proposal budget: {budget or 'unlimited'} per image "
              f"(NMS@0.75) ===")
        print(f"{'source':30s}{'props/img':>11s}{'oracle recall@.5':>19s}{'mean IoU':>11s}")
        rows = ([(n, sources[n]) for n in TRADITIONAL if sources.get(n)]
                + [(lab, union(ns)) for lab, ns in UNIONS]
                + [(f"{n} (LVLM's own boxes)", sources[n])
                   for n in LVLM_REF if sources.get(n)])
        for label, boxes in rows:
            p, r, m = oracle(boxes, gt, b)
            print(f"{label:30s}{p:11.1f}{r:18.1f}%{m:11.3f}")


if __name__ == "__main__":
    main()
