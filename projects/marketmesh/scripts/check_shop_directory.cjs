const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const readPack = name => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', name + '.json'), 'utf8'));
const vendorFiles = ['vendor-research-seoul', 'vendor-research-wonju', 'vendor-research-national', 'vendor-research-yeongdeungpo', 'vendor-expansion-wonju', 'vendor-expansion-seoul', 'vendor-expansion-metro', 'vendor-expansion-regions', 'vendor-seoul-official-20261028'];
const expectedVendors = readPack('seoul-market-profiles').vendors.concat(vendorFiles.flatMap(name => readPack(name).vendors));
const mediaFiles = ['seoul-media-en', 'seoul-media-ko', 'seoul-media-world', 'media-expansion-national', 'media-discovery-20261026', 'market-visits-youtube-ko', 'market-visits-youtube-en', 'market-visits-social', 'social-expansion-x', 'social-expansion-tiktok', 'social-expansion-asia', 'media-ja-zh-20261028'];
const expectedPosts = readPack('market-extras').posts.concat(mediaFiles.flatMap(name => readPack(name).posts));
const expectedLinks = readPack('market-archive').links.concat(readPack('seoul-social-posts').links, mediaFiles.flatMap(name => readPack(name).links));
function environment(failure, tamper) {
  const app = { i18n: { lang: 'en' }, dom: { esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') } };
  const context = vm.createContext({ window: { MM: app }, URL, fetch: async url => ({
    ok: !failure || !url.includes(failure),
    json: async () => {
      const data = JSON.parse(fs.readFileSync(path.join(root, url.split('?')[0]), 'utf8'));
      if (tamper && url.includes('vendor-research-seoul')) tamper(data);
      return data;
    }
  }) });
  for (const script of ['national-data', 'market-profiles', 'nearby-markets']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);
  }
  return app;
}

(async () => {
  const app = environment();
  const records = await app.national.load();
  assert.equal(records.markets.length, 1394);
  assert(expectedVendors.length > 314, 'Expansion must add researched shops');
  assert.equal(records.vendors.length, expectedVendors.length);
  assert.equal(new Set(records.vendors.map(vendor => vendor.marketId)).size, new Set(expectedVendors.map(vendor => vendor.marketId)).size);
  for (const vendor of expectedVendors) assert(records.vendors.some(loaded => loaded.id === vendor.id), 'Missing shop: ' + vendor.id);
  assert.equal(records.vendorsUnavailable, false);
  assert.equal(records.posts.length, expectedPosts.length);
  assert.equal(records.archive.links.length, expectedLinks.length);
  assert.equal(records.profilesUnavailable, false);
  assert.equal(records.mediaUnavailable, false);
  const discovery = readPack('media-discovery-20261026');
  for (const entry of discovery.overrides.filter(item => item.thumbnailMetadata && item.thumbnailMetadata.status === 'verified')) {
    const loaded = records.archive.links.find(item => item.marketId === entry.marketId && (item.url || item.source) === entry.thumbnailMetadata.sourceURL);
    const refreshed = readPack('social-previews').overrides.find(item => item.marketId === entry.marketId && (item.url || item.source) === entry.thumbnailMetadata.sourceURL);
    assert(loaded && loaded.thumbnail === (refreshed && refreshed.thumbnailMetadata ? refreshed.thumbnail : entry.thumbnail), 'Preserve the latest verified source image after matching');
  }
  for (const profile of readPack('market-context-expansion').profiles) assert.equal(records.byId[profile.marketId].profile.summary, profile.summary);
  for (const vendor of records.vendors) {
    const card = app.marketProfiles.vendorCard(vendor, records.byId[vendor.marketId]);
    for (const match of card.matchAll(/href="tel:([^\"]+)"/g)) {
      assert.match(match[1], /^\+?\d{7,15}$/, 'Do not join multiple public phone numbers: ' + vendor.name);
    }
    if (!vendor.products.length) assert(!card.includes('class="vendor-products"'));
    if (!vendor.address && !vendor.stall) assert(!card.includes('Street address unavailable'));
    if (vendor.sourceYear) assert(card.includes(' · ' + vendor.sourceYear));
    assert(!/Search-index evidence|Full source not accessed|Specific goods not provided/.test(card));
    assert(card.includes('class="vendor-source"'), 'Show the original directory credit');
  }
  const seafood = records.vendors.find(vendor => vendor.id === 'yeongdeungpo-haeju-kkotge');
  const hostile = { ...seafood, name: '<img onerror=alert(1)>', products: ['<script>bad</script>'], menu: ['<svg onload=alert(1)>'] };
  assert(!app.marketProfiles.vendorCard(hostile, records.byId[seafood.marketId]).includes('<script>'));
  assert(!app.marketProfiles.vendorCard(hostile, records.byId[seafood.marketId]).includes('<svg'));
  const search = query => app.nearbyMarkets.select(records, { query, mode: 'all' });
  assert(search('영등포 간장게장').vendors.some(entry => entry.vendor.id === seafood.id));
  assert(search('영등포 marinated crab').vendors.some(entry => entry.vendor.id === seafood.id));
  assert(search('남대문 home kitchen').vendors.length > 0);
  const missing = await environment('vendor-research-seoul').national.load();
  assert.equal(missing.markets.length, 1394);
  assert.equal(missing.vendors.length, records.vendors.length - readPack('vendor-research-seoul').vendors.length);
  assert.equal(missing.vendorsUnavailable, true);
  assert.equal(missing.posts.length, records.posts.length);
  const missingContext = await environment('market-context-expansion').national.load();
  assert.equal(missingContext.profilesUnavailable, true);
  assert.equal(missingContext.vendors.length, records.vendors.length);
  const missingMedia = await environment('media-expansion-national').national.load();
  assert.equal(missingMedia.mediaUnavailable, true);
  assert.equal(missingMedia.archive.links.length, records.archive.links.length - readPack('media-expansion-national').links.length);
  for (const filename of vendorFiles.filter(name => name.startsWith('vendor-expansion'))) {
    const partial = await environment(filename).national.load();
    assert.equal(partial.vendorsUnavailable, true);
    assert.equal(partial.vendors.length, records.vendors.length - readPack(filename).vendors.length);
    assert.equal(partial.markets.length, records.markets.length);
  }
  const malformed = await environment(null, data => data.vendors.push(null, { ...data.vendors[0], id: 'bad', source: { url: 'javascript:alert(1)' } }, data.vendors[0])).national.load();
  assert.equal(malformed.vendors.length, records.vendors.length);
  console.log('PASS: ' + records.vendors.length + ' sourced shops / ' + new Set(records.vendors.map(vendor => vendor.marketId)).size + ' markets; complete pack loading, canonical matching, product/menu/category search, escaped content, single-number phone links, source dates, empty goods, duplicate rejection and optional-file failure.');
})().catch(error => { console.error(error); process.exitCode = 1; });
