# Open-Vocabulary Produce Detection in Korean Traditional Markets

Comparing **traditional object detectors** (YOLO, RT-DETR, RT-DETRv2) against
**Large Vision-Language Models** (Gemma, gpt-oss, GPT, Gemini) for detecting
rare / hard-to-distinguish fresh produce in traditional-market photos.

> **Core hypothesis (from the ideation doc, page 1):** many market produce items
> do not exist as classes in standard detectors. LVLMs are trained on a huge
> open-vocabulary corpus, so with the right prompt they should detect these
> never-before-seen objects far better than YOLO/DETR — and few-shot should beat
> zero-shot.

This repository is the experiment scaffold. **The current focus is the red-text
priority in the ideation doc: the zero-shot Table 1 pipeline.** Everything else
(few-shot methods / Table 2, fine-tuning, speed & robustness metrics) has a
clearly-labelled home but is intentionally left as stubs for later.

---

## What "done" looks like right now (Table 1)

`Table 1 — mAP@0.5, mAP@0.5:0.95, precision, recall per model`, where we expect:

- **LVLM > traditional** detectors, and (later) **few-shot > zero-shot**.

The zero-shot path wires together four pieces:

```
 data/ (collect + label)  ─▶  detectors/ (run each model)  ─▶  predictions/  ─▶  metrics/  ─▶  Table 1
```

---

## Repository map (every folder, what it is for)

```
experiment/
├── README.md                     ← you are here: the master map
├── requirements.txt              ← Python dependencies (install what you use)
├── .env.example                  ← copy to .env, add API keys
│
├── configs/                      ← ALL knobs live here (edit YAML, not code)
│   ├── models.yaml               ← every model: family, provider, enabled on/off
│   ├── dataset.yaml              ← image/annotation paths, class list, eval settings
│   ├── class_synonyms.yaml       ← map open-vocab LVLM words → our GT classes
│   └── prompts/
│       └── zero_shot_detection.txt   ← the open-vocab detection prompt (doc pg 3)
│
├── data/                         ← the evaluation dataset (red-text priority)
│   ├── README.md                 ← HOW to collect + label (≥100 imgs, balanced)
│   ├── raw/                      ← collected market images        (git-ignored)
│   ├── annotations/              ← ground-truth labels, COCO JSON (git-ignored)
│   └── splits/                   ← optional train/val/test id lists
│
├── src/                          ← importable library code
│   ├── config.py                 ← load YAML + .env
│   ├── datamodels.py             ← Detection / BBox / one canonical box format
│   ├── dataset.py                ← load images + COCO ground truth
│   ├── parsing.py                ← robust parser for messy LVLM JSON output
│   ├── pipeline.py               ← run a detector over the dataset → predictions
│   ├── detectors/
│   │   ├── base.py               ← BaseDetector interface (predict(image)->Detections)
│   │   ├── registry.py           ← build a detector from a models.yaml entry
│   │   ├── traditional/          ← YOLO, RT-DETR, RT-DETRv2 (red text)
│   │   └── lvlm/                 ← Gemini, OpenAI-compatible (GPT / gpt-oss / Gemma)
│   └── metrics/
│       ├── detection_metrics.py  ← IoU, AP, mAP@0.5, mAP@0.5:0.95, P, R
│       └── class_matching.py     ← open-vocab label → GT class resolution
│
├── scripts/                      ← thin command-line entry points
│   ├── run_detection.py          ← run ONE model  → results/predictions/<model>.json
│   ├── evaluate.py               ← predictions + GT → per-model metrics
│   └── make_table1.py            ← aggregate all metrics → results/tables/table1.md
│
├── results/
│   ├── predictions/              ← raw model outputs, one file per model
│   ├── tables/                   ← Table 1 (csv + markdown)
│   └── figures/                  ← qualitative results, dataset stats (later)
│
├── tests/                        ← sanity tests for metrics + parsing (run these!)
└── notebooks/                    ← exploration / figures (later)
```

**Tracing rule of thumb:** a number in Table 1 comes from
`results/tables/table1.md` ← `scripts/make_table1.py` ← per-model metrics from
`scripts/evaluate.py` ← `results/predictions/<model>.json` from
`scripts/run_detection.py` ← one `configs/models.yaml` entry.

---

## Quick start

```bash
# 1. environment
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # or install only the backends you use
cp .env.example .env                      # then paste in your API keys

# 2. sanity-check the plumbing (no data / no API keys needed)
pytest -q

# 3. collect + label the dataset  →  see data/README.md

# 4. run one model over the dataset
python scripts/run_detection.py --model yolo26 --config configs/models.yaml

# 5. score it
python scripts/evaluate.py --model yolo26

# 6. build Table 1 from everything scored so far
python scripts/make_table1.py
```

`scripts/run_detection.py --list` prints every model defined in `models.yaml`
and whether it is enabled.

---

## The models (red text = do these first)

| Family | Model | Kind | Status |
|---|---|---|---|
| Traditional | YOLO26 / YOLOv13 | zero-shot / pretrained | red — priority |
| Traditional | RT-DETR | zero-shot / pretrained | red — priority |
| Traditional | RT-DETRv2 | zero-shot / pretrained | red — priority |
| LVLM open-source | Gemma-4-31b-it, Gemma-4-26b-a4b-it, gpt-oss-120b | zero-shot | red — priority |
| LVLM closed-source | GPT 5.5, GPT 5.4 mini, Gemini 3.1 Pro, Gemini 3.5 Flash | zero-shot | red — priority |
| LVLM (all) | same set | **few-shot** | later (Table 2) |

Add / remove / toggle models by editing `configs/models.yaml` only — no code
changes needed for a model that reuses an existing adapter.

---

## Not in scope yet (scaffolded, not implemented)

These have a home so they are easy to pick up later, but are **stubs**:

- Few-shot methods (`방법 1/2/3` + *Ours*) → Table 2.
- Fine-tuning phase (Phase 2) for the traditional detectors.
- Speed (FPS/latency), efficiency (params/memory), robustness (low-light, blur,
  occlusion, clutter) metrics.

See `NOTES.md`-style TODO markers inside the relevant files.
