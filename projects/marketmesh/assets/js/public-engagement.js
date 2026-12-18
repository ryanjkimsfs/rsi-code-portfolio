(function () {
  'use strict';
  var app = window.MM;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  var escape = app.dom.esc;
  var eye = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  function validTotals(data) {
    return data && Number.isSafeInteger(data.views) && data.views >= 0 && Number.isSafeInteger(data.likes) && data.likes >= 0;
  }
  function views(value) {
    return '<span class="market-views">' + eye + '<span>' + escape(text('조회수 ', 'Views ')) + '</span><strong>' + (Number.isSafeInteger(value) ? value.toLocaleString(app.i18n.lang) : '—') + '</strong></span>';
  }
  function totalsMarkup(data) {
    return views(data && data.views) + '<span class="market-likes">' + escape(text('좋아요 ', 'Likes ')) + '<strong>' + (data ? data.likes.toLocaleString(app.i18n.lang) : '—') + '</strong></span>';
  }
  async function request(path, body) {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 10000);
    try {
      var options = { credentials: 'same-origin', signal: controller.signal, cache: 'no-store' };
      if (body) Object.assign(options, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MarketMesh-Request': '1' }, body: JSON.stringify(body) });
      var response = await fetch(path, options);
      if (!response.ok) throw new Error('Counts unavailable');
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  if (window.addEventListener) window.addEventListener('mm:view-counts', function (event) {
    document.querySelectorAll('[data-counts]').forEach(function (node) {
      var data = event.detail && event.detail[node.dataset.counts];
      if (!validTotals(data)) return;
      node.innerHTML = totalsMarkup(data);
      node.setAttribute('aria-busy', 'false');
    });
  });
  app.publicEngagement = {
    markup: function (market) {
      return '<span class="public-summary" data-counts="' + escape(market.id) + '" aria-busy="true">' + totalsMarkup() + '</span>';
    },
    summary: async function (markets, host) {
      var requested = new Set(markets.map(function (market) { return market.id; }));
      // Capture the actual nodes so a stale response cannot repaint a new list.
      var nodes = Array.from(host.querySelectorAll('[data-counts]')).filter(function (node) { return requested.has(node.dataset.counts); });
      var ids = Array.from(new Set(nodes.map(function (node) { return node.dataset.counts; })));
      for (var offset = 0; offset < ids.length; offset += 24) {
        var batch = ids.slice(offset, offset + 24), data;
        try { data = await request('/api/engagement?ids=' + batch.map(encodeURIComponent).join(',')); }
        catch (error) { data = null; }
        nodes.filter(function (node) { return batch.includes(node.dataset.counts) && host.contains(node); }).forEach(function (node) {
          var totals = data && data.markets && data.markets[node.dataset.counts];
          node.innerHTML = validTotals(totals) ? totalsMarkup(totals) : totalsMarkup() + '<span class="counts-unavailable">' + escape(text('집계 연결 안 됨', 'Counts unavailable')) + '</span>';
          node.setAttribute('aria-busy', 'false');
        });
      }
    },
    mount: async function (market, host) {
      host.innerHTML = '<div class="public-counts"><span id="publicViews" class="market-view-total">' + views() + '</span><button type="button" id="publicLike" aria-pressed="false" disabled>' + text('좋아요 —', 'Like —') + '</button></div><p id="engagementStatus" role="status"></p>';
      var like = host.querySelector('#publicLike');
      var status = host.querySelector('#engagementStatus');
      var base = '/api/markets/' + market.id;
      var liked = false;
      var busy = false;
      var recorded = false;
      function paint(data) {
        if (!validTotals(data)) throw new Error('Invalid counts');
        liked = data.liked;
        host.querySelector('#publicViews').innerHTML = views(data.views);
        like.innerHTML = '<svg class="ui-icon" width="16" height="16" viewBox="0 0 24 24" fill="' + (liked ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg> ' + (text('좋아요 ', 'Like ')) + Number(data.likes).toLocaleString();
        like.setAttribute('aria-pressed', String(liked));
        like.disabled = false;
      }
      async function refresh() {
        if (busy) return;
        busy = true;
        try {
          // Reuse the site's cookie handshake before any market interaction.
          if (app.siteVisits) await app.siteVisits.ready;
          paint(await request(base + '/engagement'));
          status.textContent = '';
          if (!app.siteViews && !recorded && document.visibilityState === 'visible') {
            paint(await request(base + '/view', { record: true }));
            recorded = true;
          }
        }
        catch (error) { like.disabled = true; status.textContent = text('집계 서버에 연결할 수 없습니다. 추정 숫자는 표시하지 않습니다. 새로고침해주세요.', 'Counts unavailable. No estimated numbers are shown. Try refreshing.'); }
        finally { busy = false; }
      }
      like.addEventListener('click', async function () {
        if (busy) return;
        busy = true; like.disabled = true;
        try { paint(await request(base + '/like', { liked: !liked })); status.textContent = text('공개 집계에 반영되었습니다.', 'Saved publicly.'); }
        catch (error) { status.textContent = text('저장되지 않았습니다. 연결과 사이트 쿠키 설정을 확인 후 다시 시도해주세요.', 'Not saved. Check your connection and allow site cookies, then retry.'); }
        finally { busy = false; like.disabled = false; }
      });
      window.addEventListener('mm:view-counts', function (event) {
        var data = event.detail && event.detail[market.id];
        if (validTotals(data) && host.isConnected) host.querySelector('#publicViews').innerHTML = views(data.views);
      });
      await refresh();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') refresh();
      });
      window.addEventListener('focus', refresh);
    }
  };
})();
