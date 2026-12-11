"""The one interface every detector implements.

Whether it is YOLO, RT-DETR, or a frontier LVLM, a detector takes an image and
returns a list of canonical `Detection` objects (absolute-pixel xyxy). That is
the only contract the pipeline and metrics rely on.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, Dict, List

from ..datamodels import Detection


class BaseDetector(ABC):
    #: "traditional" or "lvlm" — for reporting/grouping only.
    family: str = "base"

    def __init__(self, name: str, params: Dict[str, Any] | None = None,
                 prompt_file: str | None = None):
        self.name = name
        self.params = params or {}
        self.prompt_file = prompt_file

    @abstractmethod
    def predict(self, image_path: str | Path, width: int, height: int
                ) -> List[Detection]:
        """Return detections for one image, in absolute-pixel xyxy."""
        raise NotImplementedError

    def __repr__(self) -> str:  # pragma: no cover - cosmetic
        return f"<{type(self).__name__} name={self.name!r} family={self.family!r}>"
