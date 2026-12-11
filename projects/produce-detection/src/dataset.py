"""Load the evaluation dataset: images to run on, and COCO ground truth to
score against.

Ground truth is a single COCO-detection JSON (see data/README.md). We convert
COCO's `[x, y, w, h]` boxes into our canonical pixel `xyxy`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Optional

from PIL import Image

from .config import resolve_path
from .datamodels import Detection, ImageSample


def _read_id_list(path: Optional[str]) -> Optional[set]:
    if not path:
        return None
    p = resolve_path(path)
    if not p.exists():
        return None
    return {ln.strip() for ln in p.read_text().splitlines() if ln.strip()}


def list_images(images_dir: str, id_list: Optional[str] = None) -> List[ImageSample]:
    """Every image in `images_dir` (optionally filtered by an id list), with
    width/height read from the file. Used by run_detection when there is no GT
    yet, or to iterate images for inference."""
    root = resolve_path(images_dir)
    keep = _read_id_list(id_list)
    exts = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
    samples: List[ImageSample] = []
    for fp in sorted(root.iterdir() if root.exists() else []):
        if fp.suffix.lower() not in exts:
            continue
        image_id = fp.stem
        if keep is not None and image_id not in keep:
            continue
        with Image.open(fp) as im:
            w, h = im.size
        samples.append(ImageSample(image_id=image_id, width=w, height=h,
                                    file_name=fp.name))
    return samples


def load_coco_groundtruth(annotations: str, id_list: Optional[str] = None,
                          class_remap: Optional[Dict[str, str]] = None,
                          exclude_classes: Optional[set] = None,
                          ) -> Dict[str, ImageSample]:
    """Load COCO-format ground truth keyed by image_id (the file stem).

    Returns {image_id: ImageSample(detections=[GT boxes])}.

    `class_remap` renames a COCO category on the fly (e.g. Roboflow's unnamed
    "--" -> "상추"), and `exclude_classes` drops boxes of the given (post-remap)
    class names (e.g. the empty "Traditional-Market" supercategory). Neither
    touches the raw export on disk.
    """
    remap = class_remap or {}
    drop = {str(c) for c in (exclude_classes or set())}
    path = resolve_path(annotations)
    with open(path, "r", encoding="utf-8") as fh:
        coco = json.load(fh)

    cat_name = {c["id"]: c["name"] for c in coco.get("categories", [])}
    keep = _read_id_list(id_list)

    # image_id (int in COCO) -> ImageSample, using file stem as our string id.
    by_coco_id: Dict[int, ImageSample] = {}
    for img in coco.get("images", []):
        stem = Path(img["file_name"]).stem
        if keep is not None and stem not in keep:
            continue
        by_coco_id[img["id"]] = ImageSample(
            image_id=stem,
            width=int(img.get("width", 0)),
            height=int(img.get("height", 0)),
            file_name=img["file_name"],
        )

    for ann in coco.get("annotations", []):
        sample = by_coco_id.get(ann["image_id"])
        if sample is None:
            continue
        name = cat_name.get(ann["category_id"], str(ann["category_id"]))
        name = remap.get(name, name)            # rename e.g. "--" -> "상추"
        if name in drop:                        # skip placeholder supercategory
            continue
        x, y, w, h = ann["bbox"]                 # COCO xywh
        sample.detections.append(
            Detection(
                class_name=name,
                bbox=[x, y, x + w, y + h],
                confidence=1.0,
            )
        )

    return {s.image_id: s for s in by_coco_id.values()}
