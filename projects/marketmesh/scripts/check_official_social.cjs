const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/market-official-social.json'), 'utf8'));
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function environment(missing = false) {
  const app = { i18n: { lang: 'en' }, dom: { esc } };
  const context = vm.createContext({ window: { MM: app }, URL, fetch: async url => {
    const file = url.split('?')[0];
    return { ok: !(missing && file.endsWith('market-official-social.json')), json: async () => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) };
  } });
  for (const name of ['national-data', 'market-profiles']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', name + '.js'), 'utf8'), context);
  return app;
}
(async () => {
  const app = environment(), records = await app.national.load();
  const mapo = records.byId['kr-1be3f72b4800c7b9'], nam = records.byId['kr-4fbcea9988d9c27c'];
  const render = (market, links) => app.marketProfiles.officialSocial(market, links ? { officialSocial: links } : records);
  assert.equal(records.officialSocial.length, 5);
  for (const item of catalog.links) {
    assert(records.byId[item.marketId]);
    assert(item.source.evidence && item.source.outgoingUrl && item.checkedAt);
    assert(render(records.byId[item.marketId]).includes(esc(item.account)));
  }
  for (const [lang, heading] of [['ko', '공식 SNS'], ['en', 'Official social channels'], ['ja', '公式SNS'], ['zh', '官方社交账号']]) {
    app.i18n.lang = lang;
    const html = render(mapo);
    assert(html.includes('<h2>' + heading + '</h2>'));
    assert.equal((html.match(/data-social-platform=/g) || []).length, 2);
    assert(!html.includes('namdaemun'));
    assert(!html.includes('<iframe'));
    assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g) || []).length, 3);
  }
  assert.equal((render(nam).match(/data-social-platform=/g) || []).length, 3);
  const unknown = records.markets.find(m => !catalog.links.some(item => item.marketId === m.id));
  assert.equal(render(unknown), '', 'No unknown-account placeholder');
  const good = catalog.links[0];
  for (const change of [
    { marketId: nam.id }, { official: false }, { kind: 'social-post' }, { account: '' }, { checkedAt: '' },
    { platform: 'youtube' }, { url: 'javascript:alert(1)' }, { url: 'http://www.instagram.com/mapofreshmarket/' },
    { url: 'https://www.instagram.com.evil.test/mapofreshmarket/' }, { url: 'https://www.instagram.com@evil.test/mapofreshmarket/' },
    { url: 'https://user:secret@www.instagram.com/mapofreshmarket/' }, { url: 'https://www.instagram.com:8443/mapofreshmarket/' },
    { url: 'https://www.instagram.com/reel/not-a-profile/' }, { url: 'https://www.instagram.com/explore/' },
    { source: { ...good.source, url: 'https://unrelated.test/' } }, { source: { ...good.source, outgoingUrl: 'https://www.instagram.com/a-creator/' } },
    { source: { ...good.source, evidence: '' } }
  ]) assert.equal(render(mapo, [{ ...good, ...change }]), '', JSON.stringify(change));
  const duplicate = { ...good, url: good.url + '?tracking=ignored' };
  assert.equal((render(mapo, [good, duplicate]).match(/data-social-platform=/g) || []).length, 1);
  assert(render(mapo, [{ ...good, account: '<img src=x onerror=alert(1)>' }]).includes('&lt;img'));
  assert.equal(app.marketProfiles.officialSocial(mapo, { archive: { links: [good] }, posts: [good] }), '', 'Unreviewed archive/creator records cannot become official links');
  const offline = environment(true), fallback = await offline.national.load();
  assert.equal(fallback.markets.length, records.markets.length);
  assert.equal(offline.marketProfiles.officialSocial(fallback.byId[mapo.id], fallback), '', 'Optional social file failure leaves the market usable');
  console.log('PASS: five source-backed accounts across two canonical markets, four locales, exact IDs, official-site affiliation, platform/profile URL validation, deduplication, escaping, safe new-tab links, no creator inference and optional-data fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
