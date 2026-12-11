"""Shared machinery for prompting an LVLM as an object detector.

Concrete backends only implement `_generate(image_path, prompt) -> str` (the raw
model text). This base class handles the prompt, the retry, and — crucially —
converting the model's free-form JSON into canonical detections using the
per-model coordinate conventions declared in models.yaml.
"""

from __future__ import annotations

import base64
import json
import mimetypes
from functools import lru_cache
from pathlib import Path
from typing import List

from ...config import load_yaml, resolve_path
from ...datamodels import Detection
from ...parsing import parse_lvlm_output
from ..base import BaseDetector

# Marker in a prompt template that gets replaced with the target class list,
# rendered from a class-synonyms YAML. Lets us prompt an LVLM with a *closed*
# vocabulary (the GT classes + their aliases) instead of pure open-vocab.
CLASS_LIST_MARKER = "__CLASS_LIST__"

# Marker replaced with a description of the coordinate scale the model must
# answer in. Scaffolded prompts (DetToolChain) show a ruler whose tick labels
# are drawn in this scale, and the model has to be told which one it is —
# getting this wrong is silent and catastrophic, because the parser decodes with
# `coord_norm` regardless of what the model actually meant.
COORD_SCALE_MARKER = "__COORD_SCALE__"

_COORD_SCALE_TEXT = {
    "thousand": (
        "The ruler is labeled on a normalized 0-1000 scale in BOTH axes: the "
        "left edge of the picture is x=0 and the right edge is x=1000, the top "
        "edge is y=0 and the bottom edge is y=1000. Report every coordinate on "
        "this 0-1000 scale."),
    "pixel": (
        "The ruler is labeled in PIXELS of the original image. The top-left "
        "corner of the picture is (0, 0); the last tick label along the top "
        "edge is the image width and the last one down the left edge is the "
        "image height. Report every coordinate in these original-image pixels, "
        "and never report a number larger than those two final tick labels."),
    "unit": (
        "The ruler is labeled on a normalized 0-1 scale in BOTH axes: the left "
        "edge of the picture is x=0 and the right edge is x=1, the top edge is "
        "y=0 and the bottom edge is y=1. Report every coordinate on this 0-1 "
        "scale."),
}

# The prompt is the same for every image, so cache the file read.
@lru_cache(maxsize=8)
def _read_prompt(prompt_file: str) -> str:
    return resolve_path(prompt_file).read_text(encoding="utf-8")


@lru_cache(maxsize=4)
def _render_class_block(vocab_file: str) -> str:
    """Turn a class-synonyms YAML into a bulleted 'class (aliases)' list.

    `<gt_class>: [alias, ...]` becomes `- <gt_class> (alias, alias, ...)`, in
    file order, so the model is told exactly which classes to detect and what to
    call them. Aliases double as recognition hints and, since evaluate.py scores
    through the same synonyms file, whichever listed form the model echoes still
    resolves to the GT class.
    """
    raw = load_yaml(resolve_path(vocab_file)) or {}
    lines = []
    for gt_class, aliases in raw.items():
        alias_str = ", ".join(str(a) for a in (aliases or []))
        lines.append(f"- {gt_class}" + (f" ({alias_str})" if alias_str else ""))
    return "\n".join(lines)


def _iou(a, b) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    union = ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter)
    return inter / union if union > 0 else 0.0


def encode_image_data_url(image_path: str | Path) -> str:
    """Return a data: URL (base64) for the image, for OpenAI-style APIs."""
    p = Path(image_path)
    mime = mimetypes.guess_type(p.name)[0] or "image/jpeg"
    b64 = base64.b64encode(p.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


class BaseLVLM(BaseDetector):
    family = "lvlm"

    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self.coord_order = self.params.get("coord_order", "xyxy")
        self.coord_norm = self.params.get("coord_norm", "pixel")
        self.few_shot = self.params.get("few_shot") or None
        self._examples = None            # lazily built support set (few-shot only)

    def _support_examples(self):
        """Fixed few-shot exemplars as [(image_path, detections_json), ...], or
        None for zero-shot. Built once, then reused for every query image."""
        if not self.few_shot:
            return None
        if self._examples is None:
            from .fewshot import build_support
            # Gemini-family boxes are box_2d/yxyx; xyxy models use bbox.
            box_key = "box_2d" if self.coord_order.lower().startswith("yx") else "bbox"
            self._examples = build_support(self.few_shot, self.coord_order,
                                           self.coord_norm, box_key=box_key)
        return self._examples

    @property
    def prompt(self) -> str:
        return self.render_prompt(self.prompt_file)

    def render_prompt(self, prompt_file: str | None, **extra) -> str:
        """Fill a prompt template's markers. `extra` supplies per-call values
        (e.g. CURRENT_BOXES for a debugging round)."""
        if not prompt_file:
            raise ValueError(f"{self.name}: no prompt_file configured")
        text = _read_prompt(prompt_file)
        # Closed-vocab prompts carry a marker we fill from the synonyms file
        # (path overridable per-model via params.class_vocab).
        if CLASS_LIST_MARKER in text:
            vocab = self.params.get("class_vocab", "configs/class_synonyms.yaml")
            text = text.replace(CLASS_LIST_MARKER, _render_class_block(vocab))
        if COORD_SCALE_MARKER in text:
            try:
                scale_text = _COORD_SCALE_TEXT[self.coord_norm]
            except KeyError:  # pragma: no cover - guarded by models.yaml
                raise ValueError(
                    f"{self.name}: prompt {prompt_file} needs a coordinate-"
                    f"scale description but coord_norm={self.coord_norm!r} is "
                    f"unknown (expected one of {sorted(_COORD_SCALE_TEXT)})")
            text = text.replace(COORD_SCALE_MARKER, scale_text)
        for key, value in extra.items():
            text = text.replace(f"__{key}__", value)
        return text

    def _generate(self, image_path: str | Path, prompt: str, examples=None) -> str:
        """Backend-specific call returning the model's raw text. Override me.

        `examples`, when given, are few-shot (image_path, detections_json) pairs
        to present before the query image."""
        raise NotImplementedError

    def _generate_with_retry(self, image_path, prompt, examples=None,
                             retries=3, base_delay=1.0):
        """Call the backend, retrying transient errors (rate limits, hiccups)
        with exponential backoff so one blip doesn't sink a whole run."""
        import time
        last = None
        for attempt in range(retries):
            try:
                return self._generate(image_path, prompt, examples=examples)
            except Exception as e:  # noqa: BLE001 - backend-agnostic
                last = e
                msg = str(e).lower()
                # An exhausted balance also arrives as 429, but no amount of
                # backoff fixes it — retrying just burns minutes and buries the
                # one line the user needs to read.
                if any(s in msg for s in ("credits are depleted", "billing",
                                          "insufficient_quota", "exceeded your current quota")):
                    raise RuntimeError(
                        f"{self.name}: the API account is out of credit, so no "
                        f"further calls can succeed. Original error: {e}") from e
                transient = any(s in msg for s in (
                    "429", "rate", "quota", "timeout", "timed out", "503",
                    "500", "overloaded", "unavailable", "connection"))
                if attempt == retries - 1 or not transient:
                    raise
                time.sleep(base_delay * (2 ** attempt))
        raise last  # pragma: no cover

    def _detect_one(self, query, width, height, prompt=None) -> List[Detection]:
        """One model call on one (already prepared) image -> parsed detections."""
        raw = self._generate_with_retry(query, prompt or self.prompt,
                                        examples=self._support_examples())
        return parse_lvlm_output(raw, img_w=width, img_h=height,
                                 coord_order=self.coord_order,
                                 coord_norm=self.coord_norm)

    def _detect_view(self, image_path, view_path, width, height,
                     crop=None, tag="full") -> List[Detection]:
        """Detect on one view, then run DetToolChain's debugging rounds on it.

        Each round re-renders the view with the current boxes drawn on it and
        asks the model to delete, tighten, rename, or add. A round that returns
        nothing parseable is treated as "no change" rather than as a wipe — an
        empty answer is far more likely to be a formatting slip than a genuine
        claim that the image is empty.
        """
        from .scaffolding import debug_view

        dets = self._detect_one(view_path, width, height)
        rounds = int(self.params.get("dtc_debug_rounds", 0))
        debug_file = self.params.get("debug_prompt_file",
                                     "configs/prompts/dettoolchain_debug.txt")
        for r in range(1, rounds + 1):
            listing = json.dumps(
                [{"id": i, "class": d.class_name,
                  "bbox": [round(v, 1) for v in d.bbox]}
                 for i, d in enumerate(dets, 1)], ensure_ascii=False)
            view = debug_view(str(image_path), self.coord_norm, dets, r,
                              crop=crop, tag=tag)
            revised = self._detect_one(
                view, width, height,
                prompt=self.render_prompt(debug_file, CURRENT_BOXES=listing))
            if revised:
                dets = revised
        return dets

    @staticmethod
    def _merge(detection_lists, iou_thr: float = 0.6,
               vote_weight: bool = False) -> List[Detection]:
        """Pool detections from several views, de-duplicate, and re-rank by agreement.

        Tiles overlap and the whole-image view sees the same objects again, so a
        real instance tends to be reported by more than one view while a
        hallucination usually is not. Plain NMS throws that away — it keeps the
        most confident copy and forgets how many views agreed.

        This matters because tiling fixes coverage but not ordering: on
        gemini-3.5-flash it lifted per-GT best IoU from 0.046 to 0.173 (better
        than zero-shot's 0.078) while mAP stayed flat, exactly the symptom of a
        good detection set in a bad order.

        `vote_weight` scales each cluster's confidence by the fraction of views
        that voted for it. Measured on gemini-3.5-flash this made things worse
        (mAP@0.5 0.1117 -> 0.0931): most real instances fall inside a single
        tile, so agreement counts near-uniformly 1 and the weighting only adds
        noise. Off by default; kept because it is the obvious thing to try.
        """
        n_views = max(1, len(detection_lists))
        pooled = [d for lst in detection_lists for d in lst]
        pooled.sort(key=lambda d: -d.confidence)

        kept: List[Detection] = []
        votes: List[int] = []
        for d in pooled:
            for i, k in enumerate(kept):
                if k.class_name == d.class_name and _iou(d.bbox, k.bbox) > iou_thr:
                    votes[i] += 1
                    break
            else:
                kept.append(d)
                votes.append(1)

        if vote_weight:
            for d, v in zip(kept, votes):
                d.confidence *= v / n_views
        return kept

    def predict(self, image_path, width, height) -> List[Detection]:
        query = image_path
        preprocess = self.params.get("preprocess")

        # 방법 2 (Set-of-Mark): segment the query into numbered candidate
        # regions and let the model answer by mark number. The boxes come from
        # the segmenter, so nothing here goes through coordinate parsing.
        if preprocess == "set_of_mark":
            from .som import marked_query, parse_mark_output
            som_cfg = self.params.get("som") or {}
            # Prior-injection ablation: "text" hands the model the region boxes
            # as coordinates over the plain image instead of drawn marks.
            if som_cfg.get("injection") == "text":
                from .som import text_query
                query, regions, tool_scores, region_block = text_query(
                    str(image_path), width, height, som_cfg)
                # Text injection carries its own region-list prompt, independent
                # of the entry's prompt_file — so `injection: text` alone flips a
                # Set-of-Mark entry to the text variant.
                tp = som_cfg.get("text_prompt",
                                 "configs/prompts/toolrank_text_detection.txt")
                prompt = self.render_prompt(tp, REGIONS=region_block)
            else:
                query, regions, tool_scores = marked_query(str(image_path), width,
                                                           height, som_cfg)
                prompt = self.prompt
            raw = self._generate_with_retry(query, prompt,
                                            examples=self._support_examples())
            return parse_mark_output(
                raw, regions,
                tool_scores=tool_scores,
                confidence=som_cfg.get("confidence", "lvlm"),
                # Hybrid ("ours"): the model may also emit its own box for an
                # instance no mark covers. Off for the faithful 방법2 baseline.
                allow_freehand=bool(som_cfg.get("allow_freehand", False)),
                img_w=width, img_h=height,
                coord_order=self.coord_order,
                # The marked image is upscaled for legibility, so a pixel-frame
                # answer would be in the wrong frame. The hybrid prompt asks
                # every model for normalized 0-1000 boxes instead.
                coord_norm=som_cfg.get("freehand_coord_norm", self.coord_norm))

        # 방법 3 (DetToolChain): draw a labeled coordinate ruler around the
        # query; the model reads box coordinates off the ruler, which is
        # labeled in the original image's frame so parsing stays aligned.
        if preprocess == "grid_overlay":
            from .scaffolding import gridded_query, tiled_queries
            tiles = int(self.params.get("dtc_tiles", 1))
            if tiles > 1 or self.params.get("dtc_debug_rounds"):
                # Regional divide: the whole image, plus zoomed-in tiles. Each
                # tile is parsed in ITS OWN frame and shifted into the full
                # image here — the model reports in the frame of the picture it
                # was handed, whatever the ruler says. Every view then goes
                # through its own debugging rounds before the views are merged.
                results = [self._detect_view(
                    image_path, gridded_query(str(image_path), self.coord_norm),
                    width, height, crop=None, tag="full")]
                if tiles > 1:
                    for path, crop in tiled_queries(
                            str(image_path), self.coord_norm, tiles,
                            float(self.params.get("dtc_overlap", 0.15))):
                        x0, y0, x1, y1 = crop
                        dets = self._detect_view(image_path, path, x1 - x0, y1 - y0,
                                                 crop=crop, tag=Path(path).stem[-4:])
                        for d in dets:
                            d.bbox = [d.bbox[0] + x0, d.bbox[1] + y0,
                                      d.bbox[2] + x0, d.bbox[3] + y0]
                        results.append(dets)
                return self._merge(
                    results, iou_thr=float(self.params.get("dtc_merge_iou", 0.6)),
                    vote_weight=bool(self.params.get("dtc_vote_weight", False)))
            query = gridded_query(str(image_path), self.coord_norm)

        raw = self._generate_with_retry(query, self.prompt,
                                        examples=self._support_examples())
        return parse_lvlm_output(
            raw,
            img_w=width,
            img_h=height,
            coord_order=self.coord_order,
            coord_norm=self.coord_norm,
        )
