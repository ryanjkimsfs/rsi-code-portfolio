#!/usr/bin/env python3
"""Precompute Set-of-Mark region proposals + marked images for every eval image.

The proposer (SAM by default) is a heavyweight CPU model. `run_detection.py`
runs LVLM queries in a thread pool, so letting the proposer run lazily inside
`predict()` would fire N copies of SAM concurrently and thrash. Run this once
per proposer first; the LVLM runs then just hit the cache.

    python scripts/precompute_som.py                     # SAM, from models.yaml
    python scripts/precompute_som.py --proposer owlv2
    python scripts/precompute_som.py --limit 3 --preview results/figures/som

Output: results/cache/som/<version>/<proposer>/<stem>.jpg + .regions.json
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from tqdm import tqdm

from src.config import load_yaml, resolve_path
from src.dataset import list_images
from src.detectors.lvlm.som import marked_query


def _som_cfg_from_models(models_cfg: str) -> dict:
    """Reuse the `som:` block of the first model that declares one."""
    cfg = load_yaml(models_cfg)
    for entry in cfg.get("models", []):
        som = (entry.get("params") or {}).get("som")
        if som:
            return dict(som)
    return {}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--models", default="configs/models.yaml")
    ap.add_argument("--proposer", help="override the proposer in models.yaml")
    ap.add_argument("--limit", type=int, default=0, help="only N images")
    ap.add_argument("--preview", help="also copy marked images to this folder")
    args = ap.parse_args()

    ds = load_yaml(args.dataset)
    samples = list_images(ds["images_dir"], ds.get("splits", {}).get("eval") or None)
    if args.limit:
        samples = samples[: args.limit]

    cfg = _som_cfg_from_models(args.models)
    if args.proposer:
        cfg["proposer"] = args.proposer
    proposer = cfg.get("proposer", "sam")

    root = resolve_path(ds["images_dir"])
    preview = resolve_path(args.preview) if args.preview else None
    if preview:
        preview.mkdir(parents=True, exist_ok=True)

    counts = []
    for s in tqdm(samples, desc=f"som/{proposer}", unit="img"):
        path, regions, _ = marked_query(str(root / (s.file_name or s.image_id)),
                                        s.width, s.height, cfg)
        counts.append(len(regions))
        if preview:
            shutil.copy(path, preview / Path(path).name)

    n = len(counts) or 1
    print(f"{len(counts)} images, {sum(counts)} regions "
          f"(mean {sum(counts)/n:.1f}, min {min(counts, default=0)}, "
          f"max {max(counts, default=0)}) -> "
          f"results/cache/som/*/{proposer}/")


if __name__ == "__main__":
    main()
