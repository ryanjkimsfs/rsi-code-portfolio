const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'map.html'), 'utf8');
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
const nodes = new Map();
function get(id) {
  assert(ids.has(id), 'Missing map node: ' + id);
  if (!nodes.has(id)) nodes.set(id, { value: '', hidden: true, textContent: '', innerHTML: '', dataset: {}, events: {}, checked: false, querySelectorAll: () => [], addEventListener(type, fn) { this.events[type] = fn; }, setAttribute() {} });
  return nodes.get(id);
}
get('nearbyRadius').value = '5';
const markets = [{ id: 'seoul', name: '서울시장', province: '서울특별시', products: [], lat: 37.5, lng: 127 }, { id: 'busan', name: '부산시장', province: '부산광역시', products: [], lat: 35.1, lng: 129 }];
const records = { markets, byId: Object.fromEntries(markets.map(m => [m.id, m])), vendors: [{ id: 'apple', name: '사과가게', marketId: 'seoul', products: ['사과'] }], content: [], posts: [], archive: { layouts: [{ marketId: 'seoul' }] } };
const locations = [], urls = [];
let opened, activePins, selectedPin, resolveMap, previewOptions, viewport, fits = 0;
const app = {
  dom: { esc: String }, i18n: { lang: 'ko', text: ko => ko }, url: { param: key => key === 'm' ? 'seoul' : key === 'scope' ? 'all' : '' }, ui: { shell() {} },
  national: { load: async () => records, loadVendors: async () => records.vendors, ensureWebContext: () => true, positioned: value => Number.isFinite(value.lat) && Number.isFinite(value.lng), match: (market, query) => market.name.includes(query), href: m => 'market.html?m=' + m.id },
  marketProfiles: { name: m => m.name, phone: () => '', localized: v => v, bindActions() {}, searchText: v => v.name + ' ' + v.products.join(' ') },
  discoveryPreview: { create: options => { previewOptions = options; return { open(_records, market, vendor, search) { opened = { market, vendor, search }; get('discoveryPreview').hidden = false; get('discoveryMapSurface').hidden = true; }, close() { get('discoveryPreview').hidden = true; get('discoveryMapSurface').hidden = false; } }; } },
  marketMap: { create: () => new Promise(resolve => { resolveMap = () => resolve({ setMarkets(value) { activePins = value; }, fit() { fits++; }, focus(point, zoom) { viewport = { point, zoom }; }, select(market) { selectedPin = market && market.id; }, showUser() {}, destroy() {} }); }) },
  geo: { locate: callback => locations.push(callback), haversine: (a, b) => Math.abs(a.lat - b.lat) * 111 }
};
const context = vm.createContext({ window: { MM: app, addEventListener() {} }, document: { getElementById: get, querySelectorAll: () => [] }, location: { href: 'http://localhost/map.html?layouts=1' }, history: { replaceState(_a, _b, url) { urls.push(String(url)); } }, URL, Set, Map, WeakMap, Promise, setTimeout, clearTimeout });
for (const file of ['nearby-markets', 'national-map']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', file + '.js'), 'utf8'), context);
const flush = () => new Promise(resolve => setImmediate(resolve));
const act = (id, event, extra = {}) => get(id).events[event].call(get(id), { preventDefault() {}, ...extra });
(async () => {
  await flush();
  assert(get('mapResults').textContent.startsWith('2개 시장'));
  assert(!ids.has('layoutOnly'));
  assert(!new URL(urls.at(-1)).searchParams.has('layouts'), 'Retired layout-only links no longer hide markets');
  assert.equal(locations.length, 0, 'No location permission on load');
  act('marketList', 'click', { target: { closest: selector => selector === '[data-market]' ? { dataset: { market: 'busan' } } : null } });
  resolveMap(); await flush();
  assert.equal(selectedPin, 'busan', 'Late map readiness preserves the newer user selection');
  assert(urls.at(-1).includes('m=busan'));
  assert.equal(fits, 0, 'Initial map is not fitted to all Korea');
  selectedPin = null; previewOptions.onClose(true);
  assert.equal(selectedPin, 'busan', 'Back restores the market selected before map readiness');
  get('mapSearch').value = 'apples'; act('mapSearchForm', 'submit');
  assert(get('marketList').innerHTML.includes('data-market="seoul"'));
  assert(!get('marketList').innerHTML.includes('data-vendor='));
  assert.equal(viewport.point.id, 'seoul');
  assert.equal(viewport.zoom, 13);
  assert.equal(locations.length, 1, 'Explicit product submit requests location');
  get('mapProvince').value = '부산광역시'; act('mapProvince', 'change');
  locations[0]({ lat: 37.5, lng: 127 });
  assert.equal(get('mapProvince').value, '부산광역시');
  assert(get('mapResults').textContent.startsWith('0개 시장'), 'Stale location cannot overwrite region');
  act('allMarkets', 'click');
  get('mapSearch').value = 'apples'; act('mapSearchForm', 'submit');
  locations[1]({ lat: 37.5, lng: 127 });
  assert(get('marketList').innerHTML.includes('0 m'), 'Distance is shown for the market itself');
  act('marketList', 'click', { target: { closest: selector => selector === '[data-market]' ? { dataset: { market: 'seoul' } } : null } });
  assert.equal(opened.vendor, undefined);
  assert.equal(opened.search.query, 'apples');
  selectedPin = null; previewOptions.onClose(true);
  assert.equal(selectedPin, 'seoul');
  assert(urls.at(-1).includes('m=seoul'), 'Back retains the selected market in the URL');
  assert.equal(get('discoveryMapSurface').hidden, true);
  get('mapSearch').value = '서울시장'; act('mapSearchForm', 'submit');
  assert.equal(opened.market.id, 'seoul');
  assert.equal(opened.vendor, undefined, 'Exact market opens market preview');
  assert(activePins.some(m => m.id === 'seoul'));
  assert(!html.includes('<dialog id="marketDialog"'), 'No result popup remains');
  assert(urls.every(url => !/lat=|lng=|37\.5/.test(url)), 'Visitor location stays out of URLs');
  act('allMarkets', 'click');
  assert(get('mapResults').textContent.startsWith('2개 시장'), 'Clear filters restores all regions even with location');
  get('mapSearch').value = '부산'; const locationCount = locations.length; act('mapSearchForm', 'submit');
  assert.equal(locations.length, locationCount);
  assert(get('marketList').innerHTML.includes('부산시장'), 'Area search is not narrowed to the user radius');
  records.vendors.push({ id: 'near-vendor-far-market', name: '근처사과', marketId: 'busan', products: ['사과'], lat: 37.51, lng: 127 });
  records.archive.layouts.push({ marketId: 'busan' });
  get('mapSearch').value = 'apples'; act('mapSearchForm', 'submit');
  assert(!get('marketList').innerHTML.includes('data-market="busan"'), 'Market results respect the market location radius');
  assert(get('marketList').innerHTML.includes('data-market="seoul"'), 'Product search retains eligible nearby markets');
  for (const dependency of ['media-locale.js', 'media-rail.js', 'market-media.js']) assert(html.includes(dependency), 'Archive layout viewer needs ' + dependency);
  console.log('PASS: market-based product search, map focus restoration, exact markets, inline detail, source distance labels, permission timing, stale location cancellation and URL privacy.');
})().catch(error => { console.error(error); process.exitCode = 1; });
