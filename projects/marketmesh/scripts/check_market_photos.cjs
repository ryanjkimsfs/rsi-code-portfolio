const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pack = JSON.parse(read('assets/data/shop-photography.json'));
const vendorFiles = ['seoul-market-profiles', 'vendor-research-seoul', 'vendor-research-wonju', 'vendor-research-national', 'vendor-research-yeongdeungpo', 'vendor-expansion-wonju', 'vendor-expansion-seoul', 'vendor-expansion-metro', 'vendor-expansion-regions'];
const vendors = vendorFiles.flatMap(name => JSON.parse(read('assets/data/' + name + '.json')).vendors);
const markets = JSON.parse(read('assets/data/markets.json')).markets;

class Element {
  constructor() { this.nodes = new Map(); this.events = {}; this.isConnected = true; this.classList = { add() {}, remove() {} }; }
  set innerHTML(value) { this.html = value; this.nodes = new Map(); }
  querySelector(selector) { if (!this.nodes.has(selector)) this.nodes.set(selector, new Element()); return this.nodes.get(selector); }
  replaceChildren(child) { if (this.firstElementChild) this.firstElementChild.parentNode = null; this.firstElementChild = child; if (child) child.parentNode = this; this.nodes = new Map(); }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(type, fn) { this.events[type] = fn; }
}

(async () => {
  const app = { i18n: { lang: 'en' }, dom: { esc: String } };
  const context = vm.createContext({ window: { MM: app }, URL, document: { createElement: () => new Element() }, fetch: async () => ({ ok: true, json: async () => pack }) });
  vm.runInContext(read('assets/js/shop-photography.js'), context);
  vm.runInContext(read('assets/js/market-photos.js'), context);
  const records = { vendors };
  await app.shopPhotography.load(records);
  const namdaemun = markets.find(m => m.id === 'kr-4fbcea9988d9c27c');
  const mangwon = markets.find(m => m.id === 'kr-1ce08e352957eaf6');
  const items = app.marketPhotos.galleryItems(namdaemun, records);
  const cheongnyangni = markets.find(m => m.id === 'kr-2c8996b19cecae92');
  const overview = app.marketPhotos.galleryItems(cheongnyangni, records);
  assert.equal(overview.length, 1, 'Cheongnyangni market preview uses the general market photograph');
  assert.equal(overview[0].kind, 'market');
  assert.equal(overview[0].source, 'https://memory.ddm.go.kr/files/show/366');
  assert.equal(items.length, 11, 'One market photo plus ten photos of its own shops');
  assert.equal(items[0].kind, 'market');
  assert(items.slice(1).every(item => item.kind === 'shop'));
  assert.equal(app.marketPhotos.galleryItems(mangwon, records).length, 27);
  const vendor = vendors.find(v => v.id === 'mangwon-daebak-seafood');
  assert.equal(app.marketPhotos.galleryItems(mangwon, records, vendor).length, 1, 'A selected shop shows its own photo only');
  assert.equal(app.marketPhotos.galleryItems(namdaemun, records, vendor).length, 0, 'Never substitute another market for a selected shop');
  assert.equal(app.marketPhotos.galleryItems({ id: 'unknown' }, records).length, 0, 'No stock placeholders for a place without photos');
  const bad = { id: 'unknown', name: 'Unknown', images: [{ url: 'javascript:alert(1)', source: 'https://example.com', credit: 'A' }, { url: 'https://example.com/photo.jpg', source: 'javascript:alert(1)', credit: 'A' }, { url: 'https://example.com/uncredited.jpg', source: 'https://example.com' }] };
  assert.equal(app.marketPhotos.galleryItems(bad, records).length, 0, 'Reject unsafe URLs and unattributed images');

  const host = new Element();
  await app.marketPhotos.mount(host, namdaemun, records);
  assert.equal(host.hidden, false);
  assert.equal(host.querySelector('output').textContent, '1 / 11');
  assert.equal(host.querySelector('[data-photo-step="-1"]').disabled, true);
  const original = host.querySelector('.place-photo-original');
  const oldImage = original.firstElementChild;
  host.querySelector('[data-photo-step="1"]').events.click();
  assert.equal(host.querySelector('output').textContent, '2 / 11');
  assert.equal(host.querySelector('.place-photo-kind').textContent, 'Shop in this market');
  assert.equal(original.href, items[1].url);
  assert.equal(host.querySelector('.place-photo-source').href, items[1].source);
  oldImage.onerror();
  assert.equal(original.hidden, false, 'A late error for the previous image cannot hide the current image');
  original.firstElementChild.onerror();
  assert.equal(original.hidden, true);
  assert.equal(host.querySelector('.place-photo-error').hidden, false);
  host.querySelector('[data-photo-step="1"]').events.click();
  assert.equal(original.hidden, false, 'The next photo remains available after an image failure');

  const empty = new Element();
  await app.marketPhotos.mount(empty, { id: 'unknown' }, records);
  assert.equal(empty.hidden, true);
  const load = app.shopPhotography.load;
  const pending = [];
  app.shopPhotography.load = () => new Promise(resolve => pending.push(resolve));
  const earlier = app.marketPhotos.mount(host, namdaemun, records);
  const later = app.marketPhotos.mount(host, mangwon, records);
  pending[1](); await later;
  const current = host.querySelector('.place-photo-label').textContent;
  pending[0](); await earlier;
  assert.equal(host.querySelector('.place-photo-label').textContent, current, 'A stale market request cannot replace the current gallery');
  app.shopPhotography.load = load;
  console.log('Place photos: source identity, shop isolation, gallery controls, image errors, empty places and request races passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
