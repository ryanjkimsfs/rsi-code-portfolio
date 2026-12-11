"""Run a detector over the dataset and persist its predictions.

We save *all* detections (no confidence filtering at inference time) so that
scoring can sweep thresholds later without re-running the model. The prediction
file format is deliberately simple and human-readable:

    {
      "model": "<name>", "family": "traditional|lvlm",
      "predictions": {
        "<image_id>": [{"class": str, "bbox": [x1,y1,x2,y2], "confidence": float}, ...]
      }
    }
"""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List

from tqdm import tqdm

from .config import resolve_path
from .datamodels import ImageSample
from .detectors.base import BaseDetector


def _serialize(dets) -> list:
    return [
        {"class": d.class_name, "bbox": [round(v, 2) for v in d.bbox],
         "confidence": round(d.confidence, 4)}
        for d in dets
    ]


def run_detector(detector: BaseDetector, samples: List[ImageSample],
                 images_dir: str, max_workers: int = 1) -> Dict[str, list]:
    """Run inference for every sample; return {image_id: [Detection-as-dict]}.

    `max_workers` > 1 runs images concurrently in a thread pool. LVLM calls are
    network-bound and each response is slow (mandatory reasoning), so the loop
    otherwise wastes most of the rate-limit budget waiting on one request at a
    time; a handful of workers stays well under RPM while cutting wall time. Keep
    it at 1 for local detectors (YOLO/RT-DETR) that aren't thread-friendly.
    """
    root = resolve_path(images_dir)
    predictions: Dict[str, list] = {}
    failures = 0

    def _predict(s: ImageSample):
        return detector.predict(root / (s.file_name or s.image_id), s.width, s.height)

    def _record(s: ImageSample, dets_or_exc):
        nonlocal failures
        if isinstance(dets_or_exc, Exception):
            failures += 1
            tqdm.write(f"  [warn] {detector.name}: {s.image_id} failed "
                       f"({type(dets_or_exc).__name__}); recording 0 detections")
            predictions[s.image_id] = []
        else:
            predictions[s.image_id] = _serialize(dets_or_exc)

    if max_workers <= 1:
        for s in tqdm(samples, desc=detector.name, unit="img"):
            try:
                _record(s, _predict(s))
            except Exception as e:  # noqa: BLE001 - keep going on one bad image
                _record(s, e)
    else:
        with ThreadPoolExecutor(max_workers=max_workers) as ex:
            futures = {ex.submit(_predict, s): s for s in samples}
            for fut in tqdm(as_completed(futures), total=len(samples),
                            desc=detector.name, unit="img"):
                s = futures[fut]
                try:
                    _record(s, fut.result())
                except Exception as e:  # noqa: BLE001
                    _record(s, e)

    if failures:
        tqdm.write(f"  [warn] {detector.name}: {failures}/{len(samples)} images "
                   f"failed and were scored as empty.")
    return predictions


def save_predictions(path: str, model_name: str, family: str,
                     predictions: Dict[str, list], force: bool = False) -> None:
    """Write predictions, refusing to replace a healthier run with a broken one.

    A run whose API calls mostly failed still produces a complete file — every
    image present, every detection list empty — which looks exactly like a valid
    result to every downstream script. Re-running a model after its API credit
    ran out overwrote a 40/47-image run with a 3/47 one, and the loss was silent.
    So: if a file already exists and covers strictly more images non-empty than
    what we are about to write, keep it and say so. `force` overrides.
    """
    out = resolve_path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    filled = sum(1 for dets in predictions.values() if dets)

    if out.exists() and not force:
        try:
            old = json.loads(out.read_text(encoding="utf-8"))["predictions"]
        except (ValueError, KeyError):
            old = None
        if old is not None:
            old_filled = sum(1 for dets in old.values() if dets)
            if old_filled > filled:
                raise RuntimeError(
                    f"refusing to overwrite {out}: it has {old_filled} images "
                    f"with detections, the new run only {filled}. The new run "
                    f"probably hit API errors. Re-run once the API works, or "
                    f"pass force=True to overwrite deliberately.")

    payload = {"model": model_name, "family": family, "predictions": predictions}
    out.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def load_predictions(path: str) -> dict:
    return json.loads(resolve_path(path).read_text(encoding="utf-8"))
