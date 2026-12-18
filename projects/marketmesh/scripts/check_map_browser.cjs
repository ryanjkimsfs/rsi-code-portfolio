// Run against a local server: MAP_TEST_URL=http://127.0.0.1:8000 node scripts/check_map_browser.cjs
// Requires an existing Playwright installation and Chrome; all market/location
// fixtures and provider responses are intercepted, with no live user database.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.MAP_TEST_URL || 'http://127.0.0.1:8000';
const markets = [
  { id: 'fixture-seoul', name: '검증시장', province: '서울특별시', address: '서울특별시 테스트 주소', products: ['채소'], lat: 37.5665, lng: 126.978 },
  { id: 'fixture-no-coordinates', name: '좌표없는시장', province: '서울특별시', address: '서울특별시 테스트 주소 2', products: [], lat: null, lng: null },
  { id: 'fixture-busan', name: '부산검증시장', province: '부산광역시', address: '부산광역시 테스트 주소', products: ['수산물'], lat: 35.1796, lng: 129.0756 }
];
const blank = { markets: [], posts: [], links: [], layouts: [], profiles: [], vendors: [], overrides: [] };
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
async function fixturePage(browser, { mobile = false, denied = false, authFailure = false, tilesFail = false } = {}) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 }, geolocation: { latitude: 37.5665, longitude: 126.978 }, permissions: denied ? [] : ['geolocation'] });
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(request.url()));
  await page.route('**/api/map-config', route => route.fulfill({ json: { naverClientId: authFailure ? 'fixture-public-id' : '' } }));
  await page.route('https://oapi.map.naver.com/**', route => route.fulfill({ contentType: 'application/javascript', body: 'window.navermap_authFailure();' }));
  await page.route('https://tile.openstreetmap.org/**', route => tilesFail ? route.abort() : route.fulfill({ contentType: 'image/png', body: pixel }));
  await page.route('**/assets/data/**/*.json*', async route => {
    const filename = new URL(route.request().url()).pathname.split('/').pop();
    const payload = filename === 'markets.json' ? { markets } : filename === 'market-archive.json' ? { ...blank, layouts: [{ marketId: markets[0].id }] } : filename === 'onnuri-summary.json' ? { schemaVersion: 1, totals: {}, markets: [], marketColumns: [], source: { url: 'https://example.org/fixture' } } : blank;
    await route.fulfill({ json: payload });
  });
  if (denied) await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_success, failure) => failure({ code: 1 }); });
  await page.goto(base + '/map.html?lat=37.1&lng=127.1');
  await page.waitForSelector('#mapStatus[data-provider="leaflet"]');
  await page.locator('#marketList').getAttribute('aria-busy').then(value => assert.equal(value, 'false'));
  return { context, page, errors, requests };
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const test = await fixturePage(browser);
    const { page } = test;
    assert.equal(await page.locator('#mapProvince').inputValue(), '서울특별시');
    assert.equal(await page.locator('#mapProvince option').count(), 18, '17 regions plus nationwide');
    assert.equal(await page.locator('#marketList [data-market]').count(), 2);
    assert.equal(await page.locator('.market-distance').count(), 0, 'No invented distance before geolocation');
    assert.equal(await page.locator('#nearbyList [data-market]').count(), 0);
    assert.equal(await page.locator('#nearbyRadius').isEnabled(), true, 'Radius is available before sharing location');
    await page.locator('#nearbyRadius').selectOption('10');
    assert.equal(await page.locator('.market-distance').count(), 0, 'Changing radius alone never fabricates distances');
    assert.equal(await page.locator('.leaflet-marker-icon[role="button"] button').count(), 0, 'No nested interactive marker controls');
    assert.equal(new URL(page.url()).searchParams.has('lat'), false);
    assert.equal(await page.locator('#layoutOnly').count(), 0, 'Layout-only filter has been removed');
    await page.locator('[data-market="fixture-no-coordinates"]').click();
    await page.locator('#marketDialog[open]').waitFor();
    assert.match(await page.locator('#marketDialogBody').textContent(), /출처에 좌표가 없어/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#marketDialog').getAttribute('open'), null);
    const before = await page.evaluate(() => scrollY);
    await page.locator('[data-market="fixture-seoul"]').click();
    await page.locator('#marketDialog[open]').waitFor();
    assert.equal(await page.evaluate(() => scrollY), before, 'Selecting a market does not jump the document');
    await page.locator('#closeMarketDialog').click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.market), 'fixture-seoul', 'Dialog returns focus');
    await page.locator('#locateBtn').click();
    await page.waitForFunction(() => document.querySelector('#nearbyList [data-market]'));
    assert.equal(await page.locator('#nearbyList [data-market]').count(), 1);
    assert.equal(await page.locator('#nearbyList .market-distance').textContent(), '0 m');
    assert.deepEqual(await page.locator('#nearbyRadius option').evaluateAll(options => options.map(option => option.value)), ['1', '5', '10', '25']);
    assert.equal(new URL(page.url()).searchParams.has('lat'), false);
    await page.locator('#mapProvince').selectOption('부산광역시');
    assert.equal(await page.locator('#marketList [data-market]').count(), 1);
    assert.equal(await page.locator('#marketList b').textContent(), '부산검증시장');
    await page.locator('#allMarkets').click();
    assert.equal(await page.locator('#marketList [data-market]').count(), 3);
    assert.equal(test.requests.some(url => url.includes('onnuri-catalog')), false, 'Map never downloads national vendor catalog');
    assert.deepEqual(test.errors, []);
    await test.context.close();

    const mobile = await fixturePage(browser, { mobile: true });
    assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await mobile.page.locator('.topsearch').isVisible(), false);
    assert.equal((await mobile.page.locator('.topbar').boundingBox()).height, 72);
    await mobile.page.locator('[data-market="fixture-seoul"]').click();
    const bounds = await mobile.page.locator('#marketDialog').boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= 390);
    assert.deepEqual(mobile.errors, []);
    await mobile.context.close();

    const denied = await fixturePage(browser, { denied: true });
    await denied.page.locator('#locateBtn').click();
    await denied.page.waitForFunction(() => document.querySelector('#locationStatus').textContent.includes('위치를 사용할 수 없습니다'));
    assert.equal(await denied.page.locator('#nearbyList [data-market]').count(), 0);
    assert.equal(await denied.page.locator('.market-distance').count(), 0);
    assert.deepEqual(denied.errors, []);
    await denied.context.close();

    const failed = await fixturePage(browser, { authFailure: true, tilesFail: true });
    await failed.page.waitForFunction(() => document.querySelector('#mapStatus').textContent.includes('배경 지도 연결 불가'));
    assert.equal(await failed.page.locator('#marketList [data-market]').count(), 2);
    assert.deepEqual(failed.errors, []);
    await failed.context.close();
    console.log('Map browser fixtures: desktop/mobile, filters, missing coordinates, centered dialog, focus, location distances, auth and tiles fallback passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
