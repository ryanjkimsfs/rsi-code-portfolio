"""RT-DETR adapter (via ultralytics' RTDETR class).

Docs / weights: https://github.com/lyuwenyu/RT-DETR
ultralytics also ships an `RTDETR` wrapper with the same predict API as YOLO,
which keeps this study's traditional-detector code uniform.
"""

from __future__ import annotations

from typing import List

from ...datamodels import Detection
from ..base import BaseDetector


class UltralyticsRTDETR(BaseDetector):
    family = "traditional"

    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._model = None

    def _load(self):
        if self._model is None:
            from ultralytics import RTDETR  # optional dependency
            self._model = RTDETR(self.params.get("weights", "rtdetr-l.pt"))
        return self._model

    def predict(self, image_path, width, height) -> List[Detection]:
        model = self._load()
        results = model.predict(
            source=str(image_path),
            imgsz=self.params.get("imgsz", 640),
            conf=self.params.get("conf", 0.001),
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
