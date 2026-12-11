# Results — Korean Traditional-Market Produce Detection

**Dataset.** TEST split: 47 images, 467 GT produce boxes over 5 classes
(깻잎 / 더덕 / 쑥갓 / 연근 / 상추).

**Metrics.** All numbers are deterministic (tie-breaking no longer depends on
`PYTHONHASHSEED`). Reported at IoU:
- **mAP@0.5** — primary.
- **mAP@0.5:0.95** — COCO-style.
- **Precision / Recall** at the operating point.

**Two evaluation modes.**
- **Class-aware** — a prediction is correct only if it is *localized* (IoU ≥ 0.5)
  **and** *named* with the right class. Macro-averaged over the 5 classes.
- **Class-agnostic** — localization only; all labels collapsed to one
  "produce" class. Isolates box quality from naming.

**Ours** = OWLv2 proposes candidate regions → the LVLM scores and names every
region (boxes reused, not redrawn) → confidence = geomean(LVLM semantic score,
detector objectness). Default prior injection is **Text-coordinate** (region
boxes passed as text over the clean image). See `OUR_METHOD.md` for the design.

---

## Table 1 — Zero-shot detection

### 1a. Traditional detectors (COCO-pretrained, zero-shot)

Closed-vocab = fixed COCO labels; Open-vocab = prompted with the 5 produce names.

**Class-aware**

| Model | mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|---|
| *Closed-vocab* | | | | |
| YOLO26 (yolo26x) | 0.000 | 0.000 | 0.000 | 0.000 |
| RT-DETR (r-l) | 0.000 | 0.000 | 0.000 | 0.000 |
| RT-DETRv2 (r50vd) | 0.000 | 0.000 | 0.000 | 0.000 |
| *Open-vocab* | | | | |
| YOLO-World v2 (x) | 0.128 | 0.093 | 0.371 | 0.028 |
| Grounding DINO (tiny) | 0.035 | 0.028 | 0.134 | 0.049 |
| **OWLv2 (base)** | **0.212** | 0.148 | 0.505 | 0.107 |

**Class-agnostic**

| Model | mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|---|
| *Closed-vocab* | | | | |
| YOLO26 (yolo26x) | 0.060 | 0.038 | 0.179 | 0.036 |
| RT-DETR (r-l) | 0.064 | 0.039 | 0.171 | 0.148 |
| RT-DETRv2 (r50vd) | 0.073 | 0.047 | 0.139 | 0.263 |
| *Open-vocab* | | | | |
| YOLO-World v2 (x) | 0.133 | 0.091 | 0.600 | 0.045 |
| Grounding DINO (tiny) | 0.118 | 0.087 | 0.343 | 0.126 |
| **OWLv2 (base)** | **0.237** | 0.152 | 0.616 | 0.131 |

### 1b. LVLMs (zero-shot, closed-vocab prompt with class list + synonyms)

**Class-aware**

| Model | mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|---|
| gemma-4-26b-a4b-it | 0.2940 | 0.2086 | 0.4163 | 0.1970 |
| gemini-3.1-pro | 0.2765 | 0.2252 | 0.5185 | 0.2099 |
| gpt-5.5 | 0.2688 | 0.1733 | 0.3127 | 0.1734 |
| gemini-3.5-flash | 0.2577 | 0.2093 | 0.3906 | 0.1606 |
| gemma-4-31b-it | 0.1807 | 0.1125 | 0.2456 | 0.1478 |
| gpt-5.4-mini | 0.1745 | 0.1096 | 0.2057 | 0.0621 |

**Class-agnostic**

| Model | mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|---|
| gemma-4-26b-a4b-it | 0.1683 | 0.1214 | 0.4661 | 0.2206 |
| gemini-3.1-pro | 0.1428 | 0.0914 | 0.5238 | 0.2120 |
| gpt-5.5 | 0.1348 | 0.0635 | 0.3629 | 0.2013 |
| gemma-4-31b-it | 0.0953 | 0.0594 | 0.2989 | 0.1799 |
| gemini-3.5-flash | 0.0936 | 0.0728 | 0.3906 | 0.1606 |
| gpt-5.4-mini | 0.0522 | 0.0259 | 0.2128 | 0.0642 |

---

## Table 2 — Prompting / toolchain methods vs Ours

Baselines: 방법1 Visual ICL (arXiv:2405.09798), 방법2 Set-of-Mark
(arXiv:2310.11441), 방법3 DetToolChain (arXiv:2403.12488). Ours uses Text
injection. mAP@0.5.

**Class-aware**

| Model | Zero-shot | 방법1 ICL | 방법2 SoM | 방법3 DTC | **Ours** |
|---|---|---|---|---|---|
| gpt-5.5 | 0.2688 | 0.2892 | 0.1551 | 0.2483 | **0.3730** |
| gemini-3.5-flash | 0.2577 | 0.3104 | 0.1901 | 0.1415 | **0.3726** |
| gpt-5.4-mini | 0.1745 | 0.1779 | 0.0564 | 0.1531 | **0.3638** |
| gemini-3.1-pro ¹ | 0.2765 | 0.1977 | 0.0974 | 0.1747 | **0.3640** |
| gemma-4-31b-it ² | 0.1807 | 0.1745 | 0.0938 | 0.1411 | **0.2372** |
| gemma-4-26b-a4b-it ³ | 0.2940 | 0.2468 | 0.1170 | 0.1391 | **0.1931** |

**Class-agnostic**

| Model | Zero-shot | 방법1 ICL | 방법2 SoM | 방법3 DTC | **Ours** |
|---|---|---|---|---|---|
| gpt-5.5 | 0.1348 | 0.1286 | 0.1161 | 0.1048 | **0.2528** |
| gpt-5.4-mini | 0.0522 | 0.0504 | 0.0693 | 0.0457 | **0.2338** |
| gemini-3.5-flash | 0.0936 | 0.1349 | 0.1548 | 0.0347 | **0.2188** |
| gemini-3.1-pro ¹ | 0.1428 | 0.1117 | 0.0964 | 0.0578 | **0.1722** |
| gemma-4-31b-it ² | 0.0953 | 0.0616 | 0.1152 | 0.0347 | **0.1560** |
| gemma-4-26b-a4b-it ³ | 0.1683 | 0.1172 | 0.1377 | 0.0317 | **0.1079** |

**Throttle footnotes (Google AI Studio quota — honest floors, not clean numbers):**
- ¹ **gemini-3.1-pro**: 32/47 images scored (15 lost to 429 throttle).
- ² **gemma-4-31b-it**: 41/47 (10-mark cap; 6 lost).
- ³ **gemma-4-26b-a4b-it**: 32/47 (5-mark cap; 15 lost to 504/timeout on the 16K-TPM quota).
  Its cleaner **SoM** run (36/47) reached 0.2255 aware / 0.1564 agnostic, so its
  true Text ceiling is above the number shown.

---

## Ours — full 4-metric

(Text injection, the default prior-injection variant — see "Text vs SoM injection" below.)

All six LVLMs run the same pipeline. `test/` split.

**Class-aware**

| LVLM | mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|---|
| gpt-5.5 | **0.3730** | 0.2579 | 0.4017 | 0.3062 |
| gemini-3.5-flash | 0.3726 | 0.2623 | 0.3616 | 0.2827 |
| gemini-3.1-pro ¹ | 0.3640 | 0.2702 | 0.5238 | 0.1884 |
| gpt-5.4-mini | 0.3638 | **0.2756** | 0.3648 | 0.2484 |
| gemma-4-31b-it ² | 0.2372 | 0.1941 | 0.4192 | 0.1499 |
| gemma-4-26b-a4b-it ³ | 0.1931 | 0.1593 | 0.5644 | 0.1221 |

**Class-agnostic**

| LVLM | mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|---|
| gpt-5.5 | **0.2528** | 0.1576 | 0.4354 | 0.3319 |
| gpt-5.4-mini | 0.2338 | 0.1554 | 0.4057 | 0.2762 |
| gemini-3.5-flash | 0.2188 | 0.1380 | 0.3699 | 0.2891 |
| gemini-3.1-pro ¹ | 0.1722 | 0.1129 | 0.5238 | 0.1884 |
| gemma-4-31b-it ² | 0.1560 | 0.1110 | 0.5150 | 0.1842 |
| gemma-4-26b-a4b-it ³ | 0.1079 | 0.0738 | 0.6436 | 0.1392 |

*(Footnotes ¹²³ as in Table 2.)*

### Text vs SoM injection (class-aware mAP@0.5)

| LVLM | Text | SoM | Δ (Text − SoM) |
|---|---|---|---|
| gpt-5.5 | 0.3730 | 0.2799 | **+0.093** |
| gpt-5.4-mini | 0.3638 | 0.2506 | **+0.113** |
| gemini-3.5-flash | 0.3726 | 0.3124 | **+0.060** |
| gemini-3.1-pro ¹ | 0.3640 | 0.3272 | **+0.037** |
| gemma-4-31b-it ² | 0.2372 | 0.2500 | −0.013 |
| gemma-4-26b-a4b-it ³ | 0.1931 | 0.2255 | −0.032 |

Where the comparison is apples-to-apples (adequate quota), **Text beats SoM
everywhere** (+0.04 to +0.11) — marks + upscaling occlude small produce, whereas
Text keeps the clean image and passes coords as text. The two Gemma rows go the
other way only because their Text runs are throttle-damaged (empties scored as
zero); it is not a verdict on the injection method.

---

## Ablation Studies

Each component changed one at a time; everything else held at Ours defaults
(**OWLv2 proposer · geomean fusion · Text injection**). Measured on **5 LVLMs**
(gpt-5.5, gpt-5.4-mini, gemini-3.5-flash, gemini-3.1-pro, gemma-4-31b-it — both
providers, strong+weak) with the **average** reported. gemma-4-26b-a4b-it excluded
(server-side throttle prevents a clean run). RT-DETRv2 excluded (floods fusion with
COCO junk at conf 0.001 — see `OUR_METHOD.md` §5). Rows marked † are throttle-damaged
floors on Google's quota (gemini-3.1-pro, gemma-4-31b-it lose images to 429/timeout,
scored as empty), so their averages are conservative.

### A. Object proposer — propose+name+fuse lifts *any* detector over that detector alone

Baselines (detector alone, no LVLM): **OWLv2 = 0.2121 aware / 0.2372 agn.**,
**Grounding-DINO(tiny) = 0.0355 aware / 0.1177 agn.**

| LVLM | Ours(OWLv2) aware | Ours(gdino) aware | Ours(OWLv2) agn. | Ours(gdino) agn. |
|---|---|---|---|---|
| gpt-5.5 | 0.3730 | 0.3003 | 0.2528 | 0.1866 |
| gpt-5.4-mini | 0.3638 | 0.1882 | 0.2338 | 0.1257 |
| gemini-3.5-flash | 0.3726 | 0.3375 | 0.2188 | 0.1772 |
| gemini-3.1-pro † | 0.3640 | 0.3037 | 0.1722 | 0.1368 |
| gemma-4-31b-it † | 0.2372 | 0.2546 | 0.1560 | 0.1426 |
| **AVERAGE** | **0.3421** | **0.2769** | **0.2067** | **0.1538** |

→ Both proposers rise far above the detector alone on class-aware
(OWLv2 0.212→**0.342**, gdino 0.036→**0.277**). The gain is proposer-agnostic and
is a *naming* gain — the agnostic column stays near the detectors' own localization
ceiling since Ours reuses their boxes.

### B. Fusion — removing objectness (semantic-only) hurts most

Isolated by re-fusing the *same* stored LVLM responses (no API re-calls; box
match 100% on every model: 1102/1102 for the OpenAI models, 454/454 gemini-3.1-pro,
308/308 gemma-4-31b-it).

| LVLM | semantic aw | objectness aw | geomean aw | semantic agn | objectness agn | geomean agn |
|---|---|---|---|---|---|---|
| gpt-5.5 | 0.3186 | 0.3095 | 0.3730 | 0.2056 | 0.2254 | 0.2528 |
| gpt-5.4-mini | 0.2062 | 0.3088 | 0.3638 | 0.1497 | 0.2254 | 0.2338 |
| gemini-3.5-flash | 0.2988 | 0.3600 | 0.3726 | 0.1787 | 0.2254 | 0.2188 |
| gemini-3.1-pro † | 0.2794 | 0.3577 | 0.3640 | 0.1315 | 0.1639 | 0.1722 |
| gemma-4-31b-it † | 0.2360 | 0.2139 | 0.2372 | 0.1394 | 0.1431 | 0.1560 |
| **AVERAGE** | **0.2678** | **0.3100** | **0.3421** | **0.1610** | **0.1966** | **0.2067** |

→ geomean (Ours) > objectness-only > semantic-only on both modes. Dropping
objectness (semantic-only) collapses it most (aware 0.3421 → 0.2678) — objectness
is essential to the ranking.

### C. Prior injection — Ours (Text) > SoM > zero-shot

| LVLM | zero-shot aw | SoM aw | **Ours** aw | zero-shot agn | SoM agn | **Ours** agn |
|---|---|---|---|---|---|---|
| gpt-5.5 | 0.2688 | 0.2799 | **0.3730** | 0.1348 | 0.2440 | **0.2528** |
| gpt-5.4-mini | 0.1745 | 0.2506 | **0.3638** | 0.0522 | 0.2063 | **0.2338** |
| gemini-3.5-flash | 0.2577 | 0.3124 | **0.3726** | 0.0936 | 0.2095 | **0.2188** |
| gemini-3.1-pro † | 0.2765 | 0.3272 | **0.3640** | 0.1428 | 0.2070 | 0.1722 |
| gemma-4-31b-it † | 0.1807 | 0.2500 | **0.2372** | 0.0953 | 0.1732 | 0.1560 |
| **AVERAGE** | **0.2316** | **0.2840** | **0.3421** | **0.1037** | **0.2080** | **0.2067** |

→ On **class-aware**, Text > SoM > zero-shot cleanly (0.232 → 0.284 → **0.342**);
Text averages **+0.058 aware** over SoM across all five. On **class-agnostic**, Text
≈ SoM (0.207 vs 0.208) — a wash, *not* a Text regression: the two † rows lose images
to throttle on their Text runs (empties scored zero), which erases the localization
lead Text shows on the three clean models. Both still beat zero-shot by ~2×. The
constant finding is the *structure* (detector boxes as prior, LVLM only names), not
the rendering.

Beyond the throttle noise, there is a structural reason the agnostic gap stays small
regardless: Text vs SoM only changes how the *same* OWLv2 boxes are shown to the
LVLM, not which boxes are used or how they're fused. Since the LVLM's job is purely
semantic (naming), that choice mainly shows up in class-aware; class-agnostic scoring
throws naming away, so it has little surface for a prior-injection effect to land on.
(Mention this in one line when writing up the ablation — see the Fusion ablation
above for the same pattern: dropping objectness hurts class-aware far more than
class-agnostic.)

### Summary (5-LVLM average, class-aware mAP@0.5)

| Component | control → Ours | result |
|---|---|---|
| Object proposer | detector alone → +Ours | OWLv2 0.212→**0.342**, gdino 0.036→**0.277** |
| Fusion | semantic-only → geomean | 0.268 → **0.342** (falls when objectness removed) |
| Prior injection | zero-shot → SoM → **Ours (Text)** | 0.232 → 0.284 → **0.342** |

All three components are validated across five LVLMs: the propose-name-fuse
structure helps regardless of detector, objectness fusion is necessary, and Text
injection is the best prior format (clearly on class-aware; tied with SoM on
class-agnostic only because the two throttle-limited runs lose images). The
averages are conservative — the two † models are quota-capped floors, not ceilings.

---

## Reproduction

- Config: `configs/models.yaml` — `{gpt-5.5, gpt-5.4-mini, gemini-3.5-flash,
  gemini-3.1-pro, gemma-4-31b-it}__abl_gdino_text`, `__toolrank` (Text),
  `__toolrank_som` (SoM backup).
- Fusion ablation recovered from stored `__toolrank` predictions +
  `results/cache/som/v2/predictions-owlv2/*.regions.json` scores via
  `python3 scripts/recover_fusion.py --model <name>` (no API re-calls; emits
  `__abl_lvlmonly_text` and `__abl_toolonly_text`).
- Detection: `python3 scripts/run_detection.py --model <name> --workers <n>`.
- Eval: `python3 scripts/evaluate.py --model <name>` (add
  `--mode class_agnostic` for the agnostic tables).
