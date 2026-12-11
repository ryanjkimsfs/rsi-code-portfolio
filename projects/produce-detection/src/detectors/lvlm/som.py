"""방법 2 — Set-of-Mark visual prompting (arXiv:2310.11441).

In the paper, SoM segments the QUERY image into candidate regions, stamps each
region with a visible number, and asks the model to answer **by mark number**
instead of by coordinates. That is the whole point: the model is relieved of
coordinate regression (which LVLMs are bad at) and only has to do the semantic
step (which they are good at). Boxes come from the segmenter.

The previous implementation in this repo was not SoM: it drew ground-truth
boxes on the five few-shot *exemplar* images and sent the query image untouched,
while also deleting the coordinate JSON that the plain ICL exemplars carried.
So it removed information relative to 방법1 and added nothing to the query —
see ANALYSIS_som_dtc_failure.md.

Region proposers are pluggable (`params.som.proposer`):

  * ``sam``    — SAM automatic mask generation. The faithful 방법2 baseline.
  * ``owlv2``  — boxes from the OWLv2 open-vocabulary detector. NOT the paper's
                 SoM; this is the "hand the LVLM a traditional detector's output
                 and let it pick" setting, kept here because it shares all the
                 marking/parsing machinery.

Proposals and the marked image are cached under ``results/cache/som/`` keyed by
render version AND proposer, so two proposers never share a file (the bug that
poisoned the DetToolChain cache).
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

from ...config import resolve_path
from ...datamodels import Detection

# v2: paper-faithful SoM rendering (translucent masks + boundaries +
# interior numeral placement) and SAM automatic mask generation at its
# published defaults instead of our own area/NMS/count filtering.
RENDER_VERSION = "v2"

# Same upscale target as the DetToolChain ruler: the test images are small
# (275x183 .. 599x385) and mark numbers have to stay legible on top of them.
TARGET_LONG_SIDE = 1024

# Region filtering defaults; every one is overridable per model via the `som:`
# block (`min_area_frac`, `max_area_frac`, `dedup_iou`, `max_marks`). GT boxes
# here have a median area of ~2.9% of the image and a 5th percentile of 0.4%,
# so the useful band is "small but not a speck" up to "not quite everything" —
# 17 of the 467 GT boxes really do cover the whole frame.
MIN_AREA_FRAC = 0.002
MAX_AREA_FRAC = 0.95
DEDUP_IOU = 0.75
MAX_MARKS = 60
_FILTER_KEYS = ("min_area_frac", "max_area_frac", "dedup_iou", "max_marks")

_FONT_CANDIDATES = (
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
)

# High-contrast, visually distinct outline colours, cycled across marks.
_PALETTE = [
    (255, 0, 0), (0, 200, 255), (255, 220, 0), (0, 255, 100),
    (255, 0, 220), (255, 140, 0), (140, 100, 255), (0, 255, 255),
]

Box = Tuple[float, float, float, float]


def _load_font(size: int):
    from PIL import ImageFont
    for path in _FONT_CANDIDATES:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def _iou(a: Box, b: Box) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    union = ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)
    return inter / union if union > 0 else 0.0


def _filter_regions(boxes: Sequence[Box], w: int, h: int,
                    priority: str = "area", cfg: Dict | None = None) -> List[Box]:
    """Drop specks, whole-image blobs and near-duplicates; cap the count.

    `priority` decides who survives de-duplication and who gets cut by the cap:
    ``"area"`` keeps the largest (right for SAM, whose masks carry no comparable
    score), ``"given"`` keeps the input order (right for detector proposals,
    which arrive sorted by confidence).

    Marks are finally ordered in raster reading order, so the numbering a model
    sees increases left-to-right, top-to-bottom — easier to refer to reliably
    than a confidence ordering.
    """
    cfg = cfg or {}
    lo = float(cfg.get("min_area_frac", MIN_AREA_FRAC))
    hi = float(cfg.get("max_area_frac", MAX_AREA_FRAC))
    dedup = float(cfg.get("dedup_iou", DEDUP_IOU))
    cap = int(cfg.get("max_marks", MAX_MARKS))

    area = float(w * h)
    kept: List[Box] = []
    ranked = (list(boxes) if priority == "given"
              else sorted(boxes, key=lambda t: -((t[2] - t[0]) * (t[3] - t[1]))))
    for b in ranked:
        frac = (b[2] - b[0]) * (b[3] - b[1]) / area
        if not (lo <= frac <= hi):
            continue
        if any(_iou(b, k) > dedup for k in kept):
            continue
        kept.append(b)
        if len(kept) >= cap:
            break
    row = max(1.0, h / 6.0)          # bucket rows so numbering reads naturally
    kept.sort(key=lambda b: (int(b[1] // row), b[0]))
    return kept


# --------------------------------------------------------------------------
# Region proposers
# --------------------------------------------------------------------------

_SAM_PIPE = None


def _segment_sam(image_path: str, w: int, h: int, cfg: Dict) -> List[tuple]:
    """SAM automatic mask generation -> [(box, score, mask), ...].

    Runs SAM's own automatic mask generator at its published defaults: its
    internal pred-IoU / stability / NMS filtering is the paper's mask set, so we
    add no area threshold or count cap of our own on this path.
    """
    global _SAM_PIPE
    import os
    # transformers otherwise tries to import its TF SAM port, which explodes on
    # a Keras-3 install; we only ever want the torch path.
    os.environ.setdefault("USE_TF", "0")
    import numpy as np

    if _SAM_PIPE is None:
        from transformers import pipeline
        _SAM_PIPE = pipeline("mask-generation",
                             model=cfg.get("sam_weights", "facebook/sam-vit-base"),
                             device=cfg.get("device", "cpu"))
    kwargs = {"points_per_batch": int(cfg.get("points_per_batch", 64))}
    # Only override SAM's defaults when a config explicitly asks to.
    for key in ("points_per_crop", "crop_n_layers", "pred_iou_thresh",
                "stability_score_thresh", "crops_nms_thresh"):
        if key in cfg:
            kwargs[key] = cfg[key]

    out = _SAM_PIPE(image_path, **kwargs)
    # `out["scores"]` is a torch tensor; `or []` would call bool() on it and
    # raise "Boolean value of Tensor with more than one value is ambiguous".
    raw_scores = out.get("scores")
    scores = [] if raw_scores is None else list(raw_scores)
    regions = []
    for i, mask in enumerate(out["masks"]):
        m = np.asarray(mask, dtype=bool)
        ys, xs = np.nonzero(m)
        if xs.size == 0:
            continue
        box = (float(xs.min()), float(ys.min()),
               float(xs.max()) + 1.0, float(ys.max()) + 1.0)
        score = float(scores[i]) if i < len(scores) else None
        regions.append((box, score, m))
    return regions


def _propose_sam(image_path: str, w: int, h: int, cfg: Dict) -> List[Box]:
    return [b for b, _, _ in _segment_sam(image_path, w, h, cfg)]


def _propose_owlv2(image_path: str, w: int, h: int, cfg: Dict) -> List[Box]:
    """Boxes from OWLv2, used purely as a class-agnostic region proposer."""
    from ..traditional.openvocab_hf import OWLv2HF
    det = OWLv2HF(name="som-proposer", params={
        "weights": cfg.get("owl_weights", "google/owlv2-base-patch16-ensemble"),
        "device": cfg.get("device", "cpu"),
        "conf": float(cfg.get("conf", 0.05)),
        "classes": cfg.get("classes") or ["vegetable", "produce", "root", "leaf"],
    })
    return [tuple(float(v) for v in d.bbox) for d in det.predict(image_path, w, h)]


@lru_cache(maxsize=8)
def _load_prediction_boxes(source: str) -> Dict[str, List[Tuple[Box, float]]]:
    """{image_id: [(box, score), ...]} from a saved results/predictions file."""
    path = resolve_path(f"results/predictions/{source}.json")
    if not path.exists():
        raise FileNotFoundError(
            f"SoM proposer needs {path}; run `scripts/run_detection.py "
            f"--model {source}` first.")
    payload = json.loads(path.read_text(encoding="utf-8"))
    return {img: [(tuple(float(v) for v in d["bbox"]),
                   float(d.get("confidence", 1.0))) for d in dets]
            for img, dets in payload["predictions"].items()}


def _propose_predictions_scored(image_path: str, w: int, h: int,
                                cfg: Dict) -> List[Tuple[Box, float]]:
    """Reuse boxes already computed by traditional detectors — the toolchain path.

    `cfg.sources` names one or more entries in results/predictions/. Their boxes
    are pooled and ranked by detector confidence; `_filter_regions` then does the
    de-duplication and the cap. Nothing is re-inferred, so adding a tool to the
    chain costs nothing once that detector has been run once.
    """
    sources = cfg.get("sources") or ["owlv2"]
    if isinstance(sources, str):
        sources = [sources]
    stem = Path(image_path).stem
    min_score = float(cfg.get("min_score", 0.0))
    pooled: List[Tuple[Box, float]] = []
    for src in sources:
        for box, score in _load_prediction_boxes(src).get(stem, []):
            if score >= min_score:
                pooled.append((box, score))
    # Highest-confidence first: _filter_regions keeps the earlier of two
    # near-duplicates, so the more confident tool wins a tie.
    pooled.sort(key=lambda t: (-t[1], t[0]))
    return pooled


def _propose_predictions(image_path: str, w: int, h: int, cfg: Dict) -> List[Box]:
    return [b for b, _ in _propose_predictions_scored(image_path, w, h, cfg)]


_PROPOSERS = {
    "sam": _propose_sam,
    "owlv2": _propose_owlv2,
    "predictions": _propose_predictions,
}

# Proposers that also return a usable detector confidence per region. Those
# scores are cached alongside the boxes so the LVLM's semantic confidence can be
# fused with the tool's geometric one (see `fuse_confidence`).
_SCORED_PROPOSERS = {"predictions": _propose_predictions_scored}


def fuse_confidence(lvlm_conf: float, tool_score: float | None,
                    mode: str = "product") -> float:
    """Combine the LVLM's semantic confidence with the detector's box score.

    The two disagree in a useful way: the detector knows whether a box is a
    crisp object, the LVLM knows whether it is the right kind of vegetable.
    Measured on gemini-3.5-flash, ranking by the product lifted class-aware
    mAP@0.5 from 0.24 (LVLM score alone) to 0.34 — the detections were already
    there, they were merely ordered badly.

    `tool_score` is None for a box the LVLM drew itself; those keep the LVLM's
    own confidence rather than being penalised for having no tool backing.
    """
    if tool_score is None:
        return lvlm_conf
    if mode == "geomean":
        # Same ranking as the product (sqrt is monotonic) and therefore the same
        # mAP, but it stays on the 0-1 scale the shared `score_threshold` was
        # picked for, so the reported precision/recall remain comparable with
        # the other methods. Prefer this over "product".
        return (max(0.0, lvlm_conf) * max(0.0, tool_score)) ** 0.5
    if mode == "product":
        return lvlm_conf * tool_score
    if mode == "mean":
        return 0.5 * (lvlm_conf + tool_score)
    if mode == "lvlm":
        return lvlm_conf
    if mode == "tool":
        return tool_score
    raise ValueError(f"unknown confidence fusion mode {mode!r}")


# --------------------------------------------------------------------------
# Rendering + caching
# --------------------------------------------------------------------------

def _mark_anchor(mask, scale: float) -> tuple:
    """Deepest interior point of a mask, in canvas coordinates.

    Set-of-Mark places each numeral *inside* its region rather than at a corner,
    so the number is unambiguously associated with what it labels and does not
    sit on top of a neighbouring region. The interior point furthest from any
    boundary is the natural choice; that is what a distance transform gives.
    """
    import numpy as np
    try:
        from scipy.ndimage import distance_transform_edt
        dist = distance_transform_edt(mask)
        y, x = np.unravel_index(int(np.argmax(dist)), dist.shape)
    except ImportError:                                   # centroid fallback
        ys, xs = np.nonzero(mask)
        y, x = float(ys.mean()), float(xs.mean())
    return float(x) * scale, float(y) * scale


def render_marks(image_path: str, regions: Sequence[Box], out_path: Path,
                 masks: Sequence = ()) -> None:
    """Render the Set-of-Mark view: region overlays plus a numeral on each.

    With `masks`, each region is drawn the way the paper does it — a translucent
    fill plus a solid boundary, with the numeral placed at the region's interior
    point. Without masks (detector proposals, which have no segmentation) the
    region is outlined as a box and the numeral is tagged at its corner.
    """
    import numpy as np
    from PIL import Image, ImageDraw

    im = Image.open(image_path).convert("RGB")
    ow, oh = im.size
    scale = max(1.0, TARGET_LONG_SIDE / max(ow, oh))
    canvas = im.resize((round(ow * scale), round(oh * scale)),
                       Image.LANCZOS).convert("RGBA")

    font_size = max(15, round(min(canvas.size) * 0.038))
    font = _load_font(font_size)
    line_w = max(2, round(font_size * 0.12))

    # --- region overlays --------------------------------------------------
    if len(masks):
        layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        for i, mask in enumerate(masks, 1):
            colour = _PALETTE[(i - 1) % len(_PALETTE)]
            m = Image.fromarray((np.asarray(mask, dtype=bool) * 255).astype("uint8"))
            m = m.resize(canvas.size, Image.NEAREST)
            tint = Image.new("RGBA", canvas.size, colour + (90,))
            layer = Image.composite(tint, layer, m)
            # solid boundary: the mask minus its erosion
            try:
                from scipy.ndimage import binary_erosion
                edge = np.asarray(mask, bool) ^ binary_erosion(
                    np.asarray(mask, bool), iterations=1)
                e = Image.fromarray((edge * 255).astype("uint8")).resize(
                    canvas.size, Image.NEAREST)
                layer = Image.composite(
                    Image.new("RGBA", canvas.size, colour + (255,)), layer, e)
            except ImportError:
                pass
        canvas = Image.alpha_composite(canvas, layer)

    draw = ImageDraw.Draw(canvas)
    if not len(masks):
        for i, (x1, y1, x2, y2) in enumerate(regions, 1):
            draw.rectangle([x1 * scale, y1 * scale, x2 * scale, y2 * scale],
                           outline=_PALETTE[(i - 1) % len(_PALETTE)], width=line_w)

    # --- numerals ---------------------------------------------------------
    for i, (x1, y1, x2, y2) in enumerate(regions, 1):
        colour = _PALETTE[(i - 1) % len(_PALETTE)]
        tag = str(i)
        _, _, tw, th = draw.textbbox((0, 0), tag, font=font)
        pad = max(2, font_size // 6)
        if len(masks) and i - 1 < len(masks):
            cx, cy = _mark_anchor(masks[i - 1], scale)
            tx, ty = cx - tw / 2 - pad, cy - th / 2 - pad
        else:
            tx, ty = x1 * scale, y1 * scale
        tx = min(max(0, tx), canvas.width - tw - 2 * pad)
        ty = min(max(0, ty), canvas.height - th - 2 * pad)
        draw.rectangle([tx, ty, tx + tw + 2 * pad, ty + th + 2 * pad],
                       fill=colour + (255,))
        draw.text((tx + pad, ty + pad), tag, fill=(0, 0, 0), font=font)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(out_path)


def marked_query(image_path: str, width: int, height: int,
                 cfg: Dict) -> Tuple[str, List[Box], List[float | None]]:
    """Return (marked_image_path, regions, tool_scores), cached on disk.

    `regions` are in ORIGINAL-image pixel xyxy — the marked image is upscaled
    for legibility, but every box handed back to the evaluator is in the frame
    the ground truth lives in. `tool_scores` is aligned with `regions` and holds
    the proposing detector's confidence, or None for a proposer (SAM) that has
    no comparable score.
    """
    proposer = cfg.get("proposer", "sam")
    if proposer not in _PROPOSERS:
        raise ValueError(f"unknown SoM proposer {proposer!r}; "
                         f"known: {sorted(_PROPOSERS)}")
    stem = Path(image_path).stem
    # The cache key names every input that changes the marks — proposer AND the
    # tools it pooled. Keying on too little is what poisoned the DTC cache.
    key = proposer
    if proposer == "predictions":
        sources = cfg.get("sources") or ["owlv2"]
        key += "-" + "+".join(sorted([sources] if isinstance(sources, str)
                                     else sources))
    # Any filter override changes which regions survive, so it belongs in the
    # key too. Runs that take the defaults keep the plain, unsuffixed path.
    overrides = "_".join(f"{k}{cfg[k]}" for k in _FILTER_KEYS if k in cfg)
    if overrides:
        key += "__" + overrides
    base = resolve_path("results/cache/som") / RENDER_VERSION / key
    img_out = base / f"{stem}.jpg"
    json_out = base / f"{stem}.regions.json"

    if json_out.exists() and img_out.exists():
        cached = json.loads(json_out.read_text())
        if isinstance(cached, dict):
            regions = [tuple(b) for b in cached["regions"]]
            return str(img_out), regions, list(cached["scores"])
        regions = [tuple(b) for b in cached]      # legacy: boxes only
        return str(img_out), regions, [None] * len(regions)

    masks = ()
    if proposer == "sam":
        # Paper defaults: SAM's automatic mask generator already applies its own
        # pred-IoU / stability / NMS filtering, so we add none. Marks are simply
        # numbered in raster reading order.
        segs = _segment_sam(str(image_path), width, height, cfg)
        row = max(1.0, height / 6.0)
        segs.sort(key=lambda t: (int(t[0][1] // row), t[0][0]))
        regions = [b for b, _, _ in segs]
        scores = [s for _, s, _ in segs]
        masks = [m for _, _, m in segs]
    else:
        scorer = _SCORED_PROPOSERS.get(proposer)
        if scorer is not None:
            scored = scorer(str(image_path), width, height, cfg)
            by_box = {}
            for box, score in scored:             # first (highest) score wins
                by_box.setdefault(tuple(box), score)
            raw = [b for b, _ in scored]
            priority = "given"
        else:
            raw = _PROPOSERS[proposer](str(image_path), width, height, cfg)
            by_box = {}
            priority = "area"
        regions = _filter_regions(raw, width, height, priority=priority, cfg=cfg)
        scores = [by_box.get(tuple(b)) for b in regions]

    render_marks(str(image_path), regions, img_out, masks=masks)
    json_out.parent.mkdir(parents=True, exist_ok=True)
    json_out.write_text(
        json.dumps({"regions": [list(b) for b in regions], "scores": scores}),
        encoding="utf-8")
    return str(img_out), regions, scores


def text_query(image_path: str, width: int, height: int,
               cfg: Dict) -> Tuple[str, List[Box], List[float | None], str]:
    """Prior-injection ablation: same proposals as Set-of-Mark, but delivered as
    a TEXT list of pixel boxes over the PLAIN image instead of drawn marks.

    Returns (original_image_path, regions, tool_scores, region_text). Reuses
    marked_query's proposer + cache, then ignores the marked image. Tests whether
    the object prior needs to be *painted onto* the image (SoM) or can be handed
    to the model as coordinates."""
    _, regions, scores = marked_query(image_path, width, height, cfg)
    lines = [f"Region {i + 1}: bounding box [x1={int(b[0])}, y1={int(b[1])}, "
             f"x2={int(b[2])}, y2={int(b[3])}] (pixels)"
             for i, b in enumerate(regions)]
    return str(image_path), regions, scores, "\n".join(lines)


# --------------------------------------------------------------------------
# Parsing
# --------------------------------------------------------------------------

_MARK_KEYS = ("mark", "mark_id", "id", "number", "num", "region")
_CLASS_KEYS = ("class", "label", "name", "category", "class_name")
_CONF_KEYS = ("confidence", "score", "conf", "probability", "prob")


_BOX_KEYS = ("bbox", "box_2d", "box", "bounding_box", "box2d")


def parse_mark_output(raw: str, regions: Sequence[Box], *,
                      allow_freehand: bool = False,
                      img_w: int = 0, img_h: int = 0,
                      coord_order: str = "xyxy",
                      coord_norm: str = "pixel",
                      tool_scores: Sequence[float | None] | None = None,
                      confidence: str = "lvlm") -> List[Detection]:
    """Turn `[{"mark": 3, "class": "..."}]` into detections using `regions`.

    Marks the model invents (out of range) are dropped rather than raising:
    a hallucinated number is a wrong answer, not a crash. A mark claimed twice
    for different classes is kept once per class — the box is the same region,
    and class-aware scoring will charge the wrong one as a false positive.

    With `allow_freehand`, an entry may instead carry its own `bbox` for an
    instance no mark covers. That is the hybrid setting: the model takes the
    tool's boxes where they are right and falls back to its own where the tool
    missed something, rather than being locked into one or the other.
    """
    from ...parsing import extract_json_array, _to_pixels

    items = extract_json_array(raw)
    if not items:
        return []

    def _first(d, keys):
        for k in keys:
            if k in d:
                return d[k]
        return None

    order_is_yx = coord_order.lower() in ("yxyx", "yxhw_corners", "yx")
    seen = set()
    out: List[Detection] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        cls = _first(item, _CLASS_KEYS)
        if cls is None:
            continue
        conf = _first(item, _CONF_KEYS)
        try:
            conf = float(conf) if conf is not None else 1.0
        except (TypeError, ValueError):
            conf = 1.0

        mark = _first(item, _MARK_KEYS)
        idx = None
        if mark is not None:
            try:
                idx = int(str(mark).strip().lstrip("#"))
            except ValueError:
                idx = None

        if idx is not None and 1 <= idx <= len(regions):
            key = (idx, str(cls).strip().lower())
            if key in seen:
                continue
            seen.add(key)
            tool = tool_scores[idx - 1] if tool_scores else None
            out.append(Detection(class_name=str(cls),
                                 bbox=[float(v) for v in regions[idx - 1]],
                                 confidence=fuse_confidence(conf, tool,
                                                            confidence)))
        elif allow_freehand:
            box = _first(item, _BOX_KEYS)
            pixels = _to_pixels(box, coord_norm, img_w, img_h, order_is_yx)
            if pixels is None:
                continue
            out.append(Detection(class_name=str(cls), bbox=pixels,
                                 confidence=conf))
    return out
