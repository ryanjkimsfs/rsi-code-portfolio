"""RT-DETRv2 adapter (from the original rtdetrv2_pytorch repo).

Repo: https://github.com/lyuwenyu/RT-DETR/tree/main/rtdetrv2_pytorch

RT-DETRv2 is not on PyPI, so this adapter expects a local checkout and a
trained/pretrained checkpoint. It is DISABLED in models.yaml by default.

Setup:
    git clone https://github.com/lyuwenyu/RT-DETR third_party/RT-DETR
    # download a checkpoint into third_party/RT-DETR/rtdetrv2_pytorch
    # then set params.repo_dir / params.config / params.weights in models.yaml
    # and flip `enabled: true`.

Fill in `_load` / `predict` using the repo's inference code (see its
`tools/infer.py`). Left as a clearly-marked stub so the rest of the pipeline
runs without it.
"""

from __future__ import annotations

from typing import List

from ...datamodels import Detection
from ..base import BaseDetector


class RTDETRv2(BaseDetector):
    family = "traditional"

    def predict(self, image_path, width, height) -> List[Detection]:
        raise NotImplementedError(
            "RT-DETRv2 adapter is a stub. Clone rtdetrv2_pytorch, wire its "
            "inference here, and enable the model in configs/models.yaml. "
            "See this file's docstring."
        )
