"""Open-vocabulary detectors from HuggingFace Transformers.

Two text-prompted detectors that (unlike closed-vocab YOLO26/RT-DETR) accept the
produce vocabulary and can therefore score non-zero class-aware:

  * GroundingDINOHF  — IDEA-Research/grounding-dino-{tiny,base}
  * OWLv2HF          — google/owlv2-{base,large}-patch16-ensemble

Both are prompted with `params.classes` — English phrases chosen to resolve to
the Korean GT classes via configs/class_synonyms.yaml. Each returns the matched
phrase as the label, which the evaluator maps back to a GT class.
"""

from __future__ import annotations

from typing import List

from PIL import Image

from ...datamodels import Detection
from ..base import BaseDetector


class _OpenVocabHF(BaseDetector):
    family = "traditional"
    default_weights = ""

    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._model = None
        self._processor = None
        self._device = None

    def _load(self):
        if self._model is None:
            import torch
            from transformers import (AutoModelForZeroShotObjectDetection,
                                      AutoProcessor)

            ckpt = self.params.get("weights") or self.default_weights
            self._processor = AutoProcessor.from_pretrained(ckpt)
            self._model = AutoModelForZeroShotObjectDetection.from_pretrained(ckpt)
            self._device = torch.device(self.params.get("device", "cpu"))
            self._model.to(self._device).eval()
        return self._model, self._processor

    def _classes(self) -> List[str]:
        return [str(c).lower().strip() for c in self.params.get("classes", [])]


class GroundingDINOHF(_OpenVocabHF):
    default_weights = "IDEA-Research/grounding-dino-tiny"

    def predict(self, image_path, width, height) -> List[Detection]:
        import torch

        model, processor = self._load()
        classes = self._classes()
        # GroundingDINO wants a lowercase, "." -separated prompt.
        text = ". ".join(classes) + "."
        image = Image.open(image_path).convert("RGB")
        inputs = processor(images=image, text=text, return_tensors="pt").to(self._device)
        with torch.no_grad():
            outputs = model(**inputs)
        res = processor.post_process_grounded_object_detection(
            outputs,
            inputs["input_ids"],
            threshold=float(self.params.get("conf", 0.05)),
            text_threshold=float(self.params.get("text_threshold", 0.25)),
            target_sizes=[(height, width)],
        )[0]
        return _to_detections(res)


class OWLv2HF(_OpenVocabHF):
    default_weights = "google/owlv2-base-patch16-ensemble"

    def predict(self, image_path, width, height) -> List[Detection]:
        import torch

        model, processor = self._load()
        classes = self._classes()
        image = Image.open(image_path).convert("RGB")
        inputs = processor(text=[classes], images=image, return_tensors="pt").to(self._device)
        with torch.no_grad():
            outputs = model(**inputs)
        res = processor.post_process_grounded_object_detection(
            outputs,
            threshold=float(self.params.get("conf", 0.05)),
            target_sizes=torch.tensor([(height, width)], device=self._device),
            text_labels=[classes],
        )[0]
        return _to_detections(res)


def _to_detections(res: dict) -> List[Detection]:
    """Convert a HF grounded-detection result dict to canonical Detections.

    Newer transformers returns 'text_labels' (list[str]); fall back to 'labels'.
    """
    labels = res.get("text_labels")
    if labels is None:
        labels = res.get("labels")
    out: List[Detection] = []
    for score, label, box in zip(res["scores"], labels, res["boxes"]):
        x1, y1, x2, y2 = [float(v) for v in box.tolist()]
        name = label if isinstance(label, str) else str(label)
        out.append(Detection(class_name=name, bbox=[x1, y1, x2, y2],
                             confidence=float(score)))
    return out
