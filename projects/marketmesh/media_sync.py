"""Official API ingestion for market media. No scraping, downloaded media or AI calls.

YouTube: developers.google.com/youtube/data/reference/rest/v3/search/list
Naver: developers.naver.com/docs/serviceapi/search/news/news.md
Stored API metadata expires within 29 days; public reads never call providers.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sqlite3
import threading
import time
import unicodedata
import urllib.error
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from zoneinfo import ZoneInfo

from social_search import NoRedirect, ProviderError, plain, safe_url, tls_context

ROOT = Path(__file__).resolve().parent
ENDPOINTS = {
    "youtube_search": "https://www.googleapis.com/youtube/v3/search",
    "youtube_videos": "https://www.googleapis.com/youtube/v3/videos",
    "naver": "https://openapi.naver.com/v1/search/news.json",
}
LANGUAGES = {"ko", "en", "ja", "zh"}
DAY = 86400
RETENTION = 29 * DAY


def stamp(value):
    return datetime.fromtimestamp(value, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def normalized(value):
    return re.sub(r"\W", "", unicodedata.normalize("NFKC", str(value or "")).casefold())


def publication(value, now):
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, AttributeError, TypeError):
        try:
            dt = parsedate_to_datetime(value)
        except (ValueError, TypeError, AttributeError):
            return None
    if not dt.tzinfo or not 0 < dt.timestamp() <= now + 300:
        return None
    return stamp(dt.timestamp())


def read_settings(root=ROOT, environ=None):
    """Explicit environment wins; private file overrides project .env, including blanks."""
    env = dict(os.environ if environ is None else environ)
    values = {}
    private = Path(env.get("MARKET_MEDIA_ENV_FILE", str(Path.home() / ".config/marketmesh/media.env"))).expanduser()
    for path in (root / ".env", private):
        try:
            for line in path.read_text(encoding="utf-8").splitlines():
                key, sep, value = line.strip().partition("=")
                if sep and re.fullmatch(r"[A-Z][A-Z0-9_]*", key.strip()):
                    values[key.strip()] = value.strip().strip("'\"")
        except (FileNotFoundError, PermissionError):
            pass
    values.update(env)
    return values


def integer(settings, key, default, maximum):
    try:
        return max(0, min(maximum, int(settings.get(key, default))))
    except (TypeError, ValueError):
        return default


def api_fetch(endpoint, params, headers):
    if endpoint not in ENDPOINTS.values():
        raise ProviderError("invalid_endpoint")
    request = urllib.request.Request(endpoint + "?" + urlencode(params), headers={
        "Accept": "application/json", "User-Agent": "MarketMesh-media/1.0", **headers})
    try:
        opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=tls_context()))
        with opener.open(request, timeout=12) as response:
            if response.headers.get_content_type() != "application/json":
                raise ProviderError("invalid_response")
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise ProviderError("invalid_response")
            value = json.loads(raw)
            if not isinstance(value, dict) or not isinstance(value.get("items"), list):
                raise ProviderError("invalid_response")
            return value
    except urllib.error.HTTPError as error:
        code = error.code
        # Only inspect a bounded error reason. Never retain/print upstream bodies or keys.
        reason = ""
        try:
            body = json.loads(error.read(8192))
            reason = (body.get("error", {}).get("errors") or [{}])[0].get("reason", "")
        except (ValueError, AttributeError, TypeError, IndexError):
            pass
        finally:
            error.close()
        raise ProviderError("quota_exceeded" if reason in {"quotaExceeded", "dailyLimitExceeded"} else
                            "auth_required" if code in (401, 403) else
                            "rate_limited" if code == 429 else "unavailable") from None
    except (ValueError, OSError):
        raise ProviderError("unavailable") from None


class MediaSync:
    def __init__(self, root=ROOT, settings=None, fetch=api_fetch, clock=time.time, markets=None):
        self.root = Path(root)
        self.settings_source = settings or (lambda: read_settings(self.root))
        self.fetch, self.clock = fetch, clock
        self.settings = dict(self.settings_source())
        self.db = Path(self.settings.get("MARKET_MEDIA_DB", str(self.root / ".runtime/media.sqlite3")))
        if not self.db.is_absolute():
            self.db = self.root / self.db
        self.db.parent.mkdir(parents=True, exist_ok=True)
        # Same-machine state is private and never served by the static allowlist.
        if not self.db.exists():
            fd = os.open(self.db, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            os.close(fd)
        if markets is None:
            markets = []
            for name in ("markets", "market-extras"):
                markets += json.loads((self.root / f"assets/data/{name}.json").read_text())["markets"]
        self.markets = {m["id"]: m for m in markets}
        self.names = {}
        for market in markets:
            self.names.setdefault(normalized(market["name"]), []).append(market["id"])
        self.stopping = threading.Event()
        self.run_lock = threading.Lock()
        self.thread = None
        self.next_run = 0
        self.last_credentials = self.credentials()
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS media (
                  provider TEXT, market_id TEXT, item_key TEXT, payload TEXT NOT NULL,
                  state TEXT NOT NULL, reason TEXT NOT NULL, checked REAL NOT NULL,
                  expires REAL NOT NULL, PRIMARY KEY(provider,market_id,item_key));
                CREATE INDEX IF NOT EXISTS media_state ON media(state,expires);
                CREATE TABLE IF NOT EXISTS progress (
                  provider TEXT, market_id TEXT, checked REAL NOT NULL,
                  next_due REAL NOT NULL, status TEXT NOT NULL,
                  PRIMARY KEY(provider,market_id));
                CREATE TABLE IF NOT EXISTS budgets (
                  provider TEXT, day TEXT, scope TEXT, used INTEGER NOT NULL,
                  PRIMARY KEY(provider,day,scope));
                CREATE TABLE IF NOT EXISTS provider_state (
                  provider TEXT PRIMARY KEY, status TEXT, retry_after REAL, checked REAL);
                CREATE TABLE IF NOT EXISTS leases (
                  name TEXT PRIMARY KEY, owner TEXT, until REAL);
            """)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.db, timeout=15)
        db.row_factory = sqlite3.Row
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def credentials(self):
        return (self.settings.get("YOUTUBE_API_KEY", "").strip(),
                self.settings.get("NAVER_SEARCH_CLIENT_ID", "").strip(),
                self.settings.get("NAVER_SEARCH_CLIENT_SECRET", "").strip())

    def configured(self, provider):
        yt, client, secret = self.credentials()
        return bool(yt) if provider == "youtube" else bool(client and secret)

    def refresh_settings(self):
        self.settings = dict(self.settings_source())
        current = self.credentials()
        if current != self.last_credentials:
            with self.connect() as db:
                db.execute("DELETE FROM provider_state")
            self.last_credentials = current
            self.next_run = 0
            return True
        return False

    def reserve(self, provider, scope="auto"):
        """Persistent calendar-day budget shared by worker and interactive YouTube."""
        zone = "America/Los_Angeles" if provider == "youtube" else "Asia/Seoul"
        day = datetime.fromtimestamp(self.clock(), ZoneInfo(zone)).date().isoformat()
        auto_limit = integer(self.settings, "MARKET_MEDIA_YOUTUBE_DAILY_LIMIT" if provider == "youtube"
                             else "MARKET_MEDIA_NAVER_DAILY_LIMIT", 80 if provider == "youtube" else 2000,
                             100 if provider == "youtube" else 25000)
        scope_limit = auto_limit if scope == "auto" else 20
        total_limit = 100 if provider == "youtube" else 25000
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            rows = db.execute("SELECT scope,used FROM budgets WHERE provider=? AND day=?", (provider, day)).fetchall()
            if sum(r["used"] for r in rows) >= total_limit or sum(r["used"] for r in rows if r["scope"] == scope) >= scope_limit:
                return False
            db.execute("INSERT INTO budgets VALUES(?,?,?,1) ON CONFLICT(provider,day,scope) DO UPDATE SET used=used+1",
                       (provider, day, scope))
        return True

    def match(self, market, text):
        # Only exact canonical names; spelling variants need a reviewed alias first.
        name = market["name"]
        pattern = r"(?<![가-힣A-Za-z0-9])" + r"\s*".join(re.escape(c) for c in name if not c.isspace())
        if len(normalized(name)) < 4 or not re.search(pattern, unicodedata.normalize("NFKC", text), re.I):
            return "market_name_unconfirmed"
        if len(self.names[normalized(name)]) > 1:
            province = re.sub(r"(특별자치도|특별자치시|특별시|광역시|도)$", "", market.get("province", ""))
            district = market.get("district", "")
            if not province or not district or not all(normalized(part) in normalized(text) for part in (province, district)):
                return "ambiguous_market"
        return ""

    def candidate(self, provider, market, raw):
        now = self.clock()
        snippet = raw.get("snippet", {}) if provider == "youtube" else raw
        if not isinstance(snippet, dict):
            return None
        title = plain(snippet.get("title"), 400)
        description = plain(snippet.get("description"), 2000)
        reason = self.match(market, title + " " + description)
        if not title:
            reason = reason or "title_unconfirmed"
        date = publication(snippet.get("publishedAt") if provider == "youtube" else raw.get("pubDate"), now)
        if not date:
            reason = reason or "publication_unconfirmed"
        payload = {"marketId": market["id"], "provider": provider, "title": title,
                   "publishedAt": date, "checkedAt": stamp(now)[:10], "fetchedAt": stamp(now),
                   "expiresAt": stamp(now + RETENTION),
                   "matchEvidence": f"Exact canonical name in provider title/description: {market['name']}; "
                                    f"catalogue location {market.get('province','')} {market.get('district','')}.",
                   "sourceAccess": "search-index-only"}
        if provider == "youtube":
            video_id = raw.get("id", "")
            if not isinstance(video_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
                return None
            source = "https://www.youtube.com/watch?v=" + video_id
            language = str(snippet.get("defaultAudioLanguage", "")).split("-")[0].lower()
            status = raw.get("status", {})
            if not isinstance(status, dict):
                status = {}
            if language not in LANGUAGES:
                reason = reason or "audio_language_unconfirmed"
            if status.get("privacyStatus") != "public" or status.get("embeddable") is not True:
                reason = "not_embeddable"
            details = raw.get("contentDetails")
            if not isinstance(details, dict) or details.get("regionRestriction") or snippet.get("liveBroadcastContent") in {"live", "upcoming"}:
                reason = reason or "playback_restricted"
            payload.update(id="auto-youtube-" + video_id, platform="youtube", videoId=video_id,
                           source=source, author=plain(snippet.get("channelTitle"), 160),
                           originalChannelId=plain(snippet.get("channelId"), 80),
                           language=language, languageBasis="creator-audio-metadata",
                           languageEvidence="Creator-reported default audio language in YouTube videos.list: "
                                            + str(snippet.get("defaultAudioLanguage", ""))[:30],
                           embedStatus="available-at-check", sourceAccess="api-metadata",
                           embedEvidence="YouTube videos.list reports public privacyStatus and embeddable=true.")
            key = video_id
        else:
            source = safe_url(raw.get("originallink")) or safe_url(raw.get("link"), {"n.news.naver.com", "news.naver.com"})
            if not source:
                return None
            # Script evidence applies only to written search text, never video audio.
            if not re.search(r"[가-힣]{2}", title) or len(re.findall(r"[가-힣]", title + description)) < 8:
                reason = reason or "article_language_unconfirmed"
            key = hashlib.sha256(source.encode()).hexdigest()[:24]
            payload.update(id="auto-naver-" + key, kind="article", url=source,
                           publisher=urlsplit(source).hostname, context=description[:300],
                           summary=description[:300], summaryLanguage="ko",
                           language="ko", languageBasis="article-text",
                           languageEvidence="Hangul in the Naver News API title and description; full article not retrieved.",
                           publishedAtBasis="naver-news-pubDate")
        return key, payload, reason

    def save(self, provider, market, raws):
        accepted = pending = 0
        with self.connect() as db:
            for raw in raws:
                if not isinstance(raw, dict):
                    continue
                candidate = self.candidate(provider, market, raw)
                if not candidate:
                    continue
                key, payload, reason = candidate
                state = "review" if reason else "published"
                accepted += not bool(reason)
                pending += bool(reason)
                db.execute("INSERT INTO media VALUES(?,?,?,?,?,?,?,?) "
                           "ON CONFLICT(provider,market_id,item_key) DO UPDATE SET "
                           "payload=excluded.payload,state=excluded.state,reason=excluded.reason,"
                           "checked=excluded.checked,expires=excluded.expires",
                           (provider, market["id"], key, json.dumps(payload, ensure_ascii=False), state,
                            reason, self.clock(), self.clock() + RETENTION))
            # Bound storage per market, including pending metadata.
            db.execute("DELETE FROM media WHERE provider=? AND market_id=? AND item_key NOT IN "
                       "(SELECT item_key FROM media WHERE provider=? AND market_id=? "
                       "ORDER BY json_extract(payload,'$.publishedAt') DESC LIMIT 60)",
                       (provider, market["id"], provider, market["id"]))
        return accepted, pending

    def request(self, name, params):
        yt, client, secret = self.credentials()
        headers = {"X-Goog-Api-Key": yt} if name.startswith("youtube") else {
            "X-Naver-Client-Id": client, "X-Naver-Client-Secret": secret}
        result = self.fetch(ENDPOINTS[name], params, headers)
        if not isinstance(result, dict) or not isinstance(result.get("items"), list):
            raise ProviderError("invalid_response")
        return result

    def fetch_market(self, provider, market):
        query = f"{market.get('province','')} {market.get('district','')} {market['name']}".strip()
        if not self.reserve(provider):
            raise ProviderError("budget_exhausted")
        if provider == "youtube":
            found = self.request("youtube_search", {"part": "snippet", "type": "video",
                "q": query, "order": "date", "maxResults": 25, "videoEmbeddable": "true",
                "videoSyndicated": "true"})
            ids = [r.get("id", {}).get("videoId", "") for r in found["items"] if isinstance(r, dict) and isinstance(r.get("id"), dict)]
            ids = list(dict.fromkeys(i for i in ids if isinstance(i, str) and re.fullmatch(r"[A-Za-z0-9_-]{11}", i)))
            rows = self.request("youtube_videos", {"part": "snippet,status,contentDetails", "id": ",".join(ids)})["items"] if ids else []
            rows = [row for row in rows if isinstance(row, dict) and row.get("id") in ids]
        else:
            rows = self.request("naver", {"query": query, "display": 30, "start": 1, "sort": "date"})["items"]
        return self.save(provider, market, rows)

    def lease(self, owner):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM leases WHERE name='sync'").fetchone()
            if row and row["until"] > self.clock() and row["owner"] != owner:
                return False
            db.execute("INSERT OR REPLACE INTO leases VALUES('sync',?,?)", (owner, self.clock() + 300))
            return True

    def revalidate_youtube(self, owner):
        if not self.configured("youtube"):
            return
        with self.connect() as db:
            old = db.execute("SELECT DISTINCT item_key FROM media WHERE provider='youtube' AND checked<? LIMIT 500",
                             (self.clock() - DAY,)).fetchall()
        ids = [row["item_key"] for row in old]
        for offset in range(0, len(ids), 50):
            if self.stopping.is_set() or not self.lease(owner):
                return
            batch = ids[offset:offset + 50]
            rows = self.request("youtube_videos", {"part": "snippet,status,contentDetails", "id": ",".join(batch)})["items"]
            indexed = {r["id"]: r for r in rows if isinstance(r, dict) and r.get("id") in batch}
            with self.connect() as db:
                existing = db.execute("SELECT market_id,item_key FROM media WHERE provider='youtube' AND item_key IN (" +
                                      ",".join("?" for _ in batch) + ")", batch).fetchall()
                for key in set(batch) - set(indexed):
                    db.execute("DELETE FROM media WHERE provider='youtube' AND item_key=?", (key,))
            for row in existing:
                if row["item_key"] in indexed and row["market_id"] in self.markets:
                    self.save("youtube", self.markets[row["market_id"]], [indexed[row["item_key"]]])

    def provider_status(self, provider, status, delay=0):
        with self.connect() as db:
            db.execute("INSERT OR REPLACE INTO provider_state VALUES(?,?,?,?)",
                       (provider, status, self.clock() + delay, self.clock()))

    def run(self, market_id=None, provider=None, max_youtube=80, max_naver=150):
        if market_id and market_id not in self.markets:
            raise ValueError("Unknown canonical market ID")
        if provider and provider not in {"youtube", "naver"}:
            raise ValueError("Unsupported provider")
        if not self.run_lock.acquire(blocking=False):
            return {"status": "busy"}
        owner = os.urandom(16).hex()
        try:
            self.refresh_settings()
            if not self.lease(owner):
                return {"status": "busy"}
            with self.connect() as db:
                db.execute("DELETE FROM media WHERE expires<=?", (self.clock(),))
                db.execute("DELETE FROM budgets WHERE day<?", (stamp(self.clock() - 35 * DAY)[:10],))
            if provider in (None, "youtube"):
                try:
                    self.revalidate_youtube(owner)
                except ProviderError as error:
                    self.provider_status("youtube", error.status, 3600)
            report = {}
            for current, limit in (("youtube", max_youtube), ("naver", max_naver)):
                if provider and provider != current:
                    continue
                if not self.configured(current):
                    report[current] = {"status": "not_configured"}
                    continue
                with self.connect() as db:
                    hold = db.execute("SELECT * FROM provider_state WHERE provider=?", (current,)).fetchone()
                    progress = {r["market_id"]: dict(r) for r in db.execute("SELECT * FROM progress WHERE provider=?", (current,))}
                if hold and hold["retry_after"] > self.clock():
                    report[current] = {"status": hold["status"]}
                    continue
                candidates = [m for m in self.markets.values() if (not market_id or m["id"] == market_id)
                              and (market_id or progress.get(m["id"], {}).get("next_due", 0) <= self.clock())]
                # Complete a sweep before returning to an already checked market.
                candidates.sort(key=lambda m: (progress.get(m["id"], {}).get("checked", 0),
                                                m.get("province") != "서울특별시", m["name"], m["id"]))
                result = {"status": "ok", "marketsChecked": 0, "accepted": 0, "review": 0}
                for market in candidates[:max(0, min(limit, 1500))]:
                    if self.stopping.is_set() or not self.lease(owner):
                        break
                    try:
                        accepted, review = self.fetch_market(current, market)
                        result["marketsChecked"] += 1
                        result["accepted"] += accepted
                        result["review"] += review
                        with self.connect() as db:
                            db.execute("INSERT OR REPLACE INTO progress VALUES(?,?,?,?,?)",
                                       (current, market["id"], self.clock(),
                                        self.clock() + (7 * DAY if current == "youtube" else DAY), "ok"))
                        self.provider_status(current, "ok")
                    except ProviderError as error:
                        result["status"] = error.status
                        self.provider_status(current, error.status, 3600 if error.status != "rate_limited" else 900)
                        break
                report[current] = result
            return report
        finally:
            with self.connect() as db:
                db.execute("DELETE FROM leases WHERE name='sync' AND owner=?", (owner,))
            self.run_lock.release()

    def feed(self, market_id=None):
        # Strictly bounded retention on reads, including while the worker is offline.
        if market_id and market_id not in self.markets:
            raise KeyError("Unknown market")
        rows = []
        with self.connect() as db:
            for provider in ("youtube", "naver"):
                condition = " AND market_id=?" if market_id else ""
                args = (provider, self.clock(), market_id) if market_id else (provider, self.clock())
                rows.extend(db.execute("SELECT provider,payload,checked FROM media WHERE state='published' "
                                       "AND provider=? AND expires>?" + condition +
                                       " ORDER BY json_extract(payload,'$.publishedAt') DESC,market_id,item_key LIMIT 500", args).fetchall())
        posts, links = [], []
        for row in rows:
            payload = json.loads(row["payload"])
            if payload["marketId"] in self.markets:
                (posts if row["provider"] == "youtube" else links).append(payload)
        return {"schemaVersion": 1, "posts": posts, "links": links,
                "updatedAt": stamp(max(r["checked"] for r in rows)) if rows else None}

    def status(self):
        self.refresh_settings()
        with self.connect() as db:
            states = {r["provider"]: dict(r) for r in db.execute("SELECT * FROM provider_state")}
            counts = [dict(r) for r in db.execute("SELECT provider,state,COUNT(*) AS count FROM media WHERE expires>? "
                                                "GROUP BY provider,state", (self.clock(),))]
            coverage = {r["provider"]: r["n"] for r in db.execute("SELECT provider,COUNT(*) AS n FROM progress WHERE status='ok' GROUP BY provider")}
        return {"schemaVersion": 1, "enabled": self.settings.get("MARKET_MEDIA_AUTO_SYNC", "0") == "1",
                "serverMustBeRunning": True, "marketCount": len(self.markets), "counts": counts,
                "providers": {p: {"configured": self.configured(p),
                                  "status": states.get(p, {}).get("status", "awaiting_first_sync") if self.configured(p) else "not_configured",
                                  "lastCheckedAt": stamp(states[p]["checked"]) if p in states else None,
                                  "marketsChecked": coverage.get(p, 0)}
                              for p in ("youtube", "naver")}}

    def start(self, on_settings=None):
        if self.thread:
            return
        def work():
            while not self.stopping.is_set():
                try:
                    changed = self.refresh_settings()
                    if on_settings:
                        on_settings(self.settings)
                    enabled = self.settings.get("MARKET_MEDIA_AUTO_SYNC", "0") == "1"
                    if enabled and (changed or self.clock() >= self.next_run):
                        self.run()
                        self.next_run = self.clock() + max(300, integer(self.settings, "MARKET_MEDIA_INTERVAL_SECONDS", 3600, DAY))
                except Exception:
                    # Keep the site serving and expose a safe status, never credential-bearing traces.
                    for provider in ("youtube", "naver"):
                        self.provider_status(provider, "worker_error", 300)
                self.stopping.wait(30)
        self.thread = threading.Thread(target=work, name="market-media-sync", daemon=True)
        self.thread.start()

    def close(self):
        self.stopping.set()
        if self.thread:
            self.thread.join(timeout=15)


def main():
    parser = argparse.ArgumentParser(description="MarketMesh official API media sync; secrets are never printed.")
    parser.add_argument("--run", action="store_true", help="Perform one bounded sweep. Default prints safe status only.")
    parser.add_argument("--market", help="One canonical market ID")
    parser.add_argument("--provider", choices=["youtube", "naver"])
    parser.add_argument("--review", action="store_true", help="Print pending titles and reason codes (no credentials).")
    args = parser.parse_args()
    service = MediaSync()
    if args.run:
        print(json.dumps(service.run(args.market, args.provider), ensure_ascii=False, indent=2))
    elif args.review:
        with service.connect() as db:
            rows = db.execute("SELECT market_id,reason,json_extract(payload,'$.title') AS title FROM media "
                              "WHERE state='review' AND expires>? ORDER BY checked DESC LIMIT 100", (service.clock(),)).fetchall()
        print(json.dumps([dict(r) for r in rows], ensure_ascii=False, indent=2))
    else:
        print(json.dumps(service.status(), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
