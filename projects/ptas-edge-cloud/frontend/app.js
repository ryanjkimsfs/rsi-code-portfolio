import { emptySummary, toExperimentJson } from './metrics-schema.js';

// ─── Config ─────────────────────────────────────────────────────────────

const CONFIG = {
  modelUrl: '/models/object_detection.onnx',
  inputTensorName: 'images',
  inputSize: 640,
  // When true, edgeInference returns hard-coded demo boxes.
  useEdgeStub: false,
  // When true, use server /infer (DETR). When false, use edge (ONNX or empty).
  preferServer: true,
  fps: 5,
};

// ─── DOM refs ────────────────────────────────────────────────────────────

const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const statusEl = document.getElementById('status');
const videoEl = document.getElementById('preview');
const overlay = document.getElementById('overlay');
const resultsEl = document.getElementById('results');

const startBenchmarkBtn = document.getElementById('startBenchmarkBtn');
const stopBenchmarkBtn = document.getElementById('stopBenchmarkBtn');
const downloadJsonBtn = document.getElementById('downloadJsonBtn');
const clearLogsBtn = document.getElementById('clearLogsBtn');
const summaryEl = document.getElementById('summaryBox');
const logTableBody = document.getElementById('logTableBody');
const logTableHeader = document.getElementById('logTableHeader');

const captureCanvas = document.createElement('canvas');
const captureCtx = captureCanvas.getContext('2d');

let stream = null;
let loopTimer = null;
let running = false;
let benchmarkActive = false;
let benchmarkSamples = [];
let envSnapshot = null;

// ─── Helpers ─────────────────────────────────────────────────────────────

function round(n, d = 2) {
  if (!isFinite(n)) return null;
  const m = Math.pow(10, d);
  return Math.round(n * m) / m;

}

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);

  const idx = Math.min(Math.floor(p * (s.length - 1)), s.length - 1);
  return s[Math.max(0, idx)];
}

function takeEnvSnapshot() {
  return {
    timestamp: new Date().toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    userAgent: navigator.userAgent,
    platform: navigator.platform,

    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory ?? null,

    viewport: { width: window.innerWidth, height: window.innerHeight },
    network: navigator.connection
      ? {
          effectiveType: navigator.connection.effectiveType,
          rtt: navigator.connection.rtt,
          downlink: navigator.connection.downlink,
          saveData: navigator.connection.saveData,
        }
      : null,
  };
}


// ─── Camera lifecycle ─────────────────────────────────────────────────────

async function startCamera() {
  if (!videoEl) {
    setStatus('Video element not found.');
    return;
  }
  try {

    const constraints = [
      { video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: true, audio: false },
    ];
    let lastErr;
    for (const c of constraints) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(c);
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!stream) {
      throw lastErr || new Error('No camera access');
    }
    videoEl.srcObject = stream;
    await videoEl.play();

    if (startBtn) startBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = false;
    running = true;
    setStatus('Camera running — inference active.');
    syncOverlaySize();
    inferenceLoop();
  } catch (err) {
    console.error(err);
    setStatus(`Camera error: ${err.message}`);

  }
}

function stopCamera() {

  running = false;
  benchmarkActive = false;
  if (loopTimer) {
    clearTimeout(loopTimer);
    loopTimer = null;
  }

  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  if (videoEl) videoEl.srcObject = null;
  if (overlay) {
    const ctx = overlay.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, overlay.width, overlay.height);
  }
  if (resultsEl) resultsEl.textContent = 'No predictions yet.';
  if (startBtn) startBtn.disabled = false;
  if (stopBtn) stopBtn.disabled = true;
  setStatus('Camera off.');
}

// ─── Frame capture ───────────────────────────────────────────────────────

async function captureFrame() {
  if (!videoEl.videoWidth || !videoEl.videoHeight) return null;
  captureCanvas.width = videoEl.videoWidth;
  captureCanvas.height = videoEl.videoHeight;
  captureCtx.drawImage(videoEl, 0, 0);

  const t0 = performance.now();
  const blob = await new Promise((resolve) => {
    captureCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85);
  });
  const encodeMs = performance.now() - t0;

  return blob
    ? { blob, encodeMs, blobBytes: blob.size }
    : null;
}

// ─── Scheduler (on-device <-> server, latency-based) ──────────────────────

class BaselineScheduler {
  constructor() {
    this.mode = 'edge';
    this.edgeEma = null;
    this.serverEma = null;

    this.alpha = 0.2;
    this.lastSwitchAt = 0;
    this.minSwitchIntervalMs = 2500;
    this.serverCooldownUntil = 0;
  }

  decide() {
    // Use CONFIG.preferServer: true to run DETR on the server; false for edge (ONNX or empty).
    return CONFIG.preferServer ? 'server' : 'edge';
  }

  reset() {
    this.mode = 'edge';
    this.edgeEma = null;
    this.serverEma = null;
    this.lastSwitchAt = 0;
    this.serverCooldownUntil = 0;

  }

  report(mode, ms, ok) {
    const field = mode === "edge" ? "edgeEma" : "serverEma";
    if (ok) {
      const prev = this[field];
      this[field] = prev == null ? ms : prev * (1 - this.alpha) + ms * this.alpha;
    } else if (mode === "server") {
      this.serverCooldownUntil = performance.now() + 5000;
    }
  }

  async run(blob, edgeFn, serverFn) {
    const chosenMode = this.decide();

    // Primary attempt
    const p0 = performance.now();
    try {
      const resp = chosenMode === "edge" ? await edgeFn(blob) : await serverFn(blob);
      const inferenceMs = performance.now() - p0;
      this.report(chosenMode, inferenceMs, true);

      return {
        chosenMode,
        finalMode: chosenMode,
        fallbackUsed: false,
        primaryInferenceMs: inferenceMs,
        fallbackInferenceMs: 0,
        totalInferenceMs: inferenceMs,
        ok: !!resp?.ok,
        error: "",
      };
    } catch (e) {
      const inferenceMs = performance.now() - p0;
      this.report(chosenMode, inferenceMs, false);

      // Edge => fallback to server
      if (chosenMode === "edge") {
        const f0 = performance.now();
        const resp2 = await serverFn(blob);
        const fallbackMs = performance.now() - f0;
        this.report("server", fallbackMs, true);

        return {
          chosenMode,
          finalMode: "server",
          fallbackUsed: true,
          primaryInferenceMs: inferenceMs,
          fallbackInferenceMs: fallbackMs,
          totalInferenceMs: inferenceMs + fallbackMs,
          ok: !!resp2?.ok,
          error: "",
        };
      }

      // Server failed (no fallback path here)
      return {
        chosenMode,
        finalMode: "error",
        fallbackUsed: false,
        primaryInferenceMs: inferenceMs,
        fallbackInferenceMs: 0,
        totalInferenceMs: inferenceMs,
        ok: false,
        error: e?.message ?? "Server inference failed",
      };
    }
  }
}

const scheduler = new BaselineScheduler();


// ─── On-Device Object Detector ────────────────────────────────────────────

async function edgeInference(blobOrFrame) {
  const frame = blobOrFrame?.blob ? blobOrFrame : { blob: blobOrFrame, encodeMs: 0, blobBytes: 0 };
  const blob = frame.blob;

  const t0 = performance.now();
  let result;

  if (CONFIG.useEdgeStub) {
    result = { mode: 'edge', detections: stubDetections() };
  } else if (!window.ort) {
    // ONNX runtime not wired yet: run with no detections instead of demo boxes.
    result = { mode: 'edge', detections: [] };
  } else {
    // TODO: Wire your ONNX preprocessing/postprocessing here and
    // populate `detections` from the real model.
    result = { mode: 'edge', detections: [] };
  }

  const latencyMs = performance.now() - t0;
  return { ...result, latencyMs };
}

// ─── Server-side Object Detector Hook ─────────────────────────────────────

async function serverInference(blobOrFrame) {
  const frame = blobOrFrame?.blob ? blobOrFrame : { blob: blobOrFrame, encodeMs: 0, blobBytes: 0 };
  const blob = frame.blob;

  const formData = new FormData();
  formData.append('file', blob, 'frame.jpg');

  const t0 = performance.now();
  // Use /api/infer instead of /infer to avoid clashing with static file routing.
  const res = await fetch('/api/infer', { method: 'POST', body: formData });
  const latencyMs = performance.now() - t0;

  if (!res.ok) {
    const msg = await res.text();
    throw new Error(msg || 'Server returned an error.');
  }

  const data = await res.json();
  const serverMs = data.inference_ms != null ? data.inference_ms : latencyMs;
  return {
    mode: 'server',
    detections: data.detections || [],
    latencyMs,
    serverMs,
  };
}

// ─── Inference loop (Scheduler drives edge vs server) ─────────────────────

async function inferenceLoop() {
  if (!running) return;

  const mode = scheduler.decide();

  try {
    const frame = await captureFrame();
    if (!frame) {
      scheduleNext();
      return;
    }

    let response;
    if (mode === 'edge') {
      response = await edgeInference(frame);
    } else {
      response = await serverInference(frame);
    }

    scheduler.report(response.mode, response.latencyMs, true);

    renderResults(response.detections, response.mode);
    drawDetections(response.detections);

    if (benchmarkActive && startBenchmarkBtn) {
      benchmarkSamples.push({
        iteration: benchmarkSamples.length,
        ts: new Date().toISOString(),
        chosenMode: mode,
        finalMode: response.mode,
        latencyMs: response.latencyMs,
        blobBytes: frame.blobBytes,
        ok: true,
        error: '',
      });
      renderMetricsSummary();
      renderLogTable();
    }
  } catch (err) {
    console.error(err);
    setStatus(`Inference error: ${err.message}`);
    scheduler.report(mode, 0, false);

    if (benchmarkActive && startBenchmarkBtn) {
      benchmarkSamples.push({
        iteration: benchmarkSamples.length,
        ts: new Date().toISOString(),
        chosenMode: mode,
        finalMode: 'error',
        latencyMs: 0,
        blobBytes: 0,
        ok: false,
        error: err?.message ?? 'Inference failed',
      });
      renderMetricsSummary();
      renderLogTable();
    }
  }

  scheduleNext();
}

function scheduleNext() {
  if (!running) return;
  const fps = benchmarkActive
    ? Math.max(1, parseInt(document.getElementById('targetFps')?.value || CONFIG.fps, 10))
    : CONFIG.fps;
  loopTimer = setTimeout(inferenceLoop, 1000 / fps);
}

// ─── Stubs & rendering ────────────────────────────────────────────────────

function stubDetections() {
  return [
    { label: 'demo-person', score: 0.92, box: [0.15, 0.2, 0.55, 0.85] },
    { label: 'demo-bike', score: 0.81, box: [0.45, 0.35, 0.9, 0.75] },
  ];
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function renderResults(detections, mode) {
  if (!resultsEl) return;
  if (!detections?.length) {
    resultsEl.textContent = 'No detections.';
    return;
  }
  resultsEl.innerHTML = '';
  detections.forEach((det, idx) => {
    const item = document.createElement('div');
    item.className = 'result-item';
    item.textContent = `${idx + 1}. [${mode}] ${det.label} — ${(det.score * 100).toFixed(1)}%`;
    resultsEl.appendChild(item);
  });
}

function drawDetections(detections) {
  if (!detections?.length || !overlay) return;
  syncOverlaySize();
  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  ctx.strokeStyle = '#3dd68c';
  ctx.lineWidth = 3;
  ctx.font = '14px Space Grotesk, sans-serif';
  ctx.fillStyle = 'rgba(61, 214, 140, 0.15)';

  detections.forEach((det) => {
    const [x1, y1, x2, y2] = det.box;
    const px = x1 * overlay.width;
    const py = y1 * overlay.height;
    const w = (x2 - x1) * overlay.width;
    const h = (y2 - y1) * overlay.height;
    ctx.fillRect(px, py, w, h);
    ctx.strokeRect(px, py, w, h);
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(`${det.label} ${(det.score * 100).toFixed(0)}%`, px + 6, py + 18);
    ctx.fillStyle = 'rgba(61, 214, 140, 0.15)';
  });
}

function syncOverlaySize() {
  if (!videoEl || !overlay) return;
  const rect = videoEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  overlay.width = rect.width;
  overlay.height = rect.height;
  overlay.style.width = `${rect.width}px`;
  overlay.style.height = `${rect.height}px`;
}

// ─── Metrics summary & JSON export ────────────────────────────────────────

function computeMetricsSummary() {
  const samples = benchmarkSamples.filter((s) => s.latencyMs != null && s.latencyMs > 0);
  const okSamples = benchmarkSamples.filter((s) => s.ok);
  const latencyArr = samples.map((s) => s.latencyMs);
  const bytesArr = benchmarkSamples.map((s) => s.blobBytes).filter((b) => b > 0);
  const totalBytes = bytesArr.reduce((a, b) => a + b, 0);
  const totalDurationMs = benchmarkSamples.length > 0
    ? (new Date(benchmarkSamples[benchmarkSamples.length - 1].ts) - new Date(benchmarkSamples[0].ts)) || 1
    : 1;
  const bandwidthBytesPerSec = totalBytes / (totalDurationMs / 1000);
  const bandwidthMbS = bandwidthBytesPerSec / (1024 * 1024);

  const summary = {
    ...emptySummary(),
    avg_latency_ms: latencyArr.length ? round(mean(latencyArr)) : null,
    p95_latency_ms: latencyArr.length ? round(percentile(latencyArr, 0.95)) : null,
    deadline_success_pct: benchmarkSamples.length
      ? round((okSamples.length / benchmarkSamples.length) * 100, 2)
      : null,
    bandwidth_mb_s: round(bandwidthMbS, 4),
  };
  return summary;
}

function renderMetricsSummary() {
  if (!summaryEl) return;
  if (!benchmarkSamples.length) {
    summaryEl.textContent = JSON.stringify({ note: 'No samples yet. Start camera and Start Benchmark.' }, null, 2);
    return;
  }
  const summary = computeMetricsSummary();
  const out = {
    samples: benchmarkSamples.length,
    metrics_summary: summary,
    scheduler: {
      mode: scheduler.mode,
      edgeEma: scheduler.edgeEma != null ? round(scheduler.edgeEma) : null,
      serverEma: scheduler.serverEma != null ? round(scheduler.serverEma) : null,
    },
  };
  summaryEl.textContent = JSON.stringify(out, null, 2);
}

function renderLogTable() {
  if (!logTableHeader || !logTableBody) return;
  const cols = ['iteration', 'chosenMode', 'finalMode', 'latencyMs', 'blobBytes', 'ok', 'error'];
  logTableHeader.innerHTML = '';
  cols.forEach((c) => {
    const th = document.createElement('th');
    th.textContent = c;
    th.style.textAlign = 'left';
    th.style.padding = '8px';
    th.style.borderBottom = '1px solid rgba(255,255,255,0.14)';
    logTableHeader.appendChild(th);
  });
  logTableBody.innerHTML = '';
  const view = benchmarkSamples.slice(-50);
  view.forEach((row) => {
    const tr = document.createElement('tr');
    cols.forEach((c) => {
      const td = document.createElement('td');
      let v = row[c];
      if (typeof v === 'number') v = round(v, 2);
      if (typeof v === 'boolean') v = v ? '1' : '0';
      td.textContent = v ?? '';
      td.style.padding = '6px 8px';
      td.style.borderBottom = '1px solid rgba(255,255,255,0.08)';
      td.style.color = c === 'error' && row.error ? 'rgba(255,180,180,0.95)' : 'rgba(255,255,255,0.82)';
      tr.appendChild(td);
    });
    logTableBody.appendChild(tr);
  });
}

function downloadMetricsJson() {
  const runName = (document.getElementById('runName')?.value || 'run_1').trim();
  const summary = computeMetricsSummary();
  const payload = toExperimentJson({
    runName,
    timestamp: envSnapshot?.timestamp || new Date().toISOString(),
    env: envSnapshot,
    summary,
    samples: benchmarkSamples,
  });
  const name = (envSnapshot?.timestamp || 'run').replace(/[:.]/g, '-');
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ptas_metrics_${name}.json`;

  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}


// ─── Benchmark controls ───────────────────────────────────────────────────

function startBenchmark() {
  if (!stream) {
    setStatus('Start camera first.');
    return;
  }
  benchmarkSamples = [];
  envSnapshot = takeEnvSnapshot();
  scheduler.reset();
  benchmarkActive = true;
  if (startBenchmarkBtn) startBenchmarkBtn.disabled = true;
  if (stopBenchmarkBtn) stopBenchmarkBtn.disabled = false;
  setStatus('Benchmark running — samples collected each inference.');
  renderMetricsSummary();
  renderLogTable();
}

function stopBenchmark() {
  benchmarkActive = false;
  if (startBenchmarkBtn) startBenchmarkBtn.disabled = false;
  if (stopBenchmarkBtn) stopBenchmarkBtn.disabled = true;
  setStatus('Benchmark stopped.');
  renderMetricsSummary();
  renderLogTable();
}

function clearLogs() {
  benchmarkSamples = [];
  envSnapshot = takeEnvSnapshot();
  renderMetricsSummary();
  renderLogTable();
}

// ─── Event bindings ───────────────────────────────────────────────────────

if (startBtn) startBtn.addEventListener('click', startCamera);
if (stopBtn) stopBtn.addEventListener('click', stopCamera);
window.addEventListener('resize', syncOverlaySize);

if (startBenchmarkBtn) startBenchmarkBtn.addEventListener('click', startBenchmark);
if (stopBenchmarkBtn) stopBenchmarkBtn.addEventListener('click', stopBenchmark);
if (downloadJsonBtn) downloadJsonBtn.addEventListener('click', downloadMetricsJson);
if (clearLogsBtn) clearLogsBtn.addEventListener('click', clearLogs);

// Initial summary
if (summaryEl) summaryEl.textContent = JSON.stringify({ note: 'Start camera, then Start Benchmark to collect metrics.' }, null, 2);
