'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const app = { i18n: {}, dom: { esc } };
const window = { MM: app };
const context = vm.createContext({ window, URL });
for (const file of ['preview-data.js', 'product-snapshots.js', 'stall-observations.js']) {
  const source = fs.readFileSync(path.join(__dirname, '../assets/js', file), 'utf8');
  vm.runInContext(source, context, { filename: file });
}
const { photoPreview: { stalls }, marketMeshProducts: pictures } = window;
const ui = app.stallObservations;
const vendorFor = s => ({ id: s.vendorId, marketId: s.marketId, name: s.name });
ui.lookupPreview = vendor => stalls.find(s => s.vendorId === vendor.id);
assert.ok(stalls.length && pictures.length);

function expectedOffers(stall, product, lang) {
  const groups = new Map();
  for (const offer of stall.prices.filter(o => o.product === product)) {
    let unit = offer.unitText || '';
    // These unit synonyms share a translated label outside Korean.
    if (lang !== 'ko') unit = unit.replace(/^한/, '1').replace('상자', '박스').replace('알', '개');
    const key = JSON.stringify([offer.specificName, unit]);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(offer.amountWon);
  }
  return Array.from(groups.values(), amounts => [...amounts].sort((a, b) => a - b).map(amount =>
    lang === 'ko' ? amount.toLocaleString('ko-KR') + '원' : '₩' + amount.toLocaleString('en-US')));
}

const forbidden = /photographed|analysis|analy[sz]ed|object detection|\bOCR\b|촬영|분석|검출|撮影|解析|分析|检测|拍摄|mm-region-/i;
let snapshots = 0, products = 0, offers = 0;
for (const [lang, title] of Object.entries({ ko: '판매 품목', en: 'Products', ja: '商品', zh: '商品' })) {
  app.i18n.lang = lang;
  for (const stall of stalls) {
    const vendor = vendorFor(stall);
    const where = lang + ' ' + stall.name;
    const gallery = ui.gallery(vendor), markup = ui.prices(vendor);
    assert.doesNotMatch(gallery + markup + ui.teaser(vendor), forbidden, where);
    for (const photo of stall.photos) assert.ok(gallery.includes('src="' + photo.url + '"'), where);
    if (stall.products.length) assert.ok(markup.includes('<h2>' + title + '</h2>'), where);

    const rows = Array.from(markup.matchAll(/<article class="observed-price">([\s\S]*?)<\/article>/g), m => m[1]);
    const expected = [...new Set(stall.products)].map(product => ({
      product,
      thumb: pictures.filter(p => p.vendor === stall.vendorId && p.product === product &&
        stall.photos.some(photo => photo.id === p.photo)).sort((a, b) => b.size - a.size)[0],
      groups: expectedOffers(stall, product, lang)
    })).sort((a, b) => Number(!!b.thumb) - Number(!!a.thumb) || Number(!!b.groups.length) - Number(!!a.groups.length));
    assert.equal(rows.length, expected.length, where);
    rows.forEach((row, index) => {
      const { product, thumb, groups } = expected[index];
      const label = row.match(/<h3>([^<]+)<\/h3>/)?.[1];
      const info = where + ' ' + product;
      assert.ok(label, info);
      if (lang === 'ko') assert.equal(label, esc(product), info);
      else assert.notEqual(label, esc(product), info);
      assert.deepEqual(Array.from(row.matchAll(/<img [^>]*src="([^"]+)"/g), m => m[1]), thumb ? [thumb.url] : [], info);
      if (thumb) {
        assert.ok(row.includes('data-product="' + esc(product) + '"'), info);
        assert.ok(row.includes('alt="' + label + '"'), info);
      }
      const actual = Array.from(row.matchAll(/<div class="observed-offer">([\s\S]*?)<\/div>/g), group =>
        Array.from(group[1].matchAll(/<span class="observed-price-amount">([^<]+)<\/span>/g), m => m[1]));
      assert.deepEqual(actual, groups, info);
      if (lang === 'ko') { products++; snapshots += Number(!!thumb); offers += groups.length; }
    });
  }
}

const sample = pictures[0];
const stall = stalls.find(s => s.vendorId === sample.vendor);
const vendor = vendorFor(stall);
for (const mismatch of [{ name: 'wrong' }, { marketId: 'wrong' }, { id: 'wrong' }]) {
  assert.equal(ui.prices({ ...vendor, ...mismatch }), '');
  assert.equal(ui.gallery({ ...vendor, ...mismatch }), '');
}
delete window.marketMeshProducts;
const withoutPictures = ui.prices(vendor);
assert.doesNotMatch(withoutPictures, /product-snapshot/);
assert.match(withoutPictures, /observed-product/);
if (stall.prices.length) assert.match(withoutPictures, /observed-price-amount/);
for (const invalid of [{ vendor: 'wrong' }, { photo: 'photo-99999' }, { url: 'https://example.org/wrong.webp' }]) {
  window.marketMeshProducts = [{ ...sample, ...invalid }];
  assert.equal(ui.prices(vendor), withoutPictures);
}
window.marketMeshProducts = pictures;

// A failed image should hide just its button, whether it failed before or after binding.
const failed = { complete: true, naturalWidth: 0 }, loading = { complete: false }, loaded = { complete: true, naturalWidth: 112 };
const buttons = [failed, loading, loaded].map(img => ({ hidden: false, querySelector: () => img }));
const gallery = { querySelector: () => ({ querySelector: () => ({}) }), querySelectorAll: () => [] };
ui.bind({ querySelector: () => gallery, querySelectorAll: () => buttons }, vendor);
assert.deepEqual(buttons.map(b => b.hidden), [true, false, false]);
loading.onerror();
assert.deepEqual(buttons.map(b => b.hidden), [true, true, false]);
console.log('Product gallery OK across 4 languages, ' + stalls.length + ' stalls, ' + products + ' products, ' +
  snapshots + ' thumbnails and ' + offers + ' grouped offers.');
