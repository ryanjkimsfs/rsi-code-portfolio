"""Detection metrics: mAP@0.5, mAP@0.5:0.95, precision, recall.

Implemented from scratch (no pycocotools) so every number is traceable:
  * greedy highest-IoU matching per image, one GT box per prediction;
  * per-class Average Precision via COCO-style 101-point interpolation;
  * mAP@0.5  = mean AP over classes at IoU 0.5;
  * mAP@0.5:0.95 = mean over classes AND the 10 IoU thresholds 0.50..0.95;
  * precision / recall reported at a fixed score threshold and IoU 0.5.

Inputs use a simple record form so this module is decoupled from the dataset:
  predictions[image_id] = list of (class_name, [x1,y1,x2,y2], score)
  groundtruth[image_id] = list of (class_name, [x1,y1,x2,y2])
Set `class_agnostic=True` to score localization only (all labels collapsed).
"""

from __future__ import annotations

from typing import Dict, List, Sequence, Tuple

import numpy as np

Pred = Tuple[str, Sequence[float], float]
GT = Tuple[str, Sequence[float]]

_DEFAULT_IOU_RANGE = [round(0.5 + 0.05 * i, 2) for i in range(10)]  # 0.50..0.95


def iou_xyxy(box: Sequence[float], boxes: np.ndarray) -> np.ndarray:
    """IoU between one box and an (N,4) array of boxes."""
    if len(boxes) == 0:
        return np.zeros(0)
    x1 = np.maximum(box[0], boxes[:, 0])
    y1 = np.maximum(box[1], boxes[:, 1])
    x2 = np.minimum(box[2], boxes[:, 2])
    y2 = np.minimum(box[3], boxes[:, 3])
    inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area_b = (box[2] - box[0]) * (box[3] - box[1])
    area_o = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    union = area_b + area_o - inter
    return np.where(union > 0, inter / union, 0.0)


def _ap_101(recall: np.ndarray, precision: np.ndarray) -> float:
    """COCO 101-point interpolated AP from recall/precision curves."""
    if recall.size == 0:
        return 0.0
    envelope = np.maximum.accumulate(precision[::-1])[::-1]  # precision envelope
    ap = 0.0
    for rt in np.linspace(0.0, 1.0, 101):
        idx = np.searchsorted(recall, rt, side="left")
        ap += envelope[idx] if idx < envelope.size else 0.0
    return ap / 101.0


def evaluate_detections(
    predictions: Dict[str, List[Pred]],
    groundtruth: Dict[str, List[GT]],
    iou_range: Sequence[float] = tuple(_DEFAULT_IOU_RANGE),
    score_threshold: float = 0.25,
    class_agnostic: bool = False,
) -> dict:
    """Compute the full metric bundle. See module docstring for definitions."""

    def relabel(name: str) -> str:
        return "object" if class_agnostic else name

    # Sorted, not a raw set: below, equal-scoring predictions are ranked by
    # insertion order, so iterating a set here would let PYTHONHASHSEED decide
    # which of two tied detections gets first claim on a ground-truth box.
    # LVLMs emit heavily tied confidences (0.9, 0.8, ...), and measured on
    # gemini-3.5-flash that alone moved mAP@0.5 between 0.227 and 0.254 across
    # seeds on identical predictions.
    image_ids = sorted(set(groundtruth) | set(predictions))

    # Group GT boxes: class -> image_id -> (M,4) array
    gt_by_cls: Dict[str, Dict[str, np.ndarray]] = {}
    npos_by_cls: Dict[str, int] = {}
    for img in image_ids:
        buckets: Dict[str, list] = {}
        for name, box in groundtruth.get(img, []):
            buckets.setdefault(relabel(name), []).append(box)
        for cls, boxes in buckets.items():
            gt_by_cls.setdefault(cls, {})[img] = np.asarray(boxes, dtype=float)
            npos_by_cls[cls] = npos_by_cls.get(cls, 0) + len(boxes)

    # Group predictions: class -> list of (image_id, score, box)
    pred_by_cls: Dict[str, list] = {}
    for img in image_ids:
        for name, box, score in predictions.get(img, []):
            pred_by_cls.setdefault(relabel(name), []).append((img, float(score), box))

    classes = sorted(set(gt_by_cls) | set(pred_by_cls))

    # ---- AP per class per IoU threshold -----------------------------------
    per_class = {}  # cls -> {iou: ap}
    for cls in classes:
        npos = npos_by_cls.get(cls, 0)
        # Ties broken on (image_id, box) so the ranking is a pure function of
        # the inputs — never of dict/set ordering or of the order predictions
        # happened to be written to disk.
        preds = sorted(pred_by_cls.get(cls, []),
                       key=lambda r: (-r[1], r[0], tuple(r[2])))
        per_class[cls] = {}
        for iou_t in iou_range:
            if npos == 0:
                per_class[cls][iou_t] = None  # not a real class in GT; exclude
                continue
            matched = {img: np.zeros(len(b), dtype=bool)
                       for img, b in gt_by_cls.get(cls, {}).items()}
            tp = np.zeros(len(preds))
            fp = np.zeros(len(preds))
            for i, (img, _score, box) in enumerate(preds):
                gboxes = gt_by_cls.get(cls, {}).get(img)
                if gboxes is None or len(gboxes) == 0:
                    fp[i] = 1
                    continue
                ious = iou_xyxy(box, gboxes)
                j = int(np.argmax(ious))
                if ious[j] >= iou_t and not matched[img][j]:
                    tp[i] = 1
                    matched[img][j] = True
                else:
                    fp[i] = 1
            tp_c, fp_c = np.cumsum(tp), np.cumsum(fp)
            recall = tp_c / npos
            precision = tp_c / np.maximum(tp_c + fp_c, 1e-12)
            per_class[cls][iou_t] = _ap_101(recall, precision)

    def mean_ap(iou_t) -> float:
        vals = [per_class[c][iou_t] for c in classes if per_class[c][iou_t] is not None]
        return float(np.mean(vals)) if vals else 0.0

    map_50 = mean_ap(0.5) if 0.5 in iou_range else mean_ap(iou_range[0])
    map_5095 = float(np.mean([mean_ap(t) for t in iou_range]))

    # ---- Precision / recall at the operating point (score_thr, IoU 0.5) ---
    op_iou = 0.5 if 0.5 in iou_range else iou_range[0]
    TP = FP = 0
    total_pos = sum(npos_by_cls.values())
    for cls in classes:
        if npos_by_cls.get(cls, 0) == 0:
            # predictions for a class with no GT are all false positives
            FP += sum(1 for r in pred_by_cls.get(cls, []) if r[1] >= score_threshold)
            continue
        preds = sorted((r for r in pred_by_cls.get(cls, []) if r[1] >= score_threshold),
                       key=lambda r: (-r[1], r[0], tuple(r[2])))
        matched = {img: np.zeros(len(b), dtype=bool)
                   for img, b in gt_by_cls.get(cls, {}).items()}
        for img, _score, box in preds:
            gboxes = gt_by_cls.get(cls, {}).get(img)
            if gboxes is None or len(gboxes) == 0:
                FP += 1
                continue
            ious = iou_xyxy(box, gboxes)
            j = int(np.argmax(ious))
            if ious[j] >= op_iou and not matched[img][j]:
                TP += 1
                matched[img][j] = True
            else:
                FP += 1
    precision = TP / max(TP + FP, 1)
    recall = TP / max(total_pos, 1)

    return {
        "mAP@0.5": round(map_50, 4),
        "mAP@0.5:0.95": round(map_5095, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "score_threshold": score_threshold,
        "operating_iou": op_iou,
        "class_agnostic": class_agnostic,
        "num_images": len(image_ids),
        "num_gt_boxes": total_pos,
        "per_class_AP@0.5": {
            c: (round(per_class[c].get(0.5), 4) if per_class[c].get(0.5) is not None else None)
            for c in classes
        },
    }
