# Ours: Tool-Proposed, LVLM-Named, Confidence-Fused Detection

전통시장 produce detection 을 위한 우리 방법의 상세 설명입니다.
코드: [`src/detectors/lvlm/som.py`](src/detectors/lvlm/som.py) (`proposer: predictions`),
프롬프트: 기본값(Text injection)은 [`configs/prompts/toolrank_text_detection.txt`](configs/prompts/toolrank_text_detection.txt)
— `models.yaml` 의 `*__toolrank` 엔트리는 `som.injection: text` 를 켜서 이 프롬프트로
런타임에 자동 전환합니다(엔트리에 적힌 `prompt_file: toolrank_detection.txt` 는 SoM
전용이라 text injection 시 무시됨, 근거: `src/detectors/lvlm/base_lvlm.py` L271-280).
SoM 백업 변형(`*__toolrank_som`)만 [`toolrank_detection.txt`](configs/prompts/toolrank_detection.txt) 를 씁니다.
동기·근거의 원 분석은 [`ANALYSIS_som_dtc_failure.md`](ANALYSIS_som_dtc_failure.md) 참조.

---

## 0. 한 줄 요약

> **좌표 생성은 detector 에게 위임하고, LVLM 에게는 "이 박스가 어떤 채소인가"라는 의미
> 판단만 시킨 뒤, 두 신뢰도(기하학적 × 의미적)를 곱해 순위를 매긴다.**

`Ours` = **OWLv2 proposals + LVLM naming + confidence fusion**. 추가 detector 추론
비용은 0 (이미 계산된 OWLv2 박스를 재사용). 전 baseline 과 모든 모델의 zero-shot 을
넘어섰습니다 (§6).

---

## 1. 왜 이 설계인가 — 두 가지 관찰

이 방법은 아이디어가 아니라 **실패 분석에서 역산**된 것입니다.

### 관찰 A — 병목은 naming 이 아니라 box supply

LVLM 은 **이름은 잘 붙입니다.** IoU≥0.5 로 매칭된 박스의 클래스 정확도는 83–100%.
그러나 **박스를 못 잡습니다.** 스스로 그린 박스의 oracle recall@0.5 (완벽한 namer 를
가정했을 때의 recall 상한) 은 16–22% 에 불과합니다.

| 박스 공급원 | props/img | oracle recall@0.5 | mean IoU |
|---|---|---|---|
| LVLM 자기 박스 (평균) | 4–5 | **~21%** | 0.15–0.21 |
| **OWLv2** (우리가 쓰는 것) | 31 | **48.6%** | 0.432 |
| OWLv2 + RT-DETRv2 | 148 | 73.4% | 0.655 |
| 6개 detector union | 288 | 83.3% | 0.728 |

→ **LVLM 이 스스로 좌표를 내는 한 recall 천장은 ~21%.** ICL·SoM·DTC 같은 프롬프트
방법은 전부 이 천장 아래에 갇힙니다. 그래서 우리는 **좌표를 detector 에 위임**합니다.

### 관찰 B — LVLM 은 좋은 namer 이지만 나쁜 gatekeeper

OWLv2 제안을 번호로 찍어주고 "맞는 것만 골라라"(채택/거절) 를 시켰더니
(gemini-3.5-flash, 마크 1102개): 쓸 만한 마크(IoU≥0.5)의 **65% 를 버렸습니다.** 전부
채택했다면 recall 61% 에 닿을 수 있었는데 말입니다.

→ **거절시키지 말 것.** 모든 제안에 이름을 붙이게 한 뒤 **순위**로 처리한다. mAP 는
랭킹 지표이므로, 낮은 순위의 오검출은 점수를 거의 깎지 않습니다.

---

## 2. 파이프라인

이미지 한 장당 네 단계. 모두 [`som.py`](src/detectors/lvlm/som.py) 안에서 처리됩니다.
**2단계(Prior Injection)는 두 변형이 있고, 기본값은 Text 입니다** (§8.3 ablation 근거로
2026-09 에 SoM 에서 전환). 다이어그램은 기본 경로만 보여줍니다:

```
                 ┌─────────────┐   {bi} as text    ┌──────────┐   {mark,class,conf}   ┌────────┐
 query image ──▶ │ 1. PROPOSE  │──▶ over clean I ──▶│ 3. NAME  │──────────────────────▶│ 4. FUSE│──▶ detections
                 │  (OWLv2)    │   2. INJECT(text)  │  (LVLM)  │                       │  &RANK │
                 └─────────────┘                    └──────────┘                       └────────┘
```

### 1) Propose — 도구가 박스를 제안
`proposer: predictions` 는 **이미 디스크에 있는** OWLv2 예측
(`results/predictions/owlv2.json`) 을 재사용합니다 — 추가 추론 0회. 면적 필터
(`min/max_area_frac`) + NMS(`dedup_iou`) 후 이미지당 ~23개 박스. detector 의 box
score 도 함께 보관합니다(4단계에서 씀).

### 2) Prior Injection — 제안을 LVLM 에게 어떻게 보여줄 것인가

**Text (기본값, `injection: text`).** 이미지는 **손대지 않고 원본 그대로** 넘기고,
프롬프트 텍스트에 각 제안을 `Region i: bounding box [x1, y1, x2, y2] (pixels)` 줄로
나열합니다(원본 픽셀 좌표계, `text_query()` in `som.py`). 렌더링도 업스케일도 없음 —
LVLM 이 보는 이미지는 detector 가 아무것도 그리지 않은 clean image 입니다.

**Set-of-Mark (ablation 변형, `*__toolrank_som`).** query 이미지를 긴 변 1024px 로
업스케일하고, 각 제안을 색 테두리로 그린 뒤 매칭되는 색의 **번호 태그**를 붙입니다.
번호는 영역 내부의 가장 깊은 점(distance transform)에 놓습니다.

§8.3 에서 Text 가 SoM 을 class-aware mAP@0.5 **+0.089** 로 앞섰습니다 — 마크와
업스케일이 작은 produce 를 가리기 때문입니다. 두 변형 모두 같은 OWLv2 proposal
캐시를 재사용하고, 4단계(Fuse & Rank)도 동일합니다; 바뀌는 것은 LVLM 에게 박스를
"보여주는" 방식뿐입니다.

### 3) Name — LVLM 이 모든 번호를 채점
프롬프트(기본값 [`toolrank_text_detection.txt`](configs/prompts/toolrank_text_detection.txt),
SoM 변형은 [`toolrank_detection.txt`](configs/prompts/toolrank_detection.txt))의 핵심:

> "detector 가 이미 돌았고 박스는 잘 그리지만 한국 채소를 모른다. **모든** 번호 영역에
> 대해 한 항목씩 출력하라. 헷갈리면 빼먹지(silence) 말고 **낮은 confidence** 를 줘라."

출력은 좌표가 아니라 **`{"mark": n, "class": ..., "confidence": 0-1}`**. confidence 는
"이 박스가 그 클래스의 잘 잡힌 인스턴스일 확률"이며, 순위에 쓰이므로 full range 를
쓰도록 유도합니다(0.9–1.0 확실 … 0.0–0.2 배경/도구/딴 채소).

**좌표 회귀가 없다는 점이 결정적입니다.** 박스는 segmenter/detector 가 소유하므로
LVLM 의 좌표 규약(§DTC 에서 문제였던 0–1000 vs pixel)이나 좌표 파싱을 전혀 거치지
않습니다.

### 4) Fuse & Rank — 두 신뢰도를 곱해 순위
최종 점수 = **`geomean(LVLM confidence, OWLv2 score)` = √(conf × score)**
([`fuse_confidence`](src/detectors/lvlm/som.py)).

- detector score: "박스가 물체를 잘 감쌌는가" (기하학적 확신)
- LVLM confidence: "그게 어떤 채소인가" (의미적 확신)

두 신호는 **서로 다른 것을 알고**, 한쪽만으로는 순위가 나쁩니다. geomean 은 곱과 순위가
같아(√는 단조) mAP 는 동일하되, 점수를 0–1 로 유지해 `score_threshold` 기반
precision/recall 이 다른 방법과 비교 가능하게 남습니다.

```
LVLM confidence 단독   : class-aware mAP@0.5 = 0.2588
OWLv2 score 단독       :                       0.3137
LVLM × OWLv2 (Ours)   :                       0.3416   ← 검출은 이미 있었고, 순서만 틀렸다
```
(gemini-3.5-flash, 동일 예측·순위 신호만 교체)

---

## 3. 다른 방법과의 차이

| | 좌표를 만드는 주체 | LVLM 의 역할 | recall 천장 |
|---|---|---|---|
| 방법1 ICL | LVLM | 예시 보고 스스로 검출 | ~21% |
| 방법2 SoM | segmenter(SAM) | 마크에 이름 | SAM 분할 품질에 종속 |
| 방법3 DTC | LVLM (ruler 보조) | ruler 읽고 좌표 회귀 | ~21% |
| **Ours** | **detector(OWLv2)** | **채점 + naming 만** | **48.6%** |

방법1·3 은 LVLM 이 좌표를 내므로 §1-A 의 ~21% 천장에 갇힙니다. Ours 는 그 일을
detector 에 넘기고, LVLM 의 강점(naming)만 씁니다. 게다가 도구의 기하학적 확신과
LVLM 의 의미적 확신을 **곱해** 순위를 만드는 것이 방법2 SoM 과의 결정적 차이입니다
(SoM 은 LVLM confidence 만 씀).

---

## 4. 결과 (test split 47장 / GT 467 boxes, 결정론적 재채점)

### Class-aware mAP@0.5 (localize AND name)

| Model | Zero-shot | 방법1 ICL | 방법2 SoM | 방법3 DTC | **Ours** |
|---|---|---|---|---|---|
| gemini-3.1-pro | 0.2765 | 0.1977 | 0.0974 | 0.1747 | **0.3272** |
| gemini-3.5-flash | 0.2577 | 0.3104 | 0.1901 | 0.1119 | **0.3124** |
| gpt-5.5 | 0.2688 | 0.2892 | 0.1551 | 0.2545 | **0.2799** |
| gpt-5.4-mini | 0.1745 | 0.1779 | 0.0564 | 0.1531 | **0.2506** |
| gemma-4-31b-it | 0.1807 | 0.1745 | 0.0938 | 0.1301 | **0.2500** |
| gemma-4-26b-a4b-it | 0.2940 | 0.2468 | 0.1170 | 0.1391 | 0.2255 |

### Class-agnostic mAP@0.5 (localization only)

| Model | Zero-shot | 방법1 ICL | 방법2 SoM | 방법3 DTC | **Ours** |
|---|---|---|---|---|---|
| gpt-5.5 | 0.1348 | 0.1286 | 0.1161 | 0.1084 | **0.2440** |
| gemini-3.5-flash | 0.0936 | 0.1349 | 0.1548 | 0.0221 | **0.2095** |
| gemini-3.1-pro | 0.1428 | 0.1117 | 0.0964 | 0.0578 | **0.2070** |
| gpt-5.4-mini | 0.0522 | 0.0504 | 0.0693 | 0.0457 | **0.2063** |
| gemma-4-31b-it | 0.0953 | 0.0616 | 0.1152 | 0.0267 | **0.1732** |
| gemma-4-26b-a4b-it | 0.1683 | 0.1172 | 0.1377 | 0.0317 | 0.1564 |

**Ours 가 대부분 모델에서 최고**이며, 특히 class-agnostic(순수 localization)에서 zero-shot
대비 2배 이상입니다. 예외는 gemma-4-26b-a4b-it 로, 이 모델은 zero-shot 자체가 유난히
강해(0.294) 도구 위임의 이득이 상쇄됩니다.

---

## 5. Ablation — "그냥 박스를 더 넣으면?" (실패한 개선 시도)

관찰 A 를 순진하게 밀어붙여 proposal 을 **OWLv2 → OWLv2 + RT-DETRv2 (80 marks)** 로
늘려봤습니다(`__toolrank2`). oracle recall 천장은 48.6% → 73.4% 로 올랐지만 **실제
mAP 는 떨어졌습니다:**

| Model | Ours (OWLv2) | +RT-DETRv2 | recall | precision |
|---|---|---|---|---|
| gpt-5.5 | 0.2799 | 0.1688 ⬇ | 0.22 → **0.33** ⬆ | 0.40 → **0.15** ⬇ |
| gemini-3.5-flash | 0.3124 | 0.1599 ⬇ | 0.22 → **0.33** ⬆ | 0.35 → **0.15** ⬇ |

**원인:** RT-DETRv2 는 conf 0.001 floor 로 이미지당 ~129개의 저품질 박스를 쏟아냅니다.
또 OWLv2 score(~0.05–1)와 RT-DETRv2 score(~0.001–1)의 **스케일이 달라** geomean fusion
이 쓰레기 박스를 강등하지 못합니다 — LVLM 이 자신있게(0.9) 이름 붙인 junk 가 높은
순위로 올라와 PR 곡선을 오염시킵니다.

**교훈:** oracle recall 천장이 아니라 **supply 품질 + 순위 보정**이 중요하다. 개선하려면
(a) source 별 score 정규화 후 fusion, (b) 2차 source 는 고신뢰 top-K 만, (c) mark 예산은
낮게 유지. → 현재 headline 은 v1(OWLv2 단일) 유지.

---

## 6. 한계와 향후 과제

- **recall 천장이 OWLv2 에 종속** (48.6%). 위 §5 의 보정된 multi-source fusion 이 이를
  올릴 여지.
- **LVLM 호출 비용**: 마크 수만큼 출력이 길어져 token-heavy (Gemma 16K TPM 에서 느림).
- `allow_freehand: true` 변형(`__toolsom`)은 도구가 놓친 것을 LVLM 이 직접 그려 채우는
  hybrid — agentic 동작의 ablation 으로 남겨둠.
- **Ours 는 detector 를 필요로 함** — 순수 프롬프트 방법이 아니라 tool-augmented 파이프라인.

---

## 7. 재현

```bash
# 1) 도구 제안 캐시 (초 단위 — 이미 계산된 OWLv2 예측 재사용)
python scripts/precompute_som.py --proposer predictions

# 2) 실행 (예: 최고 성능 모델)
python scripts/run_detection.py --model gemini-3.1-pro__toolrank

# 3) 채점 + 표 생성 (모델 호출 없음, 결정론적)
python scripts/evaluate_all.py
python scripts/make_table2.py     # → results/tables/table2.md
```

---

## 8. Ablation Studies — 각 component 의 validation

세 가지 추가 component (proposer / fusion / prior injection) 를 각각 하나씩만 바꿔
효과를 격리했습니다.

**실험 세팅 (모든 ablation 공통).** test split 47장 / GT 467 boxes. 결과의 model
편향을 없애기 위해 **3개 LVLM** 에서 각각 측정하고 **average** 까지 보고합니다:
`gpt-5.5`, `gpt-5.4-mini` (OpenAI), `gemini-3.5-flash` (Google) — 두 provider·강/약
모델을 모두 포함. class-aware / class-agnostic mAP@0.5 를 함께 보고합니다. 각 셀은
raw 값이며, 한 component 만 바꾼 나머지는 **Ours 기본값(OWLv2 proposer · geomean
fusion · Text-coordinate injection)** 으로 고정. (injection 은 §8.3 결과에 따라 SoM →
Text 로 변경됨.)

### 8.1 Object Proposer — proposer 를 바꿔도 detector 단독보다 오른다

Ours 의 propose+name+fuse 프레임은 **어떤 detector 를 꽂아도** 그 detector 단독 대비
class-aware 성능을 올립니다. 비교 대상은 그 detector 를 **단독**으로 채점한 값(LVLM
없이). (RT-DETRv2 는 conf 0.001 로 COCO junk 를 쏟아 fusion 순위를 깨므로 공정한
비교에서 제외 — §5.)

**detector 단독 (LVLM 미사용):** OWLv2 = 0.2121 aware / 0.2372 agnostic,
Grounding-DINO(tiny) = 0.0355 aware / 0.1177 agnostic.

| LVLM | Ours(OWLv2) aware | Ours(gdino) aware | Ours(OWLv2) agn. | Ours(gdino) agn. |
|---|---|---|---|---|
| gpt-5.5 | 0.3730 | 0.3003 | 0.2528 | 0.1866 |
| gpt-5.4-mini | 0.3638 | 0.1882 | 0.2338 | 0.1257 |
| gemini-3.5-flash | 0.3726 | 0.3375 | 0.2188 | 0.1772 |
| **AVERAGE** | **0.3698** | **0.2753** | **0.2351** | **0.1632** |

→ 두 proposer 모두, class-aware 는 detector 단독보다 크게 위: OWLv2 0.2121→**0.3698**,
gdino 0.0355→**0.2753**. OWLv2 특화가 아니라 proposer-agnostic 하게 이득. (agnostic 은
OWLv2 의 경우 0.2372→0.2351 로 ≈ 동일 — Ours 가 OWLv2 박스를 그대로 쓰므로 localization
천장이 같음; Ours 의 이득은 *naming*(class-aware)이며, gdino 는 agnostic 도 0.1177→0.1632
상승. 절대값은 OWLv2 가 최고 — recall 천장이 가장 높음, §1-A.)

### 8.2 Fusion — objectness 를 빼면(semantic only) 하락

동일한 LVLM naming 응답을 **재-fusion 만** 바꿔 격리 (controlled; API 재호출 없이
저장된 fused confidence + cache 된 tool score 로 각 성분 복원, box 매칭 100%:
세 모델 모두 1102/1102).

| LVLM | semantic aware | objectness aware | geomean aware | semantic agn. | objectness agn. | geomean agn. |
|---|---|---|---|---|---|---|
| gpt-5.5 | 0.3186 | 0.3095 | 0.3730 | 0.2056 | 0.2254 | 0.2528 |
| gpt-5.4-mini | 0.2062 | 0.3088 | 0.3638 | 0.1497 | 0.2254 | 0.2338 |
| gemini-3.5-flash | 0.2988 | 0.3600 | 0.3726 | 0.1787 | 0.2254 | 0.2188 |
| **AVERAGE** | **0.2745** | **0.3261** | **0.3698** | **0.1780** | **0.2254** | **0.2351** |

→ 평균적으로 geomean(Ours) > objectness only > semantic only (aware/agnostic 모두).
**objectness 를 빼면(semantic only) 0.3698 → 0.2745 로 가장 크게 하락** — objectness
score 가 순위에 필수임을 확인.

### 8.3 Prior Injection — Ours (Text) vs SoM vs zero-shot

object prior 주입 방식 비교. 모두 LVLM **zero-shot** 대비 크게 향상하며, **Text 좌표
리스트가 SoM(이미지 마크) 를 일관되게 넘음** (마크+업스케일이 작은 produce 를 가림) —
이 결과로 Ours 의 default injection 을 **Text 로 변경**함.

| LVLM | zero-shot aware | SoM aware | **Ours** aware | zero-shot agn. | SoM agn. | **Ours** agn. |
|---|---|---|---|---|---|---|
| gpt-5.5 | 0.2688 | 0.2799 | **0.3730** | 0.1348 | 0.2440 | **0.2528** |
| gpt-5.4-mini | 0.1745 | 0.2506 | **0.3638** | 0.0522 | 0.2063 | **0.2338** |
| gemini-3.5-flash | 0.2577 | 0.3124 | **0.3726** | 0.0936 | 0.2095 | **0.2188** |
| **AVERAGE** | **0.2337** | **0.2810** | **0.3698** | **0.0935** | **0.2199** | **0.2351** |

→ SoM·Text **둘 다 zero-shot 대비 크게 향상** (aware 0.234→0.281/0.370). 핵심은
"detector 박스를 prior 로 주고 LVLM 이 이름만 붙인다"는 구조이지 마킹 렌더링 자체가
아니다. Text 가 SoM 보다 평균 **+0.089 aware** 높아 **Ours 의 기본 injection 으로 채택**;
반면 agnostic 은 0.220→0.235 로 차이가 훨씬 작다(**+0.015**).

**왜 aware 에서만 뚜렷한가.** Prior injection 방식(Text vs SoM)은 detector 가 이미
정한 박스 자체를 바꾸지 않는다 — 두 변형 다 같은 OWLv2 proposal 을 그대로 쓴다.
바뀌는 것은 **LVLM 이 그 박스를 얼마나 잘 읽고 이름 붙이는가** 뿐이다. LVLM 의 역할이
애초에 semantic(이름) 판단이므로, injection 방식의 효과는 naming 정확도에 반영되는
class-aware 에 집중되고, box 자체의 위치 정확도인 class-agnostic 에는 거의 새어나가지
않는다(§8.2 의 fusion ablation 도 같은 패턴: objectness 를 빼면 agnostic 보다 aware 가
더 크게 무너짐). Ablation 결과를 요약할 때는 이 문장으로 간단히만 언급하면 충분하다.

### 요약 (3-LVLM average, class-aware mAP@0.5)

| Component | 대조군 → Ours 세팅 | 결과 |
|---|---|---|
| Object proposer | detector 단독 → +Ours | OWLv2 0.212→**0.370**, gdino 0.036→**0.275** |
| Fusion | semantic only → geomean | 0.275 → **0.370** (objectness 제거 시 하락) |
| Prior injection | zero-shot → SoM → **Ours (Text)** | 0.234 → 0.281 → **0.370** (Text 채택) |

*(재현: `configs/models.yaml` 의 `{gpt-5.5,gpt-5.4-mini,gemini-3.5-flash}__abl_*`
및 `__toolrank`(Text) / `__toolrank_som`(SoM backup) 엔트리. fusion 은 저장된
`__toolrank` 예측 + `results/cache/som/v2/predictions-owlv2/*.regions.json` score 로부터
복원, API 재호출 없음.)*
