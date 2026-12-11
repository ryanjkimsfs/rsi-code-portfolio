"""RT-DETRv2 adapter via HuggingFace Transformers.

Unlike the `rtdetrv2_repo` stub (which needs the lyuwenyu checkout), this runs a
real RT-DETRv2 out of the box using the `transformers` port and its published
COCO-pretrained checkpoints, e.g.:
    PekingU/rtdetr_v2_r18vd   (small/fast)
    PekingU/rtdetr_v2_r50vd   (default here)
    PekingU/rtdetr_v2_r101vd  (large)

Weights download from the HF hub on first use. Being COCO-pretrained, it names
things with the 80 COCO classes (so class-aware mAP on Korean produce will be ~0
— the expected baseline weakness; class-agnostic shows its true localization).
"""

from __future__ import annotations

from pathlib import Path
from typing import List

from PIL import Image

from ...datamodels import Detection
from ..base import BaseDetector


class RTDETRv2HF(BaseDetector):
    family = "traditional"

    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._model = None
        self._processor = None
        self._device = None

    def _load(self):
        if self._model is None:
            import torch
            from transformers import AutoImageProcessor, AutoModelForObjectDetection

            ckpt = self.params.get("weights") or "PekingU/rtdetr_v2_r50vd"
            self._processor = AutoImageProcessor.from_pretrained(ckpt)
            self._model = AutoModelForObjectDetection.from_pretrained(ckpt)

            dev = self.params.get("device", "cpu")  # cpu is safest for deform-attn
            self._device = torch.device(dev)
            self._model.to(self._device).eval()
        return self._model, self._processor

    def predict(self, image_path, width, height) -> List[Detection]:
        import torch

        model, processor = self._load()
        image = Image.open(image_path).convert("RGB")
        inputs = processor(images=image, return_tensors="pt").to(self._device)
        with torch.no_grad():
            outputs = model(**inputs)

        target_sizes = torch.tensor([[height, width]], device=self._device)
        results = processor.post_process_object_detection(
            outputs,
            target_sizes=target_sizes,
            threshold=float(self.params.get("conf", 0.001)),  # keep low; threshold later
        )[0]

        id2label = model.config.id2label
        out: List[Detection] = []
        for score, label, box in zip(results["scores"], results["labels"],
                                     results["boxes"]):
            x1, y1, x2, y2 = box.tolist()          # xyxy in original-image pixels
            out.append(
                Detection(
                    class_name=id2label[int(label)],
                    bbox=[x1, y1, x2, y2],
                    confidence=float(score),
                )
            )
        return out
