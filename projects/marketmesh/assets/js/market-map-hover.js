(function () {
  'use strict';
  var app = window.MM, sequence = 0;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  app.marketMapHover = {
    create: function (host, select) {
      var card = document.createElement('button');
      card.type = 'button';
      card.id = 'market-map-summary-' + (++sequence);
      card.className = 'mm-map-summary';
      card.hidden = true;
      var anchor, current, timer, revision = 0;
      var escape = app.dom.esc;
      function cancelHide() { clearTimeout(timer); }
      function close() {
        cancelHide(); revision++;
        if (anchor) { anchor.removeAttribute('aria-describedby'); anchor.setAttribute('aria-expanded', 'false'); }
        card.hidden = true; anchor = null; current = null;
      }
      function later() {
        cancelHide();
        timer = setTimeout(function () {
          if (document.activeElement !== anchor && !card.contains(document.activeElement)) close();
        }, 180);
      }
      function position() {
        if (!anchor || !anchor.isConnected || !host.getClientRects().length) { close(); return; }
        var pin = anchor.getBoundingClientRect();
        var width = document.documentElement.clientWidth, height = window.innerHeight;
        if (pin.bottom < 0 || pin.top > height || pin.right < 0 || pin.left > width) { close(); return; }
        var box = card.getBoundingClientRect(), gap = 8;
        var left = Math.max(12, Math.min(width - box.width - 12, pin.left + pin.width / 2 - box.width / 2));
        var top = pin.top - box.height - gap;
        if (top < 12) top = pin.bottom + gap;
        top = Math.max(12, Math.min(height - box.height - 12, top));
        card.style.left = left + 'px'; card.style.top = top + 'px';
      }
      function show(market, element) {
        cancelHide();
        if (anchor === element && current === market && !card.hidden) return;
        close();
        anchor = element; current = market;
        var name = app.marketProfiles ? app.marketProfiles.name(market) : market.name;
        var address = market.address || market.landAddress || market.province || text('주소 정보 없음', 'Address unavailable');
        var goods = Array.isArray(market.products) ? market.products.filter(Boolean).join(' · ') : '';
        card.dataset.market = market.id;
        card.setAttribute('aria-label', name + ' · ' + text('시장 정보 보기', 'View market details'));
        card.innerHTML = '<strong class="mm-map-summary-name">' + escape(name) + '</strong>' +
          (app.publicEngagement ? app.publicEngagement.markup(market) : '') +
          '<span class="mm-map-summary-address">' + escape(address) + '</span>' +
          (app.marketProfiles ? app.marketProfiles.phone(market, false) : '') +
          (goods ? '<span class="mm-map-summary-goods">' + escape(goods) + '</span>' : '') +
          '<span class="mm-map-summary-action">' + text('시장 정보 보기', 'View market details') + '<span aria-hidden="true">→</span></span>';
        (host.closest('dialog') || document.body).appendChild(card);
        card.hidden = false;
        anchor.setAttribute('aria-describedby', card.id);
        anchor.setAttribute('aria-expanded', 'true');
        position();
        var request = revision;
        // Summary only reads public counts. Hover never records a visit.
        if (app.publicEngagement) app.publicEngagement.summary([market], card).then(function () {
          if (request === revision && !card.hidden) position();
        }).catch(function () {});
      }
      card.addEventListener('pointerenter', cancelHide);
      card.addEventListener('pointerleave', later);
      card.addEventListener('focus', cancelHide);
      card.addEventListener('blur', later);
      card.addEventListener('click', function (event) {
        event.stopPropagation();
        var market = current;
        // Restore the originating pin before opening the existing detail panel.
        // Its return-focus logic can then identify the correct marker.
        if (anchor) anchor.focus({ preventScroll: true });
        close();
        if (market) select(market);
      });
      function escapeKey(event) {
        if (event.key === 'Escape' && !card.hidden) {
          event.preventDefault(); event.stopPropagation();
          if (card.contains(document.activeElement) && anchor) anchor.focus({ preventScroll: true });
          close();
        }
      }
      function outside(event) { if (!card.hidden && !card.contains(event.target) && !(anchor && anchor.contains(event.target))) close(); }
      function scroll(event) {
        if (card.contains(event.target)) return;
        if (anchor && document.activeElement === anchor) position();
        else close();
      }
      document.addEventListener('keydown', escapeKey, true);
      document.addEventListener('pointerdown', outside, true);
      window.addEventListener('scroll', scroll, true);
      window.addEventListener('resize', close);
      return {
        bind: function (element, market) {
          element.dataset.mapMarket = market.id;
          element.dataset.market = market.id;
          element.removeAttribute('title');
          element.setAttribute('aria-expanded', 'false');
          element.addEventListener('pointerenter', function (event) { if (event.pointerType !== 'touch') show(market, element); });
          element.addEventListener('pointerleave', later);
          element.addEventListener('focus', function () { show(market, element); });
          element.addEventListener('blur', later);
        },
        close: close,
        refresh: function () { if (!card.hidden) position(); },
        destroy: function () {
          close(); card.remove();
          document.removeEventListener('keydown', escapeKey, true);
          document.removeEventListener('pointerdown', outside, true);
          window.removeEventListener('scroll', scroll, true);
          window.removeEventListener('resize', close);
        }
      };
    }
  };
})();
