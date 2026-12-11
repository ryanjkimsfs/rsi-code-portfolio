#!/usr/bin/env python3
"""Run ONE model over the evaluation images and save its predictions.

Examples:
    python scripts/run_detection.py --list
    python scripts/run_detection.py --model yolo26
    python scripts/run_detection.py --model gemini-3.1-pro --limit 5

Output: results/predictions/<model>.json  (see src/pipeline.py for the format)
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

# Make `src` importable when run as a script.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import load_yaml
from src.dataset import list_images
from src.detectors import build_detector
from src.pipeline import run_detector, save_predictions


def find_entry(models_cfg, name):
    for e in models_cfg["models"]:
        if e["name"] == name:
            return e
    raise SystemExit(f"model {name!r} not found. Try --list.")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--config", default="configs/models.yaml")
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--model", help="model name from models.yaml")
    ap.add_argument("--list", action="store_true", help="list models and exit")
    ap.add_argument("--limit", type=int, default=0, help="run only N images (smoke test)")
    ap.add_argument("--workers", type=int, default=0,
                    help="concurrent inference requests. 0 = auto (LVLMs run "
                         "several in parallel to use the rate-limit budget; "
                         "local detectors stay sequential)")
    ap.add_argument("--out", default="results/predictions/{model}.json")
    ap.add_argument("--force", action="store_true",
                    help="overwrite an existing prediction file even if this "
                         "run found detections in fewer images")
    args = ap.parse_args()

    models_cfg = load_yaml(args.config)
    if args.list:
        print(f"{'model':24} {'family':12} {'shot':5} enabled")
        for e in models_cfg["models"]:
            print(f"{e['name']:24} {e['family']:12} {e.get('shot','zero'):5} "
                  f"{e.get('enabled', True)}")
        return
    if not args.model:
        raise SystemExit("--model is required (or use --list)")

    ds = load_yaml(args.dataset)
    samples = list_images(ds["images_dir"], ds.get("splits", {}).get("eval") or None)
    if not samples:
        raise SystemExit(f"no images found in {ds['images_dir']} — see data/README.md")
    if args.limit:
        samples = samples[: args.limit]

    entry = find_entry(models_cfg, args.model)
    detector = build_detector(entry, models_cfg.get("defaults", {}))

    # Auto: parallelise API-bound LVLMs (well under the RPM cap), keep local
    # detectors sequential. Explicit --workers wins.
    if args.workers > 0:
        workers = args.workers
    else:
        workers = 10 if entry.get("family") == "lvlm" else 1
    print(f"Running {detector} over {len(samples)} images "
          f"({workers} worker{'s' if workers > 1 else ''})...")

    predictions = run_detector(detector, samples, ds["images_dir"], max_workers=workers)
    out_path = args.out.format(model=args.model)
    save_predictions(out_path, args.model, entry["family"], predictions,
                     force=args.force)
    print(f"Saved -> {out_path}")


if __name__ == "__main__":
    main()
