// Real HTTP/browser integration with an isolated database and all external requests blocked.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
(async () => {
  const root = path.resolve(__dirname, '..');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'marketmesh-visitors-'));
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const base = 'http://127.0.0.1:' + port;
  const server = spawn('python3', ['-B', 'server.py'], { cwd: root, env: { ...process.env,MARKET_MEDIA_AUTO_SYNC:'0',MARKET_MEDIA_DB:path.join(temp,'media.sqlite3'),YOUTUBE_API_KEY:'',NAVER_SEARCH_CLIENT_ID:'',NAVER_SEARCH_CLIENT_SECRET:'', PORT: String(port), HOST: '127.0.0.1', PUBLIC_ORIGIN: '', MARKET_DB: path.join(temp, 'test.sqlite3'), XAI_API_KEY: '', NAVER_MAPS_CLIENT_ID: '' }, stdio: 'ignore' });
  let browser;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      try { ready = (await fetch(base + '/api/health')).ok; if (ready) break; } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(ready, 'Isolated server starts');
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const errors = [], sent = [];
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    let dropNext = false;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/site/views' && route.request().method() === 'POST') {
        sent.push(route.request().postDataJSON());
        if (dropNext) { dropNext = false; await route.fetch(); return route.abort(); }
      }
      return route.continue();
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    const marketId = 'kr-4fbcea9988d9c27c';
    const stats = async () => ({ site: await (await fetch(base + '/api/site/views')).json(), market: await (await fetch(base + '/api/markets/' + marketId + '/engagement')).json() });
    async function totals(site, market) {
      let actual;
      for (let i = 0; i < 100; i++) {
        actual = await stats();
        if (actual.site.views === site && actual.market.views === market) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.deepEqual([actual.site.views, actual.market.views], [site, market]);
    }
    await page.goto(base + '/index.html?q=' + encodeURIComponent('남대문시장'), { waitUntil: 'domcontentloaded' });
    await totals(1, 0);
    await page.locator('[data-site-views]').filter({ hasText: /^1$/ }).waitFor();
    await page.locator('#marketListResults [data-market="' + marketId + '"]').click();
    await totals(2, 1);
    await page.locator('[data-site-shops]').click();
    await page.locator('[data-preview-vendor]').first().waitFor();
    await totals(3, 2);
    // Shop phone labels use each shop's own data, never the market contact.
    const shown = await page.locator('[data-preview-vendor]').evaluateAll(nodes => nodes.map(n => ({ id: n.dataset.previewVendor, phone: n.querySelector('.market-phone').textContent })));
    const expected = await page.evaluate(async () => Object.fromEntries((await MM.national.load()).vendors.map(v => [v.id, v.phone])));
    for (const item of shown) assert(item.phone.includes(expected[item.id] || '전화번호 정보 없음'));
    assert.equal(await page.locator('[data-preview-vendor] a').count(), 0);
    await page.locator('[data-preview-vendor]').first().click(); await totals(4, 3);
    await page.locator('[data-preview-market]').click(); await totals(5, 4);
    await page.locator('#backToMap').click(); await totals(6, 5);
    await page.locator('.leaflet-control-zoom-in').click(); await totals(7, 6);
    // General filters affect the site count, without inflating an unrelated market.
    await page.locator('[data-category="produce"]').click(); await totals(8, 6);
    await page.locator('#resetDiscovery').click(); await totals(9, 6);
    // Script-generated events are not real visitor clicks.
    await page.evaluate(() => document.querySelector('[data-category="produce"]').click());
    await totals(9, 6);
    // A new page and an outgoing navigation click are two distinct counted actions.
    await page.goto(base + '/index.html?q=' + encodeURIComponent('남대문시장'), { waitUntil: 'domcontentloaded' });
    await totals(10, 6);
    await page.locator('#marketListResults [data-market="' + marketId + '"]').click(); await totals(11, 7);
    await page.locator('[data-site-shops]').click(); await totals(12, 8);
    await page.locator('.preview-page-link a.btn--primary').click();
    await page.waitForURL('**/market.html?m=' + marketId);
    await page.locator('#publicLike:not([disabled])').waitFor();
    await totals(14, 10);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#publicLike:not([disabled])').waitFor();
    await totals(15, 11);
    assert.equal((await (await fetch(base + '/api/site/visitors')).json()).visitors, 1);
    // Simulate the response being lost after a write, then let the client retry.
    dropNext = true;
    await page.locator('#publicLike').click();
    await totals(16, 12);
    for (let i = 0; i < 100; i++) {
      const ids = sent.flatMap(p => p.events.map(e => e.id));
      if (ids.length > new Set(ids).size && await page.locator('#publicViews').innerText().then(t => /12/.test(t))) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await totals(16, 12);
    const lastClick = sent.flatMap(p => p.events).filter(e => e.kind === 'click').at(-1).id;
    assert(sent.flatMap(p => p.events).filter(e => e.id === lastClick).length >= 2, 'Lost response was actually retried');
    assert((await page.locator('#publicViews').innerText()).includes('12'), 'Market view badge updates without manual refresh');
    await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
    await totals(17, 12);
    const media = page.locator('article[data-content-market] .media-play').first();
    await media.waitFor();
    const mediaMarket = await media.evaluate(node => node.closest('[data-content-market]').dataset.contentMarket);
    const mediaStats = async () => (await (await fetch(base + '/api/markets/' + mediaMarket + '/engagement')).json()).views;
    const beforeMedia = await mediaStats();
    await media.click();
    for (let i = 0; i < 100 && await mediaStats() !== beforeMedia + 1; i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(await mediaStats(), beforeMedia + 1, 'Homepage video opening belongs to its sourced market');
    assert.equal((await stats()).site.views, 18);
    assert.deepEqual(errors, []);
    console.log('PASS: site/market page and feature views, repeated clicks, map zoom, native shop phones, outgoing navigation, reloads, no synthetic clicks, one visitor, no legacy double counting, market-linked video opening, and exactly-once lost-response replay. Temporary DB only.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await new Promise(resolve => server.once('exit', resolve));
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
