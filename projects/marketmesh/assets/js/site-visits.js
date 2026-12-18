(function () {
  'use strict';
  var app = window.MM;
  if (!app || !/^https?:$/.test(location.protocol)) return;
  var recordStarted = false, busy = false, reading = null, cookieReady = false;
  function validate(data) {
    if (!data || !Number.isSafeInteger(data.visitors) || data.visitors < 0 || data.basis !== 'browser' || !/^\d{4}-\d{2}-\d{2}$/.test(data.since)) throw new Error('Invalid visitor totals');
  }
  async function request(record) {
    var controller = new AbortController(), timer = setTimeout(function () { controller.abort(); }, 10000);
    try {
      var options = { credentials: 'same-origin', cache: 'no-store', signal: controller.signal };
      if (record) Object.assign(options, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MarketMesh-Request': '1' }, body: JSON.stringify({ record: true }) });
      var response = await fetch('/api/site/visitors', options);
      if (!response.ok) throw new Error('Visitor totals unavailable');
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  async function record() {
    if (recordStarted || busy || document.visibilityState !== 'visible') return;
    recordStarted = true;
    busy = true;
    // Keep unique-browser history internally. The public counter is now rendered
    // by site-views.js from actual page-load events, including reloads.
    try { validate(await request(true)); }
    catch (error) { /* A failed unique-browser record does not block page events. */ }
    finally { busy = false; }
  }
  // GET establishes the existing signed first-party cookie but never counts a visit.
  // Market engagement waits on this promise so both features share one identity.
  app.siteVisits = {};
  function refresh() {
    if (cookieReady) { record(); return; }
    if (reading || busy) return;
    reading = request(false).then(function (data) {
      validate(data); cookieReady = true; return true;
    }).catch(function () { return false; });
    // Retry a failed handshake, but never invalidate an established cookie when
    // a later totals read fails: views keep using the successful ready promise.
    if (!cookieReady) app.siteVisits.ready = reading;
    reading.then(function (ok) {
      reading = null;
      // At most one recording attempt per page; subsequent refreshes only read.
      if (ok) record();
    });
  }
  refresh();
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  setInterval(function () {
    if (!cookieReady && document.visibilityState === 'visible') refresh();
  }, 10000);
})();
