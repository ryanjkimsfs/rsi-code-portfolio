/* =============================================================================
 * MarketMesh · market.js — one market: cascading area filters, the stall grid,
 * and the side preview panel (zoom / pan + "open stall page") from the spec.
 * ========================================================================== */
(function (global) {
  'use strict';

  var MM = global.MM;
  var D = MM.data;
  var esc = MM.dom.esc;
  var t = MM.t;
  var pick = MM.pick;
  var $ = function (id) { return document.getElementById(id); };

  MM.ui.shell('market');

  var marketId = MM.url.param('m') || MM.storage.get('lastMarket', 'gajwa');
  if (!D.marketById[marketId]) marketId = 'gajwa';
  MM.storage.set('lastMarket', marketId);

  var state = {
    cat: 'all',
    sort: 'name',
    liveOnly: false,
    query: '',
    selected: null
  };
  var previewViewer = null;

  /* ------------------------------------------------------------ market head */
  function paintHead() {
    var m = D.marketById[marketId];

    $('crumbs').innerHTML =
      '<a href="index.html">' + esc(t('nav.home')) + '</a> /' +
      ' <a href="map.html">' + esc(t('map.title')) + '</a> /' +
      ' <b>' + esc(pick(m)) + '</b>';

    var mine = D.storesOfMarket(m.id);
    var freshest = mine.filter(function (s) { return s.photoAgeMin != null; })
      .sort(function (a, b) { return a.photoAgeMin - b.photoAgeMin; })[0];

    $('marketHead').innerHTML =
      '<div class="mhead">' +
        MM.img.marketFigure(m) +
        '<div class="mhead__body">' +
          '<div class="row" style="gap:8px;margin-bottom:6px">' +
            '<h1 style="font-size:clamp(1.5rem,3vw,2.2rem);margin:0">' + esc(pick(m)) + '</h1>' +

          '</div>' +
          '<p class="muted" style="margin-bottom:10px">' + esc(pick(m.blurb)) + '</p>' +
          '<dl class="deflist">' +
            '<div><dt>' + esc(t('common.address')) + '</dt><dd>' + esc(pick(m.addr)) + '</dd></div>' +
            '<div><dt>' + esc(t('common.hours')) + '</dt><dd>' + esc(pick(m.hours)) + ' · ' + esc(t('common.closed')) + ' ' + esc(pick(m.closed)) + '</dd></div>' +
            '<div><dt>' + esc(t('common.transit')) + '</dt><dd>' + esc(pick(m.transit)) + ' · ' + esc(pick(m.parking)) + '</dd></div>' +
            '<div><dt>' + esc(m.since ? t('common.since') : t('common.market')) + '</dt><dd>' +
              (m.since ? m.since + ' · ' : '') + mine.length + (MM.i18n.lang === 'ko' ? '개 점포 등록' : ' stalls registered') + '</dd></div>' +
            (m.coordSource ? '<div><dt>' + (MM.i18n.lang === 'ko' ? '좌표 출처' : 'Coord. source') + '</dt>' +
              '<dd class="muted small">' + esc(m.coordSource) + '</dd></div>' : '') +
          '</dl>' +
          '' +
        '</div>' +
        '<div class="mhead__side">' +
          '<a class="btn btn--primary" href="tel:' + esc(m.phone) + '">' + MM.icon('phone') + ' ' + esc(m.phone) + '</a>' +
          '<a class="btn btn--ghost" href="#layout">' + MM.icon('map') + ' ' + esc(t('map.floor')) + '</a>' +
          '<a class="btn btn--ghost" target="_blank" rel="noopener" ' +
            'href="https://map.kakao.com/link/to/' + encodeURIComponent(m.ko) + ',' + m.lat + ',' + m.lng + '">' +
            '' + MM.icon('route') + ' ' + esc(t('store.route')) + '</a>' +
        '</div>' +
      '</div>';
  }

  /* ------------------------------------------------------- area cascade UI */
  var sel = { country: $('fCountry'), state: $('fState'), city: $('fCity'), market: $('fMarket') };

  function fill(node, rows, selected) {
    node.innerHTML = rows.map(function (r) {
      return '<option value="' + esc(r.id) + '"' + (r.id === selected ? ' selected' : '') + '>' + esc(r.label) + '</option>';
    }).join('');
  }

  function paintCascade() {
    var m = D.marketById[marketId];
    var stateRow = D.regions.cities.filter(function (c) { return c.id === m.city; })[0];
    var stateId = stateRow ? stateRow.state : 'incheon';

    fill(sel.country, D.regions.countries.map(function (c) { return { id: c.id, label: pick(c) }; }), m.country);
    fill(sel.state, D.regions.states.filter(function (s) { return s.country === m.country; })
      .map(function (s) { return { id: s.id, label: pick(s) }; }), stateId);
    fill(sel.city, D.regions.cities.filter(function (c) { return c.state === sel.state.value; })
      .map(function (c) { return { id: c.id, label: pick(c) }; }), m.city);
    fill(sel.market, D.markets.filter(function (mk) { return mk.city === sel.city.value; })
      .map(function (mk) { return { id: mk.id, label: pick(mk) }; }), marketId);
  }

  sel.state.addEventListener('change', function () {
    var cities = D.regions.cities.filter(function (c) { return c.state === sel.state.value; });
    fill(sel.city, cities.map(function (c) { return { id: c.id, label: pick(c) }; }), cities[0].id);
    sel.city.dispatchEvent(new Event('change'));
  });
  sel.city.addEventListener('change', function () {
    var markets = D.markets.filter(function (mk) { return mk.city === sel.city.value; });
    fill(sel.market, markets.map(function (mk) { return { id: mk.id, label: pick(mk) }; }), markets[0] && markets[0].id);
    if (markets[0]) go(markets[0].id);
  });
  sel.market.addEventListener('change', function () { go(sel.market.value); });

  function go(id) {
    if (!D.marketById[id] || id === marketId) return;
    location.href = MM.url.market(id);
  }

  /* ------------------------------------------------------------- filtering */
  function visibleStores() {
    var list = MM.vendors.query({ market: marketId, query: state.query });
    if (state.cat !== 'all') list = list.filter(function (s) { return s.cat === state.cat; });
    if (state.liveOnly) list = list.filter(function (s) { return !!s.camera; });

    var byFresh = function (a, b) {
      var av = a.photoAgeMin == null ? 1e9 : a.photoAgeMin;
      var bv = b.photoAgeMin == null ? 1e9 : b.photoAgeMin;
      return av - bv;
    };
    var sorters = {
      recommended: function (a, b) {
        var score = function (s) {
          return (s.camera ? 3 : 0) + (s.photoAgeMin != null && s.photoAgeMin < 120 ? 2 : 0) + s.rating;
        };
        return score(b) - score(a);
      },
      live: function (a, b) { return (b.camera ? 1 : 0) - (a.camera ? 1 : 0) || byFresh(a, b); },
      fresh: byFresh,
      rating: function (a, b) { return b.rating - a.rating; },
      name: function (a, b) { return pick(a).localeCompare(pick(b)); }
    };
    return list.slice().sort(sorters[state.sort] || sorters.recommended);
  }

  function paintChips() {
    var mine = D.storesOfMarket(marketId);
    var cats = [];
    mine.forEach(function (s) { if (cats.indexOf(s.cat) === -1) cats.push(s.cat); });

    $('catChips').innerHTML =
      '<button data-cat="all"' + (state.cat === 'all' ? ' class="is-on"' : '') + '>' + esc(t('common.all')) + '</button>' +
      cats.map(function (c) {
        var cat = D.categoryById[c];
        var n = mine.filter(function (s) { return s.cat === c; }).length;
        return '<button data-cat="' + esc(c) + '"' + (state.cat === c ? ' class="is-on"' : '') + '>' +
          esc(pick(cat)) + ' <span class="muted">' + n + '</span></button>';
      }).join('');

    MM.dom.qsa('#catChips [data-cat]').forEach(function (b) {
      b.addEventListener('click', function () { state.cat = b.getAttribute('data-cat'); paintChips(); paintGrid(); });
    });
    var liveBtn = document.querySelector('#catChips [data-live]');
    if (liveBtn) liveBtn.addEventListener('click', function () {
      state.liveOnly = !state.liveOnly; paintChips(); paintGrid();
    });
  }

  var SORTS = ['name', 'rating', 'fresh'];
  $('shopQueryLabel').textContent = MM.i18n.lang === 'ko' ? '이 시장 안에서 찾기' : 'Search within this market';
  $('shopQuery').placeholder = MM.i18n.lang === 'ko' ? '점포명, 상품 또는 점포번호' : 'Shop name, product, or stall number';
  $('shopQuery').addEventListener('input', function () {
    state.query = this.value;
    paintGrid();
  });
  $('fSort').innerHTML = SORTS.map(function (s) {
    return '<option value="' + s + '"' + (state.sort === s ? ' selected' : '') + '>' + esc(t('sort.' + s)) + '</option>';
  }).join('');
  $('fSort').addEventListener('change', function () {
    state.sort = $('fSort').value;
    MM.storage.set('storeSort', state.sort);
    paintGrid();
  });

  /* ------------------------------------------------------------------ grid */
  function paintGrid() {
    var list = visibleStores();
    $('storeCount').textContent = list.length + (MM.i18n.lang === 'ko' ? '개 점포' : ' stalls') +
      ' · ' + t('market.filterHint');

    $('storeGrid').innerHTML = list.length
      ? list.map(function (s) { return MM.vendors.card(s); }).join('')
      : '<div class="empty">' + esc(t('common.none')) + '<br><button class="btn btn--ghost market-reset" id="resetShopFilters">' +
        (MM.i18n.lang === 'ko' ? '검색 조건 초기화' : 'Reset filters') + '</button></div>';
    var reset = $('resetShopFilters');
    if (reset) reset.addEventListener('click', function () {
      state.query = ''; state.cat = 'all'; state.liveOnly = false;
      $('shopQuery').value = '';
      paintChips(); paintGrid(); $('shopQuery').focus();
    });


  }

  /* --------------------------------------------------------- preview panel */
  function select(storeId, scroll) {
    if (state.selected === storeId) return;
    state.selected = storeId;
    var s = D.storeById[storeId];
    if (!s) return;

    MM.dom.qsa('#storeGrid .scard').forEach(function (c) {
      c.classList.toggle('is-selected', c.getAttribute('data-store') === storeId);
    });

    if (previewViewer) previewViewer.destroy();
    previewViewer = MM.Viewer.create($('previewHost'), s, { size: 'mini' });
    if (floor) floor.select(storeId);

    var m = D.marketById[s.marketId];
    $('previewMeta').innerHTML =
      '<h3 style="margin:12px 0 2px">' + esc(pick(s)) + '</h3>' +
      '<p class="muted small">' + esc(s.stall) + ' · ' + esc(pick(m)) + ' · ★ ' + s.rating.toFixed(1) + '</p>' +
      '<p class="small">' + esc(pick(s.blurb)) + '</p>' +
      '<div class="row small muted" style="margin-bottom:12px">' +
        MM.ui.catChip(s.cat) +
        '<span>' + MM.icon('clock') + ' ' + esc(pick(s.hours)) + '</span>' +
        '<span>' + esc(pick(s.delivery)) + '</span>' +
      '</div>' +
      '<div class="contactbar">' +
        '<a class="btn btn--primary" href="' + MM.url.store(s.id) + '">' + esc(t('store.enter')) + '</a>' +
        '<a class="btn btn--ghost" href="tel:' + esc(s.phone) + '">' + MM.icon('phone') + ' ' + esc(t('store.call')) + '</a>' +
      '</div>' +
      (s.products.length
        ? '<div class="hr"></div><h4 class="muted small">' +
            esc(t('store.products')) + '</h4>' +
          s.products.slice(0, 3).map(function (p) { return MM.ui.productRow(p); }).join('')
        : '');

    if (scroll) MM.activity.log('store', s.id);
  }

  /* ------------------------------------------------------------ floor plan */
  /* The plan and the stall grid drive each other: picking a stall on the plan
   * previews it, and previewing a stall highlights it on the plan. */
  var floor = null;

  function paintFloorPlan() {
    var m = D.marketById[marketId];
    $('layoutTitle').textContent = MM.i18n.lang === 'ko'
      ? pick(m) + ' 점포 배치'
      : 'Where the stalls sit in ' + pick(m);
    $('layoutSub').textContent = MM.i18n.lang === 'ko'
      ? '점포를 선택해 판매 상품을 확인하세요. 개별 점포 배치는 예시이며 실제 위치 확인이 필요합니다.'
      : 'Select a stall to explore its products. Individual placements are illustrative, not verified.';
    $('layoutMapLink').href = MM.url.map(m.id);

    floor = MM.Floor.render($('floorHost'), m.id, {
      selected: state.selected,
      onSelect: function (id) {
        location.href = MM.url.store(id);
      }
    });
  }

  /* ------------------------------------------------------------------ boot */
  paintHead();
  paintCascade();
  paintChips();
  paintGrid();
  paintFloorPlan();

  var layoutDialog = $('layout');
  var previousLayoutFocus = null;
  function openLayout(event) {
    if (event) event.preventDefault();
    previousLayoutFocus = document.activeElement;
    if (!layoutDialog.open) layoutDialog.showModal();
  }
  document.querySelectorAll('a[href="#layout"]').forEach(function (link) { link.addEventListener('click', openLayout); });
  $('closeLayout').addEventListener('click', function () { layoutDialog.close(); });
  layoutDialog.addEventListener('close', function () {
    if (previousLayoutFocus) previousLayoutFocus.focus({ preventScroll: true });
  });
  layoutDialog.addEventListener('click', function (event) {
    var bounds = layoutDialog.getBoundingClientRect();
    if (event.target === layoutDialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) layoutDialog.close();
  });
  if (location.hash === '#layout') openLayout();
  MM.recommend.render($('picksHost'), { context: 'market', marketId: marketId, limit: 6 });
})(window);
