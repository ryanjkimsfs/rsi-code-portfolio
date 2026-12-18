# traditional market website beta testing (MarketMesh)

MarketMesh helps shoppers find a Korean traditional market, see what a stall displayed and read the sign behind a listed price. The directory, market map, stall pages, basket and merchant tools share the same Korean, English, Japanese and Chinese interface.

## Try the photographs

[Download the portfolio ZIP](https://github.com/ryanjkimsfs/rsi-code-portfolio/archive/refs/heads/main.zip), extract it and open [photo-preview.html](photo-preview.html) under `projects/marketmesh` in a browser. The gallery works offline. Choose a stall, select **Show photo analysis**, then choose a numbered label to inspect the photographed region. **See the price sign** returns to the source photograph.

The November 2, 2026 collection contains **65 photographs, 46 stalls and 187 transcribed prices**. The prices describe the day of the visit. On 47 photographs from 36 stalls, the gallery highlights 32 shop names, 25 examples of produce and 17 price signs. A shopper can inspect the source even when the software cannot isolate a particular sign.

## Run the full website

```sh
python3 server.py
```

Open [localhost:8000](http://localhost:8000) with Python 3.12 or later. Choose **Shops** and turn on **Only shops with photo analysis**. Search by stall, product or market. The website loads the published photo data without requiring a GPU or an inference account.

| Entry point | Purpose |
| --- | --- |
| [Market directory](index.html) and [map](map.html) | Find a market by name, region or distance. |
| [Shop discovery](shops.html) and [shop details](shop.html) | Browse photographs, inspect signs and find contact information. |
| [Merchant tools](merchant.html) | Explore the owner side of the site. |
| [Photo analysis](docs/photo-analysis.md) | Follow the object and text detections from source image to visible annotations. |
| [Photo publication](docs/stall-photo-listings.md) | Review identity, face blurring, product names and sign evidence. |
| [Server](server.py) | Serve assets and handle engagement, search and optional media integrations. |

## Project data

Market records and vendor directories are under [assets/data](assets/data). Shop-level sources and capture times appear next to the photographs. Face-blurred versions are used for the gallery. Camera originals, private model responses, credentials and local event databases stay outside the repository.

The public map uses Leaflet and OpenStreetMap by default. Map tiles and linked external media need a network connection. Optional provider settings are described in [map setup](docs/naver-maps.md) and [market media](docs/automatic-market-media.md).

## Tests

```sh
python3 -m unittest discover -s scripts -p 'test_*.py'
node scripts/check_stall_observations.cjs
node scripts/check_shop_photography.cjs
node scripts/check_product_search.cjs
node scripts/check_photo_regions.cjs
```
