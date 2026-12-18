# PTAS · Edge–cloud object detection

Where should the next camera frame run? PTAS measures the time to receive detections from two implementations of DETR ResNet-50. The browser uses ONNX Runtime Web. The server runs PyTorch behind FastAPI.

## Run

From this directory, use Python 3.12 and [uv](https://docs.astral.sh/uv/). The first model load downloads the Hugging Face weights. Export once to build the browser model locally.

```sh
uv sync --frozen
uv run python export_detr_onnx.py
uv run uvicorn server.main:app --host 127.0.0.1 --port 8000
```

Open [localhost:8000](http://localhost:8000), choose a route, and start the camera. **Edge only** keeps frames in the browser. **Server only** sends JPEGs to the same origin. **Automatic** can use both. The web runtime loads from jsDelivr. Camera access requires localhost or HTTPS.

## Compare routes

1. Use the same scene and target frame rate for each run. Start with the two fixed routes to establish baselines.
2. Start a benchmark. The app discards the specified warmup frames, then stops recording at the requested sample count. Download JSON for the attempt history or CSV for individual frames.
3. Repeat in automatic mode. Compare deadline success and tail latency. A fallback can return a useful detection and still miss the deadline.

### Scheduling policy

The [scheduler](frontend/policy.mjs) samples each available route, then updates a moving average with weight 0.2 on the latest observation. It requires a 10% improvement and 2.5 seconds between preference changes. It probes a route after 15 seconds without a measurement. Failed routes back off for 1 to 30 seconds. Each frame has at most one fallback. Stopping capture cancels pending requests and discards late results.

Enable the temperature checkbox only if the browser and server share a Linux device. The server reads thermal zone 0. Edge work pauses at 78 °C and resumes after two distinct readings at or below 72 °C. These are configurable experiment thresholds in the policy. With no telemetry, the scheduler uses latency. A lost reading cannot clear an active thermal hold.

### Measurements

- End-to-end latency includes JPEG encoding and all attempts. Mean and p95 use successful frames. Deadline success uses every measured frame, including failures.
- Bandwidth is attempted JPEG payload in decimal MB per second. It excludes headers and model downloads.
- Temperature comes from the selected device. Accuracy, energy and throttle duty remain null without labeled examples or independent instrumentation.

[Model details](docs/MODELS.md) · [Server](server/main.py) · [Browser](frontend/app.js)

```sh
node --test tests/*.mjs
uv run python -m unittest discover -s tests -p '*_test.py'
```

[Controlled comparison protocol](docs/EXPERIMENT.md)
