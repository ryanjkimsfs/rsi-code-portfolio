# MarketMesh: automatic YouTube and Naver News updates

Prepared 2026-11-18. Existing Python 3.12 server and vanilla JavaScript; no new dependencies, AI tokens, downloaded videos or article-body scraping.

## Activation

Real authentication and a live first import remain pending until the owner supplies credentials. A populated key field is not proof of a successful connection.

The private file is ~/.config/marketmesh/media.env (owner read/write, outside the website and Git). On another deployment, use MARKET_MEDIA_ENV_FILE with an absolute private path or process environment variables.

    YOUTUBE_API_KEY=
    NAVER_SEARCH_CLIENT_ID=
    NAVER_SEARCH_CLIENT_SECRET=
    MARKET_MEDIA_AUTO_SYNC=1
    MARKET_MEDIA_INTERVAL_SECONDS=3600
    MARKET_MEDIA_YOUTUBE_DAILY_LIMIT=80
    MARKET_MEDIA_NAVER_DAILY_LIMIT=2000

Never paste credentials into chat, email, HTML, JavaScript or a repository. Explicit process environment wins over the private file, which wins over the project .env. Blank private-file values intentionally disable matching project-file credentials. The running server checks configuration every 30 seconds and picks up new credentials.

## Owner setup

### YouTube

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/).
2. Create/select the dedicated MarketMesh project.
3. APIs & Services → Library: enable **YouTube Data API v3**.
4. Credentials → Create credentials → API key.
5. Restrict the key to YouTube Data API v3. These are server calls: use the deployment server's fixed public IP for application restrictions when available, rather than website-referrer restrictions.
6. Save the key as YOUTUBE_API_KEY. Public-video retrieval does not need OAuth, uploads or access to private videos.

[Official authentication instructions](https://developers.google.com/youtube/data/guides/authentication).

### Naver News

1. Sign in to [NAVER Developers](https://developers.naver.com/).
2. Application → Register application. Complete any required account verification/terms yourself.
3. Name: MarketMesh. Select **검색 / Search**.
4. Add the non-login WEB environment with the actual website URL. The development origin is http://127.0.0.1:8000; if rejected, use the actual deployed site when available, never an unrelated domain.
5. In Overview, obtain Client ID and Client Secret.
6. Save as NAVER_SEARCH_CLIENT_ID and NAVER_SEARCH_CLIENT_SECRET.

These are separate from the Naver Cloud Dynamic Map Client ID.

[Official registration](https://developers.naver.com/docs/common/openapiguide/appregister.md), [News API](https://developers.naver.com/docs/serviceapi/search/news/news.md).

## Operation

Run from the site directory:

    python3.12 server.py

The worker performs a bounded initial sweep, then runs hourly while the server is running. Sleeping or shut-down Macs do not collect updates. A continuously running deployment server is needed for 24-hour operation. No AI model or Codex automation is needed to run this application worker.

- Covers all canonical markets; unchecked Seoul records come first, then nationwide records. This is not a popularity ranking.
- Each run attempts up to 80 YouTube market searches and 150 news searches, within persistent daily budgets.
- YouTube: shared cap of 100 searches/day; at most 80 automatic and 20 interactive hashtag searches. Resets at midnight Pacific Time. Other applications in the provider project may also consume quota.
- Naver: default 2,000 automatic searches/day, reset at midnight Korea time, within the documented 25,000 Search API daily limit. Other search endpoints may share the provider allowance.
- Failed requests consume a reservation. Authentication/quota errors stop that provider and back off. Server restarts do not reset budgets or rotation progress.
- Existing automatic video details are rechecked in batches after one day. Deleted videos are removed; newly restricted ones are withheld.
- Metadata expires within 29 days. Reads exclude expired records even if the worker is stopped. The worker deletes expired records; it does not alter manually researched source files.
- Homepage feed is capped at 500 records per provider. Selecting a market fetches that market separately; the stable homepage rails are not remounted.
- New data appears on the next page load or market-detail load; videos do not move during playback.

## Publication rules

An explicit canonical market name in provider text is required. Duplicate names additionally require the province and district. No inferred shop identities, precise locations or famous-person labels are added.

YouTube requires public/embeddable status, a publication timestamp and defaultAudioLanguage metadata in ko/en/ja/zh. The badge identifies **creator-reported audio**, not independent listening/transcript verification. A Korean title never proves Korean speech. Missing metadata and region restrictions go to review; live/upcoming videos are withheld. New automatic videos enter the ordinary collection; manually verified celebrity visits keep their existing featured placement.

Naver cards use HTML-stripped Korean search title/description, the original HTTPS link or an actual HTTPS Naver article link, and the source hostname as publisher rather than a guessed newsroom. pubDate is the date supplied by Naver and may differ from original publication. Full articles, photographs and translations are not downloaded. Existing original-translation links remain.

Ambiguous records stay in a private review queue. One query retrieves the latest 25 video hits and 30 news hits. No claim is made to search every spelling, language or historical result. Broader discovery needs reviewed aliases, additional queries and quota.

## Status and diagnostics

These GET endpoints never call providers and never expose credentials:

- /api/market-media/status
- /api/market-media
- /api/market-media?marketId=CANONICAL_ID

Local commands:

    python3.12 media_sync.py
    python3.12 media_sync.py --run --market kr-1be3f72b4800c7b9 --provider youtube
    python3.12 media_sync.py --run --market kr-1be3f72b4800c7b9 --provider naver
    python3.12 media_sync.py --review

Run the two market commands only after credentials are configured; they spend real quota. not_configured means missing keys; awaiting_first_sync means unvalidated credentials; ok means an actual request succeeded, not that every market has coverage. Other safe statuses include auth_required, quota_exceeded, budget_exhausted, rate_limited, unavailable and worker_error.

Private state uses .runtime/media.sqlite3 or MARKET_MEDIA_DB. Static HTTP serving rejects it, env files and source code. Transaction leases prevent concurrent worker/CLI sweeps. Requests use fixed official HTTPS endpoints, refuse redirects, validate TLS and bound response size. Credentials go in headers, not URLs or logs.

## Checks

Use temporary databases and stub provider calls. Browser checks intercept all public API writes. Process-spawned tests must set MARKET_MEDIA_AUTO_SYNC=0, media credentials to empty strings, and MARKET_MEDIA_DB to a temporary path.

## References

- [YouTube search.list](https://developers.google.com/youtube/data/reference/rest/v3/search/list)
- [YouTube video resource and audio language](https://developers.google.com/youtube/data/reference/rest/v3/videos)
- [Quota and extension audits](https://developers.google.com/youtube/data/guides/quota_and_compliance_audits)
- [YouTube storage/refresh policy](https://developers.google.com/youtube/terms/developer-policies/)
- [Google key header guidance](https://docs.cloud.google.com/docs/authentication/api-keys-best-practices)
- [Naver News API](https://developers.naver.com/docs/serviceapi/search/news/news.md)
