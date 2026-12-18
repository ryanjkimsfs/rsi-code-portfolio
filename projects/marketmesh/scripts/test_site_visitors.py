"""Site visitor counting against a temporary database, never the preview database."""
import http.client
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from engagement import Engagement
spec = importlib.util.spec_from_file_location('visitor_test_server', ROOT / 'server.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class SiteVisitorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dbpath = Path(self.temp.name) / 'isolated.sqlite3'
        self.db = Engagement(self.dbpath, {'fixture-market'})
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), module.Handler)
        self.server.engagement = self.db
        self.server.rate_lock = threading.Lock()
        self.server.rate_minute = 0
        self.server.rate_counts = {}
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = 'http://127.0.0.1:' + str(self.server.server_port)
        self.env = patch.dict(os.environ, {'PUBLIC_ORIGIN': ''})
        self.env.start()

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()
        self.env.stop(); self.temp.cleanup()

    def request(self, method='GET', cookie='', payload=None, origin=None):
        headers = {'Origin': origin if origin is not None else self.origin, 'X-MarketMesh-Request': '1'}
        if cookie: headers['Cookie'] = cookie
        body = None
        if payload is not None:
            headers['Content-Type'] = 'application/json'; body = json.dumps(payload)
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port)
        connection.request(method, '/api/site/visitors', body=body, headers=headers)
        response = connection.getresponse()
        result = response.status, dict(response.getheaders()), json.loads(response.read())
        connection.close()
        return result

    def test_http_real_zero_cookie_reuse_and_new_browser(self):
        status, headers, data = self.request()
        self.assertEqual(status, 200)
        self.assertEqual(data['visitors'], 0)
        self.assertEqual(data['basis'], 'browser')
        self.assertEqual(headers['Cache-Control'], 'no-store')
        cookie = headers['Set-Cookie'].split(';')[0]
        self.assertIn('HttpOnly', headers['Set-Cookie'])
        self.assertEqual(self.request('POST', cookie, {'record': True})[2]['visitors'], 1)
        self.assertEqual(self.request('POST', cookie, {'record': True})[2]['visitors'], 1)
        self.assertNotIn('Set-Cookie', self.request(cookie=cookie)[1])
        second = self.request()[1]['Set-Cookie'].split(';')[0]
        self.assertEqual(self.request('POST', second, {'record': True})[2]['visitors'], 2)
        self.assertEqual(self.request()[2]['visitors'], 2, 'Reading must never add a visit')
        reopened = Engagement(self.dbpath, {'fixture-market'})
        self.assertEqual(reopened.site_stats(), self.db.site_stats(), 'Totals persist over restarts')

    def test_cookie_origin_and_body_required(self):
        cookie = self.request()[1]['Set-Cookie'].split(';')[0]
        self.assertEqual(self.request('POST', '', {'record': True})[0], 401)
        self.assertEqual(self.request('POST', 'mm_visitor=forged', {'record': True})[0], 401)
        self.assertEqual(self.request('POST', cookie, {'record': True}, 'https://elsewhere.test')[0], 403)
        self.assertEqual(self.request('POST', cookie, {'record': 'true'})[0], 400)
        self.assertEqual(self.request('POST', cookie, [])[0], 400)
        self.assertEqual(self.db.site_stats()['visitors'], 0)

    def test_concurrency_deduplication_and_independent_market_totals(self):
        self.db.view('fixture-market', 'existing', '2026-11-02')
        self.db.like('fixture-market', 'existing', True)
        self.assertEqual(self.db.site_stats()['visitors'], 0, 'Historical market views are not site visitors')
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(lambda _: self.db.site_visit('same-browser', '2026-11-03'), range(20)))
        self.assertEqual(self.db.site_stats()['visitors'], 1)
        self.assertEqual(self.db.site_visit('same-browser', '2026-11-04')['visitors'], 1)
        self.assertEqual(self.db.stats('fixture-market'), {'views': 1, 'likes': 1, 'liked': False})

if __name__ == '__main__': unittest.main()
