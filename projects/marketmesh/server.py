#!/usr/bin/env python3
"""
MarketMesh dev server.

Serves the static site and adds the endpoints the front-end talks to:

    GET  /api/health     -> {"ok": true, "xai": bool, "model": "..."}
    GET  /api/map-config -> {"naverClientId": "<public client id or empty>"}
    POST /api/recommend  -> {"picks": [...], "bundle": {...}, "model": "..."}

/api/recommend forwards an anonymous shopping profile plus the catalogue to
xAI's chat-completions API and returns strict JSON. If XAI_API_KEY is missing or
the call fails, it answers 503 and the browser falls back to the offline
recommender in assets/js/recommend.js — the feature degrades, it never breaks.

Run:
    python3 server.py                # http://localhost:8000
    PORT=9000 python3 server.py
    XAI_API_KEY=xai-... python3 server.py

The key may also live in a .env file next to this script:
    XAI_API_KEY=xai-...
    XAI_MODEL=grok-4
"""

import json
import hashlib
import hmac
import os
import re
import secrets
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from http.cookies import SimpleCookie, CookieError
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from zoneinfo import ZoneInfo

from engagement import Engagement
from social_search import SocialSearchService
from media_sync import MediaSync, read_settings

ROOT = Path(__file__).resolve().parent
XAI_URL = "https://api.x.ai/v1/chat/completions"
DEFAULT_MODEL = "grok-4"
REQUEST_TIMEOUT = 25


# --------------------------------------------------------------------- config
def load_env() -> None:
    """Read a .env file next to this script without clobbering real env vars."""
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


def api_key() -> str:
    return os.environ.get("XAI_API_KEY", "").strip()


def model_name() -> str:
    return os.environ.get("XAI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL


# ---------------------------------------------------------------------- prompt
SYSTEM_PROMPT = """\
You are the shopping assistant for MarketMesh, a site that streams live camera
views of stalls in Korean traditional markets (전통시장) so shoppers can see the
counter before they buy.

Your job: from the CATALOG you are given, choose the items this shopper should
add next, and explain each choice in one short, concrete sentence.

Hard rules:
- Only ever return `uid` values that appear verbatim in the CATALOG. Never invent
  products, prices, stalls or ids.
- Never recommend something already in the shopper's cart.
- Return between 3 and `limit` picks, each from as varied a set of stalls as the
  catalogue allows (at most 2 picks per stall).
- Reasons must be grounded in something real: Korean cooking pairings (삼겹살+상추,
  감자+양파, 사과+배 for 차례상), the season and month, a stall whose counter photo
  was just refreshed (`photoAgeMin` small), a stall with a live camera (`live`),
  or the same market the shopper is already browsing.
- Write reason_ko in natural Korean (존댓말, one sentence, no marketing fluff) and
  reason_en as its plain-English equivalent.
- `bundle` groups 2-4 of your picks that genuinely make one dish, one gift box or
  one meal, with a short title in both languages.

Answer with JSON only, in exactly this shape:
{
  "picks": [
    {"uid": "<catalog uid>", "reason_ko": "...", "reason_en": "...",
     "pair_uid": "<catalog uid or null>", "score": 0.0}
  ],
  "bundle": {"title_ko": "...", "title_en": "...", "uids": ["<uid>", "<uid>"]}
}
"""


def build_user_message(payload: dict) -> str:
    profile = payload.get("profile", {}) or {}
    cart = profile.get("cart", []) or []
    context = payload.get("context", "home")
    limit = int(payload.get("limit", 6) or 6)

    lines = [
        f"CONTEXT: {context}",
        f"LIMIT: {limit}",
        f"UI LANGUAGE: {payload.get('lang', 'ko')}",
        f"LOCAL TIME: month={profile.get('month')} hour={profile.get('hour')} weekday={profile.get('weekday')}",
    ]
    if payload.get("market"):
        lines.append(f"BROWSING MARKET: {payload['market'].get('name')} ({payload['market'].get('id')})")
    if payload.get("store"):
        lines.append(f"BROWSING STALL: {payload['store'].get('name')} ({payload['store'].get('id')})")

    if cart:
        lines.append("CART:")
        for item in cart:
            lines.append(
                f"  - {item.get('name')} x{item.get('qty')} "
                f"(uid={item.get('id')}, cat={item.get('cat')}, tags={item.get('tags')})"
            )
    else:
        lines.append("CART: (empty — lean on season, freshness and the market being browsed)")

    if profile.get("searches"):
        lines.append("RECENT SEARCHES: " + ", ".join(map(str, profile["searches"])))
    if profile.get("viewedStores"):
        lines.append("RECENTLY VIEWED STALLS: " + ", ".join(map(str, profile["viewedStores"])))

    lines.append("CATALOG (json):")
    lines.append(json.dumps(payload.get("catalog", []), ensure_ascii=False))
    return "\n".join(lines)


def extract_json(text: str) -> dict:
    """Models sometimes wrap JSON in prose or fences; dig the object out."""
    text = text.strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.MULTILINE).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    start, depth = None, 0
    for i, ch in enumerate(text):
        if ch == "{":
            if start is None:
                start = i
            depth += 1
        elif ch == "}" and start is not None:
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(text[start:i + 1])
                except json.JSONDecodeError:
                    start = None
    raise ValueError("no JSON object in model response")


def call_xai(payload: dict) -> dict:
    key = api_key()
    if not key:
        raise RuntimeError("XAI_API_KEY is not set")

    body = {
        "model": model_name(),
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_user_message(payload)},
        ],
        "temperature": 0.6,
        "response_format": {"type": "json_object"},
    }

    def post(data: dict) -> dict:
        request = urllib.request.Request(
            XAI_URL,
            data=json.dumps(data).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {key}",
            },
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            return json.loads(response.read().decode("utf-8"))

    try:
        completion = post(body)
    except urllib.error.HTTPError as err:
        # Older/other models may reject response_format — retry once without it.
        if err.code == 400:
            body.pop("response_format", None)
            completion = post(body)
        else:
            detail = err.read().decode("utf-8", "replace")[:400]
            raise RuntimeError(f"xAI HTTP {err.code}: {detail}") from err

    content = completion["choices"][0]["message"]["content"]
    result = extract_json(content)

    # Trust nothing: only uids that exist in the catalogue we sent survive.
    known = {item["uid"] for item in payload.get("catalog", []) if item.get("uid")}
    picks = []
    for row in result.get("picks", []):
        if isinstance(row, dict) and row.get("uid") in known:
            picks.append({
                "uid": row["uid"],
                "reason_ko": str(row.get("reason_ko", ""))[:220],
                "reason_en": str(row.get("reason_en", ""))[:220],
                "pair_uid": row.get("pair_uid") if row.get("pair_uid") in known else None,
                "score": row.get("score"),
            })

    bundle = result.get("bundle") or {}
    bundle_uids = [u for u in (bundle.get("uids") or []) if u in known]

    return {
        "model": completion.get("model", model_name()),
        "picks": picks[: int(payload.get("limit", 6) or 6)],
        "bundle": {
            "title_ko": str(bundle.get("title_ko", ""))[:120],
            "title_en": str(bundle.get("title_en", ""))[:120],
            "uids": bundle_uids,
        } if bundle_uids else None,
        "usage": completion.get("usage"),
    }


# --------------------------------------------------------------------- handler
class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    # ------------------------------------------------------------- utilities
    def send_json(self, status: int, payload: dict) -> None:
        blob = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(blob)))
        self.send_header("Cache-Control", "no-store")
        if getattr(self, "visitor_cookie", None):
            secure = "; Secure" if os.environ.get("PUBLIC_ORIGIN", "").startswith("https://") else ""
            self.send_header("Set-Cookie", f"mm_visitor={self.visitor_cookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000{secure}")
        self.end_headers()
        self.wfile.write(blob)

    def end_headers(self):
        if getattr(self, "send_json_vary", False):
            self.send_header("Vary", "Accept-Encoding")
            self.send_json_vary = False
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        resource_path = urlsplit(self.path).path
        if resource_path == "/" or resource_path.endswith(".html"):
            self.send_header("Cache-Control", "no-store")
        elif resource_path.startswith("/assets/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    # ------------------------------------------------------------- endpoints
    def do_OPTIONS(self):  # noqa: N802 - stdlib naming
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def visitor(self, create=False):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", ""))
            value = cookie["mm_visitor"].value if "mm_visitor" in cookie else ""
        except CookieError:
            value = ""
        token, _, signature = value.partition(".")
        secret = self.server.engagement.secret
        expected = hmac.new(secret, token.encode(), hashlib.sha256).hexdigest()
        if re.fullmatch(r"[a-f0-9]{64}", token) and hmac.compare_digest(signature, expected):
            return hashlib.sha256(token.encode()).hexdigest()
        if not create:
            return None
        token = secrets.token_hex(32)
        signature = hmac.new(secret, token.encode(), hashlib.sha256).hexdigest()
        self.visitor_cookie = token + "." + signature
        return hashlib.sha256(token.encode()).hexdigest()

    def same_origin(self):
        expected = os.environ.get("PUBLIC_ORIGIN", "").rstrip("/")
        if not expected:
            host = self.headers.get("Host", "")
            if not re.fullmatch(r"(?:localhost|127\.0\.0\.1)(?::\d+)?", host):
                return False
            expected = "http://" + host
        return self.headers.get("Origin", "") == expected

    def rate_allowed(self):
        stamp = int(time.monotonic() // 60)
        key = hmac.new(self.server.engagement.secret, self.client_address[0].encode(), hashlib.sha256).hexdigest()
        with self.server.rate_lock:
            if self.server.rate_minute != stamp:
                self.server.rate_counts.clear()
                self.server.rate_minute = stamp
            count = self.server.rate_counts.get(key, 0) + 1
            self.server.rate_counts[key] = count
        return count <= 120

    def engagement_get(self):
        route = urlsplit(self.path)
        match = re.fullmatch(r"/api/markets/([a-z0-9-]+)/engagement", route.path)
        try:
            if route.path == "/api/site/visitors":
                self.visitor(create=True)
                self.send_json(200, self.server.engagement.site_stats())
            elif route.path == "/api/site/views":
                self.send_json(200, self.server.engagement.site_views())
            elif route.path == "/api/engagement":
                ids = parse_qs(route.query).get("ids", [""])[0].split(",")
                if not 1 <= len(ids) <= 24:
                    raise ValueError("Request 1–24 market IDs")
                self.send_json(200, {"markets": {market: self.server.engagement.stats(market) for market in ids}})
            elif match:
                self.server.engagement.validate(match[1])
                self.send_json(200, self.server.engagement.stats(match[1], self.visitor(create=True)))
            else:
                self.send_json(404, {"error": "Unknown endpoint"})
        except KeyError:
            self.send_json(404, {"error": "Unknown market"})
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
        except Exception:
            self.send_json(503, {"error": "Counts temporarily unavailable"})

    def engagement_post(self):
        self.close_connection = True
        if not self.same_origin() or self.headers.get("X-MarketMesh-Request") != "1":
            self.send_json(403, {"error": "Same-origin request required"})
            return
        if not self.rate_allowed():
            self.send_json(429, {"error": "Too many requests. Please try again shortly."})
            return
        visitor = self.visitor()
        if not visitor:
            self.send_json(401, {"error": "Allow this site's cookie to record your interaction"})
            return
        try:
            match = re.fullmatch(r"/api/markets/([a-z0-9-]+)/(view|like)", urlsplit(self.path).path)
            site_visit = urlsplit(self.path).path == "/api/site/visitors"
            view_events = urlsplit(self.path).path == "/api/site/views"
            if not match and not site_visit and not view_events:
                self.send_json(404, {"error": "Unknown endpoint"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            if self.headers.get("Transfer-Encoding") or not 0 < length <= (8192 if view_events else 512):
                raise ValueError("Invalid body size")
            if self.headers.get_content_type() != "application/json":
                raise ValueError("JSON required")
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("JSON object required")
            if view_events:
                result = self.server.engagement.record_events(visitor, payload.get("events"), datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat())
            elif site_visit:
                if payload.get("record") is not True:
                    raise ValueError("record must be true")
                result = self.server.engagement.site_visit(visitor, datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat())
            elif match[2] == "view":
                result = self.server.engagement.view(match[1], visitor, datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat())
            else:
                result = self.server.engagement.like(match[1], visitor, payload.get("liked"))
            self.send_json(200, result)
        except KeyError:
            self.send_json(404, {"error": "Unknown market"})
        except (ValueError, UnicodeDecodeError) as error:
            self.send_json(400, {"error": str(error)})
        except Exception:
            self.send_json(503, {"error": "Interaction not saved. Try again later."})

    def do_GET(self):  # noqa: N802
        self.visitor_cookie = None
        social_route = urlsplit(self.path)
        if social_route.path in ("/api/market-media", "/api/market-media/status"):
            try:
                service = self.server.media_sync
                fields = parse_qs(social_route.query, keep_blank_values=True, max_num_fields=1)
                if set(fields) - {"marketId"} or ("marketId" in fields and (len(fields["marketId"]) != 1 or not fields["marketId"][0])):
                    raise ValueError("Use a single canonical marketId")
                self.send_json(200, service.status() if social_route.path.endswith("/status") else service.feed(fields.get("marketId", [None])[0]))
            except KeyError:
                self.send_json(404, {"error": "Unknown market"})
            except ValueError:
                self.send_json(400, {"error": "Use a single canonical marketId"})
            except Exception:
                self.send_json(503, {"error": "Market media is temporarily unavailable."})
            return
        if social_route.path in ("/api/social-search", "/api/social-search/config"):
            if self.headers.get("Sec-Fetch-Site") == "cross-site":
                self.send_json(403, {"error": {"code": "cross_site", "message": "Use the site's search form."}})
                return
            if social_route.path.endswith("/config"):
                self.send_json(200, self.server.social_search.config())
            else:
                status, payload = self.server.social_search.search(social_route.query, self.client_address[0])
                self.send_json(status, payload)
            return
        if urlsplit(self.path).path == "/api/map-config":
            # This browser credential is public. Never expose a secret or the
            # environment wholesale, including when Maps is unconfigured.
            self.send_json(HTTPStatus.OK, {
                "naverClientId": os.environ.get("NAVER_MAPS_CLIENT_ID", "").strip(),
            })
            return
        if self.path.startswith(("/api/markets/", "/api/engagement")) or social_route.path in ("/api/site/visitors", "/api/site/views"):
            self.engagement_get()
            return
        if self.path.split("?")[0] == "/api/health":
            self.send_json(HTTPStatus.OK, {
                "ok": True,
                "xai": bool(api_key()),
                "model": model_name() if api_key() else None,
            })
            return
        if self.path == "/":
            self.path = "/index.html"
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass  # the browser walked away mid-video, which is normal

    def do_POST(self):  # noqa: N802
        self.visitor_cookie = None
        if self.path.startswith("/api/markets/") or urlsplit(self.path).path in ("/api/site/visitors", "/api/site/views"):
            self.engagement_post()
            return
        if self.path.split("?")[0] != "/api/recommend":
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "unknown endpoint"})
            return

        try:
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        except (ValueError, json.JSONDecodeError):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "invalid JSON body"})
            return

        if not api_key():
            self.send_json(HTTPStatus.SERVICE_UNAVAILABLE,
                           {"error": "XAI_API_KEY not configured", "source": "unavailable"})
            return

        try:
            result = call_xai(payload)
        except Exception as err:  # noqa: BLE001 - the browser just needs to fall back
            sys.stderr.write(f"[xai] {err}\n")
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(err), "source": "unavailable"})
            return

        if not result["picks"]:
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": "model returned no usable picks"})
            return

        self.send_json(HTTPStatus.OK, result)

    # ------------------------------------------------------------ byte ranges
    def send_head(self):
        """Adds Range support so Safari can play and seek the stall videos."""
        resolved = Path(self.translate_path(self.path)).resolve()
        relative = resolved.relative_to(ROOT) if resolved.is_relative_to(ROOT) else None
        if relative is None or any(part.startswith(".") for part in relative.parts) or not (
            resolved.is_file() and (
                len(relative.parts) == 1 and resolved.suffix == ".html"
                or len(relative.parts) > 1 and relative.parts[0] in {"assets", "docs"}
                and resolved.suffix.lower() in {".html", ".css", ".js", ".json", ".svg", ".jpg", ".jpeg", ".png", ".webp", ".mp4", ".woff2", ".txt"}
            )
        ):
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None
        range_header = self.headers.get("Range")
        if resolved.suffix.lower() == ".json":
            # Negotiate on the JSON URL. A sidecar symlink must stay in ROOT.
            self.send_json_vary = True
            sidecar = Path(str(resolved) + ".gz").resolve()
            if (not range_header and self.accepts_gzip()
                    and sidecar.is_relative_to(ROOT)
                    and sidecar.name.endswith(".json.gz")
                    and sidecar.relative_to(ROOT).parts[0] in {"assets", "docs"}
                    and not any(part.startswith(".") for part in sidecar.relative_to(ROOT).parts)
                    and sidecar.is_file()
                    and sidecar.stat().st_mtime >= resolved.stat().st_mtime):
                try:
                    handle = sidecar.open("rb")
                except OSError:
                    return super().send_head()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(os.fstat(handle.fileno()).st_size))
                self.send_header("Last-Modified", self.date_time_string(sidecar.stat().st_mtime))
                self.end_headers()
                return handle
        if not range_header:
            return super().send_head()

        path = self.translate_path(self.path)
        if os.path.isdir(path):
            return super().send_head()
        try:
            handle = open(path, "rb")
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None

        size = os.fstat(handle.fileno()).st_size
        match = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
        if not match:
            handle.close()
            return super().send_head()

        start_raw, end_raw = match.groups()
        if start_raw == "":                       # suffix range: last N bytes
            length = int(end_raw or 0)
            start = max(0, size - length)
            end = size - 1
        else:
            start = int(start_raw)
            end = int(end_raw) if end_raw else size - 1
        end = min(end, size - 1)

        if start > end or start >= size:
            handle.close()
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.end_headers()
            return None

        handle.seek(start)
        self.send_response(HTTPStatus.PARTIAL_CONTENT)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()

        # SimpleHTTPRequestHandler copies the whole file object, so hand it a
        # reader that stops at the end of the requested range.
        return RangeReader(handle, end - start + 1)

    def accepts_gzip(self):
        qualities = {}
        for entry in self.headers.get("Accept-Encoding", "").lower().split(","):
            parts = [part.strip() for part in entry.split(";")]
            quality = 1.0
            for parameter in parts[1:]:
                if parameter.startswith("q="):
                    try:
                        quality = float(parameter[2:])
                    except ValueError:
                        quality = 0.0
            qualities[parts[0]] = quality if 0 <= quality <= 1 else 0.0
        return qualities.get("gzip", qualities.get("*", 0)) > 0

    def log_message(self, fmt, *args):
        if urlsplit(self.path).path.startswith("/api/social-search"):
            # Do not log user queries or accidentally supplied credential params.
            sys.stderr.write("%s - social-search request\n" % self.log_date_time_string())
            return
        if "/api/" in self.path or self.path.endswith((".html", ".mp4")):
            sys.stderr.write("%s - %s\n" % (self.log_date_time_string(), fmt % args))


class RangeReader:
    """File-like wrapper that yields at most `remaining` bytes."""

    def __init__(self, handle, remaining):
        self.handle = handle
        self.remaining = remaining

    def read(self, amount=-1):
        if self.remaining <= 0:
            return b""
        if amount is None or amount < 0:
            amount = self.remaining
        chunk = self.handle.read(min(amount, self.remaining))
        self.remaining -= len(chunk)
        return chunk

    def close(self):
        self.handle.close()


def main() -> None:
    media_environment = dict(os.environ)
    load_env()
    port = int(os.environ.get("PORT", 8000))
    server = ThreadingHTTPServer((os.environ.get("HOST", "127.0.0.1"), port), Handler)
    server.media_sync = MediaSync(settings=lambda: read_settings(ROOT, media_environment))
    server.social_search = SocialSearchService(env=server.media_sync.settings,
        quota_reserver=lambda platform: server.media_sync.reserve("youtube", "interactive") if platform == "youtube" else True)
    def refresh_social_credentials(settings):
        credentials = {"youtube": settings.get("YOUTUBE_API_KEY", "").strip(), "x": settings.get("X_BEARER_TOKEN", "").strip()}
        with server.social_search.lock:
            if credentials != server.social_search.credentials:
                server.social_search.credentials = credentials
                server.social_search.cache.clear()
                server.social_search.cooldowns.clear()
    server.media_sync.start(refresh_social_credentials)
    records = json.loads((ROOT / "assets/data/markets.json").read_text())["markets"]
    records += json.loads((ROOT / "assets/data/market-extras.json").read_text())["markets"]
    database = os.environ.get("MARKET_DB", str(ROOT / ".runtime/engagement.sqlite3"))
    server.engagement = Engagement(database, {record["id"] for record in records})
    server.rate_lock = threading.Lock()
    server.rate_minute = 0
    server.rate_counts = {}
    key_state = "connected" if api_key() else "not set (offline recommender will be used)"
    print(f"MarketMesh  →  http://localhost:{port}")
    print(f"  root      : {ROOT}")
    print(f"  xAI key   : {key_state}")
    if api_key():
        print(f"  xAI model : {model_name()}")
    print("  stop      : Ctrl-C")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
    finally:
        server.media_sync.close()
        server.server_close()


if __name__ == "__main__":
    main()
