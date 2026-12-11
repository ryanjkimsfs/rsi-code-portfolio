"""Set-of-Mark / toolchain path: mark parsing, freehand fallback, score fusion."""

import numpy as np

from src.detectors.lvlm.som import (_filter_regions, fuse_confidence,
                                    parse_mark_output)

REGIONS = [(0.0, 0.0, 10.0, 10.0), (20.0, 20.0, 30.0, 30.0)]


def test_mark_resolves_to_its_region_box():
    out = parse_mark_output('[{"mark": 2, "class": "깻잎", "confidence": 0.5}]',
                            REGIONS)
    assert len(out) == 1
    assert out[0].bbox == [20.0, 20.0, 30.0, 30.0]
    assert out[0].class_name == "깻잎"


def test_out_of_range_mark_is_dropped_not_raised():
    out = parse_mark_output('[{"mark": 99, "class": "깻잎"}]', REGIONS)
    assert out == []


def test_same_mark_twice_for_one_class_is_deduplicated():
    raw = '[{"mark": 1, "class": "상추"}, {"mark": 1, "class": "상추"}]'
    assert len(parse_mark_output(raw, REGIONS)) == 1


def test_freehand_box_is_ignored_unless_enabled():
    raw = '[{"bbox": [0, 0, 500, 500], "class": "상추"}]'
    assert parse_mark_output(raw, REGIONS, img_w=100, img_h=100) == []


def test_freehand_box_uses_the_declared_coordinate_scale():
    raw = '[{"bbox": [0, 0, 500, 500], "class": "상추", "confidence": 0.5}]'
    out = parse_mark_output(raw, REGIONS, allow_freehand=True, img_w=100,
                            img_h=100, coord_order="xyxy", coord_norm="thousand")
    assert out[0].bbox == [0.0, 0.0, 50.0, 50.0]
    # No tool proposed this box, so it keeps the model's own confidence.
    assert out[0].confidence == 0.5


def test_fusion_combines_tool_and_model_confidence():
    # geomean keeps the 0-1 scale; product is the same ranking, smaller numbers.
    assert fuse_confidence(0.8, 0.2, "geomean") == pytest_approx(0.4)
    assert fuse_confidence(0.8, 0.2, "product") == pytest_approx(0.16)
    # A box the tool never proposed must not be penalised for having no score.
    assert fuse_confidence(0.7, None, "geomean") == 0.7


def test_marks_are_fused_with_their_own_region_score():
    raw = '[{"mark": 1, "class": "깻잎", "confidence": 0.8}]'
    out = parse_mark_output(raw, REGIONS, tool_scores=[0.2, 0.9],
                            confidence="geomean")
    assert out[0].confidence == pytest_approx(0.4)


def test_filter_drops_specks_and_deduplicates():
    boxes = [(0, 0, 50, 50), (0, 0, 51, 51), (0, 0, 1, 1)]
    kept = _filter_regions(boxes, 100, 100,
                           cfg={"min_area_frac": 0.01, "max_area_frac": 0.95,
                                "dedup_iou": 0.75, "max_marks": 10})
    assert len(kept) == 1          # the 1x1 speck and the near-duplicate go


def pytest_approx(value, tol=1e-9):
    class _Approx:
        def __eq__(self, other):
            return abs(other - value) < tol

        def __repr__(self):  # pragma: no cover - only on failure
            return f"~{value}"
    return _Approx()
