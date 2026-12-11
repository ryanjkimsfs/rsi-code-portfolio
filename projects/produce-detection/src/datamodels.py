"""Canonical data structures shared across the whole pipeline.

One rule keeps everything traceable: **internally, a box is always absolute
pixel `xyxy`** — `(x1, y1)` top-left, `(x2, y2)` bottom-right, origin top-left.
Every adapter (traditional detector or LVLM) converts *into* this format, and
the metrics only ever see this format.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List


@dataclass
class Detection:
    """A single predicted or ground-truth box."""

    class_name: str
    bbox: List[float]          # [x1, y1, x2, y2] absolute pixels
    confidence: float = 1.0    # ground truth uses 1.0

    def __post_init__(self) -> None:
        if len(self.bbox) != 4:
            raise ValueError(f"bbox must have 4 values, got {self.bbox!r}")
        x1, y1, x2, y2 = self.bbox
        # Normalise so x1<=x2 and y1<=y2; some models emit corners out of order.
        self.bbox = [float(min(x1, x2)), float(min(y1, y2)),
                     float(max(x1, x2)), float(max(y1, y2))]
        self.class_name = str(self.class_name).strip()

    @property
    def area(self) -> float:
        x1, y1, x2, y2 = self.bbox
        return max(0.0, x2 - x1) * max(0.0, y2 - y1)


@dataclass
class ImageSample:
    """One image plus its detections (used for both GT and predictions)."""

    image_id: str
    width: int
    height: int
    detections: List[Detection] = field(default_factory=list)
    file_name: str = ""
