# Four-language consumer UI

The shared site language is exactly `ko`, `en`, `zh`, or `ja`. The header uses a native, labelled select with the names 한국어, English, 中文, 日本語. Chinese UI copy uses Simplified Chinese; source material retains its original script. The choice is stored under `mm.v1.lang`, updates `<html lang>`, and reloads the current URL so existing page modules that capture language at startup stay consistent. Unsupported saved values default to Korean. Browser storage restrictions can prevent persistence.

The selector has an explicit localized accessible name, visible keyboard focus, and a 44px touch target. At widths up to 600px cart access moves to the mobile menu to leave room for the selector. Header/footer use the supplied transparent `assets/img/brand/marketmesh-wordmark.png` with intrinsic dimensions 2172 × 724; brand sizing remains in the parent-owned styles.

## Shared API

- `MM.i18n.lang`: selected site language.
- `MM.i18n.languages`: frozen map containing the four supported codes and endonyms.
- `MM.i18n.set(code)`: rejects unsupported codes, stores a changed choice, removes the obsolete independent media-language preference, emits `mm:language-change` with `{language}`, and reloads. Returns false for an invalid or unchanged choice.
- `MM.i18n.text(ko, en, locale?)`: translates explicit UI strings. Existing two-argument calls work unchanged. Optional `locale` supports explicit region-label/search use. Japanese/Chinese entries live in `UI_TRANSLATIONS` in `core.js` as `English phrase: [Japanese, Chinese]`. Leading/trailing whitespace is retained for existing composed labels. Unknown new UI phrases return English and appear in `MM.i18n.missing()` for coverage checks; this never grants a media-language match. The consumer modules covered by the test have no unmapped phrases.
- `MM.t(key)` / `MM.i18n.t(key)`: existing keyed API, now uses the same phrase dictionary.
- `MM.pick(value)` / `MM.i18n.pick(value)`: uses a supplied locale value. Shared category names use the UI dictionary; other names keep supplied Korean/English values when a verified translation is absent. It does not invent business names or addresses.
- `MM.i18n.present(item, field)` / `MM.mediaLocale.present(item, field)`: first uses an explicit `translations[siteLanguage][field]`. Summaries require this translation or an explicit matching `summaryLanguage`; otherwise return `''`. Do not append an unrelated-language `item.context` fallback in a consumer.

For Japanese/Chinese titles, `present` uses supplied `originalTitle`, `originalCaption`/`caption`, or `captionEvidence.excerpt` only when `item.language` matches the selection. Existing source-native titles can also be retained when backed by `languageEvidence` or `matchEvidence`, not marked editorial, and without conflicting Korean script. Script checks only reject editorial titles in another language; they never establish source language. Otherwise the title is a localized generic label plus the exact publisher/author credit. There is no heuristic title translation. Explicit per-record translations can replace the generic label later.

`MM.ui.applyI18n(root)` updates only marked `[data-i18n]`, `[data-i18n-ph]`, and `[data-ko][data-en]` UI nodes. There is no document-wide text replacement or mutation observer. Creator names, original titles/captions, hashtags, addresses, links, and credits are not dictionary inputs automatically. Source-derived product/name content without a supplied translation remains original. Generic official goods labels have dictionary entries for the parent's explicit `goodsText` mapping.

The dictionary is synchronous within `core.js` so every existing vanilla script can use it immediately without HTML loader changes, network translation requests, or a framework. `localization.css` is mounted once by the shared shell. Current dictionary: 588 Japanese/Chinese phrase pairs, including parent-owned directory/media/archive controls, source cards and empty states.

## Media language contract

`MM.mediaLocale.language()` always returns `MM.i18n.lang`; stored `media-language` overrides are ignored. The media controls show the current site language and retain only the opt-in no-narration-walk checkbox. Changing that checkbox still emits `mm:media-language-change`.

`MM.mediaLocale.matches(item)` retains the audiovisual gate: nonempty `languageEvidence`, exact selected language, and one of `transcript`, `creator-description`, `on-screen`, `subtitles`. A verified `silent-walkthrough` marked `languageNeutral: true` is allowed only when the existing walkthrough preference is enabled. Caption-only evidence never enables playback. Existing source records and video-language evidence were not modified.

`MM.mediaLocale.matchesWritten(item)`:

1. Requires an explicit exact `item.language` matching one of the four site languages. Unknown, absent and mismatched languages fail; translations do not establish source language.
2. For articles/guides, accepts nonempty `languageEvidence` or `matchEvidence`, or verified original-page access (`original-page`, `original-page-metadata`, `original-page-readable`, `verified`). This supports existing Japanese/Chinese original articles whose source language predates the video evidence schema.
3. For social posts, requires nonempty `languageEvidence` and a basis of `caption-only`, `post-text`, `article-text`, `transcript`, `creator-description`, `on-screen`, or `subtitles`. Playable posts therefore remain in the social rail. A market match alone is insufficient for social language.
4. No-narration walks do not become written-language matches. There is no cross-language fallback when a filtered list is empty.

## File ownership and visible metadata

Changed JavaScript: `core.js`, `media-locale.js`, `national-data.js`, `national-map.js`, `national-market.js`, `market-profiles.js`, `shop-discovery.js`, `shop-detail.js`, `market-map.js`, `market-photos.js`, `market-pins.js`, `media-rail.js`, `public-engagement.js`. `nearby-markets.js` was inspected but needed no changes. Added `assets/css/localization.css`, this document and the two dedicated checks below.

No edits to parent-owned `index.html`, `national-directory.js`, `market-media.js`, `market-archive.js`, or `social-search.js`. The first four were read to cover their UI phrases. Social search supplies its own four-language copy. No source data or original media assets were changed by this locale task.

Vendor cards and market provenance no longer display source-check timestamps. Shop counts read `개 가게`; the map loading state reads `가게 불러오는 중…`. Historical `sourceYear`, actual `asOf`, registration-year caveats, original links and source credits remain. Related history/voucher check-date decorations were also removed. The older demo/merchant workflows were not rewritten; this pass covers the current consumer discovery, map, market and shop pages and their shared shell.

## Checks

- `node scripts/check_localization.cjs`: four-language allowlist/persistence, storage failure tolerance, complete static UI dictionary coverage, exact source-language matching, legacy article evidence, caption/playback separation, source titles/captions, original business names and historical dates.
- `node scripts/check_localization_browser.cjs`: existing Playwright and Chrome, local server at `LOCALIZATION_TEST_URL` (default `http://127.0.0.1:8000`). Tests exact accessible selector names, selected language across reloads/pages, Japanese/Chinese labels, no independent media selector, keyboard focus, 320/390/768/1024/1440px headers, and runtime errors. API requests are intercepted; the test does not record real views/likes or request external resources.
- Also passed: `check_media_selection.cjs`, `check_market_visits.cjs`, `check_market_map.cjs`, `check_market_photos.cjs`, `check_onnuri_loader.cjs`, and desktop/mobile `check_map_browser.cjs`; syntax checks on all 13 edited JS modules and scoped whitespace checks.
- Parent integration updated the older source-check assertion and source-pack inventory expectations. `check_shop_actions.cjs` and `check_shop_directory.cjs` now cover the requested metadata removal and complete loaded source inventory. Live desktop/mobile checks were also performed through the in-app browser with an isolated engagement database.

No automated test establishes fluency of every supplied source text or source-language claim; the locale layer preserves existing evidence. Original addresses, business names and unlocalized research prose can remain in the source language. Browser fixture tests check UI and filtering rather than live platform playback or CDN availability.
