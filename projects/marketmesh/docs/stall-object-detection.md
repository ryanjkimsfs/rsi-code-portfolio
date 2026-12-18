# Local stall object detection

`scripts/detect_stall_products.py` runs the real open-vocabulary Grounding DINO
model locally on photos. Every detection is a **raw, unverified candidate** for
human photo review. A label, score or box does not establish inventory, identity,
quantity, freshness, stall ownership or a price. `price sign` is only a candidate
region: this script does not read text, transcribe prices or associate signs with
products. An empty candidate list does not prove that an item is absent.
These boxes supplement independent OCR and visual/VLM review; they are not
publication evidence. The script does not read or modify the separate `ocr`
folder, review outputs, source data or website integration.

## Run

Tested with Python 3.12, Transformers 4.57.1, PyTorch 2.9.0,
torchvision 0.24.0, Pillow 11.1.0, huggingface-hub 0.36.0 and safetensors 0.6.2.

```sh
python3.12 scripts/detect_stall_products.py ../review/originals --output ../review/detections --device auto
```

Add `--limit 1` for a first-photo test. `--limit N` caps new/retried image attempts;
valid completed checkpoints do not consume the limit. Rerun the same command after
downloads finish to process additional photos and retry failures. Each invocation
uses a sorted snapshot of currently present files; it does not watch the download.
Have the downloader rename partial files atomically to their final image names.

The default prompt is lowercased, period-separated and ends in a period:

```text
apple. pear. banana. grape. persimmon. tangerine. orange. pomegranate. melon. mango. pineapple. kiwi. dragon fruit. chestnut. tomato. price sign.
```

Use `--prompt 'peach. cabbage. watermelon. price sign.'` to change the vocabulary.
The script normalizes case and separators, then rejects prompts exceeding **256
actual tokenizer tokens including special tokens**, without silently truncating.
Default box and text thresholds are both 0.25; change them with `--box-threshold`
and `--text-threshold`. Scores are model outputs, not calibrated probabilities
that a product identification is correct. Related fruit labels may be confused;
labels may be empty or contain multiple prompt phrases. Raw decoded labels are
preserved without relabeling, deduplication, non-maximum suppression or counts.

## Local execution and resource bounds

- Only the official `IDEA-Research/grounding-dino-tiny` snapshot
  `a2bb814dd30d776dcf7e30523b00659f4f141c71` is loaded, with
  `use_safetensors=True`, `trust_remote_code=False` and `token=False`.
  Model, processor and tokenizer share this immutable revision.
- Public model files download to the normal Hugging Face cache if missing.
  Add `--local-files-only` for a fully cached, offline run. Photo bytes are never
  uploaded. HF telemetry and implicit credentials are disabled; no account changes
  or hosted inference calls are made.
- `--device auto` selects MPS when available, otherwise CPU. If MPS inference raises
  a runtime/unsupported-operation error, auto retries on CPU and stays there. Each
  output records the actual device and the fallback error type. Explicit `cpu` or
  `mps` does not silently switch devices; unavailable MPS fails clearly.
- One photo is processed at a time, in evaluation/inference mode. CPU numerical
  thread pools are limited to `--threads 1..4` (default 4), inter-op work to 1,
  and tokenizer parallelism is disabled. No parallel inference workers are used.
- EXIF orientation is applied before detection. Images shrink without upscaling
  to at most 1024 pixels on their longest edge (`--max-edge 64..1024`). The
  processor's usual resize is disabled, so it cannot enlarge that bound.
- JPEG, PNG, WebP, TIFF and BMP files are discovered recursively. Hidden files,
  symlink files and other suffixes (including HEIC and partial downloads) are
  ignored. Convert unsupported images separately if needed; originals are never
  modified. A file that changes during reading/inference is not checkpointed.

## Output and resume contract

`--output` must resolve outside both the website root and the source directory.
Each image produces `<relative-image-name-with-extension>.json`; for example,
`nested/IMG_9187.JPG` becomes `nested/IMG_9187.JPG.json`. No website JS/data, original
photo, external account or other source file is modified.

Each JSON contains:

- `schema_version`, `status: "completed"`, `result_type:
  "raw_unverified_candidates"`, and completion time. Completed means inference
  and JSON writing finished, never that anyone verified the candidates.
- `source`: relative filename, SHA-256, byte size and modification time.
- `image`: original dimensions **after EXIF orientation**, inference dimensions,
  and `coordinate_frame: "exif_transposed_original"`.
- `provenance`: model ID, exact revision, safetensors format, remote-code setting,
  requested and actual device, exact normalized prompt and token count,
  thresholds, resize/thread limits and installed library versions.
- `candidates`: only `label`, `score`, `bbox_pixels_xyxy` and
  `bbox_normalized_xyxy` for each candidate. Both boxes use
  `[x_min, y_min, x_max, y_max]`. Pixel boxes refer to the oriented original,
  not the resized input. Normalized coordinates divide x by original width and y
  by original height. Values are **not clipped or rounded**: raw predictions can
  extend slightly outside the image, including outside `[0, 1]` when normalized.

JSON writes are atomic. Resume skips only parseable completed records with valid
candidate structure and matching source fingerprint, schema and run settings.
Changing a photo, prompt, threshold, resize, requested device, library version or
thread setting recomputes that photo; use a different output folder to preserve
multiple experiments. Valid empty candidate lists are completed results. Failed,
partial or malformed outputs are retried, not treated as successful checkpoints.
An older mismatched output may remain if its replacement fails; it is not counted
as completed for the new run. Do not run concurrent writers into one output folder.

Progress goes to stderr. The final stdout JSON reports `discovered`, `attempted`,
`completed` (new this run), `skipped_completed`, `failed`, `not_attempted`,
`interrupted` and per-file error stage/type. Counts cover supported files in the
initial snapshot only. Exit status is 0 on success, 1 for an error, 2 for invalid
CLI arguments and 130 for Ctrl-C. Corrupt images fail individually and later files
continue; model/dependency/prompt initialization failures stop the batch. Exception
messages from remote libraries are not echoed to avoid disclosing credential URLs.

## Primary references and API checks

- [Official model card and weights](https://huggingface.co/IDEA-Research/grounding-dino-tiny):
  open-vocabulary detection and lowercase, period-separated text prompts.
- [Current Transformers Grounding DINO documentation](https://huggingface.co/docs/transformers/model_doc/grounding-dino):
  grounded postprocessing and `(height, width)` target image dimensions.
- [Transformers 4.57.1 processor source](https://github.com/huggingface/transformers/blob/v4.57.1/src/transformers/models/grounding_dino/processing_grounding_dino.py):
  the installed signature uses `threshold`, `text_threshold` and `text_labels`.
  The older model-card example's `box_threshold` keyword is not used here.
- [Transformers model loading](https://huggingface.co/docs/transformers/v4.57.1/en/main_classes/model#transformers.PreTrainedModel.from_pretrained):
  pinned revisions, safetensors loading and local cache behavior.
- [PyTorch CPU thread control](https://docs.pytorch.org/docs/2.9/generated/torch.set_num_threads.html):
  apply the thread limit before eager model work.

## Validation on 2026-11-16

All **151 originals** matched the download manifest's names and byte sizes. A
first-photo smoke run completed 1 photo; the full run then completed 150 and
skipped that checkpoint, with **0 errors and 0 remaining**. The requested
`detections` folder contains 151 completed JSON files, 3,170 raw candidates and
one valid empty candidate list. These are model-output counts, not item counts.
All actual photo inference used MPS, the 45-token default prompt, four CPU
threads, and at most a 1024-pixel inference edge. No CPU fallback occurred.

The final audit checked all 151 source hashes, EXIF-oriented dimensions, finite
scores and boxes, pixel-to-normalized coordinate scaling, and model/revision/
device/prompt/resource provenance. A repeat with `HF_HUB_OFFLINE=1` and
`--local-files-only` reported **151 skipped, 0 attempted, 0 errors**, without
loading the model.

Isolated checks also passed for prompt normalization, empty-result checkpoints,
changed source/settings invalidation, malformed checkpoints, nonfinite values,
atomic-write failure preservation, output symlink escape rejection, corrupt-image
isolation/retry, attempt limits, EXIF rotation and no upscaling. Stub inference
was used for orchestration/failure tests, including forced auto-to-CPU fallback
and explicit MPS failure; actual CPU model inference was not exercised in this
validation. Syntax and whitespace checks passed for the scoped files.
