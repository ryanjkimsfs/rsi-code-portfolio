# Market visits: new social posts

Checked at **2026-10-27T15:07:20Z** (2026-10-28 in Seoul).

`assets/data/market-visits-social.json` adds **15 exact public posts: 13 Instagram and 2 TikTok**, associated with **6 existing canonical markets**. The pack uses `posts: []`, `links: [...]`, `overrides: []`; its gzip sidecar contains the same JSON bytes.

All **15 posts have verified creator metadata and original preview images**. **Missing photos: 0.** Instagram images came from official public `/embed/` HTML with matching canonical post link, author profile and image alt attribution. TikTok covers came from the exact original page's matching post ID and author. The shared refresh module was imported read-only; its main function was not run.

All images returned HTTP 200 and decoded in memory. The 13 Instagram image responses had `Cross-Origin-Resource-Policy: cross-origin`; the two TikTok image responses had no CORP header. No image was saved to disk or rehosted. Browser rendering was not tested by this data task, and original CDN URLs can expire.

## Checked primary URLs

Each record includes `captionEvidence` with the official evidence URL, a short exact excerpt and a SHA-256 fingerprint of the checked caption. Tags are extracted from that original caption only. The preview audit records official metadata/HTML and image HTTP checks.

| Market | Verified publisher | Exact primary post | Written caption | Verified image |
| --- | --- | --- | --- | --- |
| 광장시장 | @therealtrafflock | [instagram · DU9zvQAElq1](https://www.instagram.com/reel/DU9zvQAElq1/) | English | 640 × 1136 |
| 광장시장 | @my.eatz | [instagram · ByEChhqDp2n](https://www.instagram.com/p/ByEChhqDp2n/) | Traditional Chinese + English | 1440 × 1800 |
| 광장시장 | @ivisitkorea | [instagram · C2FMtvhhgng](https://www.instagram.com/reel/C2FMtvhhgng/) | English | 1080 × 1920 |
| 망원시장 | @biteofyommy | [instagram · Ccp2VtgF6-e](https://www.instagram.com/p/Ccp2VtgF6-e/) | Korean | 1439 × 1439 |
| 광장시장 | @gwangjangmarket | [instagram · CB4ehtRJxym](https://www.instagram.com/p/CB4ehtRJxym/) | Korean | 1080 × 1080 |
| 망원시장 | @itsmeandina | [instagram · DItbY6wzFPp](https://www.instagram.com/p/DItbY6wzFPp/) | Korean | 1440 × 1800 |
| 남대문시장 | @thokohmakan | [instagram · C62_ZbhJg-P](https://www.instagram.com/reel/C62_ZbhJg-P/) | English | 2160 × 3840 |
| 광장시장 | @thokohmakan | [instagram · Cjx0FHJJH8R](https://www.instagram.com/reel/Cjx0FHJJH8R/) | English | 1170 × 2080 |
| 광장시장 | @nataly.h.gonzalez | [instagram · DBEZserpJhd](https://www.instagram.com/reel/DBEZserpJhd/) | English | 1080 × 1920 |
| 통인시장 | @jjamee.kim | [instagram · C2I-CflPsxj](https://www.instagram.com/reel/C2I-CflPsxj/) | English | 1166 × 2072 |
| 통인시장 | @biteswithlily | [tiktok · 7427417379753184529](https://www.tiktok.com/@biteswithlily/video/7427417379753184529) | English | 1080 × 1920 |
| 통인시장 | @madeinkorea____ | [tiktok · 7355345983217388846](https://www.tiktok.com/@madeinkorea____/video/7355345983217388846) | English + Korean tags only | 1080 × 1920 |
| 국제시장 | @akiyanbai | [instagram · C8Gu-_GyITI](https://www.instagram.com/p/C8Gu-_GyITI/) | Japanese | 1440 × 1800 |
| 부평깡통시장 | @myungheefun | [instagram · C8uRYYiJgFc](https://www.instagram.com/reel/C8uRYYiJgFc/) | Korean | 1868 × 4000 |
| 부평깡통시장 | @ruri_2 | [instagram · C1KRKZgpQEP](https://www.instagram.com/p/C1KRKZgpQEP/) | Korean | 1440 × 1799 |

## Evidence boundaries

- Every post uses `languageBasis: caption-only`. No video speech, subtitles, on-screen language or embedded playback was verified. Sara Yoon's TikTok caption consists only of Korean and English hashtags.
- TikTok's original `itemStruct.createTime` verifies publication dates **2024-10-19** for biteswithlily and **2024-04-08** for Sara Yoon. All **13 Instagram publication dates remain null**. The date inside 명희펀's caption is a visit note, not proof of publication.
- No `featuredVisit` is added. Creator authorship does not establish fame. Nataly's original caption explicitly names **Cho Yonsoon** as the person making noodles; that does not make her a visiting celebrity.
- 명희펀's Busan walk includes Bupyeong Kkangtong Market, Gukje Market and Busan Theater; the association does not claim every image depicts one market.
- Akiyanbai's Japanese caption explicitly places the post at Busan's Gukje Market. Its additional Jagalchi hashtag does not change that assignment.
- The Tongin discovery article embeds Yommy's **Mangwon** marshmallow-ice-cream post. The original caption overrides that incorrect article placement.
- Historical prices, queues, operating details and individual food opinions are not presented as independently checked current facts.

## Deduplication and exclusions

Exact Instagram shortcodes and TikTok numeric post IDs were compared against existing media data, including `social-previews.json`, before adding the pack. Alternate `/p/` and `/reel/` paths do not create separate posts.

The biteswithlily Instagram cross-post [DBTRAcmPV6i](https://www.instagram.com/reel/DBTRAcmPV6i/) was omitted because the accepted TikTok describes the same Tongin lunchbox visit. Other rejected examples and reasons are recorded in `coverage.rejectedExamples`: a celebrity post without a named market, Sungnyemun Gate, a shop on the way to Tongin, a Yeongdo restaurant with unrelated market tags, an AI-tagged introduction, and an unavailable original caption.

Only this JSON pack, its gzip sidecar and this note were written. Loader/UI work and updates to the shared preview pack belong to the main task.

## Validation at handoff

- Inline data validation passed for all 15 records: exact-post uniqueness against 27 other root JSON files, six canonical markets, publisher/image source identity, image HTTP/CORP evidence, bilingual summaries, caption-only language, documented tags, publication dates, and gzip byte equality.
- `node scripts/check_social_previews.cjs` passed for the existing 14 previews. This check covers the shared existing preview pack; the new 15 are covered by the inline validation above.
- `python3 -B scripts/validate_market_sources.py` could not complete because the parallel task's `assets/data/market-visits-youtube-ko.json` had not yet been created. It stopped on that missing file before validating the combined media set. No substitute file was written.
- Browser image rendering remains untested by this data task. HTTP availability and permissive CORP do not guarantee future signed-URL availability.
