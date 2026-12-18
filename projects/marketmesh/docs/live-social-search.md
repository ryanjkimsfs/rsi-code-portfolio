# Live hashtag search

Verified 2026-10-28. Backend ownership: `server.py`, `social_search.py`, additions to `.env.example`, `scripts/test_social_search.py`, and this document. The frontend and stored market recommendations are maintained separately. Engagement handlers and their database logic are unchanged.

## What works without API access

Mastodon's documented public hashtag timeline on **mastodon.social** is enabled by default. Ordinary HTTPS GETs returned HTTP 200 without cookies, login or tokens. The Python connector also succeeded with certificate verification enabled. After the conservative Korea-market and language filters, observed `#traditionalmarket/en` and `#전통시장/ko` requests both returned **zero eligible results** (18 and 7 raw posts examined respectively). This is a working live fetch with honest empty results, not a promise of populated cards. Counts and availability can change.

A subsequent end-to-end HTTP check of **`#gwangjangmarket/en` returned four eligible API posts**, all with explicit Gwangjang Market text, while `#망원시장/ko` returned an empty upstream batch. This confirms relevant source cards still pass the filter. Observed original links: [rovingsun](https://mastodon.social/@rovingsun/113099376922054768), [citytravellereurope, post 1](https://mastodon.social/@citytravellereurope/112371007863368294), [citytravellereurope, post 2](https://mastodon.social/@citytravellereurope/112326066614320031), [koreapro](https://federated.press/@koreapro/111548460098348974). These are attributed public posts, not independently verified personal visits or nearby locations. The HTTP check used a temporary isolated database and confirmed engagement counts remained unchanged.

This is the public timeline known to that instance, including federated posts. It is not a complete search of Mastodon, Korea, or the selected market area. Hashtags can match other countries; such results are excluded unless their text also supplies clear Korean-market context. All live results have `marketId: null` and unknown location. Authors receive source credit without a claim that they personally visited a market.

The documented Bluesky public search URL returned HTTP **403** during verification. It stays external-only. No alternate casing, proxy, alternate host retry or authentication bypass is attempted. Other unconfigured/restricted outlets also provide external search links, never invented posts.

## Frontend contract

Explicit-submit endpoint:

```text
GET /api/social-search?tag=전통시장&language=ko&platform=all
GET /api/social-search/config
```

Use `URLSearchParams` to encode query values. One `tag` is required; `language` defaults to `ko`, `platform` to `all`. Accepted languages: `ko`, `en`, `ja`, `zh`. Supported platform selectors: `all`, `mastodon`, `youtube`, `x`, `instagram`, `tiktok`, `douyin`, `bluesky`, `xiaohongshu`, `bilibili`, `weibo`, `lemon8`, `note`, `huya`.

Tags are NFKC-normalized, trimmed, and may have one leading `#`. They must contain 1–100 Unicode codepoints, including at least one letter or number. Allowed categories are L/N/M/So/Sk, underscore and ZWJ. Examples include `travelkorea🇰🇷`, `busan🇰🇷` and `전통시장`. Spaces, controls, URL punctuation and search operators are rejected. Queries are limited to 2,048 encoded characters; duplicate or unknown parameters are rejected. The backend and frontend must both require a letter/number (emoji-only strings are invalid).

Successful HTTP 200 response:

```typescript
{
  version: 1,
  tag: string, language: 'ko' | 'en' | 'ja' | 'zh', platform: string,
  checkedAt: string, cached: boolean,
  results: Array<{
    id: string, platform: string, url: string,
    title: string, text: string, author: string, authorURL: string,
    thumbnail: string | null, publishedAt: string | null, checkedAt: string,
    language: string,
    languageBasis: 'post-text' | 'caption-only' | 'creator-description',
    languageEvidence: string,
    playbackLanguage: string | null, playbackLanguageVerified: false,
    recommendationScope: 'written-post' | 'declared-audio',
    eligibilityScope: 'korean-market-context', relevanceEvidence: string,
    languageVerification: 'provider-language-with-script-sanity' | 'publisher-audio-metadata',
    marketId: null, location: {status: 'unknown', evidence: null},
    mediaType: 'text' | 'image' | 'video' | 'gifv' | 'audio' | 'unknown',
    source: 'live-api', sourceInstance?: 'mastodon.social', videoId?: string
  }>,
  providers: Array<{
    platform: string, status: string, configured: boolean,
    mode: 'public-api' | 'credentialed-api' | 'external-only',
    searchURL: string | null, message: string,
    count: number, examined: number, excluded: number,
    docsURL: string | null, requiredEnv: string[]
  }>
}
```

`results` always contains actual normalized API posts. `count` is the returned qualifying count; `examined` is the bounded fetched batch; `excluded` includes language, relevance, privacy, malformed-data, hashtag and duplicate exclusions. None is a popularity metric or platform-wide total. `checkedAt` on cached responses remains the original fetch time. `cached` means a process-memory cache hit, not a new upstream fetch. Lemon8's proposed `/search` URL returned 404, so its `searchURL` is null rather than an invented search destination. Huya's outbound search page returned HTTP 200; this establishes navigation only, not a supported search API.

Provider status meanings:

| Status | Meaning |
| --- | --- |
| `ok` | At least one eligible API result |
| `empty` | The fetched batch contains no eligible result; search is not exhaustive |
| `not_configured` | Missing server credential, or public connector disabled |
| `external_only` | No live connector for this provider; use `searchURL` |
| `auth_required` | Upstream HTTP 401/403; access denied, possibly authorization or quota restrictions |
| `rate_limited` | Upstream HTTP 429 |
| `budget_exhausted` | Local per-provider minute/day budget exhausted |
| `timeout`, `tls_error`, `unavailable` | Failed fetch; no synthetic replacement results |
| `busy` | Both live-search slots occupied |

Provider failures normally return HTTP 200 with their individual statuses, allowing another provider to succeed. HTTP 400 returns `{error:{code:'invalid_query',message:string}}`; HTTP 429 returns the same error shape with `retryAfter:60`. HTTP 403 rejects browser cross-site fetches. HTTP 503 returns the usual result/provider envelope with `busy` for runnable providers. No upstream exception bodies are exposed.

`GET /api/social-search/config` performs **no network request**. It returns `version`, `languages`, `platforms`, `providers`, `cacheTTLSeconds`, `locationPolicy:'unknown'`, `eligibilityScope:'korean-market-context'`, and `playbackLanguageVerified:false`. Provider entries use the same shape, with `searchURL:null` and `status:'ready'` for configured connectors. `configured` means configuration is present, not that access was successfully authenticated. It does not reveal credentials or the environment. Credentials are captured at server start; restart after changing `.env`.

## Language, preview and location evidence

Every connector also passes the same conservative **Korea-market relevance gate**. Text must name a distinctive Korean market (for example Gwangjang Market / 광장시장 / 广藏市场), or contain a Korean place reference plus a market term and visit/vendor/food/photo context. Ambiguous 東門/Dongmun alone does not qualify. URL paths and the requested generic hashtag do not supply market-visit evidence; financial/marketing language is excluded from the generic-context path. Matching never assigns a location or canonical market ID. `eligibilityScope` and `relevanceEvidence` explain the textual match.

Mastodon's language field is a declaration, not independent verification. Written-post matches also undergo a **script sanity veto** after URL/hashtag removal. English rejects substantial Hangul/Han/Kana and conspicuous Vietnamese diacritics; Korean requires substantial Hangul, Japanese requires Kana, and Chinese requires Han without substantial Korean/Japanese script. Very short or hashtag-only text is excluded. This deliberately loses some legitimate short, bilingual or romanized captions. The check is not a complete language detector: metadata plus sanity checks cannot guarantee language correctness, particularly between languages sharing Latin script. Publisher-declared YouTube audio is treated separately from caption script.

- **Mastodon:** require exact `Status.language == requested language`, an exact normalized `tags[].name` match, public visibility and a valid original source/account URL. Missing language, regional variants such as `ko-KR`, sensitive/content-warning posts, reblogs, and explicit account `noindex:true` are excluded. The language field describes the post, not its audio. HTML content is reduced to plain text. Media posts use `caption-only`.
- **X:** query the exact hashtag plus `lang:<requested>` and exclude retweets, then independently check the returned `Post.lang` and exact hashtag in text. Require an attributed author. This is provider-detected text language; attachments are caption-only with unknown playback language.
- **YouTube:** query `search.list`, then retrieve `videos.list(part=snippet)` for matching IDs. `relevanceLanguage` alone is never accepted as evidence. Require an exact hashtag in the title/description and either matching `defaultAudioLanguage` or `defaultLanguage`. Regional language codes map to their base language. Audio metadata sets `recommendationScope:'declared-audio'`; title/description metadata alone is caption-only. Even declared audio is **not independently verified playback**.

No language is inferred from a hashtag, geography, alphabet, username, query preference, or translated UI. `playbackLanguageVerified` is always false. Do not mix these cards into the independently verified market/nearby recommendation pool or label them “verified spoken language.” Display `languageEvidence`/`languageBasis` when explaining matching. All results remain external source links; no players are injected.

Thumbnails are optional original API preview URLs, restricted to `files.mastodon.social` or `i.ytimg.com`. Their pixels are not downloaded, rehosted or independently verified by this endpoint. Unsupported preview hosts and missing previews yield null. Always escape returned text; never insert it as HTML. Use `rel="noopener noreferrer"` on outbound links and hide broken preview images. Search links may require a platform login/app; they are not fetched-result evidence. Some platforms may interpret or restrict emoji hashtags differently.

## Official access research and credentials

| Provider | Implemented access and requirements |
| --- | --- |
| Mastodon | **Live, no key.** Public `GET https://mastodon.social/api/v1/timelines/tag/{tag}?limit=20`. An instance can disable public preview and require an app token with `read:statuses`; this implementation reports the denial instead of obtaining tokens. [Official hashtag timeline](https://docs.joinmastodon.org/methods/timelines/#tag), [Status fields](https://docs.joinmastodon.org/entities/Status/). |
| YouTube | **Connector prepared, no credential available for an authenticated live test.** Set only `YOUTUBE_API_KEY` for a Google Cloud project with YouTube Data API v3 enabled. Restrict the key to that API and suitable server IPs; it is not a browser key. Public read searches do not require a channel OAuth login. This connector makes one search request and up to one video-detail request. [Setup](https://developers.google.com/youtube/data/getting-started), [search.list and language preference](https://developers.google.com/youtube/data/reference/rest/v3/search/list), [video language metadata](https://developers.google.com/youtube/data/reference/rest/v3/videos). |
| X | **Connector prepared, no credential available for an authenticated live test.** Set `X_BEARER_TOKEN` from a developer app entitled to read recent search. Uses `GET https://api.x.com/2/tweets/search/recent` with the bearer only in the Authorization header. Access requires the appropriate developer access/credits; current official documentation describes pay-per-use billing. Setting a bearer is not proof of entitlement. [Endpoint/authentication](https://docs.x.com/x-api/posts/search-recent-posts), [current billing](https://docs.x.com/x-api/getting-started/pricing). |
| Instagram | **External-only.** The relevant official route is the Instagram API with Facebook Login hashtag-search product, rather than unauthenticated web scraping. Meta's current guide and hashtag reference both returned HTTP 429 during this research; current professional-account eligibility, review/scopes, token type, account ID and tag limits could not be fully reverified from the original pages. No speculative connector or Instagram environment variables were added. Reverify these requirements with an approved professional app before implementation. [Official guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search/), [official reference](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-hashtag-search). |
| TikTok | **External-only.** Display API exposes an authorized creator's profile/videos using user authorization and `video.list`/`user.info.basic`; it does not offer arbitrary public hashtag search. Research API requires approved research access; its current FAQ explicitly excludes creators, advertisers and commercial users. No research credentials are requested for this storefront. [Display API](https://developers.tiktok.com/docs/en/display-api-overview), [Research FAQ](https://developers.tiktok.com/docs/en/research-api-faq). |
| Douyin | **External-only.** The official `GET /dy_open_api/v1/search/video/` exists, but requires the `aweme.dy.video_search` scope / vertical-search permission, a client token from `/oauth/client_token/`, and required `device_id`, `keyword` and `count`. An approved application's client credentials and legitimate device identifier would be needed; none is present and no device identity is invented. This permissioned API is not a key-free workaround. [Official video search](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/openapi/douyin-search-capability/aweme-dy-video-search). |
| Bluesky | **External-only after observed HTTP 403.** Official docs describe many public AppView reads on `public.api.bsky.app`; they do not guarantee anonymous access to every endpoint. The normally cased `app.bsky.feed.searchPosts` request was denied. No blocked endpoint workaround is used. [Official host/auth guide](https://bsky.network/docs/api-directory/), [HTTP reference](https://endpoints.bsky.app/). |
| RED, Bilibili, Weibo, Lemon8, note, Huya | **External-only.** No supported credential-free hashtag API was established in this task. Platform-owned search links are navigation aids and do not claim fetched posts or verified language. |

Only selected credential **presence**, never values, was inspected. YouTube/X/Instagram/TikTok/Douyin credential presence checks were negative. Optional secrets belong only in the server environment or ignored `.env`, never in frontend scripts or user requests. The server necessarily sends YouTube's key in Google's documented server-to-server query; that URL is never included in a response or local request log.

## Bounds and failure behavior

- Fixed HTTPS API origins; no caller-supplied host or API URL. Upstream redirects are rejected. No cookies, login session extraction, browser scraping or media download.
- Certificate verification is mandatory. On macOS, `/etc/ssl/cert.pem` supplements Python's default trust store unless `SSL_CERT_FILE` explicitly selects an operator trust bundle. No `CERT_NONE` or unverified context exists. Invalid CA configuration fails honestly.
- Four-second socket timeout, 12-second aggregate deadline checked before requests and between read chunks, with a possible final socket-operation overrun of up to four seconds. Bodies are limited to 1 MiB; non-JSON and malformed responses fail closed. No automatic retries or pagination.
- Two concurrent search jobs. Each provider fetches at most 20 candidates (X: 10); at most 50 normalized results across the three live connectors. No network access for external-only providers.
- 128-entry LRU response cache, 120-second normal TTL, 30-second error TTL. Per-provider fetch failures additionally impose a 60-second cooldown across different tags. Cached results can briefly contain a subsequently removed post; cache is process-only and not saved.
- 30 requests per client address per monotonic minute, at most 1,024 client identifiers in memory. Addresses are keyed with process-random HMAC, not retained as raw strings. Forwarded-IP headers are ignored. A reverse proxy therefore shares a client allowance unless deployment adds a separately trusted edge limiter.
- Each live provider permits at most 10 uncached searches per minute. Default daily search budgets: 50 per keyed provider, 300 for Mastodon. Configure `SOCIAL_SEARCH_KEYED_DAILY_LIMIT` / `SOCIAL_SEARCH_PUBLIC_DAILY_LIMIT`; values clamp to 0–1,000 and zero stops calls. One YouTube search can make two API calls. Budgets use monotonic 24-hour buckets, reset on process restart, and are not a billing guarantee; use provider-side quotas/spending controls for deployment.
- `SOCIAL_SEARCH_MASTODON=0` disables public fetches. API responses use `Cache-Control: no-store`; endpoint request logs omit the query. No API key, token, arbitrary provider body, popularity statistic or random market assignment reaches the response.

## Validation

Run from the project directory:

```sh
python3 -B scripts/test_social_search.py
python3 -B scripts/test_map_server.py
```

The first suite covers normalization/emoji tags, invalid inputs and query injection, exact language/hashtag checks, attribution, caption/audio separation, source URL safety, missing configuration, sanitized failures, TLS errors, body/time bounds, redirect rejection, cache isolation/expiry/size, request budgets, bounded concurrency, cross-site rejection and the HTTP contract. HTTP tests use an isolated temporary SQLite database and mocked upstream providers. They verify that search leaves engagement counts unchanged; no view or like mutations are issued. The existing map/static-server regression suite is also run.

The social-search suite has **30 passing tests** and the map/static-server suite has **9 passing tests**. Four bounded excerpts of the actual `#traditionalmarket/en` false positives are regression fixtures: two Vietnamese posts declared English, a Portuguese market promotion, and generic marketing spam. All are excluded. A Korean-market photo fixture is retained with source attribution, caption-only language evidence and unknown location. The three previously language-only Korean candidates also fail relevance: election coverage without an accepted visit context, a generic payment complaint with no place, and a market photo without a Korean location reference. Their language metadata alone is insufficient.

Real upstream API checks were read-only public Mastodon requests and the denied anonymous Bluesky request. Two platform search-page navigation URLs were also checked; these were not used as API result sources. Live YouTube/X calls could not be tested without credentials. No real engagement database was used.
