# Connecting a model (DETR or your own)

The app can run object detection in two ways: **server** (Python + PyTorch) or **edge** (browser, ONNX). Detections must be in the form `{ label, score, box: [x1, y1, x2, y2] }` with `box` normalized 0–1.

---

## Option 1: Use the built-in DETR pretrained model (server)

The server already uses **DETR** (`facebook/detr-resnet-50`) from Hugging Face. No extra model file is required; it downloads on first run.

### Steps

1. **Install PyTorch** (required by the server; pick one):

   ```bash
   # CPU only
   uv pip install torch torchvision

   # Or with CUDA / Metal: see https://pytorch.org/get-started/locally/
   ```

2. **Install project dependencies** (if not already):

   ```bash
   uv sync
   ```

3. **Start the server**:

   ```bash
   uv run uvicorn server.main:app --reload --port 8000
   ```

   On first run, Hugging Face will download `facebook/detr-resnet-50` (≈160MB).

4. **Use server inference in the frontend**  
   In `frontend/app.js`, set:

   ```js
   preferServer: true,   // in CONFIG
   ```

   (This is the default.) The scheduler will send camera frames to `POST /infer` and display DETR boxes.

5. **Open the app**: go to **http://localhost:8000** → **Start camera**. You should see DETR detections over the video.

### Using a different DETR variant

Edit `server/main.py` and change the model name:

```python
# Example: larger backbone
IMAGE_PROCESSOR = AutoImageProcessor.from_pretrained("facebook/detr-resnet-101")
DETR_MODEL = AutoModelForObjectDetection.from_pretrained("facebook/detr-resnet-101")
```

Other Hugging Face object-detection models (e.g. other DETR variants) can be used the same way as long as you map their outputs to `Detection(label, score, box)` with normalized boxes.

---

## Option 2: Connect your own model on the server

1. Implement your detector so it takes image bytes and returns a list of detections in the same format as DETR.
2. In `server/main.py`, replace or change the logic inside `mock_server_detector()` (or rename it) so it calls your model instead of `DETR_MODEL`.
3. Keep the return type as `List[Detection]` with `box` as `[x1, y1, x2, y2]` normalized to 0–1 (divide by image width/height).

Example shape:

```python
detections.append(
    Detection(
        label="your_class_name",
        score=float(score),
        box=[x1 / width, y1 / height, x2 / width, y2 / height],
    )
)
```

---

## Option 3: Run your model in the browser (edge / ONNX)

1. **Export your model to ONNX** (e.g. from PyTorch):

   ```python
   torch.onnx.export(model, dummy_input, "object_detection.onnx", ...)
   ```

2. **Put the ONNX file where the frontend can load it**  
   e.g. `frontend/models/object_detection.onnx`, and ensure the server serves that path (e.g. `/models/object_detection.onnx`). Or set `CONFIG.modelUrl` in `app.js` to your URL.

3. **Wire inference in the frontend**  
   In `frontend/app.js`, inside `edgeInference()`:
   - Decode the image blob (e.g. create an `ImageBitmap` or use a canvas).
   - Preprocess to the input shape your ONNX model expects (e.g. resize to 640×640, normalize).
   - Run `session.run({ [CONFIG.inputTensorName]: inputTensor })` with ONNX Runtime Web.
   - Post-process the outputs into `detections: [{ label, score, box: [x1,y1,x2,y2] }]` with coordinates normalized 0–1.

4. **Use edge in the UI**  
   Set `CONFIG.preferServer = false` so the scheduler uses the edge path.

---

## Quick reference

| Goal                         | Action |
|-----------------------------|--------|
| Use standard DETR (server)  | Install torch, run server, keep `preferServer: true` (default). |
| Use another Hugging Face model | Change `from_pretrained(...)` in `server/main.py` and adapt post_process if needed. |
| Use your own server model   | Replace the body of `mock_server_detector()` in `server/main.py`. |
| Use your model in the browser | Export to ONNX, place file, implement pre/post in `edgeInference()`, set `preferServer: false`. |
