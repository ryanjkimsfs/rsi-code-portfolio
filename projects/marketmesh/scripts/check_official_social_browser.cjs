// All API requests are intercepted, including every production mutation.
// External documents are inert fixtures; profile affiliation is checked from cited official sites.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.MARKET_SOCIAL_TEST_URL || 'http://127.0.0.1:8000';
const out = path.resolve(__dirname, '../../outputs/official-social-20261118');
const mapo = 'kr-1be3f72b4800c7b9', nam = 'kr-4fbcea9988d9c27c';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
    let blockedWrites = 0;
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(request.method())) blockedWrites++;
        return route.fulfill({ json: url.pathname === '/api/map-config' ? { naverClientId: '' } : url.pathname === '/api/site/visitors' ? { visitors: 0, since: '2026-11-03', basis: 'browser' } : { views: 0, visits: 0, basis: 'page_and_click', since: '2026-11-03', likes: 0, liked: false, markets: {} } });
      }
      if (url.origin !== new URL(base).origin) return request.isNavigationRequest() ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Isolated external navigation</title>' }) : route.abort();
      return route.continue();
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/index.html?q=' + encodeURIComponent('마포농수산물시장'), { waitUntil: 'domcontentloaded' });
    await page.locator('#marketListResults [data-market="' + mapo + '"]').click();
    const embedded = page.locator('#previewMarketSite .market-official-social');
    await embedded.waitFor();
    assert.equal(await embedded.locator('[data-social-platform]').count(), 2);
    assert.equal(await page.locator('.market-site-source + .market-official-social').count(), 1, 'SNS follows the website address');
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await embedded.scrollIntoViewIfNeeded();
      assert(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'No horizontal overflow');
      for (const link of await embedded.locator('[data-social-platform]').all()) {
        assert((await link.boundingBox()).height >= 44, 'Readable links have 44px targets');
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      }
      await embedded.screenshot({ path: path.join(out, 'mapo-embedded-' + width + '.png') });
    }
    const instagram = embedded.locator('[data-social-platform="instagram"]');
    const destination = await instagram.getAttribute('href');
    const [popup] = await Promise.all([context.waitForEvent('page'), instagram.click()]);
    await popup.waitForLoadState('domcontentloaded');
    assert.equal(popup.url(), destination);
    assert.equal(await popup.evaluate(() => window.opener), null);
    await popup.close();
    await page.locator('[data-site-shops]').click();
    await page.locator('.preview-page-link + .market-official-social').waitFor();
    assert.equal(await page.locator('#previewContent .market-official-social [data-social-platform]').count(), 2);
    for (const [lang, title] of [['ko', '공식 SNS'], ['en', 'Official social channels'], ['ja', '公式SNS'], ['zh', '官方社交账号']]) {
      await page.locator('#mm-lang').selectOption(lang);
      await page.goto(base + '/market.html?m=' + mapo, { waitUntil: 'domcontentloaded' });
      await page.locator('#nationalDetail[aria-busy="false"]').waitFor();
      const social = page.locator('#marketFacts > .market-official-social');
      assert.equal(await social.locator('h2').innerText(), title);
      assert.equal(await social.locator('[data-social-platform]').count(), 2);
      assert.equal(await page.locator('#marketFacts > .national-source-link + .market-official-social').count(), 1);
    }
    await page.goto(base + '/market.html?m=' + nam, { waitUntil: 'domcontentloaded' });
    await page.locator('#nationalDetail[aria-busy="false"]').waitFor();
    assert.equal(await page.locator('.market-official-social [data-social-platform]').count(), 3);
    assert(!(await page.locator('.market-official-social').innerText()).includes('mapofreshmarket'));
    await page.goto(base + '/market.html?m=kr-3847640c11652321', { waitUntil: 'domcontentloaded' });
    await page.locator('#nationalDetail[aria-busy="false"]').waitFor();
    assert.equal(await page.locator('.market-official-social').count(), 0, 'Unknown official accounts are omitted');
    assert(blockedWrites > 0, 'Engagement mutations were intercepted');
    assert.deepEqual(errors, []);
    console.log('PASS: embedded and native previews, full market pages, four languages, 320/768/1440px, safe new-tab navigation, exact-market links and unknown-market omission. All API writes intercepted (' + blockedWrites + '), external requests isolated, no unhandled errors. Screenshots: ' + out);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
