# Social post previews

The homepage and market detail pages share the social cards in `assets/js/market-media.js`. Cards show original post images, linked creator names/handles, known publication dates, market context, and source/copy-link actions. There are no invented avatars, verification badges, or engagement counts.

`assets/data/social-previews.json` enriches existing posts only. The loader matches the existing market and source URL; thumbnails and creator metadata also carry their exact source URL, evidence, and verification date. New post discovery is separate from refreshing previews. Social channels without an individual post stay source links.

Additional researched posts live in `market-visits-social.json`. Its source-bound preview metadata is usable immediately, and the refresh script includes these curated post URLs on subsequent runs. A refresh does not discover or publish new posts.

## Refreshing images

Instagram and TikTok image URLs can expire. Run this command from the site directory when refreshing the catalogue:

```sh
python3 scripts/refresh_social_previews.py
```

The script uses public original pages and provider metadata, verifies image responses, and writes JSON plus its gzip sidecar. It requires the existing research dependencies: `curl` and Pillow. It does not download images for storage or rehost them. Review its coverage report; a successful metadata request does not guarantee a browser will display an image. Confirm refreshed cards in a browser before publishing.

If an original image cannot be loaded, the card retains its creator and a direct post link. Failed refresh records explicitly clear stale images. Do not substitute unrelated market or stock photos.

## Playback and attribution

Images are previews of the exact post. They do not establish a video's language. Inline video playback retains the existing verified-language rules; otherwise the image links to the original platform. Native players load only after a click. Existing Instagram, TikTok and X adapters retain timeout recovery and the original source link. X widgets size to the card on smaller screens.

Official references: [TikTok player](https://developers.tiktok.com/doc/embed-player), [X post embedding](https://help.x.com/en/using-x/how-to-embed-a-post), [Instagram embed help](https://help.instagram.com/620154495870484).

## Checks

```sh
node scripts/check_social_previews.cjs
node scripts/check_media_selection.cjs
node scripts/check_discovery_controller.cjs
```

Use a separate `MARKET_DB` for browser testing of market detail pages so test visits do not affect public engagement counts.
