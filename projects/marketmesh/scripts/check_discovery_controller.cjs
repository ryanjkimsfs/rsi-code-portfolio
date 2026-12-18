const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const homeHTML = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const declaredIds = new Set([...homeHTML.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
// Quick-preview content is created after a selection. All other controller
// nodes must exist in the real page, so removed UI cannot leave dead listeners.
['quickLayout', 'quickMarketPhotos'].forEach(id => declaredIds.add(id));
const nodes = new Map();
function element() {
  return {
    value: '', textContent: '', innerHTML: '', hidden: false, disabled: false, children: [], events: {}, dataset: {}, attributes: {}, open: false,
    addEventListener(type, callback) { this.events[type] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelectorAll() { return []; },
    querySelector() { return this.child || (this.child = element()); },
    insertAdjacentHTML(_where, html) { this.innerHTML += html; },
    showModal() { this.open = true; }, close() { this.open = false; if (this.events.close) this.events.close(); }, focus() {}
  };
}
function get(id) { assert(declaredIds.has(id), 'Controller references missing page element: ' + id); if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); }
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const markets = [
  { id: 'near', name: '가까운시장', province: '서울특별시', district: '중구', address: '서울 중구', products: ['농산물'], lat: 37.5668, lng: 126.978 },
  { id: 'far', name: '양말시장', province: '서울특별시', district: '성북구', address: '서울 성북구', products: ['의류'], lat: 37.60, lng: 127.0 },
  { id: 'busan', name: '부산시장', province: '부산광역시', district: '중구', address: '부산 중구', products: ['농산물'], lat: 35.1, lng: 129.0 },
  { id: 'unknown', name: '좌표없는시장', province: '서울특별시', district: '중구', address: '서울 중구', products: [], lat: null, lng: null }
];
const records = { markets, byId: Object.fromEntries(markets.map(market => [market.id, market])), vendors: [
  { id: 'produce', marketId: 'near', name: '채소가게', products: ['배추'], category: 'produce' },
  { id: 'socks', marketId: 'far', name: '양말가게', products: ['양말'], category: 'clothing' }
], content: [{ marketId: 'near', platform: 'instagram', title: '망원 소식', tags: ['망원시장', '전통시장'] }, { marketId: 'near', platform: 'x', title: '일본어 시장 게시물', tags: ['전통시장'] }, { marketId: 'busan', platform: 'weibo', title: '부산 중국어 게시물', tags: ['전통시장'] }], posts: [], archive: { layouts: [] } };
const requests = [], urls = [], events = {}, timers = new Map();
let timerNumber = 0, selectedMarket, userMarker, selectedVendor, previewOptions, previewSearch, viewport, fits = 0;
const app = {
  discoveryPreview: { create(options) { previewOptions = options; return { close() { get('discoveryPreview').hidden = true; get('discoveryMapSurface').hidden = false; }, open(_records, market, vendor, search) { previewSearch = search; selectedMarket = market.id; selectedVendor = vendor; get('discoveryPreview').hidden = false; get('discoveryMapSurface').hidden = true; } }; } },
  i18n: { lang: 'ko' }, dom: { esc }, ui: { shell() {} },
  national: { load: async () => records, ensureWebContext: () => true, positioned: value => Number.isFinite(value.lat) && Number.isFinite(value.lng), href: market => 'market.html?m=' + market.id, loadVendors: async () => {}, provinceName: value => value, regionTone: () => 'sky', regionShort: value => value, match: (market, query) => [market.name, market.province, market.district, ...market.products].join(' ').includes(query) },
  marketProfiles: { phone: () => '<span class="market-phone">전화번호 정보 없음</span>', bindActions() {}, name: market => market.name, localized: value => value, searchText: vendor => vendor.name + ' ' + vendor.products.join(' '), vendorCard: vendor => '<article>' + vendor.name + '</article>', history: () => '' },
  geo: { haversine(origin, market) { const radians = value => value * Math.PI / 180; const term = Math.sin(radians(market.lat-origin.lat)/2)**2 + Math.cos(radians(origin.lat))*Math.cos(radians(market.lat))*Math.sin(radians(market.lng-origin.lng)/2)**2; return 12742*Math.asin(Math.sqrt(term)); } },
  mediaLocale: { matches: () => false, matchesWritten: item => (item.language || 'ko') === app.i18n.lang, mount() {} },
  marketMedia: Object.assign(() => {}, { isSocialPost: () => true, platformName: platform => ({ instagram: 'Instagram', x: 'X', weibo: 'Weibo' }[platform] || ''), videoSelection: () => ({ initialCount: 0, posts: [] }), preview(host, cards) { host.innerHTML = cards.join(''); } }),
  marketArchive: { layouts: () => [], card: item => '<article>' + item.title + '</article>' },
  marketMap: { create: async () => ({ setMarkets() {}, fit() { fits++; }, focus(point, zoom) { viewport = { point, zoom }; }, select(market) { selectedMarket = market && market.id; }, showUser(origin) { userMarker = origin; } }) }
};
const context = vm.createContext({
  window: { MM: app, isSecureContext: true, addEventListener: (type, callback) => { events[type] = callback; } },
  document: { getElementById: get, querySelectorAll: () => [], body: { style: {} } },
  location: { search: '', pathname: '/index.html', hash: '' }, history: { replaceState: (_state, _title, url) => urls.push(url) },
  navigator: { geolocation: { getCurrentPosition(success, error) { requests.push({ success, error }); } } },
  URLSearchParams, Set, Map, Promise,
  setTimeout(callback) { const id = ++timerNumber; timers.set(id, callback); return id; }, clearTimeout(id) { timers.delete(id); }
});
for (const script of ['nearby-markets', 'national-directory']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);
const flush = () => new Promise(resolve => setImmediate(resolve));
function act(id, type, event = {}) { return get(id).events[type].call(get(id), { preventDefault() {}, ...event }); }
(async () => {
  await flush();
  assert(get('marketResultCount').textContent.includes('4개 시장'), 'Initial view retains all regions and missing-coordinate records');
  assert.equal(requests.length, 0, 'Do not request location on page load');
  assert.equal(viewport.zoom, 12, 'Initial map uses city scale');
  assert.equal(fits, 0, 'Catalogue loading must not zoom out to the nationwide bounds');
  assert(!get('marketScope').innerHTML.includes('서울 전체'));
  get('nearbyRadius').value = '1'; act('nearbyRadius', 'change');
  assert.equal(requests.length, 0, 'Selecting a radius does not silently request permission');
  act('useLocation', 'click');
  requests[0].success({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 20 } });
  assert(get('marketResultCount').textContent.includes('1개 시장'));
  assert(get('nearbyMarketList').innerHTML.includes('가까운시장'));
  assert(!get('nearbyMarketList').innerHTML.includes('양말시장'));
  assert.equal(userMarker.lat, 37.5665);
  get('nearbyRadius').value = '5'; act('nearbyRadius', 'change');
  assert(get('marketResultCount').textContent.includes('2개 시장'));
  assert(get('nearbyMarketList').innerHTML.indexOf('가까운시장') < get('nearbyMarketList').innerHTML.indexOf('양말시장'));
  act('forgetLocation', 'click');
  assert.equal(userMarker, null);
  assert(!get('nearbyMarketList').innerHTML.includes(' km'));
  act('useLocation', 'click');
  get('marketScope').value = '부산광역시'; act('marketScope', 'change');
  requests[1].success({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 20 } });
  assert.equal(get('marketScope').value, '부산광역시', 'Ignore stale geolocation after area selection');
  assert(get('marketListResults').innerHTML.includes('부산시장'));
  act('resetDiscovery', 'click');
  records.vendors.push({ id: 'more-socks', marketId: 'far', name: '두번째양말가게', products: ['양말'], category: 'clothing' });
  get('marketQuery').value = '양말'; act('marketSearch', 'submit');
  assert(get('marketListResults').innerHTML.includes('양말시장'), 'Product search lists the matching market');
  assert(!get('marketListResults').innerHTML.includes('data-vendor='));
  assert(get('marketResultCount').textContent.startsWith('1개 시장'), 'Multiple matching shops produce one market result');
  assert.equal(viewport.point.id, 'far');
  assert.equal(viewport.zoom, 13, 'Search focuses the matching market at neighbourhood scale');
  assert.equal(requests.length, 3, 'Explicit product search requests location for closest matches');
  act('marketListResults', 'click', { target: { closest: () => ({ dataset: { market: 'far' } }) } });
  assert.equal(selectedVendor, undefined);
  assert.equal(previewSearch.query, '양말');
  assert.equal(get('discoveryMapSurface').hidden, true);
  selectedMarket = null; previewOptions.onClose(true);
  assert.equal(selectedMarket, 'far', 'Back restores the selected market');
  act('goodsShortcuts', 'click', { target: { closest: () => ({ dataset: { category: 'produce' } }) } });
  assert(get('marketResultCount').textContent.startsWith('0'), 'Category filters combine with text search');
  assert.equal(selectedMarket, null, 'Changing the search clears the previous selection');
  act('resetDiscovery', 'click');
  get('socialPlatform').value = 'x'; act('socialPlatform', 'change');
  assert(get('homeSocial').innerHTML.includes('일본어 시장 게시물'));
  assert(!get('homeSocial').innerHTML.includes('망원 소식'));
  assert(urls.at(-1).includes('platform=x'), 'Platform filter survives shareable URLs');
  get('contentTag').value = '없는태그'; act('hashtagSearch', 'submit');
  assert.equal(get('homeSocial').innerHTML, '', 'Platform and hashtag combine');
  get('contentTag').value = ''; act('hashtagSearch', 'submit');
  get('marketScope').value = '부산광역시'; act('marketScope', 'change');
  assert(get('homeSocial').innerHTML.includes('일본어 시장 게시물'), 'Market region changes leave homepage social posts in place');
  get('socialPlatform').value = 'weibo'; act('socialPlatform', 'change');
  assert(get('homeSocial').innerHTML.includes('부산 중국어 게시물'));
  get('socialPlatform').value = 'invalid'; act('socialPlatform', 'change');
  assert.equal(get('socialPlatform').value, '');
  act('resetDiscovery', 'click');
  get('contentTag').value = '망'; act('contentTag', 'compositionstart'); act('contentTag', 'input');
  assert.equal(get('contentTag').value, '망', 'Do not erase partially composed Korean input');
  get('contentTag').value = '망원'; act('contentTag', 'compositionend');
  assert(get('homeSocial').innerHTML.includes('망원 소식'));
  events['mm:media-language-change']();
  assert.equal(get('contentTag').value, '망원', 'Media rerender preserves the typed hashtag');
  get('marketQuery').value = '가까운시장'; act('marketSearch', 'submit');
  await flush();
  assert.equal(selectedMarket, 'near');
  assert.equal(get('discoveryPreview').hidden, false, 'Exact-market submit opens inline preview');
  assert.equal(get('discoveryMapSurface').hidden, true, 'Preview replaces map rather than opening a modal');
  assert(!homeHTML.includes('data-result-type=') && !homeHTML.includes('id="featuredShops"'), 'Separate shop browsing is removed');
  assert(urls.every(url => !/37\.5665|126\.978|latitude|longitude|lat=|lng=/.test(url)), 'Never put the visitor location into shareable URLs');
  act('resetDiscovery', 'click');
  records.content.push({marketId:'near',platform:'x',language:'ja',title:'日本語の市場投稿',tags:['市場']}, {marketId:'near',platform:'weibo',language:'zh',title:'中文市场帖子',tags:['市场']}, {marketId:'near',platform:'web',kind:'article',language:'en',title:'English market guide'});
  act('resetDiscovery', 'click');
  app.i18n.lang = 'ja'; events['mm:media-language-change']();
  assert(get('homeSocial').innerHTML.includes('日本語の市場投稿'));
  assert(!get('homeSocial').innerHTML.includes('망원 소식'));
  assert(!get('homeReading').innerHTML.includes('English market guide'));
  app.i18n.lang = 'zh'; events['mm:media-language-change']();
  assert(get('homeSocial').innerHTML.includes('中文市场帖子'));
  assert(!get('homeSocial').innerHTML.includes('日本語の市場投稿'));
  app.i18n.lang = 'en'; events['mm:media-language-change']();
  assert(get('homeReading').innerHTML.includes('English market guide'));
  act('forgetLocation', 'click'); act('resetDiscovery', 'click');
  get('marketScope').value = '부산광역시'; act('marketScope', 'change');
  get('resultSort').value = 'distance'; act('resultSort', 'change');
  const staleSort = requests.at(-1);
  get('resultSort').value = 'relevance'; act('resultSort', 'change');
  staleSort.success({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 20 } });
  assert.equal(get('resultSort').value, 'relevance', 'Late location cannot override a newer sort choice');
  get('resultSort').value = 'distance'; act('resultSort', 'change');
  requests.at(-1).success({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 20 } });
  assert.equal(get('marketScope').value, '부산광역시', 'Distance sorting preserves the chosen province');
  assert(get('marketListResults').innerHTML.includes('부산시장'));
  act('forgetLocation', 'click'); act('resetDiscovery', 'click');
  get('marketQuery').value = '부산'; const locationCount = requests.length; act('marketSearch', 'submit');
  assert.equal(requests.length, locationCount, 'Area search does not request location');
  act('useLocation', 'click'); requests.at(-1).success({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 20 } });
  act('marketSearch', 'submit');
  assert(get('marketListResults').innerHTML.includes('부산시장'), 'Explicit area search survives a previously active nearby radius');
  console.log('PASS: all regions, 1/5km filtering, independent nearest rail, product/category search, geolocation consent and stale replies, location clearing, Korean hashtag composition, media rerender, inline detail preview and URL privacy.');
})().catch(error => { console.error(error); process.exitCode = 1; });
