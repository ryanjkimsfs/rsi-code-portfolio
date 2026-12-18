"""Offline API ingestion checks. Temporary databases and fixture responses only."""
import copy
import http.client
import json
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from email.utils import format_datetime
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from media_sync import MediaSync, ProviderError, read_settings, stamp, DAY
from social_search import SocialSearchService
import server as web

NOW = datetime(2026, 11, 18, 9, tzinfo=timezone.utc).timestamp()
MARKETS = [
    {"id": "mapo", "name": "마포농수산물시장", "province": "서울특별시", "district": "마포구"},
    {"id": "seoul", "name": "중앙시장", "province": "서울특별시", "district": "중구"},
    {"id": "busan", "name": "중앙시장", "province": "부산광역시", "district": "동구"},
]


def video():
    return {"id": "test1234567", "snippet": {
        "title": "마포농수산물시장 방문", "description": "서울특별시 마포구 마포농수산물시장",
        "defaultAudioLanguage": "ko-KR", "publishedAt": stamp(NOW - DAY),
        "channelTitle": "Fixture creator", "channelId": "fixture", "liveBroadcastContent": "none"},
        "status": {"privacyStatus": "public", "embeddable": True}, "contentDetails": {}}


def article():
    return {"title": "<b>마포농수산물시장</b> 새 소식", "description": "서울 마포구 시장 행사에 관한 테스트 기사",
            "originallink": "https://news.example.org/article",
            "pubDate": format_datetime(datetime.fromtimestamp(NOW - DAY, timezone.utc))}


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.now = NOW
        self.env = {"MARKET_MEDIA_DB": str(Path(self.temp.name) / "media.sqlite3")}
        self.calls = []
        self.responses = []
        def fetch(endpoint, params, headers):
            self.calls.append((endpoint, params, headers))
            response = self.responses.pop(0)
            if isinstance(response, Exception):
                raise response
            return response
        self.fetch = fetch
        self.service = MediaSync(root=Path(self.temp.name), markets=MARKETS, settings=lambda: self.env,
                                 fetch=fetch, clock=lambda: self.now)
        self.market = MARKETS[0]

    def tearDown(self):
        self.service.close()
        self.temp.cleanup()

    def keyed(self):
        self.env.update(YOUTUBE_API_KEY="private-youtube-fixture", NAVER_SEARCH_CLIENT_ID="private-client-fixture",
                        NAVER_SEARCH_CLIENT_SECRET="private-secret-fixture")
        self.service.refresh_settings()

    def test_missing_keys_and_public_reads_do_not_fetch(self):
        self.assertEqual(self.service.run()["youtube"]["status"], "not_configured")
        self.assertFalse(self.service.status()["providers"]["naver"]["configured"])
        self.assertEqual(self.service.feed()["posts"], [])
        self.assertEqual(self.calls, [])

    def test_exact_and_ambiguous_market_names(self):
        self.assertEqual(self.service.match(self.market, "마포농수산물시장 방문"), "")
        self.assertTrue(self.service.match(self.market, "마포 시장 방문"))
        self.assertTrue(self.service.match(MARKETS[1], "중앙시장 방문"))
        self.assertEqual(self.service.match(MARKETS[1], "서울특별시 중구 중앙시장 방문"), "")
        self.assertTrue(self.service.match(MARKETS[2], "서울특별시 중구 중앙시장 방문"))
        self.assertTrue(self.service.match(MARKETS[1], "서울 중구 신중앙시장 방문"))

    def test_audio_metadata_not_title_controls_language(self):
        item = video()
        item["snippet"].pop("defaultAudioLanguage")
        self.service.save("youtube", self.market, [item])
        self.assertEqual(self.service.feed()["posts"], [])
        with self.service.connect() as db:
            self.assertEqual(db.execute("SELECT reason FROM media").fetchone()[0], "audio_language_unconfirmed")
        item["snippet"]["defaultAudioLanguage"] = "en-US"
        self.service.save("youtube", self.market, [item])
        self.assertEqual(self.service.feed()["posts"][0]["language"], "en")

    def test_restricted_or_malformed_videos_are_not_published(self):
        variants = []
        for key, value in [("embeddable", False), ("privacyStatus", "private")]:
            item = video(); item["status"][key] = value; variants.append(item)
        item = video(); item["contentDetails"]["regionRestriction"] = {"blocked": ["KR"]}; variants.append(item)
        item = video(); item["snippet"]["publishedAt"] = "2026-02-30"; variants.append(item)
        item = video(); item["snippet"]["liveBroadcastContent"] = "upcoming"; variants.append(item)
        for item in variants:
            with self.subTest(item=item):
                self.service.save("youtube", self.market, [item])
                self.assertEqual(self.service.feed()["posts"], [])
        self.service.save("youtube", self.market, [{"id": [], "snippet": None}])
        self.assertEqual(self.service.feed()["posts"], [])

    def test_article_cleaning_deduplication_and_invalid_links(self):
        item = article()
        self.service.save("naver", self.market, [item, copy.deepcopy(item)])
        links = self.service.feed()["links"]
        self.assertEqual(len(links), 1)
        self.assertEqual(links[0]["title"], "마포농수산물시장 새 소식")
        self.assertEqual(links[0]["publisher"], "news.example.org")
        self.assertEqual(links[0]["summaryLanguage"], "ko")
        item["originallink"] = "javascript:alert(1)"
        self.assertIsNone(self.service.candidate("naver", self.market, item))

    def test_feed_expires_without_worker_and_sweep_purges(self):
        self.service.save("youtube", self.market, [video()])
        self.now += 29 * DAY
        self.assertEqual(self.service.feed()["posts"], [])
        self.service.run()
        with self.service.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM media").fetchone()[0], 0)

    def test_quota_persists_and_is_shared_with_interactive_search(self):
        self.env["MARKET_MEDIA_YOUTUBE_DAILY_LIMIT"] = "2"
        self.service.refresh_settings()
        self.assertTrue(self.service.reserve("youtube"))
        other = MediaSync(root=Path(self.temp.name), markets=MARKETS, settings=lambda: self.env, clock=lambda:self.now)
        self.assertTrue(other.reserve("youtube"))
        self.assertFalse(self.service.reserve("youtube"))
        social = SocialSearchService(env={}, quota_reserver=lambda p: other.reserve(p, "interactive"), clock=lambda:100)
        for _ in range(20): self.assertTrue(other.reserve("youtube", "interactive"))
        self.assertEqual(social.reserve("youtube"), "budget_exhausted")
        self.now += DAY
        self.assertTrue(self.service.reserve("youtube"))

    def test_fetch_uses_fixed_endpoints_headers_and_saves_real_results(self):
        self.keyed()
        self.responses = [{"items": [{"id": {"videoId": "test1234567"}}]}, {"items": [video()]}]
        report = self.service.run("mapo", "youtube", max_youtube=1)
        self.assertEqual(report["youtube"]["accepted"], 1)
        self.assertEqual(len(self.calls), 2)
        self.assertNotIn("key", self.calls[0][1])
        self.assertEqual(self.calls[0][2]["X-Goog-Api-Key"], self.env["YOUTUBE_API_KEY"])
        self.assertEqual(self.calls[0][1]["order"], "date")
        self.assertNotIn("private-youtube-fixture", json.dumps(self.service.status()))
        self.assertNotIn("private-youtube-fixture", json.dumps(self.service.feed()))

    def test_error_backoff_and_new_credentials_wake_worker(self):
        self.keyed()
        self.responses = [ProviderError("auth_required")]
        self.assertEqual(self.service.run("mapo", "youtube")["youtube"]["status"], "auth_required")
        self.service.run("mapo", "youtube")
        self.assertEqual(len(self.calls), 1)
        self.service.next_run = NOW + DAY
        self.env["YOUTUBE_API_KEY"] = "replacement-fixture"
        self.service.status()
        self.assertEqual(self.service.next_run, 0)
        self.assertEqual(self.service.status()["providers"]["youtube"]["status"], "awaiting_first_sync")

    def test_deleted_video_revalidation_removes_entry(self):
        self.keyed()
        self.service.save("youtube", self.market, [video()])
        self.now += DAY + 1
        self.responses = [{"items": []}]
        self.service.revalidate_youtube("test-lease")
        self.assertEqual(self.service.feed()["posts"], [])

    def test_transaction_lease_prevents_duplicate_sweep(self):
        self.assertTrue(self.service.lease("first"))
        other = MediaSync(root=Path(self.temp.name), markets=MARKETS, settings=lambda: self.env, clock=lambda:self.now)
        self.assertEqual(other.run(), {"status": "busy"})
        self.now += 301
        self.assertTrue(other.lease("second"))

    def test_private_config_precedence_without_exposing_values(self):
        root = Path(self.temp.name)
        (root / ".env").write_text("YOUTUBE_API_KEY=project-fixture\n")
        private = root / "private.env"; private.write_text("YOUTUBE_API_KEY=\nNAVER_SEARCH_CLIENT_ID=private-id\n")
        env = {"MARKET_MEDIA_ENV_FILE": str(private)}
        self.assertEqual(read_settings(root, env)["YOUTUBE_API_KEY"], "")
        env["YOUTUBE_API_KEY"] = "process-fixture"
        self.assertEqual(read_settings(root, env)["YOUTUBE_API_KEY"], "process-fixture")

    def test_scoped_http_reads_never_call_provider(self):
        self.service.save("youtube", self.market, [video()])
        server = ThreadingHTTPServer(("127.0.0.1", 0), web.Handler)
        server.media_sync = self.service
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        try:
            for suffix, expected in [("",200),("?marketId=mapo",200),("?marketId=busan",200),
                                     ("?marketId=missing",404),("?x=wrong",400),("?marketId=mapo&marketId=busan",400)]:
                conn = http.client.HTTPConnection("127.0.0.1", server.server_port)
                conn.request("GET", "/api/market-media" + suffix)
                response = conn.getresponse(); data = json.loads(response.read()); conn.close()
                self.assertEqual(response.status, expected)
                if suffix == "?marketId=busan": self.assertEqual(data["posts"], [])
            self.assertEqual(self.calls, [])
        finally:
            server.shutdown(); server.server_close(); thread.join()


if __name__ == "__main__":
    unittest.main()
