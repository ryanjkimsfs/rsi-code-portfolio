(function (global) {
  'use strict';
  var app = global.MM;
  var data = app.data;
  var escape = app.dom.esc;
  var english = app.i18n.lang === 'en';
  var byId = function (id) { return document.getElementById(id); };
  app.ui.shell('market');
  byId('marketScenes').innerHTML = ['namdaemun', 'gwangjang'].map(function (id) { return app.img.marketFigure(data.marketById[id]); }).join('');
  document.querySelectorAll('[data-ko][data-en]').forEach(function (element) {
    element.textContent = element.getAttribute(english ? 'data-en' : 'data-ko');
  });
  var state = {
    query: app.url.param('q') || '', area: app.url.param('area') || '',
    market: app.url.param('m') || '', category: app.url.param('cat') || '', sort: 'name'
  };
  if (!data.marketById[state.market]) state.market = '';
  if (!data.categoryById[state.category]) state.category = '';
  if (!data.regions.states.concat(data.regions.cities).some(function (area) { return area.id === state.area; })) state.area = '';
  byId('vendorQuery').value = state.query;
  var savedOnly = false;
  var suggestions = data.markets.concat(data.stores, data.products).map(function (item) { return app.pick(item); });
  byId('vendorSuggestions').innerHTML = Array.from(new Set(suggestions)).map(function (name) { return '<option value="' + escape(name) + '"></option>'; }).join('');
  byId('vendorQuery').placeholder = english ? 'Search a market, neighbourhood, shop or product' : '시장, 지역, 점포 또는 상품을 검색하세요';
  byId('vendorArea').innerHTML = '<option value="">' + (english ? 'All areas' : '전체 지역') + '</option>' + data.regions.states.map(function (area) {
    return '<optgroup label="' + escape(app.pick(area)) + '"><option value="' + area.id + '">' + escape(app.pick(area)) + ' ' + (english ? '(all)' : '전체') + '</option>' + data.regions.cities.filter(function (city) { return city.state === area.id; }).map(function (city) {
      return '<option value="' + city.id + '">' + escape(app.pick(city)) + '</option>';
    }).join('') + '</optgroup>';
  }).join('');
  byId('vendorArea').value = state.area;
  byId('vendorSort').innerHTML = '<option value="name">' + (english ? 'Shop name' : '이름순') + '</option><option value="products">' + (english ? 'Most products' : '상품 많은 순') + '</option>';

  function paintMarkets() {
    var markets = data.markets.filter(function (market) { return !state.area || market.state === state.area || market.city === state.area; });
    if (!markets.some(function (market) { return market.id === state.market; })) state.market = '';
    byId('vendorMarket').innerHTML = '<option value="">' + (english ? 'All markets' : '전체 시장') + '</option>' + markets.map(function (market) {
      return '<option value="' + market.id + '">' + escape(app.pick(market)) + '</option>';
    }).join('');
    byId('vendorMarket').value = state.market;
  }
  function paintCategories() {
    var categories = [{ id: '', ko: '전체', en: 'All shops' }].concat(data.categories.filter(function (category) { return data.products.some(function (product) { return product.cat === category.id; }); }));
    byId('vendorCategories').innerHTML = categories.map(function (category) {
      return '<button type="button" data-category="' + category.id + '" aria-pressed="' + (category.id === state.category) + '">' + escape(app.pick(category)) + '</button>';
    }).join('');
  }
  function paintResults() {
    var stores = app.vendors.query(state);
    if (savedOnly) stores = stores.filter(function (store) { return app.fav.has(store.id); });
    byId('vendorCount').textContent = stores.length + (english ? ' shops' : '개 점포');
    byId('vendorResults').innerHTML = stores.length ? stores.map(function (store) { return '<div>' + app.vendors.card(store, false, state) + '<button type="button" class="vendor-save" data-save-shop="' + escape(store.id) + '" aria-pressed="' + app.fav.has(store.id) + '" aria-label="' + escape(app.pick(store)) + ' ' + (english ? 'save shop' : '점포 저장') + '">' + (app.fav.has(store.id) ? (english ? 'Saved · remove' : '저장됨 · 해제') : (english ? 'Save shop' : '점포 저장')) + '</button></div>'; }).join('') :
      '<div class="directory-empty"><h3>' + (savedOnly ? (english ? 'No saved shops match' : '조건에 맞는 저장한 점포가 없어요') : (english ? 'No shops match these filters' : '검색 조건에 맞는 점포가 없어요')) + '</h3><p>' + (savedOnly ? (english ? 'Save a shop or clear your filters to browse the directory.' : '점포를 저장하거나 조건을 초기화해 전체 점포를 둘러보세요.') : (english ? 'Try another area, market or product.' : '다른 지역이나 상품명으로 검색해보세요.')) + '</p><button type="button" class="btn" data-reset>' + (english ? 'Reset filters' : '검색 조건 초기화') + '</button></div>';
    byId('directoryTitle').textContent = state.market ? app.pick(data.marketById[state.market]) : english ? 'Find your next favourite shop' : '우리 동네 점포를 만나보세요';
    byId('vendorResults').querySelectorAll('[data-vendor]').forEach(function (card) {
      var profile = app.vendorProfile(data.storeById[card.dataset.vendor]);
      card.querySelector('.vendor-card__hours').textContent = profile.hours;
      var description = document.createElement('p');
      description.className = 'vendor-specialties';
      description.textContent = profile.specialties;
      card.querySelector('.vendor-card__hours').after(description);
      if (profile.gallery.length) {
        var photoLink = card.querySelector('.vendor-card__photo');
        var image = document.createElement('img');
        image.src = profile.gallery[0]; image.loading = 'lazy'; image.decoding = 'async';
        image.alt = app.pick(data.storeById[card.dataset.vendor]) + (english ? ' · locally uploaded shop photo' : ' · 이 기기에 등록된 점포 사진');
        photoLink.replaceChildren(image);
      }
      var phone = profile.phone.replace(/[^+\d]/g, '');
      if (phone) card.querySelector('.vendor-call').href = 'tel:' + phone;
      else card.querySelector('.vendor-call').removeAttribute('href');
    });
    byId('directoryMapLink').href = 'map.html?' + app.vendors.params(state);
    paintActiveFilters();
    var params = new URLSearchParams();
    Object.keys({ q: state.query, area: state.area, m: state.market, cat: state.category }).forEach(function (key) {
      var value = { q: state.query, area: state.area, m: state.market, cat: state.category }[key];
      if (value) params.set(key, value);
    });
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params.toString() : '') + location.hash);
  }
  function paintActiveFilters() {
    var regions = data.regions.states.concat(data.regions.cities);
    var labels = {
      query: state.query,
      area: state.area && app.pick(regions.find(function (region) { return region.id === state.area; })),
      market: state.market && app.pick(data.marketById[state.market]),
      category: state.category && app.pick(data.categoryById[state.category])
    };
    byId('activeFilters').innerHTML = Object.keys(labels).filter(function (key) { return labels[key]; }).map(function (key) {
      return '<button type="button" data-remove-filter="' + key + '" aria-label="' + escape((english ? 'Remove filter: ' : '검색 조건 해제: ') + labels[key]) + '">' + escape(labels[key]) + app.icon('close') + '</button>';
    }).join('');
    byId('vendorReset').disabled = !savedOnly && !Object.keys(labels).some(function (key) { return labels[key]; });
  }
  byId('activeFilters').addEventListener('click', function (event) {
    var button = event.target.closest('[data-remove-filter]');
    if (!button) return;
    state[button.dataset.removeFilter] = '';
    byId('vendorQuery').value = state.query;
    byId('vendorArea').value = state.area;
    paintMarkets(); paintCategories(); paintResults();
    byId('vendorQuery').focus({ preventScroll: true });
  });
  function reset() {
    savedOnly = false; byId('savedOnly').checked = false;
    state = { query: '', area: '', market: '', category: '', sort: 'name' };
    byId('vendorQuery').value = ''; byId('vendorArea').value = ''; byId('vendorSort').value = 'name';
    paintMarkets(); paintCategories(); paintResults(); byId('vendorQuery').focus();
  }
  byId('vendorForm').addEventListener('submit', function (event) { event.preventDefault(); state.query = byId('vendorQuery').value; paintResults(); });
  byId('vendorQuery').addEventListener('input', function () { state.query = this.value; paintResults(); });
  byId('vendorArea').addEventListener('change', function () { state.area = this.value; paintMarkets(); paintResults(); });
  byId('vendorMarket').addEventListener('change', function () { state.market = this.value; paintResults(); });
  byId('vendorSort').addEventListener('change', function () { state.sort = this.value; paintResults(); });
  byId('vendorCategories').addEventListener('click', function (event) {
    var button = event.target.closest('[data-category]');
    if (!button) return;
    state.category = button.dataset.category;
    byId('vendorCategories').querySelectorAll('button').forEach(function (item) { item.setAttribute('aria-pressed', item === button); });
    paintResults();
  });
  byId('vendorReset').addEventListener('click', reset);
  byId('savedOnly').addEventListener('change', function () { savedOnly = this.checked; paintResults(); });
  byId('vendorResults').addEventListener('click', function (event) {
    var button = event.target.closest('[data-save-shop]');
    if (!button) return;
    var id = button.dataset.saveShop;
    app.fav.toggle(id); paintResults();
    var replacement = byId('vendorResults').querySelector('[data-save-shop="' + id + '"]');
    (replacement || byId('savedOnly')).focus({ preventScroll: true });
  });
  window.addEventListener('storage', function () { paintResults(); });
  byId('vendorResults').addEventListener('click', function (event) { if (event.target.closest('[data-reset]')) reset(); });
  byId('directoryStats').textContent = (english ? 'Directory preview · ' : '점포 디렉터리 미리보기 · ') + data.markets.length + (english ? ' markets · ' : '개 시장 · ') + data.stores.length + (english ? ' registered shops' : '개 등록 점포');
  var detectorViewer = null;
  byId('optionalDetection').addEventListener('toggle', function () {
    if (this.open && !detectorViewer) detectorViewer = app.Viewer.create(byId('optionalViewer'), data.stores.filter(function (store) { return store.camera; })[0], { detections: true });
    var video = byId('optionalViewer').querySelector('video');
    if (video) { if (this.open) video.play().catch(function () {}); else video.pause(); }
  });
  paintMarkets(); paintCategories(); paintResults();
  if (app.owner) app.owner.onChange(paintResults);
  if (location.hash === '#live') byId('optionalDetection').open = true;
})(window);
