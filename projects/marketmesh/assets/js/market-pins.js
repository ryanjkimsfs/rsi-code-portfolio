(function () {
  'use strict';
  var app = window.MM;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function artwork() {
    return '<svg viewBox="0 0 48 52" fill="none" aria-hidden="true"><path d="M24 49 17 42H11a6 6 0 0 1-6-6V14a7 7 0 0 1 7-7h24a7 7 0 0 1 7 7v22a6 6 0 0 1-6 6h-6Z" fill="#fffaf0" stroke="currentColor" stroke-width="2.5"/><path d="M12 13h24l3 9H9Z" fill="currentColor"/><path d="m17 13-1 9m8-9v9m7-9 1 9" stroke="#fffaf0" stroke-width="4"/><path d="M12 24v12h24V24" stroke="currentColor" stroke-width="2"/><path d="M20 36V26h8v10" fill="#ecd8a5" stroke="currentColor" stroke-width="2"/></svg>';
  }
  function icon(selected, count) {
    return L.divIcon({ className: 'market-pin' + (selected ? ' is-selected' : '') + (count ? ' market-pin--group' : ''), html: artwork() + (count ? '<span>' + count + '</span>' : ''), iconSize: [44, 48], iconAnchor: [22, 45], tooltipAnchor: [0, -38] });
  }
  function layer(map, choose) {
    var group = L.layerGroup().addTo(map);
    var markets = [], active;
    function draw() {
      var focused = document.activeElement && document.activeElement.getAttribute('data-market-pin');
      group.clearLayers();
      var cells = new Map();
      markets.filter(app.national.positioned).forEach(function (market) {
        var point = map.project([market.lat, market.lng], map.getZoom());
        var cell = market.id === active || map.getZoom() >= 15 ? market.id : Math.floor(point.x / 48) + ':' + Math.floor(point.y / 48);
        if (!cells.has(cell)) cells.set(cell, []);
        cells.get(cell).push(market);
      });
      cells.forEach(function (members) {
        var first = members[0];
        var grouped = members.length > 1;
        var center = grouped ? L.latLngBounds(members.map(function (market) { return [market.lat, market.lng]; })).getCenter() : [first.lat, first.lng];
        var label = grouped ? members.length + (text('개 시장 · 확대해서 보기', ' markets · zoom in')) : first.name;
        var marker = L.marker(center, { icon: icon(first.id === active, grouped ? members.length : null), title: label, alt: label, keyboard: true, riseOnHover: true, zIndexOffset: first.id === active ? 500 : 0 }).bindTooltip(app.dom.esc(label), { direction: 'top' }).on('click', function () {
          if (grouped) map.fitBounds(members.map(function (market) { return [market.lat, market.lng]; }), { padding: [60, 60], maxZoom: map.getZoom() + 2, animate: false });
          else choose(first);
        }).addTo(group);
        marker.getElement().setAttribute('aria-label', label);
        marker.getElement().setAttribute('data-market-pin', first.id);
        marker.getElement().addEventListener('keydown', function (event) {
          if (!['Enter', ' '].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation(); marker.fire('click');
        });
        if (focused === first.id) marker.getElement().focus({ preventScroll: true });
      });
    }
    map.on('zoomend', draw);
    return { set: function (next, selected) { markets = next; active = selected; draw(); }, select: function (id) { active = id; draw(); } };
  }
  app.marketPins = { icon: icon, layer: layer, artwork: artwork };
})();
