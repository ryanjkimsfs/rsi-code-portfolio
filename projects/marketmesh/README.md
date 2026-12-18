# traditional market website beta testing (MarketMesh)

MarketMesh helps shoppers find a Korean traditional market, browse products at individual stalls and compare prices by variety and quantity. The directory, market map, stall pages, basket and merchant tools share the same Korean, English, Japanese and Chinese interface.

## Browse products offline

[Download the portfolio ZIP](https://github.com/ryanjkimsfs/rsi-code-portfolio/archive/refs/heads/main.zip), extract it and open [photo-preview.html](photo-preview.html) under `projects/marketmesh` in a browser. Choose a shop, then select a product photo to enlarge it. When a product has several photos, use the arrows to switch between them. Press Escape to return to the list.

The collection covers **46 stalls, 65 storefront photos and 187 prices** recorded on November 2, 2026. The gallery groups repeated offers and shows the month once above the prices. The 85 close-ups cover 78 products across 33 stalls. Products without a clear photo appear by name.

## Run the full website

```sh
python3 server.py
```

Open [localhost:8000](http://localhost:8000) with Python 3.12 or later. Choose **Browse product photos** to open the gallery or **Shops** to search by stall, product or market. Select **Shop details** in the gallery for contact information and directions. The website loads the published photo data without requiring a GPU or an inference account.

| Entry point | Purpose |
| --- | --- |
| [Market directory](index.html) and [map](map.html) | Find a market by name, region or distance. |
| [Shop discovery](shops.html) and [shop details](shop.html) | Browse products, compare prices and find contact information. |
| [Merchant tools](merchant.html) | Explore the owner side of the site. |
| [Product snapshots](docs/photo-analysis.md) | See how product detection, sign reading and manual review contribute to the gallery. |
| [Photo publication](docs/stall-photo-listings.md) | Review identity, face blurring, product names and sign evidence. |
| [Server](server.py) | Serve assets and handle engagement, search and optional media integrations. |

## Project data

Market records and vendor directories are under [assets/data](assets/data). The data retains source references and capture dates. The gallery uses face-blurred photos and crops taken from those copies. Camera originals, private model responses, credentials and local event databases stay outside the repository.

The public map uses Leaflet and OpenStreetMap by default. Map tiles and linked external media need a network connection. Optional provider settings are described in [map setup](docs/naver-maps.md) and [market media](docs/automatic-market-media.md).

## Tests

```sh
python3 -m unittest discover -s scripts -p 'test_*.py'
node scripts/check_stall_observations.cjs
node scripts/check_shop_photography.cjs
node scripts/check_product_search.cjs
node scripts/check_photo_regions.cjs
node scripts/check_product_gallery.cjs
```
