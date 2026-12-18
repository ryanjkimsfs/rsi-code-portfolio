"""DETR inference for the PTAS browser client. Load the model on first use."""
import io
import threading
import time
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError

app = FastAPI(title="PTAS")
MODEL = "facebook/detr-resnet-50"
MAX_BYTES = 8 * 1024 * 1024
gate = threading.BoundedSemaphore(1)


@lru_cache(maxsize=1)
def detector():
    import torch
    from transformers import AutoImageProcessor, AutoModelForObjectDetection
    torch.set_num_threads(min(4, torch.get_num_threads()))
    processor = AutoImageProcessor.from_pretrained(MODEL, use_fast=False)
    model = AutoModelForObjectDetection.from_pretrained(MODEL)
    return processor, model.eval()


def predict(image):
    import torch
    processor, model = detector()
    with torch.inference_mode():
        outputs = model(**processor(images=image, return_tensors="pt"))
        predictions = processor.post_process_object_detection(outputs, threshold=.35)[0]
    rows = []
    for label, score, rect in zip(predictions["labels"], predictions["scores"], predictions["boxes"]):
        name = model.config.id2label[int(label)]
        x1, y1, x2, y2 = rect.clamp(0, 1).tolist()
        if name != "N/A" and x2 > x1 and y2 > y1:
            rows.append(dict(label=name, score=float(score), box=[x1, y1, x2, y2]))
    return rows


@app.get("/health")
def health():
    return {"model": MODEL, "loaded": bool(detector.cache_info().currsize)}


@app.get("/sensors")
def sensors():
    # Explicitly opt in on a co-located browser. Remote host temperatures are unrelated.
    try:
        value = float(Path("/sys/class/thermal/thermal_zone0/temp").read_text()) / 1000
        if not -20 <= value <= 130:
            value = None
    except (ValueError, OSError):
        value = None
    return {"cpu_temp_c": value}


@app.post("/infer")
def infer(file: UploadFile = File(...)):
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Frame exceeds 8 MiB")
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as src:
            if src.width * src.height > 12_000_000:
                raise HTTPException(413, "Frame exceeds 12 megapixels")
            image = ImageOps.exif_transpose(src).convert("RGB")
    except (ValueError, OSError, Image.DecompressionBombError, UnidentifiedImageError) as e:
        raise HTTPException(400, "Invalid JPEG, PNG or WebP frame") from e
    if not gate.acquire(blocking=False):
        raise HTTPException(503, "Detector busy")
    try:
        start = time.perf_counter()
        rows = predict(image)
        return dict(mode="server", detections=rows, inference_ms=(time.perf_counter()-start)*1000)
    finally:
        gate.release()


app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[1]/"frontend", html=True), name="ui")
