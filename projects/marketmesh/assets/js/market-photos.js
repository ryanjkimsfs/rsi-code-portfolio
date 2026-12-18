(function () {
  'use strict';
  var app = window.MM;
  var photos = {
    'kr-2c8996b19cecae92': { url: 'assets/img/markets/cheongnyangni-overview-private.webp', alt: '청량리청과물시장 내부 전경 · 2018년', credit: '동대문구청 · 동대문구 기억여행 · 2018', source: 'https://memory.ddm.go.kr/files/show/366', overviewOnly: true },
    'kr-4fbcea9988d9c27c': { url: 'assets/img/markets/namdaemun.jpg', alt: '남대문시장 골목, 2013년', credit: 'Adbar · CC BY-SA 3.0', source: 'https://commons.wikimedia.org/wiki/File:Namdaemun_Market_Alley.jpg' },
    'kr-3847640c11652321': { url: 'assets/img/markets/gwangjang.jpg', alt: '광장시장 내부, 2015년', credit: 'Jocelyndurrey · CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Gwangjangmarket_inside.jpg' }
  };
  var mounts = new WeakMap();
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function safeURL(value) {
    if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\s\u0000-\u001f]/.test(value)) return '';
    try { var url = new URL(value); return url.hostname && !url.username && !url.password ? value : ''; } catch (error) { return ''; }
  }
  function imageURL(value) {
    return typeof value === 'string' && (/^assets\/img\/markets\/[\w.-]+$/.test(value) || /^assets\/img\/stalls\/observed\/[a-z0-9-]+\.(?:jpg|webp)$/.test(value)) ? value : safeURL(value);
  }
  function get(market) { return photos[market.id] || null; }
  function figure(market, className) {
    var photo = get(market);
    if (!photo) return '';
    var escape = app.dom.esc;
    return '<figure class="market-photo ' + escape(className || '') + '"><img src="' + escape(photo.url) + '" alt="' + escape(photo.alt) + '" width="600" height="400" loading="lazy"><figcaption><a href="' + escape(photo.source) + '" target="_blank" rel="noopener noreferrer">' + escape(photo.credit) + '</a></figcaption></figure>';
  }
  function galleryItems(market, records, vendor) {
    var result = [], seen = new Set();
    function add(photo) {
      var privateSource = photo.privacy && photo.privacy.status === 'reviewed' && photo.privacy.method === 'local-face-blur' && photo.source === photo.fullUrl && /^assets\/img\/stalls\/observed\/[a-z0-9-]+\.webp$/.test(photo.source);
      if (!imageURL(photo.url) || !(safeURL(photo.source) || privateSource) || !photo.credit || !photo.alt || seen.has(photo.url)) return;
      seen.add(photo.url); result.push(photo);
    }
    if (!vendor) {
      var known = get(market);
      if (known) add(Object.assign({ kind: 'market', label: known.alt }, known));
      if (known && known.overviewOnly) return result;
      (Array.isArray(market.images) ? market.images : []).forEach(function (photo) {
        if (!photo || typeof photo !== 'object') return;
        add({ kind: 'market', url: photo.src || photo.url, alt: photo.alt || market.name, label: photo.title || photo.alt || market.name, credit: photo.credit || photo.author, source: photo.sourceUrl || photo.source && photo.source.url || photo.source });
      });
    }
    if (app.shopPhotography && records && Array.isArray(records.vendors)) records.vendors.forEach(function (shop) {
      if (shop.marketId !== market.id || vendor && shop.id !== vendor.id) return;
      var entry = app.shopPhotography.get(shop);
      if (entry) add(Object.assign({ kind: 'shop', label: entry.name }, entry.image));
    });
    return result;
  }
  function renderGallery(host, items) {
    host.replaceChildren(); host.hidden = !items.length;
    if (!items.length) return;
    host.innerHTML = '<section class="place-photos" aria-label="' + text('시장·점포 사진', 'Market and shop photos') + '"><div class="place-photo-frame"><a class="place-photo-original" target="_blank" rel="noopener noreferrer"></a><p class="place-photo-error" role="status" hidden></p></div><div class="place-photo-caption"><div class="place-photo-credit"><span class="place-photo-kind"></span><strong class="place-photo-label"></strong><a class="place-photo-source" target="_blank" rel="noopener noreferrer"></a></div><div class="place-photo-controls"><button type="button" data-photo-step="-1" aria-label="' + text('이전 사진', 'Previous photo') + '">←</button><output aria-live="polite" aria-atomic="true"></output><button type="button" data-photo-step="1" aria-label="' + text('다음 사진', 'Next photo') + '">→</button></div></div></section>';
    var index = 0;
    var frame = host.querySelector('.place-photo-frame');
    var original = host.querySelector('.place-photo-original');
    var error = host.querySelector('.place-photo-error');
    var previous = host.querySelector('[data-photo-step="-1"]');
    var next = host.querySelector('[data-photo-step="1"]');
    host.querySelector('.place-photo-controls').hidden = items.length < 2;
    function show() {
      var photo = items[index];
      frame.classList.remove('is-unavailable'); original.hidden = false; error.hidden = true;
      original.href = photo.privacy ? photo.source : photo.url;
      original.setAttribute('aria-label', text('사진 크게 보기: ', 'Open full-size photo: ') + photo.label);
      var image = document.createElement('img');
      image.alt = photo.privacy ? photo.label : photo.alt; image.width = 640; image.height = 400;
      image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
      image.onerror = function () {
        if (image.parentNode !== original) return;
        original.hidden = true; frame.classList.add('is-unavailable'); error.hidden = false;
        error.textContent = safeURL(photo.source)
          ? text('사진을 불러올 수 없습니다. 아래 출처에서 확인해주세요.', 'This photo could not load. You can open its source below.')
          : ({ ko: '사진을 불러올 수 없습니다.', en: 'Photo unavailable.', ja: '写真を読み込めません。', zh: '无法加载照片。' })[app.i18n.lang];
      };
      original.replaceChildren(image); image.src = photo.url;
      host.querySelector('.place-photo-kind').textContent = photo.kind === 'shop' ? text('시장 안 가게', 'Shop in this market') : text('시장 사진', 'Market photo');
      host.querySelector('.place-photo-label').textContent = photo.label;
      var source = host.querySelector('.place-photo-source');
      source.hidden = !safeURL(photo.source);
      source.href = photo.source;
      source.textContent = source.hidden ? '' : text('사진: ', 'Photo: ') + photo.credit;
      host.querySelector('output').textContent = (index + 1) + ' / ' + items.length;
      previous.disabled = index === 0; next.disabled = index === items.length - 1;
    }
    previous.addEventListener('click', function () { if (index > 0) { index--; show(); } });
    next.addEventListener('click', function () { if (index < items.length - 1) { index++; show(); } });
    show();
  }
  async function mount(host, market, records, vendor) {
    if (!host) return;
    var token = {};
    mounts.set(host, token);
    renderGallery(host, galleryItems(market, records, vendor));
    if (!app.shopPhotography || !records) return;
    try { await app.shopPhotography.load(records); } catch (error) { return; }
    // A previous market's photo request must never replace the current popup.
    if (host.isConnected && mounts.get(host) === token) renderGallery(host, galleryItems(market, records, vendor));
  }
  app.marketPhotos = { get: get, figure: figure, galleryItems: galleryItems, mount: mount };
})();
