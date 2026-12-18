# Japanese and Chinese market videos — 2026-10-28

Accepted **5 new original YouTube videos: 2 Japanese and 3 Chinese**, covering Gwangjang (4) and Mangwon (1). All qualify through **observed on-screen text in original video frames**, not titles, descriptions, search snippets, channel nationality, or caption-track labels. No celebrity/featured-visit classification was added.

## Accepted sources

| Screen language | Original creator / video | Exact market | Publication date (Asia/Seoul) | Sampled video times (approx.) |
|---|---|---|---|---|
| JA | [ノスタルジック KOREA by花緒Kao](https://www.youtube.com/watch?v=nO0pIKHUgyc) | Gwangjang | 2024-01-07 | 00:40, 00:50 |
| JA | [エミリンチャンネル](https://www.youtube.com/watch?v=Ek5IL5-1JTk) | Gwangjang | 2026-05-06 | 07:40, 08:10 |
| ZH | [卡特Kart](https://www.youtube.com/watch?v=4-fz2k6h3jI) | Gwangjang | 2023-02-26 | 03:40 |
| ZH | [lizzydaily](https://www.youtube.com/watch?v=iPqZyIKLonc) | Mangwon | 2024-05-11 | 02:20, 02:40, 02:55 |
| ZH | [阿侖 Alun](https://www.youtube.com/watch?v=eKMSO_-165M) | Gwangjang | 2019-09-24 | 00:15, 00:20 |

Each pack record includes the original title, creator, channel ID and URL, publication timestamp, Korean/English title and summary, exact-market evidence, individual observed language evidence, and storyboard inspection metadata. Chinese here means visible Traditional Chinese text; Mandarin versus Cantonese speech is not asserted. Lizzy’s title mentions Gwangjang and Myeongdong as comparisons: the destination is Mangwon, as explicitly stated by the original creator. Mangwon is not the separately catalogued Mangwon-dong World Cup Market.

## Source selection

Public original YouTube watch pages returned `ytInitialPlayerResponse` metadata to ordinary unauthenticated HTTP requests. Official YouTube oEmbed returned creator metadata. All five accepted original-player responses reported `status: OK` and `playableInEmbed: true`. This is a metadata availability check, not successful browser playback.

The original player supplies `playerStoryboardSpecRenderer.spec`: URLs for contact sheets of sampled video frames hosted by `i.ytimg.com`. The supplied templates and signatures were used as published; no authentication, login bypass, private endpoint, third-party mirror, or video download was used. The original image sheets were opened and visually inspected. These are sequential video frames, not generic poster images or search previews. Japanese or Chinese text was visible within the actual market/meal footage (and Alun’s captioned market introduction). The pack records the sheet number, grid, frame interval, approximate sample times and image SHA-256. The approximation is `(sheet × columns × rows + frame index) × interval`; player sampling may not be frame-exact.

Kao’s and Emirin’s sheets use 320×180 frames; Lizzy’s inspected market sheet also uses 320×180. Kart’s sheet uses 159×90 and Alun’s 160×90; only clearly legible Chinese text/script was used, with no speculative transcript reconstruction. The report makes no claim to have listened to narration or reviewed an entire video. Full subtitle coverage remains unknown. A Japanese/Chinese caption track label alone was not accepted: public timedtext requests attempted for Kao returned empty bodies.

Research remained bounded: 12 web search queries plus one public YouTube search, approximately five minutes of source discovery and verification, followed by artifact preparation. Web-tool YouTube opening was restricted; public original metadata and original storyboard images remained accessible. Browser interfaces were unavailable; no shared QA tab was opened or changed. No browser tests were run. Original images and metadata were used in a temporary audit directory only and are not rehosted in this pack. To recheck, open the exact original video and inspect the cited approximate times; storyboard URLs/signatures may change.

## Exclusions

- [Ha Sungwoon / Chinese candidate](https://www.youtube.com/watch?v=tMs9AQh92bU): original player currently reports `LOGIN_REQUIRED`, reason `비공개 동영상` (private video). The secondary Yonhap link is insufficient and no classification was added.
- [Japanese counterpart](https://www.youtube.com/watch?v=8UsOv4Zr9zY): same private-video restriction.
- [Kao 2021 candidate](https://www.youtube.com/watch?v=aAoTTEZ5pC8): original metadata was accessible, but the inspected storyboard did not establish Japanese screen text. Excluded.
- [Additional Kao candidate](https://www.youtube.com/watch?v=vY_OQzQnoVc): original metadata found; language-bearing video frames were not inspected before the bounded pass ended. Excluded.

No official-tourism candidate qualified within this pass. Lizzy’s original description explicitly discloses Proven sponsorship; promotional health claims are not repeated. The 2019–2026 videos are historical visits, not evidence of current shop operations or prices. No view/like counts, inferred GPS, or unsupported completeness claims were added.

## Integration and checks

Files: `assets/data/media-ja-zh-20261028.json` and matching deterministic `.json.gz`. Top-level `posts`, `links`, `overrides` follow existing media packs; all five are `posts`, with empty other arrays. **`media-ja-zh-20261028` is included in `mediaFiles` in `assets/js/national-data.js`**. This is a media pack, not `vendorFiles`/vendorPacks and not an Onnuri shard. No additional feature flag is required by the current locale predicate: `language: ja|zh`, `languageBasis: on-screen`, and nonempty `languageEvidence` already qualify. The source validator, complete-loader checks and language-selection checks include this pack.

Validation: all candidate IDs scanned against every existing `assets/data/**/*.json` before writing (zero duplicates); five unique YouTube IDs; canonical market IDs checked against `markets.json`; required arrays and Korean/English translations present; every original player status OK with embedding permitted in metadata; gzip decompresses byte-for-byte to JSON. Browser playback and browser UI testing were not performed.
