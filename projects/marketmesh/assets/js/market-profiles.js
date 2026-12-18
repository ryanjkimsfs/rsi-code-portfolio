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
  var shopCopy = {
    confirmVoucher: ['사용 가능 여부는 가게에 문의하세요.', 'Ask the shop about voucher acceptance.', 'ご利用の際は店舗にご確認ください。', '请向店铺确认能否使用。'],
    callForHours: ['방문 전 전화로 문의하세요.', 'Call for hours', '営業時間はお電話でご確認ください。', '请致电咨询营业时间。'],
    map: ['네이버 지도', 'Naver Map', 'Naverマップ', 'Naver 地图'],
    menu: ['메뉴', 'Menu', 'メニュー', '菜单'],
    sameName: ['같은 이름의 가게가 여러 곳입니다. 위치를 확인하세요.', 'Check the location. Other shops share this name.', '同名の店舗があるため、場所をご確認ください。', '有多家同名店铺，请确认地址。'],
    saved: ['이 브라우저에 저장했습니다.', 'Saved in this browser.', 'このブラウザに保存しました。', '已保存在此浏览器中。']
  };
  function shopText(key) { return shopCopy[key][Math.max(0, ['ko', 'en', 'ja', 'zh'].indexOf(app.i18n.lang))]; }
  function voucherInfo(vendor, source) {
    var entries = Array.isArray(vendor.voucherEvidence) ? vendor.voucherEvidence : [];
    var flags = [];
    if (entries.some(function (entry) { return entry.paperVoucher === 'Y'; })) flags.push(text('지류', 'Paper'));
    if (entries.some(function (entry) { return entry.digitalVoucher === 'Y'; })) flags.push(text('디지털', 'Digital'));
    if (!flags.length) return source;
    const useVoucherSource = entries.some(e => e.dataset === 'onnuri' && e.source?.url === vendor.source?.url);
    return '<details class="vendor-vouchers"><summary>' + text('온누리상품권', 'Onnuri voucher') + ' · ' + escape(flags.join(' · ')) +
      '</summary><p>' + shopText('confirmVoucher') + '</p>' + (useVoucherSource ? source : '') + '</details>' + (useVoucherSource ? '' : source);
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
        status.textContent = keeping ? shopText('saved') : text('저장을 해제했습니다.', 'Removed from saved shops.');
        button.dispatchEvent(new Event('mm:vendor-saved', { bubbles: true }));
      } else {
        var url = new URL(shopHref(vendor), location.href).href;
        try { await navigator.clipboard.writeText(url); status.textContent = text('점포 링크를 복사했습니다.', 'Shop link copied.'); }
        catch (error) { status.textContent = text('이 주소를 복사해 공유하세요: ', 'Copy this address to share: ') + url; }
      }
    });
  }
  function vendorSource(vendor) {
    // Only external directories need attribution here. In-house photos already open from the gallery.
    var url = vendor.source && app.national.safeLink(vendor.source.url);
    if (!url) return '';
    var voucher = (vendor.voucherEvidence || []).find(function (item) {
      return item.dataset === 'onnuri' && item.source && item.source.url === vendor.source.url;
    });
    var title = voucher ? text('온누리상품권', 'Onnuri voucher') : vendor.source.title;
    return '<small class="vendor-source">' + text('출처: ', 'Source: ') + '<a href="' + escape(url) +
      '" target="_blank" rel="noopener noreferrer">' + escape(title) + '</a>' +
      (vendor.sourceYear ? ' · ' + escape(vendor.sourceYear) : '') + '</small>';
  }
  function vendorFacts(vendor, detail, canCall) {
    var location = [];
    if (vendor.address) location.push(escape(vendor.address));
    if (vendor.stall) location.push(text('점포 위치 · ', 'Stall · ') + escape(vendor.stall));
    var hours = typeof vendor.hours === 'string' ? vendor.hours.trim() : '';
    if (!hours && detail && canCall && !location.length) {
      return '<div class="vendor-essentials"><p class="hours-by-phone">' + shopText('callForHours') + '</p></div>';
    }
    if (!hours && detail && canCall) hours = shopText('callForHours');
    if (!location.length && !hours) return '';
    return '<div class="vendor-essentials">' +
      (location.length ? '<p><strong>' + text('위치', 'Location') + '</strong><br>' + location.join('<br>') + '</p>' : '') +
      (hours ? '<p><strong>' + text('영업시간', 'Opening hours') + '</strong><br>' + escape(hours) + '</p>' : '') +
      '</div>';
  }
  function vendorCard(vendor, market, distance, hasLayout, detail) {
    var originalName = vendor.name;
    var listing = detail && app.stallObservations && app.stallObservations.get(vendor);
    var photograph = !detail && app.stallObservations ? app.stallObservations.teaser(vendor) : '';
    var directions = 'https://map.naver.com/p/search/' + encodeURIComponent(market.name + ' ' + vendor.name + ' ' + (vendor.address || ''));
    var label = category(vendor);
    var numbers = phoneNumbers(vendor);
    var source = vendorSource(vendor);
    vendor = localized(vendor);
    var phoneLinks = numbers.map(function (number) {
      return '<a class="btn btn--primary" href="tel:' + number.replace(/[^+\d]/g, '') + '">' + text('전화 · ', 'Call · ') + escape(number) + '</a>';
    }).join('');
    var menu = Array.isArray(vendor.menu) ? vendor.menu : [];
    var saved = savedIds().includes(vendor.id);
    return '<article class="verified-vendor' + (detail ? ' shop-detail' : '') + '" tabindex="-1">' + photograph +
      '<small><a href="' + app.national.href(market) + '#marketShops">' + escape(name(market)) + '</a>' +
      (Number.isFinite(distance) ? ' · ' + text('시장 기준 약 ', 'Market approx. ') + distance.toFixed(1) + ' km' : '') + '</small>' +
      (detail ? '<h1>' + escape(vendor.name) + '</h1>' : '<h3><a href="' + shopHref(vendor) + '">' + escape(vendor.name) + '</a></h3>') +
      (vendor.name !== originalName ? '<small lang="ko">' + escape(originalName) + '</small>' : '') +
      '<span class="vendor-category">' + escape(text(label[0], label[1])) + '</span>' +
      (!listing?.products?.length && vendor.products.length ? '<p class="vendor-products">' + escape(vendor.products.join(' · ')) + '</p>' : '') +
      vendorFacts(vendor, detail, numbers.length > 0) +
      '<div class="vendor-actions">' + phoneLinks +
      '<a class="btn" href="' + directions + '" target="_blank" rel="noopener noreferrer">' + shopText('map') + '</a>' +
      '<button class="btn" type="button" data-save-vendor="' + escape(vendor.id) + '" aria-pressed="' + saved + '">' + (saved ? text('저장됨', 'Saved') : text('저장', 'Save')) + '</button>' +
      '<button class="btn" type="button" data-share-vendor="' + escape(vendor.id) + '">' + text('링크 공유', 'Share link') + '</button></div>' +
      '<p class="vendor-action-status" role="status" aria-live="polite"></p>' +
      (menu.length ? '<details class="vendor-menu"' + (detail ? ' open' : '') + '><summary>' + shopText('menu') + ' · ' + menu.length +
        '</summary><ul>' + menu.map(function (item) { return '<li>' + escape(item) + '</li>'; }).join('') + '</ul></details>' : '') +

      (vendor.matchReview === 'ambiguous-name' ? '<p class="national-note">' + shopText('sameName') + '</p>' : '') +
      (hasLayout ? '<div class="vendor-links"><button type="button" class="vendor-layout-button" data-vendor-layout="' + escape(vendor.id) + '" aria-haspopup="dialog">' + text('시장 안내도', 'Market layout') + '</button></div>' : '') +
      voucherInfo(vendor, source) + '</article>';
  }
  function mountShops(market, records, host) {
    var vendors = listVendors(records, market.id).sort(function (left, right) { return (app.stallObservations ? Number(!!app.stallObservations.get(right)) - Number(!!app.stallObservations.get(left)) : 0) || left.name.localeCompare(right.name, 'ko'); });
    var hasLayout = app.marketArchive.layouts(market, records).length > 0;
    var available = Object.keys(categories).filter(function (key) { return vendors.some(function (vendor) { return (vendor.category || 'other') === key; }); });
    var limit = 24;
    host.innerHTML = '<div class="national-section-heading"><h2>' + text('시장 내 가게들', 'Shops inside the market') + '</h2><span>' + vendors.length + text('개 점포 목록', ' shop listings') + '</span></div>' + (records.vendorsUnavailable ? '<p role="status" class="national-note">' + text('일부 점포 자료를 불러오지 못했습니다. 새로고침하면 다시 시도합니다.', 'Some shop files could not load. Refresh to try again.') + '</p>' : '') + (vendors.length ? '<form class="vendor-filters" role="search"><label>' + text('점포·상품·메뉴 검색', 'Search shops, products or menus') + '<input type="search" name="shop" placeholder="' + text('예: 생선, 반찬, 칼국수', 'e.g. fish, side dishes, noodles') + '" autocomplete="off"></label><label>' + text('취급 분류', 'Category') + '<select name="category"><option value="">' + text('전체 분류', 'All categories') + '</option>' + available.map(function (key) { return '<option value="' + key + '">' + text(categories[key][0], categories[key][1]) + '</option>'; }).join('') + '</select></label><button class="btn" type="reset">' + text('초기화', 'Clear filters') + '</button></form><p class="vendor-results national-note" role="status" aria-live="polite"></p><div class="verified-vendors shop-directory"></div><button type="button" class="btn vendor-more">' + text('점포 더 보기', 'Show more shops') + '</button>' : '<div class="national-empty"><h3>' + text('점포 목록을 확인 중입니다', 'Shop listings are not available yet') + '</h3></div>');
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
