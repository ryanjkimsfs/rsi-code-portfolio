(function () {
  'use strict';
  var app = window.MM;
  var escape = app.dom.esc;
  var english = app.i18n.lang === 'en';
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : english ? en : ko; }
  function layouts(market, records) { return records.archive.layouts.filter(function (item) { return item.marketId === market.id; }); }

  function planText(plan, field) {
    return plan.translations && plan.translations[app.i18n.lang] && plan.translations[app.i18n.lang][field] || plan[field] || '';
  }
  function planViewer(plans, host, selectedPlan) {
    host.innerHTML = '<label class="archive-plan-label">' + text('공개 안내도 선택', 'Choose a published plan') + '<select class="archive-plan-select">' + plans.map(function (plan, index) { return '<option value="' + index + '">' + escape(planText(plan, 'title')) + '</option>'; }).join('') + '</select></label><p class="archive-plan-meta national-note"></p><div class="archive-zoom"><button type="button" class="btn" data-zoom="out" aria-label="Zoom out / 축소">−</button><output aria-live="polite">100%</output><button type="button" class="btn" data-zoom="in" aria-label="Zoom in / 확대">+</button><button type="button" class="btn" data-zoom="reset">' + text('맞춤', 'Fit') + '</button></div><div class="archive-image-stage" tabindex="0" role="region" aria-label="Layout image; scroll to pan / 안내도 확대 후 스크롤"></div><p class="archive-image-status national-note" role="status"></p><div class="archive-plan-links"></div>';
    var scale = 100, image;
    var select = host.querySelector('select');
    if (Number.isInteger(selectedPlan) && plans[selectedPlan]) select.value = String(selectedPlan);
    var stage = host.querySelector('.archive-image-stage');
    var controls = host.querySelector('.archive-zoom');
    var status = host.querySelector('.archive-image-status');
    function zoom() {
      if (image) image.style.width = scale + '%';
      host.querySelector('output').textContent = scale + '%';
      host.querySelector('[data-zoom="out"]').disabled = scale <= 100;
      host.querySelector('[data-zoom="in"]').disabled = scale >= 400;
    }
    function changePlan() {
      var plan = plans[Number(select.value)];
      var imageURL = app.national.safeLink(plan.image);
      var inline = plan.display !== 'external' && imageURL;
      var type = plan.kind === 'stall-plan' ? text('점포 배치도', 'Shop layout') : plan.kind === 'indoor-map-preview' ? text('공식 실내지도 · 부분 화면', 'Official indoor map · partial preview') : text('시장 구역 안내도 · 개별 점포 배치 아님', 'Market area map · not individual stall positions');
      if (image) { image.onload = null; image.onerror = null; }
      image = null;
      stage.replaceChildren();
      stage.scrollTop = 0; stage.scrollLeft = 0;
      stage.hidden = !inline;
      controls.hidden = true;
      scale = 100; zoom();
      host.querySelector('.archive-plan-meta').innerHTML = '<strong>' + escape(type) + '</strong><br>' + escape(planText(plan, 'scope')) + '<br>' + escape(plan.publisher) + ' · ' + text('확인 ', 'Checked ') + escape(plan.checkedAt) + ' · ' + (plan.asOf ? text('도면 기준 ', 'Plan as of ') + escape(plan.asOf) : plan.publishedAt ? text('자료 게시 ', 'Source published ') + escape(plan.publishedAt) : text('제작일 미제공', 'Publication date unavailable')) + '<br>' + text('발행처 원본 그대로 표시합니다. 현재 입점 현황과 다를 수 있습니다.', 'Unaltered publisher original. Current shops may differ.');
      host.querySelector('.archive-plan-links').innerHTML = (imageURL ? '<a target="_blank" rel="noopener noreferrer" href="' + escape(imageURL) + '">' + text('원본 이미지 ↗', 'Original image ↗') + '</a>' : '') + '<a target="_blank" rel="noopener noreferrer" href="' + escape(app.national.safeLink(plan.source)) + '">' + text('발행처에서 확인 ↗', 'View publisher source ↗') + '</a>';
      if (app.national.safeLink(plan.interactiveUrl)) host.querySelector('.archive-plan-links').insertAdjacentHTML('beforeend', '<a target="_blank" rel="noopener noreferrer" href="' + escape(plan.interactiveUrl) + '">' + text('공식 실내지도 열기 ↗', 'Open official indoor map ↗') + '</a><p class="national-note">' + escape(planText(plan, 'interactiveInstructions')) + '</p>');
      if (!inline) {
        status.textContent = text('이 안내도는 발행처 사이트에서 열람할 수 있습니다. 위조·재구성 없이 원본으로 연결합니다.', 'This plan is available on the publisher’s site. Open the original using the source links.');
        return;
      }
      status.textContent = text('안내도 불러오는 중…', 'Loading original plan…');
      image = document.createElement('img');
      image.className = 'archive-plan-image';
      image.alt = planText(plan, 'title') + ' — ' + plan.publisher;
      image.referrerPolicy = 'no-referrer';
      image.onload = function () {
        controls.hidden = false;
        status.textContent = text('확대 후 안내도 안에서 스크롤하여 이동하세요.', 'Zoom in, then scroll inside the plan to pan.');
      };
      image.onerror = function () {
        stage.hidden = true; controls.hidden = true;
        status.textContent = text('안내도를 불러오지 못했습니다. 아래 원본 이미지 또는 발행처 링크를 이용해주세요.', 'Plan unavailable here. Use the original image or publisher link below.');
      };
      stage.appendChild(image);
      image.src = imageURL;
    }
    select.addEventListener('change', changePlan);
    host.querySelectorAll('[data-zoom]').forEach(function (button) {
      button.addEventListener('click', function () {
        scale = button.dataset.zoom === 'reset' ? 100 : Math.max(100, Math.min(400, scale + (button.dataset.zoom === 'in' ? 50 : -50)));
        zoom();
        if (button.dataset.zoom === 'reset') { stage.scrollTop = 0; stage.scrollLeft = 0; }
      });
    });
    changePlan();
  }
  function vendorContext(vendor) {
    if (!vendor) return '';
    vendor = app.marketProfiles ? app.marketProfiles.localized(vendor) : vendor;
    return '<div class="archive-shop-context"><strong>' + escape(vendor.name) + '</strong><p>' + escape([vendor.address, vendor.stall].filter(Boolean).join(' · ') || text('점포 상세 위치 미제공', 'Detailed shop location unavailable')) + '</p><small>' + text('출처에 기재된 위치 정보입니다. 안내도에 개별 점포 위치를 임의로 표시하지 않습니다.', 'Location details from the cited directory. We have not added an unverified stall pin to this plan.') + '</small></div>';
  }
  function preview(market, records, host, vendor) {
    var plans = layouts(market, records);
    if (!plans.length) { host.replaceChildren(); return; }
    host.innerHTML = '<h3>' + text('시장 안 길찾기', 'Find your way inside') + '</h3>' + vendorContext(vendor) + '<div class="archive-plan-viewer"></div><button type="button" class="btn archive-expand" aria-haspopup="dialog">' + text('큰 안내도로 보기', 'Expand market plan') + '</button>';
    planViewer(plans, host.querySelector('.archive-plan-viewer'));
    host.querySelector('.archive-expand').addEventListener('click', function () { open(market, records, vendor, Number(host.querySelector('select').value)); });
  }
  function card(item, market, textOnly) {
    var sourceURL = item.url || item.source;
    if (!market || !app.national.safeLink(sourceURL)) return '';
    if (app.marketMedia.isSocialPost(item)) return app.marketMedia.socialCard(item, market);
    var displayTitle = app.mediaLocale ? app.mediaLocale.present(item, 'title') : item.title;
    var summary = app.mediaLocale ? app.mediaLocale.present(item, 'summary') : item.context;
    var kind = { article: text('기사', 'Article'), guide: text('안내', 'Guide'), 'social-post': text('SNS 게시물', 'Social post'), 'social-channel': text('공식 채널 · 개별 게시물 아님', 'Official channel · not an individual post') }[item.kind] || item.kind;
    var image = item.thumbnailMetadata;
    var poster = image && image.kind === 'social-post-poster';
    var imageWidth = image && Number.isInteger(image.width) && image.width > 0 ? image.width : 640;
    var imageHeight = image && Number.isInteger(image.height) && image.height > 0 ? image.height : 400;
    var preview = image && image.status === 'verified' && image.sourceURL === sourceURL && image.checkedAt && image.credit && image.url === item.thumbnail && app.national.safeLink(image.url) ? '<figure class="article-thumbnail' + (poster ? ' social-post-thumbnail' : '') + '"><a class="social-preview" href="' + escape(sourceURL) + '" target="_blank" rel="noopener noreferrer" aria-label="' + escape(displayTitle) + '"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" width="' + imageWidth + '" height="' + imageHeight + '" src="' + escape(image.url) + '" alt="' + escape(image.alt || displayTitle) + '"></a><figcaption>' + (poster ? text('원본 게시물 이미지: ', 'Original post image: ') : text('기사 이미지 출처: ', 'Article image source: ')) + '<a href="' + escape(image.sourceURL) + '" target="_blank" rel="noopener noreferrer">' + escape(image.credit) + '</a></figcaption></figure>' : '';
    var platform = app.marketMedia.platformName(item.platform);
    var written = platform && (textOnly || !app.marketMedia.canEmbed(item)) ? '<p class="social-caption-note">' + text('게시글 요약 · 영상은 언어가 확인된 경우만 재생할 수 있습니다.', 'Written post summary · video playback requires verified language.') + '</p>' : '';
    return '<article class="archive-link" data-content-language="' + escape(item.language || '') + '" data-content-market="' + escape(market.id) + '">' + preview + '<span class="archive-kind">' + escape((platform ? platform + ' · ' : '') + kind) + '</span>' + (item.language && app.mediaLocale ? '<span class="source-language"> · ' + escape(app.mediaLocale.badge(item)) + '</span>' : '') + '<h3><a href="' + escape(sourceURL) + '" target="_blank" rel="noopener noreferrer">' + escape(displayTitle) + '</a></h3><p>' + escape(item.publisher || item.author || '') + '</p>' + (summary ? '<p>' + escape(summary) + '</p>' : '') + written + (displayTitle !== item.title ? '<details class="source-original-title"><summary>' + text('원문 제목', 'Original title') + '</summary>' + escape(item.title) + '</details>' : '') + (item.sourceAccess === 'search-index-only' ? '<p class="national-note">' + text('검색 색인으로만 확인 · 원문 직접 열람 안 됨', 'Search-index evidence only · full source not accessed') + '</p>' : '') + app.national.locationTag(market) + '<small>' + text('게시 ', 'Published ') + escape(item.publishedAt || text('날짜 미제공', 'date unavailable')) + '</small>' + (app.mediaLocale ? app.mediaLocale.translationLink(item) : '') + '</article>';
  }
  function sourceList(market, records, host) {
    host.querySelectorAll('.archive-social, .archive-links').forEach(function (rail) { app.marketMedia.release(rail); if (app.mediaRail) app.mediaRail.release(rail); });
    var entries = records.archive.links.filter(function (item) { return item.marketId === market.id && app.national.safeLink(item.url) && (!app.mediaLocale || app.mediaLocale.matchesWritten(item)); });
    var social = entries.filter(function (item) { return app.marketMedia.isSocialPost(item) || Boolean(app.marketMedia.platformName(item.platform)) || /^social-/.test(item.kind || ''); });
    var reading = entries.filter(function (item) { return !social.includes(item); });
    if (app.marketMedia.newestFirst) reading = app.marketMedia.newestFirst(reading);
    host.innerHTML = (social.length ? '<div class="archive-heading"><h2>' + text('SNS에 올라온 시장 소식', 'Market news on social media') + '</h2></div><p class="national-note">' + text('원본 이미지와 게시자를 함께 확인하세요. 게시물 보기 버튼을 누르면 해당 플랫폼이 열립니다.', 'Preview original images with creator credit. Only clicking View post loads the platform player or opens the original.') + '</p><div class="archive-social media-grid"></div>' : '') +
      '<div class="archive-heading"><h2>' + text('글/기사로 만나는 시장', 'Explore markets through stories') + '</h2></div><p class="national-note">' + text('발행처의 기사·안내·채널로 연결합니다. 과거 행사와 방문자 의견은 현재 정보로 보장하지 않습니다.', 'Original reporting, guides and channels. Past events and visitor opinions are not current guarantees.') + '</p><div class="archive-links"></div>';
    var socialHost = host.querySelector('.archive-social');
    if (socialHost) app.marketMedia.preview(socialHost, social.map(function (item) { return card(item, market); }), text('SNS 시장 이야기', 'Market social stories'), text('확인된 게시물이 없습니다.', 'No verified posts yet.'));
    var readingHost = host.querySelector('.archive-links');
    app.marketMedia.preview(readingHost, reading.map(function (item) { return card(item, market, true); }), text('시장 기사와 안내', 'Market articles and guides'), text('이 시장에 연결할 기사·채널은 아직 확인하지 못했습니다.', 'No matching articles or channels have been verified yet.'));
  }
  function mount(market, records, host) {
    var plans = layouts(market, records);
    host.innerHTML = '<div class="archive-heading"><h2>' + text('골목 안으로', 'Inside the market') + '</h2></div><p>' + (plans.length ? text('발행처가 공개한 원본 안내도입니다. 표시된 구역만 포함하며 현재 점포 입점 현황을 보장하지 않습니다.', 'Original publisher plan, covering only the labelled section. Current tenancies are not guaranteed.') : text('확인된 점포 배치도가 없습니다. 대신 시장 위치를 볼 수 있습니다.', 'No verified stall plan yet. View the market’s location instead.')) + '</p><button type="button" class="btn btn--primary archive-open">' + (plans.length ? text('원본 안내도 펼치기 ↗', 'Open original plan ↗') : text('위치 지도 펼치기 ↗', 'Open location map ↗')) + '</button>';
    host.querySelector('button').addEventListener('click', function () { open(market, records); });
  }
  function open(market, records, vendor, selectedPlan) {
    var existing = document.getElementById('marketArchiveDialog');
    if (existing) existing.close();
    var previousFocus = document.activeElement;
    var previousOverflow = document.body.style.overflow;
    var dialog = document.createElement('dialog');
    dialog.id = 'marketArchiveDialog';
    dialog.setAttribute('data-view-market', market.id);
    dialog.className = 'archive-dialog';
    dialog.setAttribute('aria-labelledby', 'archiveTitle');
    var plans = layouts(market, records);
    dialog.innerHTML = '<header class="archive-dialog-head"><div><h2 id="archiveTitle">' + escape(market.name) + '</h2><p>' + escape(market.address || '') + '</p></div><button type="button" class="btn archive-close" autofocus>' + text('닫기', 'Close') + '</button></header><div class="archive-dialog-body"><div class="archive-visual"></div><a class="archive-detail-link" href="' + app.national.href(market) + '">' + text('시장 정보 전체 보기 ↗', 'Full market details ↗') + '</a><section class="archive-reading"></section><section class="archive-videos"><div class="archive-heading"><h2>' + text('영상으로 걷다', 'Walk through on video') + '</h2></div><div class="media-grid"></div></section></div>';
    document.body.appendChild(dialog);
    var visual = dialog.querySelector('.archive-visual');
    var locationMap, locationHost;
    if (plans.length) {
      visual.innerHTML = vendorContext(vendor) + '<div class="archive-plan-viewer"></div>';
      planViewer(plans, visual.querySelector('.archive-plan-viewer'), selectedPlan);
    } else {
      visual.innerHTML = '<p class="archive-fallback"><b>' + text('위치 지도 · 점포 배치도 아님', 'Location map · not a stall layout') + '</b><br>' + text('정확히 일치하는 공개 배치도를 아직 확인하지 못했습니다.', 'We have not verified a public floor plan for this exact market.') + '</p>';
      if (Number.isFinite(market.lat) && Number.isFinite(market.lng)) {
        locationHost = document.createElement('div');
        locationHost.className = 'archive-location';
        locationHost.setAttribute('role', 'region');
        locationHost.setAttribute('aria-label', market.name + text(' 위치 지도', ' location map'));
        visual.appendChild(locationHost);
      } else visual.insertAdjacentHTML('beforeend', '<p>' + text('출처에 좌표도 제공되지 않았습니다. 주소로 원본 지도를 검색해주세요.', 'Source coordinates are also unavailable. Search the original map by address.') + '</p>');
      visual.insertAdjacentHTML('beforeend', '<a class="archive-detail-link" target="_blank" rel="noopener noreferrer" href="https://map.naver.com/p/search/' + encodeURIComponent(market.name + ' ' + (market.address || '')) + '">' + text('네이버 지도에서 확인 ↗', 'Open Naver Maps ↗') + '</a>');
    }
    if (app.marketProfiles) visual.insertAdjacentHTML('afterend', app.marketProfiles.history(market));
    function renderMedia() {
      sourceList(market, records, dialog.querySelector('.archive-reading'));
      app.marketMedia(records.posts.filter(function (post) { return post.marketId === market.id; }), dialog.querySelector('.archive-videos .media-grid'), records);
    }
    if (app.mediaLocale) {
      window.addEventListener('mm:media-language-change', renderMedia);
    }
    renderMedia();
    dialog.querySelector('.archive-close').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('close', function () {
      window.removeEventListener('mm:media-language-change', renderMedia);
      document.body.style.overflow = previousOverflow;
      if (locationMap) locationMap.destroy();
      dialog.querySelectorAll('.archive-social, .archive-links, .archive-videos .media-grid').forEach(function (rail) { app.marketMedia.release(rail); if (app.mediaRail) app.mediaRail.release(rail); });
      dialog.remove();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    }, { once: true });
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    if (locationHost && app.marketMap) {
      app.marketMap.create(locationHost).then(function (map) {
        if (!dialog.isConnected || !dialog.open) { map.destroy(); return; }
        locationMap = map;
        map.setMarkets([market]);
        map.select(market);
      }).catch(function () {
        if (dialog.isConnected) locationHost.textContent = text('지도를 불러오지 못했습니다. 네이버 지도 링크를 이용해주세요.', 'Map unavailable. Please use the Naver Maps link.');
      });
    } else if (locationHost) locationHost.textContent = text('지도를 불러오지 못했습니다. 네이버 지도 링크를 이용해주세요.', 'Map unavailable. Please use the Naver Maps link.');
  }
  app.marketArchive = { open: open, preview: preview, mount: mount, sourceList: sourceList, layouts: layouts, card: card };
})();
