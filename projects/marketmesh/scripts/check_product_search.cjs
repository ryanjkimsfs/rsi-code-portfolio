// Fixture-only regression check: no browser, network, database or environment files.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const app = { i18n: { lang: 'en' }, dom: { esc: String }, geo: {
  // A deterministic distance makes coordinate choice and sorting observable.
  haversine: (origin, point) => Math.hypot(point.lat - origin.lat, point.lng - origin.lng) * 100
} };
const context = vm.createContext({ window: { MM: app } });
for (const script of ['national-data', 'market-profiles', 'nearby-markets']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);
}
const markets = [
  { id: 'seoul', name: '중앙시장', province: '서울특별시', district: '중구', address: '서울 중구', products: ['농산물'], lat: 37.55, lng: 127,
    profile: { translations: { en: { name: 'Central Market' } } } },
  { id: 'busan', name: '부산시장', province: '부산광역시', district: '중구', address: '부산 중구', products: ['과일'], lat: 35.1, lng: 129 },
  { id: 'unknown', name: '좌표없는시장', province: '서울특별시', district: '강동구', products: [], lat: null, lng: null },
  { id: 'pineapple', name: 'Pineapple Market', province: '서울특별시', district: '강동구', products: ['pineapple'], lat: 37.58, lng: 127 },
  { id: 'recorded', name: '기록시장', province: '서울특별시', district: '강동구', products: ['사과'], lat: 37.59, lng: 127 }
];
function vendor(id, products, extra = {}) {
  return { id, name: id + ' 상회', marketId: 'seoul', category: 'other', products, menu: [], ...extra };
}
const vendors = [
  vendor('apple-ko', ['사과, 배'], { lat: 37.51, lng: 127 }),
  vendor('apple-en', ['Fresh apples'], { lat: 37.53, lng: 127 }),
  vendor('apple-ja', ['りんご'], { lat: 999, lng: 127 }),
  vendor('apple-zh', ['苹果']),
  vendor('translated', [], { translations: { ja: { products: ['りんご'] } } }),
  vendor('fruit-ko', ['과일']),
  vendor('fruit-ja', ['果物']),
  vendor('fruit-zh', ['水果']),
  vendor('fruit-cheonggwa', ['청과']),
  vendor('fruit-gwasil', ['과실']),
  vendor('pear', ['배']),
  vendor('banana', ['Bananas']),
  vendor('category-only', [], { category: 'produce' }),
  vendor('cabbage', ['배추'], { category: 'produce' }),
  vendor('potato', ['감자'], { category: 'produce' }),
  vendor('pineapple-only', ['pineapple'], { marketId: 'pineapple' }),
  vendor('name-only', ['phones'], { name: 'Apple Electronics' }),
  vendor('socks', ['양말'], { name: '양말가게', category: 'clothing' }),
  vendor('busan-apple', ['사과'], { marketId: 'busan', category: 'produce' }),
  vendor('unknown-apple', ['사과'], { marketId: 'unknown' }),
  vendor('located-apple', ['사과'], { marketId: 'unknown', lat: 37.52, lng: 127 })
];
const records = {
  markets, vendors, byId: Object.fromEntries(markets.map(market => [market.id, market])),
  posts: [{ marketId: 'seoul' }],
  content: [{ marketId: 'seoul', shops: ['양말가게'], tags: ['전통시장'] },
    { marketId: 'pineapple', shops: ['Apple Electronics'], tags: [] }]
};
const select = (query = '', state = {}, source = records) => app.nearbyMarkets.select(source, { mode: 'all', query, ...state });
const ids = selection => Array.from(selection.vendors, entry => entry.vendor.id).sort();
const marketIds = selection => Array.from(selection.markets, entry => entry.market.id).sort();
const kind = (query = '', state = {}, source = records) => app.nearbyMarkets.resultType(select(query, state, source), { query, ...state });
const appleIds = ['apple-ko', 'apple-en', 'apple-ja', 'apple-zh', 'translated', 'busan-apple', 'unknown-apple', 'located-apple'].sort();
for (const query of ['사과', 'apple', 'apples', 'りんご', '苹果', ' ＡＰＰＬＥＳ ']) {
  assert.deepEqual(ids(select(query)), appleIds, query + ': only recorded apple products qualify');
  assert.equal(kind(query), 'shops');
  assert(marketIds(select(query)).includes('recorded'), 'Recorded market goods remain searchable');
  assert(!marketIds(select(query)).includes('pineapple'), 'Substring/name/social mentions are not apple stock');
}
const fruitIds = appleIds.concat(['fruit-ko', 'fruit-ja', 'fruit-zh', 'fruit-cheonggwa', 'fruit-gwasil', 'pear', 'banana', 'pineapple-only']).sort();
for (const query of ['과일', 'fruit', '果物', '水果', '청과', '과실']) {
  assert.deepEqual(ids(select(query)), fruitIds, query + ': require explicit fruit evidence; a mixed produce category is insufficient');
  assert.equal(kind(query), 'shops');
}
for (const id of ['category-only', 'cabbage', 'potato']) {
  assert(!ids(select('fruit')).includes(id), id + ': vegetable/unknown produce is not fruit evidence');
  assert(ids(select('', { category: 'produce' })).includes(id), 'The produce shortcut remains broad');
}
assert.deepEqual(ids(select('Seoul apples')), appleIds.filter(id => id !== 'busan-apple'));
assert.deepEqual(ids(select('서울시 苹果')), appleIds.filter(id => id !== 'busan-apple'));
assert.deepEqual(ids(select('중앙시장 りんご')), appleIds.filter(id => !['busan-apple', 'unknown-apple', 'located-apple'].includes(id)));
assert.deepEqual(ids(select('사과', { category: 'produce' })), ['busan-apple']);
assert.deepEqual(ids(select('사과', { province: '부산광역시' })), ['busan-apple']);
assert(!ids(select('apple', { coverage: 'seoul' })).includes('busan-apple'));
assert.deepEqual(ids(select('apple', { district: '강동구' })), ['located-apple', 'unknown-apple']);
assert.deepEqual(ids(select('양말')), ['socks']);
assert.deepEqual(ids(select('Apple Electronics')), ['name-only'], 'Exact shop names remain searchable');
assert.deepEqual(marketIds(select('Central Market')), ['seoul']);
assert.equal(select('양말', { tag: '전통' }).content.length, 1);
assert.equal(select('양말', { tag: '없는태그' }).content.length, 0);
assert.deepEqual(marketIds(select('', { videos: true })), ['seoul']);
for (const query of ['', '   ', '서울', 'Seoul', '서울 중구', '중앙시장', 'Central Market']) assert.equal(kind(query), 'markets', query);
assert.equal(kind('양말'), 'shops');
assert.equal(kind('Apple Electronics'), 'shops');
assert.equal(kind('', { category: 'produce' }), 'shops');
assert.equal(kind('서울', { category: 'produce' }), 'shops');
assert.equal(kind('', { category: 'services' }), 'markets');
const noApples = { ...records, vendors: vendors.filter(item => ['category-only', 'cabbage', 'pineapple-only', 'name-only'].includes(item.id)),
  markets: markets.filter(market => market.id !== 'recorded') };
for (const query of ['사과', 'apples', 'りんご', '苹果']) {
  assert.deepEqual(ids(select(query, {}, noApples)), []);
  assert.deepEqual(marketIds(select(query, {}, noApples)), [], 'No generic fruit market or article-name fallback');
  assert.equal(kind(query, {}, noApples), 'shops', 'An empty product query must stay an empty shop result');
}
const origin = { lat: 37.5, lng: 127 };
const located = select('apples', { origin, sort: 'distance' });
assert.deepEqual(Array.from(located.vendors.slice(0, 3), entry => entry.vendor.id), ['apple-ko', 'located-apple', 'apple-en']);
for (const entry of located.vendors) {
  const exact = app.national.positioned(entry.vendor);
  const point = exact ? entry.vendor : app.national.positioned(entry.market) ? entry.market : null;
  assert.equal(entry.distance, point ? app.geo.haversine(origin, point) : null);
  assert.equal(entry.distanceApproximate, Boolean(point && !exact));
}
assert.equal(located.vendors.at(-1).vendor.id, 'unknown-apple', 'Unknown distance sorts last');
for (const entry of select('apples').vendors) {
  assert.equal(entry.distance, null);
  assert.equal(entry.distanceApproximate, false, 'No origin means no claimed approximate distance');
}
assert(select('apples', { origin: { lat: NaN, lng: 127 } }).vendors.every(entry => entry.distance === null));
const near = select('', { origin, mode: 'nearby', radius: 10, sort: 'distance' });
assert(near.markets.every(entry => entry.distance !== null && entry.distance <= 10));
assert.deepEqual(Array.from(near.markets, entry => entry.market.id), ['seoul', 'pineapple', 'recorded']);
const radiusMarkets = [
  { id: 'near', name: '가까운시장', province: '서울특별시', district: '중구', products: [], lat: 0.04, lng: 0 },
  { id: 'far', name: '먼시장', province: '부산광역시', district: '중구', products: [], lat: 1, lng: 0 },
  { id: 'missing', name: '위치없는시장', province: '서울특별시', district: '강동구', products: [], lat: null, lng: null }
];
const radiusRecords = {
  markets: radiusMarkets, byId: Object.fromEntries(radiusMarkets.map(market => [market.id, market])), content: [], posts: [],
  vendors: [
    vendor('near-missing', ['사과'], { marketId: 'missing', lat: 0.01, lng: 0 }),
    vendor('near-far', ['사과'], { marketId: 'far', lat: 0.02, lng: 0 }),
    vendor('far-near', ['사과'], { marketId: 'near', lat: 0.2, lng: 0 }),
    vendor('fallback-near', ['사과'], { marketId: 'near', lat: 999, lng: 0 }),
    vendor('fallback-far', ['사과'], { marketId: 'far' }),
    vendor('unknown-both', ['사과'], { marketId: 'missing' }),
    vendor('boundary', ['사과'], { marketId: 'missing', lat: 0.05, lng: 0 })
  ]
};
const radiusState = { mode: 'nearby', origin: { lat: 0, lng: 0 }, radius: 5, sort: 'distance' };
for (const query of ['', 'apples']) {
  const selection = select(query, radiusState, radiusRecords);
  assert.deepEqual(Array.from(selection.vendors, entry => entry.vendor.id), ['near-missing', 'near-far', 'fallback-near', 'boundary'], 'Shop radius uses its own coordinates before market fallback');
  assert.deepEqual(marketIds(selection), ['near'], 'Market radius still uses market coordinates');
  assert.equal(selection.vendors.find(entry => entry.vendor.id === 'fallback-near').distanceApproximate, true);
  assert(selection.vendors.filter(entry => entry.vendor.id !== 'fallback-near').every(entry => entry.distanceApproximate === false));
}
assert.deepEqual(ids(select('apples', { ...radiusState, province: '서울특별시' }, radiusRecords)), ['boundary', 'fallback-near', 'near-missing']);
assert.deepEqual(ids(select('apples', { ...radiusState, district: '강동구' }, radiusRecords)), ['boundary', 'near-missing']);
assert.equal(kind('위치없는시장', radiusState, radiusRecords), 'markets', 'An exact market query remains a market query when only its shop has coordinates');
assert.equal(kind('강동구', radiusState, radiusRecords), 'markets', 'Area queries remain market queries with independent shop radius');
assert.equal(select('apples', { ...radiusState, mode: 'all' }, radiusRecords).vendors.length, 7, 'All mode must not apply a nearby radius');
assert.equal(select('', { mode: 'welcome' }).markets.length, 0);
assert.equal(select('', { radius: 999 }).radius, 10);
assert(app.nearbyMarkets.matches('서울특별시 중앙 시장', '서울시 중앙'));
console.log('PASS: multilingual apple/fruit evidence without vegetable-only produce, broad category shortcuts, area/category filters, result kinds, independent shop radius, coordinate fallback/sorting, and existing market/media behavior.');
