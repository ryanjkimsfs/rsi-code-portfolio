// Uses the existing Playwright installation and a local server. No API writes or
// external requests: engagement and map configuration are fixture responses.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.LOCALIZATION_TEST_URL || 'http://127.0.0.1:8000';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: url.pathname === '/api/map-config' ? { naverClientId: '' } : { views: 0, likes: 0, liked: false, markets: {} } });
      return route.continue();
    });
    await page.goto(base + '/index.html');
    const names = { ko: '언어', en: 'Language', zh: '语言', ja: '言語' };
    for (const language of ['ko', 'en', 'zh', 'ja']) {
      const current = await page.locator('html').getAttribute('lang');
      const control = page.getByRole('combobox', { name: names[current], exact: true });
      assert.deepEqual(await control.locator('option').evaluateAll(options => options.map(option => option.value)), ['ko','en','zh','ja']);
      if (current !== language) {
        await Promise.all([page.waitForEvent('load'), control.selectOption(language)]);
      }
      await page.waitForFunction(() => !!window.MM?.i18n && !!document.querySelector('#marketListResults button'));
      assert.equal(await page.locator('html').getAttribute('lang'), language);
      assert.equal(await page.getByRole('combobox', { name: names[language], exact: true }).inputValue(), language);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mm.v1.lang')) || 'ko'), language);
      assert.equal(await page.evaluate(() => MM.mediaLocale.language()), language);
      assert.equal(await page.locator('[data-media-language]').count(), 0);
      await page.getByRole('combobox', { name: names[language], exact: true }).focus();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'mm-lang');
      assert.notEqual(await page.locator('#mm-lang').evaluate(node => getComputedStyle(node).outlineStyle), 'none');
      if (['ja','zh'].includes(language)) {
        assert(!/[가-힣]/.test(await page.locator('.topnav').innerText()));
        assert(!/[가-힣]/.test(await page.locator('#marketQuery').getAttribute('placeholder')));
      }
      assert.deepEqual(await page.evaluate(() => MM.i18n.missing()), []);
    }
    const marketId = await page.evaluate(async () => (await MM.national.load()).markets[0].id);
    for (const path of ['/shops.html','/map.html','/market.html?m=' + marketId,'/shop.html?s=invalid-fixture-shop']) {
      await page.goto(base + path);
      await page.waitForFunction(() => !!window.MM?.i18n);
      await page.evaluate(async () => { if (MM.national) await MM.national.load(); });
      if (path.startsWith('/shop.html')) await page.locator('#shopDetail[aria-busy="false"]').waitFor();
      if (path.startsWith('/market.html')) await page.locator('#nationalDetail[aria-busy="false"]').waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'), 'ja', 'Selection persists across pages');
      assert.deepEqual(await page.evaluate(() => MM.i18n.missing()), [], path);
    }
    await page.goto(base + '/index.html');
    await page.getByRole('combobox', { name: '言語', exact: true }).waitFor();
    for (const width of [320,390,768,1024,1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.locator('#mm-lang').isVisible(), true);
      const bounds = await page.locator('#mm-lang').boundingBox();
      assert(bounds.width >= 44 && bounds.height >= 44, 'Native selector remains a usable touch target');
      assert(bounds.x >= 0 && bounds.x + bounds.width <= width, `Language selector fits ${width}px viewport`);
      if (await page.locator('.topbar').evaluate(node => node.scrollWidth > node.clientWidth)) {
        console.log(await page.locator('.topbar').evaluate(node => Array.from(node.children).map(child => ({ className: child.className, width: child.getBoundingClientRect().width, x: child.getBoundingClientRect().x, display: getComputedStyle(child).display }))));
        await page.screenshot({ path: '/tmp/ptas-localization-overflow.png' });
        assert.fail(`Header overflow at ${width}px`);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: '/tmp/ptas-localization-ja-mobile.png' });
    assert.deepEqual(errors, []);
    console.log('PASS: accessible four-language selector, reload/navigation persistence, Japanese/Chinese UI, no media override, 320–1440px header, source pages and no runtime errors.');
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
