// Run with NODE_PATH pointing at an existing Playwright installation.
// All engagement requests are fixtures; public view/like totals are never changed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const base = 'http://127.0.0.1:8000';
const out = path.resolve(__dirname, '../../outputs/embedded-markets-20261103');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, geolocation: { latitude: 37.5665, longitude: 126.978 }, permissions: ['geolocation'] });
    let liked = false;
    await context.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/site/visitors') return route.fulfill({ json: { visitors: 9, since: '2026-11-03', basis: 'browser' } });
      if (url.pathname === '/api/site/views') return route.fulfill({ json: { views: 12, visits: 9, visitBasis: 'page_load', since: '2026-11-03', basis: 'page_and_click' } });
      if (url.pathname === '/api/map-config') return route.fulfill({ json: { naverClientId: '' } });
      if (url.pathname.endsWith('/like')) liked = route.request().postDataJSON().liked;
      return route.fulfill({ json: { views: 12, likes: liked ? 4 : 3, liked, markets: Object.fromEntries((url.searchParams.get('ids') || '').split(',').map(id => [id, { views: 12, likes: 3 }])) } });
    });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/index.html?q=' + encodeURIComponent('남대문시장'), { waitUntil: 'domcontentloaded' });
    const row = page.locator('#marketListResults button').first();
    await row.waitFor();
    await page.locator('[data-site-views]').filter({ hasText: '12' }).waitFor();
    assert.equal(await page.locator('#siteViewCount').textContent(), '조회수12');
    await page.locator('[data-site-total]').filter({ hasText: /^9$/ }).waitFor();
    assert.equal(await page.locator('#siteVisitorCount').textContent(), '방문자수9');
    assert.equal(await page.locator('#siteVisitorCount + #siteViewCount').count(), 1);
    assert.equal(await page.locator('[data-site-count-note], [data-site-views-note]').count(), 0);
    assert((await page.locator('#mm-footer').innerText()).includes('전통시장 활성화를 위한 사회공헌 프로젝트'));
    assert(!(await page.locator('#mm-footer').innerText()).includes('KSEF'));
    assert.equal(await page.locator('#mm-footer a[href*="market.html"]').count(), 0);
    assert.equal(await page.locator('.nearby-search-title').innerText(), '가까운 시장 찾기');
    assert.equal(await page.locator('#resultsTitle').innerText(), '시장 검색 결과');
    assert.equal(await page.locator('.home-data-note').count(), 0);
    assert.equal(await page.locator('label[for="nearbyRadius"] span').innerText(), '거리 반경 이내');
    assert.equal(await page.locator('.location-actions #nearbyRadius').count(), 1);
    assert.equal(await row.locator('.row-address + .market-phone').count(), 1);
    assert((await row.locator('.market-phone').innerText()).includes(JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data/markets.json'), 'utf8')).markets.find(m => m.id === 'kr-4fbcea9988d9c27c').phone));
    assert.equal(await row.locator('.row-meta').innerText(), '시장 안 가게들 정보 보기');
    assert.equal(await row.locator('a').count(), 0, 'No nested phone links inside result buttons');
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 1100 });
      const near = await page.locator('#useLocation').boundingBox();
      const radius = await page.locator('#nearbyRadius').boundingBox();
      assert(radius.x > near.x + near.width, 'Radius stays beside Near me');
      assert(Math.abs(radius.y - near.y) < 2, 'Controls align');
      assert(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
      await page.locator('.home-result-panel').screenshot({ path: path.join(out, 'filters-' + width + '.png') });
    }
    await row.click();
    await page.locator('#previewMarketSite iframe').waitFor();
    assert.equal(await page.locator('.market-site-address + a.market-phone').count(), 1);
    await page.locator('[data-site-shops]').click();
    await page.locator('#previewTitle').waitFor();
    assert.equal(await page.locator('.preview-address + a.market-phone').count(), 1);
    await page.locator('#backToMap').click();
    await page.locator('#resetDiscovery').click();
    await page.locator('#nearbyRadius').selectOption('1');
    await page.locator('#useLocation').click();
    await page.locator('#forgetLocation:not([hidden])').waitFor();
    assert(!page.url().includes('37.5665'), 'Location remains private');
    const nearCount = await page.locator('#marketResultCount').innerText();
    await page.locator('#nearbyRadius').selectOption('25');
    assert.notEqual(await page.locator('#marketResultCount').innerText(), nearCount, 'Radius changes results');

    await page.goto(base + '/market.html?m=kr-4fbcea9988d9c27c', { waitUntil: 'domcontentloaded' });
    await page.locator('#nationalDetail[aria-busy="false"]').waitFor();
    await page.locator('#publicLike:not([disabled])').waitFor();
    assert.equal(await page.locator('.national-address + a.market-phone').count(), 1);
    assert.equal(await page.locator('#marketShops h2').innerText(), '시장 내 가게들');
    assert.equal(await page.locator('#refreshCounts').count(), 0);
    assert(!(await page.locator('#marketEngagement').innerText()).includes('모든 방문자'));
    assert((await page.locator('#publicViews').innerText()).includes('12'));
    await page.locator('#publicLike').click();
    await page.locator('#publicLike[aria-pressed="true"]').waitFor();
    assert((await page.locator('#publicLike').innerText()).includes('4'));
    assert.equal(await page.getByText('점포 원문', { exact: false }).count(), 0);
    assert((await page.locator('.vendor-source').first().innerText()).startsWith('출처: '));
    const shop = await page.locator('.verified-vendor h3 a').first().getAttribute('href');
    await page.goto(base + '/' + shop, { waitUntil: 'domcontentloaded' });
    await page.locator('#shopDetail[aria-busy="false"]').waitFor();
    assert((await page.locator('.vendor-source').innerText()).startsWith('출처: '));
    await page.locator('#mm-lang').selectOption('en');
    await page.locator('html[lang="en"]').waitFor();
    await page.locator('#shopDetail[aria-busy="false"]').waitFor();
    assert((await page.locator('.vendor-source').innerText()).startsWith('Source: '));
    assert.equal(await page.getByText('Shop source', { exact: false }).count(), 0);

    const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data/markets.json'), 'utf8'));
    const missing = data.markets.find(market => !market.phone && market.province === '서울특별시');
    await page.goto(base + '/market.html?m=' + missing.id, { waitUntil: 'domcontentloaded' });
    await page.locator('#nationalDetail[aria-busy="false"]').waitFor();
    assert.equal(await page.locator('.national-address + .market-phone').innerText(), 'Phone number unavailable');
    assert.equal(await page.locator('.national-address + a.market-phone').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: nearby headings/radius placement and filtering, address/phone order, missing-phone state, source labels in Korean/English, removed source/refresh copy, working public views/likes, responsive layouts and no unhandled errors.');
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
