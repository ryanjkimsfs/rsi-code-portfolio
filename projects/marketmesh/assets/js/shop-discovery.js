(function () {
  'use strict';
  var app = window.MM;
  var escape = app.dom.esc;
  var records, vendors = [], origin = null, limit = 18, timer, composing = false, locationRequest = 0;
  var regionVendors = new Set();
  var analysisFilter = document.getElementById('withRegions');
  var failedPhotos = new Set();
  var params = new URLSearchParams(location.search);
  function find(id) { return document.getElementById(id); }
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function normalize(value) { return String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
  app.ui.shell(document.body.dataset.nav || 'market');
  if (!app.national.ensureWebContext(find('main'))) return;
  document.querySelectorAll('[data-ko][data-en]').forEach(function (node) { node.textContent = text(node.dataset.ko, node.dataset.en); });
  find('marketQuery').value = params.get('q') || '';
  find('marketQuery').placeholder = text('가게·시장·상품으로 검색', 'Search a shop, market or product…');
  function marketOptions() {
    if (!records) return;
    var selected = find('photoShopMarket').value;
    var province = find('photoShopProvince').value;
    var available = records.markets.filter(function (market) { return (!province || market.province === province) && vendors.some(function (vendor) { return vendor.marketId === market.id; }); });
    find('photoShopMarket').innerHTML = '<option value="">' + text('시장 선택', 'Choose a market') + '</option>' + available.map(function (market) { return '<option value="' + escape(market.id) + '">' + escape(app.marketProfiles.name(market)) + '</option>'; }).join('');
    if (available.some(function (market) { return market.id === selected; })) find('photoShopMarket').value = selected;
  }
  function render(append) {
    if (!records) return;
    var query = find('marketQuery').value.trim();
    var province = find('photoShopProvince').value;
    var marketId = find('photoShopMarket').value;
    var category = find('photoShopCategory').value;
    var terms = query.split(/\s+/).map(normalize).filter(Boolean);
    var results = vendors.filter(function (vendor) {
      var market = records.byId[vendor.marketId];
      var haystack = normalize(app.marketProfiles.searchText(vendor) + ' ' + market.name + ' ' + market.province + ' ' + app.national.provinceName(market.province, 'en') + ' ' + market.district + ' ' + app.marketProfiles.name(market));
      return (!analysisFilter || !analysisFilter.checked || regionVendors.has(vendor.id)) && !failedPhotos.has(vendor.id) && (!province || market.province === province) && (!marketId || vendor.marketId === marketId) && (!category || vendor.category === category) && terms.every(function (term) { return haystack.includes(term); });
    }).map(function (vendor) { var market = records.byId[vendor.marketId]; return { vendor: vendor, market: market, distance: origin && app.national.positioned(market) ? app.geo.haversine(origin, market) : null }; });
    results.sort(function (left, right) {
      if (origin) { var difference = (left.distance === null ? Infinity : left.distance) - (right.distance === null ? Infinity : right.distance); if (difference && !Number.isNaN(difference)) return difference; }
      return left.vendor.name.localeCompare(right.vendor.name, 'ko');
    });
    var host = find('photoShopResults');
    var previous = append ? host.children.length : 0;
    var html = results.slice(previous, limit).map(function (entry) {
      var card = app.shopPhotography.card(entry.vendor, entry.market);
      if (regionVendors.has(entry.vendor.id)) {
        var label = {ko:'사진 분석',en:'Photo analysis',ja:'写真分析',zh:'照片分析'}[app.i18n.lang] || '사진 분석';
        card = card.replace('<img ', '<span class="mm-photo-label">'+label+'</span><img ');
      }
      if (Number.isFinite(entry.distance)) card = card.replace('<h3 ', '<p class="photo-shop-distance">' + entry.distance.toFixed(1) + text(' km · 시장까지 직선거리', ' km · to market, straight line') + '</p><h3 ');
      return card;
    }).join('');
    if (append) host.insertAdjacentHTML('beforeend', html);
    else host.innerHTML = html || '<p class="national-empty">' + text('조건에 맞는 사진이 있는 가게가 아직 없습니다. 전체 시장 검색에서 더 많은 가게를 찾을 수 있어요.', 'No photographed shops match these filters yet. Search all markets for more shop listings.') + '</p>';
    find('photoShopCount').textContent = results.length.toLocaleString() + text('개 가게', ' shops');
    host.setAttribute('aria-busy', 'false');
    find('photoShopMore').hidden = limit >= results.length;
    var queryParams = new URLSearchParams();
    if (query) queryParams.set('q', query);
    if (province) queryParams.set('province', province);
    if (marketId) queryParams.set('m', marketId);
    if (category) queryParams.set('category', category);
    history.replaceState(null, '', location.pathname + (queryParams.size ? '?' + queryParams : ''));
    if (append && host.children[previous]) { host.children[previous].setAttribute('tabindex', '-1'); host.children[previous].focus(); }
  }
  find('marketSearch').addEventListener('submit', function (event) { event.preventDefault(); clearTimeout(timer); if (!composing) { limit = 18; render(); } });
  find('marketQuery').addEventListener('compositionstart', function () { composing = true; clearTimeout(timer); });
  find('marketQuery').addEventListener('compositionend', function () { composing = false; limit = 18; render(); });
  find('marketQuery').addEventListener('input', function () { clearTimeout(timer); if (!composing) timer = setTimeout(function () { limit = 18; render(); }, 300); });
  find('photoShopProvince').addEventListener('change', function () { marketOptions(); limit = 18; render(); });
  ['photoShopMarket', 'photoShopCategory'].forEach(function (id) { find(id).addEventListener('change', function () { limit = 18; render(); }); });
  find('photoShopMore').addEventListener('click', function () { limit += 18; render(true); });
  find('photoShopResults').addEventListener('error', function (event) { if (!event.target.matches('img')) return; var card = event.target.closest('[data-vendor-id]'); if (card && !failedPhotos.has(card.dataset.vendorId)) { failedPhotos.add(card.dataset.vendorId); render(); } }, true);
  find('photoShopReset').addEventListener('click', function () { if (analysisFilter) analysisFilter.checked = false; locationRequest++; origin = null; find('photoNearMe').disabled = false; find('marketQuery').value = ''; find('photoShopProvince').value = ''; find('photoShopCategory').value = ''; find('photoShopMarket').value = ''; find('photoLocationStatus').textContent = ''; marketOptions(); limit = 18; render(); });
  find('photoNearMe').addEventListener('click', function () {
    var request = ++locationRequest;
    find('photoNearMe').disabled = true;
    find('photoLocationStatus').textContent = text('위치를 확인하는 중…', 'Finding your location…');
    function failed() { if (request !== locationRequest) return; find('photoNearMe').disabled = false; find('photoLocationStatus').textContent = text('위치를 확인하지 못했습니다. 지역을 선택해 검색해주세요.', 'Location unavailable. Choose an area to search.'); }
    if (!navigator.geolocation || !window.isSecureContext) { failed(); return; }
    navigator.geolocation.getCurrentPosition(function (position) { if (request !== locationRequest) return; origin = { lat: position.coords.latitude, lng: position.coords.longitude }; find('photoNearMe').disabled = false; find('photoLocationStatus').textContent = text('시장 위치까지 가까운 순으로 표시합니다.', 'Ordered by distance to each shop’s market.'); limit = 18; render(); }, failed, { timeout: 10000, maximumAge: 60000 });
  });
  async function start() {
    try {
      records = await app.national.load();
      await app.shopPhotography.load(records);
      if (analysisFilter) {
        analysisFilter.onchange = function () { limit=18; render(); };
        fetch('assets/data/photo-regions.json').then(function(r){return r.ok ? r.json() : {};}).then(function(index){
          records.stallObservations.forEach(function(stall) {
            if (stall.photos.some(function(p) {
              var item=index[p.id];
              return item && item.vendor===(stall.sourceVendorId || stall.vendorId) && item.regions.length;
            })) regionVendors.add(stall.vendorId);
          });
          if(!regionVendors.size) return;
          analysisFilter.parentElement.querySelector('span').textContent = ({
            ko:'사진 분석이 있는 가게만 보기',en:'Only shops with photo analysis',ja:'写真分析のある店舗のみ',zh:'仅显示有照片分析的店铺'
          })[app.i18n.lang] || '사진 분석이 있는 가게만 보기';
          analysisFilter.parentElement.hidden=false;
          render();
        }).catch(function(){ analysisFilter.checked=false; analysisFilter.parentElement.hidden=true; });
      }
      vendors = records.vendors.filter(function (vendor) { return app.shopPhotography.get(vendor); });
      var provinces = Array.from(new Set(records.markets.map(function (market) { return market.province; }))).sort(function (left, right) { return left.localeCompare(right, 'ko'); });
      find('photoShopProvince').innerHTML = '<option value="">' + text('지역 선택', 'Choose an area') + '</option>' + provinces.map(function (province) { return '<option value="' + escape(province) + '">' + escape(app.national.provinceName(province)) + '</option>'; }).join('');
      if (provinces.includes(params.get('province'))) find('photoShopProvince').value = params.get('province');
      marketOptions();
      if (records.byId[params.get('m')]) find('photoShopMarket').value = records.byId[params.get('m')].id;
      if (Array.from(find('photoShopCategory').options).some(function (option) { return option.value === params.get('category'); })) find('photoShopCategory').value = params.get('category');
      render();
    } catch (error) {
      find('photoShopCount').textContent = text('가게 정보를 불러오지 못했습니다.', 'Could not load shops.');
      find('photoShopResults').setAttribute('aria-busy', 'false');
      find('photoShopResults').innerHTML = '<button class="btn" type="button" id="retryPhotoShops">' + text('다시 불러오기', 'Try again') + '</button>';
      find('retryPhotoShops').addEventListener('click', start);
    }
  }
  start();
})();
