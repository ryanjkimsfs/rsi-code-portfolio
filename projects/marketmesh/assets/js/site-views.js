(function () {
  'use strict';
  var app = window.MM;
  if (!app || !app.siteVisits || !/^https?:$/.test(location.protocol) || window.top !== window.self) return;
  var host = document.getElementById('siteViewCount');
  var visitorHost = document.getElementById('siteVisitorCount'), lastVisits = -1, reading = false;
  var storageKey = 'mm.site-view-pending', pending = new Map();
  var busy = false, timer, retries = 0, pageRecorded = false, lastTotal = -1;
  var pageMarket = null, lastClick;
  function id() { return crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), function (n) { return n.toString(16).padStart(2, '0'); }).join(''); }
  function text(ko, en) { return app.i18n.text(ko, en); }
  function save() { try { sessionStorage.setItem(storageKey, JSON.stringify(Array.from(pending.values()))); } catch (error) { /* In-memory tracking remains usable when storage is disabled. */ } }
  try {
    var saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) saved.slice(-1000).forEach(function (event) {
      if (event && /^[a-f0-9-]{32,64}$/.test(event.id) && ['page', 'click'].includes(event.kind) && (event.market == null || /^kr-[a-z0-9-]+$/.test(event.market))) pending.set(event.id, { id: event.id, kind: event.kind, market: event.market || null });
    });
  } catch (error) { /* No saved events. */ }
  var pageEvent = { id: id(), kind: 'page', market: null };
  function paint(data) {
    if (!data || !Number.isSafeInteger(data.views) || data.views < 0 || data.basis !== 'page_and_click') throw new Error('Invalid view total');
    if (host && data.views >= lastTotal) {
      lastTotal = data.views;
      host.querySelector('[data-site-views]').textContent = data.views.toLocaleString(app.i18n.lang);
      host.removeAttribute('title');
    }
    if (visitorHost) {
      if (Number.isSafeInteger(data.visits) && data.visits >= 0 && data.visitBasis === 'page_load') {
        if (data.visits >= lastVisits) {
          lastVisits = data.visits;
          visitorHost.querySelector('[data-site-total]').textContent = data.visits.toLocaleString(app.i18n.lang);
          visitorHost.removeAttribute('title');
          visitorHost.removeAttribute('aria-label');
        }
      } else visitorUnavailable();
    }
    if (data.markets) window.dispatchEvent(new CustomEvent('mm:view-counts', { detail: data.markets }));
  }
  function unavailable() {
    if (host) host.title = text('조회수를 불러올 수 없습니다.', 'View count unavailable.');
    visitorUnavailable();
  }
  function visitorUnavailable() {
    if (!visitorHost) return;
    visitorHost.title = text('방문자 수를 불러올 수 없습니다.', 'Visitor count unavailable.');
    visitorHost.setAttribute('aria-label', text('방문자수', 'Visitors') + '. ' + visitorHost.title);
  }
  async function request(events) {
    var controller = new AbortController(), timeout = setTimeout(function () { controller.abort(); }, 10000);
    try {
      var options = { credentials: 'same-origin', cache: 'no-store', signal: controller.signal };
      if (events) Object.assign(options, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-MarketMesh-Request': '1' }, body: JSON.stringify({ events: events }) });
      var response = await fetch('/api/site/views', options);
      if (!response.ok) { var error = new Error('View totals unavailable'); error.status = response.status; throw error; }
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  function schedule(delay) { clearTimeout(timer); timer = setTimeout(flush, delay == null ? 250 : delay); }
  async function refresh() {
    if ((!host && !visitorHost) || reading || busy || document.visibilityState !== 'visible') return;
    reading = true;
    try {
      if (!await app.siteVisits.ready) throw new Error('Cookie handshake unavailable');
      paint(await request());
    } catch (error) { unavailable(); }
    finally { reading = false; }
  }
  function enqueue(event) { pending.set(event.id, Object.assign({}, event)); save(); schedule(); }
  async function flush() {
    clearTimeout(timer);
    if (busy || !pending.size) return;
    busy = true;
    var batch = Array.from(pending.values()).slice(0, 20);
    try {
      if (!await app.siteVisits.ready) throw new Error('Cookie handshake unavailable');
      paint(await request(batch));
      batch.forEach(function (sent) {
        var current = pending.get(sent.id);
        // The market page may have resolved its identity while this batch was in flight.
        if (current && current.market === sent.market && current.kind === sent.kind) pending.delete(sent.id);
      });
      save(); retries = 0;
    } catch (error) {
      unavailable(); retries++;
      if (error.status === 400 || error.status === 401 || error.status === 403) {
        batch.forEach(function (event) { pending.delete(event.id); }); save();
      }
    } finally {
      busy = false;
      if (pending.size) schedule(Math.min(30000, retries ? 1000 * Math.pow(2, Math.min(retries, 5)) : 250));
    }
  }
  function opened() {
    if (!pageRecorded && document.visibilityState === 'visible') { pageRecorded = true; enqueue(pageEvent); }
  }
  app.siteViews = {
    setPageMarket: function (marketId) {
      pageMarket = marketId;
      pageEvent.market = marketId;
      // Same event ID attaches a late-resolved market without adding a second site view.
      if (pageRecorded) enqueue(pageEvent);
    }
  };
  var features = 'a,button,input,select,textarea,summary,[role="button"],[role="tab"],#homeMarketMap,#leafletMap,[data-map-provider]';
  function interacted(event) {
    if (!event.isTrusted || document.visibilityState !== 'visible' || !(event.target instanceof Element)) return;
    var target = event.target;
    if (event.type === 'click' && !target.closest(features)) return;
    if (event.type === 'change' && !target.matches('select,input[type="checkbox"],input[type="radio"]')) return;
    if (event.type !== 'click' && lastClick && performance.now() - lastClick.time < 150 && (lastClick.target === target || (event.type === 'submit' && target.contains(lastClick.target)))) return;
    if (event.type === 'click') lastClick = { target: target, time: performance.now() };
    var row = target.closest('[data-market],[data-nearby-market],[data-content-market]');
    var context = target.closest('[data-view-market]');
    var before = context && context.dataset.viewMarket;
    var initialMarket = row && (row.dataset.market || row.dataset.nearbyMarket || row.dataset.contentMarket);
    // The provider's marker handler can resolve the market after capture.
    var tracked = { id: id(), kind: 'click', market: initialMarket || before || pageMarket || null };
    // Persist before a link's default navigation can unload this document.
    enqueue(tracked);
    setTimeout(function () {
      var market = initialMarket || context && context.dataset.viewMarket || before || pageMarket;
      if ((market || null) !== tracked.market) enqueue({ id: tracked.id, kind: 'click', market: market || null });
    }, 0);
  }
  document.addEventListener('click', interacted, true);
  document.addEventListener('change', interacted, true);
  document.addEventListener('submit', interacted, true);
  document.addEventListener('visibilitychange', opened);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pagehide', function () { save(); flush(); });
  window.addEventListener('pageshow', function (event) { if (event.persisted) { pageEvent = { id: id(), kind: 'page', market: pageMarket }; pageRecorded = false; opened(); } });
  window.addEventListener('online', function () { retries = 0; flush(); });
  app.siteVisits.ready.then(function () { refresh(); flush(); });
  if (host || visitorHost) setInterval(refresh, 10000);
  opened();
})();
