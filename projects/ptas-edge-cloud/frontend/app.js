import { Scheduler, dispatch, summarize } from './policy.mjs';
import { emptySummary, toExperimentJson } from './metrics-schema.js';

// ─── Config ──────────────────────────────────────────────────────────────────
const CONFIG = {
  modelUrl: './models/detr-resnet-50.onnx',

  scoreThreshold: 0.35,

};

import { parseDetrOutput } from './detr.mjs';
// ─── DOM refs ─────────────────────────────────────────────────────────────────
const startBtn           = document.getElementById('startBtn');
const stopBtn            = document.getElementById('stopBtn');
const statusEl           = document.getElementById('status');
const videoEl            = document.getElementById('preview');
const overlay            = document.getElementById('overlay');
const startBenchmarkBtn  = document.getElementById('startBenchmarkBtn');
const stopBenchmarkBtn   = document.getElementById('stopBenchmarkBtn');
const downloadJsonBtn    = document.getElementById('downloadJsonBtn');
const downloadCsvBtn     = document.getElementById('downloadCsvBtn');
const clearLogsBtn       = document.getElementById('clearLogsBtn');
const summaryEl          = document.getElementById('summaryBox');
const logTableBody       = document.getElementById('logTableBody');
const logTableHeader     = document.getElementById('logTableHeader');

const captureCanvas = document.createElement('canvas');
const captureCtx    = captureCanvas.getContext('2d');

// ─── State ────────────────────────────────────────────────────────────────────
let stream          = null;
let loopTimer       = null;
let running         = false;
let benchmarkActive = false;
let benchmarkSamples = [];
let envSnapshot     = null;

// ─── ONNX session (lazy-loaded on first edge inference) ───────────────────────
let ortSession = null;

async function loadOrtSession() {
  if (ortSession) return ortSession;
  if (!window.ort) throw new Error('ONNX Runtime Web not loaded.');
  setStatus('Loading ONNX model…');
  ortSession = await ort.InferenceSession.create(CONFIG.modelUrl, {
    executionProviders: ['wasm'],
  });

  return ortSession;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function round(n, d = 2) {
  if (!isFinite(n)) return null;
  return Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
}
function setStatus(text) { if (statusEl) statusEl.textContent = text; }

function takeEnvSnapshot() {
  return {
    timestamp: new Date().toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    language: navigator.language,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory ?? null,
    screen: { width: screen.width, height: screen.height, dpr: window.devicePixelRatio },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    network: navigator.connection ? {
      effectiveType: navigator.connection.effectiveType,
      rtt: navigator.connection.rtt,
      downlink: navigator.connection.downlink,
      saveData: navigator.connection.saveData,
    } : null,
  };
}

// ─── Camera lifecycle ─────────────────────────────────────────────────────────
let session, policy, trial, sensor, sensorTime;
const field = id => document.getElementById(id);
const number = (id,min,max) => Math.max(min, Math.min(max, Math.floor(+field(id).value) || min));
async function startCamera() {
  if (!videoEl) { setStatus('Video element not found.'); return; }
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus('Camera error: getUserMedia is not available. The page must be served over HTTPS or localhost.');
    return;
  }
  try {
    startBtn.disabled = true;
    const constraints = [
      { video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { facingMode: 'user',        width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: true, audio: false },
    ];
    let lastErr;
    for (const c of constraints) {
      try { stream = await navigator.mediaDevices.getUserMedia(c); break; }
      catch (e) { lastErr = e; }
    }
    if (!stream) throw lastErr || new Error('No camera access');
    videoEl.srcObject = stream;
    await videoEl.play().catch(err => {
      // AbortError is expected when the browser's autoplay races with play(); ignore it.
      if (err.name !== 'AbortError') throw err;
    });
    startBtn.disabled = true;
    stopBtn.disabled  = false;
    running = true;
    session = new AbortController();
    policy = new Scheduler();
    field('route').disabled = field('sensor').disabled = true;
    sensorTime = sensor = null;
    startBenchmarkBtn.disabled = false;
    setStatus('Camera running — inference active.');
    syncOverlaySize();
    inferenceLoop(session.signal);
  } catch (err) {
    stopCamera();
    setStatus(`Camera error: ${err.message}`);
  }
}

function stopCamera() {
  running         = false;
  session?.abort();
  stopBenchmark();
  startBenchmarkBtn.disabled = true;
  field('route').disabled = field('sensor').disabled = false;
  if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  if (videoEl) videoEl.srcObject = null;
  if (overlay) { const ctx = overlay.getContext('2d'); ctx?.clearRect(0, 0, overlay.width, overlay.height); }
  startBtn.disabled = false;
  stopBtn.disabled  = true;
  setStatus('Camera off.');
}

// ─── Frame capture ────────────────────────────────────────────────────────────
async function captureFrame() {
  if (!videoEl.videoWidth || !videoEl.videoHeight) return null;
  captureCanvas.width  = videoEl.videoWidth;
  captureCanvas.height = videoEl.videoHeight;
  captureCtx.drawImage(videoEl, 0, 0);
  const t0   = performance.now();
  const blob = await new Promise(r => captureCanvas.toBlob(r, 'image/jpeg', 0.85));
  return blob ? { blob, encodeMs: performance.now() - t0, blobBytes: blob.size } : null;
}

// ─── DETR ONNX pre/post-processing ───────────────────────────────────────────
// DETR expects float32 pixel_values [1, 3, H, W], normalised with ImageNet stats.
// pixel_mask [1, H, W] (all 1s — full image).
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD  = [0.229, 0.224, 0.225];

// Match the fixed edge graph while preserving the camera aspect ratio.
async function blobToDetrTensors(blob) {
  const bmp = await createImageBitmap(blob);
  const dstW=864, dstH=640;
  const scale=Math.min(dstW/bmp.width,dstH/bmp.height);
  const w=Math.max(1,Math.round(bmp.width*scale));
  const h=Math.max(1,Math.round(bmp.height*scale));
  const dx=Math.floor((dstW-w)/2), dy=Math.floor((dstH-h)/2);
  const offscreen = new OffscreenCanvas(dstW, dstH);
  const ctx2d = offscreen.getContext('2d');
  ctx2d.fillStyle='rgb(124,116,104)';
  ctx2d.fillRect(0,0,dstW,dstH);
  ctx2d.drawImage(bmp,dx,dy,w,h);
  bmp.close();
  const unpad = (n,k) => Math.max(0,Math.min(1,k%2 ? (n*dstH-dy)/h : (n*dstW-dx)/w));

  const imageData = ctx2d.getImageData(0, 0, dstW, dstH);
  const { data }  = imageData; // RGBA uint8

  // Build CHW float32 (channels-first), normalised
  const pixelValues = new Float32Array(3 * dstH * dstW);
  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const src = (y * dstW + x) * 4;
      for (let c = 0; c < 3; c++) {
        const val = data[src + c] / 255;
        pixelValues[c * dstH * dstW + y * dstW + x] =
          (val - IMAGENET_MEAN[c]) / IMAGENET_STD[c];
      }
    }
  }

  // pixel_mask: all 1s [1, H, W]
  const pixelMask = new BigInt64Array(dstH * dstW).fill(1n);

  const pixelValuesTensor = new ort.Tensor('float32', pixelValues, [1, 3, dstH, dstW]);
  const pixelMaskTensor   = new ort.Tensor('int64',   pixelMask,   [1, dstH, dstW]);

  return { pixelValuesTensor, pixelMaskTensor, unpad };
}

// ─── Edge inference (ONNX DETR) ───────────────────────────────────────────────
async function edgeInference(frame) {
  const blob = frame?.blob ?? frame;

  const t0 = performance.now();
  const session = await loadOrtSession();
  const { pixelValuesTensor, pixelMaskTensor, unpad } = await blobToDetrTensors(blob);

  // DETR HuggingFace ONNX export uses these input names
  const inputs = {
    pixel_values: pixelValuesTensor,
    pixel_mask:   pixelMaskTensor,
  };

  const feeds = Object.fromEntries(session.inputNames.map(k=>[k,inputs[k]]));
  const results = await session.run(feeds);
  const latencyMs  = performance.now() - t0;

  // Output names from HuggingFace DETR ONNX export
  const logitsTensor = results['logits'];
  const boxesTensor  = results['pred_boxes'];

  const detections = parseDetrOutput(logitsTensor, boxesTensor, CONFIG.scoreThreshold)
    .map(d => ({...d,box:d.box.map(unpad)}))
    .filter(d => d.box[2] > d.box[0] && d.box[3] > d.box[1]);

  return { mode: 'edge', detections, latencyMs };
}

// ─── Server inference ─────────────────────────────────────────────────────────
async function serverInference(frame, signal) {
  const blob = frame?.blob ?? frame;

  const formData = new FormData();
  formData.append('file', blob, 'frame.jpg');

  const t0  = performance.now();
  const res = await fetch('/infer', { method: 'POST', body: formData, signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
  const latencyMs = performance.now() - t0;

  if (!res.ok) throw new Error('Server HTTP ' + res.status);

  const data      = await res.json();
  if (!Number.isFinite(data.inference_ms) || data.inference_ms < 0) throw Error('Missing server timing');
  const serverMs = data.inference_ms;
  return { mode: data.mode, detections: data.detections, latencyMs, serverMs };
}


async function inferenceLoop(signal) {
  if (signal.aborted) return;
  const startMs = performance.now();
  const deadlineMs = 1000 / number('targetFps',1,60);
  const activeTrial = trial;
  try {
    if (field('sensor').checked && (sensorTime === null || startMs - sensorTime >= 1000)) {
      try {
        const r = await fetch('/sensors',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(500)])});
        sensor = r.ok ? (await r.json()).cpu_temp_c : null;
      } catch { sensor = null; }
      if (signal.aborted) return;
      sensorTime = performance.now();
    }
    const heat = policy.observe(sensor,sensorTime,performance.now());
    const frame = await captureFrame();
    if (!frame || signal.aborted) return;
    if (videoEl.srcObject !== stream) return;
    const result = await dispatch(policy,field('route').value,
      k => k === 'edge' ? edgeInference(frame) : serverInference(frame,signal),
      ()=>performance.now(),signal);
    if (signal.aborted) return;
    const endMs = performance.now();
    const error = result.attempts.filter(a=>!a.ok).map(a=>a.route+' · '+a.error).join(', ');
    const row = {
      iteration: benchmarkSamples.length+1, ts:new Date().toISOString(),
      startMs,endMs,deadlineMs,latencyMs:endMs-startMs,encodeMs:frame.encodeMs,
      chosenMode:result.chosenMode, finalMode:result.mode, serverMs:result.serverMs ?? null,
      uploadBytes:result.attempts.some(a=>a.route==='server') ? frame.blobBytes : 0,
      heat,tempC:heat==='unknown' ? null : sensor, reason:result.reason, attempts:result.attempts,
      numDetections:result.detections.length,ok:result.ok,error
    };
    drawDetections(result.detections);
    setStatus([result.mode, result.reason, Math.round(row.latencyMs)+' ms',row.numDetections+' objects', error].filter(Boolean).join(' · '));
    if (benchmarkActive && activeTrial === trial) {
      if (trial.warmup > 0) trial.warmup--;
      else {
        benchmarkSamples.push(row);
        if (benchmarkSamples.length >= trial.count) stopBenchmark();
      }
      renderMetricsSummary(); renderLogTable();
    }
  } catch(e) {
    if (!signal.aborted) setStatus(e.message);
  } finally {
    if (!signal.aborted) {
      const hold = policy.order(performance.now(),field('route').value).routes.length ? 0 : 500;
      loopTimer = setTimeout(()=>inferenceLoop(signal),Math.max(hold, deadlineMs - (performance.now()-startMs)));
    }
  }
}

function drawDetections(detections) {
  if (!overlay) return;
  syncOverlaySize();
  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (!detections?.length) return;

  ctx.strokeStyle = '#3dd68c';
  ctx.lineWidth   = 3;
  ctx.font        = '14px ui-sans-serif, system-ui, sans-serif';

  detections.forEach(det => {
    const [x1, y1, x2, y2] = det.box;
    const px = x1 * overlay.width,  py = y1 * overlay.height;
    const w  = (x2 - x1) * overlay.width, h = (y2 - y1) * overlay.height;
    ctx.fillStyle = 'rgba(61,214,140,0.12)';
    ctx.fillRect(px, py, w, h);
    ctx.strokeRect(px, py, w, h);
    const label = `${det.label} ${(det.score * 100).toFixed(0)}%`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(px, py - 20, ctx.measureText(label).width + 12, 20);
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(label, px + 6, py - 5);
  });
}

function syncOverlaySize() {
  if (!videoEl || !overlay) return;
  const rect = videoEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  overlay.width  = rect.width;
  overlay.height = rect.height;
  overlay.style.width  = `${rect.width}px`;
  overlay.style.height = `${rect.height}px`;
}


function computeMetricsSummary() { return summarize(benchmarkSamples); }
function renderMetricsSummary() {
  const m = computeMetricsSummary();
  const fmt = v => v==null ? '—' : round(v);
  summaryEl.textContent = [
    trial ? (trial.warmup ? 'Warmup · '+trial.warmup+' remaining' : m.frames+' / '+trial.count+' frames') : m.frames+' frames',
    m.failed+' failed',m.fallbacks+' recovered',
    'Mean '+fmt(m.avg_latency_ms)+' ms','P95 '+fmt(m.p95_latency_ms)+' ms',
    'On time '+fmt(m.deadline_success_pct)+'%','Peak '+fmt(m.tmax_c)+' °C',
    'JPEG payload '+fmt(m.bandwidth_mb_s)+' MB/s'
  ].join('   ·   ');
  downloadCsvBtn.disabled = downloadJsonBtn.disabled = !benchmarkSamples.length;
}

function renderLogTable() {
  if (!logTableHeader || !logTableBody) return;
  const cols = ['iteration','chosenMode','finalMode','latencyMs','serverMs','encodeMs','uploadBytes','reason','numDetections','ok','error'];
  logTableHeader.innerHTML = '';
  cols.forEach(c => {
    const th = document.createElement('th');
    th.textContent = c; th.style.cssText = 'text-align:left;padding:8px;border-bottom:1px solid rgba(255,255,255,0.14);';
    logTableHeader.appendChild(th);
  });
  logTableBody.innerHTML = '';
  const displayRows = Math.max(5, parseInt(document.getElementById('displayRows')?.value || '30', 10));
  benchmarkSamples.slice(-displayRows).forEach(row => {
    const tr = document.createElement('tr');
    cols.forEach(c => {
      const td = document.createElement('td');
      let v = row[c];
      if (typeof v === 'number') v = round(v, 2);
      if (typeof v === 'boolean') v = v ? '1' : '0';
      td.textContent = v ?? '';
      td.style.cssText = `padding:6px 8px;border-bottom:1px solid rgba(255,255,255,0.08);color:${c === 'error' && row.error ? 'rgba(255,180,180,0.95)' : 'rgba(255,255,255,0.82)'};`;
      tr.appendChild(td);
    });
    logTableBody.appendChild(tr);
  });
}

// ─── Downloads ────────────────────────────────────────────────────────────────
function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

function downloadMetricsJson() {
  const runName  = (document.getElementById('runName')?.value || 'run_1').trim();
  const summary  = computeMetricsSummary();
  const payload  = toExperimentJson({ runName, timestamp: envSnapshot?.timestamp || new Date().toISOString(), env: envSnapshot, summary, samples: benchmarkSamples });
  const name     = (envSnapshot?.timestamp || 'run').replace(/[:.]/g, '-');
  downloadBlob(`ptas_metrics_${name}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

function downloadMetricsCsv() {
  if (!benchmarkSamples.length) return;
  const cols = Object.keys(benchmarkSamples[0]);
  const esc  = v => { const s = String(Array.isArray(v) ? JSON.stringify(v) : v ?? ''); return /[,"\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s; };
  const csv  = [cols.join(','), ...benchmarkSamples.map(r => cols.map(k => esc(r[k])).join(','))].join('\n');
  const name = (envSnapshot?.timestamp || 'run').replace(/[:.]/g, '-');
  downloadBlob(`ptas_metrics_${name}.csv`, csv, 'text/csv');
}


function startBenchmark() {
  if (!running || benchmarkActive) return;
  trial={warmup:number('warmupIters',0,10000),count:number('measureIters',1,10000)};
  benchmarkActive=true;
  benchmarkSamples=[];
  envSnapshot={...takeEnvSnapshot(),...trial,route:field('route').value,localSensor:field('sensor').checked};
  startBenchmarkBtn.disabled=clearLogsBtn.disabled=true;
  stopBenchmarkBtn.disabled=false;
  renderMetricsSummary();renderLogTable();
}
function stopBenchmark() {
  benchmarkActive=false;
  trial=null;
  startBenchmarkBtn.disabled=!running;
  stopBenchmarkBtn.disabled=true;
  clearLogsBtn.disabled=false;
}
startBtn.onclick=startCamera;
stopBtn.onclick=stopCamera;
window.addEventListener('pagehide',stopCamera);
startBenchmarkBtn.onclick=startBenchmark;
stopBenchmarkBtn.onclick=stopBenchmark;
clearLogsBtn.onclick=()=>{ benchmarkSamples=[]; renderMetricsSummary();renderLogTable(); };
downloadJsonBtn.onclick=downloadMetricsJson;
downloadCsvBtn.onclick=downloadMetricsCsv;
startBenchmarkBtn.disabled=true;
renderMetricsSummary();renderLogTable();
