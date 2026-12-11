"""Map a `models.yaml` entry to a concrete detector instance.

Adapters are imported lazily inside the factory so that importing this module
never requires ultralytics / openai / google-genai to be installed — you only
pay for the backend you actually run.
"""

from __future__ import annotations

from typing import Any, Dict

from .base import BaseDetector

# adapter name (from models.yaml) -> "module:ClassName"
ADAPTERS = {
    "ultralytics_yolo": "src.detectors.traditional.yolo:UltralyticsYOLO",
    "ultralytics_rtdetr": "src.detectors.traditional.rtdetr:UltralyticsRTDETR",
    "rtdetrv2_repo": "src.detectors.traditional.rtdetrv2:RTDETRv2",
    "rtdetrv2_hf": "src.detectors.traditional.rtdetrv2_hf:RTDETRv2HF",
    "ultralytics_yoloworld": "src.detectors.traditional.yoloworld:UltralyticsYOLOWorld",
    "grounding_dino": "src.detectors.traditional.openvocab_hf:GroundingDINOHF",
    "owlv2": "src.detectors.traditional.openvocab_hf:OWLv2HF",
    "openai_compatible": "src.detectors.lvlm.openai_compatible:OpenAICompatibleLVLM",
    "gemini": "src.detectors.lvlm.gemini:GeminiLVLM",
}


def _import(target: str):
    module_path, cls_name = target.split(":")
    module = __import__(module_path, fromlist=[cls_name])
    return getattr(module, cls_name)


def build_detector(entry: Dict[str, Any], defaults: Dict[str, Any] | None = None
                   ) -> BaseDetector:
    """Instantiate the detector described by one `models.yaml` entry."""
    defaults = defaults or {}
    adapter = entry.get("adapter")
    if adapter not in ADAPTERS:
        raise ValueError(
            f"model {entry.get('name')!r}: unknown adapter {adapter!r}. "
            f"Known adapters: {sorted(ADAPTERS)}"
        )
    cls = _import(ADAPTERS[adapter])
    prompt_file = entry.get("params", {}).get("prompt_file") or defaults.get("prompt_file")
    return cls(
        name=entry["name"],
        params=entry.get("params", {}),
        prompt_file=prompt_file,
    )
