(function (global) {
  'use strict';
  var app = global.MM || (global.MM = {});
  var sdkPromise;
  var leafletPromise;
  var contextMaskPromise;
  var authFailed = false;
  var authListeners = new Set();
  var seoul = { lat: 37.5665, lng: 126.9780 };
  // Includes Jeju, the western islands, Ulleungdo and Dokdo.
  var korea = { south: 32.7, west: 124.3, north: 38.75, east: 132.2 };
  var minimumZoom = 6;
  var previousAuthFailure = global.navermap_authFailure;
  global.navermap_authFailure = function () {
    authFailed = true;
    authListeners.forEach(function (listener) { listener(); });
    if (typeof previousAuthFailure === 'function') previousAuthFailure();
  };
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function positioned(market) {
    return !!market && Number.isFinite(market.lat) && Number.isFinite(market.lng) && market.lat >= korea.south && market.lat <= korea.north && market.lng >= korea.west && market.lng <= korea.east;
  }
  function loadContextMask() {
    if (!contextMaskPromise) contextMaskPromise = (async function () {
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 3000);
      try {
        var response = await fetch('assets/data/korea-context-mask.json', { signal: controller.signal });
        if (!response.ok) return null;
        var mask = await response.json();
        return mask.type === 'FeatureCollection' && Array.isArray(mask.features) ? mask : null;
      } catch (error) { return null;
      } finally { clearTimeout(timer); }
    })();
    return contextMaskPromise;
  }
  function script(src, ready, callbackName) {
    return new Promise(function (resolve, reject) {
      var node = document.createElement('script');
      var timer = setTimeout(function () { finish(new Error('sdk-timeout')); }, 8000);
      var done = false;
      function finish(error) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        node.onerror = node.onload = null;
        if (callbackName) global[callbackName] = function () {};
        if (error) { node.remove(); reject(error); } else resolve();
      }
      if (callbackName) global[callbackName] = function () {
        // Naver can invoke its callback before exporting maps in the same script.
        // Check after evaluation; onload and the timeout still guard completion.
        Promise.resolve().then(function () { if (ready()) finish(); });
      };
      node.async = true;
      node.src = src;
      node.onerror = function () { finish(new Error('sdk-unavailable')); };
      node.onload = function () { if (ready()) finish(); else if (!callbackName) finish(new Error('sdk-unavailable')); };
      document.head.appendChild(node);
    });
  }
  async function config() {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 3000);
    try {
      var response = await fetch('/api/map-config', { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('config-unavailable');
      var value = await response.json();
      return typeof value.naverClientId === 'string' ? value.naverClientId.trim() : '';
    } catch (error) { throw new Error('config-unavailable');
    } finally { clearTimeout(timer); }
  }
  function naverReady() { return !!(global.naver && global.naver.maps && global.naver.maps.Map) && !authFailed; }
  function loadNaver(clientId) {
    if (authFailed) return Promise.reject(new Error('auth-failed'));
    if (naverReady()) return Promise.resolve();
    if (!sdkPromise) {
      sdkPromise = new Promise(function (resolve, reject) {
        var failure = function () { reject(new Error('auth-failed')); };
        authListeners.add(failure);
        script('https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=' + encodeURIComponent(clientId) + '&callback=__mmNaverReady', naverReady, '__mmNaverReady')
          .then(resolve, reject).finally(function () { authListeners.delete(failure); });
      }).catch(function (error) { sdkPromise = null; throw error; });
    }
    return sdkPromise;
  }
  async function loadLeaflet() {
    if (!document.querySelector('link[data-market-map-leaflet],link[href*="leaflet.css"]')) {
      var style = document.createElement('link');
      style.rel = 'stylesheet'; style.href = 'assets/vendor/leaflet/leaflet.css'; style.dataset.marketMapLeaflet = 'true';
      document.head.appendChild(style);
    }
    if (global.L) return;
    if (!leafletPromise) leafletPromise = script('assets/vendor/leaflet/leaflet.js', function () { return !!global.L; }).catch(function (error) { leafletPromise = null; throw error; });
    await leafletPromise;
  }
  var storefront = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v10h16V10M3 9l2-5h14l2 5v2a3 3 0 0 1-4 0 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-4 0V9Z" fill="white" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 20v-6h4v6M8 4 7 9m9-5 1 5M12 4v5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  function iconContent(count, selected, interactive) {
    var node = document.createElement(interactive ? 'button' : 'span');
    if (interactive) node.type = 'button';
    var size = count > 1 ? 28 : 24;
    node.className = 'mm-map-pin' + (selected ? ' is-selected' : '');
    // Inline essentials also work on home without map-page CSS.
    node.style.cssText = 'display:grid;place-items:center;box-sizing:border-box;width:' + size + 'px;height:' + size + 'px;padding:0;border:1px solid ' + (selected ? '#173d2b' : '#becbbf') + ';border-radius:5px;background:' + (selected ? '#dcead9' : '#fffdf8') + ';color:#214d36;box-shadow:0 1px 3px #183b2526;font:700 12px sans-serif;cursor:pointer';
    if (count > 1) node.textContent = String(count); else node.innerHTML = storefront;
    return node;
  }
  // Screen-sized grid bounds the nationwide view without another SDK.
  function groups(markets, zoom, contains, selected) {
    var cells = new Map();
    var result = [];
    var scale = 256 * Math.pow(2, zoom);
    markets.forEach(function (market) {
      if (!positioned(market) || !contains(market)) return;
      if (market.id === selected || zoom >= 18) { result.push([market]); return; }
      var sine = Math.sin(Math.max(-85, Math.min(85, market.lat)) * Math.PI / 180);
      var x = (market.lng + 180) / 360 * scale;
      var y = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * scale;
      var key = Math.floor(x / 44) + ':' + Math.floor(y / 44);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(market);
    });
    return result.concat(Array.from(cells.values()));
  }
  function leafletAdapter(host, select, changed, status, contextMask, hover) {
    var L = global.L;
    var bounds = [[korea.south, korea.west], [korea.north, korea.east]];
    var map = L.map(host, { preferCanvas: true, scrollWheelZoom: true, minZoom: minimumZoom, maxZoom: 19, maxBounds: bounds, maxBoundsViscosity: 1 }).setView([seoul.lat, seoul.lng], 12);
    var markers = [];
    var user;
    var tilesFailed = false;
    var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { minZoom: minimumZoom, maxZoom: 19, bounds: bounds, noWrap: true, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    tiles.on('tileerror', function () { if (!tilesFailed) { tilesFailed = true; status('tiles-unavailable'); } });
    tiles.on('load', function () { if (!tilesFailed) status('ready'); });
    tiles.addTo(map);
    // Keep only the Korea context visible; the mask never receives pointer events.
    if (contextMask) L.geoJSON(contextMask, { interactive: false, style: { stroke: false, fillColor: '#eeede7', fillOpacity: 1 } }).addTo(map);
    map.on('moveend zoomend', changed);
    var api = {
      zoom: function () { return map.getZoom(); },
      contains: function (market) { return map.getBounds().pad(0.1).contains([market.lat, market.lng]); },
      clear: function () { if (hover) hover.close(); markers.forEach(function (marker) { marker.remove(); }); markers = []; },
      pin: function (items, selected) {
        var market = items[0];
        var node = iconContent(items.length, selected);
        var label = items.length > 1 ? text('시장 ', 'Markets: ') + items.length : market.name;
        node.setAttribute('aria-hidden', 'true');
        var size = items.length > 1 ? 28 : 24;
        var marker = L.marker([market.lat, market.lng], { icon: L.divIcon({ html: node, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] }), title: label, alt: label, keyboard: true, zIndexOffset: selected ? 1000 : 0 });
        marker.on('click', function () { if (items.length > 1) api.fit(items, true); else select(market); });
        marker.addTo(map);
        var element = marker.getElement();
        if (element) {
          element.setAttribute('aria-label', label);
          if (hover && items.length === 1) hover.bind(element, market);
        }
        markers.push(marker);
      },
      center: function (point, zoom) { map.setView([point.lat, point.lng], zoom || 15, { animate: false }); },
      fit: function (items, cluster) { var points = items.filter(positioned).map(function (item) { return [item.lat, item.lng]; }); if (points.length) map.fitBounds(points, { padding: [32, 32], maxZoom: cluster ? Math.min(19, map.getZoom() + 2) : 15, animate: false }); },
      user: function (point) { if (user) user.remove(); user = null; if (point) user = L.circleMarker([point.lat, point.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#2465aa', fillOpacity: 1 }).bindTooltip(text('내 위치', 'My location')).addTo(map); },
      resize: function () { map.invalidateSize({ pan: false }); },
      destroy: function () { map.remove(); }
    };
    return api;
  }
  function naverAdapter(host, select, changed, contextMask, hover) {
    var N = global.naver.maps;
    var bounds = new N.LatLngBounds(new N.LatLng(korea.south, korea.west), new N.LatLng(korea.north, korea.east));
    var hostWidth = host.style.width || '', hostHeight = host.style.height || '';
    var map = new N.Map(host, { center: new N.LatLng(seoul.lat, seoul.lng), zoom: 12, minZoom: minimumZoom, maxZoom: 19, maxBounds: bounds, zoomControl: true, zoomControlOptions: { position: N.Position.TOP_RIGHT } });
    var markers = [];
    var masks = [];
    var user;
    if (contextMask) contextMask.features.forEach(function (feature) {
      var polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
      polygons.forEach(function (polygon) {
        masks.push(new N.Polygon({ map: map, paths: polygon.map(function (ring) { return ring.map(function (point) { return new N.LatLng(point[1], point[0]); }); }), strokeWeight: 0, fillColor: '#eeede7', fillOpacity: 1, clickable: false }));
      });
    });
    var idle = N.Event.addListener(map, 'idle', changed);
    var api = {
      zoom: function () { return map.getZoom(); },
      contains: function (market) { return map.getBounds().hasLatLng(new N.LatLng(market.lat, market.lng)); },
      clear: function () { if (hover) hover.close(); markers.forEach(function (marker) { marker.setMap(null); }); markers = []; },
      pin: function (items, selected) {
        var market = items[0];
        var node = iconContent(items.length, selected, true);
        node.setAttribute('aria-label', items.length > 1 ? text('시장 ', 'Markets: ') + items.length : market.name);
        node.addEventListener('click', function (event) { event.stopPropagation(); if (items.length > 1) api.fit(items, true); else select(market); });
        // Let the real button generate its native keyboard click without the
        // map treating Enter/Space as a pointer event or navigation command.
        ['keydown', 'keyup'].forEach(function (type) {
          node.addEventListener(type, function (event) { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); });
        });
        if (hover && items.length === 1) hover.bind(node, market);
        var size = items.length > 1 ? 28 : 24;
        // The HTML button owns activation. Naver's pointer-only click handler
        // assumes a preceding mousedown and throws on native keyboard clicks.
        markers.push(new N.Marker({ position: new N.LatLng(market.lat, market.lng), map: map, clickable: false, title: items.length > 1 ? text('시장 ', 'Markets: ') + items.length : '', zIndex: selected ? 1000 : 10, icon: { content: node, size: new N.Size(size, size), anchor: new N.Point(size / 2, size / 2) } }));
        node.style.cursor = 'pointer';
      },
      center: function (point, zoom) { map.setCenter(new N.LatLng(point.lat, point.lng)); map.setZoom(zoom || 15, false); },
      fit: function (items, cluster) {
        var valid = items.filter(positioned);
        if (!valid.length) return;
        if (valid.length === 1) { api.center(valid[0]); return; }
        var bounds = new N.LatLngBounds();
        valid.forEach(function (point) { bounds.extend(new N.LatLng(point.lat, point.lng)); });
        map.fitBounds(bounds, { top: 32, right: 32, bottom: 32, left: 32, maxZoom: cluster ? Math.min(19, map.getZoom() + 2) : 15 });
      },
      user: function (point) { if (user) user.setMap(null); user = null; if (point) user = new N.Marker({ position: new N.LatLng(point.lat, point.lng), map: map, title: text('내 위치', 'My location'), icon: { content: '<span style="display:block;width:14px;height:14px;border:2px solid white;border-radius:50%;background:#2465aa"></span>', anchor: new N.Point(7, 7) } }); },
      resize: function () {
        // Naver writes pixel dimensions to the host. Restore its responsive CSS
        // before measuring, and never persist a hidden panel's zero-size bounds.
        host.style.width = hostWidth; host.style.height = hostHeight;
        if (host.clientWidth && host.clientHeight) map.setSize(new N.Size(host.clientWidth, host.clientHeight));
      },
      destroy: function () { api.clear(); masks.forEach(function (mask) { mask.setMap(null); }); if (user) user.setMap(null); N.Event.removeListener(idle); map.destroy(); }
    };
    return api;
  }
  app.marketMap = {
    create: async function (hostId, options) {
      options = options || {};
      var host = typeof hostId === 'string' ? document.getElementById(hostId) : hostId;
      if (!host) throw new Error('Map host not found: ' + hostId);
      var adapter;
      var markets = [];
      var selected;
      var origin;
      var viewport;
      var provider = 'none';
      var reason = 'missing-key';
      var dead = false;
      var frame;
      var switching;
      var paintedAdapter, paintedGroups = [], paintedSelected;
      var hover = app.marketMapHover ? app.marketMapHover.create(host, selectFromMap) : null;
      host.dataset.viewMarket = '';
      var contextMask = await loadContextMask();
      function status(state) {
        host.dataset.mapProvider = provider;
        host.dataset.mapFallbackReason = reason || '';
        if (provider === 'leaflet' && global.navigator.onLine === false && state === 'ready') state = 'tiles-unavailable';
        var message = provider === 'naver' ? text('네이버 지도', 'Naver Maps') : provider === 'leaflet' ? text('OpenStreetMap · 대체 지도', 'OpenStreetMap · fallback') : text('지도 연결 불가 · 목록 이용', 'Map unavailable · use the list');
        if (state === 'tiles-unavailable') message = text('배경 지도 연결 불가 · 시장 위치·목록 이용 가능', 'Map tiles unavailable · market pins and list available');
        if (options.onStatus && !dead) options.onStatus({ provider: provider, state: state, reason: reason, message: message });
      }
      function draw() {
        frame = null;
        if (!adapter || dead) return;
        var nextGroups = groups(markets, adapter.zoom(), adapter.contains, selected && selected.id);
        var selectedId = selected && selected.id;
        // SDK idle/resize events do not require replacing unchanged DOM pins.
        // Keeping them mounted preserves focus and avoids stale SDK events.
        if (adapter === paintedAdapter && selectedId === paintedSelected && nextGroups.length === paintedGroups.length && nextGroups.every(function (items, index) {
          return items.length === paintedGroups[index].length && items.every(function (market, member) { return market === paintedGroups[index][member]; });
        })) { if (hover) hover.refresh(); return; }
        var focused = document.activeElement;
        var focusedMarket = focused && host.contains(focused) && focused.dataset.mapMarket;
        adapter.clear();
        nextGroups.forEach(function (items) { adapter.pin(items, selected && items[0].id === selected.id); });
        paintedAdapter = adapter; paintedGroups = nextGroups; paintedSelected = selectedId;
        if (focusedMarket) {
          var replacement = Array.from(host.querySelectorAll('[data-map-market]')).find(function (node) { return node.dataset.mapMarket === focusedMarket; });
          if (replacement) replacement.focus({ preventScroll: true });
        }
      }
      function schedule() { if (!frame && !dead) frame = requestAnimationFrame(draw); }
      function selectFromMap(market) { if (hover) hover.close(); controller.select(market); if (options.onSelect) options.onSelect(market); }
      async function fallback(cause) {
        if (switching || dead) return switching;
        if (hover) hover.close();
        reason = cause;
        if (provider === 'leaflet' && adapter) { status('ready'); return; }
        switching = (async function () {
          var previousAdapter = adapter;
          adapter = null;
          if (previousAdapter) {
            // Authentication failure can invalidate Naver internals before cleanup.
            // Always release the host so the working fallback can replace it.
            try { previousAdapter.destroy(); } catch (error) { /* Provider already invalidated. */ }
          }
          host.replaceChildren();
          try {
            await loadLeaflet();
            if (dead) return;
            provider = 'leaflet';
            adapter = leafletAdapter(host, selectFromMap, schedule, status, contextMask, hover);
            if (origin) adapter.user(origin);
            if (viewport && viewport.items) adapter.fit(viewport.items);
            else if (viewport) adapter.center(viewport.point, viewport.zoom);
            draw(); status('ready');
          } catch (error) {
            if (dead) return;
            provider = 'none';
            host.textContent = text('지도를 연결할 수 없습니다. 시장 목록에서 선택해주세요.', 'The map is unavailable. Select a market from the list.');
            status('unavailable');
          }
        })().finally(function () { switching = null; });
        return switching;
      }
      var controller = {
        setMarkets: function (items) { if (dead) return; markets = Array.isArray(items) ? items.filter(positioned) : []; schedule(); },
        // Resize after the preview reveals the map, before restoring its centre.
        focus: function (point, zoom) { point = point || seoul; if (dead || !positioned(point)) return; viewport = { point: { lat: point.lat, lng: point.lng }, zoom: zoom || 12 }; if (adapter) { adapter.resize(); adapter.center(viewport.point, viewport.zoom); } schedule(); },
        select: function (market) { if (dead) return; if (hover) hover.close(); selected = market || null; host.dataset.viewMarket = market ? market.id : ''; if (positioned(market)) controller.focus(market, 15); schedule(); },
        fit: function (items) { if (dead) return; var valid = (Array.isArray(items) ? items : markets).filter(positioned); if (!valid.length) return; viewport = { items: valid }; if (adapter) adapter.fit(valid); },
        showUser: function (point) { if (dead) return; if (point == null) { origin = null; if (adapter) adapter.user(null); return; } if (!positioned(point)) return; origin = { lat: point.lat, lng: point.lng }; if (adapter) adapter.user(origin); controller.focus(origin, 15); },
        destroy: function () { if (dead) return; dead = true; if (frame) cancelAnimationFrame(frame); authListeners.delete(fail); global.removeEventListener('offline', offline); global.removeEventListener('resize', resize); if (observer) observer.disconnect(); if (hover) hover.destroy(); if (adapter) adapter.destroy(); host.replaceChildren(); },
        get provider() { return provider; }
      };
      var fail = function () { fallback('auth-failed'); };
      var offline = function () { if (provider === 'naver') fallback('offline'); else status('tiles-unavailable'); };
      var resize = function () { if (adapter && !dead) { adapter.resize(); schedule(); } };
      var observer = global.ResizeObserver ? new global.ResizeObserver(resize) : null;
      if (observer) observer.observe(host);
      authListeners.add(fail);
      global.addEventListener('offline', offline);
      global.addEventListener('resize', resize);
      try {
        var clientId = await config();
        if (global.navigator.onLine === false) await fallback('offline');
        else if (!clientId) await fallback('missing-key');
        else {
          await loadNaver(clientId);
          if (!switching && !authFailed) {
            provider = 'naver'; reason = null;
            adapter = naverAdapter(host, selectFromMap, schedule, contextMask, hover);
            status('ready');
          } else await fallback('auth-failed');
        }
      } catch (error) { await fallback(authFailed ? 'auth-failed' : error.message === 'config-unavailable' ? 'config-unavailable' : 'sdk-unavailable'); }
      return controller;
    }
  };
})(window);
