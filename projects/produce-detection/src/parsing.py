"""Turn messy LVLM text output into clean `Detection` objects.

LVLMs rarely return perfectly clean JSON. They wrap it in ```json fences, add a
sentence before/after, use different key names (`box_2d` vs `bbox`), a different
coordinate order (`[ymin, xmin, ymax, xmax]` for Gemini vs the `[x1,y1,x2,y2]`
we ask for), and a different coordinate scale (0-1, 0-1000, or raw pixels).

This module absorbs all of that so the rest of the pipeline sees only canonical
absolute-pixel `xyxy` detections. The per-model conventions come from
`configs/models.yaml` (`coord_order`, `coord_norm`).
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

from .datamodels import Detection

# Accepted key aliases in the model's JSON objects.
_BOX_KEYS = ("bbox", "box_2d", "box", "bounding_box", "boxes", "box2d")
_CLASS_KEYS = ("class", "label", "name", "category", "class_name")
_CONF_KEYS = ("confidence", "score", "conf", "probability", "prob")


def extract_json_array(text: str) -> Optional[List[Any]]:
    """Best-effort extraction of the first JSON array from arbitrary text."""
    if text is None:
        return None
    # Strip code fences like ```json ... ```
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)

    # Try a straight parse first.
    try:
        obj = json.loads(text)
        if isinstance(obj, list):
            return obj
        if isinstance(obj, dict):  # sometimes {"detections": [...]}
            for v in obj.values():
                if isinstance(v, list):
                    return v
    except json.JSONDecodeError:
        pass

    # Fall back to the substring between the first '[' and the last ']'.
    start, end = text.find("["), text.rfind("]")
    if start != -1 and end != -1 and end > start:
        snippet = text[start : end + 1]
        # Tolerate trailing commas: [ {...}, ] -> [ {...} ]
        snippet = re.sub(r",\s*([\]}])", r"\1", snippet)
        try:
            obj = json.loads(snippet)
            if isinstance(obj, list):
                return obj
        except json.JSONDecodeError:
            return None
    return None


def _first(d: Dict[str, Any], keys) -> Any:
    for k in keys:
        if k in d:
            return d[k]
    return None


def _to_pixels(box: List[float], coord_norm: str, img_w: int, img_h: int,
               order_is_yx: bool) -> Optional[List[float]]:
    """Convert a 4-number box to absolute-pixel xyxy."""
    if box is None or len(box) != 4:
        return None
    a, b, c, d = (float(v) for v in box)
    # Reorder to xyxy first (order refers to the *scaled* numbers, scale later).
    x1, y1, x2, y2 = (b, a, d, c) if order_is_yx else (a, b, c, d)

    if coord_norm == "pixel":
        sx = sy = 1.0
    elif coord_norm == "unit":       # 0-1
        sx, sy = float(img_w), float(img_h)
    elif coord_norm == "thousand":   # 0-1000 (Gemini)
        sx, sy = img_w / 1000.0, img_h / 1000.0
    else:
        raise ValueError(f"unknown coord_norm: {coord_norm!r}")

    return [x1 * sx, y1 * sy, x2 * sx, y2 * sy]


def parse_lvlm_output(
    text: str,
    img_w: int,
    img_h: int,
    coord_order: str = "xyxy",
    coord_norm: str = "pixel",
) -> List[Detection]:
    """Parse raw model text into canonical pixel-space detections.

    Malformed items are skipped rather than raising, so one bad box does not
    lose the whole image's predictions.
    """
    items = extract_json_array(text)
    if not items:
        return []

    order_is_yx = coord_order.lower() in ("yxyx", "yxhw_corners", "yx")
    out: List[Detection] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        box = _first(item, _BOX_KEYS)
        cls = _first(item, _CLASS_KEYS)
        conf = _first(item, _CONF_KEYS)
        pixels = _to_pixels(box, coord_norm, img_w, img_h, order_is_yx)
        if pixels is None or cls is None:
            continue
        try:
            out.append(
                Detection(
                    class_name=str(cls),
                    bbox=pixels,
                    confidence=float(conf) if conf is not None else 1.0,
                )
            )
        except (ValueError, TypeError):
            continue
    return out
