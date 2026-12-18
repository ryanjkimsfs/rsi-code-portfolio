const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pack = JSON.parse(read('assets/data/shop-photography.json'));
const vendorFiles = ['seoul-market-profiles', 'vendor-research-seoul', 'vendor-research-wonju',
  'vendor-research-national', 'vendor-research-yeongdeungpo', 'vendor-expansion-wonju',
  'vendor-expansion-seoul', 'vendor-expansion-metro', 'vendor-expansion-regions'];
const vendors = vendorFiles.flatMap(name => JSON.parse(read('assets/data/' + name + '.json')).vendors);
const catalog = new Map(vendors.map(vendor => [vendor.id, vendor]));
const https = value => { const url = new URL(value); assert.equal(url.protocol, 'https:'); assert(!url.username && !url.password); };
const date = value => assert.match(value, /^\d{4}-\d{2}-\d{2}(?:T.*)?$/);

date(pack.checkedAt);
assert(pack.shops.length >= 12, 'Research target: at least 12 exact-shop photographs');
assert(new Set(pack.shops.map(shop => shop.marketId)).size >= 3, 'Several markets required');
assert.equal(new Set(pack.shops.map(shop => shop.vendorId)).size, pack.shops.length);
assert.equal(new Set(pack.shops.map(shop => shop.image.url)).size, pack.shops.length, 'Never reuse a market image for multiple shops');
for (const shop of pack.shops) {
  const vendor = catalog.get(shop.vendorId);
  assert(vendor, 'Unknown curated vendor: ' + shop.vendorId);
  assert.equal(vendor.name, shop.name);
  assert.equal(vendor.marketId, shop.marketId);
  https(shop.image.url); https(shop.image.source); date(shop.image.checkedAt);
  assert(shop.image.alt.includes(shop.name), 'Alt text must identify the exact shop');
  assert(shop.image.title && shop.image.credit);
  assert(!/logo|placeholder|no[_-]?image|unsplash|pexels|pixabay|stockphoto|dummyimage|placehold|twemoji|\/emoji|\/icons?\//i.test(shop.image.url));
  assert(!/\.(?:svg|gif)(?:\?|$)/i.test(shop.image.url));
  assert(Array.isArray(shop.sources) && shop.sources.length);
  assert(shop.sources.some(source => source.url === shop.image.source));
  shop.sources.forEach(source => { https(source.url); assert(source.title); });
  assert(!shop.summary || shop.sources.length, 'Every fact needs a citation');
  assert(!shop.translations || shop.summary && shop.translations.en.summary && shop.translations.en.basis === 'translation-of-cited-summary');
  assert(!shop.image.license, 'Do not infer a license from publisher credit');
}

function environment(data = pack, fail = false) {
  const app = { i18n: { lang: 'en' } };
  let calls = 0;
  const context = vm.createContext({ window: { MM: app }, URL,
    fetch: async () => { calls++; return { ok: !fail, json: async () => JSON.parse(JSON.stringify(data)) }; }
  });
  vm.runInContext(read('assets/js/shop-photography.js'), context);
  return { app, calls: () => calls };
}
function records() {
  return { vendors: structuredClone(vendors), markets: [], byId: Object.fromEntries(vendors.map(v => [v.marketId, { id: v.marketId, name: 'Market' }])) };
}

(async () => {
  const env = environment(), app = env.app, data = records();
  const untouched = JSON.stringify(data.vendors);
  assert.equal(await app.shopPhotography.load(data), data);
  assert.equal(JSON.stringify(data.vendors), untouched, 'Leave directory vendors unchanged');
  assert.equal(data.shopPhotos.length, pack.shops.length);
  const shop = pack.shops[0], vendor = catalog.get(shop.vendorId), market = data.byId[vendor.marketId];
  assert.equal(app.shopPhotography.get(vendor), data.photography[vendor.id]);
  assert.equal(data.shopPhotos[0], data.photography[shop.vendorId]);
  assert.equal(app.shopPhotography.get({ ...vendor, marketId: 'wrong-market' }), null);
  assert.equal(app.shopPhotography.get({ ...vendor, name: 'Wrong shop' }), null);
  assert.equal(app.shopPhotography.get({ id: 'unknown' }), null);
  assert.equal(app.shopPhotography.card(vendor, { id: 'wrong-market' }), '');
  const card = app.shopPhotography.card(vendor, market);
  assert(card.includes('<img ') && card.includes('loading="lazy"') && card.includes('alt="'));
  assert(card.includes('shop.html?s=' + encodeURIComponent(vendor.id)));
  assert(card.includes(shop.image.source.replaceAll('&', '&amp;')));
  assert(card.includes('rel="noopener noreferrer"'));
  assert(!/onerror=|<svg|emoji|stock|inventory|Open now/.test(card));
  await app.shopPhotography.load(data);
  assert.equal(env.calls(), 1, 'Cache only the photo pack, not records-specific identities');
  const partial = { ...records(), vendors: [vendor] };
  await app.shopPhotography.load(partial);
  assert.equal(partial.shopPhotos.length, 1);
  assert.equal(app.shopPhotography.get(catalog.get(pack.shops[1].vendorId)), null, 'No stale entries after loading a subset');
  const retry = environment(pack, true), unavailable = records();
  await retry.app.shopPhotography.load(unavailable);
  assert.equal(unavailable.shopPhotos.length, 0);
  assert.equal(unavailable.photographyUnavailable, true);
  await retry.app.shopPhotography.load(unavailable);
  assert.equal(retry.calls(), 2, 'Retry after unavailable optional pack');
  const invalid = JSON.parse(JSON.stringify(pack));
  invalid.shops.push(null, { ...shop, vendorId: '__proto__' }, { ...shop, vendorId: 'missing' });
  invalid.shops[0].image.url = 'javascript:alert(1)';
  invalid.shops[1].marketId = 'wrong';
  invalid.shops[2].name = 'A different shop';
  invalid.shops[3].image.source = 'https://user:password@example.com';
  invalid.shops[4].sources[0].url = 'http://example.com';
  invalid.shops[5].image.alt = '';
  invalid.shops[6].image.url = 'https://example.com/logo.png';
  const bad = environment(invalid), filtered = records();
  await bad.app.shopPhotography.load(filtered);
  assert.equal(filtered.shopPhotos.length, pack.shops.length - 7);
  assert.equal(Object.getPrototypeOf(filtered.photography), null);
  const malformed = environment({ shops: 'bad' }), empty = records();
  await malformed.app.shopPhotography.load(empty);
  assert.equal(empty.shopPhotos.length, 0);
  assert.equal(empty.photographyUnavailable, true);
  const malicious = JSON.parse(JSON.stringify(pack));
  malicious.shops[0].image.credit = '\"><script>alert(1)</script>';
  malicious.shops[0].image.alt += '\" onerror=\"alert(1)';
  malicious.shops[0].summary = '<img src=x onerror=alert(1)>';
  malicious.shops[0].translations.en.summary = '<script>alert(2)</script>';
  malicious.shops[0].sources[0].title = '<svg onload=alert(1)>';
  const hostile = environment(malicious), hostileData = records();
  await hostile.app.shopPhotography.load(hostileData);
  const escaped = hostile.app.shopPhotography.card(vendor, { id: vendor.marketId, name: '<script>market</script>' });
  assert(!escaped.includes('<script>') && !escaped.includes('<svg') && !escaped.includes('<img src=x'));
  assert(escaped.includes('&lt;script&gt;') && escaped.includes('&quot;'));
  assert.equal(card.split(shop.image.source.replaceAll('&', '&amp;')).length - 1, 1, 'One credit per external photo');
  const local = environment().app;
  const image = { url:'assets/img/stalls/observed/fruit.webp', source:'assets/img/stalls/observed/fruit-full.webp', capturedAt:'2026-11-02T12:30', credit:'Internal collection', alt:vendor.name };
  local.stallObservations = { get: () => true, photoEntry: () => ({ observation:true, vendorId:vendor.id, name:vendor.name, marketId:vendor.marketId, image, summary:'Apples' }) };
  const observed = local.shopPhotography.card(vendor, market);
  assert(observed.includes('Apples') && observed.includes(image.url));
  assert(!/Internal collection|capturedAt|Photographed|2026-11-02|shop-photo-card__capture/.test(observed));
  const directory = read('shops.html') + read('assets/js/shop-discovery.js');
  assert(!/withRegions|photo-regions\.json|Photo analysis|사진 분석/.test(directory));
  const report = JSON.parse(read('assets/data/research/shop-photography-report.json'));
  assert.equal(report.coverage.photographedShops, pack.shops.length);
  for (const entry of pack.shops) {
    const check = report.checks.find(check => check.vendorId === entry.vendorId);
    assert(check?.passed && check.canonicalIdentity && check.imageInShopContent && check.nameInVisibleText);
    assert.equal(check.image.http_code, 200);
    assert.match(check.image.content_type, /^image\/(jpeg|png|webp)/);
  }
  console.log('PASS: ' + pack.shops.length + ' exact-shop photos across ' + new Set(pack.shops.map(s => s.marketId)).size + ' markets; canonical identities, live-check evidence, optional failure/retry, subset reload, HTTPS validation and escaped accessible cards.');
})().catch(error => { console.error(error); process.exitCode = 1; });
