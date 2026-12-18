(function () {
  'use strict';
  var app = window.MM;
  var escape = app.dom.esc;
  var select = function (id) { return document.getElementById(id); };
  var records, map, here, active, selection;
  var locationRequest = 0, composing = false, searchTimer, nearbyMode = false, initialSelectionApplied = false;
  var detail = app.discoveryPreview.create({ onClose: function (backToMap) {
    if (backToMap && active) { if (map) map.select(active); }
    else clearSelection();
  } });
  var filtered = [];
  var limit = 40;
  var busy = false;
  var initialMarket = app.url.param('m');
  var regions = [
    ['서울특별시', 'Seoul'], ['부산광역시', 'Busan'], ['대구광역시', 'Daegu'], ['인천광역시', 'Incheon'],
    ['광주광역시', 'Gwangju'], ['대전광역시', 'Daejeon'], ['울산광역시', 'Ulsan'], ['세종특별자치시', 'Sejong'],
    ['경기도', 'Gyeonggi'], ['강원특별자치도', 'Gangwon'], ['충청북도', 'North Chungcheong'], ['충청남도', 'South Chungcheong'],
    ['전북특별자치도', 'Jeonbuk'], ['전라남도', 'South Jeolla'], ['경상북도', 'North Gyeongsang'], ['경상남도', 'South Gyeongsang'], ['제주특별자치도', 'Jeju']
  ];
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function name(market) { return market.profile && market.profile.translations && market.profile.translations[app.i18n.lang] && market.profile.translations[app.i18n.lang].name || market.name; }
  function counts(market) { return app.publicEngagement ? app.publicEngagement.markup(market) : ''; }
  function updateCounts(markets, host) { if (app.publicEngagement) app.publicEngagement.summary(markets, host); }
  function positioned(market) { return app.national.positioned(market); }
  function distance(market) { return here && positioned(market) ? app.geo.haversine(here, market) : null; }
  function distanceLabel(km) { return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km'; }
  function updateURL() {
    var url = new URL(location.href);
    ['lat', 'lng', 'lon', 'latitude', 'longitude', 'origin'].forEach(function (key) { url.searchParams.delete(key); });
    var query = select('mapSearch').value.trim();
    if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
    if (select('mapProvince').value) { url.searchParams.set('province', select('mapProvince').value); url.searchParams.delete('scope'); }
    else { url.searchParams.delete('province'); url.searchParams.set('scope', 'all'); }
    url.searchParams.delete('layouts');
    if (active) url.searchParams.set('m', active.id); else url.searchParams.delete('m');
    history.replaceState(null, '', url);
  }
  function row(market, nearby, entry) {
    var km = entry ? entry.distance : distance(market);
    return '<button type="button" class="mrow' + (nearby ? ' nearby-market' : '') + '" data-market="' + escape(market.id) + '" aria-controls="discoveryPreview" aria-pressed="' + String(!!active && market.id === active.id) + '"><span class="mrow-title"><b>' + escape(name(market)) + '</b>' + (Number.isFinite(km) ? '<span class="market-distance">' + distanceLabel(km) + '</span>' : '') + '</span><span class="mrow-address">' + escape(market.address || market.landAddress || market.province || '') + '</span>' + app.marketProfiles.phone(market, false) + '<span class="mrow-meta">' + escape((market.products || []).slice(0, 4).join(' · ')) + '</span>' + counts(market) + '</button>';
  }
  function paintList() {
    var entries = selection.markets;
    select('marketList').innerHTML = entries.slice(0, limit).map(function (entry) { return row(entry.market, false, entry); }).join('') || '<p class="map-empty">' + text('검색 결과가 없습니다. 다른 지역이나 검색어를 선택해주세요.', 'No results. Try another area or search.') + '</p>';
    updateCounts(filtered.slice(0, limit), select('marketList'));
    select('moreMarkets').hidden = limit >= entries.length;
    select('moreMarkets').textContent = text('더 보기', 'Show more') + ' · ' + Math.min(limit, entries.length) + ' / ' + entries.length;
  }
  function paintNearby() {
    if (!here) {
      select('nearbyStatus').textContent = text('내 위치를 허용하면 가까운 시장과 거리를 볼 수 있어요.', 'Share your location to see nearby markets and distances.');
      select('nearbyList').innerHTML = '<button type="button" class="btn" data-locate>' + text('내 위치로 찾기', 'Use my location') + '</button>';
      return;
    }
    var radius = Number(select('nearbyRadius').value);
    var nearby = records.markets.filter(positioned).map(function (market) { return { market: market, km: distance(market) }; }).filter(function (entry) { return entry.km <= radius; }).sort(function (a, b) { return a.km - b.km; });
    select('nearbyStatus').textContent = text('내 위치에서 직선거리 · ', 'Straight-line distance from you · ') + radius + ' km · ' + nearby.length + text('개 시장', ' markets');
    select('nearbyList').innerHTML = nearby.slice(0, 12).map(function (entry) { return row(entry.market, true); }).join('') || '<p class="map-empty">' + text('이 반경에 좌표가 확인된 시장이 없습니다. 반경을 넓혀보세요.', 'No markets with source coordinates in this radius. Try a wider radius.') + '</p>';
    updateCounts(nearby.slice(0, 12).map(function (entry) { return entry.market; }), select('nearbyList'));
  }
  function searchState() {
    return { query: select('mapSearch').value.trim(), province: select('mapProvince').value, origin: here, mode: nearbyMode && here && !select('mapProvince').value ? 'nearby' : 'all', radius: Number(select('nearbyRadius').value), sort: here ? 'distance' : 'relevance', coverage: 'all' };
  }
  function render(fit, keepPreview) {
    if (!keepPreview) { detail.close(false); clearSelection(); }
    var state = searchState();
    selection = app.nearbyMarkets.select(records, state);
    filtered = selection.markets.map(function (entry) { return entry.market; });
    limit = 40;
    var count = filtered.filter(positioned).length;
    var entries = selection.markets;
    select('mapResults').textContent = entries.length.toLocaleString() + text('개 시장', ' markets') + ' · ' + count.toLocaleString() + text('개 시장 위치', ' market locations');
    if (map) { map.setMarkets(filtered); if (fit && !keepPreview) focusResults(); }
    paintList(); updateURL();
  }
  function clearSelection() { active = null; if (map) map.select(null); }
  function focusResults() {
    if (!map) return;
    var state = searchState();
    var first = filtered.find(positioned);
    if (state.query || state.province) {
      if (first) map.focus(first, 13);
    } else map.focus(here || undefined, here ? 13 : 12);
  }
  function choose(market, showDetails) {
    if (!market) return;
    cancelLocation();
    active = market;
    if (map) { if (!filtered.some(function (item) { return item.id === market.id; })) map.setMarkets(filtered.concat([market])); map.select(market); }
    select('marketList').querySelectorAll('[data-market]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.market === market.id)); });
    updateURL();
    if (showDetails !== false) detail.open(records, market, undefined, { query: select('mapSearch').value.trim() });
  }
  function cancelLocation() { if (select('locateBtn').disabled && !here) select('locationStatus').textContent = ''; locationRequest++; select('locateBtn').disabled = false; }
  function locate(searchOnly) {
    searchOnly = searchOnly === true;
    if (!records) return;
    cancelLocation();
    var request = locationRequest;
    select('locateBtn').disabled = true;
    select('locationStatus').textContent = text('현재 위치 확인 중…', 'Finding your location…');
    app.geo.locate(function (position, error) {
      if (request !== locationRequest) return;
      cancelLocation();
      if (error) { select('locationStatus').textContent = text('위치를 사용할 수 없습니다. 위치 권한을 확인하거나 지역으로 검색해주세요.', 'Location unavailable. Check permission or search by region.'); return; }
      here = position; nearbyMode = true;
      if (!searchOnly) select('mapProvince').value = '';
      render(true); paintNearby();
      if (map) map.showUser(here);
      select('locationStatus').textContent = text('가까운 순으로 표시합니다. 거리는 직선거리입니다.', 'Ordered by straight-line distance from you.');
    }, { persist: false });
  }
  function search(submitted) {
    if (!records || composing) return;
    clearTimeout(searchTimer); cancelLocation();
    var candidate = app.nearbyMarkets.select(records, Object.assign({}, searchState(), { mode: 'all' }));
    var kind = app.nearbyMarkets.resultType(candidate, searchState());
    nearbyMode = Boolean(here && kind === 'shops');
    render(true);
    var query = select('mapSearch').value.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    var exact = selection.markets.find(function (entry) { return [entry.market.name, name(entry.market)].some(function (value) { return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '') === query; }); });
    if (submitted && exact) choose(exact.market);
    else if (submitted && query && kind === 'shops' && !here) locate(true);
  }
  app.ui.shell('map');
  if (!app.national.ensureWebContext(select('main'))) return;
  document.querySelectorAll('[data-ko]').forEach(function (node) { node.textContent = text(node.dataset.ko, node.dataset.en); });
  select('mapSearch').placeholder = text('시장명, 지역, 취급품목', 'Market, area or goods');
  select('mapProvince').innerHTML = '<option value="">' + text('지역 선택', 'Choose an area') + '</option>' + regions.map(function (region) { return '<option value="' + region[0] + '">' + text(region[0], region[1]) + '</option>'; }).join('');
  select('mapSearch').value = app.url.param('q') || '';
  ['marketList', 'nearbyList'].forEach(function (id) { select(id).addEventListener('click', function (event) { var button = event.target.closest('[data-market]'); if (button && records) choose(records.byId[button.dataset.market]); if (event.target.closest('[data-locate]')) locate(); }); });
  select('moreMarkets').addEventListener('click', function () { limit += 40; paintList(); });
  select('mapSearchForm').addEventListener('submit', function (event) { event.preventDefault(); search(true); });
  select('mapSearch').addEventListener('compositionstart', function () { composing = true; clearTimeout(searchTimer); });
  select('mapSearch').addEventListener('compositionend', function () { composing = false; search(false); });
  select('mapSearch').addEventListener('input', function () { clearTimeout(searchTimer); if (!composing) searchTimer = setTimeout(function () { search(false); }, 300); });
  select('mapProvince').addEventListener('change', function () { if (records) { cancelLocation(); render(true); } });
  select('fitMarkets').addEventListener('click', function () { if (map) map.fit(filtered); });
  select('allMarkets').addEventListener('click', function () { if (!records) return; cancelLocation(); nearbyMode = false; select('mapSearch').value = ''; select('mapProvince').value = ''; render(true); });
  select('locateBtn').addEventListener('click', locate);
  select('nearbyRadius').addEventListener('change', function () { if (records) { render(true); paintNearby(); } });
  async function boot() {
    if (busy) return;
    busy = true;
    select('retryMap').hidden = true;
    select('marketList').setAttribute('aria-busy', 'true');
    try {
      records = await app.national.load();
      var linked = records.byId[initialMarket];
      var province = app.url.param('province') || (app.url.param('scope') === 'all' ? '' : linked ? linked.province : '');
      select('mapProvince').value = regions.some(function (region) { return region[0] === province; }) ? province : province === '' ? '' : '서울특별시';
      select('mapSub').textContent = text('전국 ', 'Explore ') + records.markets.length.toLocaleString() + text('개 전통시장을 찾아보세요.', ' traditional markets across Korea.');
      render(false); paintNearby();
      app.marketProfiles.bindActions(records);
      if (app.shopPhotography) app.shopPhotography.load(records).catch(function () {});
      app.national.loadVendors(records).then(function () { render(true, true); }).catch(function () { select('mapResults').textContent += text(' · 추가 자료를 불러오지 못했습니다.', ' · Additional records could not load.'); });
      if (!initialSelectionApplied) { initialSelectionApplied = true; if (linked) choose(linked, false); }
      if (map) map.destroy();
      map = await app.marketMap.create('leafletMap', { onSelect: function (market) { choose(market); }, onStatus: function (status) { select('mapStatus').textContent = status.message; select('mapStatus').dataset.provider = status.provider; select('retryMap').hidden = status.state !== 'unavailable' && status.state !== 'tiles-unavailable'; } });
      map.setMarkets(filtered); focusResults();
      if (here) map.showUser(here);
      if (active) { if (!filtered.some(function (item) { return item.id === active.id; })) map.setMarkets(filtered.concat([active])); map.select(active); }
    } catch (error) {
      select('mapStatus').textContent = text('시장 데이터를 불러오지 못했습니다. 다시 시도해주세요.', 'Could not load market data. Please retry.');
      select('retryMap').hidden = false;
    } finally { busy = false; select('marketList').setAttribute('aria-busy', 'false'); }
  }
  select('retryMap').addEventListener('click', boot);
  window.addEventListener('pagehide', function (event) { if (map && !event.persisted) map.destroy(); });
  boot();
})();
