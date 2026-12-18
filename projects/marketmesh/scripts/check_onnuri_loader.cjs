const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', name + '.json'), 'utf8'));
const summary = read('onnuri-summary');
const added = read('vendor-seoul-official-20261028').vendors.length;
const baseCount = 1700 + added;
const combinedCount = 72192 + added;
const catalog = read('onnuri-catalog');
const cols = Object.fromEntries(catalog.columns.map((name, i) => [name, i]));
function environment() {
  const requests = [];
  const fail = new Set();
  const tamper = new Map();
  const app = { i18n: { lang: 'en' }, dom: { esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') } };
  const context = vm.createContext({ window: { MM: app }, URL, fetch: async url => {
    const file = url.split('?')[0];
    requests.push(file);
    return { ok: !fail.has(file), json: async () => {
      const data = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
      if (tamper.has(file)) tamper.get(file)(data);
      return data;
    } };
  } });
  for (const script of ['national-data', 'market-profiles']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);
  return { app, requests, fail, tamper };
}

(async () => {
  const env = environment();
  const { app, requests } = env;
  const records = await app.national.load();
  assert.equal(records.vendors.length, baseCount);
  assert.equal(records.markets.length, 1394);
  assert(!requests.some(file => /onnuri-(catalog|raw|shop-index)|onnuri-markets/.test(file)), 'Base load must not fetch bulk vendors');
  assert.equal(records.onnuri.totals.rawRowCount, 71477);
  assert.equal(records.onnuri.totals.combinedListingCount, 72192);
  const curated = JSON.parse(JSON.stringify(records.vendors));
  const marketId = 'kr-1be3f72b4800c7b9';
  const expected = records.onnuri.byMarket[marketId];
  assert.equal(expected.loaded, false);
  await Promise.all([app.national.loadVendors(records, marketId), app.national.loadVendors(records, 'mapo')]);
  assert.equal(requests.filter(file => file.endsWith('/' + marketId + '.json')).length, 1);
  assert(!requests.some(file => file.includes('onnuri-catalog')), 'Market load must use only its pack');
  assert.equal(records.vendors.length, baseCount + expected.newListingCount);
  assert.equal(expected.loaded, true);
  assert.equal(records.vendorCoverage.find(entry => entry.dataset === 'onnuri' && entry.marketId === marketId).rawRowCount, expected.rawRowCount);
  assert(records.vendors.some(vendor => vendor.marketId === marketId && vendor.voucherEvidence));
  await Promise.all([app.national.loadVendors(records), app.national.loadVendors(records, records.markets[0].id), app.national.loadVendors(records)]);
  assert.equal(requests.filter(file => file.endsWith('onnuri-catalog.json')).length, 1);
  assert.equal(records.vendors.length, combinedCount);
  assert.equal(new Set(records.vendors.map(vendor => vendor.id)).size, combinedCount);
  assert.equal(records.onnuri.catalogLoaded, true);
  const byId = new Map(records.vendors.map(vendor => [vendor.id, vendor]));
  for (const vendor of curated) {
    const loaded = byId.get(vendor.id);
    for (const [key, value] of Object.entries(vendor)) assert.deepEqual(JSON.parse(JSON.stringify(loaded[key])), value, 'Curated field changed: ' + vendor.id + ':' + key);
  }
  let rawCount = 0;
  let matches = 0;
  for (const row of catalog.rows) {
    const vendor = byId.get(row[cols.curatedId] || row[cols.id]);
    assert(vendor, 'Missing listing: ' + row[cols.id]);
    const evidence = vendor.voucherEvidence.find(item => item.listingId === row[cols.id]);
    assert(evidence);
    assert.equal(evidence.sourceRows.length, row[cols.sourceRows].length);
    assert.equal(evidence.sourceDate, '2026-07-31');
    assert.equal(evidence.sourceDateBasis, 'dataset-page-only');
    assert.equal(evidence.pageDateMismatch, true);
    rawCount += evidence.sourceRows.length;
    if (row[cols.curatedId]) { matches++; continue; }
    for (const field of ['address', 'phone', 'stall', 'lat', 'lng']) assert.equal(vendor[field], null, 'No stall location/contact inference: ' + field);
    assert.equal(vendor.checkedAt, '2026-10-26');
    assert.equal(vendor.source.url, summary.source.url);
    assert.equal(vendor.products.length, row[cols.productsRaw] ? 1 : 0, 'Preserve blank goods');
    if (!vendor.products.length) assert.equal(vendor.category, 'other');
    if (vendor.matchReview === 'ambiguous-name') assert(vendor.source.title.includes('Unresolved same-name'));
  }
  assert.equal(rawCount, 71477);
  assert.equal(matches, 423);
  const newVendor = records.vendors.find(vendor => vendor.id.includes('-onnuri-'));
  const card = app.marketProfiles.vendorCard(newVendor, records.byId[newVendor.marketId], null, false, true);
  assert(card.includes('<h1>'));
  assert(!card.includes('Street address unavailable'), 'Omit a missing street address');
  assert(!card.includes('class="vendor-essentials"'), 'Do not infer location or hours for a blank record');
  assert(card.includes('https://map.naver.com/p/search/'), 'Allow a map search by name');
  assert(!card.includes('href="tel:'));
  assert.equal((await app.national.loadVendors(records)).length, combinedCount);
  assert.equal(records.vendors.length, combinedCount, 'Repeated loads must be additive/idempotent');

  const retry = environment();
  const partial = await retry.app.national.load();
  const packPath = 'assets/data/onnuri-markets/' + marketId + '.json';
  retry.fail.add(packPath);
  await assert.rejects(retry.app.national.loadVendors(partial, marketId));
  assert.equal(partial.vendors.length, baseCount);
  assert.equal(partial.onnuri.byMarket[marketId].loaded, false);
  retry.fail.delete(packPath);
  await retry.app.national.loadVendors(partial, marketId);
  assert.equal(partial.vendors.length, baseCount + expected.newListingCount);

  const malformed = environment();
  const intact = await malformed.app.national.load();
  malformed.tamper.set(packPath, data => data.rows.pop());
  await assert.rejects(malformed.app.national.loadVendors(intact, marketId), /count/i);
  assert.equal(intact.vendors.length, baseCount, 'Incomplete pack must not mutate curated records');
  malformed.tamper.delete(packPath);
  await malformed.app.national.loadVendors(intact, marketId);
  assert.equal(intact.vendors.length, baseCount + expected.newListingCount);

  const fallback = environment();
  fallback.fail.add('assets/data/onnuri-summary.json');
  const base = await fallback.app.national.load();
  assert.equal(base.vendors.length, baseCount, 'Optional source failure must preserve curated shops');
  assert.equal(base.onnuri.unavailable, true);
  fallback.fail.delete('assets/data/onnuri-summary.json');
  await fallback.app.national.loadVendors(base, marketId);
  assert.equal(base.onnuri.unavailable, false);
  console.log('PASS: modest base load, lazy market/all loading, ' + combinedCount.toLocaleString('en-US') + ' stable listings, 71,477 evidence rows, curated-field preservation, no stall coordinates, blanks, date caveat, ambiguity labels, concurrent idempotence and failure recovery.');
})().catch(error => { console.error(error); process.exitCode = 1; });
