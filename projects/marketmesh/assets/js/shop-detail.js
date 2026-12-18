(function () {
  'use strict';
  var app = window.MM;
  var host = document.getElementById('shopDetail');
  var escape = app.dom.esc;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  app.ui.shell('market');
  var mediaListener;
  if (!app.national.ensureWebContext(document.getElementById('main'))) return;
  async function start() {
    host.setAttribute('aria-busy', 'true');
    if (mediaListener) window.removeEventListener('mm:media-language-change', mediaListener);
    try {
      var records = await app.national.load();
      var shopId = new URLSearchParams(location.search).get('s');
      var vendor = records.vendors.find(function (item) { return item.id === shopId; });
      if (!vendor && shopId) {
        await app.national.loadVendors(records);
        vendor = records.vendors.find(function (item) { return item.id === shopId; });
      }
      if (!vendor) {
        host.innerHTML = '<section class="national-empty"><h1>' + text('점포 정보를 찾을 수 없습니다', 'Shop information unavailable') + '</h1><p>' + (records.vendorsUnavailable ? text('일부 점포 자료를 불러오지 못했습니다. 새로고침해 다시 시도해주세요.', 'Some shop records failed to load. Refresh to try again.') : text('유효한 점포 링크인지 확인해주세요. 다른 점포로 대신 연결하지 않습니다.', 'Check the shop link. We will not substitute a different shop.')) + '</p><a href="index.html">' + text('점포 다시 찾기', 'Find a shop') + '</a></section>';
        host.setAttribute('aria-busy', 'false'); return;
      }
      var market = records.byId[vendor.marketId];
      if (market && app.siteViews) app.siteViews.setPageMarket(market.id);
      try { await app.national.loadVendors(records, market.id); }
      catch (error) {}
      vendor = app.marketProfiles.displayVendor(records, vendor.id) || vendor;
      var display = app.marketProfiles.localized(vendor);
      document.title = 'MarketMesh · ' + display.name + ' · ' + market.name;
      var plans = app.marketArchive.layouts(market, records);
      if (app.shopPhotography) await app.shopPhotography.load(records);
      var photo = app.shopPhotography && app.shopPhotography.get(vendor);
      var observed = app.stallObservations && app.stallObservations.get(vendor);
      host.innerHTML = '<nav class="crumbs"><a href="index.html">' + text('시장 찾기', 'Markets') + '</a><span aria-hidden="true"> / </span><a href="' + app.national.href(market) + '#marketShops">' + escape(app.marketProfiles.name(market)) + '</a></nav>' + app.marketProfiles.vendorCard(vendor, market, null, plans.length > 0, true) +
        (observed ? app.stallObservations.gallery(vendor) + app.stallObservations.prices(vendor) : photo ? '<figure class="shop-source-photo"><img src="' + escape(photo.image.url) + '" alt="' + escape(photo.image.alt) + '" width="600" height="450" loading="lazy" referrerpolicy="no-referrer"><figcaption><a href="' + escape(photo.image.source) + '" target="_blank" rel="noopener noreferrer">' + text('사진 출처: ', 'Photo: ') + escape(photo.image.credit) + '</a></figcaption></figure>' : '') +
        '<p class="national-note">' + text('공개 출처를 정리한 점포 안내입니다. 확인일은 자료를 살펴본 날짜이며 사장님의 확인, 현재 재고·가격·영업을 의미하지 않습니다.', 'This listing summarizes public sources. The check date is not merchant confirmation or a guarantee of current stock, prices or opening.') + '</p>' +
        '<section id="shopLayout" class="national-facts"></section><section class="national-stories"><h2>' + text('이 점포가 있는 시장 이야기', 'Stories from this shop’s market') + '</h2><p class="national-note">' + text('같은 시장에 연결된 자료입니다. 이 점포가 영상·기사에 등장한다는 뜻은 아닙니다.', 'Matched to this market, not a claim that this particular shop appears in the video or article.') + '</p><div id="shopVideos" class="media-grid"></div><div id="shopReading"></div></section>';
      app.marketProfiles.bindActions(records);
      if (observed) app.stallObservations.bind(host, vendor);
      if (photo && !observed) host.querySelector('.shop-source-photo img').addEventListener('error', function () { this.closest('figure').hidden = true; });
      if (plans.length) {
        host.querySelector('[data-vendor-layout]').addEventListener('click', function () { app.marketArchive.open(market, records, vendor); });
        app.marketArchive.preview(market, records, document.getElementById('shopLayout'), vendor);
      }
      function renderMedia() {
        app.marketMedia(records.posts.filter(function (item) { return item.marketId === market.id; }), document.getElementById('shopVideos'), records);
        app.marketArchive.sourceList(market, records, document.getElementById('shopReading'));
      }
      renderMedia();
      mediaListener = renderMedia;
      window.addEventListener('mm:media-language-change', mediaListener);
      host.setAttribute('aria-busy', 'false');
    } catch (error) {
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = '<section class="national-empty"><h1>' + text('점포 정보를 불러오지 못했습니다', 'Could not load shop information') + '</h1><button type="button" class="btn" id="retryShop">' + text('다시 시도', 'Try again') + '</button></section>';
      document.getElementById('retryShop').addEventListener('click', start);
    }
  }
  start();
})();
