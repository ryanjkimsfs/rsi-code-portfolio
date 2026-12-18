# Reading a stall photograph

A shopper looking at a price should be able to inspect the sign. MarketMesh keeps three separate facts for each photograph — which stall it belongs to, which products the detectors locate and what the sign says.

## From photograph to marker

1. **Identify the image.** The source SHA-256 digest joins each approved photograph to its inference records. Face-blurred WebP copies preserve the image’s aspect ratio, so normalized coordinates can be reused without publishing camera originals.
2. **Locate products.** Grounding DINO proposes boxes using produce names. A second model, OWLv2, checks possible classes against other fruit and background objects. Both must agree on a class from the reviewed stall list. The region intersection divided by the union must reach 0.50. The minimum model scores are 0.25 and 0.14 respectively. These scores filter candidates and do not estimate accuracy.
3. **Suppress duplicates.** Rank matches by overlap times the geometric mean of the scores. Retain one example per class and suppress boxes that overlap a selected region by more than 0.30. A marker identifies a possible example, never a count.
4. **Read signs.** Apple Vision reads Korean and English. The importer converts the bottom-left coordinates to the top-left convention used by the web gallery. The default confidence threshold is 0.50 for whole price strings or exact normalized stall names. A price read at 0.30 to below 0.50 also needs an explicit review of the crop. The same amount must occur once in the photo’s reviewed prices and once in its accepted OCR readings. The application never assigns a price to the nearest piece of fruit.
5. **Display the evidence.** The [gallery component](../assets/js/photo-regions.js) positions markers inside the visible photo bounds, including letterboxing. It matches the stall ID, photograph ID and reviewed price again before showing a region. A selection opens a magnified view of the face-blurred source.

## Coverage of the November collection

The first detector and OCR processed all 65 photos. OWLv2 ran on 37 images. The other 28 had no eligible first-stage proposal. The gallery has 74 selectable regions on 47 photographs from 36 stalls. Of these regions, 32 show shop names, 25 show possible products and 17 show sign amounts. These counts describe what a shopper can inspect. Measuring recall requires independent labels for every visible item.

## Review decisions

Two detectors can make the same mistake. In photo 026, both identified grapes printed on a stack of boxes. The [review file](../scripts/region-review.json) removes those markers and records checks on lower-confidence sign readings. Each decision uses the original image digest, so reusing a file number cannot carry an approval to a new photograph. The same uniqueness, currency and geometry rules apply to every price. Photo 063 also has two labels that look like the same price. The crop near the peppers cannot support the green onion listing, so the gallery links to the full photo. A new gallery build stops if any detector record is missing.

## Rebuild

For the public preview, run `python3 scripts/preview_data.py` from the website root to regenerate the offline manifest from the published JSON. The full website reads the JSON directly.

For a new collection, keep the camera originals, [DINO results](stall-object-detection.md) and [Korean OCR](../scripts/extract_stall_text.swift) in a separate review directory. Follow the [review process](stall-photo-listings.md) before exporting the display files. The original photo index maps each numeric photograph ID to its source filename.

```sh
python3 scripts/screen_proposals.py ../review ../owl
python3 scripts/locate_produce.py ../owl --originals ../review
python3 scripts/build_photo_regions.py ../review ../owl
python3 scripts/preview_data.py
```

The model pass uses Python 3.12, PyTorch 2.9.0, Transformers 4.57.1 and Pillow 11.1.0. The first command skips records where no first-stage box is eligible. The second command can resume interrupted work. The publication step emits only bounded regions, selected labels and matching sign amounts. Raw OCR and full model outputs remain local.
