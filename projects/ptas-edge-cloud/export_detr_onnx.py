"""Build the single-file edge model with the same weights used by FastAPI."""
from pathlib import Path
import torch
from server.main import detector


class FullDetr(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, pixel_values, pixel_mask):
        out = self.model(pixel_values=pixel_values, pixel_mask=pixel_mask)
        return out.logits, out.pred_boxes


if __name__ == "__main__":
    destination = Path(__file__).parent / "frontend/models/detr-resnet-50.onnx"
    destination.parent.mkdir(exist_ok=True)
    _, model = detector()
    # Fixed spatial dimensions avoid traced attention masks with mismatched sequence lengths.
    h, w = 640, 864
    with torch.inference_mode():
        torch.onnx.export(
            FullDetr(model).eval(),
            (torch.zeros(1, 3, h, w), torch.ones(1, h, w, dtype=torch.int64)),
            str(destination), input_names=["pixel_values", "pixel_mask"],
            output_names=["logits", "pred_boxes"], opset_version=18,
            external_data=False, dynamo=True,
        )
    print(destination)
