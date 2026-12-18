(function () {
  'use strict';
  var app = window.MM;
  var esc = app.dom.esc;
  function text(ko, en) { return app.i18n.text(ko, en); }

  // Both discovery pages share the same detail panel and keep their map alive.
  function create(options) {
    var panel = document.getElementById('discoveryPreview');
    var content = document.getElementById('previewContent');
    var surface = document.getElementById('discoveryMapSurface');
    var back = document.getElementById('backToMap');
    var version = 0, returnFocus, searchScroll = 0;
    // Content is replaced on every open, so announcements use a region that outlives it.
    var status = document.createElement('p');
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    panel.append(status);
    function releaseMedia() {
      if (!app.marketMedia) return;
      content.querySelectorAll('[data-preview-media-rail]').forEach(function (rail) {
        app.marketMedia.release(rail);
        if (app.mediaRail) app.mediaRail.release(rail);
      });
    }
    function mountMedia(records, market) {
      if (!app.marketMedia || !app.marketArchive.sourceList) return;
      content.insertAdjacentHTML('beforeend', '<div class="preview-market-media" data-view-market="' + esc(market.id) + '"><section class="preview-videos" aria-labelledby="previewMediaTitle"><h2 id="previewMediaTitle" tabindex="-1">' + text('영상으로 만나는 시장', 'Explore markets through video') + '</h2><section class="preview-video-group" aria-labelledby="previewFeaturedTitle"><h3 id="previewFeaturedTitle">' + text('유명인과 크리에이터의 시장 방문', 'Celebrity and creator market visits') + '</h3><div class="preview-featured-videos media-grid" data-preview-media-rail></div></section><section class="preview-video-group" aria-labelledby="previewOtherTitle"><h3 id="previewOtherTitle">' + text('기타 시장 영상', 'Other market videos') + '</h3><div class="preview-other-videos media-grid" data-preview-media-rail></div></section></section><section class="preview-reading"></section></div>');
      var media = content.querySelector('.preview-market-media');
      var videos = (records.posts || []).filter(function (post) { return post.marketId === market.id && post.platform === 'youtube'; });
      var selected = app.marketMedia.videoSelection(videos, records, true);
      [
        { posts: selected.posts.slice(0, selected.featuredCount), host: '.preview-featured-videos', title: '#previewFeaturedTitle' },
        { posts: selected.posts.slice(selected.featuredCount), host: '.preview-other-videos', title: '#previewOtherTitle' }
      ].forEach(function (group) {
        app.marketMedia.preview(media.querySelector(group.host), group.posts.map(function (post) { return app.marketMedia.card(post, records, { headingLevel: 4 }); }), media.querySelector(group.title).textContent, text('이 지역과 선택한 언어에 맞는 영상이 아직 없습니다.', 'No videos match this area and language yet.'), { initialCount: 10 });
      });
      app.marketArchive.sourceList(market, records, media.querySelector('.preview-reading'));
      ['.archive-social', '.archive-links'].forEach(function (selector) {
        var rail = media.querySelector(selector);
        if (rail) rail.setAttribute('data-preview-media-rail', '');
      });
      var actions = content.querySelector('.market-site-actions') || content.querySelector('.preview-page-link');
      if (actions) {
        actions.insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-preview-media-jump aria-controls="previewMediaTitle">' + text('영상·SNS·기사 보기', 'Videos, social posts & articles') + '</button>');
        actions.querySelector('[data-preview-media-jump]').addEventListener('click', function () {
          media.scrollIntoView({ block: 'start', behavior: 'instant' });
          media.querySelector('#previewMediaTitle').focus({ preventScroll: true });
        });
      }
    }
    function close(restoreFocus) {
      var wasOpen = !panel.hidden;
      version++;
      panel.hidden = true;
      document.body.setAttribute('data-market-detail', 'closed');
      panel.setAttribute('data-view-market', '');
      surface.hidden = false;
      releaseMedia();
      content.replaceChildren();
      content.setAttribute('aria-busy', 'false');
      status.textContent = '';
      if (wasOpen && options.onClose) options.onClose(restoreFocus === true);
      if (wasOpen && restoreFocus && window.scrollTo) window.scrollTo({ top: searchScroll, behavior: 'instant' });
      if (!restoreFocus || !returnFocus) return;
      // A re-rendered result list replaces the trigger; focus its current equivalent instead.
      var data = returnFocus.dataset || {};
      var target = returnFocus.isConnected ? returnFocus : (data.market || data.nearbyMarket) && Array.from(document.querySelectorAll('[aria-controls="discoveryPreview"]')).find(function (item) { return item.dataset.market === data.market && item.dataset.vendor === data.vendor && item.dataset.nearbyMarket === data.nearbyMarket; });
      if (target) target.focus({ preventScroll: true });
    }
    back.addEventListener('click', function () { close(true); });
    panel.addEventListener('keydown', function (event) { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close(true); } });
    async function open(records, market, vendorId, search, view) {
      var request = ++version;
      var active = document.activeElement;
      if (panel.hidden) searchScroll = window.scrollY || 0;
      // Shop/breadcrumb buttons inside the panel are navigation, not a new trigger.
      var inside = !panel.hidden && active !== back && panel.contains(active);
      if (panel.hidden || (!panel.contains(active) && active !== document.body)) returnFocus = active;
      panel.hidden = false;
      document.body.setAttribute('data-market-detail', 'open');
      panel.setAttribute('data-view-market', market.id);
      surface.hidden = true;
      content.scrollTop = 0;
      content.setAttribute('aria-busy', 'true');
      releaseMedia();
      content.innerHTML = '<p class="preview-status">' + text('상세 정보를 불러오는 중…', 'Loading details…') + '</p>';
      status.textContent = text('상세 정보를 불러오는 중…', 'Loading details…');
      back.focus({ preventScroll: true });
      // Market details replace the search workspace at every screen width.
      panel.scrollIntoView({ block: 'start', behavior: 'instant' });
      // A market selection opens its site directly in the map's existing panel.
      // Shop data is fetched only when needed for the native information view.
      var mediaRequest = !vendorId && app.national.loadMarketMedia ? app.national.loadMarketMedia(records, market.id).catch(function () {}) : null;
      if (!vendorId && !(view && view.information) && app.marketSites && app.marketSites.get(market)) {
        if (mediaRequest) await mediaRequest;
        if (request !== version) return;
        try { render(records, market, undefined, false, inside, search, view); }
        finally { if (request === version) content.setAttribute('aria-busy', 'false'); }
        return;
      }
      var loadFailed = false;
      try { if (app.national.loadVendors) await app.national.loadVendors(records, market.id); }
      catch (error) { loadFailed = true; }
      if (mediaRequest) await mediaRequest;
      if (request !== version) return;
      try { render(records, market, vendorId, loadFailed, inside, search, view); } finally { if (request === version) content.setAttribute('aria-busy', 'false'); }
    }
    function render(records, market, vendorId, loadFailed, inside, search, view) {
      var embeddedSite = app.marketSites && app.marketSites.get(market);
      if (!vendorId && embeddedSite && !(view && view.information)) {
        content.innerHTML = '<div id="previewMarketSite"></div>';
        status.textContent = app.marketProfiles.name(market);
        var siteHost = content.querySelector('#previewMarketSite');
        app.marketSites.mount(siteHost, market, {
          records: records,
          informationLabel: search && (search.query || search.category) ? text('검색에 맞는 점포', 'Matching shops') : undefined,
          onInformation: function (notice) { open(records, market, undefined, search, { information: true, notice: notice }); }
        });
        // A blocked HTTP source may synchronously switch to native information.
        if (content.querySelector('#previewMarketSite') === siteHost) mountMedia(records, market);
        return;
      }
      var vendors = app.marketProfiles.listVendors ? app.marketProfiles.listVendors(records, market.id) : records.vendors.filter(function (item) { return item.marketId === market.id; });
      var vendor = vendors.find(function (item) { return item.id === vendorId || item.groupedVendorIds && item.groupedVendorIds.includes(vendorId); });
      var searching = search && (search.query || search.category);
      // Use the same source-backed product matching as discovery, after this
      // market's shop records load. Distances belong to the market results.
      var matching = searching ? app.nearbyMarkets.select({ markets: [market], byId: records.byId, vendors: vendors, content: [], posts: [] }, { query: search.query, category: search.category, mode: 'all' }).vendors.map(function (entry) { return entry.vendor; }) : vendors;
      if (app.stallObservations) matching = matching.slice().sort(function (left, right) { return Number(!!app.stallObservations.get(right)) - Number(!!app.stallObservations.get(left)); });
      var plans = app.marketArchive.layouts(market, records);
      var href = vendor ? app.marketProfiles.shopHref(vendor) : app.national.href(market);
      var label = vendor ? text('점포 페이지 열기', 'Open shop page') : text('시장 페이지 열기', 'Open market page');
      var pageLink = '<a class="btn btn--primary" href="' + esc(href) + '">' + label + '</a>';
      var photo = vendor && app.shopPhotography && app.shopPhotography.get(vendor);
      var observed = vendor && app.stallObservations && app.stallObservations.get(vendor);
      var photoHTML = photo && !observed ? '<figure class="preview-shop-photo"><img src="' + esc(photo.image.url) + '" alt="' + esc(photo.image.alt) + '" width="600" height="450" referrerpolicy="no-referrer"><figcaption><a href="' + esc(photo.image.source) + '" target="_blank" rel="noopener noreferrer">' + text('사진 출처: ', 'Photo: ') + esc(photo.image.credit) + '</a></figcaption></figure>' : '';
      if (vendor) {
        content.innerHTML = '<nav class="preview-breadcrumb" aria-label="' + text('현재 위치', 'Breadcrumb') + '"><button type="button" data-preview-market>' + esc(app.marketProfiles.name(market)) + '</button><span aria-hidden="true">/</span><span>' + text('점포', 'Shop') + '</span></nav>' + photoHTML + app.marketProfiles.vendorCard(vendor, market, null, plans.length > 0, true).replace('<h1>', '<h1 id="previewTitle" tabindex="-1">') + (observed ? app.stallObservations.gallery(vendor) + app.stallObservations.prices(vendor) : '') + '<div class="preview-page-link">' + pageLink + '</div>';
        if (observed) app.stallObservations.bind(content, vendor);
        content.querySelector('[data-preview-market]').addEventListener('click', function () { open(records, market, undefined, search, { information: true }); });
      } else {
        content.innerHTML = '<h1 id="previewTitle" tabindex="-1">' + esc(app.marketProfiles.name(market)) + '</h1>' + (app.publicEngagement ? app.publicEngagement.markup(market) : '') + '<p class="preview-address">' + esc(market.address || market.landAddress || market.province) + '</p>' + app.marketProfiles.phone(market, true) + '<div id="previewMarketPhotos" hidden></div><p class="preview-goods">' + esc((market.products || []).join(' · ')) + '</p><div class="preview-page-link">' + pageLink + '<a class="btn" target="_blank" rel="noopener noreferrer" href="https://map.naver.com/p/search/' + encodeURIComponent(market.name + ' ' + (market.address || '')) + '">' + text('길찾기', 'Directions') + '</a></div>' + app.marketProfiles.history(market) + '<h3>' + (searching ? text('검색에 맞는 점포', 'Matching shops') : text('시장 내 가게들', 'Shops in this market')) + '</h3>' + (matching.length ? '<div class="preview-shop-list">' + matching.slice(0, 8).map(function (item) { var display = app.marketProfiles.localized(item); return '<button type="button" data-preview-vendor="' + esc(item.id) + '"><strong>' + esc(display.name) + '</strong>' + app.marketProfiles.phone(item, false) + '<span>' + esc(display.products.join(' · ')) + '</span></button>'; }).join('') + '</div>' : '<p class="national-note">' + (searching && vendors.length ? text('이 검색어에 맞는 점포 정보가 아직 없습니다.', 'No recorded shops match this search yet.') : text('등록된 가게 정보가 아직 없습니다.', 'No shop listings are available yet.')) + '</p>') + (vendors.length ? '<a class="preview-all-shops" href="' + esc(href) + '#marketShops">' + text('가게 전체 보기', 'View all shops') + ' · ' + vendors.length.toLocaleString() + '</a>' : '');
        if (app.marketPhotos) app.marketPhotos.mount(document.getElementById('previewMarketPhotos'), market, records);
        if (app.publicEngagement) app.publicEngagement.summary([market], content);
        content.querySelectorAll('[data-preview-vendor]').forEach(function (button) { button.addEventListener('click', function () { open(records, market, button.dataset.previewVendor, search); }); });
      }
      if (!vendor && embeddedSite) {
        content.querySelector('.preview-page-link').insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-preview-website>' + app.marketSites.title() + '</button>');
        content.querySelector('[data-preview-website]').addEventListener('click', function () { open(records, market, undefined, search); });
      }
      if (view && view.notice) content.insertAdjacentHTML('afterbegin', '<p class="preview-status">' + esc(view.notice) + '</p>');
      if (!vendor) content.querySelector('.preview-page-link').insertAdjacentHTML('afterend', app.marketProfiles.officialSocial(market, records));
      var failure = text('추가 점포 자료를 불러오지 못했습니다.', 'Additional shop records could not load.');
      if (loadFailed) content.insertAdjacentHTML('beforeend', '<p class="preview-status">' + failure + '</p>');
      if (plans.length) {
        content.insertAdjacentHTML('beforeend', '<details class="preview-layout"><summary>' + text('시장 안내도 보기', 'View market layout') + '</summary><div id="previewLayout"></div></details>');
        var mounted = false;
        // toggle fires asynchronously: mount only into this preview's own, still-attached layout.
        content.querySelector('.preview-layout').addEventListener('toggle', function () { if (this.open && !mounted && this.isConnected) { mounted = true; app.marketArchive.preview(market, records, this.querySelector('#previewLayout'), vendor); } });
      }
      content.querySelectorAll('[data-vendor-layout]').forEach(function (button) { button.addEventListener('click', function () { app.marketArchive.open(market, records, vendor); }); });
      content.querySelectorAll('.preview-shop-photo img').forEach(function (image) { image.addEventListener('error', function () { image.closest('figure').hidden = true; }); });
      if (!vendor) mountMedia(records, market);
      var title = content.querySelector('#previewTitle');
      status.textContent = (title ? title.textContent + ' · ' : '') + (loadFailed ? failure : text('상세 정보를 불러왔습니다.', 'Details loaded.'));
      // Initial open keeps Back focused (first control, Escape/Back one key away); in-panel
      // navigation destroyed the activated button, so land on the new heading instead.
      if (inside && title && (document.activeElement === back || document.activeElement === document.body)) title.focus();
    }
    return { open: open, close: close };
  }
  app.discoveryPreview = { create: create };
})();
