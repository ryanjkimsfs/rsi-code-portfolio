// NODE_PATH=<existing Playwright installation>/node_modules node scripts/check_market_sites_browser.cjs
// Real external frames; local engagement endpoints are intercepted so no public views/likes are created.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const base = process.env.MARKET_SITES_TEST_URL || 'http://127.0.0.1:8000';
const out = path.resolve(__dirname, '../../outputs/embedded-markets-20261103');
fs.mkdirSync(out, { recursive: true });
const ids = ['kr-4fbcea9988d9c27c', 'kr-3847640c11652321', 'kr-967a1c446ff452ca'];
const keys = ['namdaemun', 'gwangjang', 'dongdaemun'];

async function contextFor(browser, secure = false) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const local = url.origin === new URL(base).origin || url.origin === 'https://marketmesh.test';
    if (local && url.pathname.startsWith('/api/')) return route.fulfill({ json: url.pathname === '/api/map-config' ? { naverClientId: '' } : { views: 0, likes: 0, liked: false, markets: {} } });
    if (url.origin === 'https://marketmesh.test') {
      const response = await route.fetch({ url: base + url.pathname + url.search });
      return route.fulfill({ response });
    }
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors, origin: secure ? 'https://marketmesh.test' : base };
}

async function choose(page, id, list = '#marketListResults') {
  const button = page.locator(list + ' button[data-market="' + id + '"]').first();
  await page.locator(list + ' button[data-market]').first().waitFor();
  for (let more = 0; !(await button.count()) && more < 30; more++) {
    const next = page.locator('#moreResults');
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await button.click();
  await page.locator('#discoveryPreview:not([hidden])').waitFor();
}
async function sourceReady(page, index) {
  await page.frameLocator('#previewMarketSite iframe').locator('body').filter({ hasText: ['상점명', '광장소개', '매장안내'][index] }).waitFor({ timeout: 30000 });
  await page.locator('#previewMarketSite .market-site-body[aria-busy="false"]').waitFor();
  if (index === 1) await page.frameLocator('#previewMarketSite iframe').locator('#ajax-loading-screen').waitFor({ state: 'hidden', timeout: 30000 });
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const { context, page, errors } = await contextFor(browser);
    const names = ['남대문시장', '광장시장', '동대문종합시장'];
    for (const [index, key] of keys.entries()) {
      await page.goto(base + '/index.html?q=' + encodeURIComponent(names[index]), { waitUntil: 'domcontentloaded' });
      assert.equal(await page.locator('#marketWebsites').count(), 0, 'No separate homepage section');
      assert.equal(await page.locator('#previewMarketSite iframe').count(), 0, 'No source before selection');
      await choose(page, ids[index]);
      const selectedURL = page.url();
      // One click opens the source immediately, without a second opening button.
      await sourceReady(page, index);
      assert.equal(page.url(), selectedURL, 'External frame does not redirect the host');
      assert.equal(context.pages().length, 1);
      assert.equal(await page.locator('#previewMarketSite iframe').count(), 1);
      assert.equal(await page.locator('#previewMarketSite iframe').getAttribute('sandbox'), 'allow-scripts allow-same-origin allow-forms');
      assert(await page.locator('#discoveryMapSurface').isHidden());
      await page.locator('#discoveryPreview').screenshot({ path: path.join(out, key + '-inline.png') });
      console.log('PASS: direct result preview — ' + key);
    }

    // Product search -> market -> matching native shops -> shop -> same filtered list.
    await page.goto(base + '/index.html?q=' + encodeURIComponent('양말') + '&province=' + encodeURIComponent('서울특별시'), { waitUntil: 'domcontentloaded' });
    await choose(page, ids[0]);
    await sourceReady(page, 0);
    const selectedURL = page.url();
    const nam = page.frameLocator('#previewMarketSite iframe');
    await nam.getByRole('link', { name: '농·수산물·인삼', exact: true }).last().click();
    assert.equal(page.url(), selectedURL, 'Source links stay in the frame');
    assert.equal(await page.locator('[data-site-expand]').count(), 0, 'Website viewer has no expansion control');
    await page.locator('[data-site-shops]').click();
    await page.locator('[data-preview-vendor]').first().waitFor();
    assert.equal(await page.locator('#previewMarketSite iframe').count(), 0);
    const shops = await page.locator('[data-preview-vendor]').allTextContents();
    assert(shops.every(shop => /양말|socks/i.test(shop)), 'Only product-matching shops');
    await page.locator('[data-preview-vendor]').first().click();
    await page.locator('[data-preview-market]').waitFor();
    await page.locator('[data-preview-market]').click();
    await page.locator('[data-preview-vendor]').first().waitFor();
    assert.deepEqual(await page.locator('[data-preview-vendor]').allTextContents(), shops);
    await page.locator('[data-preview-website]').click();
    await page.locator('#previewMarketSite iframe').waitFor();
    assert.equal(page.url(), selectedURL, 'In-panel navigation preserves search');
    await page.locator('#backToMap').click();
    assert(await page.locator('#discoveryPreview').isHidden());
    assert(await page.locator('#discoveryMapSurface').isVisible());
    assert.equal(await page.locator('#previewMarketSite iframe').count(), 0);
    assert.equal(await page.locator('#marketQuery').inputValue(), '양말');
    assert.equal(await page.locator('#marketListResults [data-market="' + ids[0] + '"]').getAttribute('aria-pressed'), 'true');
    console.log('PASS: product filtering, native shop preview, return to site/map and source navigation');

    await page.goto(base + '/index.html?q=' + encodeURIComponent('강릉동부시장'), { waitUntil: 'domcontentloaded' });
    await page.locator('#marketListResults button[data-market]').first().click();
    await page.locator('#previewTitle').waitFor();
    assert.equal(await page.locator('#previewMarketSite').count(), 0, 'Markets without approved websites keep native preview');

    await page.goto(base + '/map.html?q=' + encodeURIComponent(names[0]), { waitUntil: 'domcontentloaded' });
    await choose(page, ids[0], '#marketList');
    await sourceReady(page, 0);
    await page.locator('#backToMap').click();
    assert(await page.locator('#discoveryMapSurface').isVisible());
    console.log('PASS: full map result selection and non-pilot native preview');

    await page.goto(base + '/index.html?q=' + encodeURIComponent(names[0]), { waitUntil: 'domcontentloaded' });
    await choose(page, ids[0]);
    await sourceReady(page, 0);
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.locator('#discoveryPreview').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#discoveryPreview').evaluate(node => node.scrollWidth > node.clientWidth + 1), false, 'Viewer fits ' + width);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Page fits ' + width);
      if (width === 320) await page.locator('#discoveryPreview').screenshot({ path: path.join(out, 'inline-mobile.png') });
    }
    for (const [locale, label] of [['en', 'Namdaemun Market'], ['zh', '南大门市场'], ['ja', '南大門市場'], ['ko', '남대문시장']]) {
      await page.locator('#mm-lang').selectOption(locale);
      await page.locator('html[lang="' + locale + '"]').waitFor();
      await choose(page, ids[0]);
      assert.equal(await page.locator('#previewTitle').innerText(), label);
    }
    for (const [id, name, content] of [
      ['kr-f91d75bc2bdcbc85', '수유시장', '수유'],
      ['kr-1be3f72b4800c7b9', '마포농수산물시장', '시장'],
      ['kr-3d594c7d354cfd08', '무안전통시장', '주요품목'],
      ['kr-4c2b25e26468a6ac', '안면도수산시장', '수산365'],
      ['kr-15b57f09fa40fa4f', '대전도매시장', '대전중앙시장']
    ]) {
      await page.goto(base + '/index.html?q=' + encodeURIComponent(name), { waitUntil: 'domcontentloaded' });
      await choose(page, id);
      await page.frameLocator('#previewMarketSite iframe').locator('body').filter({ hasText: content }).waitFor({ timeout: 45000 });
      if (name === '대전도매시장') assert((await page.locator('.market-site-scope').innerText()).includes('연합시장'));
      console.log('PASS: expanded market preview — ' + name);
    }
    await page.locator('#discoveryPreview').screenshot({ path: path.join(out, 'expanded-directory.png') });
    assert.deepEqual(errors, [], 'No unhandled JavaScript errors');
    await context.close();
    console.log('PASS: responsive 320/768/1024/1440 and four languages');

    const secure = await contextFor(browser, true);
    await secure.page.goto(secure.origin + '/index.html?q=' + encodeURIComponent(names[1]), { waitUntil: 'domcontentloaded' });
    await choose(secure.page, ids[1]);
    await secure.page.locator('#previewTitle').waitFor();
    assert.equal(await secure.page.locator('#previewMarketSite iframe').count(), 0, 'HTTPS does not embed insecure HTTP');
    assert((await secure.page.locator('#previewContent').innerText()).includes('보안 페이지'));
    await secure.context.close();
    console.log('PASS: HTTPS fallback. Public engagement writes intercepted throughout.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
