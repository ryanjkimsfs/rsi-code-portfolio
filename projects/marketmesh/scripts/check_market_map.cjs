// Provider contract tests; no key, browser, package install or network required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/js/market-map.js'), 'utf8');
const fixture = [
  { id: 'seoul-a', name: 'Fixture Seoul A', lat: 37.57, lng: 126.98 },
  { id: 'seoul-b', name: 'Fixture Seoul B', lat: 37.57001, lng: 126.98001 },
  { id: 'busan', name: 'Fixture Busan', lat: 35.1, lng: 129.1 },
  { id: 'missing', name: 'Fixture without coordinates', lat: null, lng: null },
  { id: 'invalid', name: 'Invalid', lat: 91, lng: 200 },
  { id: 'tokyo', name: 'Outside Korea', lat: 35.68, lng: 139.69 },
  { id: 'pyongyang', name: 'Outside South Korea', lat: 39.03, lng: 125.75 }
];
const contextMask = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[110, 20], [145, 20], [145, 50], [110, 20]], [[125, 33], [125, 38], [130, 38], [125, 33]]] } }] };
function harness(settings = {}) {
  const maps = [], pins = [], masks = [], scripts = [], statuses = [], frames = new Map(), listeners = new Map();
  let sequence = 0;
  function element(tagName = 'div') { return { tagName, dataset: {}, style: {}, attrs: {}, handlers: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, v) { this.handlers[k] = v; }, replaceChildren() {}, remove() {}, clientWidth: 800, clientHeight: 500 }; }
  const host = element();
  function map(kind, options) {
    const value = { kind, options, zoom: 7, pins: [], handlers: {}, setView(center, zoom) { this.center = center; this.zoom = zoom; return this; }, setCenter(center) { this.center = [center.lat, center.lng]; }, setZoom(zoom) { this.zoom = zoom; }, getZoom() { return this.zoom; }, getBounds() { return { pad() { return this; }, contains(point) { return point[0] > 36; }, hasLatLng(point) { return point.lat > 36; } }; }, on(type, callback) { this.handlers[type] = callback; return this; }, fitBounds(points) { this.fitted = points; }, invalidateSize() { this.resized = (this.resized || 0) + 1; }, setSize() { this.resized = (this.resized || 0) + 1; }, remove() { this.destroyed = true; }, destroy() { this.destroyed = true; if (settings.destroyFailure) throw new Error("SDK was invalidated after authentication failure"); } };
    maps.push(value); return value;
  }
  function marker(point, options = {}) {
    const result = { point, options, handlers: {}, element: element(), on(type, fn) { this.handlers[type] = fn; return this; }, addTo(map) { this.map = map; map.pins.push(this); return this; }, remove() { this.removed = true; }, getElement() { return this.element; }, bindTooltip() { return this; }, setMap(map) { this.map = map; if (!map) this.removed = true; } };
    pins.push(result); return result;
  }
  const tile = { handlers: {}, on(type, fn) { this.handlers[type] = fn; return this; }, addTo() { return this; } };
  function mask(options) { const layer = { options, addTo(map) { this.map = map; return this; }, setMap(map) { this.map = map; } }; masks.push(layer); return layer; }
  const L = { map: (_host, options) => map('leaflet', options), tileLayer: (_url, options) => { tile.options = options; return tile; }, geoJSON: (data, options) => mask({ data, ...options }), divIcon: value => value, marker, circleMarker: marker };
  const N = { Map: function (_host, options) { return map('naver', options); }, LatLng: function (lat, lng) { this.lat = lat; this.lng = lng; }, LatLngBounds: function (sw, ne) { this.sw = sw; this.ne = ne; this.extend = () => {}; }, Polygon: function (options) { return mask(options); }, Marker: function (options) { return marker(options.position, options); }, Size: function () {}, Point: function () {}, Position: { TOP_RIGHT: 1 }, Event: { addListener(_map, _type, fn) { return fn; }, removeListener() {} } };
  const window = { MM: { i18n: { lang: 'en' } }, navigator: { onLine: settings.online !== false }, addEventListener(type, fn) { listeners.set(type, fn); }, removeEventListener(type) { listeners.delete(type); } };
  if (settings.leaflet !== false) window.L = L;
  if (settings.naver) window.naver = { maps: N };
  const document = { getElementById: () => host, querySelector: () => true, createElement: element, head: { appendChild(node) { scripts.push(node); queueMicrotask(() => { if (settings.authDuringLoad) window.navermap_authFailure(); if (settings.loadNaver && /ncpKeyId=/.test(node.src)) { if (settings.earlyCallback) window.__mmNaverReady(); window.naver = { maps: N }; if (!settings.earlyCallback) window.__mmNaverReady(); if (node.onload) node.onload(); } else if (node.onerror) node.onerror(); }); } } };
  const context = { window, document, AbortController, setTimeout, clearTimeout, requestAnimationFrame(fn) { frames.set(++sequence, fn); return sequence; }, cancelAnimationFrame(id) { frames.delete(id); }, fetch: async (url) => { if (url.endsWith('korea-context-mask.json')) { if (settings.maskFailure) throw Error('mask-unavailable'); return { ok: true, json: async () => contextMask }; } if (settings.configFailure) throw Error('config-unavailable'); return { ok: true, json: async () => ({ naverClientId: settings.key || '' }) }; } };
  vm.runInNewContext(source, context);
  return { window, maps, pins, masks, scripts, statuses, listeners, tile, host, create: () => window.MM.marketMap.create('fixture', { onStatus: status => statuses.push(status), onSelect: market => { harness.selected = market; } }), flush() { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn()); } };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
function insideRing(point, ring) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const a = ring[index], b = ring[previous];
    if ((a[1] > point.lat) !== (b[1] > point.lat) && point.lng < (b[0] - a[0]) * (point.lat - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
(async () => {
  const sourceMask = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data/korea-context-mask.json'), 'utf8'));
  const rings = sourceMask.features[0].geometry.coordinates;
  const masked = point => insideRing(point, rings[0]) && !rings.slice(1).some(ring => insideRing(point, ring));
  const markets = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data/markets.json'), 'utf8')).markets;
  assert(markets.length > 1300);
  assert(markets.filter(market => Number.isFinite(market.lat) && Number.isFinite(market.lng)).every(market => !masked(market)), 'The real mask preserves every source market coordinate, including coastal markets');
  assert(masked({ lat: 39.03, lng: 125.75 }), 'North Korea is masked');
  assert(masked({ lat: 35.68, lng: 139.69 }), 'Japan is masked');
  assert(masked({ lat: 36.07, lng: 120.38 }), 'China is masked');
  assert(!masked({ lat: 33.25, lng: 126.56 }), 'Jeju remains visible');
  assert(!masked({ lat: 37.49, lng: 130.9 }), 'Ulleungdo remains visible');
  assert(!masked({ lat: 37.24, lng: 131.87 }), 'Dokdo remains visible');
  const fallback = harness();
  const api = await fallback.create();
  assert.equal(api.provider, 'leaflet');
  assert.equal(fallback.statuses.at(-1).reason, 'missing-key');
  assert.equal(fallback.scripts.length, 0, 'No Naver SDK request when the key is missing');
  assert.equal(fallback.maps[0].zoom, 12, 'Fallback opens at city scale');
  assert.equal(fallback.maps[0].options.minZoom, 6, 'The fallback cannot zoom out to the world');
  assert.equal(fallback.maps[0].options.maxBoundsViscosity, 1, 'Dragging cannot escape the Korea bounds');
  assert.deepEqual(JSON.parse(JSON.stringify(fallback.maps[0].options.maxBounds)), [[32.7, 124.3], [38.75, 132.2]]);
  assert.equal(fallback.tile.options.noWrap, true, 'The world map cannot repeat');
  assert.equal(fallback.masks.length, 1, 'Neighbouring country details are covered');
  assert.equal(fallback.masks[0].options.interactive, false, 'The mask does not block map interactions');
  api.setMarkets(fixture); fallback.flush();
  let visible = fallback.pins.filter(pin => !pin.removed);
  assert.equal(visible.length, 1, 'Nearby fixture pins cluster; offscreen and invalid records are excluded');
  assert.equal(visible[0].options.icon.html.textContent, '2');
  assert.equal(visible[0].options.icon.html.tagName, 'span', 'Leaflet has one interactive outer marker, never a nested button');
  api.select(fixture[0]); fallback.flush();
  visible = fallback.pins.filter(pin => !pin.removed);
  assert.equal(visible.length, 2, 'Selected market is rendered independently from its cluster');
  assert.deepEqual(Array.from(fallback.maps[0].center), [fixture[0].lat, fixture[0].lng]);
  assert.equal(fallback.maps[0].zoom, 15, 'Selected market uses a close-up view');
  assert(fallback.maps[0].resized > 0, 'Map resizes before recentering after the preview');
  visible[0].handlers.click();
  assert.equal(harness.selected.id, fixture[0].id);
  api.fit(fixture);
  assert.equal(fallback.maps[0].fitted.length, 3, 'Fit ignores missing, invalid and overseas coordinates');
  const islands = [{ lat: 33.25, lng: 126.56 }, { lat: 37.49, lng: 130.9 }, { lat: 37.24, lng: 131.87 }];
  api.fit(islands);
  assert.equal(fallback.maps[0].fitted.length, 3, 'Jeju, Ulleungdo and Dokdo remain reachable');
  api.showUser(fixture[5]);
  assert.deepEqual(Array.from(fallback.maps[0].center), [fixture[0].lat, fixture[0].lng], 'An overseas location cannot move the map out of Korea');
  fallback.maps[0].zoom = 7;
  api.setMarkets(Array.from({ length: 1394 }, (_, index) => ({ id: 'dense-' + index, name: 'Dense fixture', lat: 37.4 + (index % 37) * 0.005, lng: 126.8 + Math.floor(index / 37) * 0.005 })));
  fallback.flush();
  assert(fallback.pins.filter(pin => !pin.removed).length < 100, '1394 records produce a bounded overview rather than 1394 DOM markers');
  api.showUser({ lat: 37.5, lng: 127.1 });
  assert.deepEqual(Array.from(fallback.maps[0].center), [37.5, 127.1]);
  const locationPin = fallback.pins.at(-1);
  api.showUser(null);
  assert.equal(locationPin.removed, true, 'Location Off removes the Leaflet user marker');
  fallback.tile.handlers.tileerror();
  assert.equal(fallback.statuses.at(-1).state, 'tiles-unavailable');
  assert.match(fallback.statuses.at(-1).message, /pins and list available/);
  api.destroy(); api.destroy();
  assert.equal(fallback.maps[0].destroyed, true);
  assert.equal(fallback.listeners.size, 0, 'Destroy removes global listeners');

  const early = harness({ key: 'public', loadNaver: true, earlyCallback: true });
  const earlyMap = await early.create();
  assert.equal(earlyMap.provider, 'naver', 'Naver may call its callback before exporting maps in the same script');
  earlyMap.destroy();

  const naver = harness({ key: 'public fixture/id', loadNaver: true });
  const primary = await naver.create();
  assert.equal(primary.provider, 'naver');
  assert.equal(naver.maps[0].options.zoom, 12, 'Naver opens at city scale');
  assert.equal(naver.maps[0].options.minZoom, 6, 'Naver has the same zoom-out limit');
  assert.equal(naver.maps[0].options.maxBounds.sw.lat, 32.7);
  assert.equal(naver.maps[0].options.maxBounds.ne.lng, 132.2);
  assert.equal(naver.masks[0].options.clickable, false, 'Naver mask preserves marker interactions');
  assert.equal(naver.masks[0].options.paths[0][0].lat, 20, 'GeoJSON longitude/latitude is converted correctly');
  assert.equal(naver.masks[0].options.paths.length, 2, 'Naver preserves the Korea cutout in the mask');
  assert.match(naver.scripts[0].src, /^https:\/\/oapi.map.naver.com\/openapi\/v3\/maps.js\?ncpKeyId=public%20fixture%2Fid&callback=/);
  primary.setMarkets(fixture); primary.select(fixture[0]); naver.flush();
  const resizeCount = naver.maps[0].resized;
  naver.host.clientWidth = 0; naver.host.clientHeight = 0;
  naver.listeners.get('resize')();
  assert.equal(naver.maps[0].resized, resizeCount, 'A hidden map cannot persist zero-size dimensions');
  naver.host.style.width = '0px'; naver.host.style.height = '0px';
  naver.host.clientWidth = 800; naver.host.clientHeight = 500;
  primary.select(fixture[0]);
  assert.equal(naver.host.style.width, '', 'Restore CSS width before measuring Naver on return');
  assert.equal(naver.host.style.height, '', 'Restore CSS height before measuring Naver on return');
  assert.equal(naver.maps[0].zoom, 15);
  assert(naver.maps[0].resized > 0);
  primary.showUser(fixture[0]);
  const naverLocationPin = naver.pins.at(-1);
  primary.showUser(null);
  assert.equal(naverLocationPin.removed, true, 'Location Off removes the Naver user marker');
  const countBeforeFallback = naver.pins.length;
  naver.window.navermap_authFailure(); await tick();
  assert.equal(primary.provider, 'leaflet', 'Late Naver auth failure changes the existing controller to fallback');
  assert.equal(naver.maps[0].destroyed, true);
  assert.equal(naver.masks[0].map, null, 'Provider switching removes Naver context masks');
  assert.equal(naver.statuses.at(-1).reason, 'auth-failed');
  assert.deepEqual(Array.from(naver.maps.at(-1).center), [fixture[0].lat, fixture[0].lng], 'Selected market survives provider change');
  assert(naver.pins.slice(countBeforeFallback).every(pin => pin.options.icon), 'Cleared location does not reappear after provider failure');
  primary.focus(fixture[2], 13);
  assert.equal(naver.maps.at(-1).zoom, 13);
  assert.deepEqual(Array.from(naver.maps.at(-1).center), [fixture[2].lat, fixture[2].lng]);
  primary.destroy();

  const invalidated = harness({ key: 'public', loadNaver: true, destroyFailure: true });
  const recovered = await invalidated.create();
  recovered.setMarkets(fixture); recovered.select(fixture[0]); invalidated.flush();
  invalidated.window.navermap_authFailure(); await tick();
  assert.equal(recovered.provider, 'leaflet', 'A broken Naver teardown must not prevent the fallback map');
  assert.equal(invalidated.statuses.at(-1).reason, 'auth-failed');
  assert.deepEqual(Array.from(invalidated.maps.at(-1).center), [fixture[0].lat, fixture[0].lng]);
  recovered.destroy();

  for (const settings of [{ key: 'public', authDuringLoad: true }, { key: 'public' }, { configFailure: true }, { key: 'public', online: false }, { maskFailure: true }]) {
    const test = harness(settings); const controller = await test.create();
    assert.equal(controller.provider, 'leaflet'); controller.destroy();
  }
  const unavailable = harness({ leaflet: false });
  const none = await unavailable.create();
  assert.equal(none.provider, 'none');
  assert.equal(unavailable.statuses.at(-1).state, 'unavailable');
  none.setMarkets(fixture); none.select(fixture[0]); none.fit(fixture); none.showUser(fixture[0]); none.destroy();
  console.log('Map provider: Korea bounds, islands, country masks, missing key, SDK failure, offline, auth failure, clustering, selection and cleanup passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
