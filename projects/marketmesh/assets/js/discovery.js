(function () {
  'use strict';
  var market = window.MM;
  var english = market.i18n.lang === 'en';
  var escape = market.dom.esc;
  document.querySelectorAll('[data-ko][data-en]').forEach(function (element) {
    element.textContent = element.getAttribute(english ? 'data-en' : 'data-ko');
  });
  document.getElementById('welcomeQuery').placeholder = english ? 'What are you looking for today?' : '오늘 무엇을 찾으세요?';
  var categories = market.data.categories.filter(function (category) {
    return market.data.products.some(function (product) { return product.cat === category.id; });
  });
  document.getElementById('discoveryCategories').innerHTML = categories.map(function (category) {
    return '<a class="discovery-category" href="' + market.url.search(market.pick(category)) + '"><span aria-hidden="true">' + escape(category.emoji) + '</span><span>' + escape(market.pick(category)) + '</span></a>';
  }).join('');
  function paintMarkets(location) {
    document.getElementById('discoveryMarkets').innerHTML = market.geo.marketsByDistance(location).slice(0, 3).map(function (entry) {
      var place = entry.market;
      return '<article class="discovery-card"><a href="' + market.url.market(place.id) + '"><img loading="lazy" src="assets/img/stalls/thumb/' + escape(place.hero) + '.jpg" alt="' + escape(market.pick(place)) + '">' +
        (entry.km == null ? '' : '<span class="discovery-distance">' + escape(market.fmt.dist(entry.km)) + '</span>') + '</a><div class="discovery-card-body"><h3><a href="' + market.url.market(place.id) + '">' + escape(market.pick(place)) + '</a></h3><p>' + escape(market.pick(place.addr)) + '</p><div class="discovery-card-links"><a href="' + market.url.market(place.id) + '">' + (english ? 'Explore stalls' : '점포 둘러보기') + '</a><a href="map.html?m=' + encodeURIComponent(place.id) + '&tab=floor">' + (english ? 'Stall layout' : '점포 배치도') + '</a></div></div></article>';
    }).join('');
  }
  paintMarkets(null);
  document.getElementById('welcomeLocate').addEventListener('click', function () {
    var button = this;
    var status = document.getElementById('nearbyStatus');
    button.disabled = true;
    status.textContent = english ? 'Finding markets near you…' : '가까운 시장을 찾고 있어요…';
    market.geo.locate(function (location, error) {
      button.disabled = false;
      if (error) {
        status.textContent = english ? 'Location is unavailable. You can still search or explore the map.' : '위치를 확인할 수 없어요. 검색하거나 지도에서 시장을 선택해주세요.';
        return;
      }
      paintMarkets(location);
      document.getElementById('discoveryTitle').textContent = english ? 'Your nearest markets' : '지금 가까운 시장';
      status.textContent = english ? 'Markets are sorted by distance below.' : '아래 시장을 가까운 순서로 정렬했어요.';
    });
  });
})();
