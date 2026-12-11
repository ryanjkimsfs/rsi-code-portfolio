"""YOLO adapter (YOLO26 / YOLOv13 via the ultralytics package).

Docs: https://github.com/ultralytics/ultralytics
YOLO26: ultralytics/docs/en/models/yolo26.md
YOLOv13: https://github.com/iMoonLab/yolov13

Note: pretrained YOLO predicts its *fixed* class vocabulary (e.g. COCO), so on
uncommon market produce it will mostly fail to name things — which is exactly
the baseline weakness the study is about. Fine-tuning is Phase 2 (future).
"""

from __future__ import annotations

from pathlib import Path
from typing import List

from ...datamodels import Detection
from ..base import BaseDetector


class UltralyticsYOLO(BaseDetector):
    family = "traditional"

    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._model = None  # loaded lazily on first predict

    def _load(self):
        if self._model is None:
            from ultralytics import YOLO  # optional dependency
            self._model = YOLO(self.params.get("weights", "yolo26.pt"))
        return self._model

    def predict(self, image_path, width, height) -> List[Detection]:
        model = self._load()
        results = model.predict(
            source=str(image_path),
            imgsz=self.params.get("imgsz", 640),
            conf=self.params.get("conf", 0.001),  # keep low; we threshold later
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
