# Open-vocabulary produce detection in Korean traditional markets

The experiment separates two tasks that are often scored together. Can the detector find the produce, and can it identify the variety inside each box?

[Results and ablations](RESULTS.md) · [Method notes in Korean](OUR_METHOD.md) · [Model configurations](configs/models.yaml)

## Method

1. Generate candidate boxes with OWLv2.
2. Give the vision-language model the candidates and the image. The model assigns names to the proposed regions.
3. Combine localization and naming scores, then compare class-aware and class-agnostic results at matched IoU thresholds.

The test split covers 47 photographs and 467 annotated instances of perilla leaves, deodeok, crown daisy, lotus root and lettuce. The [evaluation code](src/metrics/detection_metrics.py) measures whether a wrong label or an inaccurate box caused a missed detection.

## Run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pytest -q tests
python scripts/run_detection.py --list
```

For a full run, supply the labeled COCO data described in [dataset.yaml](configs/dataset.yaml). Choose a model in [models.yaml](configs/models.yaml) and provide any credentials required by its backend through environment variables. Hosted models can incur charges. [Run instructions](RUN_TABLE1.md) cover inference, scoring and table generation.

The [MarketMesh beta](../marketmesh) applies a separate two-detector agreement rule to stall photographs. Its photo markers are independent of the five-class evaluation here.
