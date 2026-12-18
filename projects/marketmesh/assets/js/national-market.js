(function () {
  'use strict';
  var app = window.MM;
  var escape = app.dom.esc;
  var host = document.getElementById('nationalDetail');
  app.ui.shell('home');
  if (!app.national.ensureWebContext(document.getElementById('main'))) return;
  document.querySelectorAll('[data-ko][data-en]').forEach(function (node) { node.textContent = text(node.dataset.ko, node.dataset.en); });
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function row(label, value) { return '<div><dt>' + label + '</dt><dd>' + escape(value == null || value === '' ? text('출처에 정보 없음', 'Not provided by source') : String(value)) + '</dd></div>'; }
  function yesNo(value) { return value == null ? null : value ? text('있음', 'Available') : text('없음', 'Not available'); }
  async function start() {
    try {
      var records = await app.national.load();
      var market = records.byId[new URLSearchParams(location.search).get('m')];
      if (!market) {
        host.innerHTML = '<div class="national-empty"><h1>' + text('시장을 찾을 수 없습니다', 'Market not found') + '</h1><a class="btn" href="map.html?scope=all">' + text('전국 시장 보기', 'Browse all markets') + '</a></div>';
        host.setAttribute('aria-busy', 'false'); return;
      }
      var mediaRequest = app.national.loadMarketMedia ? app.national.loadMarketMedia(records, market.id).catch(function () {}) : null;
      try { await app.national.loadVendors(records, market.id); }
      catch (error) { /* Existing market and curated shops remain usable; coverage shows the failure. */ }
      if (mediaRequest) await mediaRequest;
      document.title = 'MarketMesh · ' + market.name;
      document.getElementById('marketCrumb').textContent = market.name;
      document.getElementById('marketCrumb').insertAdjacentHTML('beforebegin', '<a class="region-tag" data-tone="' + app.national.regionTone(market.province) + '" href="index.html?province=' + encodeURIComponent(market.province) + '">' + escape(app.national.regionShort(market.province)) + '</a><span aria-hidden="true"> / </span>' + (market.district ? '<span>' + escape(market.district) + '</span><span aria-hidden="true"> / </span>' : ''));
      var route = 'https://map.naver.com/p/search/' + encodeURIComponent(market.name + ' ' + (market.address || ''));
      if (app.siteViews) app.siteViews.setPageMarket(market.id);
      var website = app.national.safeLink(market.websitePreview && market.websitePreview.url || market.website);
      var posts = records.posts.filter(function (post) { return post.marketId === market.id; });
      var photo = ['namdaemun', 'gwangjang'].includes(market.legacyId) ? app.img.marketFigure(app.data.marketById[market.legacyId]) : '';
      host.innerHTML = '<header class="national-market-head" data-tone="' + app.national.regionTone(market.province) + '"><h1>' + escape(app.marketProfiles.name(market)) + '</h1><p class="national-address">' + escape(market.address || market.landAddress || '') + '</p>' + app.marketProfiles.phone(market, true) + '<div class="national-actions"><a class="btn btn--primary" href="#marketShops">' + text('점포·상품 살펴보기', 'Explore shops & products') + '</a><a class="btn" href="' + route + '" target="_blank" rel="noopener noreferrer">' + text('네이버 지도 ↗', 'Naver Map ↗') + '</a>' + '<button class="btn" type="button" id="shareMarket">' + text('링크 복사', 'Copy link') + '</button></div><p id="shareStatus" role="status"></p></header>' +
        '<section id="marketEngagement" aria-label="' + text('공개 조회·좋아요', 'Public engagement') + '"></section><nav class="market-jump" aria-label="' + text('시장 페이지 메뉴', 'Market sections') + '"><a href="#marketShops">' + text('시장 내 가게들', 'Shops & products') + '</a><a href="#marketLayout">' + text('안내도', 'Layout') + '</a><a href="#marketFacts">' + text('시장정보', 'Visitor information') + '</a><a href="#marketVideos">' + text('시장 영상', 'Videos') + '</a><a href="#marketReading">' + text('기사·방문기', 'Stories & visits') + '</a>' + (photo ? '<a href="#marketPhotos">' + text('시장 사진', 'Photos') + '</a>' : '') + '</nav>' +
        '<section id="marketShops" class="national-facts"></section><section id="marketLayout" class="national-facts"></section>' +
        '<section id="marketFacts" class="national-facts"><h2>' + text('방문 전 확인하세요', 'Before you visit') + '</h2><dl>' + row(text('시장유형', 'Market type'), market.type) + row(text('개설주기', 'Market days'), market.schedule) + row(text('취급품목', 'Goods listed'), market.products.join(' · ')) + row(text('원자료 점포 수', 'Stalls in source'), market.stallCount == null ? null : market.stallCount.toLocaleString()) + row(text('개설연도', 'Opened'), market.since) + row(text('주차장', 'Parking'), yesNo(market.parking)) + row(text('공중화장실', 'Public toilets'), yesNo(market.toilets)) + row(text('사용가능상품권', 'Vouchers'), market.vouchers) + '</dl><p class="national-note">' + text('개설주기·점포 수는 원자료 기준이며 현재 영업을 보장하지 않습니다. 위 점포 목록의 등록 수와 다를 수 있습니다.', 'Market days and stall totals come from the cited record, not a live register. The shop directory above may contain fewer listings.') + '</p>' + (website ? '<a class="national-source-link" href="' + escape(website) + '" target="_blank" rel="noopener noreferrer">' + text('시장 홈페이지 ↗', 'Market website ↗') + '</a>' : '') + app.marketProfiles.officialSocial(market, records) + '</section>' +
        app.marketProfiles.history(market) + '<section id="marketVideos" class="national-stories"><div class="national-section-heading"><h2>' + text('영상으로 만나는 시장', 'See the market') + '</h2><span></span></div><p class="national-note">' + text('선택한 언어의 원작자 영상입니다. 실시간 영상이 아니며 가격·영업 정보는 달라질 수 있습니다. 재생 제한 시 원본 링크를 이용하세요.', 'Original creators’ videos in your selected language. These are not live; prices and opening may have changed. Use the original link if playback is restricted.') + '</p><div id="marketMedia" class="media-grid"></div></section><section id="marketReading"></section>' +
        (photo ? '<section id="marketPhotos" class="national-facts market-gallery"><h2>' + text('시장 사진', 'Market photographs') + '</h2>' + photo + '</section>' : '') +
        '<aside class="national-provenance"><h2>' + text('정보의 출처', 'Sources, not guesses') + '</h2><p>' + escape(market.provider) + (market.asOf ? ' · ' + text('데이터 기준 ', 'Data as of ') + escape(market.asOf) : '') + '</p><a href="' + escape(app.national.safeLink(market.source)) + '" target="_blank" rel="noopener noreferrer">' + text('원자료 확인 ↗', 'View original source ↗') + '</a>' + (app.national.safeLink(market.addressSource) ? ' · <a href="' + escape(market.addressSource) + '" target="_blank" rel="noopener noreferrer">' + text('주소 출처 ↗', 'Address source ↗') + '</a>' : '') + '<p class="national-note">' + text('주소는 원자료 표기를 유지하며 과거 행정명·원자료 오탈자가 포함될 수 있습니다. 방문 전 현재 정보를 확인해주세요.', 'Source addresses may include historical names or typos. Confirm current details before travelling.') + '</p><a href="docs/market-data.html">' + text('제공 범위·집계 기준', 'Coverage & counting policy') + '</a></aside>';
      app.marketProfiles.mountShops(market, records, document.getElementById('marketShops'));
      app.marketProfiles.bindActions(records);
      app.marketArchive.mount(market, records, document.getElementById('marketLayout'));
      function renderMedia() {
        app.marketMedia(posts, document.getElementById('marketMedia'), records);
        document.querySelector('#marketVideos .national-section-heading > span').textContent = 'YouTube · ' + posts.filter(app.mediaLocale.matches).length + ' · ' + app.mediaLocale.name();
        app.marketArchive.sourceList(market, records, document.getElementById('marketReading'));
      }
      window.addEventListener('mm:media-language-change', renderMedia);
      renderMedia();
      app.publicEngagement.mount(market, document.getElementById('marketEngagement'));
      host.setAttribute('aria-busy', 'false');
      document.getElementById('shareMarket').addEventListener('click', async function () {
        var message = document.getElementById('shareStatus');
        try { await navigator.clipboard.writeText(new URL(app.national.href(market), location.href).href); message.textContent = text('링크를 복사했습니다.', 'Link copied.'); }
        catch (error) { message.textContent = text('브라우저 주소창의 링크를 복사해 공유해주세요.', 'Copy the browser address to share this market.'); }
      });
    } catch (error) {
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = '<div class="national-empty"><h1>' + text('시장 정보를 불러오지 못했습니다', 'Market information unavailable') + '</h1><button type="button" class="btn" id="retryMarket">' + text('다시 시도', 'Try again') + '</button></div>';
      document.getElementById('retryMarket').addEventListener('click', start);
    }
  }
  start();
})();
