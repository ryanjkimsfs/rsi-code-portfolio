"""No paid calls, real credentials, production DB, or engagement mutations."""
import copy
import http.client
import io
import json
import ssl
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
from email.message import Message
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import urlencode

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import social_search as ss
import server as server_module
from engagement import Engagement


def status_post(**overrides):
    post = {"id": "123456789", "visibility": "public", "language": "ko", "sensitive": False,
            "content": '<p>서울 망원시장을 방문했어요 <a href="https://example.org">#전통시장</a></p>',
            "url": "https://mastodon.social/@visitor/123456789", "reblog": None,
            "tags": [{"name": "전통시장"}], "media_attachments": [],
            "created_at": "2026-10-28T00:00:00Z",
            "account": {"display_name": "Visitor", "acct": "visitor", "url": "https://mastodon.social/@visitor"}}
    post.update(overrides)
    return post


def query(tag="전통시장", language="ko", platform="mastodon"):
    return urlencode({"tag": tag, "language": language, "platform": platform})


class QueryTests(unittest.TestCase):
    def test_unicode_tag_normalization(self):
        self.assertEqual(ss.parse_query(query(" ＃전통시장 ")), ("전통시장", "ko", "mastodon"))
        self.assertEqual(ss.parse_query("tag=traditionalmarket"), ("traditionalmarket", "ko", "all"))
        for tag in ["travelkorea🇰🇷", "busan🇰🇷", "한국👨‍👩‍👧", "किराना", "한" * 100]:
            self.assertEqual(ss.parse_query(query(tag))[0], tag)
            self.assertTrue(ss.has_tag("Visit #" + tag + ".", tag))

    def test_rejects_operators_urls_duplicates_and_bad_encoding(self):
        for value in ["", "tag=", "tag=%ZZ", "tag=%FF", "tag=a&tag=b", "tag=a&token=secret", "tag=a&language=fr",
                      "tag=a&platform=evil", "tag=" + "a" * 101, query("foo lang:en"), query("http://127.0.0.1"),
                      query("abc/def"), query("#a#b"), query("___"), query("🇰🇷"), query("a\x00"),
                      query("a\u202e"), "tag=a&language=ko&platform=all&extra=x"]:
            with self.subTest(value=value), self.assertRaises((ValueError, UnicodeError)):
                ss.parse_query(value)

    def test_urls_safe(self):
        for url in ["javascript:alert(1)", "https://127.0.0.1/a", "https://[::1]/a", "https://evil.local/a",
                    "https://localhost/a", "https://user:pass@example.com/a", "https://example.com:8080/a",
                    "https://example.com\\@evil.org/a", "https://example.com/a\n"]:
            self.assertIsNone(ss.safe_url(url))
        self.assertEqual(ss.safe_url("https://uri.life/@visitor/123"), "https://uri.life/@visitor/123")
        self.assertIsNone(ss.safe_url("https://evil.org/pic", {"i.ytimg.com"}))

    def test_exact_hashtag_no_substring(self):
        self.assertTrue(ss.has_tag("Visit #TraditionalMarket today", "traditionalmarket"))
        self.assertFalse(ss.has_tag("#traditionalmarkets", "traditionalmarket"))
        self.assertFalse(ss.has_tag("traditionalmarket", "traditionalmarket"))


class ConnectorTests(unittest.TestCase):
    def test_mastodon_language_and_visibility_filter(self):
        rows = [status_post(), status_post(language=None), status_post(language="en"), status_post(language="ko-KR"),
                status_post(visibility="private"), status_post(reblog={"id": "1"}), status_post(sensitive=True),
                status_post(tags=[{"name": "전통시장들"}]), status_post(url="http://localhost/secret"),
                status_post(spoiler_text="content warning"), status_post(account={"noindex": True})]
        fetch = Mock(return_value=rows)
        found, examined = ss.mastodon(fetch, "전통시장", "ko", time.monotonic() + 1)
        self.assertEqual((len(found), examined), (1, 11))
        row = found[0]
        self.assertNotIn("<p>", row["text"])
        self.assertEqual(row["languageBasis"], "post-text")
        self.assertIsNone(row["marketId"])
        self.assertEqual(row["location"]["status"], "unknown")
        self.assertFalse(row["playbackLanguageVerified"])
        self.assertNotIn("favourites_count", row)
        self.assertEqual(fetch.call_args.args[2], {})

    def test_mastodon_media_is_caption_only_and_untrusted_preview_omitted(self):
        post = status_post(media_attachments=[{"type": "video", "preview_url": "https://evil.org/image"}])
        rows, _ = ss.mastodon(Mock(return_value=[post]), "전통시장", "ko", 1)
        self.assertEqual(rows[0]["languageBasis"], "caption-only")
        self.assertIsNone(rows[0]["playbackLanguage"])
        self.assertIsNone(rows[0]["thumbnail"])
        post["media_attachments"][0]["preview_url"] = "https://files.mastodon.social/media_attachments/files/123/small/a.jpg"
        rows, _ = ss.mastodon(Mock(return_value=[post]), "전통시장", "ko", 1)
        self.assertTrue(rows[0]["thumbnail"].startswith("https://files.mastodon.social/"))

    def youtube_payload(self, audio=None, caption=None, desc="#traditionalmarket"):
        snippet = {"title": "Market visit", "description": desc, "channelId": "UC" + "A" * 22,
                   "channelTitle": "Visitor", "publishedAt": "2026-10-28T00:00:00Z"}
        if audio is not None:
            snippet["defaultAudioLanguage"] = audio
        if caption is not None:
            snippet["defaultLanguage"] = caption
        return {"items": [{"id": "abcdefghijk", "snippet": snippet}]}

    def youtube_result(self, payload):
        fetch = Mock(side_effect=[{"items": [{"id": {"videoId": "abcdefghijk"}}]}, payload])
        rows, count = ss.youtube(fetch, "traditionalmarket", "en", time.monotonic() + 5, "fixture-key")
        self.assertEqual(fetch.call_count, 2)
        return rows

    def test_youtube_language_hint_is_not_evidence(self):
        self.assertEqual(self.youtube_result(self.youtube_payload()), [])
        self.assertEqual(self.youtube_result(self.youtube_payload(audio="ko", caption="ko")), [])
        self.assertEqual(self.youtube_result(self.youtube_payload(audio="en", desc="#other")), [])

    def test_youtube_audio_declaration_vs_caption(self):
        audio = self.youtube_result(self.youtube_payload(audio="en-US"))[0]
        self.assertEqual(audio["playbackLanguage"], "en")
        self.assertEqual(audio["recommendationScope"], "declared-audio")
        self.assertFalse(audio["playbackLanguageVerified"])
        caption = self.youtube_result(self.youtube_payload(caption="en"))[0]
        self.assertIsNone(caption["playbackLanguage"])
        self.assertEqual(caption["languageBasis"], "caption-only")

    def test_x_requires_exact_post_language_and_author(self):
        payload = {"data": [{"id": "12345", "text": "Visit #traditionalmarket", "author_id": "10", "lang": "en"},
                            {"id": "23456", "text": "Visit #traditionalmarket", "author_id": "10", "lang": "und"}],
                   "includes": {"users": [{"id": "10", "username": "visitor", "name": "Visitor"}]}}
        fetch = Mock(return_value=payload)
        rows, examined = ss.x_search(fetch, "traditionalmarket", "en", 1, "fixture-bearer")
        self.assertEqual((len(rows), examined), (1, 2))
        self.assertEqual(rows[0]["url"], "https://x.com/visitor/status/12345")
        self.assertEqual(rows[0]["languageBasis"], "post-text")
        self.assertEqual(fetch.call_args.args[2], {"Authorization": "Bearer fixture-bearer"})
        self.assertNotIn("fixture-bearer", json.dumps(rows))


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.now = 100000.0
        self.fetch = Mock(return_value=[status_post()])
        self.service = ss.SocialSearchService(env={}, fetch=self.fetch, clock=lambda: self.now)

    def test_public_path_no_credentials_and_real_counts(self):
        code, payload = self.service.search(query(platform="all"), "client")
        self.assertEqual(code, 200)
        self.assertEqual(len(payload["results"]), 1)
        status = {p["platform"]: p["status"] for p in payload["providers"]}
        self.assertEqual(status["mastodon"], "ok")
        self.assertEqual(status["youtube"], "not_configured")
        self.assertEqual(status["bluesky"], "external_only")
        self.fetch.assert_called_once()

    def test_cache_language_separation_expiration_and_copy(self):
        _, first = self.service.search(query(), "client")
        first["results"].clear()
        _, cached = self.service.search(query(), "client")
        self.assertTrue(cached["cached"])
        self.assertEqual(len(cached["results"]), 1)
        self.service.search(query(language="en"), "client")
        self.assertEqual(self.fetch.call_count, 2)
        self.now += self.service.CACHE_TTL + 1
        self.service.search(query(), "client")
        self.assertEqual(self.fetch.call_count, 3)

    def test_cache_is_bounded(self):
        for i in range(150):
            self.service.search(query(str(i), platform="instagram"), str(i))
        self.assertEqual(len(self.service.cache), self.service.CACHE_SIZE)
        self.fetch.assert_not_called()

    def test_budgets_and_per_client_limit(self):
        self.service.public_daily_limit = 1
        self.service.search(query(), "client")
        _, payload = self.service.search(query("other"), "client")
        self.assertEqual(payload["providers"][0]["status"], "budget_exhausted")
        self.assertEqual(self.fetch.call_count, 1)
        for _ in range(28):
            self.service.search(query(), "client")
        code, payload = self.service.search(query(), "client")
        self.assertEqual(code, 429)
        self.assertEqual(payload["retryAfter"], 60)
        self.now += 60
        self.assertEqual(self.service.search(query(), "client")[0], 200)

    def test_client_registry_bound(self):
        self.service.CLIENTS_MAX = 2
        self.assertTrue(self.service.allow_client("a"))
        self.assertTrue(self.service.allow_client("b"))
        self.assertFalse(self.service.allow_client("c"))
        self.assertEqual(len(self.service.clients), 2)
        self.assertNotIn("a", self.service.clients)

    def test_error_cooldown_no_retries_and_no_leaked_secret(self):
        self.fetch.side_effect = ss.ProviderError("auth_required")
        _, payload = self.service.search(query(), "a")
        self.assertEqual(payload["results"], [])
        self.assertEqual(payload["providers"][0]["status"], "auth_required")
        self.service.search(query("other"), "b")
        self.assertEqual(self.fetch.call_count, 1)
        secret_service = ss.SocialSearchService(env={"X_BEARER_TOKEN": "NEVER-LEAK-123", "YOUTUBE_API_KEY": "NEVER-LEAK-456"},
                                               fetch=Mock(side_effect=ValueError("NEVER-LEAK-123")))
        _, payload = secret_service.search(query(platform="x"), "a")
        self.assertNotIn("NEVER-LEAK", json.dumps(payload))
        self.assertNotIn("NEVER-LEAK", json.dumps(secret_service.config()))

    def test_disable_public_connector(self):
        s = ss.SocialSearchService(env={"SOCIAL_SEARCH_MASTODON": "0"}, fetch=self.fetch)
        _, payload = s.search(query(), "a")
        self.assertEqual(payload["providers"][0]["status"], "not_configured")
        self.fetch.assert_not_called()

    def test_concurrent_work_bound(self):
        self.service.slots.acquire()
        self.service.slots.acquire()
        try:
            code, payload = self.service.search(query(), "a")
            self.assertEqual(code, 503)
            self.assertEqual(payload["providers"][0]["status"], "busy")
            self.fetch.assert_not_called()
        finally:
            self.service.slots.release()
            self.service.slots.release()

    def test_invalid_query_makes_no_calls(self):
        self.assertEqual(self.service.search("tag=a&key=secret", "a")[0], 400)
        self.fetch.assert_not_called()

    def test_actual_english_search_false_positives_excluded(self):
        # Bounded original excerpts from the four public API false positives
        # observed 2026-10-28. All were declared en; none is a Korean-market post.
        examples = [
            ("115936538524702677", "https://mastodon.maobui.com/@vtc_news_bot/115936538496888914",
             'Nhiều tiểu thương tại các chợ truyền thống ở TP.HCM đang "làm mới mình"'),
            ("115507389288799189", "https://mastodon.maobui.com/@vtc_news_bot/115507389255483867",
             "Người tiêu dùng ưu tiên siêu thị, trung tâm mua sắm vì tâm lý sợ chọn nhầm hàng giả"),
            ("114908449567783060", "https://fed.brid.gy/r/https://bsky.app/profile/did:plc:qdhngzjysr3ojwcrugmgwatf/post/3lupnc2lzh22x",
             "Today is market day in Barcelos! 🎉 Discover the authenticity of one of Portugal’s most beautiful markets"),
            ("113038591682845463", "https://mastodon.social/@Roseylee/113038591682845463",
             "What Are the Long-Term Effects of Traditional Marketing on Brand Loyalty?")]
        self.fetch.return_value = [status_post(id=ident, url=url, language="en", content=text + " #TraditionalMarket",
                                               tags=[{"name": "TraditionalMarket"}]) for ident, url, text in examples]
        _, payload = self.service.search(query("traditionalmarket", "en"), "client")
        self.assertEqual(payload["results"], [])
        self.assertEqual(payload["providers"][0]["status"], "empty")
        self.assertEqual(payload["providers"][0]["excluded"], 4)
        for _, _, text in examples[:2]:
            self.assertFalse(ss.plausible_language(text, "en"))

    def test_retain_korean_market_photos_without_assigning_location(self):
        self.fetch.return_value = [status_post(language="en", content="I visited Gwangjang Market and photographed the food stalls. #traditionalmarket",
            tags=[{"name": "traditionalmarket"}], media_attachments=[{"type": "image", "preview_url": "https://files.mastodon.social/media_attachments/files/123/small/a.jpg"}])]
        _, payload = self.service.search(query("traditionalmarket", "en"), "client")
        self.assertEqual(len(payload["results"]), 1)
        row = payload["results"][0]
        self.assertEqual(row["eligibilityScope"], "korean-market-context")
        self.assertEqual(row["languageVerification"], "provider-language-with-script-sanity")
        self.assertEqual(row["languageBasis"], "caption-only")
        self.assertIsNone(row["marketId"])
        self.assertEqual(row["location"]["status"], "unknown")
        self.assertTrue(row["thumbnail"])

    def test_obvious_language_mismatch_even_with_korea_context(self):
        self.fetch.return_value = [status_post(language="en", content="서울 망원시장에서 맛있는 음식을 먹었어요. 한국 전통시장 방문 사진입니다. #traditionalmarket", tags=[{"name": "traditionalmarket"}])]
        _, payload = self.service.search(query("traditionalmarket", "en"), "client")
        self.assertEqual(payload["results"], [])


class EligibilityTests(unittest.TestCase):
    def test_place_plus_market_and_visit_context(self):
        for text in ["I visited a food market in Seoul.", "釜山の市場で屋台を食べ歩き。", "在韩国逛传统市场买了小吃。", "부산 전통시장에서 장보기", "Gwangjang Market"]:
            self.assertTrue(ss.korean_market_evidence(text), text)
        for text in ["Portugal market visit #traditionalmarket", "Seoul fashion #traditionalmarket", "Korean stock market trading", "Seoul market share marketing #traditionalmarket", "東門市場", "Traditional marketing"]:
            self.assertIsNone(ss.korean_market_evidence(text), text)

    def test_script_sanity_across_languages(self):
        for lang, text in [("ko", "서울 전통시장에서 맛있는 간식을 먹었어요"), ("ja", "ソウルの市場で屋台を食べ歩きました"), ("zh", "今天在韩国传统市场买了好吃的小吃"), ("en", "I visited the market in Seoul and ate delicious food")]:
            self.assertTrue(ss.plausible_language(text, lang), (lang, text))
        for lang, text in [("en", "서울 전통시장에서 맛있는 간식을 먹었어요"), ("en", "今天在韩国传统市场买了好吃的小吃"), ("ko", "I visited the market in Seoul"), ("ja", "今天在韩国传统市场买了好吃的小吃"), ("zh", "ソウルの市場で食べ歩きました"), ("en", "#traditionalmarket #Seoul")]:
            self.assertFalse(ss.plausible_language(text, lang), (lang, text))


class Response(io.BytesIO):
    def __init__(self, body, content_type="application/json"):
        super().__init__(body)
        self.headers = Message()
        self.headers["Content-Type"] = content_type


class TransportTests(unittest.TestCase):
    def request(self, response=None, error=None):
        opener = Mock()
        opener.open.side_effect = error
        opener.open.return_value = response
        with patch.object(ss.urllib.request, "build_opener", return_value=opener):
            value = ss.fetch_json(ss.ENDPOINTS["mastodon"] + "market", {"limit": 20}, {}, time.monotonic() + 2)
        return value, opener

    def test_json_response_and_timeout_bound(self):
        value, opener = self.request(Response(b"[]"))
        self.assertEqual(value, [])
        self.assertLessEqual(opener.open.call_args.kwargs["timeout"], 2)

    def test_body_size_bad_json_html_and_deadline(self):
        for response in [Response(b"x" * 1_048_577), Response(b"invalid"), Response(b"<html>", "text/html")]:
            with self.assertRaises(ss.ProviderError):
                self.request(response)
        with self.assertRaises(ss.ProviderError) as error:
            ss.fetch_json(ss.ENDPOINTS["x"], {}, {}, time.monotonic() - 1)
        self.assertEqual(error.exception.status, "timeout")

    def test_http_tls_and_timeout_mapping(self):
        for error, status in [
            (urllib.error.HTTPError("https://example.org/?key=SECRET", 403, "SECRET", {}, None), "auth_required"),
            (urllib.error.HTTPError("https://example.org/", 429, "limit", {}, None), "rate_limited"),
            (urllib.error.URLError(ssl.SSLCertVerificationError("secret")), "tls_error"),
            (TimeoutError("secret"), "timeout")]:
            with self.subTest(status=status), self.assertRaises(ss.ProviderError) as raised:
                self.request(error=error)
            self.assertEqual(raised.exception.status, status)
            self.assertNotIn("secret", str(raised.exception).lower())

    def test_arbitrary_url_and_redirect_blocked(self):
        with self.assertRaises(ss.ProviderError):
            ss.fetch_json("https://127.0.0.1/secret", {}, {}, time.monotonic() + 1)
        self.assertIsNone(ss.NoRedirect().redirect_request(None, None, 302, "", {}, "https://evil.org"))


class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0), server_module.Handler)
        cls.http.engagement = Engagement(Path(cls.temp.name) / "isolated.sqlite3", {"fixture-market"})
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()
        cls.temp.cleanup()

    def setUp(self):
        self.fetch = Mock(return_value=[status_post()])
        self.http.social_search = ss.SocialSearchService(env={}, fetch=self.fetch)

    def request(self, path, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.http.server_port, timeout=3)
        conn.request("GET", path, headers=headers or {})
        response = conn.getresponse()
        status, headers, body = response.status, dict(response.getheaders()), response.read()
        conn.close()
        return status, headers, json.loads(body)

    def test_contract_and_engagement_untouched(self):
        before = self.http.engagement.stats("fixture-market")
        code, headers, body = self.request("/api/social-search?" + query())
        self.assertEqual(code, 200)
        self.assertEqual(body["tag"], "전통시장")
        self.assertEqual(body["providers"][0]["count"], 1)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertNotIn("Set-Cookie", headers)
        self.assertEqual(self.http.engagement.stats("fixture-market"), before)
        code, _, body = self.request("/api/engagement?ids=fixture-market")
        self.assertEqual(code, 200)
        self.assertEqual(body["markets"]["fixture-market"], before)

    def test_config_is_no_network_and_cross_site_rejected(self):
        code, _, body = self.request("/api/social-search/config")
        self.assertEqual(code, 200)
        self.assertIn("mastodon", body["platforms"])
        self.fetch.assert_not_called()
        code, _, _ = self.request("/api/social-search?" + query(), {"Sec-Fetch-Site": "cross-site"})
        self.assertEqual(code, 403)
        self.fetch.assert_not_called()

    def test_invalid_query_and_no_query_logging(self):
        with patch.object(server_module.sys, "stderr", new_callable=io.StringIO) as log:
            code, _, _ = self.request("/api/social-search?tag=market&key=NEVER-LOG-THIS")
        self.assertEqual(code, 400)
        self.assertNotIn("NEVER-LOG-THIS", log.getvalue())
        self.fetch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
