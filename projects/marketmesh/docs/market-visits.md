# Market visit catalogue

The home video rail initially shows ten source-verified visits by familiar public figures or established creators, when ten match the selected area and language. “See more market visits” reveals the remaining featured visits and ordinary visitors' videos. Market detail pages retain their full matching video selection. Nearby/search filters continue to apply; an area with fewer verified visits is never padded with unrelated markets.

Featured visitors are an editorial selection, not a popularity chart or an endorsement. Each featured record includes the visitor's Korean/English name, the original source URL, and the title/description evidence that identifies them. A title mentioning someone who is not actually visiting in the video is insufficient. The first ten rotate between different visitors where available rather than filling the rail with one channel.

## Sources

- `assets/data/market-visits-youtube-ko.json`: Korean-language video research.
- `assets/data/market-visits-youtube-en.json`: English-language video research and featured visitor metadata for previously verified videos.
- `assets/data/market-visits-social.json`: additional individual social posts with creator credit and original post images where available.

Each pack has its own coverage/limitations and source evidence. This is an expanding researched catalogue, not a claim to index every public or private reference on the internet. Existing sources remain in the catalogue and duplicates are rejected.

The 2026-10-28 update adds 32 YouTube videos (20 Korean and 12 English) and 15 individual social posts (13 Instagram and 2 TikTok). Four previously verified English videos also receive source-bound featured visitor metadata. The unfiltered homepage has 20 Korean and 16 English featured visits, showing ten at first in either language. The full catalogue now contains 81 YouTube videos across its supported source languages. There are 29 social posts with credited image previews; four existing social source/channel links remain available separately.

Videos need verified language evidence. Translated titles and a person's nationality do not establish the video's language. An image preview also does not establish audio language. Source publication dates are historical; footage does not imply current hours, prices, or availability.

When an original publisher supplies a market chapter, `startSeconds` opens the player at that segment and `startEvidence` records the timestamp evidence. This uses YouTube's documented [start parameter](https://developers.google.com/youtube/player_parameters#start). The full original video remains linked. No media files are downloaded, cropped, or rehosted.

## Validation

```sh
node scripts/check_market_visits.cjs
node scripts/check_media_selection.cjs
python3 scripts/validate_market_sources.py
```

These checks cover exact markets, source identities, duplicate records, language selection, the ten-card homepage rule, featured metadata, source chapters, and compressed asset consistency. Browser checks should include both homepage languages, carousel arrows, See more, image previews, and a narrow mobile viewport. Keep market-detail test visits in a separate engagement database.

## Browser checks — 2026-10-28

- Korean and English homepages each render exactly ten featured cards before expansion. English expands to 27 matching videos; Korean expands to 36, including 16 ordinary visits. These totals respect the current language and area filters.
- Desktop arrows measure 64 × 64 pixels; at a 390-pixel viewport they measure 58 × 58 pixels. Sideways navigation and See more worked without page overflow.
- All ten initial English thumbnails and all 29 social preview images loaded after scrolling their rails. Korean and English embedded players were spot-checked with the MBC Namdaemun and Mark Wiens Gwangjang videos, then restored to their previews. This does not guarantee every third-party player will remain available.
- Source validation, media selection, discovery controller, social-preview metadata, discovery research, and the lazy vendor loader checks passed. Public market view/like counters were not modified for these checks.
