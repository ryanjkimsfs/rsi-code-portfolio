const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const vendor = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/vendor-research-yeongdeungpo.json'))).vendors[0];
const market = { id: vendor.marketId, name: '영등포전통시장' };
let stored = [];
let storageBlocked = false;
let clipboardBlocked = false;
let copied;
let click;
let registrations = 0;
const status = { textContent: '' };
const control = {
  dataset: { saveVendor: vendor.id },
  closest: () => ({ querySelector: () => status }),
  dispatchEvent() {},
  setAttribute(name, value) { this[name] = value; }
};
const app = {
  i18n: { lang: 'en' },
  dom: { esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') },
  storage: { get: () => stored, set: (_key, value) => { if (!storageBlocked) stored = value; } },
  national: { href: item => 'market.html?m=' + item.id, safeLink: value => value.startsWith('https://') ? value : null }
};
const context = vm.createContext({
  window: { MM: app }, URL, Event, location: { href: 'https://example.com/index.html?q=private' },
  navigator: { clipboard: { writeText: async value => { if (clipboardBlocked) throw Error('blocked'); copied = value; } } },
  document: { addEventListener: (_type, listener) => { click = listener; registrations++; }, querySelectorAll: () => [control] }
});
vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/market-profiles.js'), 'utf8'), context);
async function act(dataset) {
  control.dataset = dataset;
  await click({ target: { closest: () => control } });
}
(async () => {
  stored = { invalid: true };
  assert.equal(app.marketProfiles.savedIds().length, 0);
  stored = [];
  app.marketProfiles.bindActions({ vendors: [vendor] });
  app.marketProfiles.bindActions({ vendors: [vendor] });
  assert.equal(registrations, 1, 'Retry must not double-bind actions');
  await act({ saveVendor: vendor.id });
  assert.equal(stored[0], vendor.id);
  assert.equal(control['aria-pressed'], 'true');
  assert.equal(status.textContent, 'Saved in this browser.');
  assert(app.marketProfiles.vendorCard(vendor, market).includes('aria-pressed="true"'));
  await act({ saveVendor: vendor.id });
  assert.equal(stored.length, 0);
  storageBlocked = true;
  await act({ saveVendor: vendor.id });
  assert(status.textContent.includes('Could not save'));
  assert.equal(control['aria-pressed'], 'false');
  await act({ shareVendor: vendor.id });
  assert.equal(copied, 'https://example.com/shop.html?s=' + encodeURIComponent(vendor.id));
  assert(!copied.includes('private'));
  clipboardBlocked = true;
  await act({ shareVendor: vendor.id });
  assert(status.textContent.includes(copied));
  const unknown = app.marketProfiles.vendorCard({ ...vendor, phone: null }, market, null, false, true);
  assert(unknown.includes('<h1>'));
  assert(!unknown.includes('Street address unavailable'));
  assert(!unknown.includes('Phone unavailable'));
  assert(!unknown.includes('href="tel:'));
  assert(!unknown.includes('Opening hours'), 'Avoid a placeholder when there are no hours or contact details');
  const direct = { ...vendor, address:'Market Alley', stall:'B23', phone:'02-1234-5678' };
  const detail = app.marketProfiles.vendorCard(direct, market, null, true, true);
  for (const token of ['Market Alley', 'B23', 'tel:0212345678', 'Call for hours', 'map.naver.com', 'data-vendor-layout', 'data-share-vendor']) {
    assert(detail.includes(token), 'Keep customer detail ' + token);
  }
  const open = app.marketProfiles.vendorCard({ ...direct, hours: '09:00–18:00' }, market);
  assert(open.includes('09:00–18:00') && !open.includes('Call for hours'));
  const source = { title:'Onnuri · Unresolved same-name · grouped source rows', url:'https://example.org/directory' };
  const voucher = app.marketProfiles.vendorCard({ ...direct, source, voucherEvidence:[{ dataset:'onnuri', digitalVoucher:'Y', source }] }, market);
  assert(voucher.includes('Onnuri voucher · Digital') && voucher.includes(source.url));
  assert(!/grouped source rows|Registration year|Unresolved same-name|2026-07-31/.test(voucher));
  const local = app.marketProfiles.vendorCard({ ...direct, source:{ title:'MarketMesh', url:'assets/img/stalls/observed/example.webp' } }, market);
  assert(!local.includes('vendor-source'), 'A local photograph needs no duplicate source link');
  assert(!unknown.includes('Open now'));
  assert(!unknown.includes('Source checked'), 'Internal source-check dates stay out of customer cards');
  console.log('PASS: shared shop actions, persistence/error reporting, duplicate binding, private share URLs, clipboard fallback, honest hours/phone states and detailed heading.');
})().catch(error => { console.error(error); process.exitCode = 1; });
