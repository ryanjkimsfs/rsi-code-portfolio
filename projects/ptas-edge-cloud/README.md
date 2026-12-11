# PTAS — On-Device ↔ Server Object Detection

Web app for object detection that **schedules** between **on-device (edge)** and **server** inference. Baseline: scheduler uses **latency feedback** from both paths to toggle. Metrics are collected and exported as **JSON**.

## Architecture (baseline)

- **Camera feed** → **Scheduler** (toggle by logic) → **On-Device Object Detector** | **Server-side Object Detector Hook** → **View Object Detection Results**
- Scheduler receives **latency** from both the on-device detector and the server hook and decides the next path (e.g. EMA-based, with fallback/cooldown).

## Reported metrics

| Metric | Key in JSON | Notes |
|--------|-------------|--------|
| mAP@[.50:.95] | `mAP_50_95` | Eval; requires ground truth |
| AP50 | `AP50` | Eval; requires ground truth |
| Avg Latency (ms) | `avg_latency_ms` | From client-measured inference time |
| P95 Latency (ms) | `p95_latency_ms` | 95th percentile latency |
| Energy / inf (J) | `energy_per_inf_j` | Device API or external measurement |
| Tmax (°C) | `tmax_c` | Device thermal |
| Throttle Duty (%) | `throttle_duty_pct` | Device throttling |
| Deadline Success (%) | `deadline_success_pct` | % of inferences meeting deadline |
| Bandwidth (MB/s) | `bandwidth_mb_s` | Client-computed from payload size / time |

JSON export includes `metrics_summary` (aggregate) and `samples` (per-inference rows). Fill mAP, AP50, energy, Tmax, throttle from your eval or device APIs as needed.

## Quick start

```bash
uv sync
uv run uvicorn server.main:app --reload --port 8000
```

Open http://localhost:8000 → **Start camera** (scheduler chooses edge or server by latency). Use **Start benchmark** to collect samples, then **Download metrics JSON**.

## Experiment environment setup (진척도)

| Item | Status |
|------|--------|
| Baseline flow (camera → scheduler → edge/server → view) | ✅ |
| On-device ↔ server scheduling (latency-based, replacable logic) | ✅ |
| Metrics schema and JSON export | ✅ |
| Object detection client (edge stub / ONNX hook) | ✅ Stub; wire ONNX in `app.js` |
| Object detection server (`/infer`) | ✅ Mock; replace `mock_server_detector` in `server/main.py` |
| Server returns `inference_ms` for client metrics | ✅ |
| mAP/AP50, energy, Tmax, throttle in JSON | Schema only; fill from eval/device |

## Files

- `frontend/index.html` – UI: camera, detections, experiment panel, metrics summary, download JSON
- `frontend/app.js` – Camera, scheduler (latency feedback), edge/server inference, metrics collection, JSON export
- `frontend/metrics-schema.js` – Metric keys and `toExperimentJson()` for clean JSON output
- `frontend/style.css` – Styles including experiment panel
- `server/main.py` – FastAPI: `/`, `/health`, `/infer` (returns `mode`, `detections`, `inference_ms`)

## Wiring your models

See **[docs/MODELS.md](docs/MODELS.md)** for step-by-step instructions to:
- **Use the built-in DETR pretrained model** (server): install PyTorch, run the server, open the app with `preferServer: true` (default).
- **Connect your own model** on the server or export to ONNX for the browser.

### Summary

- **Edge (browser):** Export to ONNX → `frontend/models/object_detection.onnx` (or set `CONFIG.modelUrl`). In `app.js`, implement pre/post in `edgeInference()` and set `CONFIG.preferServer = false`.
- **Server:** The app already uses DETR (`facebook/detr-resnet-50`). To use your own model, replace the logic in `mock_server_detector()` in `server/main.py`. Keep detections as `[{label, score, box:[x1,y1,x2,y2]}]` (box 0–1 normalized).

## Replacing scheduler logic

In `frontend/app.js`, `BaselineScheduler` uses EMA of latency and optional fallback/cooldown. Replace or extend `decide()` and `report(mode, latencyMs, ok)` for your policy (e.g. thermal-aware, deadline-based, or predictive).
