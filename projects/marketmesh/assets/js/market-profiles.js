(function () {
  'use strict';
  var app = window.MM;
  var escape = app.dom.esc;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function localized(item) { return Object.assign({}, item, item.translations && item.translations[app.i18n.lang]); }
  function name(market) { return market.profile && localized(market.profile).name || market.name; }
  var socialCopy = {
    heading: ['공식 SNS', 'Official social channels', '公式SNS', '官方社交账号'],
    description: ['시장 홈페이지에서 연결한 공식 채널입니다.', 'Official channels linked from the market website.', '市場のホームページで案内されている公式チャンネルです。', '由市场官网链接的官方账号。'],
    source: ['확인 출처: 시장 홈페이지', 'Source: market website', '確認元：市場ホームページ', '来源：市场官网'],
    newTab: ['새 탭에서 열기', 'Opens in a new tab', '新しいタブで開く', '在新标签页中打开'],
    kakao: ['카카오톡 채널', 'KakaoTalk channel', 'KakaoTalkチャンネル', 'KakaoTalk频道'],
    blog: ['네이버 블로그', 'Naver Blog', 'Naverブログ', 'Naver博客']
  };
  function socialText(key) { return socialCopy[key][Math.max(0, ['ko', 'en', 'ja', 'zh'].indexOf(app.i18n.lang))]; }
  var socialPlatforms = {
    instagram: { label: 'Instagram', hosts: ['instagram.com', 'www.instagram.com'], path: /^\/[a-zA-Z0-9._]+\/?$/, reserved: /^(p|reel|reels|stories|explore|accounts|direct)$/i },
    facebook: { label: 'Facebook', hosts: ['facebook.com', 'www.facebook.com'], path: /^\/[a-zA-Z0-9.]+\/?$/, reserved: /^(share|sharer|sharer.php|watch|reel|reels|login|dialog)$/i },
    kakao: { hosts: ['pf.kakao.com'], path: /^\/_[a-zA-Z0-9]+\/?$/ },
    'naver-blog': { hosts: ['blog.naver.com'], path: /^\/[a-zA-Z0-9_-]+\/?$/ }
  };
  function socialURL(platform, value) {
    try {
      var rule = socialPlatforms[platform], url = new URL(value);
      if (!rule || url.protocol !== 'https:' || url.username || url.password || url.port || !rule.hosts.includes(url.hostname) || !rule.path.test(url.pathname)) return null;
      url.pathname = url.pathname.replace(/\/$/, '');
      if (rule.reserved && rule.reserved.test(url.pathname.slice(1))) return null;
      url.search = ''; url.hash = '';
      return url.href;
    } catch (error) { return null; }
  }
  function officialSocial(market, records) {
    var reviewed = records && Array.isArray(records.officialSocial) ? records.officialSocial : [];
    var seen = new Set(), sources = new Set();
    var website = app.national.safeLink(market.websitePreview && market.websitePreview.url || market.website);
    if (!website) return '';
    var websiteHost = new URL(website).hostname.replace(/^www\./, '');
    var links = reviewed.filter(function (item) {
      // Creator metadata and general archive posts are never affiliation evidence.
      if (!item || item.marketId !== market.id || item.kind !== 'social-channel' || item.official !== true || typeof item.account !== 'string' || !item.account.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(item.checkedAt)) return false;
      var url = socialURL(item.platform, item.url), source = item.source && app.national.safeLink(item.source.url);
      if (!url || !source || new URL(source).hostname.replace(/^www\./, '') !== websiteHost || !item.source.evidence || socialURL(item.platform, item.source.outgoingUrl) !== url || seen.has(url)) return false;
      seen.add(url); sources.add(source); return true;
    });
    if (!links.length) return '';
    return '<section class="market-official-social" aria-label="' + escape(socialText('heading')) + '"><h2>' + escape(socialText('heading')) + '</h2><p>' + escape(socialText('description')) + '</p><ul>' + links.map(function (item) {
      var platform = socialPlatforms[item.platform].label || socialText(item.platform === 'kakao' ? 'kakao' : 'blog');
      return '<li><a class="market-official-social-link" data-social-platform="' + escape(item.platform) + '" href="' + escape(socialURL(item.platform, item.url)) + '" target="_blank" rel="noopener noreferrer" aria-label="' + escape(platform + ' · ' + item.account + ' · ' + socialText('newTab')) + '"><strong>' + escape(platform) + '</strong><span>' + escape(item.account) + '</span></a></li>';
    }).join('') + '</ul><div class="market-official-social-source">' + Array.from(sources).map(function (source) { return '<a href="' + escape(source) + '" target="_blank" rel="noopener noreferrer">' + escape(socialText('source')) + '</a>'; }).join(' · ') + '</div></section>';
  }
  function phoneNumbers(place) {
    var observed = app.stallObservations && app.stallObservations.get(place);
    var values = [place.phone].concat(observed ? [observed.phone].concat((observed.additionalPhones || []).map(function (item) { return item.phone; })) : []);
    var seen = new Set(), result = [];
    values.forEach(function (value) {
      if (typeof value !== 'string') return;
      var normalized = value.replace(/\((\d+)\)/g, '$1-').replace(/(\d)\)/g, '$1-').replace(/[- ]+/g, '-');
      var numbers = normalized.match(/(?:\+\d{1,3}[- ]?)?\d{2,4}[- ]\d{3,4}[- ]\d{4}/g) || (/^[+\d(). -]+$/.test(value.trim()) && value.replace(/[^\d]/g, '').length >= 7 && value.replace(/[^\d]/g, '').length <= 15 ? [value.trim()] : []);
      numbers.forEach(function (number) {
        var digits = number.replace(/[^\d]/g, '');
        if (!/^0+$/.test(digits) && !seen.has(digits)) { seen.add(digits); result.push(number); }
      });
    });
    return result;
  }
  function phone(market, clickable) {
    var numbers = phoneNumbers(market);
    if (!numbers.length) return '<span class="market-phone is-unavailable">' + text('전화번호 정보 없음', 'Phone number unavailable') + '</span>';
    return numbers.map(function (number) {
      var label = escape(text('전화번호 · ', 'Phone · ') + number);
      return clickable ? '<a class="market-phone" href="tel:' + escape(number.replace(/[^+\d]/g, '')) + '">' + label + '</a>' : '<span class="market-phone">' + label + '</span>';
    }).join(' ');
  }
  var categories = { produce: ['농산·과일', 'Produce & fruit'], seafood: ['수산', 'Seafood'], meat: ['축산', 'Meat & poultry'], grocery: ['반찬·식품', 'Groceries & side dishes'], food: ['식당·먹거리', 'Food & dining'], clothing: ['의류·잡화', 'Clothing & accessories'], home: ['생활·주방·침구', 'Home & kitchen'], flowers: ['꽃·식물', 'Flowers & plants'], services: ['생활·서비스', 'Services'], other: ['기타', 'Other'] };
  function category(vendor) { return categories[vendor.category] || categories.other; }
  function searchText(vendor) {
    var translated = vendor.translations && vendor.translations.en || {};
    return [vendor.name, translated.name, vendor.address, vendor.stall].concat(category(vendor), vendor.products || [], vendor.searchAliases || [], vendor.menu || [], translated.products || [], translated.menu || []).join(' ');
  }
  function listVendors(records, marketId) {
    var result = [], groups = new Map();
    records.vendors.forEach(function (vendor) {
      if (marketId && vendor.marketId !== marketId) return;
      // Group unresolved source entries for display, never merge photographed
      // identities, distinct branches, addresses, or business contact evidence.
      var eligible = vendor.matchReview === 'ambiguous-name' && !vendor.address && !vendor.phone && !vendor.stall && vendor.lat == null && vendor.lng == null && !(app.stallObservations && app.stallObservations.get(vendor));
      var key = vendor.marketId + ':' + vendor.name.normalize('NFKC').replace(/\s+/g, '');
      if (!eligible) { result.push(vendor); return; }
      if (!groups.has(key)) {
        var copy = Object.assign({}, vendor, { groupedVendorIds: [vendor.id], products: (vendor.products || []).slice(), menu: (vendor.menu || []).slice(), voucherEvidence: (vendor.voucherEvidence || []).slice() });
        groups.set(key, copy); result.push(copy); return;
      }
      var group = groups.get(key);
      group.groupedVendorIds.push(vendor.id);
      group.products = Array.from(new Set(group.products.concat(vendor.products || [])));
      group.menu = Array.from(new Set(group.menu.concat(vendor.menu || [])));
      group.voucherEvidence = group.voucherEvidence.concat(vendor.voucherEvidence || []).filter(function (entry, index, all) { return !entry.listingId || all.findIndex(function (item) { return item.listingId === entry.listingId && item.dataset === entry.dataset; }) === index; });
      if (group.category === 'other' && vendor.category) group.category = vendor.category;
    });
    return result;
  }
  function displayVendor(records, id) {
    var original = records.vendors.find(function (vendor) { return vendor.id === id; });
    if (!original) return null;
    return listVendors(records, original.marketId).find(function (vendor) { return vendor.id === id || vendor.groupedVendorIds && vendor.groupedVendorIds.includes(id); }) || original;
  }
  function history(market) {
    var profile = market.profile && localized(market.profile);
    if (!profile) return '';
    return '<section class="market-history"><h2>' + escape(name(market)) + text(' 이야기', ' · its story') + '</h2><p>' + escape(profile.summary) + '</p><p>' + escape(profile.history) + '</p><div class="history-sources">' + profile.sources.filter(function (source) { return app.national.safeLink(source.url); }).map(function (source) { return '<a target="_blank" rel="noopener noreferrer" href="' + escape(source.url) + '">' + escape(source.title) + '</a>'; }).join('') + '</div>' + '</section>';
  }
  function shopHref(vendor) { return 'shop.html?s=' + encodeURIComponent(vendor.id); }
  function savedIds() {
    var saved = app.storage ? app.storage.get('saved-vendors', []) : [];
    return Array.isArray(saved) ? saved.filter(function (id) { return typeof id === 'string'; }) : [];
  }
  function voucherInfo(vendor) {
    var entries = Array.isArray(vendor.voucherEvidence) ? vendor.voucherEvidence : [];
    if (!entries.length) return '';
    var flags = [];
    if (entries.some(function (entry) { return entry.paperVoucher === 'Y'; })) flags.push(text('지류', 'Paper'));
    if (entries.some(function (entry) { return entry.digitalVoucher === 'Y'; })) flags.push(text('디지털', 'Digital'));
    return '<details class="vendor-vouchers"><summary>' + text('온누리 가맹자료', 'Onnuri records') + (flags.length ? ' · ' + escape(flags.join(' · ')) : '') + '</summary><p>' + text('공공 가맹점 자료 기준입니다. 현재 사용 가능 여부는 가게에 확인해주세요. 등록년도는 개업연도가 아닙니다.', 'Based on public merchant records. Confirm current acceptance with the shop. Registration year is not the opening year.') + '</p>' + entries.map(function (entry) {
      return '<p>' + text('가맹 등록 ', 'Registered ') + escape(entry.registrationYear || text('미제공', 'unknown')) + '<br><a href="' + escape(app.national.safeLink(entry.source.url)) + '" target="_blank" rel="noopener noreferrer">' + text('온누리 원본 자료', 'Original Onnuri data') + '</a></p>';
    }).join('') + '<p>' + text('2026-07-31은 제공 페이지에 표시된 기준일입니다. 페이지 건수와 다운로드 건수가 달라 개별 행의 기준일은 확인되지 않았습니다.', '2026-07-31 is the date shown on the dataset page. Its row count differs from the download, so individual record dates remain unverified.') + '</p></details>';
  }
  var actionsBound = false;
  function bindActions(records) {
    if (actionsBound) return;
    actionsBound = true;
    document.addEventListener('click', async function (event) {
      var button = event.target.closest('[data-save-vendor], [data-share-vendor]');
      if (!button) return;
      var vendor = records.vendors.find(function (entry) { return entry.id === (button.dataset.saveVendor || button.dataset.shareVendor); });
      if (!vendor) return;
      var status = button.closest('.verified-vendor').querySelector('.vendor-action-status');
      if (button.dataset.saveVendor) {
        var saved = savedIds();
        var keeping = !saved.includes(vendor.id);
        var next = keeping ? saved.concat(vendor.id) : saved.filter(function (id) { return id !== vendor.id; });
        app.storage.set('saved-vendors', next);
        if (savedIds().includes(vendor.id) !== keeping) {
          status.textContent = text('저장하지 못했습니다. 브라우저 저장 공간 설정을 확인해주세요.', 'Could not save. Check your browser storage settings.'); return;
        }
        document.querySelectorAll('[data-save-vendor]').forEach(function (control) {
          if (control.dataset.saveVendor !== vendor.id) return;
          control.setAttribute('aria-pressed', String(keeping));
          control.textContent = keeping ? text('저장됨', 'Saved') : text('저장', 'Save');
        });
        status.textContent = keeping ? text('이 브라우저에 저장했습니다. 계정과 동기화되지 않습니다.', 'Saved on this browser only; not synced to an account.') : text('저장을 해제했습니다.', 'Removed from saved shops.');
        button.dispatchEvent(new Event('mm:vendor-saved', { bubbles: true }));
      } else {
        var url = new URL(shopHref(vendor), location.href).href;
        try { await navigator.clipboard.writeText(url); status.textContent = text('점포 링크를 복사했습니다.', 'Shop link copied.'); }
        catch (error) { status.textContent = text('이 주소를 복사해 공유하세요: ', 'Copy this address to share: ') + url; }
      }
    });
  }
  function vendorCard(vendor, market, distance, hasLayout, detail) {
    var originalName = vendor.name;
    var photograph = !detail && app.stallObservations ? app.stallObservations.teaser(vendor) : '';
    var observedContact = app.stallObservations && app.stallObservations.get(vendor);
    var directions = 'https://map.naver.com/p/search/' + encodeURIComponent(market.name + ' ' + vendor.name + ' ' + (vendor.address || ''));
    var label = category(vendor);
    var numbers = phoneNumbers(vendor);
    var photoSource = observedContact && observedContact.photos.some(function (photo) { return photo.privacy && photo.source === vendor.source.url; });
    var sourceURL = photoSource ? vendor.source.url : app.national.safeLink(vendor.source.url);
    vendor = localized(vendor);
    var phoneLinks = numbers.length ? Array.from(new Set(numbers)).map(function (number) { return '<a class="btn btn--primary" href="tel:' + number.replace(/[^+\d]/g, '') + '">' + text('전화 · ', 'Call · ') + escape(number) + '</a>'; }).join('') : '<button class="btn" type="button" disabled>' + text('전화번호 미확인', 'Phone unavailable') + '</button>';
    var menu = Array.isArray(vendor.menu) ? vendor.menu : [];
    var saved = savedIds().includes(vendor.id);
    return '<article class="verified-vendor' + (detail ? ' shop-detail' : '') + '" tabindex="-1">' + photograph + '<small><a href="' + app.national.href(market) + '#marketShops">' + escape(name(market)) + '</a>' + (Number.isFinite(distance) ? ' · ' + text('시장 기준 약 ', 'Market approx. ') + distance.toFixed(1) + ' km' : '') + '</small>' + (detail ? '<h1>' + escape(vendor.name) + '</h1>' : '<h3><a href="' + shopHref(vendor) + '">' + escape(vendor.name) + '</a></h3>') + (vendor.name !== originalName ? '<small lang="ko">' + escape(originalName) + '</small>' : '') +
      '<p class="vendor-freshness">' + (vendor.sourceYear ? '<strong>' + text('기록 기준 ', 'Historical source: ') + escape(vendor.sourceYear) + '</strong>' : '') + (vendor.sourceAccess === 'search-index-only' ? '<br>' + text('검색 색인으로만 확인 · 원문 직접 열람 안 됨', 'Search-index evidence only · Full source not accessed') : '') + '</p><span class="vendor-category">' + escape(text(label[0], label[1])) + '</span><p class="vendor-products"><strong>' + text('판매 품목', 'What they sell') + '</strong><br>' + escape(vendor.products.length ? vendor.products.join(' · ') : text('구체적인 취급품목 미제공', 'Specific goods not provided')) + '</p>' +
      '<div class="vendor-essentials"><p><strong>' + text('위치', 'Location') + '</strong><br>' + escape(vendor.address || text('상세 주소 미제공 · 원문에서 위치를 확인하세요', 'Street address unavailable · check the original directory')) + (vendor.stall ? '<br>' + text('점포 위치 · ', 'Stall · ') + escape(vendor.stall) : '') + '</p><p><strong>' + text('영업시간', 'Opening hours') + '</strong><br>' + text('확인된 영업시간이 없습니다. 방문 전 점포에 확인하세요.', 'Hours unverified. Confirm with the shop before visiting.') + '</p></div>' +
      '<div class="vendor-actions">' + phoneLinks + '<a class="btn" href="' + directions + '" target="_blank" rel="noopener noreferrer">' + text('길찾기 ↗', 'Directions ↗') + '</a><button class="btn" type="button" data-save-vendor="' + escape(vendor.id) + '" aria-pressed="' + saved + '">' + (saved ? text('저장됨', 'Saved') : text('저장', 'Save')) + '</button><button class="btn" type="button" data-share-vendor="' + escape(vendor.id) + '">' + text('링크 공유', 'Share link') + '</button></div><p class="vendor-action-status" role="status" aria-live="polite"></p>' +
      (observedContact && observedContact.phone ? '<p class="national-note">' + text('사진 속 간판에서 확인한 전화번호입니다. 현재 사용 여부는 확인되지 않았습니다.', 'Phone numbers transcribed from the photographed sign; current availability is unverified.') + '</p>' : '') + '<small>' + text('길찾기는 네이버 점포명 검색으로 연결됩니다. 정확한 점포 핀이나 현재 영업을 보장하지 않습니다.', 'Directions opens a Naver shop search, not a verified stall pin or live opening status.') + '</small>' + (menu.length ? '<details class="vendor-menu"' + (detail ? ' open' : '') + '><summary>' + text('출처에 소개된 메뉴', 'Source-listed menu') + ' · ' + menu.length + '</summary><ul>' + menu.map(function (item) { return '<li>' + escape(item) + '</li>'; }).join('') + '</ul></details>' : '') +
      voucherInfo(vendor) + (vendor.matchReview === 'ambiguous-name' ? '<p class="national-note">' + (vendor.groupedVendorIds && vendor.groupedVendorIds.length > 1 ? text('같은 이름의 자료 ', 'Grouped ') + vendor.groupedVendorIds.length + text('건을 모았습니다. 서로 다른 가게일 수 있습니다.', ' same-name records. These may refer to different businesses.') : text('동명 가게가 있어 기존 점포와의 연결을 확인 중입니다.', 'Same-name records need review before linking to an existing shop.')) + '</p>' : '') + (hasLayout ? '<div class="vendor-links"><button type="button" class="vendor-layout-button" data-vendor-layout="' + escape(vendor.id) + '" aria-haspopup="dialog">' + text('시장 안내도', 'Market layout') + '</button></div>' : '') + '<small class="vendor-source">' + text('출처: ', 'Source: ') + '<a href="' + escape(sourceURL) + '" target="_blank" rel="noopener noreferrer">' + escape(vendor.source.title) + '</a></small></article>';
  }
  function mountShops(market, records, host) {
    var vendors = listVendors(records, market.id).sort(function (left, right) { return (app.stallObservations ? Number(!!app.stallObservations.get(right)) - Number(!!app.stallObservations.get(left)) : 0) || left.name.localeCompare(right.name, 'ko'); });
    var coverage = (records.vendorCoverage || []).filter(function (entry) { return entry.marketId === market.id; });
    var hasLayout = app.marketArchive.layouts(market, records).length > 0;
    var available = Object.keys(categories).filter(function (key) { return vendors.some(function (vendor) { return (vendor.category || 'other') === key; }); });
    var limit = 24;
    host.innerHTML = '<div class="national-section-heading"><h2>' + text('시장 내 가게들', 'Shops inside the market') + '</h2><span>' + vendors.length + text('개 점포 목록', ' shop listings') + '</span></div><p class="national-note">' + text('무엇을 파는지 먼저 살펴보세요. 아래는 출처에서 확인한 일부 점포이며 전체 입점 명부가 아닙니다. 메뉴·영업·가격은 방문 전 점포에 확인해주세요.', 'Find what each shop sells. These are source-listed shops, not a complete tenant register. Confirm menus, opening and prices before visiting.') + '</p>' + (records.vendorsUnavailable ? '<p role="status" class="national-note">' + text('일부 점포 자료를 불러오지 못했습니다. 새로고침하면 다시 시도합니다.', 'Some shop files could not load. Refresh to try again.') + '</p>' : '') + (vendors.length ? '<form class="vendor-filters" role="search"><label>' + text('점포·상품·메뉴 검색', 'Search shops, products or menus') + '<input type="search" name="shop" placeholder="' + text('예: 생선, 반찬, 칼국수', 'e.g. fish, side dishes, noodles') + '" autocomplete="off"></label><label>' + text('취급 분류', 'Category') + '<select name="category"><option value="">' + text('전체 분류', 'All categories') + '</option>' + available.map(function (key) { return '<option value="' + key + '">' + text(categories[key][0], categories[key][1]) + '</option>'; }).join('') + '</select></label><button class="btn" type="reset">' + text('초기화', 'Clear filters') + '</button></form><p class="vendor-results national-note" role="status" aria-live="polite"></p><div class="verified-vendors shop-directory"></div><button type="button" class="btn vendor-more">' + text('점포 더 보기', 'Show more shops') + '</button>' : '<div class="national-empty"><h3>' + text('점포 목록을 확인 중입니다', 'Shop listings are not available yet') + '</h3><p>' + text('시장 정보는 있지만 개별 점포·품목을 확인할 공개 자료가 아직 등록되지 않았습니다. 예시 점포로 채우지 않습니다.', 'We have a market record, but no verified shop-and-product listings yet. We do not fill this gap with sample shops.') + '</p></div>') + (coverage.length ? '<details class="vendor-coverage"><summary>' + text('점포 자료 범위·출처', 'Shop coverage & sources') + '</summary>' + coverage.map(function (entry) { return '<p><a target="_blank" rel="noopener noreferrer" href="' + escape(entry.source.url) + '">' + escape(entry.source.title) + '</a> · ' + escape(entry.checkedAt) + '</p><p>' + escape(localized(entry).note) + '</p>'; }).join('') + '</details>' : '');
    if (!vendors.length) return;
    var form = host.querySelector('form');
    form.insertAdjacentHTML('beforeend', '<label class="vendor-saved-filter"><input type="checkbox" name="saved">' + text('이 시장의 저장한 점포', 'Saved shops in this market') + '</label>');
    var grid = host.querySelector('.shop-directory');
    var more = host.querySelector('.vendor-more');
    function normalize(value) { return String(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
    function render(append) {
      var terms = form.elements.shop.value.trim().split(/\s+/).map(normalize);
      var saved = savedIds();
      var filtered = vendors.filter(function (vendor) { return (!form.elements.saved.checked || (vendor.groupedVendorIds || [vendor.id]).some(function (id) { return saved.includes(id); })) && (!form.elements.category.value || (vendor.category || 'other') === form.elements.category.value) && terms.every(function (term) { return normalize(searchText(vendor)).includes(term); }); });
      var previous = grid.children.length;
      var cards = filtered.slice(append ? previous : 0, limit).map(function (vendor) { return vendorCard(vendor, market, null, hasLayout); }).join('');
      if (append) grid.insertAdjacentHTML('beforeend', cards);
      else grid.innerHTML = cards || '<p class="national-empty">' + text('일치하는 점포가 없습니다. 다른 상품명으로 검색하거나 필터를 초기화하세요.', 'No matching shops. Try another product or clear the filters.') + '</p>';
      host.querySelector('.vendor-results').textContent = text('검색 결과 ', 'Matches: ') + filtered.length + text('개 · ', ' · ') + Math.min(limit, filtered.length) + text('개 표시', ' shown');
      more.hidden = limit >= filtered.length;
      if (append && grid.children[previous]) grid.children[previous].focus();
    }
    form.addEventListener('submit', function (event) { event.preventDefault(); });
    form.addEventListener('input', function () { limit = 24; render(); });
    form.addEventListener('reset', function () { setTimeout(function () { limit = 24; render(); }, 0); });
    more.addEventListener('click', function () { limit += 24; render(true); });
    host.addEventListener('mm:vendor-saved', function () {
      if (!form.elements.saved.checked) return;
      render();
      form.elements.saved.focus();
    });
    host.addEventListener('click', function (event) {
      var button = event.target.closest('[data-vendor-layout]');
      var vendor = button && vendors.find(function (item) { return item.id === button.dataset.vendorLayout; });
      if (vendor) app.marketArchive.open(market, records, vendor);
    });
    render();
  }
  app.marketProfiles = { officialSocial: officialSocial, history: history, vendorCard: vendorCard, localized: localized, name: name, phone: phone, phoneNumbers: phoneNumbers, searchText: searchText, listVendors: listVendors, displayVendor: displayVendor, mountShops: mountShops, bindActions: bindActions, shopHref: shopHref, savedIds: savedIds };
})();
