"""Detection metrics (mAP / precision / recall) and open-vocab class matching."""

from .detection_metrics import evaluate_detections, iou_xyxy
from .class_matching import load_synonyms, resolve_label

__all__ = ["evaluate_detections", "iou_xyxy", "load_synonyms", "resolve_label"]
