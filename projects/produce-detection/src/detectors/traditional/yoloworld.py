"""YOLO-World adapter (open-vocabulary YOLO via ultralytics).

YOLO-World keeps the YOLO architecture but accepts a custom text vocabulary,
so unlike plain YOLO26/RT-DETR it can be told the produce names and actually
score non-zero class-aware. Prompt classes come from `params.classes`
(English phrases that resolve to the Korean GT via configs/class_synonyms.yaml).

Weights (auto-download): yolov8s-worldv2.pt / yolov8m-worldv2.pt / yolov8x-worldv2.pt
"""

from __future__ import annotations

from typing import List

from ...datamodels import Detection
from ..base import BaseDetector


class UltralyticsYOLOWorld(BaseDetector):
    family = "traditional"

    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._model = None

    def _load(self):
        if self._model is None:
            from ultralytics import YOLOWorld  # optional dependency
            self._model = YOLOWorld(self.params.get("weights", "yolov8x-worldv2.pt"))
            classes = self.params.get("classes")
            if classes:
                self._model.set_classes(list(classes))  # the open vocabulary
        return self._model

    def predict(self, image_path, width, height) -> List[Detection]:
        model = self._load()
        results = model.predict(
            source=str(image_path),
            imgsz=self.params.get("imgsz", 640),
            conf=self.params.get("conf", 0.001),  # keep low; threshold later
            verbose=False,
        )
        names = model.names
        out: List[Detection] = []
        for r in results:
            for box in r.boxes:
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                out.append(
                    Detection(
                        class_name=names[int(box.cls[0])],
                        bbox=[x1, y1, x2, y2],
                        confidence=float(box.conf[0]),
                    )
                )
        return out
