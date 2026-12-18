# Asia social expansion

Checked at **2026-10-27T15:43:10+00:00** (2026-10-28 in Seoul).

Added **15 new exact public sources across 6 canonical Korean markets**: **7 note, 3 Lemon8, 2 Douyin, 2 Weibo and 1 Huya**. The data pack uses `posts: []`, `links: [...]`, `overrides: []`. Its gzip sidecar decompresses to the identical JSON bytes.

**13 previews verified by HTTP research; 11 retained after browser testing. 4 records use source-only cards.** Each accepted preview comes from the exact primary page, returned HTTP 200, and decoded in memory. No media was saved or rehosted. The Tongin note article supplies a platform-generated preview card, explicitly labeled as such. The two Douyin cover checks returned 403 or timeout, so their records have no thumbnail. Browser rendering and playback were not tested.

## Accepted primary sources

| Market | Platform | Verified publisher | Original post | Written evidence |
| --- | --- | --- | --- | --- |
| 부평깡통시장 | weibo | 釜山旅游局 | [5344572871806668](https://weibo.com/2/detail/5344572871806668) | zh · post-text |
| 서귀포매일올레시장 | weibo | 云朵的妈妈 | [5332835541713329](https://weibo.com/2/detail/5332835541713329) | zh · post-text |
| 망원시장 | huya | 干饭崔小四 | [1040379014](https://www.huya.com/video/play/1040379014.html) | zh · caption-only |
| 광장시장 | note | 水上鴨 | [ndd68d696744d](https://note.com/camo_minagami/n/ndd68d696744d) | ja · article-text |
| 광장시장 | note | ゆきうさぎ ⟡アラフィフの旅行記 | [n9f17d37ec30c](https://note.com/yukiusagiyukina/n/n9f17d37ec30c) | ja · article-text |
| 망원시장 | note | maiiimu | [nbb4b3a0e9076](https://note.com/gifted_fairy577/n/nbb4b3a0e9076) | ja · article-text |
| 망원시장 | note | lynn | [n5b8ec7e28d4a](https://note.com/lynnlynnlynn/n/n5b8ec7e28d4a) | ja · article-text |
| 남대문시장 | note | でぃーえぬ | [n3363ce7962e0](https://note.com/daisuke_n74/n/n3363ce7962e0) | ja · article-text |
| 남대문시장 | note | たびのおと | [nd4790dba0398](https://note.com/tabinote33/n/nd4790dba0398) | ja · article-text |
| 통인시장 | note | フェアリー。 | [n797f9d865945](https://note.com/nice_wren8178/n/n797f9d865945) | ja · article-text |
| 광장시장 | lemon8 | まなみん〻韓国旅行ガイド🇰🇷 | [7563644476443443724](https://www.lemon8-app.com/@manamin.korea/7563644476443443724?region=jp) | ja · caption-only |
| 광장시장 | lemon8 | 尾台彩香【旅行✖️グルメ】 | [7309443655499760134](https://www.lemon8-app.com/@sayaka996/7309443655499760134?region=jp) | ja · post-text |
| 광장시장 | lemon8 | にいけい【韓国グルメ】 | [7575484367770829324](https://www.lemon8-app.com/@niikei1022/7575484367770829324?region=jp) | ja · post-text |
| 망원시장 | douyin | 土豆王国小莲蓬 | [7611910504256353359](https://jingxuan.douyin.com/m/video/7611910504256353359) | zh · caption-only |
| 광장시장 | douyin | 舞蹈新风暴_吴雨承 | [7612879132682963176](https://jingxuan.douyin.com/m/video/7612879132682963176) | zh · caption-only |

## URL rules for the parent renderer

All accepted records are external links. **Observed Douyin pattern: `https://jingxuan.douyin.com/m/video/<digits>`. The parent renderer now accepts this family.** This is the observed public 精选 page; rewriting it to the blocked/empty www.douyin.com route would discard the verified destination.

| Platform | Accepted host | Observed path | Query |
| --- | --- | --- | --- |
| douyin | jingxuan.douyin.com | `/m/video/<digits>` | none |
| weibo | weibo.com | `/2/detail/<digits>` | none |
| huya | www.huya.com | `/video/play/<digits>.html` | none |
| lemon8 | www.lemon8-app.com | `/@<handle>/<digits>` | `region=jp` |
| note | note.com | `/<creator>/n/n<12 lowercase hex>` | none |

Lemon8 post 7309443655499760134 was discovered under `/colorful0226/`; its primary-page canonical URL and structured author identify **@sayaka996**. All three normalized Lemon8 URLs were directly fetched and returned HTTP 200 with matching canonical URLs and Gwangjang text. Encoded `%40` was normalized only after this identity check.

Weibo detail pages match their structured `url` and `og:url`. They also declare a username/post-code canonical alias, which was not substituted. Exact-host HTTPS validation and the path rules above are sufficient for this pack; no player or embed URL is supplied.

## Evidence and attribution boundaries

- Each accepted source has a short exact excerpt in `captionEvidence`, original evidence URL, check time, and (for directly fetched HTML) a SHA-256 fingerprint. Search snippets were used only to discover candidates.
- Languages are **zh** or **ja** based on the original written material. Video records use `caption-only`; photo posts use `post-text`; note articles use `article-text`. No spoken, subtitle or on-screen language is asserted.
- `creatorMetadata` verifies the **publishing account** and explicitly uses `role: publisher`. This does not independently establish the photographer, filmmaker or original visitor. Huya is credited only as the uploader, as requested.
- The retained Weibo guide credits **Goboogi 第6期 박예지** in its original caption. It labels photos 1–4 as Bupyeong Kkangtong Market and 5–8 as Gukje Market. The pack counts that post once, under Bupyeong.
- The retained Olle Market post is a first-person family account that identifies Jeju and Seogwipo. Its preview belongs to the wider trip; no claim is made that every picture shows the market.
- The note articles are original Japanese first-person visit accounts. The Lemon8 records contain Japanese original captions, rather than a Japanese interface translation of a foreign-language caption. SEO extensions and recommendations were not used as the original caption.
- Publication days come from exact original-page structured metadata or the displayed Douyin publication date. Huya has differing visible/structured times, so only the agreed date is retained. Visit dates are never substituted for publication dates.
- Tags are actual original-caption or original-article tags. Empty arrays are intentional. SEO keywords, nearby-market names and suggested search terms are not invented as tags.
- Prices, hours, wait times and personal opinions remain historical source observations. No GPS, fame, likes, views or celebrity claims were added.
- CDN URLs can expire. HTTP/image verification does not establish future availability or browser embedding support.

## Excluded or inaccessible candidates

| Platform / candidate | Outcome |
| --- | --- |
| Bilibili BV1vt4y1w76f, BV1T1421D76Q | Exact primary opens returned HTTP 412. No bypass attempted; no search-only record accepted. |
| Bilibili BV1Ju411Y7pu | Discovery names Shenyang Xita in China; rejected as a non-Korean namesake. |
| RED / Xiaohongshu | Searches for Korean markets, Gwangjang and Mangwon did not yield an exact original post that could be verified. No accepted record; this is a bounded discovery gap, not a claim that the whole service is unavailable. |
| Douyin 7217761093093985568, 7675391638709583802 | Original www.douyin.com pages returned empty/inaccessible results. |
| Douyin 精选 7598765824836787449 | Original-page opens timed out. |
| Weibo 5336643977610168, 5333903910633893, 5331836205271150 | Primary captions and publishers were readable, but original video authorship was unclear. Excluded from the final pack in response to the request to avoid filling coverage with unclear reposts. |
| Weibo 5344050515545709 | Original returned 404; not promoted from discovery. |
| Jeju Dongmun leads including 5344050110792237 | Broad naming does not distinguish the project’s adjacent Dongmun canonical records; no guessed assignment. |
| Lemon8 heychaaim / 7476864727000433169 | Discovery indicated a Thai original with Japanese localization; excluded from Japanese-original coverage. |

Some Weibo scoped searches reported robots restrictions; accepted exact detail pages were nevertheless returned by normal primary-page opens and ordinary HTTP reads. Douyin full-page web opens returned original captions, bylines and dates; a separate ordinary HTTP check yielded a script-only challenge, which was not solved. No account login, cookie export, anti-bot workaround, authenticated API, media downloader or fabricated embed was used.

## Validation and ownership

- Required fields, all 6 canonical market IDs, 15 exact-post/source-ID identities, URL rules, publication dates, language basis, bilingual summaries, tag syntax, verified publisher/image metadata and gzip byte equality passed inline validation.
- Deduplication checked all **31** other root assets/data JSON files, including legacy URL forms, with **0 existing exact-post matches**.
- 13 accepted original preview URLs returned HTTP 200 and decoded in memory. Images were never written to disk.
- This task changes only `assets/data/social-expansion-asia.json`, its `.gz` sidecar, and this note. Loader, renderer and UI tests belong to the parent task.

## Final integration checks

- An isolated Node VM check ran the actual current `national-data`, `media-locale`, `market-media` and `market-archive` modules against this pack in **both Korean and English**. All **15 cards** and **13 verified previews** passed, including original URL preservation, source credit, the special article-preview label and absence of native-player/iframe injection.
- `python3 -B scripts/validate_market_sources.py` could not finish because the parallel task's `assets/data/social-expansion-x.json` was still absent. It stopped at that missing file before validating the combined set. No substitute file was created. The parent will rerun the combined checks once all platform packs arrive.
- Final JSON parsing, exact top-level shape, canonical market IDs, unique IDs/URLs, date/language/tag/translation fields and gzip byte equality passed. Browser rendering remains untested by this data task.

## Parent browser follow-up — 2026-10-28

All 7 note, 3 Lemon8 and 1 Huya previews loaded. Both Weibo image requests completed without decodable browser pixels (`naturalWidth = 0`), despite the earlier successful server HTTP checks. Their thumbnails were removed from display and their prior verified image evidence was retained under `previewAudit.serverVerifiedImage`. They retain credited original-post links, as do the two Douyin posts. No proxy, referrer spoofing or substitute image was introduced. The rendered pack therefore has 11 previews and 4 source-only cards.
