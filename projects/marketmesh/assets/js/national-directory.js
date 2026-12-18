(function () {
  'use strict';
  var app = window.MM;
  var english = app.i18n.lang === 'en';
  var escape = app.dom.esc;
  function find(id) { return document.getElementById(id); }
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : english ? en : ko; }
  function goodsText(value) { var labels = { '농산물': 'Agricultural products', '축산물': 'Livestock products', '수산물': 'Seafood', '가공식품': 'Processed foods', '음식점': 'Restaurants', '의류': 'Clothing', '생활용품': 'Household goods', '공산품': 'Manufactured goods', '기타': 'Other', '식료품': 'Groceries', '과일': 'Fruit', '채소': 'Vegetables' }; return labels[value] ? text(value, labels[value]) : value; }
  function counts(market) { return app.publicEngagement ? app.publicEngagement.markup(market) : ''; }
  function updateCounts(markets, host) { if (app.publicEngagement) app.publicEngagement.summary(markets, host); }
  function normalize(value) { return String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
  var params = new URLSearchParams(location.search);
  var state = {
    coverage: 'all', province: params.get('province') || '', district: params.get('district') || '',
    query: params.get('q') || '', category: params.get('category') || '', mode: params.get('province') || params.get('district') ? 'region' : 'all',
    origin: null, radius: [1, 5, 10, 25].includes(Number(params.get('radius'))) ? Number(params.get('radius')) : 10,
    sort: params.get('sort') === 'distance' ? 'distance' : 'relevance', tag: params.get('tag') || '', platform: params.get('platform') || ''
  };
  var records, selection, map, active, typingTimer, tagTimer, locationTimer;
  var composing = false, tagComposing = false, locationRequest = 0;
  var detail = app.discoveryPreview.create({ onClose: function (backToMap) {
    if (backToMap && active) { if (map) map.select(records.byId[active]); }
    else clearSelection();
  } });
  var resultType = 'markets';
  var limit = 12, catalogueReady = false, mediaReady = false;
  var liveSubmitted = false;
  app.ui.shell('home');
  if (!app.national.ensureWebContext(find('main'))) return;
  document.querySelectorAll('[data-ko][data-en]').forEach(function (node) { node.textContent = text(node.dataset.ko, node.dataset.en); });
  find('marketQuery').placeholder = text('지역·시장·가게·상품으로 검색', 'Search an area, market, shop or product…');
  find('contentTag').placeholder = text('전통시장', 'traditionalmarket');
  find('marketQuery').value = state.query;
  find('contentTag').value = state.tag;
  find('nearbyRadius').value = state.radius;
  function empty(message) { return '<p class="national-empty">' + escape(message) + '</p>'; }
  function areaLabel() {
    return state.district || state.province && app.national.provinceName(state.province) || (state.mode === 'nearby' ? text('내 주변', 'Near you') : text('대한민국', 'Korea'));
  }
  function syncURL() {
    var query = new URLSearchParams();
    ['query', 'province', 'district', 'category', 'tag', 'platform'].forEach(function (key) { if (state[key]) query.set(key === 'query' ? 'q' : key, state[key]); });
    if (state.radius !== 10) query.set('radius', state.radius);
    if (state.sort !== 'relevance') query.set('sort', state.sort);
    history.replaceState(null, '', location.pathname + (query.size ? '?' + query : '') + location.hash);
  }
  function distanceLabel(value) {
    return value < 1 ? Math.round(value * 1000).toLocaleString() + ' m' : value.toFixed(1) + ' km';
  }
  function fit() { if (map && selection) map.fit(selection.markets.map(function (entry) { return entry.market; })); }
  function clearSelection() { active = null; if (map) map.select(null); }
  function focusResults() {
    if (!map || !selection) return;
    var first = selection.markets.find(function (entry) { return app.national.positioned(entry.market); });
    if (state.query || state.province || state.district || state.category) {
      if (first) map.focus(first.market, 13);
    } else map.focus(state.origin || undefined, state.origin ? 13 : 12);
  }
  function choose(market) {
    if (!market) return;
    cancelLocation();
    active = market.id;
    if (map) map.select(market);
    find('marketListResults').querySelectorAll('[data-market]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.market === active)); });
    detail.open(records, market, undefined, { query: state.query, category: state.category });
  }
  function marketRow(entry) {
    var market = entry.market;
    var goods = market.products || [];
    return '<button type="button" class="home-market-row" data-market="' + escape(market.id) + '" aria-pressed="' + String(active === market.id) + '" aria-controls="discoveryPreview"><span class="row-top"><strong>' + escape(app.marketProfiles.name(market)) + '</strong>' +
      (Number.isFinite(entry.distance) ? '<span class="row-distance">' + distanceLabel(entry.distance) + '</span>' : '') + '</span><span class="row-address">' + regionTag(market) + escape(market.address || market.landAddress || market.district) + '</span>' + app.marketProfiles.phone(market, false) +
      (goods.length ? '<span class="row-products">' + goods.slice(0, 4).map(function (item) { return '<span>' + escape(goodsText(item)) + '</span>'; }).join('') + '</span>' : '') +
      counts(market) + '<span class="row-meta">' + text('시장 안 가게들 정보 보기', 'View shops in this market') + '<svg class="ui-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></button>';
  }
  function renderList(append) {
    var entries = selection.markets;
    find('resultsTitle').textContent = text('시장 검색 결과', 'Market search results');
    find('marketResultCount').textContent = entries.length.toLocaleString() + text('개 시장', ' markets') + (!catalogueReady && resultType === 'shops' ? text(' · 추가 자료 불러오는 중…', ' · loading more…') : '');
    var previous = append ? find('marketListResults').children.length : 0;
    var content = entries.slice(previous, limit).map(marketRow).join('');
    if (append) find('marketListResults').insertAdjacentHTML('beforeend', content);
    else find('marketListResults').innerHTML = content || empty(text('검색 결과가 없습니다. 지역이나 상품명을 바꿔보세요.', 'No results. Try another area or product.'));
    find('marketListResults').setAttribute('aria-busy', 'false');
    updateCounts(entries.slice(previous, limit).map(function (entry) { return entry.market; }), find('marketListResults'));
    find('moreResults').hidden = entries.length <= limit;
    if (append && find('marketListResults').children[previous]) find('marketListResults').children[previous].focus();
  }
  function renderNearby() {
    var host = find('nearbyMarketList');
    if (!state.origin) { host.innerHTML = '<p class="section-note">' + text('내 주변을 켜면 가까운 시장과 거리를 볼 수 있어요.', 'Use Near me to see markets ordered by distance from you.') + '</p>'; return; }
    var nearby = records.markets.filter(app.national.positioned).map(function (market) { return { market: market, distance: app.geo.haversine(state.origin, market) }; }).filter(function (entry) { return entry.distance <= state.radius; }).sort(function (left, right) { return left.distance - right.distance; }).slice(0, 6);
    host.innerHTML = nearby.map(function (entry) { return '<article class="nearby-market-card">' + (app.marketPhotos ? app.marketPhotos.figure(entry.market, 'nearby-photo') : '') + '<button type="button" data-nearby-market="' + escape(entry.market.id) + '" aria-controls="discoveryPreview"><strong>' + escape(app.marketProfiles.name(entry.market)) + '</strong><span>' + distanceLabel(entry.distance) + '</span><small>' + escape(entry.market.district) + '</small></button>' + counts(entry.market) + '</article>'; }).join('') || '<p class="section-note">' + text('선택한 거리 안에 시장이 없습니다. 주변 거리를 넓혀보세요.', 'No markets within this radius. Try a larger radius.') + '</p>';
    updateCounts(nearby.map(function (entry) { return entry.market; }), host);
  }
  function socialItem(item) { return Boolean(app.marketMedia.platformName(item.platform)) || item.contentType === 'social'; }
  function socialPlatform(item) { return item.platform === 'twitter' ? 'x' : item.platform; }
  function mixPlatforms(posts) {
    var groups = new Map(), result = [], references = [];
    posts.forEach(function (post) {
      if (!app.marketMedia.isSocialPost(post)) { references.push(post); return; }
      var key = socialPlatform(post); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(post);
    });
    while (result.length < posts.length - references.length) groups.forEach(function (group) { if (group.length) result.push(group.shift()); });
    return result.concat(references);
  }
  function matchesTag(item) {
    var terms = state.tag.replace(/#/g, ' ').split(/[\s,]+/).map(normalize).filter(Boolean);
    return !terms.length || terms.some(function (term) { return (item.tags || []).some(function (tag) { return normalize(tag).includes(term); }); });
  }
  function renderSocial() {
    if (!records) return;
    var platforms = app.socialSearch ? Object.keys(app.socialSearch.platforms) : Array.from(new Set(records.content.filter(socialItem).map(socialPlatform))).filter(function (platform) { return app.marketMedia.platformName(platform); });
    if (!platforms.includes(state.platform)) state.platform = '';
    find('socialPlatform').innerHTML = '<option value="">' + text('전체 플랫폼', 'All platforms') + '</option>' + platforms.map(function (platform) { return '<option value="' + escape(platform) + '">' + escape(app.socialSearch && app.socialSearch.platforms[platform] || app.marketMedia.platformName(platform)) + '</option>'; }).join('');
    find('socialPlatform').value = state.platform;
    var available = records.content.filter(socialItem).filter(app.mediaLocale.matchesWritten).filter(function (post) { return !state.platform || socialPlatform(post) === state.platform; });
    var posts = mixPlatforms(available.filter(matchesTag));
    find('socialCoverage').textContent = posts.length.toLocaleString() + text('개 게시물', ' posts');
    find('clearTag').hidden = !state.tag;
    find('hashtagStatus').textContent = state.tag ? '#' + state.tag.replace(/^#+/, '') + text(' 검색 결과', ' results') : text('태그를 선택하거나 직접 입력해보세요.', 'Choose a tag or type your own.');
    app.marketMedia.preview(find('homeSocial'), posts.map(function (item) { return app.marketArchive.card(item, records.byId[item.marketId], !app.mediaLocale.matches(item)); }), text('시장 게시물', 'Market posts'), text('선택한 언어·플랫폼·태그에 맞는 게시물이 아직 없습니다.', 'No posts match this language, platform and tag yet.'), { initialCount: 10 });
    var counts = new Map();
    available.forEach(function (item) { (item.tags || []).forEach(function (tag) { tag = tag.replace(/^#+/, ''); if (tag) counts.set(tag, (counts.get(tag) || 0) + 1); }); });
    find('hashtagSuggestions').innerHTML = Array.from(counts).sort(function (left, right) { return right[1] - left[1] || left[0].localeCompare(right[0], 'ko'); }).slice(0, 8).map(function (entry) { return '<button type="button" data-tag="' + escape(entry[0]) + '" aria-pressed="' + String(normalize(state.tag) === normalize(entry[0])) + '">#' + escape(entry[0]) + '</button>'; }).join('');
  }
  function renderStories() {
    var videos = records.content.filter(function (item) { return item.platform === 'youtube'; });
    var videoSelection = app.marketMedia.videoSelection(videos, records, true);
    find('videoCoverage').textContent = videoSelection.posts.length.toLocaleString() + text('개 영상', ' videos');
    var featured = videoSelection.posts.slice(0, videoSelection.featuredCount);
    var other = videoSelection.posts.slice(featured.length);
    [
      { posts: featured, host: 'homeVideos', count: 'featuredVideoCount', title: 'featuredVideosTitle' },
      { posts: other, host: 'homeOtherVideos', count: 'otherVideoCount', title: 'otherVideosTitle' }
    ].forEach(function (group) {
      find(group.count).textContent = group.posts.length.toLocaleString() + text('개 영상', ' videos');
      app.marketMedia.preview(find(group.host), group.posts.map(function (post) { return app.marketMedia.card(post, records, { headingLevel: 4 }); }), find(group.title).textContent, text('이 지역과 선택한 언어에 맞는 영상이 아직 없습니다.', 'No videos match this area and language yet.'), { initialCount: 10 });
    });
    renderSocial();
    var reading = records.content.filter(function (item) { return item.platform !== 'youtube' && !socialItem(item) && app.mediaLocale.matchesWritten(item); });
    if (app.marketMedia.newestFirst) reading = app.marketMedia.newestFirst(reading);
    app.marketMedia.preview(find('homeReading'), reading.map(function (item) { return app.marketArchive.card(item, records.byId[item.marketId], true); }), text('글/기사로 만나는 시장', 'Explore markets through stories'), text('선택한 언어의 기사와 안내가 아직 없습니다.', 'No articles or guides are available in this language yet.'));
    mediaReady = true;
  }
  function regionTag(market) { return market.province ? '<span class="region-tag" data-tone="' + app.national.regionTone(market.province) + '">' + escape(app.national.regionShort(market.province)) + '</span>' : ''; }
  function render(options) {
    if (!records) return;
    options = options || {};
    if (!options.keepPreview) { detail.close(false); clearSelection(); }
    selection = app.nearbyMarkets.select(records, Object.assign({}, state, { tag: '' }));
    resultType = app.nearbyMarkets.resultType(selection, state);
    if (!options.keepLimit) limit = 12;
    find('discoveryScope').textContent = areaLabel() + (state.mode === 'nearby' ? ' · ' + state.radius + ' km' : '');
    find('marketScope').value = state.province;
    find('forgetLocation').hidden = !state.origin;
    find('resultSort').value = state.sort;
    find('goodsShortcuts').querySelectorAll('[data-category]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.category === state.category)); });
    if (map && !options.keepMap) { map.setMarkets(selection.markets.map(function (entry) { return entry.market; })); if (!options.keepPreview) focusResults(); }
    renderList();
    renderNearby();
    // Search, location and catalogue hydration must not reset media order,
    // expanded cards, scroll positions or an active player on the homepage.
    if (!mediaReady) renderStories();
    syncURL();
  }
  function cancelLocation() { if (find('useLocation').disabled && !state.origin) find('locationStatus').textContent = ''; locationRequest++; clearTimeout(locationTimer); find('useLocation').disabled = !records; find('useLocation').querySelector('span').textContent = text('내 주변', 'Near me'); }
  function locate(searchOnly) {
    searchOnly = searchOnly === true;
    if (!records) return;
    cancelLocation();
    var request = locationRequest;
    find('useLocation').disabled = true;
    find('useLocation').querySelector('span').textContent = text('위치 확인 중…', 'Locating…');
    find('locationStatus').textContent = text('브라우저에서 위치 사용을 허용해주세요.', 'Allow location access in your browser.');
    function failed(error) {
      if (request !== locationRequest) return;
      cancelLocation();
      state.sort = 'relevance';
      find('resultSort').value = 'relevance';
      find('locationStatus').textContent = error && error.code === 1 ? text('위치 사용이 꺼져 있어요. 지역을 선택해 검색할 수 있습니다.', 'Location access is off. You can search by area instead.') : text('위치를 찾지 못했습니다. 다시 시도하거나 지역을 선택해주세요.', 'Could not locate you. Try again or choose an area.');
    }
    if (!navigator.geolocation || !window.isSecureContext) { failed(); return; }
    locationTimer = setTimeout(failed, 15000);
    navigator.geolocation.getCurrentPosition(function (position) {
      if (request !== locationRequest) return;
      cancelLocation();
      state.origin = { lat: position.coords.latitude, lng: position.coords.longitude };
      if (!searchOnly) { state.province = ''; state.district = ''; }
      state.mode = state.province || state.district ? 'region' : searchOnly && resultType === 'markets' ? 'all' : 'nearby'; state.sort = 'distance';
      if (map) map.showUser(state.origin);
      render();
      find('locationStatus').textContent = text('가까운 순으로 표시합니다. 거리는 직선거리입니다.', 'Ordered by straight-line distance from you.') + (position.coords.accuracy > 1000 ? text(' 위치 오차가 클 수 있습니다.', ' Location accuracy may be low.') : '');
    }, failed, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }
  function search(openExact) {
    if (!records || composing) return;
    clearTimeout(typingTimer); cancelLocation();
    state.query = find('marketQuery').value.trim();
    if (state.query.startsWith('#')) { state.tag = state.query.slice(1); find('contentTag').value = state.tag; state.query = ''; find('marketQuery').value = ''; renderSocial(); }
    var preview = app.nearbyMarkets.select(records, Object.assign({}, state, { mode: 'all' }));
    var kind = app.nearbyMarkets.resultType(preview, state);
    if (state.query) state.mode = state.province || state.district ? 'region' : kind === 'shops' && state.origin ? 'nearby' : 'all';
    var exact = preview.markets.find(function (entry) { return normalize(entry.market.name) === normalize(state.query) || normalize(app.marketProfiles.name(entry.market)) === normalize(state.query); });
    render();
    if (openExact && exact) choose(exact.market);
    else if (openExact && state.query && kind === 'shops' && !state.origin) locate(true);
  }
  function tagSearch(live) {
    if (tagComposing || !records) return;
    state.tag = find('contentTag').value.trim().replace(/^#+/, '');
    if (live) find('contentTag').value = state.tag;
    renderSocial(); syncURL();
    if (app.socialSearch && (live || !state.tag)) {
      liveSubmitted = Boolean(state.tag);
      find('savedSocialTitle').hidden = !liveSubmitted;
      app.socialSearch.search({ tag: state.tag, platform: state.platform }, find('liveSocialSearch'));
    } else if (app.socialSearch && liveSubmitted) {
      liveSubmitted = false; find('savedSocialTitle').hidden = true; app.socialSearch.clear(find('liveSocialSearch'));
    }
  }
  find('marketSearch').addEventListener('submit', function (event) { event.preventDefault(); search(true); });
  find('marketQuery').addEventListener('compositionstart', function () { composing = true; clearTimeout(typingTimer); });
  find('marketQuery').addEventListener('compositionend', function () { composing = false; search(false); });
  find('marketQuery').addEventListener('input', function () { clearTimeout(typingTimer); if (!composing) typingTimer = setTimeout(function () { search(false); }, 300); });
  find('goodsShortcuts').addEventListener('click', function (event) { var button = event.target.closest('[data-category]'); if (button) { cancelLocation(); state.category = button.dataset.category; render(); } });
  find('marketScope').addEventListener('change', function () { cancelLocation(); state.province = this.value; state.district = ''; state.mode = this.value ? 'region' : 'all'; render(); });
  find('nearbyRadius').addEventListener('change', function () { state.radius = Number(this.value); if (state.origin) { state.mode = 'nearby'; state.province = ''; state.district = ''; render(); } else { find('locationStatus').textContent = text('내 주변을 켜면 선택한 거리로 검색합니다.', 'Use Near me to search within this radius.'); syncURL(); } });
  find('useLocation').addEventListener('click', locate);
  find('forgetLocation').addEventListener('click', function () { cancelLocation(); state.origin = null; state.sort = 'relevance'; state.mode = state.province ? 'region' : 'all'; if (map) map.showUser(null); find('locationStatus').textContent = ''; render(); });
  find('resetDiscovery').addEventListener('click', function () { var resetSocial = Boolean(state.tag || state.platform); cancelLocation(); state.province = ''; state.district = ''; state.query = ''; state.category = ''; state.tag = ''; state.platform = ''; state.mode = state.origin ? 'nearby' : 'all'; state.sort = state.origin ? 'distance' : 'relevance'; find('marketQuery').value = ''; find('contentTag').value = ''; if (app.socialSearch) app.socialSearch.clear(find('liveSocialSearch')); liveSubmitted = false; find('savedSocialTitle').hidden = true; find('locationStatus').textContent = ''; resultType = 'markets'; render(); if (resetSocial) renderSocial(); });
  find('resultSort').addEventListener('change', function () { state.sort = this.value; if (state.sort === 'distance' && !state.origin) locate(true); else { cancelLocation(); render({ keepMap: true }); } });
  find('marketListResults').addEventListener('click', function (event) { var button = event.target.closest('[data-market]'); if (button && records) choose(records.byId[button.dataset.market]); });
  find('nearbyMarketList').addEventListener('click', function (event) { var button = event.target.closest('[data-nearby-market]'); if (button && records) choose(records.byId[button.dataset.nearbyMarket]); });
  find('moreResults').addEventListener('click', function () { limit += 12; renderList(true); });
  find('fitHomeMap').addEventListener('click', fit);
  find('hashtagSearch').addEventListener('submit', function (event) { event.preventDefault(); clearTimeout(tagTimer); tagSearch(true); });
  find('socialPlatform').addEventListener('change', function () { state.platform = this.value; renderSocial(); syncURL(); if (liveSubmitted) tagSearch(true); });
  find('contentTag').addEventListener('compositionstart', function () { tagComposing = true; clearTimeout(tagTimer); });
  find('contentTag').addEventListener('compositionend', function () { tagComposing = false; tagSearch(); });
  find('contentTag').addEventListener('input', function () { clearTimeout(tagTimer); if (!tagComposing) tagTimer = setTimeout(tagSearch, 300); });
  find('hashtagSuggestions').addEventListener('click', function (event) { var button = event.target.closest('[data-tag]'); if (button) { find('contentTag').value = button.dataset.tag; tagSearch(true); } });
  find('clearTag').addEventListener('click', function () { find('contentTag').value = ''; tagSearch(); find('contentTag').focus(); });
  window.addEventListener('mm:media-language-change', function () { if (selection) renderStories(); });
  async function start() {
    try {
      records = await app.national.load();
      app.marketProfiles.bindActions(records);
      var provinces = Array.from(new Set(records.markets.map(function (market) { return market.province; }))).sort(function (left, right) { return left.localeCompare(right, 'ko'); });
      find('marketScope').innerHTML = '<option value="">' + text('지역 선택', 'Choose an area') + '</option>' + provinces.map(function (province) { return '<option value="' + escape(province) + '">' + escape(app.national.provinceName(province)) + '</option>'; }).join('');
      if (!provinces.includes(state.province)) state.province = '';
      find('useLocation').disabled = false;
      render();
      if (state.tag && app.socialSearch) tagSearch(true);
      if (app.shopPhotography) app.shopPhotography.load(records).catch(function () {});
      if (app.marketMap) app.marketMap.create('homeMarketMap', { onSelect: choose, onStatus: function (status) { find('homeMapStatus').textContent = status.message || ''; } }).then(function (instance) { map = instance; map.setMarkets(selection.markets.map(function (entry) { return entry.market; })); focusResults(); if (state.origin) map.showUser(state.origin); if (active && records.byId[active]) map.select(records.byId[active]); }).catch(function () { find('homeMapStatus').textContent = text('지도를 불러오지 못했습니다. 왼쪽 목록에서 시장을 선택해주세요.', 'Map unavailable. Choose a market from the list.'); });
      if (app.national.loadVendors) {
        app.national.loadVendors(records).then(function () { catalogueReady = true; render({ keepLimit: true, keepPreview: true }); }).catch(function () { catalogueReady = true; find('locationStatus').textContent = text('추가 가맹점 자료를 불러오지 못했습니다. 기본 검색은 이용할 수 있습니다.', 'Additional merchant records could not load. Basic search remains available.'); });
      } else catalogueReady = true;
    } catch (error) {
      find('marketListResults').setAttribute('aria-busy', 'false');
      find('marketResultCount').textContent = text('시장 정보를 불러오지 못했습니다.', 'Could not load markets.');
      find('marketListResults').innerHTML = '<button class="btn" type="button" id="retryMarkets">' + text('다시 불러오기', 'Try again') + '</button>';
      find('retryMarkets').addEventListener('click', start);
    }
  }
  start();
})();
