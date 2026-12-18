(function () {
  'use strict';
  var app = window.MM, entries = new Map(), states = new WeakMap(), activeRecords;
  var esc = app.dom.esc;
  function text(ko, en, ja, zh) { return ({ ko: ko, en: en, ja: ja || en, zh: zh || en })[app.i18n.lang] || ko; }
  // Display translations for reviewed labels; unknown open-vocabulary labels retain their original text.
  var productNames = {
    '감': ['Persimmon', '柿', '柿子'], '감말랭이': ['Dried persimmon strips', '干し柿スライス', '柿子干'],
    '감자': ['Potato', 'じゃがいも', '土豆'], '고구마': ['Sweet potato', 'さつまいも', '红薯'],
    '귤': ['Mandarin', 'みかん', '橘子'], '당근': ['Carrot', 'にんじん', '胡萝卜'],
    '라임': ['Lime', 'ライム', '青柠'], '레몬': ['Lemon', 'レモン', '柠檬'],
    '멜론': ['Melon', 'メロン', '甜瓜'], '무': ['Radish', '大根', '萝卜'],
    '무화과': ['Fig', 'いちじく', '无花果'], '바나나': ['Banana', 'バナナ', '香蕉'],
    '방울토마토': ['Cherry tomato', 'ミニトマト', '小番茄'], '배': ['Pear', '梨', '梨'],
    '배추': ['Napa cabbage', '白菜', '大白菜'], '번데기': ['Silkworm pupae', '蚕のさなぎ', '蚕蛹'],
    '블루베리': ['Blueberry', 'ブルーベリー', '蓝莓'], '사과': ['Apple', 'りんご', '苹果'],
    '삼계탕 재료': ['Samgyetang ingredients', 'サムゲタンの材料', '参鸡汤配料'],
    '생강': ['Ginger', '生姜', '生姜'], '석류': ['Pomegranate', 'ざくろ', '石榴'],
    '수박': ['Watermelon', 'すいか', '西瓜'], '시금치': ['Spinach', 'ほうれん草', '菠菜'],
    '아보카도': ['Avocado', 'アボカド', '牛油果'], '약초': ['Herbs', '薬草', '草药'],
    '양파': ['Onion', '玉ねぎ', '洋葱'], '오렌지': ['Orange', 'オレンジ', '橙子'],
    '오리구이(메뉴 표기)': ['Grilled duck (menu)', '鴨焼き（メニュー表記）', '烤鸭（菜单标注）'],
    '오리구이·소주 세트(메뉴 표기)': ['Grilled duck & soju set (menu)', '鴨焼き・焼酎セット（メニュー表記）', '烤鸭烧酒套餐（菜单标注）'],
    '오이': ['Cucumber', 'きゅうり', '黄瓜'], '용과': ['Dragon fruit', 'ドラゴンフルーツ', '火龙果'],
    '자두': ['Plum', 'すもも', '李子'], '쪽파': ['Scallion', '小ねぎ', '小葱'],
    '키위': ['Kiwi', 'キウイ', '猕猴桃'], '토마토': ['Tomato', 'トマト', '番茄'],
    '파인애플': ['Pineapple', 'パイナップル', '菠萝'], '파파야': ['Papaya', 'パパイヤ', '木瓜'],
    '파프리카': ['Bell pepper', 'パプリカ', '彩椒'], '포도': ['Grape', 'ぶどう', '葡萄'],
    '과일': ['Fruit', '果物', '水果'], '채소': ['Vegetables', '野菜', '蔬菜'],
    '야채': ['Vegetables', '野菜', '蔬菜'], '농산물': ['Farm produce', '農産物', '农产品']
  };
  function productLabel(value, locale) {
    var translated = productNames[value], index = ['en', 'ja', 'zh'].indexOf(locale || app.i18n.lang);
    return translated && index >= 0 ? translated[index] : value;
  }
  function nameText(value) { return value.normalize('NFKC').replace(/\s+/gu, ''); }
  function specificNameValid(price) {
    if (price.specificName == null) return price.nameEvidenceText == null;
    return nonempty(price.specificName) && price.specificName.length <= 80 &&
      !/[\[\]?？]|판독불가|판독 불|불명|가림/.test(price.specificName) &&
      nonempty(price.nameEvidenceText) && nonempty(price.signText) &&
      nameText(price.nameEvidenceText).includes(nameText(price.specificName)) &&
      nameText(price.signText).includes(nameText(price.nameEvidenceText));
  }
  function localPhoto(url) { return typeof url === 'string' && /^assets\/img\/stalls\/observed\/[a-z0-9-]+\.(?:jpg|webp)$/.test(url); }
  function source(url) { try { var parsed = new URL(url); return parsed.protocol === 'https:' && !parsed.username && !parsed.password; } catch (error) { return false; } }
  function photoSourceValid(photo) {
    if (!Object.prototype.hasOwnProperty.call(photo, 'privacy')) return source(photo.source);
    var privacy = photo.privacy;
    if (!privacy || typeof privacy !== 'object' || Array.isArray(privacy) || privacy.status !== 'reviewed' || privacy.method !== 'local-face-blur' ||
        typeof privacy.reviewedAt !== 'string' || privacy.reviewedAt.length !== 10 || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(privacy.reviewedAt) ||
        !Number.isSafeInteger(privacy.faceCount) || privacy.faceCount < 0) return false;
    var reviewed = new Date(privacy.reviewedAt + 'T00:00:00.000Z');
    if (!Number.isFinite(reviewed.getTime()) || reviewed.getUTCFullYear() < 1 || reviewed.toISOString().slice(0, 10) !== privacy.reviewedAt) return false;
    return localPhoto(photo.url) && photo.url.endsWith('.webp') && localPhoto(photo.fullUrl) && photo.fullUrl.endsWith('.webp') && photo.source === photo.fullUrl;
  }
  function nonempty(value) { return typeof value === 'string' && !!value.trim(); }
  function nameTokens(value) { return value.normalize('NFKC').replace(/\p{P}/gu, ' ').split(/\s+/u).filter(Boolean); }
  function identityMatches(name, evidence) {
    if (!nonempty(name) || !nonempty(evidence)) return false;
    var target = nameTokens(name).join(''), tokens = nameTokens(evidence);
    if (!target) return false;
    // Whole-name token sequence: spacing/punctuation may differ, spelling may not.
    return tokens.some(function (_, start) {
      var joined = '';
      for (var i = start; i < tokens.length; i++) {
        joined += tokens[i];
        if (joined === target) return true;
        if (joined.length >= target.length) break;
      }
      return false;
    });
  }
  function signAmounts(value) {
    var amounts = new Set(), scales = { '만': 10000, '천': 1000, '백': 100, '십': 10 };
    var digits = { '일': 1, '이': 2, '삼': 3, '사': 4, '오': 5, '육': 6, '칠': 7, '팔': 8, '구': 9 };
    if (typeof value !== 'string') return amounts;
    value = value.normalize('NFKC');
    // Keep in parity with publication sign_amounts; never match inside a number.
    var pattern = /(?<![0-9A-Za-z가-힣.,+\-])((?:[0-9]+|[일이삼사오육칠팔구])?[만천백십](?:[ \t]*(?:[0-9]+|[일이삼사오육칠팔구])?[만천백십])*(?:[ \t]*[0-9]+)?|[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)([ \t]*원)?(?![0-9A-Za-z가-힣,]|\.[0-9])/g;
    for (var match of value.matchAll(pattern)) {
      var expression = match[1].replace(/\s/g, ''), amount = 0;
      if (!/[만천백십]/.test(expression)) amount = Number(expression.replace(/,/g, ''));
      else {
        var previous = 10000000, consumed = 0;
        for (var part of expression.matchAll(/([0-9]+|[일이삼사오육칠팔구])?([만천백십])|([0-9]+)/g)) {
          if (part.index !== consumed) break;
          consumed = part.index + part[0].length;
          if (part[2]) {
            var scale = scales[part[2]], coefficient = digits[part[1]] || (part[1] ? Number(part[1]) : 1);
            if (scale >= previous || coefficient < 1) { consumed = -1; break; }
            amount += coefficient * scale; previous = scale;
          } else if (Number(part[3]) < previous) amount += Number(part[3]);
          else { consumed = -1; break; }
        }
        if (consumed !== expression.length) continue;
      }
      if ((amount >= 100 || match[2]) && !/^\s*(?:kg|g|개|팩|근|알|송이|박스|상자|바구니|접시|마리|망)/i.test(value.slice(match.index + match[0].length))) amounts.add(amount);
    }
    return amounts;
  }
  function phoneValid(entry, ids) {
    if (entry.additionalPhones !== undefined) {
      if (typeof entry.phone !== 'string' || !Array.isArray(entry.additionalPhones)) return false;
      var seen = new Set([entry.phone.replace(/[^0-9]/g, '')]);
      if (!entry.additionalPhones.every(function (item) {
        if (!item || typeof item.phone !== 'string' || item.additionalPhones !== undefined || !phoneValid(item, ids)) return false;
        var digits = item.phone.replace(/[^0-9]/g, '');
        if (seen.has(digits)) return false;
        seen.add(digits); return true;
      })) return false;
    }
    if (entry.phone == null) return true;
    if (typeof entry.phone !== 'string' || !/^[0-9()\s.+-]+$/.test(entry.phone)) return false;
    var digits = entry.phone.replace(/[^0-9]/g, '');
    return /^(?:02[0-9]{7,8}|0[13-9][0-9]{8,9})$/.test(digits) && Array.isArray(entry.phoneEvidence) && entry.phoneEvidence.length > 0 && entry.phoneEvidence.every(function (item) {
      return item && ids.has(item.photoId) && nonempty(item.text) && item.text.replace(/[^0-9]/g, '').includes(digits) && nonempty(item.reason);
    });
  }
  function valid(entry) {
    if (!entry || entry.status !== 'reviewed' || typeof entry.vendorId !== 'string' || typeof entry.name !== 'string' || !entry.name.trim() || typeof entry.marketId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewedAt || '') || !Array.isArray(entry.identityEvidence) || !entry.identityEvidence.length || !Array.isArray(entry.photos) || !entry.photos.length || !Array.isArray(entry.products) || !entry.products.every(function (value) { return typeof value === 'string' && value.trim(); })) return false;
    var ids = new Set();
    if (!entry.photos.every(function (photo) {
      if (!photo || !photo.id || ids.has(photo.id) || !localPhoto(photo.url) || !photoSourceValid(photo) || typeof photo.alt !== 'string' || !photo.alt.includes(entry.name) || !photo.credit || !Number.isInteger(photo.width) || !Number.isInteger(photo.height) || photo.width < 1 || photo.height < 1) return false;
      if (photo.fullUrl && !localPhoto(photo.fullUrl)) return false;
      if (photo.capturedAt !== null && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(photo.capturedAt || '')) return false;
      ids.add(photo.id); return true;
    })) return false;
    if (!entry.identityEvidence.every(function (evidence) { return evidence && ids.has(evidence.photoId) && identityMatches(entry.name, evidence.text); }) || !phoneValid(entry, ids)) return false;
    if (entry.listingBasis !== undefined && !nonempty(entry.listingBasis)) return false;
    if (entry.marketMatchEvidence !== undefined) {
      var evidence = entry.marketMatchEvidence;
      if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence) || evidence.photographs !== undefined && (!Array.isArray(evidence.photographs) || !evidence.photographs.every(function (item) { return item && ids.has(item.photoId); }))) return false;
    }
    return Array.isArray(entry.prices) && entry.prices.every(function (price) {
      return price && price.status === 'reviewed' && ids.has(price.photoId) && entry.products.includes(price.product) && specificNameValid(price) && Number.isSafeInteger(price.amountWon) && price.amountWon > 0 && price.amountWon < 10000000 && signAmounts(price.signText).has(price.amountWon) && typeof price.associationEvidence === 'string' && !!price.associationEvidence.trim() && (price.unitText === null || typeof price.unitText === 'string' && !!price.unitText.trim() && price.signText.includes(price.unitText));
    });
  }
  function get(vendor) {
    var entry = vendor && (entries.get(vendor.id) || app.stallObservations.lookupPreview?.(vendor));
    return entry && entry.marketId === vendor.marketId && entry.name === vendor.name ? entry : null;
  }
  function photoEntry(vendor) {
    var entry = get(vendor);
    if (!entry) return null;
    var image = Object.assign({}, entry.photos[0], { title: entry.name, checkedAt: entry.reviewedAt });
    return { vendorId:entry.vendorId, marketId:entry.marketId, name:entry.name, image:image,
      summary:entry.products.map(function (value) { return productLabel(value); }).join(' · '),
      sources:[{title:entry.name, url:image.source}], observation:true };
  }
  function gallery(vendor) {
    const entry = get(vendor);
    if (!entry) return '';
    const photo = entry.photos[0];
    const thumbs = entry.photos.length === 1 ? '' : '<div class="stall-photo-thumbnails" role="group" aria-label="' +
      text('사진 선택', 'Choose a photo', '写真を選択', '选择照片') + '">' +
      entry.photos.map((item,i) => '<button type="button" data-stall-photo="' + esc(item.id) +
        '" aria-pressed="' + (i === 0) + '" aria-label="' + text('사진 ', 'Photo ', '写真 ', '照片 ') +
        (i+1) + '"><img src="' + esc(item.url) + '" alt="" width="100" height="80" loading="lazy"></button>').join('') + '</div>';
    return '<section class="stall-photo-gallery" data-stall-gallery="' + esc(entry.vendorId) + '" aria-label="' +
      text('가게 사진', 'Shop photos', '店舗の写真', '店铺照片') + '"><figure>' +
      '<a class="stall-photo-full" href="' + esc(photo.fullUrl || photo.url) + '" target="_blank" rel="noopener" aria-label="' +
      text('사진 크게 보기', 'Enlarge photo', '写真を拡大', '查看大图') + '"><img src="' + esc(photo.url) +
      '" alt="' + esc(entry.name) + '" width="' + photo.width + '" height="' + photo.height + '" decoding="async"></a>' +
      '<figcaption' + (source(photo.source) ? '' : ' hidden') + '><a data-stall-photo-source href="' +
      esc(photo.source) + '" target="_blank" rel="noopener noreferrer">' + (source(photo.source) ? esc(photo.credit) : '') +
      '</a></figcaption></figure>' + thumbs + '</section>';
  }

  // A picture represents the product at this stall, never a specific offer or quantity.
  function snapshots(entry) {
    const photos = new Set(entry.photos.map(p => p.id));
    const owner = entry.sourceVendorId || entry.vendorId;
    const groups = new Map();
    for (const item of window.marketMeshProducts || []) {
      if (item.vendor !== owner || !photos.has(item.photo) || !entry.products.includes(item.product) ||
          !/^assets\/img\/stalls\/products\/photo-\d+-[a-f0-9]{12}\.webp$/.test(item.url)) continue;
      if (!groups.has(item.product)) groups.set(item.product, []);
      groups.get(item.product).push(item);
    }
    for (const items of groups.values()) items.sort((a,b) => b.size - a.size);
    return groups;
  }

  function unitLabel(raw) {
    if (!raw || app.i18n.lang === 'ko') return raw || '';
    const unit = raw.replace(/^한/, '1').replace('상자','박스');
    if (unit === '반마리') return text(raw, 'Half duck', '半羽', '半只');
    if (unit === '1접시+소주') return text(raw, '1 plate + soju', '1皿と焼酎', '1盘和烧酒');
    const match = unit.match(/^(\d+)(.+)$/);
    if (!match) return raw;
    const n = Number(match[1]);
    const names = {
      '개':['piece','pieces','個','个'], '알':['piece','pieces','個','个'],
      '송이':['bunch','bunches','房','串'], '팩':['pack','packs','パック','盒'],
      '박스':['box','boxes','箱','箱'], '바구니':['basket','baskets','かご','篮'],
      '무더기':['pile','piles','山','堆'], '근':['geun','geun','斤','韩斤'],
      'kg':['kg','kg','kg','公斤'], '마리':['duck','ducks','羽','只']
    }[match[2]];
    return names ? text(raw, n + ' ' + names[n === 1 ? 0 : 1], n + names[2], n + names[3]) : raw;
  }

  function pricePeriod(entry) {
    if (!entry.prices.length) return '';
    const months = new Map(entry.photos.map(p => [p.id, p.capturedAt?.slice(0,7)]));
    const offered = new Set(entry.prices.map(p => months.get(p.photoId)));
    const month = Array.from(offered)[0];
    if (offered.size !== 1 || !month) return text('참고 가격','Guide prices','参考価格','参考价格');
    const [year,num] = month.split('-').map(Number);
    if (!(num >= 1 && num <= 12)) return text('참고 가격','Guide prices','参考価格','参考价格');
    const en = new Date(year, num-1, 1).toLocaleDateString('en-US', {month:'short', year:'numeric'});
    return text(year + '년 ' + num + '월 가격', en + ' prices', year + '年' + num + '月の価格', year + '年' + num + '月价格');
  }

  function offerList(offers) {
    const groups = new Map();
    for (const offer of offers) {
      const label = [offer.specificName, unitLabel(offer.unitText)].filter(Boolean).join(' · ');
      if (!groups.has(label)) groups.set(label, new Set());
      groups.get(label).add(offer.amountWon);
    }
    const rows = Array.from(groups, ([label, amounts]) => {
      const prices = Array.from(amounts).sort((a,b) => a-b).map(n =>
        '<span class="observed-price-amount">' + (app.i18n.lang === 'ko'
          ? n.toLocaleString('ko-KR') + '원' : '₩' + n.toLocaleString('en-US')) + '</span>');
      return '<div class="observed-offer">' + (label ? '<span class="observed-price-unit">' + esc(label) + '</span>' : '') +
        '<span class="observed-amounts">' + prices.join('<span class="price-dot"> · </span>') + '</span></div>';
    });
    if (rows.length <= 3) return rows.join('');
    return rows.slice(0,2).join('') + '<details class="observed-more"><summary>' +
      text('가격 더 보기', 'More prices', '他の価格', '更多价格') + ' (' + (rows.length-2) + ')</summary>' + rows.slice(2).join('') + '</details>';
  }

  function prices(vendor) {
    const entry = get(vendor);
    if (!entry || !entry.products.length) return '';
    const pics = snapshots(entry);
    const products = Array.from(new Set(entry.products)).map(name => ({
      name, pictures:pics.get(name) || [], offers:entry.prices.filter(p => p.product === name)
    })).sort((a,b) => Number(!!b.pictures.length)-Number(!!a.pictures.length) || Number(!!b.offers.length)-Number(!!a.offers.length));
    const period = pricePeriod(entry);
    return '<section class="observed-prices"><div class="observed-prices-heading"><h2>' +
      text('판매 품목','Products','商品','商品') + '</h2>' + (period ? '<span>' + esc(period) + '</span>' : '') +
      '</div><div class="observed-price-grid">' + products.map(item => {
        const label = esc(productLabel(item.name)), thumb = item.pictures[0];
        const photo = thumb ? '<button type="button" class="product-snapshot" data-product="' + esc(item.name) +
          '" aria-label="' + esc(text('사진 크게 보기', 'Enlarge', '拡大', '放大')) + ' · ' + label +
          '"><img width="112" height="112" src="' + esc(thumb.url) + '" alt="' + label + '" loading="lazy"></button>' : '';
        return '<article class="observed-price">' + photo + '<div class="observed-product"><h3>' + label +
          '</h3>' + offerList(item.offers) + '</div></article>';
      }).join('') + '</div></section>';
  }

  function teaser(vendor) {
    const entry = get(vendor);
    if (!entry) return '';
    return '<a class="observed-stall-teaser" href="shop.html?s=' + encodeURIComponent(vendor.id) +
      '"><img src="' + esc(entry.photos[0].url) + '" alt="' + esc(entry.name) + '" width="600" height="450" loading="lazy"></a>';
  }

  function enlarge(trigger, photos) {
    if (!photos?.length) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'product-lightbox';
    const name = productLabel(trigger.dataset.product);
    dialog.setAttribute('aria-label', name);
    dialog.innerHTML = '<div class="product-lightbox-head"><strong>' + esc(name) +
      '</strong><button type="button" autofocus aria-label="' + text('닫기','Close','閉じる','关闭') +
      '">×</button></div><img alt="' + esc(name) + '" width="400" height="400">' +
      (photos.length > 1 ? '<div class="product-lightbox-controls"><button type="button" aria-label="' +
        text('이전 사진','Previous photo','前の写真','上一张') + '">‹</button><span aria-live="polite"></span>' +
        '<button type="button" aria-label="' + text('다음 사진','Next photo','次の写真','下一张') + '">›</button></div>' : '');
    const [close, prev, next] = dialog.querySelectorAll('button');
    let index = 0;
    function move(step) {
      index = (index + step + photos.length) % photos.length;
      dialog.querySelector('img').src = photos[index].url;
      if (prev) dialog.querySelector('span').textContent = (index + 1) + ' / ' + photos.length;
    }
    if (prev) {
      prev.onclick = () => move(-1);
      next.onclick = () => move(1);
      dialog.onkeydown = e => {
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      };
    }
    close.onclick = () => dialog.close();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    dialog.onclose = () => { dialog.remove(); if (trigger.isConnected) trigger.focus({preventScroll:true}); };
    document.body.append(dialog);
    move(0);
    dialog.showModal();
  }

  function bind(host, vendor) {
    const entry = get(vendor), galleryHost = host.querySelector('[data-stall-gallery]');
    if (!entry || !galleryHost) return;
    const pictures = snapshots(entry);
    host.querySelectorAll('.product-snapshot').forEach(button => {
      button.onclick = () => enlarge(button, pictures.get(button.dataset.product));
      const img = button.querySelector('img');
      const hide = () => { button.hidden = true; };
      img.onerror = hide;
      if (img.complete && !img.naturalWidth) hide();
    });
    const link = galleryHost.querySelector('.stall-photo-full'), image = link.querySelector('img');
    const credit = galleryHost.querySelector('[data-stall-photo-source]');
    const thumbs = galleryHost.querySelectorAll('[data-stall-photo]');
    thumbs.forEach(button => {
      button.onclick = () => {
        const photo = entry.photos.find(p => p.id === button.dataset.stallPhoto);
        if (!photo) return;
        link.href = photo.fullUrl || photo.url;
        image.hidden = false;
        image.src = photo.url;
        image.width = photo.width;
        image.height = photo.height;
        credit.parentElement.hidden = !source(photo.source);
        credit.textContent = source(photo.source) ? photo.credit : '';
        credit.href = photo.source;
        thumbs.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      };
    });
    galleryHost.querySelectorAll('img').forEach(img => {
      img.onerror = () => { img.hidden = true; };
    });
  }
  function reconcile(records) {
    var state = states.get(records);
    if (!state) return records;
    if (!state.pending.length) {
      if (activeRecords === records) entries = new Map();
      records.stallObservations = [];
      return records;
    }
    var attached = new Map(), byId = new Map(), aliases = new Map();
    records.vendors.forEach(function (vendor) {
      byId.set(vendor.id, vendor);
      (vendor.voucherEvidence || []).forEach(function (evidence) {
        if (evidence.dataset !== 'onnuri' || !evidence.listingId) return;
        var id = evidence.listingId;
        aliases.set(id, aliases.has(id) && aliases.get(id) !== vendor ? null : vendor);
      });
    });
    state.pending.forEach(function (entry) {
        var vendor = byId.get(entry.vendorId) || aliases.get(entry.vendorId);
        if (!vendor && entry.newVendor === true && /^photo-stall-[a-z0-9-]+$/.test(entry.vendorId)) {
          vendor = { id: entry.vendorId, marketId: entry.marketId, name: entry.name, products: [], menu: [], category: entry.category || 'produce', phone: null, address: null, stall: null, source: { title: 'MarketMesh 제공 점포 사진', url: entry.photos[0].source }, checkedAt: entry.reviewedAt };
          records.vendors.push(vendor);
          byId.set(vendor.id, vendor);
        }
        if (!vendor || vendor.marketId !== entry.marketId || nameTokens(vendor.name).join('') !== nameTokens(entry.name).join('') || attached.has(vendor.id)) return;
        vendor.products = Array.from(new Set(vendor.products.concat(entry.products)));
        // Keep broad products intact; only reviewed sign names become extra search terms.
        vendor.searchAliases = Array.from(new Set((Array.isArray(vendor.searchAliases) ? vendor.searchAliases : []).concat(entry.prices.filter(function (price) { return price.specificName; }).flatMap(function (price) { return [price.specificName, price.specificName + ' ' + price.product]; }))));
        vendor.translations = Object.assign({}, vendor.translations);
        ['en', 'ja', 'zh'].forEach(function (locale) {
          var prior = vendor.translations[locale] || {};
          var existingProducts = prior.products || vendor.products.map(function (value) { return productLabel(value, locale); });
          vendor.translations[locale] = Object.assign({}, prior, { products: Array.from(new Set(existingProducts.concat(entry.products.map(function (value) { return productLabel(value, locale); })))) });
        });
        if (entry.phone && entry.phoneEvidence && !vendor.phone) vendor.phone = entry.phone;
        var resolved = Object.assign({}, entry, { vendorId: vendor.id, name: vendor.name });
        if (vendor.id !== entry.vendorId) resolved.sourceVendorId = entry.vendorId;
        attached.set(vendor.id, resolved);
    });
    if (activeRecords === records) entries = attached;
    records.stallObservations = Array.from(attached.values());
    return records;
  }
  app.stallObservations = {
    valid: valid, get: get, photoEntry: photoEntry, gallery: gallery, prices: prices, teaser: teaser, bind: bind, reconcile: reconcile,
    attach: async function (records, pack) {
      activeRecords = records; entries = new Map();
      var accepted = pack && pack.schemaVersion === 1 && Array.isArray(pack.stalls) ? pack.stalls.filter(function (entry) { return valid(entry) && records.byId[entry.marketId]; }) : [];
      states.set(records, { pending: accepted });
      reconcile(records);
      await Promise.all(Array.from(new Set(accepted.map(function (entry) { return entry.marketId; }))).map(async function (id) {
        try { await app.national.loadVendors(records, id); }
        catch (error) { /* Retain pending entries; a later successful load reconciles them. */ }
      }));
      return reconcile(records);
    }
  };
})();
