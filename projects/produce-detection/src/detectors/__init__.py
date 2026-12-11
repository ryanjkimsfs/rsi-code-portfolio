"""Detector adapters: one uniform interface over YOLO/RT-DETR and LVLMs."""

from .base import BaseDetector
from .registry import build_detector, ADAPTERS

__all__ = ["BaseDetector", "build_detector", "ADAPTERS"]
