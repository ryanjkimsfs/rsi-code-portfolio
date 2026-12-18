# Photo-supported stall listings

This workflow turns supplied market photographs into source-linked stall pages. It does not infer current inventory, current prices, business ownership, exact stall coordinates, or a missing selling unit.

## Evidence layers

1. `scripts/extract_stall_text.swift` uses Apple Vision accurate Korean/English OCR. It preserves the literal text, alternatives, confidence and image coordinates. Digits are read alongside Korean price words.
2. `scripts/detect_stall_products.py` runs [Grounding DINO](https://huggingface.co/IDEA-Research/grounding-dino-tiny) using open-vocabulary prompts. Object boxes are candidates, not confirmed products or stall ownership. See `stall-object-detection.md`.
3. `scripts/analyze_stall_photos_api.py` calls a local [Qwen3-VL](https://github.com/QwenLM/Qwen3-VL) model through Ollama's loopback API. Korean labels are free text, not a fixed product taxonomy. No paid API credential is required. See `stall-vision-api.md` for runtime setup and the actual pilot status.
4. Vision-language review checks the original storefront, each price sign, its product, and the selling stall. A separate price/identity audit can reject or correct a candidate. A model's confidence never substitutes for this review.
5. `scripts/publish_stall_observations.py` validates an explicitly reviewed input and exports only approved records and selected photographs. Raw model outputs cannot be published by this command.

## The November 2 photograph collection

Review working files are outside the website root at `../outputs/cheongnyangni-photo-review-20261116/`. `drive-manifest.json` retains the source references, `photo-index.json` retains EXIF capture times, and SHA-256 hashes tie processing results to the exact originals. All 151 photos received OCR, open-vocabulary object detection and individual visual review. Independent price and identity audits and the withheld observations are retained there.

The collection includes multiple neighboring markets. Folder name and walking order are not market identity evidence. Exact-name source matches are checked against existing directory records; conflicting market associations, shared names and unverified numbered branches are withheld. New photo-only records describe photographed storefronts, not newly opened or independently verified legal businesses.

The reviewed pack published on November 17, 2026 contains **46 stall listings,
65 selected photographs, 187 price observations and 48 readable business phone
numbers across 37 stalls**. Its market assignments are 18 Cheongnyangni Fruit and Vegetable
Market, 13 Dongseo Market, 12 Cheongnyangni General Market and 3 Gyeongdong
Market. Seventeen provisional identities were withheld after the identity
audit, including ambiguous branches and shared names. Several published
storefronts have photographs but no approved product or price claims.

Every published photo was captured on **November 2, 2026**. Price observations
are individual visible signs, not a count of unique products or current offers.
The review data preserves literal sign text. The product list shows translated
product names, legible varieties and any known quantities.

## Publication

```sh
python3.12 scripts/publish_stall_observations.py \
  '../outputs/cheongnyangni-photo-review-20261116/approved-stalls.json' \
  '../outputs/cheongnyangni-photo-review-20261116' --dry-run
```

Run from the website directory using the existing Python 3.12 environment, which contains Pillow. Remove `--dry-run` only when the evidence review is complete. The input must explicitly contain reviewed identity evidence, source photo numbers, approved products and price observations. The CLI never promotes a raw OCR/detection/API response.

Published data is `assets/data/stall-observations.json`. Selected images are orientation-correct JPEGs with EXIF/GPS removed, with a smaller display version and a full-resolution version. No generated substitute images are used. Raw images, model responses, logs, private download URLs and review working files remain outside the web root.

## Website behavior

- Existing shop identities are enriched where the match is resolved. Other supported storefront records have their own page.
- Market lists and homepage shop previews prioritize these actual stall photos. The market map and existing return-to-map behavior remain in place.
- Galleries provide keyboard-accessible thumbnails and full-resolution viewing.
- The data links each price to its supporting photograph. Prices are grouped by product, variety and unit. A shared month heading distinguishes the observations from live offers.
- A missing unit means unconfirmed, not “one item,” “one kilogram,” or a quantity estimated from the picture.
- Only full, readable business phone numbers are added. Missing area codes are not inferred. Each optional `additionalPhones` entry has its own `phoneEvidence`; both validators reject duplicates or evidence from another photo. Existing directory contact values are preserved, and the UI deduplicates call links by digits. Historical sign numbers (including 011/017) are transcribed literally, not asserted to still work. Nine stalls have no qualifying full number.
- Unresolved same-name Onnuri rows without distinct address, stall, coordinates, phone or photographed identity are grouped for display. Their source records remain unchanged and the UI explains they may represent different businesses.
- The Cheongnyangni Fruit and Vegetable Market preview uses a credited 2018 overview from Dongdaemun-gu’s archive. Individual stall pages retain their own photographs.
- Public view/like counts are never seeded for these listings. Browser verification intercepts API requests so checks do not add public views.

## Face privacy

Supplied photos have local, visually reviewed face blurring in both display and
full-size copies. The general Cheongnyangni overview is also blurred and retains
its archive attribution. Apple Vision face rectangles are only candidates;
side profiles, masked faces and background faces require visual review.

`scripts/detect_photo_faces.swift` writes top-left normalized candidate boxes.
`scripts/blur_reviewed_faces.py` accepts an explicitly reviewed private manifest,
checks input hashes, and produces lossless WebP files. It verifies that decoded
pixels outside the expanded face regions are unchanged and strips EXIF.
Photos without visible faces are reviewed too; products and text are not redrawn.

Originals, review boxes and unredacted backups stay outside the web root in
`../outputs/face-privacy-20261117/`. Public photo credits and full-size links use
the processed copy, and the old unredacted public image files are removed.
The public pack marks each photo with its review date and face-region count.

The original-photo publisher refuses to overwrite a privacy-reviewed pack.
Its dry run remains available for checking listing evidence. Future listing
updates must preserve the processed photo records; new photos must go through
face review and the local blur workflow before publication.

## Specific product names and broad search

Each reviewed price keeps `product` as the broad product (for example `사과`).
An optional `specificName` records the readable product name on that price sign,
with `nameEvidenceText` preserving the supporting literal text. Both the Python
publisher and browser validator reject an unsupported or unreadable specific
name. A photograph's appearance alone cannot establish an apple cultivar.

Price cards show the specific name with its broad product. Other languages
retain the original Korean sign name alongside the translated broad category,
avoiding an invented cultivar translation. The original sign text remains in the review data. The stall gallery
shows the full photograph. If no specific name is readable, the general name stays.

Reviewed specific names become additional shop search aliases; they never
replace the broad product evidence. Thus both `시나노 골드` and `사과` can find
the same shop, including homepage/map previews and market/shop search. Cached
search text is refreshed when reviewed product evidence is attached.

The November 17 name review covered all **187** published price observations.
**70 observations across 22 stalls** now have a readable specific name; the
remaining observations retain their general product label. Review notes and
transcription corrections are retained outside the web root in
`product-name-review-001-076.json`, `product-name-review-077-151.json` and
`product-name-publication-audit.json`. The main reviewer checked corrected
readings against enlarged originals; for example, the 4개 만원 sign in photo
092 reads `아리수`, correcting the earlier `미시마` transcription. No price,
selling unit, stall identity, phone number or photograph changed in this pass.

## Repeating the process

Retain the original photo hash and capture date when processing new photos. Run the local extraction tools, review the resulting candidates, resolve the storefront against the market directory, and publish a new reviewed pack. Do not silently replace an older photographed price with a current-price claim. Photos from different dates must keep their individual source dates.
