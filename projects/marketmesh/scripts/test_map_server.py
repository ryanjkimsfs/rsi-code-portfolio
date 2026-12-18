"""Isolated map-config and gzip HTTP tests. No application database or API calls."""
import gzip
import http.client
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT))
spec = importlib.util.spec_from_file_location("map_test_server", PROJECT / "server.py")
server_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server_module)


class MapServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name).resolve()
        cls.original_root = server_module.ROOT
        server_module.ROOT = cls.root
        (cls.root / "assets/data").mkdir(parents=True)
        cls.payload = json.dumps({"markets": ["fixture"]}).encode()
        cls.json_file = cls.root / "assets/data/fixture.json"
        cls.json_file.write_bytes(cls.payload)
        cls.sidecar = cls.json_file.with_suffix(".json.gz")
        cls.sidecar.write_bytes(gzip.compress(cls.payload))
        (cls.root / ".env").write_text("SECRET=not-public")
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), server_module.Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        server_module.ROOT = cls.original_root
        cls.temp.cleanup()

    def request(self, path="/assets/data/fixture.json", headers=None, method="GET"):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        result = response.status, dict(response.getheaders()), response.read()
        connection.close()
        return result

    def test_public_config_only(self):
        with patch.dict(os.environ, {"NAVER_MAPS_CLIENT_ID": " public-id ", "NAVER_MAPS_CLIENT_SECRET": "must-not-leak", "XAI_API_KEY": "must-not-leak"}):
            status, headers, body = self.request("/api/map-config?v=1")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"naverClientId": "public-id"})
        self.assertEqual(headers["Cache-Control"], "no-store")

    def test_missing_config_is_explicit(self):
        with patch.dict(os.environ, {"NAVER_MAPS_CLIENT_ID": ""}):
            self.assertEqual(json.loads(self.request("/api/map-config")[2]), {"naverClientId": ""})

    def test_gzip_negotiation(self):
        for encoding in ["gzip", "br, gzip;q=0.5", "*;q=1", "GZIP"]:
            status, headers, body = self.request(headers={"Accept-Encoding": encoding})
            self.assertEqual(status, 200)
            self.assertEqual(headers["Content-Encoding"], "gzip")
            self.assertEqual(headers["Content-Type"], "application/json")
            self.assertEqual(headers["Vary"], "Accept-Encoding")
            self.assertEqual(int(headers["Content-Length"]), len(body))
            self.assertEqual(gzip.decompress(body), self.payload)

    def test_identity_and_explicit_gzip_refusal(self):
        for encoding in ["identity", "br", "gzip;q=0", "*;q=1, gzip;q=0", "gzip;q=invalid", "gzip;q=2"]:
            status, headers, body = self.request(headers={"Accept-Encoding": encoding})
            self.assertEqual(status, 200)
            self.assertNotIn("Content-Encoding", headers)
            self.assertEqual(headers["Vary"], "Accept-Encoding")
            self.assertEqual(body, self.payload)

    def test_head_and_query(self):
        status, headers, body = self.request("/assets/data/fixture.json?v=1", {"Accept-Encoding": "gzip"}, "HEAD")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Encoding"], "gzip")
        self.assertEqual(body, b"")

    def test_range_remains_identity(self):
        status, headers, body = self.request(headers={"Accept-Encoding": "gzip", "Range": "bytes=0-4"})
        self.assertEqual(status, 206)
        self.assertNotIn("Content-Encoding", headers)
        self.assertEqual(body, self.payload[:5])

    def test_stale_sidecar_ignored(self):
        original = self.sidecar.stat().st_mtime
        try:
            os.utime(self.sidecar, (1, 1))
            self.assertNotIn("Content-Encoding", self.request(headers={"Accept-Encoding": "gzip"})[1])
        finally:
            os.utime(self.sidecar, (original, original))

    def test_sidecar_cannot_expose_private_file_inside_root(self):
        secret = self.root / "server.py"
        secret.write_bytes(b"private-source")
        self.sidecar.unlink()
        self.sidecar.symlink_to(secret)
        try:
            self.assertEqual(self.request(headers={"Accept-Encoding": "gzip"})[2], self.payload)
        finally:
            self.sidecar.unlink()
            self.sidecar.write_bytes(gzip.compress(self.payload))

    def test_private_paths_and_sidecar_symlink_blocked(self):
        for path in ["/.env", "/assets/../.env", "/assets/%2e%2e/.env", "/assets/data/fixture.json.gz"]:
            self.assertEqual(self.request(path, {"Accept-Encoding": "gzip"})[0], 404)
        with tempfile.TemporaryDirectory() as outside:
            secret = Path(outside) / "secret.gz"
            secret.write_bytes(b"must-not-leak")
            self.sidecar.unlink()
            self.sidecar.symlink_to(secret)
            try:
                self.assertEqual(self.request(headers={"Accept-Encoding": "gzip"})[2], self.payload)
            finally:
                self.sidecar.unlink()
                self.sidecar.write_bytes(gzip.compress(self.payload))


if __name__ == "__main__":
    unittest.main()
