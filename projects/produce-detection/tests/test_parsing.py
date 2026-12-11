"""Tests for the messy-LVLM-output parser. Run: `pytest -q`."""

from src.parsing import parse_lvlm_output


def test_gemini_box2d_yxyx_thousand():
    # Gemini native: box_2d = [ymin, xmin, ymax, xmax] on a 0-1000 grid.
    text = '[{"box_2d":[100,200,300,400],"class":"chives","confidence":0.9}]'
    dets = parse_lvlm_output(text, img_w=1000, img_h=1000,
                             coord_order="yxyx", coord_norm="thousand")
    assert len(dets) == 1
    assert dets[0].bbox == [200, 100, 400, 300]  # -> xyxy pixels
    assert dets[0].class_name == "chives"


def test_code_fence_and_surrounding_prose():
    text = ('Sure! Here you go:\n```json\n'
            '[{"bbox":[0,0,10,10],"class":"apple","confidence":0.5}]\n```')
    dets = parse_lvlm_output(text, 100, 100, "xyxy", "pixel")
    assert len(dets) == 1 and dets[0].class_name == "apple"


def test_key_aliases_and_trailing_comma():
    text = '[{"box":[1,2,3,4],"label":"pear","score":0.7},]'
    dets = parse_lvlm_output(text, 100, 100, "xyxy", "pixel")
    assert len(dets) == 1
    assert dets[0].class_name == "pear"
    assert dets[0].confidence == 0.7


def test_unit_normalization_uses_image_size():
    text = '[{"bbox":[0,0,0.5,0.5],"class":"x","confidence":1}]'
    dets = parse_lvlm_output(text, 200, 100, "xyxy", "unit")
    assert dets[0].bbox == [0, 0, 100, 50]


def test_empty_and_garbage():
    assert parse_lvlm_output("[]", 10, 10) == []
    assert parse_lvlm_output("no json here", 10, 10) == []
