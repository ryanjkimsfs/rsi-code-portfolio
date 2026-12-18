(function () {
  'use strict';
  var app = window.MM;
  var pending;
  var active = Object.create(null);

  function escape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
    });
  }
  function https(value) {
    if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\s\u0000-\u001f\u007f]/.test(value)) return false;
    try {
      var url = new URL(value);
      return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
    } catch (error) { return false; }
  }
  function text(value) { return typeof value === 'string' && !!value.trim(); }
  function date(value) { return text(value) && /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value) && Number.isFinite(Date.parse(value)); }
  function sameVendor(entry, vendor) {
    return !!vendor && entry.vendorId === vendor.id && entry.marketId === vendor.marketId && entry.name === vendor.name;
  }
  function valid(entry, vendor) {
    var image = entry && entry.image;
    return !!entry && sameVendor(entry, vendor) && !!image && https(image.url) && https(image.source) &&
      !/logo|placeholder|no[_-]?image|unsplash|pexels|pixabay|stockphoto|dummyimage|placehold|twemoji|\/emoji|\/icons?\//i.test(image.url) &&
      !/\.(?:svg|gif)(?:\?|$)/i.test(image.url) &&
      text(image.title) && text(image.alt) && image.alt.includes(entry.name) && text(image.credit) && date(image.checkedAt) &&
      Array.isArray(entry.sources) && entry.sources.length > 0 &&
      entry.sources.every(function (source) { return source && text(source.title) && https(source.url); }) &&
      entry.sources.some(function (source) { return source.url === image.source; }) &&
      (entry.summary === undefined || text(entry.summary)) &&
      (!entry.translations || (text(entry.summary) && entry.translations.en && text(entry.translations.en.summary) && entry.translations.en.basis === 'translation-of-cited-summary'));
  }
  function readPack() {
    if (!pending) pending = fetch('assets/data/shop-photography.json?v=20261026', { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('Shop photographs unavailable');
      return response.json();
    }).then(function (pack) {
      if (!pack || !date(pack.checkedAt) || !Array.isArray(pack.shops)) throw new Error('Invalid shop photography pack');
      return pack;
    }).catch(function (error) { pending = null; throw error; });
    return pending;
  }

  app.shopPhotography = {
    load: function (records) {
      if (!records || !Array.isArray(records.vendors)) return Promise.reject(new TypeError('load(records) requires records.vendors'));
      function attach(pack) {
        var vendors = Object.create(null);
        var photography = Object.create(null);
        var usedImages = new Set();
        records.vendors.forEach(function (vendor) { if (vendor && text(vendor.id)) vendors[vendor.id] = vendor; });
        (pack ? pack.shops : []).forEach(function (entry) {
          if (!entry || photography[entry.vendorId] || !valid(entry, vendors[entry.vendorId]) || usedImages.has(entry.image.url)) return;
          photography[entry.vendorId] = entry;
          usedImages.add(entry.image.url);
        });
        if (app.stallObservations) records.vendors.forEach(function (vendor) {
          var entry = app.stallObservations.photoEntry(vendor);
          if (entry) photography[vendor.id] = entry;
        });
        records.photography = photography;
        records.shopPhotos = Object.keys(photography).map(function (id) { return photography[id]; });
        records.photographyUnavailable = !pack;
        active = photography;
        return records;
      }
      return readPack().then(attach, function () { return attach(null); });
    },
    get: function (vendor) {
      if (app.stallObservations && app.stallObservations.get(vendor)) return app.stallObservations.photoEntry(vendor);
      var entry = vendor && active[vendor.id];
      return entry && valid(entry, vendor) ? entry : null;
    },
    card: function (vendor, market) {
      var entry = app.shopPhotography.get(vendor);
      if (!entry || !market || market.id !== entry.marketId) return '';
      var lang = app.i18n && app.i18n.lang || 'ko';
      var translated = entry.translations && entry.translations[lang];
      var summary = translated ? translated.summary : entry.summary;
      var details = { ko: '가게 보기', en: 'Shop details', ja: '店舗を見る', zh: '查看店铺' }[lang];
      var credit = { ko: '사진', en: 'Photo', ja: '写真', zh: '照片' }[lang];
      var href = 'shop.html?s=' + encodeURIComponent(entry.vendorId);
      var image = entry.image;
      var alt = entry.observation ? entry.name : image.alt;
      return '<article class="shop-photo-card" data-vendor-id="' + escape(entry.vendorId) + '">' +
        '<a class="shop-photo-card__photo" href="' + href + '"><img src="' + escape(image.url) + '" alt="' + escape(alt) + '" width="600" height="450" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>' +
        '<div class="shop-photo-card__body"><h3 class="shop-photo-card__name"><a href="' + href + '">' + escape(entry.name) + '</a></h3>' +
        '<p class="shop-photo-card__market">' + (app.national && app.national.regionTone && market.province ? '<span class="region-tag" data-tone="' + app.national.regionTone(market.province) + '">' + escape(app.national.regionShort(market.province)) + '</span>' : '') + escape(market.name) + '</p>' +
        (summary ? '<p class="shop-photo-card__goods">' + escape(summary) + '</p>' : '') +
        '<a class="shop-photo-card__detail" href="' + href + '" aria-label="' + escape(details + ' · ' + entry.name) + '">' + details + '</a>' +
        (https(image.source) ? '<p class="shop-photo-card__credit"><a href="' + escape(image.source) + '" target="_blank" rel="noopener noreferrer">' + escape(credit + ' · ' + image.credit) + '</a></p>' : '') +
        '</div></article>';
    }
  };
})();
