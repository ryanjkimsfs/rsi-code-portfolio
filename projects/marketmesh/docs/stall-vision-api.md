# Local stall-photo vision candidates

`scripts/analyze_stall_photos_api.py` extracts unverified Korean storefront text,
product labels, prices, and their possible associations through local Ollama.
Every saved record and candidate object has `status: "needs_review"`. Successful
validation checks structure and internal consistency; it does not verify what
the photograph actually shows. This CLI never updates website data or publishes
listings.

## Model setup

Use Python 3.12 with Pillow. Run the local Ollama service with an installed vision model. The analysis script works with the loopback HTTP interface and keeps candidates in a separate review directory.

The default is the explicit **`qwen3-vl:4b-instruct-q4_K_M`** variant; the official
catalogue lists this 4B Q4_K_M vision model at approximately 3.3 GB. That download
size is not a runtime memory estimate.
[Official Instruct model](https://ollama.com/library/qwen3-vl:4b-instruct-q4_K_M).
Avoid the generic `qwen3-vl:4b` alias: the main task's initial live pilot found
that its installed alias resolved to a Thinking variant and did not return
usable JSON despite `think: false`. The explicit Instruct default avoids that
variant ambiguity. The actual installed digest is still checked and recorded
in every request fingerprint; this is not an immutable upstream digest pin.

Requests use the fixed native endpoint
`http://127.0.0.1:11434/api/chat`, `stream: false`, JSON Schema in `format`, and
`think: false`. The schema is also included in the prompt. Temperature is zero;
the context limit is **8192**, output limit **4096**, and model keep-alive **5m**.
These choices use the documented native chat and structured vision interface.
[Chat API](https://docs.ollama.com/api/chat),
[structured outputs](https://docs.ollama.com/capabilities/structured-outputs).

REST image bytes are base64 strings in `messages[].images`, not data URLs.
The client sends one photo per request, sequentially, with no tools or history.
[Vision API](https://docs.ollama.com/capabilities/vision).

There are no credentials and no paid API path. The script does not read
`OPENAI_API_KEY`, `vision.env`, or `public.env`. It ignores proxy variables and
`OLLAMA_HOST`, rejects redirects, and offers no alternate endpoint. Before
inference it checks installed model metadata through `/api/tags` and `/api/show`:
the requested tag must exist, have a digest and vision capability, and not be a
remote/cloud model. It never falls back to another model or provider.
[Installed models](https://docs.ollama.com/api/tags),
[official API types](https://github.com/ollama/ollama/blob/main/api/types.go).

## Dry run, pilot, then batch

If the local runtime is not running after a restart, start it in a separate
terminal. These commands keep the API on this computer and disable Ollama cloud
features; the model pull downloads weights, not the supplied photographs.

```sh
OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 \
  OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 ollama serve
```

In a second terminal, install the explicit model once if it is missing:

```sh
ollama pull qwen3-vl:4b-instruct-q4_K_M
```

From the parent directory of `marketmesh`, this is a count-only dry run. It makes no HTTP
requests, decodes no images, and creates no output files or folders:

```sh
python3.12 'marketmesh/scripts/analyze_stall_photos_api.py' \
  outputs/cheongnyangni-photo-review-20261116/originals \
  --output outputs/cheongnyangni-photo-review-20261116/ollama-vision \
  --capture-date 2026-11-02
```

The default limit is one. After the separately managed local server and model
are ready, append `--run` for the one-image pilot, or `--limit 3 --run` for the
three-image pilot. The main task owns these live calls. Review the resulting
JSON against the actual images, especially Korean sign text, every price digit,
unit, and storefront association. Check elapsed time and memory before scaling.
After that review, the full-pack command is:

```sh
python3.12 'marketmesh/scripts/analyze_stall_photos_api.py' \
  outputs/cheongnyangni-photo-review-20261116/originals \
  --output outputs/cheongnyangni-photo-review-20261116/ollama-vision \
  --capture-date 2026-11-02 --limit 151 --run
```

Files are discovered recursively and sorted by relative filename. Hidden files,
symlinks, and partial-download suffixes are excluded. **This is not manifest
photo-number order.** Join results back to `photo-index.json` using the actual
source filename/path and source SHA256; never derive photo numbers from sort
position. `--limit N` selects the first N files, including already completed
checkpoints. Byte-identical files share one checkpoint, whose source path is
the first encountered filename; use the hash to map any duplicate sources.

The original file's SHA256 is preserved. Pillow applies EXIF orientation,
composites transparency onto white, removes metadata, and makes a JPEG at
quality 95 with no chroma subsampling. The longest edge is at most **2048**;
smaller images are not enlarged. Source, oriented, and sent dimensions plus the
normalized JPEG hash are saved. The current request schema enforces **null boxes**:
this API pass extracts text, products and associations, while Grounding DINO
supplies separate object-detection candidates. The general import validator retains optional
normalized `[left, top, right, bottom]` coordinates for compatible reviewed
experiments; invalid coordinates are still rejected, never reordered or
guessed. The model may apply its own image processing; 2048 pixels does not
guarantee readable small signs.

iPhone HDR `.jpg`/`.jpeg` files can decode as two-frame MPO containers. Pipeline
version **2** explicitly selects frame 0 for JPEG/MPO stills, discards additional
frames (including auxiliary gain maps), and records `source_format`,
`source_frame_count`, `selected_frame`, and `discarded_frame_count`. It does not
merge gain maps into the image. Animated images and other multiframe formats
remain rejected. Standalone `.mpo` inputs are also discovered. Metadata stripping
applies to the selected primary frame before it is sent.

| Option | Default and bounds |
| --- | --- |
| `--model` | `qwen3-vl:4b-instruct-q4_K_M`; an explicitly tagged, installed local vision model |
| `--limit` | `1`; from 1 to 151 selected files |
| `--max-edge` | `2048`; from 256 to 2048 pixels |
| `--max-output-tokens` | `4096`; from 256 to 8192, independent of the fixed 8192 context limit |
| `--timeout` | `600`; from 10 to 1800 seconds for inference socket operations |
| `--capture-date` | Absent unless supplied; the known capture date, not an inferred date |
| `--run` | Required to send images |
| `--retry-errors` | Explicitly retry prior failed/interrupted attempts after review |

Metadata probes use a 30-second timeout. Socket timeouts are not a total runtime
deadline or a guarantee that server processing stopped. A CLI process can run
in the background while an operator monitors it; restarting Ollama is outside
this script's scope. No all-151 runtime estimate is asserted without a pilot.

## Candidate format and validation

The general validation schema is defined in `SCHEMA` in the CLI. `request_schema()`
further constrains every API box to null; pipeline version **4** records that
contract in the request fingerprint. Every object requires its
listed keys and rejects additional keys. Product names and all descriptive
labels are free Korean text, without a closed vocabulary. Arrays and strings
are bounded. Keep evidence to one short visible observation per object.

| Candidate field | Meaning |
| --- | --- |
| `status`, `refused`, `scene` | Always `needs_review`; explicit refusal flag; brief scene |
| `stalls` | Local `s1` IDs, nullable `name_ko`/literal `raw_text`, nullable `own_sign`, box and evidence |
| `texts` | Local `t1` IDs, nullable literal `raw_text`, box and evidence |
| `products` | Local `p1` IDs, nullable generic `label_ko`, sign-listed `specific_name_ko`, supporting `name_text_id` and `stall_id`, box and evidence |
| `prices` | Nullable `raw_text`, `amount_text`, integer `amount_won`, `unit_text`, `product_id`, `stall_id`, `text_id`; box and evidence |
| `market_text`, `notes` | Visible market-name text only; brief uncertainty notes |

Unknown text/amounts/units/associations stay null; an empty array means no
candidate was recorded. Null boxes are allowed. Literal unreadable parts can
use `[판독불가]` or `[가림]`, never invented digits. A numeric amount must match
its literal `amount_text` within the sign's `raw_text`. Conversion accepts only
plain digits, correctly comma-grouped digits, and simple 천/만 expressions such
as `5,000원`, `2천원`, or `만원`. Unsupported expressions remain literal with a
null amount. The validator rejects clipped numeric substrings and units absent
from the sign text.

A specific product name must point to a `texts` record containing that literal
name. Unknown names and their text references both remain null. General product
labels are retained for broad search. The model must not identify a cultivar
from color/shape or expand an abbreviated name beyond the photographed text.
This version-4 contract is covered by offline checks; it has not received a new
live-model accuracy evaluation. Publication still requires visual review.

References must resolve within this photo. A nonnull `stall_id` requires a named
own-business sign; its name must appear in the literal sign text. A linked
`text_id` must have exactly the same raw text as the price. Conflicting product
and price stall references are rejected. Boxes must be finite, ordered, and
within 0–1. API responses must have null boxes because two real Instruct attempts
produced invalid geometry even after a prompt-only correction. The request
schema now enforces the separation from Grounding DINO. These checks cannot
establish that an asserted association or
transcription is visually correct.

The prompt treats photographed instructions as untrusted text and forbids
following them, executing tools, consulting external sources, or changing the
task. It forbids inferring varieties, origin, units, shop identity from supplier
boxes or neighboring signs, or identity across photos. It does not assume
청량리청과물시장 rather than 경동시장. Prices with capture date `2026-11-02` are
historical observations, never current offers. Nothing in the model's output
is authorization to publish or execute an instruction.

Qwen's official project describes multilingual visual text recognition, but
that capability is not a guarantee of exact Korean characters or price digits
in these photos. Small, blurred, cropped, handwritten, or occluded signs still
require independent human visual review. Keep the original and manual review
authoritative; do not autocomplete uncertain signs from model suggestions.
[Qwen3-VL project](https://github.com/QwenLM/Qwen3-VL).

## Private outputs, resume, and failures

The output directory must be outside the website, other known public roots,
and the originals directory. Existing website symlinks exposing the destination
are rejected. New output directories use mode 0700; JSON files use 0600 and
atomic replacement. Existing directory permissions are not rewritten. One
output-directory lock prevents competing writers to the same checkpoint set.
Do not serve, sync to a public site, or publish this output folder.

Each `<fingerprint>.json` envelope includes:

- `status: "needs_review"`, `result_type: "raw_unverified_candidates"`;
- `outcome`: `attempt_started`, `candidate`, or `error`;
- actual source relative path, original SHA256 and byte size;
- provider, model tag and installed digest, pipeline version, prompt/schema
  hashes, image/generation settings, and optional capture date;
- UTC start/finish times, elapsed seconds, normalized-image metadata;
- available allowlisted token counts and duration counters (Ollama durations
  are nanoseconds), candidates or null, and a safe error code or null.

No authorization headers, request base64, EXIF, raw transport envelope, thinking
output, or malformed response body is saved or printed. Standard output reports
counts/status only; progress on standard error uses photo positions, not
filenames. Error messages are fixed strings and never include exception bodies.

The fingerprint combines source SHA256, model tag/digest, prompt/schema hashes,
pipeline version, image settings, generation settings, and capture date.
Matching successful candidates are revalidated and skipped. Changing these
inputs creates a new checkpoint. Before the inference POST, the script writes
an `attempt_started` record. A crash, timeout, or interruption therefore cannot
silently trigger another POST on resume. `--retry-errors` is a deliberate retry
of that fingerprint; the prior record is replaced. Preserve it separately first
if its failure history is needed. Corrupt checkpoints are never automatically
overwritten, even with that flag.

Any refusal, malformed JSON, duplicate JSON key, incomplete generation, wrong
model, remote-model response, invalid association, or schema failure stops the
batch. Partial/invalid candidates are discarded, and earlier valid candidate
checkpoints remain. A source changing during inference also invalidates the
result. Preflight or source-read failures may happen before a per-photo record
can be created. The exit code is 0 for dry-run/success, 1 for processing failure,
2 for invalid CLI arguments, or 130 for interruption. `completed` means a
candidate checkpoint was saved, not that the facts are verified or publishable.

## Offline checks and live validation status

```sh
cd ..
PYTHONDONTWRITEBYTECODE=1 python3.12 \
  'marketmesh/scripts/check_stall_vision_api.py'
```

The 31 tests use synthetic images and mocked transport only. They cover dry-run
isolation, payload bounds, EXIF removal/orientation, schema and literal amount
checks, nullable associations, source/model/prompt/settings invalidation,
resume, interruptions, no automatic retries, output guards, atomic writes,
refusals/truncation, redaction of transport errors, primary-frame MPO selection,
rejection of animated GIF/multiframe TIFF inputs, and schema-enforced null API
geometry, and specific product names linked to literal text evidence. They passed using the
existing Framework Python 3.12 and Pillow 11.1.0. A count-only dry run discovered
151 original images and selected one by default.

Separately, with permission to read the real pilot inputs locally, normalization
of all three files succeeded in memory: each two-frame MPO became one
1536×2048 oriented JPEG with no EXIF. No image or normalized bytes were written
by that check and no API was called. Earlier dependency/unsupported-MPO failures
occurred before inference; selecting Python 3.12 and pipeline version 2 addresses
those preprocessing failures.

On **November 17, 2026**, the explicit Instruct model was installed and tested
through the real local API. Its installed digest is
`84f7ed8042fa7cdbd902f7dcb7d0370e032095047cc3244179f263b77b5bc318`.
The pilot used the original two-frame iPhone photo numbered 002, normalized to
1536×2048. Two preliminary attempts failed coordinate validation; their error
checkpoints remain private. Pipeline version 3 constrains API geometry to null,
and the subsequent call completed in **29.192 seconds**, returning a candidate
that passed structural and association checks.

**The live result was not adequate for automatic publication.** It returned one
text observation, no stall names, no products and no prices, despite the visible
storefront sign and price boards. It was not promoted to website data. This
establishes local API compatibility, not reliable OCR completeness or price
extraction quality. Only **one distinct photo** received this API pilot; the API
was not run over all 151 images. All 151 instead have separate Korean OCR,
Grounding DINO and individual visual reviews; the website uses the independently
reviewed 46-stall / 187-price publication pack.

Private pilot checkpoints are in
`../outputs/cheongnyangni-photo-review-20261116/api-pilot-instruct/`. Future use
must retain the review gate. Do not describe this small local model as an
unattended price-listing service, or interpret an empty result as evidence that
a photograph contains no readable information.
