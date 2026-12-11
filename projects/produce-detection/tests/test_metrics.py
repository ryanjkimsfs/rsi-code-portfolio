"""Sanity tests for the detection metrics. Run: `pytest -q`."""

import numpy as np

from src.metrics.detection_metrics import evaluate_detections, iou_xyxy


def test_iou_identical():
    assert iou_xyxy([0, 0, 10, 10], np.array([[0, 0, 10, 10]]))[0] == 1.0


def test_iou_one_third():
    # A=[0,0,10,10], B=[5,0,15,10]: inter=50, union=150 -> 1/3
    v = iou_xyxy([0, 0, 10, 10], np.array([[5, 0, 15, 10]]))[0]
    assert abs(v - 1 / 3) < 1e-6


def test_perfect_detection_is_one():
    gt = {"img1": [("apple", [0, 0, 10, 10]), ("apple", [20, 20, 30, 30])]}
    preds = {"img1": [("apple", [0, 0, 10, 10], 0.9),
                      ("apple", [20, 20, 30, 30], 0.8)]}
    m = evaluate_detections(preds, gt, iou_range=[0.5], score_threshold=0.25)
    assert m["mAP@0.5"] == 1.0
    assert m["precision"] == 1.0
    assert m["recall"] == 1.0


def test_wrong_class_is_zero_but_agnostic_recovers():
    gt = {"img1": [("apple", [0, 0, 10, 10])]}
    preds = {"img1": [("banana", [0, 0, 10, 10], 0.9)]}
    assert evaluate_detections(preds, gt, iou_range=[0.5])["mAP@0.5"] == 0.0
    agn = evaluate_detections(preds, gt, iou_range=[0.5], class_agnostic=True)
    assert agn["mAP@0.5"] == 1.0


def test_localization_miss_zero_recall():
    gt = {"img1": [("apple", [0, 0, 10, 10])]}
    preds = {"img1": [("apple", [100, 100, 110, 110], 0.9)]}
    m = evaluate_detections(preds, gt, iou_range=[0.5])
    assert m["recall"] == 0.0
    assert m["mAP@0.5"] == 0.0


def test_duplicate_prediction_is_false_positive():
    gt = {"img1": [("apple", [0, 0, 10, 10])]}
    preds = {"img1": [("apple", [0, 0, 10, 10], 0.9),
                      ("apple", [0, 0, 10, 10], 0.8)]}  # second is a duplicate
    m = evaluate_detections(preds, gt, iou_range=[0.5], score_threshold=0.25)
    assert m["recall"] == 1.0
    assert m["precision"] == 0.5  # 1 TP, 1 FP


def test_map_is_independent_of_input_ordering():
    """Tied confidences must not let dict/set ordering decide the ranking.

    `evaluate_detections` used to iterate a set of image ids and sort only by
    score, so two equally-confident predictions were ranked by insertion order
    — which PYTHONHASHSEED controls. On real LVLM output (confidences bunched at
    0.9 / 0.8) that moved mAP@0.5 by 0.027 between runs of the same file.
    """
    from src.metrics import evaluate_detections

    gt = {
        "b": [("x", [0, 0, 10, 10])],
        "a": [("x", [0, 0, 10, 10])],
        "c": [("x", [50, 50, 60, 60])],
    }
    # Every prediction carries the SAME score, so only tie-breaking can differ.
    preds = {
        "a": [("x", [0, 0, 10, 10], 0.9), ("x", [90, 90, 99, 99], 0.9)],
        "b": [("x", [5, 5, 30, 30], 0.9)],
        "c": [("x", [50, 50, 60, 60], 0.9), ("x", [0, 0, 5, 5], 0.9)],
    }
    baseline = evaluate_detections(preds, gt, iou_range=[0.5])

    for order in ([*reversed(list(preds))], sorted(preds), list(preds)):
        shuffled = {k: preds[k] for k in order}
        shuffled_gt = {k: gt[k] for k in reversed(list(gt))}
        got = evaluate_detections(shuffled, shuffled_gt, iou_range=[0.5])
        assert got["mAP@0.5"] == baseline["mAP@0.5"]
        assert got["precision"] == baseline["precision"]
        assert got["recall"] == baseline["recall"]
