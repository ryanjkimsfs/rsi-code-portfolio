"""Isolated tests for click/page views; no writes to the preview database."""
import http.client
import json
from concurrent.futures import ThreadPoolExecutor
from test_site_visitors import SiteVisitorTests

class ViewEventTests(SiteVisitorTests):
    def test_reload_counts_visits_but_clicks_and_retries_do_not(self):
        page = {'id': '1'*32, 'kind': 'page', 'market': None}
        first = self.db.record_events('same-browser', [page], '2026-11-18')
        self.assertEqual(first['visits'], 1)
        self.assertEqual(first['visitBasis'], 'page_load')
        self.assertEqual(self.db.record_events('same-browser', [page], '2026-11-18')['visits'], 1)
        reload = dict(page, id='2'*32)
        self.assertEqual(self.db.record_events('same-browser', [reload], '2026-11-18')['visits'], 2)
        click = {'id': '3'*32, 'kind': 'click', 'market': 'fixture-market'}
        totals = self.db.record_events('same-browser', [click], '2026-11-18')
        self.assertEqual((totals['visits'], totals['views']), (2, 3))
        page['market'] = 'fixture-market'
        self.assertEqual(self.db.record_events('same-browser', [page], '2026-11-18')['visits'], 2)
        self.assertEqual(self.db.site_views()['visits'], 2, 'Reading counters does not add a visit')

    def views_request(self, events=None, cookie='', origin=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port)
        headers = {'Origin': self.origin if origin is None else origin, 'X-MarketMesh-Request': '1', 'Cookie': cookie}
        body = None
        if events is not None:
            body = json.dumps({'events': events}); headers['Content-Type'] = 'application/json'
        connection.request('POST' if events is not None else 'GET', '/api/site/views', body=body, headers=headers)
        response = connection.getresponse(); result = response.status, json.loads(response.read()); connection.close()
        return result

    def test_each_click_counts_but_retries_do_not(self):
        cookie = self.request()[1]['Set-Cookie'].split(';')[0]
        self.assertEqual(self.views_request()[1]['views'], 0)
        events = [{'id': 'a'*32, 'kind': 'click', 'market': 'fixture-market'}, {'id': 'b'*32, 'kind': 'click', 'market': 'fixture-market'}]
        code, data = self.views_request(events, cookie)
        self.assertEqual(code, 200); self.assertEqual(data['views'], 2)
        self.assertEqual(data['markets']['fixture-market']['views'], 2)
        self.assertEqual(self.views_request(events, cookie)[1]['views'], 2)
        self.assertEqual(self.views_request()[1]['views'], 2, 'Reads never add views')
        self.assertEqual(self.db.site_stats()['visitors'], 0, 'Views do not synthesize visitor records')

    def test_late_page_market_and_legacy_totals(self):
        self.db.view('fixture-market', 'before', '2026-11-02')
        event = {'id': 'c'*32, 'kind': 'page', 'market': None}
        self.assertEqual(self.db.record_events('browser', [event], '2026-11-03')['views'], 1)
        event['market'] = 'fixture-market'
        result = self.db.record_events('browser', [event], '2026-11-03')
        self.assertEqual(result['views'], 1, 'Attach market without another global view')
        self.assertEqual(result['markets']['fixture-market']['views'], 2, 'Keep historical market views')
        self.assertEqual(self.db.record_events('browser', [event], '2026-11-03')['views'], 1)
        self.assertEqual(self.db.stats('fixture-market')['views'], 2)
        self.db.record_events('other-browser', [{'id': 'd'*32, 'kind': 'page', 'market': None}], '2026-11-03')
        self.db.record_events('browser', [{'id': 'd'*32, 'kind': 'page', 'market': 'fixture-market'}], '2026-11-03')
        self.assertEqual(self.db.stats('fixture-market')['views'], 2, 'Cannot reassign another visitor event')

    def test_validation_is_atomic_and_origin_cookie_are_required(self):
        cookie = self.request()[1]['Set-Cookie'].split(';')[0]
        valid = {'id': 'e'*32, 'kind': 'click', 'market': 'fixture-market'}
        self.assertEqual(self.views_request([valid], origin='https://elsewhere.test', cookie=cookie)[0], 403)
        self.assertEqual(self.views_request([valid])[0], 401)
        self.assertEqual(self.views_request([valid, {'id': 'f'*32, 'kind': 'click', 'market': 'unknown'}], cookie)[0], 404)
        self.assertEqual(self.db.site_views()['views'], 0)
        for invalid in [[], [valid]*21, [{'id':'bad','kind':'click'}], [{'id':'a'*32,'kind':'arbitrary'}]]:
            self.assertEqual(self.views_request(invalid, cookie)[0], 400)
        self.assertEqual(self.db.site_views()['views'], 0)

    def test_concurrent_replay_counts_once(self):
        event = {'id': 'f'*32, 'kind': 'click', 'market': 'fixture-market'}
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(lambda _: self.db.record_events('browser', [event], '2026-11-03'), range(20)))
        self.assertEqual(self.db.site_views()['views'], 1)
        self.assertEqual(self.db.stats('fixture-market')['views'], 1)

if __name__ == '__main__':
    import unittest
    unittest.main()
