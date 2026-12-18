"""Bounded, read-only social hashtag search using documented public APIs.

Only fixed provider endpoints are fetched. Credentials and upstream error bodies
never enter the browser contract. No provider HTML, embeds or engagement counts.
"""
import copy
import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import ssl
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.request
from collections import OrderedDict
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlsplit

LANGUAGES = {"ko", "en", "ja", "zh"}
PLATFORMS = ("mastodon", "youtube", "x", "instagram", "tiktok", "douyin",
             "bluesky", "xiaohongshu", "bilibili", "weibo", "lemon8", "note", "huya")
ENDPOINTS = {
    "mastodon": "https://mastodon.social/api/v1/timelines/tag/",
    "youtube_search": "https://www.googleapis.com/youtube/v3/search",
    "youtube_videos": "https://www.googleapis.com/youtube/v3/videos",
    "x": "https://api.x.com/2/tweets/search/recent",
}
DOCS = {
    "mastodon": "https://docs.joinmastodon.org/methods/timelines/#tag",
    "youtube": "https://developers.google.com/youtube/v3/docs/search/list",
    "x": "https://docs.x.com/x-api/posts/search-recent-posts",
    "instagram": "https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search/",
    "tiktok": "https://developers.tiktok.com/docs/en/research-api-faq",
    "douyin": "https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/openapi/douyin-search-capability/aweme-dy-video-search",
    "bluesky": "https://bsky.network/docs/api-directory/",
}
MESSAGES = {
    "ok": "Public API results; language metadata is not an independent audio audit.",
    "empty": "No posts met Korean-market context and language checks in this bounded API response; search is not exhaustive.",
    "not_configured": "Server credentials are not configured. Open the platform search instead.",
    "external_only": "External search only; no supported live connector is enabled.",
    "auth_required": "The provider requires authorized API access; no results were fetched.",
    "rate_limited": "The provider rate limit was reached. Try again later or open its search.",
    "budget_exhausted": "The local provider request budget is exhausted. Open external search.",
    "timeout": "The public API did not respond within the time limit.",
    "tls_error": "TLS verification failed. Configure a trusted server CA bundle; verification stays enabled.",
    "unavailable": "The provider is unavailable or returned an invalid response.",
    "busy": "The search service is busy. Try again shortly.",
}


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def tag_character(char):
    category = unicodedata.category(char)
    return char in {"_", "\u200d"} or category[0] in {"L", "N", "M"} or category in {"So", "Sk"}


def parse_query(query):
    if len(query) > 2048 or re.search(r"%(?![0-9a-fA-F]{2})", query):
        raise ValueError("Invalid query encoding or length")
    fields = parse_qs(query, keep_blank_values=True, max_num_fields=3, errors="strict")
    if set(fields) - {"tag", "language", "platform"} or any(len(v) != 1 for v in fields.values()):
        raise ValueError("Use tag, language and platform once each")
    tag = unicodedata.normalize("NFKC", fields.get("tag", [""])[0].strip())
    if tag.startswith("#"):
        tag = tag[1:]
    if not 1 <= len(tag) <= 100 or not any(unicodedata.category(c)[0] in {"L", "N"} for c in tag) or not all(map(tag_character, tag)):
        raise ValueError("Tag must contain 1–100 safe Unicode codepoints including a letter or number")
    language = fields.get("language", ["ko"])[0]
    platform = fields.get("platform", ["all"])[0]
    if language not in LANGUAGES or platform not in ("all",) + PLATFORMS:
        raise ValueError("Unsupported language or platform")
    return tag, language, platform


def search_url(platform, tag, language):
    encoded = quote(tag, safe="")
    hashtag = "#" + tag
    urls = {
        "mastodon": "https://mastodon.social/tags/" + encoded,
        "youtube": "https://www.youtube.com/results?" + urlencode({"search_query": hashtag}),
        "x": "https://x.com/search?" + urlencode({"q": hashtag + " lang:" + language, "f": "live"}),
        "instagram": "https://www.instagram.com/explore/tags/" + encoded + "/",
        "tiktok": "https://www.tiktok.com/tag/" + encoded,
        "douyin": "https://www.douyin.com/search/" + quote(hashtag, safe=""),
        "bluesky": "https://bsky.app/search?" + urlencode({"q": hashtag + " lang:" + language}),
        "xiaohongshu": "https://www.xiaohongshu.com/search_result?" + urlencode({"keyword": hashtag}),
        "bilibili": "https://search.bilibili.com/all?" + urlencode({"keyword": hashtag}),
        "weibo": "https://s.weibo.com/weibo?" + urlencode({"q": hashtag}),
        # The guessed /search route returned 404; do not invent navigation.
        "lemon8": None,
        "note": "https://note.com/hashtag/" + encoded,
        "huya": "https://www.huya.com/search?" + urlencode({"hsk": hashtag}),
    }
    return urls[platform]


class ProviderError(Exception):
    def __init__(self, status):
        self.status = status
        super().__init__(status)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def tls_context():
    # python.org macOS installations may lack their optional certificate bundle.
    # Apple's installed PEM roots are an additional trust source, never an
    # unverified fallback. An explicit SSL_CERT_FILE keeps operator precedence.
    context = ssl.create_default_context()
    if sys.platform == "darwin" and not os.environ.get("SSL_CERT_FILE"):
        roots = Path("/etc/ssl/cert.pem")
        if roots.is_file():
            context.load_verify_locations(cafile=str(roots))
    return context


def fetch_json(endpoint, params, headers, deadline):
    if endpoint not in ENDPOINTS.values() and not (
        endpoint.startswith(ENDPOINTS["mastodon"])
        and re.fullmatch(r"[A-Za-z0-9_%]+", endpoint[len(ENDPOINTS["mastodon"]):])
    ):
        raise ProviderError("unavailable")
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise ProviderError("timeout")
    request = urllib.request.Request(endpoint + "?" + urlencode(params), headers={
        "Accept": "application/json", "User-Agent": "MarketMesh-public-search/1.0", **headers,
    })
    try:
        opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=tls_context()))
        with opener.open(request, timeout=min(4, remaining)) as response:
            if response.headers.get_content_type() != "application/json":
                raise ProviderError("unavailable")
            chunks, size = [], 0
            while True:
                if time.monotonic() > deadline:
                    raise ProviderError("timeout")
                chunk = response.read1(65536)
                if not chunk:
                    break
                size += len(chunk)
                if size > 1_048_576:
                    raise ProviderError("unavailable")
                chunks.append(chunk)
            return json.loads(b"".join(chunks))
    except urllib.error.HTTPError as error:
        error.close()
        raise ProviderError("auth_required" if error.code in (401, 403) else
                            "rate_limited" if error.code == 429 else "unavailable") from None
    except (ssl.SSLError, urllib.error.URLError) as error:
        reason = getattr(error, "reason", error)
        raise ProviderError("tls_error" if isinstance(reason, ssl.SSLError) else
                            "timeout" if isinstance(reason, TimeoutError) else "unavailable") from None
    except TimeoutError:
        raise ProviderError("timeout") from None
    except (ValueError, OSError):
        raise ProviderError("unavailable") from None


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.hidden += 1
        if tag in ("p", "br", "div"):
            self.parts.append(" ")

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.hidden:
            self.hidden -= 1
        if tag in ("p", "div"):
            self.parts.append(" ")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def plain(value, limit=2000):
    parser = PlainText()
    parser.feed(value[:20000] if isinstance(value, str) else "")
    return " ".join("".join(parser.parts).split())[:limit]


def safe_url(value, hosts=None):
    if not isinstance(value, str) or len(value) > 2048 or re.search(r"[\s\\\x00-\x1f]", value):
        return None
    try:
        parts = urlsplit(value)
        host = parts.hostname or ""
        if parts.scheme != "https" or parts.username or parts.password or parts.port not in (None, 443):
            return None
        if not re.fullmatch(r"[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?", host) or "." not in host:
            return None
        if host.endswith((".local", ".localhost", ".internal", ".test", ".invalid")):
            return None
        try:
            ipaddress.ip_address(host)
            return None
        except ValueError:
            pass
        if hosts is not None and host not in hosts:
            return None
        return value
    except ValueError:
        return None


def language_code(value):
    return value.lower().split("-")[0] if isinstance(value, str) and re.fullmatch(r"[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*", value) else None


def publication_date(value):
    if not isinstance(value, str) or len(value) > 40:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return value if parsed.tzinfo else None
    except ValueError:
        return None


def has_tag(text, tag):
    for match in re.finditer("#", text):
        start = match.start()
        if start and tag_character(text[start - 1]):
            continue
        end = start + 1
        while end < len(text) and tag_character(text[end]):
            end += 1
        if unicodedata.normalize("NFKC", text[start + 1:end]).casefold() == tag.casefold():
            return True
    return False


def result(platform, ident, url, text, author, author_url, published, language, basis, evidence):
    return {
        "id": platform + "-" + ident, "platform": platform, "url": url,
        "title": text[:120], "text": text[:2000], "author": author,
        "authorURL": author_url, "thumbnail": None, "publishedAt": publication_date(published),
        "language": language, "languageBasis": basis, "languageEvidence": evidence,
        "playbackLanguage": None, "playbackLanguageVerified": False,
        "recommendationScope": "written-post", "marketId": None,
        "location": {"status": "unknown", "evidence": None},
        "mediaType": "text", "source": "live-api",
    }


# Textual context only: these names never assign a canonical market or location.
# Ambiguous names such as Dongmun/東門 or Gukje/国際 alone are deliberately absent.
EXACT_MARKET = re.compile(
    r"(?<![a-z])(?:gwangjang|kwangjang|mangwon|namdaemun|noryangjin|tongin|jagalchi|seomun)"
    r"[\s_-]*(?:fish[\s_-]*|traditional[\s_-]*)?market(?![a-z])"
    r"|광장시장|망원시장|남대문시장|노량진수산시장|통인시장|자갈치시장|서문시장|부평깡통시장|서귀포매일올레시장"
    r"|[広廣广]藏市[場场]|望[遠远]市[場场]|南大[門门]市[場场]|[鷺鹭]梁津(?:水[産产])?市[場场]"
    r"|チャガルチ市場|クァンジャン市場|マンウォン市場|ナムデムン市場", re.I,
)
KOREA_CONTEXT = re.compile(
    r"(?<![a-z])(?:south\s*korea|korea|korean|seoul|busan|pusan|jeju|incheon|daegu|daejeon|suwon|gyeongju|jeonju|sokcho|gangneung|seogwipo)(?![a-z])"
    r"|한국|대한민국|서울|부산|제주|인천|대구|대전|수원|경주|전주|속초|강릉|서귀포"
    r"|韓国|韩国|韓國|首尔|首爾|釜山|濟州|济州|済州|ソウル|プサン|チェジュ", re.I,
)
MARKET_CONTEXT = re.compile(r"\bmarkets?\b|시장|市[場场]|夜市|マーケット", re.I)
VISIT_CONTEXT = re.compile(
    r"\b(?:visit\w*|travel\w*|trip|walk\w*|stroll\w*|shop\w*|stall\w*|vendor\w*|food|fish|snack\w*|eat\w*|ate|taste\w*|bought|buy|sell\w*|sold|merchant\w*|photo\w*|explor\w*|traditional|street|night|local|wet)\b"
    r"|전통|재래|야시장|방문|구경|여행|먹|음식|맛|사진|상인|가게|구매|장보기|먹거리"
    r"|傳統|传统|夜市|観光|觀光|旅行|旅|食|美味|写真|寫真|照片|屋台|散策|買|买|逛|小吃|攤|摊|商[贩販]|店", re.I,
)


def korean_market_evidence(text):
    text = re.sub(r"https?://\S+", " ", text)
    match = EXACT_MARKET.search(text)
    if match:
        return "Source text names Korean market: " + match.group(0)
    # A generic requested hashtag alone must not turn marketing/financial posts
    # into a market visit. Explicit Korean place tags may still supply context.
    body = re.sub(r"#[^\s#]+", " ", text)
    if re.search(r"\b(?:marketing|forex|crypto\w*|stocks?|trading|brand loyalty|market share)\b|주식|암호화폐|비트코인|株式|股票|加密货币", body, re.I):
        return None
    place, market, activity = KOREA_CONTEXT.search(text), MARKET_CONTEXT.search(body), VISIT_CONTEXT.search(body)
    if place and market and activity:
        return "Source text context: " + ", ".join((place.group(0), market.group(0), activity.group(0)))
    return None


def plausible_language(text, language):
    # A sanity veto, not a language detector or independent verification.
    body = re.sub(r"https?://\S+|#[^\s#]+", " ", unicodedata.normalize("NFC", text))
    letters = [c for c in body if unicodedata.category(c).startswith("L")]
    if len(letters) < 3:
        return False
    hangul = sum('\uac00' <= c <= '\ud7a3' or '\u1100' <= c <= '\u11ff' or '\u3130' <= c <= '\u318f' for c in letters)
    han = sum('\u3400' <= c <= '\u9fff' or '\U00020000' <= c <= '\U0003134f' for c in letters)
    kana = sum('\u3040' <= c <= '\u30ff' for c in letters)
    total = len(letters)
    if language == "en":
        vietnamese = sum(c in "ăĂđĐơƠưƯ" or '\u1ea0' <= c <= '\u1ef9' for c in letters)
        return (sum(c.isascii() for c in letters) / total >= 0.65
                and not (hangul + han + kana >= 6 and (hangul + han + kana) / total >= 0.15)
                and not (vietnamese >= 4 and vietnamese / total >= 0.02))
    if language == "ko":
        return hangul >= 2 and hangul / total >= 0.3 and kana < 4
    if language == "ja":
        return kana >= 2 and (kana + han) / total >= 0.3 and hangul < 4
    return han >= 2 and han / total >= 0.3 and kana < 2 and hangul < 4


def eligible_result(row):
    text = row["title"] + "\n" + row["text"]
    evidence = korean_market_evidence(text)
    if not evidence:
        return False
    language_text = text if row["platform"] == "youtube" else row["text"] or row["title"]
    if row["recommendationScope"] != "declared-audio" and not plausible_language(language_text, row["language"]):
        return False
    row.update(eligibilityScope="korean-market-context", relevanceEvidence=evidence,
               languageVerification="publisher-audio-metadata" if row["recommendationScope"] == "declared-audio" else "provider-language-with-script-sanity")
    return True


def mastodon(fetch, tag, language, deadline, credential=None):
    payload = fetch(ENDPOINTS["mastodon"] + quote(tag, safe=""), {"limit": 20}, {}, deadline)
    if not isinstance(payload, list):
        raise ProviderError("unavailable")
    rows = []
    for post in payload[:20]:
        if not isinstance(post, dict):
            continue
        account = post.get("account") or {}
        if not isinstance(account, dict) or post.get("visibility") != "public" or post.get("reblog"):
            continue
        if post.get("sensitive") or post.get("spoiler_text") or account.get("noindex") is True:
            continue
        # Exact API field comparison: missing language and region variants fail closed.
        if post.get("language") != language:
            continue
        tags = post.get("tags") or []
        if not isinstance(tags, list) or not any(isinstance(t, dict) and isinstance(t.get("name"), str)
            and unicodedata.normalize("NFKC", t["name"]).casefold() == tag.casefold() for t in tags):
            continue
        ident = post.get("id", "")
        url, author_url = safe_url(post.get("url")), safe_url(account.get("url"))
        text = plain(post.get("content"))
        if not isinstance(ident, str) or not re.fullmatch(r"\d{1,30}", ident) or not url or not author_url or not text:
            continue
        row = result("mastodon", ident, url, text, plain(account.get("display_name") or account.get("acct"), 120),
                     author_url, post.get("created_at") if isinstance(post.get("created_at"), str) else None,
                     language, "post-text", "Mastodon Status.language=" + language + "; declared post language, not independent language/audio verification.")
        media = post.get("media_attachments") or []
        if isinstance(media, list) and media:
            first = media[0] if isinstance(media[0], dict) else {}
            row["mediaType"] = first.get("type") if first.get("type") in {"image", "video", "gifv", "audio"} else "unknown"
            row["languageBasis"] = "caption-only"
            row["thumbnail"] = safe_url(first.get("preview_url"), {"files.mastodon.social"})
        row["sourceInstance"] = "mastodon.social"
        rows.append(row)
    return rows, len(payload[:20])


def youtube(fetch, tag, language, deadline, credential):
    found = fetch(ENDPOINTS["youtube_search"], {
        "part": "snippet", "type": "video", "q": "#" + tag, "maxResults": 20,
        "relevanceLanguage": "zh-Hans" if language == "zh" else language,
    }, {"X-Goog-Api-Key": credential}, deadline)
    if not isinstance(found, dict) or not isinstance(found.get("items"), list):
        raise ProviderError("unavailable")
    ids = [p.get("id", {}).get("videoId", "") for p in found["items"][:20]
           if isinstance(p, dict) and isinstance(p.get("id"), dict)]
    ids = list(dict.fromkeys(v for v in ids if isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_-]{11}", v)))
    if not ids:
        return [], len(found["items"][:20])
    payload = fetch(ENDPOINTS["youtube_videos"], {"part": "snippet", "id": ",".join(ids)}, {"X-Goog-Api-Key": credential}, deadline)
    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        raise ProviderError("unavailable")
    rows = []
    for post in payload["items"][:20]:
        if not isinstance(post, dict):
            continue
        snippet = post.get("snippet") or {}
        if not isinstance(snippet, dict) or post.get("id") not in ids:
            continue
        audio = snippet.get("defaultAudioLanguage")
        caption = snippet.get("defaultLanguage")
        audio_match = language_code(audio) == language
        if not audio_match and language_code(caption) != language:
            continue
        title, description = str(snippet.get("title", "")), str(snippet.get("description", ""))
        if not has_tag(title + "\n" + description, tag):
            continue
        channel = snippet.get("channelId", "")
        if not isinstance(channel, str) or not re.fullmatch(r"UC[A-Za-z0-9_-]{22}", channel):
            continue
        row = result("youtube", post["id"], "https://www.youtube.com/watch?v=" + post["id"], description,
                     str(snippet.get("channelTitle", ""))[:120], "https://www.youtube.com/channel/" + channel,
                     snippet.get("publishedAt") if isinstance(snippet.get("publishedAt"), str) else None,
                     language, "creator-description" if audio_match else "caption-only",
                     "YouTube snippet." + ("defaultAudioLanguage=" + audio if audio_match else "defaultLanguage=" + caption)
                     + "; publisher metadata, not an independent audio audit.")
        row.update(title=title[:120], videoId=post["id"], mediaType="video",
                   playbackLanguage=language if audio_match else None,
                   recommendationScope="declared-audio" if audio_match else "written-post")
        thumbs = snippet.get("thumbnails") or {}
        if isinstance(thumbs, dict):
            thumb = thumbs.get("medium") or thumbs.get("default") or {}
            if isinstance(thumb, dict):
                row["thumbnail"] = safe_url(thumb.get("url"), {"i.ytimg.com"})
        rows.append(row)
    return rows, len(found["items"][:20])


def x_search(fetch, tag, language, deadline, credential):
    payload = fetch(ENDPOINTS["x"], {
        "query": "#" + tag + " lang:" + language + " -is:retweet", "max_results": 10,
        "tweet.fields": "id,text,lang,created_at,author_id,attachments",
        "expansions": "author_id", "user.fields": "username,name",
    }, {"Authorization": "Bearer " + credential}, deadline)
    if not isinstance(payload, dict) or not isinstance(payload.get("data", []), list):
        raise ProviderError("unavailable")
    if payload.get("errors") and not payload.get("data"):
        raise ProviderError("unavailable")
    includes = payload.get("includes") or {}
    users = includes.get("users", []) if isinstance(includes, dict) else []
    if not isinstance(users, list):
        raise ProviderError("unavailable")
    authors = {u.get("id"): u for u in users[:20] if isinstance(u, dict) and isinstance(u.get("id"), str)}
    rows = []
    for post in payload.get("data", [])[:10]:
        if not isinstance(post, dict) or post.get("lang") != language:
            continue
        text, ident = post.get("text"), post.get("id")
        user = authors.get(post.get("author_id"), {}) if isinstance(post.get("author_id"), str) else {}
        username = user.get("username", "")
        if not isinstance(text, str) or not has_tag(text, tag) or not isinstance(ident, str) or not re.fullmatch(r"\d{1,30}", ident):
            continue
        if not isinstance(username, str) or not re.fullmatch(r"[A-Za-z0-9_]{1,15}", username):
            continue
        row = result("x", ident, "https://x.com/" + username + "/status/" + ident, text,
                     str(user.get("name") or username)[:120], "https://x.com/" + username,
                     post.get("created_at") if isinstance(post.get("created_at"), str) else None,
                     language, "caption-only" if post.get("attachments") else "post-text",
                     "X Post.lang=" + language + "; provider-detected written language, not audio verification.")
        if post.get("attachments"):
            row["mediaType"] = "unknown"
        rows.append(row)
    return rows, len(payload.get("data", [])[:10])


CONNECTORS = {"mastodon": mastodon, "youtube": youtube, "x": x_search}


class SocialSearchService:
    CACHE_SIZE = 128
    CACHE_TTL = 120
    ERROR_TTL = 30
    CLIENTS_MAX = 1024
    REQUESTS_PER_MINUTE = 30

    def __init__(self, env=None, fetch=fetch_json, clock=time.monotonic, quota_reserver=None):
        env = os.environ if env is None else env
        self.credentials = {"youtube": env.get("YOUTUBE_API_KEY", "").strip(), "x": env.get("X_BEARER_TOKEN", "").strip()}
        self.public_enabled = env.get("SOCIAL_SEARCH_MASTODON", "1") != "0"
        self.daily_limit = self._limit(env.get("SOCIAL_SEARCH_KEYED_DAILY_LIMIT", "50"), 50)
        self.public_daily_limit = self._limit(env.get("SOCIAL_SEARCH_PUBLIC_DAILY_LIMIT", "300"), 300)
        self.fetch, self.clock = fetch, clock
        self.quota_reserver = quota_reserver
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(2)
        self.cache, self.clients, self.budgets, self.cooldowns = OrderedDict(), {}, {}, {}
        self.client_minute = -1
        self.salt = secrets.token_bytes(32)

    @staticmethod
    def _limit(value, default):
        try:
            return max(0, min(1000, int(value)))
        except (ValueError, TypeError):
            return default

    def provider(self, platform, tag=None, language="ko"):
        configured = self.public_enabled if platform == "mastodon" else bool(self.credentials.get(platform))
        supported = platform in CONNECTORS
        status = "ready" if configured and supported else "not_configured" if supported else "external_only"
        message = MESSAGES.get(status, "Public API connector configured; access is checked only on search.")
        if platform == "bluesky":
            message = "Public search returned HTTP 403 during verification; external search only."
        if platform == "lemon8":
            message = "No verified search URL or public search API is available for this provider."
        return {"platform": platform, "status": status, "configured": configured,
                "mode": "public-api" if platform == "mastodon" else "credentialed-api" if supported else "external-only",
                "searchURL": search_url(platform, tag, language) if tag else None,
                "message": message, "count": 0, "examined": 0, "excluded": 0,
                "docsURL": DOCS.get(platform),
                "requiredEnv": ["YOUTUBE_API_KEY"] if platform == "youtube" else ["X_BEARER_TOKEN"] if platform == "x" else []}

    def config(self):
        return {"version": 1, "languages": sorted(LANGUAGES), "platforms": ["all", *PLATFORMS],
                "providers": [self.provider(p) for p in PLATFORMS], "cacheTTLSeconds": self.CACHE_TTL,
                "locationPolicy": "unknown", "eligibilityScope": "korean-market-context", "playbackLanguageVerified": False}

    def allow_client(self, client):
        stamp = int(self.clock() // 60)
        ident = hmac.new(self.salt, client.encode(), hashlib.sha256).digest()
        with self.lock:
            if self.client_minute != stamp:
                self.clients.clear()
                self.client_minute = stamp
            if ident not in self.clients and len(self.clients) >= self.CLIENTS_MAX:
                return False
            self.clients[ident] = self.clients.get(ident, 0) + 1
            return self.clients[ident] <= self.REQUESTS_PER_MINUTE

    def reserve(self, platform):
        now = self.clock()
        day, minute = int(now // 86400), int(now // 60)
        with self.lock:
            until, status = self.cooldowns.get(platform, (0, "unavailable"))
            if now < until:
                return status
            old_day, used, old_minute, recent = self.budgets.get(platform, (day, 0, minute, 0))
            used, recent = (used if old_day == day else 0), (recent if old_minute == minute else 0)
            limit = self.public_daily_limit if platform == "mastodon" else self.daily_limit
            if used >= limit or recent >= 10:
                return "budget_exhausted"
            if self.quota_reserver and not self.quota_reserver(platform):
                return "budget_exhausted"
            self.budgets[platform] = (day, used + 1, minute, recent + 1)
        return None

    def search(self, query, client):
        if not self.allow_client(client):
            return 429, {"error": {"code": "rate_limited", "message": "Too many searches. Try again in a minute."}, "retryAfter": 60}
        try:
            tag, language, platform = parse_query(query)
        except (ValueError, UnicodeError):
            return 400, {"error": {"code": "invalid_query", "message": "Use one tag (1–100 safe Unicode codepoints including a letter/number), language ko/en/ja/zh and a supported platform."}}
        key = (tag.casefold(), language, platform)
        now = self.clock()
        with self.lock:
            entry = self.cache.get(key)
            if entry and entry[0] > now:
                self.cache.move_to_end(key)
                payload = copy.deepcopy(entry[1])
                payload.update(cached=True, tag=tag)
                return 200, payload
        selected = PLATFORMS if platform == "all" else (platform,)
        payload = {"version": 1, "tag": tag, "language": language, "platform": platform,
                   "results": [], "providers": [self.provider(p, tag, language) for p in selected],
                   "cached": False, "checkedAt": utc_now()}
        if not self.slots.acquire(blocking=False):
            for provider in payload["providers"]:
                if provider["status"] == "ready":
                    provider.update(status="busy", message=MESSAGES["busy"])
            return 503, payload
        try:
            deadline = time.monotonic() + 12
            had_error = False
            for provider in payload["providers"]:
                if provider["status"] != "ready":
                    continue
                name = provider["platform"]
                status = self.reserve(name)
                if status:
                    provider.update(status=status, message=MESSAGES[status])
                    had_error = True
                    continue
                try:
                    rows, examined = CONNECTORS[name](self.fetch, tag, language, deadline, self.credentials.get(name))
                    seen = set()
                    rows = [row for row in rows if eligible_result(row) and not (row["url"] in seen or seen.add(row["url"]))]
                    for row in rows:
                        row["checkedAt"] = payload["checkedAt"]
                    payload["results"].extend(rows)
                    status = "ok" if rows else "empty"
                    provider.update(status=status, count=len(rows), examined=examined, excluded=examined - len(rows), message=MESSAGES[status])
                except (ProviderError, TypeError, ValueError, KeyError, AttributeError) as error:
                    # Never return provider exception text, URLs, bodies or credentials.
                    status = error.status if isinstance(error, ProviderError) else "unavailable"
                    provider.update(status=status, message=MESSAGES[status])
                    had_error = True
                    with self.lock:
                        self.cooldowns[name] = (self.clock() + 60, status)
            ttl = self.ERROR_TTL if had_error else self.CACHE_TTL
            with self.lock:
                self.cache[key] = (self.clock() + ttl, copy.deepcopy(payload))
                self.cache.move_to_end(key)
                while len(self.cache) > self.CACHE_SIZE:
                    self.cache.popitem(last=False)
            return 200, payload
        finally:
            self.slots.release()
