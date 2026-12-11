# Runbook — filling **Table 1** (zero-shot detection performance)

This is the step-by-step for the **red-text priority**: get
`mAP@0.5, mAP@0.5:0.95, precision, recall` for every zero-shot model in Table 1.

Everything is already wired to your real dataset and verified. What remains is
mostly **your** actions: install a backend, add an API key, or supply weights.

---

## 0. What is already done (no action needed)

- **Dataset is wired to your Roboflow export**, TEST split (47 images), via
  `configs/dataset.yaml`.
- **The `--` class is treated as 상추 (lettuce)** and the empty
  `Traditional-Market` supercategory is dropped — handled at load time, your
  raw export is untouched. GT boxes scored: 깻잎 174, 더덕 168, 상추 80, 연근 31,
  쑥갓 14.
- **Open-vocab → Korean class resolution** is set up in
  `configs/class_synonyms.yaml` (e.g. `"lotus root" → 연근`). Grow it as you read
  real outputs.
- **The scoring path is verified** end-to-end on your data (an oracle run scored
  mAP@0.5 = 0.997).
- **The traditional path is verified** — YOLO runs on your images (it outputs
  COCO words like "bowl", so its class-aware mAP will be ~0; that is exactly the
  baseline weakness the paper argues).

The pipeline for every row:
```
run_detection.py  →  results/predictions/<model>.json
evaluate.py       →  results/tables/<model>.metrics.json
make_table1.py    →  results/tables/table1.md + table1.csv
```
Or do all enabled models at once: `python scripts/run_all.py`.

**One-time environment:**
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # you'll paste keys in here below
pytest -q                       # 11 passing = plumbing OK
```
> macOS SSL note: if any download/API call fails with
> `CERTIFICATE_VERIFY_FAILED`, run the
> `/Applications/Python 3.x/Install Certificates.command` once.

---

## A. Traditional detectors — YOLO, RT-DETR, RT-DETRv2

### A1. RT-DETR — ✅ runs now, no setup
```bash
python scripts/run_detection.py --model rtdetr     # downloads rtdetr-l.pt
python scripts/evaluate.py       --model rtdetr
```

### A2. YOLO (YOLO26 / YOLOv13) — ⚠️ needs the right weights
Your installed `ultralytics` (8.3.221) does **not** ship `yolo26.pt` /
`yolov13*.pt` for auto-download (you'll see
`No such file or directory: 'yolo26.pt'`). Pick one:

- **YOLO26:** `pip install -U ultralytics`, then `weights: yolo26.pt` auto-downloads.
- **YOLOv13:** download a checkpoint from
  https://github.com/iMoonLab/yolov13, save it locally, and set
  `params.weights` to that path in `configs/models.yaml`.
- **Interim baseline (works today):** set `weights: yolo11x.pt` in the `yolo26`
  entry — it auto-downloads on any 8.3.x. Use this to get a number now and swap
  in YOLO26 later.

Then:
```bash
python scripts/run_detection.py --model yolo26
python scripts/evaluate.py       --model yolo26
```

### A3. RT-DETRv2 — ⚠️ external repo, currently disabled
Not on PyPI. The adapter (`src/detectors/traditional/rtdetrv2.py`) is a marked
stub. To enable:
1. `git clone https://github.com/lyuwenyu/RT-DETR third_party/RT-DETR`
2. Download an RT-DETRv2 checkpoint into
   `third_party/RT-DETR/rtdetrv2_pytorch`.
3. Fill in `_load` / `predict` in the adapter using that repo's
   `tools/infer.py` (load config + checkpoint, run on the image, convert its
   `[x,y,x,y]` outputs into `Detection`).
4. In `configs/models.yaml`, set `rtdetrv2` `enabled: true` and fill
   `params.config` / `params.weights`.
> If RT-DETRv2 setup is slow, RT-DETR (A1) already covers the "DETR family" row;
> add RT-DETRv2 later.

---

## B. Open-source LVLMs (zero-shot) — Gemma-4, gpt-oss-120b

These need an **inference endpoint** — the code (`openai_compatible` adapter) is
done, but the model has to be served somewhere. Two routes:

### B1. Serve locally (OpenAI-compatible) — Ollama / vLLM / TGI
```bash
# Example with Ollama:
ollama serve                      # starts http://localhost:11434
ollama pull gpt-oss:120b          # and your Gemma model
```
In `.env`:
```
LOCAL_OPENAI_BASE_URL=http://localhost:11434/v1
LOCAL_OPENAI_API_KEY=ollama
```
> A 120B model needs a large GPU / lots of RAM. If you don't have the hardware,
> use B2.

### B2. Hosted open models (easiest) — OpenRouter / Together / Groq / Fireworks
These expose gpt-oss / Gemma over an OpenAI-compatible URL. In `.env`:
```
LOCAL_OPENAI_BASE_URL=https://openrouter.ai/api/v1     # or the provider's URL
LOCAL_OPENAI_API_KEY=<your key>
```
(For Gemma specifically you can also use Google AI Studio — see C2, `gemma-*`.)

### B3. Set the real model ids, then run
The names in `models.yaml` (`gemma-4-31b-it`, `gemma-4-26b-a4b-it`,
`gpt-oss-120b`) are from the doc — **confirm what your provider actually
exposes** and paste the exact id into each entry's `model:`:
```bash
curl $LOCAL_OPENAI_BASE_URL/models        # lists servable ids
```
Then:
```bash
python scripts/run_detection.py --model gpt-oss-120b --limit 3   # smoke test first
python scripts/run_detection.py --model gpt-oss-120b
python scripts/evaluate.py       --model gpt-oss-120b
# repeat for gemma-4-31b-it, gemma-4-26b-a4b-it
```

---

## C. Closed-source LVLMs (zero-shot) — GPT 5.5 / 5.4-mini, Gemini 3.1 Pro / 3.5 Flash

Code is done; you just need **API keys** and the **correct model ids**.

### C1. GPT (gpt-5.5, gpt-5.4-mini) — needs `OPENAI_API_KEY`
1. Key from https://platform.openai.com → paste into `.env`:
   `OPENAI_API_KEY=sk-...`
2. `pip install openai`
3. Confirm the id exists (5.5 / 5.4-mini are the doc's target names):
   ```bash
   python -c "from openai import OpenAI; print([m.id for m in OpenAI().models.list()])"
   ```
   Edit `model:` in `models.yaml` if the real id differs.
4. Run:
   ```bash
   python scripts/run_detection.py --model gpt-5.5 --limit 3
   python scripts/run_detection.py --model gpt-5.5
   python scripts/evaluate.py       --model gpt-5.5
   # repeat for gpt-5.4-mini
   ```

### C2. Gemini (gemini-3.1-pro, gemini-3.5-flash) — needs `GOOGLE_API_KEY`
1. Key from https://aistudio.google.com → `.env`: `GOOGLE_API_KEY=...`
2. `pip install google-genai`
3. Confirm ids:
   ```bash
   python -c "from google import genai; print([m.name for m in genai.Client().models.list()])"
   ```
4. Run:
   ```bash
   python scripts/run_detection.py --model gemini-3.1-pro --limit 3
   python scripts/run_detection.py --model gemini-3.1-pro
   python scripts/evaluate.py       --model gemini-3.1-pro
   # repeat for gemini-3.5-flash
   ```
> The Gemini coordinate convention (`box_2d` as `[ymin,xmin,ymax,xmax]` /1000)
> is already handled via `coord_order: yxyx`, `coord_norm: thousand`.
> Gemma over AI Studio also uses `GOOGLE_API_KEY`; if you route Gemma through the
> `gemini` adapter, give it the same key.

---

## D. Build the table

After scoring any subset of models:
```bash
python scripts/make_table1.py        # writes results/tables/table1.{md,csv}
```
Or the whole thing in one go (skips models that aren't set up yet, and tells you
which failed and why):
```bash
python scripts/run_all.py
python scripts/run_all.py --skip-existing        # re-run only new models
```

---

## E. Recommended extra: the "localize vs. name" view

Class-aware Table 1 will show the traditional detectors near 0 (they localize
produce but name it "bowl"/"broccoli"). To *prove* it's a **naming** failure and
not a **localization** failure, also score class-agnostic (labels ignored):
```bash
python scripts/run_all.py --mode class_agnostic
```
YOLO/RT-DETR should jump up here, while class-aware stays low — a clean figure
for the paper. (Class-aware remains the headline Table 1 number.)

---

## Quick status board

| Table 1 row | Code | Your action |
|---|---|---|
| RT-DETR | ✅ ready | just run |
| YOLO26 / YOLOv13 | ✅ adapter | supply weights (upgrade ultralytics, or local .pt, or interim yolo11x) |
| RT-DETRv2 | ⚠️ stub | clone repo + checkpoint + finish adapter |
| gpt-oss-120b, Gemma-4-* | ✅ adapter | stand up a served endpoint (local or hosted) + confirm ids |
| GPT 5.5 / 5.4-mini | ✅ adapter | `OPENAI_API_KEY` + confirm ids |
| Gemini 3.1 Pro / 3.5 Flash | ✅ adapter | `GOOGLE_API_KEY` + confirm ids |
