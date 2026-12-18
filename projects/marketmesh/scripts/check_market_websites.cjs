const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/market-websites.json'), 'utf8'));
function environment(change, missing = false) {
  const app = { i18n: { lang: 'en' }, dom: { esc: String } };
  const context = vm.createContext({ window: { MM: app }, URL, fetch: async url => {
    const file = url.split('?')[0];
    return { ok: !(missing && file.endsWith('market-websites.json')), json: async () => {
      const data = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
      if (change && file.endsWith('market-websites.json')) change(data);
      return data;
    } };
  } });
  for (const name of ['national-data', 'market-profiles', 'market-sites']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', name + '.js'), 'utf8'), context);
  return app;
}
(async () => {
  const app = environment(), records = await app.national.load();
  assert.equal(new Set(catalog.markets.map(s => s.id)).size, catalog.markets.length, 'One reviewed source per market');
  for (const site of catalog.markets) {
    assert(records.byId[site.id], 'Must map to an existing canonical market');
    assert.equal(app.marketSites.get(records.byId[site.id]).url, site.url);
    assert(site.approved && site.evidence.length && site.checkedAt);
  }
  const outsider = records.markets.find(m => !m.websitePreview && m.website);
  assert(outsider);
  assert.equal(app.marketSites.get(outsider), undefined, 'Raw website fields never auto-enable embedding');
  for (const change of [site => site.approved = false, site => site.url = 'javascript:alert(1)', site => site.url = 'https://user:password@example.org', site => site.evidence = [], site => site.id = 'unknown-market']) {
    const bad = environment(data => change(data.markets[0]));
    const data = await bad.national.load();
    assert.equal(bad.marketSites.get(data.byId[catalog.markets[0].id]), undefined, 'Unapproved/invalid metadata cannot create a preview');
  }
  const offline = environment(null, true), fallback = await offline.national.load();
  assert.equal(fallback.markets.length, records.markets.length);
  assert(!fallback.markets.some(m => offline.marketSites.get(m)), 'Optional catalog failure leaves native market details usable');
  const phoneMarket = { phone: '02-123-4567' };
  assert(app.marketProfiles.phone(phoneMarket, true).includes('href="tel:021234567"'));
  assert(!app.marketProfiles.phone(phoneMarket, false).includes('<a'), 'Result buttons contain plain phone text');
  for (const phone of [null, '', '-', '000-0000-0000']) assert(app.marketProfiles.phone({ phone }, true).includes('Phone number unavailable'));
  console.log('PASS: reviewed canonical-site allowlist, source-record isolation, unsafe/credential URL rejection, missing-catalog fallback and real/unknown contact display.');
})().catch(e => { console.error(e); process.exitCode = 1; });
