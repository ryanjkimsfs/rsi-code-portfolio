from pathlib import Path
from typing import List
import io

import numpy as np
import torch
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response, FileResponse

from rfdetr import RFDETRBase
from rfdetr.util.coco_classes import COCO_CLASSES

# Resolve frontend path relative to repo root
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

app = FastAPI(title="Edge/Server Toggle Boilerplate")

# Load RF-DETR once at startup (server-side object detector)
RF_DETR_MODEL = RFDETRBase()

class NoCacheMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response: Response = await call_next(request)
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        return response


app.add_middleware(NoCacheMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve the static frontend under /static to avoid clashing with API routes
app.mount("/static", StaticFiles(directory=FRONTEND_DIR, html=True), name="static")


@app.get("/")
async def index():
  """Serve the main frontend HTML."""
  return FileResponse(FRONTEND_DIR / "index.html")


class Detection(BaseModel):
    label: str
    score: float
    box: List[float]  # [x1, y1, x2, y2] normalized 0-1


class InferenceResponse(BaseModel):
    mode: str
    detections: List[Detection]
    inference_ms: float | None = None  # server-side inference time for client metrics


async def mock_server_detector(image_bytes: bytes) -> List[Detection]:
    """Run RF-DETR and return normalized boxes.

    Boxes are returned as [x1, y1, x2, y2] normalized to 0-1 in image coordinates,
    matching the frontend overlay expectation.
    """

    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    width, height = image.size

    # RF-DETR expects an RGB numpy array
    np_img = np.array(image)

    with torch.no_grad():
        preds = RF_DETR_MODEL.predict(np_img, threshold=0.5)

    detections: List[Detection] = []
    for i in range(len(preds.class_id)):
        class_id = int(preds.class_id[i])
        score = float(preds.confidence[i])
        x1, y1, x2, y2 = preds.xyxy[i]

        label_str = COCO_CLASSES[class_id] if 0 <= class_id < len(COCO_CLASSES) else str(class_id)

        detections.append(
            Detection(
                label=label_str,
                score=score,
                box=[x1 / width, y1 / height, x2 / width, y2 / height],
            )
        )

    return detections


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/api/infer")
async def infer_get():
    """
    Allow GET /infer so it doesn't return 405 in the browser.

    The real model inference is still handled by POST /infer, which the
    frontend uses. This endpoint is just for quick manual checks.
    """
    return {"detail": "Use POST /infer with an image file for predictions."}


@app.post("/api/infer", response_model=InferenceResponse)
async def infer(file: UploadFile = File(...)):
    if file.content_type and not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image uploads are supported.")

    import time
    t0 = time.perf_counter()
    image_bytes = await file.read()
    detections = await mock_server_detector(image_bytes)
    inference_ms = (time.perf_counter() - t0) * 1000
    return InferenceResponse(mode="server", detections=detections, inference_ms=round(inference_ms, 2))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server.main:app", host="0.0.0.0", port=8000, reload=True)
