(function (global) {
  'use strict';
  var app = global.MM;
  var data = app.data;
  var escape = app.dom.esc;
  var english = app.i18n.lang === 'en';

  function query(filters) {
    var options = filters || {};
    var search = options.query && options.query.trim() ? app.search.query(options.query, Math.max(data.products.length, data.stores.length, data.markets.length)) : null;
    return data.stores.filter(function (store) {
      var market = data.marketById[store.marketId];
      if (options.market && market.id !== options.market) return false;
      if (options.area && market.state !== options.area && market.city !== options.area) return false;
      if (options.category && !store.products.some(function (product) { return product.cat === options.category; }) && store.cat !== options.category) return false;
      if (!search) return true;
      return search.markets.some(function (result) { return result.id === market.id; }) ||
        search.stores.some(function (result) { return result.id === store.id; }) ||
        search.products.some(function (result) { return result.storeId === store.id; });
    }).slice().sort(function (first, second) {
      if (options.sort === 'products') return second.products.length - first.products.length || app.pick(first).localeCompare(app.pick(second));
      return app.pick(first).localeCompare(app.pick(second), english ? 'en' : 'ko');
    });
  }

  function params(filters) {
    var result = new URLSearchParams();
    var values = { q: filters.query, area: filters.area, m: filters.market, cat: filters.category };
    Object.keys(values).forEach(function (key) { if (values[key]) result.set(key, values[key]); });
    return result.toString();
  }

  function card(store, compact, filters) {
    var market = data.marketById[store.marketId];
    var options = filters || {};
    var matches = options.query ? app.search.query(options.query, data.products.length).products : [];
    var products = store.products.slice().sort(function (first, second) {
      function relevance(product) {
        return (matches.some(function (match) { return match.uid === product.uid; }) ? 2 : 0) + (options.category && product.cat === options.category ? 1 : 0);
      }
      return relevance(second) - relevance(first);
    }).slice(0, compact ? 2 : 3);
    var category = data.categoryById[store.cat];
    var hasPhoto = store.photo || (app.owner && app.owner.photoSrc(store));
    return '<article class="vendor-card' + (compact ? ' vendor-card--compact' : '') + '" data-vendor="' + escape(store.id) + '">' +
      '<a class="vendor-card__photo" href="' + app.url.store(store.id) + '">' +
        (hasPhoto ? '<img loading="lazy" src="' + app.img.stall(store, 'thumb') + '" alt="' + escape(app.pick(store) + (app.owner && app.owner.photoSrc(store) ? '' : english ? ' · illustrative photo' : ' · 예시 사진')) + '">' :
          '<div class="vendor-photo-empty"><strong>' + escape(app.pick(store)) + '</strong><small>' + (english ? 'Shop photo not yet provided' : '아직 등록된 점포 사진이 없습니다') + '</small></div>') +
        '<span>' + escape(app.pick(category)) + '</span></a>' +
      '<div class="vendor-card__body"><div class="vendor-card__location">' + escape(app.pick(market)) + ' <span>· ' + escape(store.stall) + '</span></div>' +
      '<h3><a href="' + app.url.store(store.id) + '">' + escape(app.pick(store)) + '</a></h3>' +
      '<p class="vendor-card__hours">' + app.icon('clock') + escape(app.pick(store.hours)) + '</p>' +
      '<div class="vendor-card__products">' + (products.length ? products.map(function (product) {
        var current = app.owner ? app.owner.productView(product) : product;
        return '<a href="' + app.url.store(store.id) + '#' + escape(product.id) + '"><span>' + escape(app.pick(product)) + '<small>' + escape(app.pick(product.unit)) + '</small></span><strong>' + escape(current.stock === 'soldout' ? (english ? 'Sold out' : '품절') : app.fmt.won(current.price)) + '</strong></a>';
      }).join('') : '<p class="muted">' + (english ? 'Ask the vendor about available products.' : '판매 상품은 점포에 문의해주세요.') + '</p>') + '</div>' +
      '<div class="vendor-card__actions"><a class="vendor-enter" href="' + app.url.store(store.id) + '">' + (english ? 'View shop' : '점포 둘러보기') + app.icon('arrow') + '</a>' +
      '<a class="vendor-call" href="tel:' + escape(store.phone) + '" aria-label="' + escape(app.pick(store)) + ' ' + (english ? 'call' : '전화') + '">' + app.icon('phone') + (english ? 'Call' : '전화') + '</a></div></div></article>';
  }
  app.vendors = { query: query, card: card, params: params };
})(window);
