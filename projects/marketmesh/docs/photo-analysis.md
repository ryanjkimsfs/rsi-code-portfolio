# From a stall photo to a product listing

A shopper can enlarge a product or inspect the entire stall. Each product appears once, with separate prices for different varieties and quantities. The [gallery](../assets/js/stall-observations.js) groups identical offers, leaves unknown units blank and shows the month above each price list. A product without a suitable image appears by name.

## What the models contribute

- **Product location.** Grounding DINO proposes regions for produce names. OWLv2 checks them against other fruit and background objects. Both models must agree on a reviewed product class. The minimum intersection over union is 0.50 and the respective score thresholds are 0.25 and 0.14. The pipeline ranks matches by overlap times the geometric mean of the scores. It keeps one example per class in each photo and suppresses further regions that overlap a selection by more than 0.30.
- **Sign reading.** Apple Vision reads Korean and English. The importer converts the coordinates to a top-left origin. Whole prices and exact normalized stall names usually require a confidence of at least 0.50. Prices scoring from 0.30 to below 0.50 also require a recorded crop review. To retain a price region, the amount must occur once in the reviewed prices for the photo and once in its accepted OCR readings.
- **Price assignment.** A reviewer checks the product, amount and selling unit against the sign. The nearest object may belong to another basket. For example, photo 063 has two similar price labels, and the one near the peppers cannot establish the green onion price. Product snapshots illustrate the stall’s selection. They do not assign a price or establish stock.

## November 2026 collection

The first detector and OCR processed 65 photos from 46 stalls. OWLv2 checked the 37 images with eligible proposals. The [region data](../assets/data/photo-regions.json) records 32 shop names, 17 sign amounts and 25 product regions across 47 photographs. These counts describe coverage. Measuring recall would require an independent inventory of the visible products.

The [snapshot builder](../scripts/product_snapshots.cjs) uses those 25 product regions and [60 manually selected regions](../scripts/product-selections.json). The resulting **85 close-ups** illustrate **78 stall and product pairs across 33 stalls**. For each product, the gallery shows the largest available crop first. The remaining images are available in the enlarged view.

The builder checks the stall, product and photo IDs and the SHA-256 digest of the face-blurred image. Each manual selection also records the original photo digest. The [review file](../scripts/region-review.json) records rejected matches, including the grapes printed on boxes in photo 026. The [snapshot index](../assets/js/product-snapshots.js) preserves the origin of each crop so detector coverage can be counted separately.

## Rebuild the public gallery

The included gallery works offline without a build step. To regenerate its data, use Python 3.12 and Node.js 22 with Sharp 0.35.6. Run these commands from the website root.

```sh
npm install --no-save --no-package-lock sharp@0.35.6
python3 scripts/preview_data.py
node scripts/product_snapshots.cjs
node scripts/check_photo_regions.cjs
node scripts/check_product_gallery.cjs
```

The full site reads the reviewed JSON. The offline gallery reads a compact manifest that omits review notes, OCR text and coordinates. Both use the same product images and rendering code.

## Process a new collection

Keep original photographs, [DINO results](stall-object-detection.md) and [Korean OCR](../scripts/extract_stall_text.swift) in a separate review directory. Follow the [publication process](stall-photo-listings.md) before generating any crops. The original photo index maps each numeric photograph ID to its source filename.

```sh
python3 scripts/screen_proposals.py ../review ../owl
python3 scripts/locate_produce.py ../owl --originals ../review
python3 scripts/build_photo_regions.py ../review ../owl
```

The model pass uses Python 3.12, PyTorch 2.9.0, Transformers 4.57.1 and Pillow 11.1.0. Review proposed regions and any additional manual selections, then rebuild the public gallery. Store raw OCR and model outputs outside the published site.
