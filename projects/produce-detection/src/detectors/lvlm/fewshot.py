"""Build a fixed few-shot support set for in-context LVLM detection.

Method "one_per_class": pick one clean, single-class image per GT class from a
labeled split (the COCO `train` split) and render its ground-truth boxes as the
exact JSON the model is asked to produce. The same K exemplars are prepended to
every query image (image + its detections), teaching the model both *what* the
target classes look like and *how* to format the answer.

Coordinate note: exemplar boxes are emitted in the SAME convention the model's
output is parsed with (`coord_order` / `coord_norm` from models.yaml) — the exact
inverse of `parsing._to_pixels` — so an exemplar round-trips to its own GT box
and the examples reinforce, never fight, the model's native box format.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Tuple

from ...config import load_yaml, resolve_path
from ...dataset import load_coco_groundtruth

# Prefer exemplars with a moderate number of boxes: enough to be informative,
# few enough to stay a clean, readable demonstration.
_IDEAL_BOXES = 4


def _box_to_model_coords(bbox_xyxy, coord_order: str, coord_norm: str,
                         w: int, h: int) -> List[float]:
    """Inverse of parsing._to_pixels: pixel xyxy -> the model's raw box numbers."""
    x1, y1, x2, y2 = bbox_xyxy
    if coord_norm == "pixel":
        sx = sy = 1.0
    elif coord_norm == "unit":
        sx, sy = float(w), float(h)
    elif coord_norm == "thousand":
        sx, sy = w / 1000.0, h / 1000.0
    else:
        raise ValueError(f"unknown coord_norm: {coord_norm!r}")
    x1s, y1s, x2s, y2s = x1 / sx, y1 / sy, x2 / sx, y2 / sy
    if coord_order.lower() in ("yxyx", "yx", "yxhw_corners"):
        vals = [y1s, x1s, y2s, x2s]      # [ymin, xmin, ymax, xmax]
    else:
        vals = [x1s, y1s, x2s, y2s]
    if coord_norm == "thousand":
        return [round(v) for v in vals]
    if coord_norm == "unit":
        return [round(v, 4) for v in vals]
    return [round(v, 1) for v in vals]


def _class_candidates(samples: Dict, cls: str) -> List:
    """Single-class images for `cls` (fallback: any image containing it), by id."""
    cands = [s for s in samples.values()
             if {d.class_name for d in s.detections} == {cls}]
    if not cands:
        cands = [s for s in samples.values()
                 if any(d.class_name == cls for d in s.detections)]
    cands.sort(key=lambda s: s.image_id)
    return cands


def _select_one_per_class(samples: Dict, classes: List[str]) -> List:
    """Deterministically pick one single-class exemplar per class -> [(cls, sample)]."""
    chosen = []
    for cls in classes:
        cands = _class_candidates(samples, cls)
        if not cands:
            continue
        # the one whose box count is closest to ideal (stable tie-break by id).
        best = min(cands, key=lambda s: (abs(len([d for d in s.detections
                                                  if d.class_name == cls]) - _IDEAL_BOXES),
                                         s.image_id))
        chosen.append((cls, best))
    return chosen


def _select_n_per_class(samples: Dict, classes: List[str], n: int) -> List:
    """ManyICL demo selection: the first `n` single-class images per class.

    Mirrors the reference repo, which iterates demo_df rows and takes the first
    num_shot_per_class positives per class. Returned interleaved-by-class then
    shuffled deterministically at render time.
    """
    chosen = []
    for cls in classes:
        for s in _class_candidates(samples, cls)[:n]:
            chosen.append((cls, s))
    return chosen


@lru_cache(maxsize=4)
def _dataset_class_handling(dataset_cfg: str) -> Tuple[tuple, dict, frozenset]:
    ds = load_yaml(dataset_cfg)
    classes = tuple(ds.get("classes") or [])
    remap = ds.get("class_remap") or {}
    exclude = frozenset(ds.get("exclude_classes") or [])
    return classes, remap, exclude


def build_support(few_shot: dict, coord_order: str, coord_norm: str,
                  box_key: str = "bbox") -> List[Tuple[str, str]]:
    """Return [(exemplar_image_path, exemplar_detections_json), ...].

    `few_shot` comes from a model's params.few_shot block and provides the
    labeled split to draw from (images_dir + annotations) and num_examples.
    """
    import json

    images_dir = few_shot["images_dir"]
    annotations = few_shot["annotations"]
    dataset_cfg = few_shot.get("dataset", "configs/dataset.yaml")
    classes, remap, exclude = _dataset_class_handling(dataset_cfg)

    method = few_shot.get("method", "one_per_class")
    samples = load_coco_groundtruth(annotations, None, class_remap=dict(remap),
                                    exclude_classes=set(exclude))
    if method == "one_per_class":
        exemplars = _select_one_per_class(samples, list(classes))
    elif method == "many_icl":
        # ManyICL (arXiv:2405.09798): many demos per class. num_shot_per_class
        # demonstrations per class, deterministically shuffled so the classes
        # are interleaved rather than blocked (as the reference repo does).
        import random
        n = int(few_shot.get("num_shot_per_class", 5))
        exemplars = _select_n_per_class(samples, list(classes), n)
        random.Random(66).shuffle(exemplars)     # reference uses random_state 66
    else:
        raise ValueError(
            f"unknown few-shot method {method!r}. (Set-of-Mark used to live here "
            f"as a 'set_of_mark' method that annotated the exemplars; it is now "
            f"implemented properly on the query image in som.py.)")

    root = resolve_path(images_dir)
    out: List[Tuple[str, str]] = []
    for cls, s in exemplars:
        # 방법 1: exemplar is the plain image + its boxes written as JSON.
        rows = [{
            "class": d.class_name,
            box_key: _box_to_model_coords(d.bbox, coord_order, coord_norm,
                                          s.width, s.height),
            "confidence": 1.0,
        } for d in s.detections]
        text = "Detections in this image: " + json.dumps(rows, ensure_ascii=False)
        out.append((str(root / s.file_name), text))
    return out
