#!/usr/bin/env python3
"""Dry-run every enabled model WITHOUT calling any API.

Answers "will a full run actually work?" before spending credit: builds each
detector, renders its prompt, and exercises whatever image preprocessing it
declares (ruler overlay, tiles, Set-of-Mark proposals) on one real image. The
only thing it does not do is the network call.

    python scripts/preflight.py
    python scripts/preflight.py --only toolrank

Exit code is non-zero if any model fails, so this can gate a batch run.
"""

from __future__ import annotations

import argparse
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import load_yaml, resolve_path
from src.dataset import list_images
from src.detectors import build_detector


def check(entry, defaults, sample, images_dir) -> tuple:
    """Return (ok, note). Never raises — a failure here is the point."""
    name = entry["name"]
    det = build_detector(entry, defaults)
    params = entry.get("params", {}) or {}
    path = str(resolve_path(images_dir) / (sample.file_name or sample.image_id))
    notes = []

    if entry.get("family") == "lvlm":
        text = det.prompt                       # raises if a marker is unfilled
        for marker in ("__CLASS_LIST__", "__COORD_SCALE__"):
            if marker in text:
                return False, f"prompt still contains {marker}"
        notes.append(f"prompt {len(text)}ch")

        pre = params.get("preprocess")
        if pre == "grid_overlay":
            from src.detectors.lvlm.scaffolding import gridded_query, tiled_queries
            gridded_query(path, det.coord_norm)
            tiles = int(params.get("dtc_tiles", 1))
            views = 1
            if tiles > 1:
                views += len(tiled_queries(path, det.coord_norm, tiles,
                                           float(params.get("dtc_overlap", 0.15))))
            notes.append(f"{views} view(s)/image")
        elif pre == "set_of_mark":
            from src.detectors.lvlm.som import marked_query
            cfg = params.get("som") or {}
            _, regions, scores = marked_query(path, sample.width, sample.height, cfg)
            if not regions:
                notes.append("0 regions on this image")
            scored = sum(1 for s in scores if s is not None)
            notes.append(f"{len(regions)} marks ({scored} scored), "
                         f"proposer={cfg.get('proposer', 'sam')}")
            if cfg.get("confidence", "lvlm") != "lvlm" and scored == 0:
                return False, ("confidence fusion requested but the proposer "
                               "returns no tool scores")
        if params.get("few_shot"):
            n = len(det._support_examples() or [])
            notes.append(f"{n} exemplars")
            if n == 0:
                return False, "few_shot configured but no exemplars were built"

    return True, ", ".join(notes)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--config", default="configs/models.yaml")
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--only", default="", help="only models whose name contains this")
    args = ap.parse_args()

    models_cfg = load_yaml(args.config)
    defaults = models_cfg.get("defaults", {})
    ds = load_yaml(args.dataset)
    samples = list_images(ds["images_dir"], ds.get("splits", {}).get("eval") or None)
    if not samples:
        raise SystemExit(f"no images in {ds['images_dir']}")
    sample = samples[0]

    failed = []
    for entry in models_cfg["models"]:
        name = entry["name"]
        if args.only and args.only not in name:
            continue
        if not entry.get("enabled", True):
            print(f"  skip  {name}  (disabled)")
            continue
        try:
            ok, note = check(entry, defaults, sample, ds["images_dir"])
        except Exception as e:  # noqa: BLE001 - reporting is the job
            ok, note = False, f"{type(e).__name__}: {e}"
            traceback.print_exc(limit=2)
        print(f"  {'ok  ' if ok else 'FAIL'}  {name:32s} {note}")
        if not ok:
            failed.append(name)

    print(f"\n{len(failed)} failed" if failed else "\nall models preflight OK")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
