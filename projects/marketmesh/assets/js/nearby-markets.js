(function () {
  'use strict';
  var app = window.MM;
  var vendorSearch = new WeakMap();
  var compareNames = new Intl.Collator('ko').compare;
  // Deliberately small vocabulary. Specific goods never expand from a category.
  var productAliases = { apple: ['사과', 'apple', 'apples', 'りんご', '苹果'], fruit: ['과일', '청과', '과실', 'fruit', 'fruits', '果物', '水果'] };
  var productPatterns = {};
  Object.keys(productAliases).forEach(function (kind) {
    productPatterns[kind] = new RegExp(productAliases[kind].map(function (alias) {
      // Keep English word boundaries: pineapple is not apple.
      return /^[a-z]+$/.test(alias) ? '(^|[^a-z])' + alias + '(?=$|[^a-z])' : alias;
    }).join('|'), 'i');
  });
  // A bounded set of recorded fruit names; boundaries keep 배추/감자 out.
  var fruitNames = /(?:^|[^a-z가-힣])(?:배|감|포도|딸기|귤|바나나|파인애플|pears?|persimmons?|grapes?|strawberr(?:y|ies)|mandarins?|bananas?|pineapples?)(?=$|[^a-z가-힣])/i;
  function normalize(value) { return String(value || '').normalize('NFKC').toLowerCase().replace(/서울특별시|서울시/g, '서울').replace(/\s+/g, ''); }
  function queryTerms(query) { return String(query || '').trim().split(/\s+/).map(normalize).filter(Boolean); }
  function productKind(term) { return Object.keys(productAliases).find(function (kind) { return productAliases[kind].includes(term); }); }
  function hasProduct(value, kind) {
    var text = String(value || '').normalize('NFKC').toLowerCase();
    return productPatterns[kind].test(text);
  }
  function productEvidence(item) {
    var goods = (item.products || []).concat(item.menu || []);
    Object.keys(item.translations || {}).forEach(function (locale) {
      var translated = item.translations[locale];
      goods = goods.concat(translated.products || [], translated.menu || []);
    });
    var text = goods.join(' ').normalize('NFKC'), apple = hasProduct(text, 'apple');
    // The mixed produce category is not evidence that a shop sells fruit.
    return { apple: apple, fruit: apple || hasProduct(text, 'fruit') || fruitNames.test(text) };
  }
  function names(item) {
    var profile = item.profile || item;
    return [item.name, profile.name].concat(Object.keys(profile.translations || {}).map(function (locale) { return profile.translations[locale].name; })).filter(Boolean).map(normalize);
  }
  function areaText(market) {
    return [market.province, app.national.provinceName ? app.national.provinceName(market.province, 'en') : '', market.district, market.address, market.landAddress].join(' ');
  }
  function matches(value, query) {
    var haystack = normalize(value);
    return String(query || '').trim().split(/\s+/).every(function (term) { return haystack.includes(normalize(term)); });
  }
  function select(records, state) {
    var query = normalize(state.query);
    var terms = queryTerms(state.query);
    var productKinds = terms.map(productKind);
    var productQuery = productKinds.some(Boolean);
    var origin = app.national.positioned(state.origin || {}) ? state.origin : null;
    var scope = query ? 'search' : state.mode === 'all' ? 'all' : state.mode === 'region' && (state.province || state.district) ? 'region' : origin ? 'nearby' : 'welcome';
    var vendors = records.vendors || [];
    var categoryPattern = { produce: /농산|과일|청과|채소|야채|produce|fruit|vegetable/i, seafood: /수산|생선|해산|seafood|fish/i, meat: /축산|정육|고기|meat|poultry/i, grocery: /반찬|식료|식품|쌀|잡곡|grocery|groceries|side dish/i, food: /음식|먹거리|식당|분식|국수|food|dining|restaurant/i, clothing: /의류|잡화|신발|양말|clothing|accessor|shoes/i, home: /가정용품|생활|주방|침구|home|kitchen/i }[state.category];
    var matchingShops = vendors.filter(function (vendor) {
      var market = records.byId[vendor.marketId];
      if (!market || state.category && vendor.category !== state.category && !(categoryPattern && categoryPattern.test((vendor.products || []).join(' ')))) return false;
      if (!query) return true;
      var marketTranslation = market && market.profile && market.profile.translations && market.profile.translations.en || {};
      var haystack = vendorSearch.get(vendor);
      if (!haystack || haystack.productSource !== vendor.products || haystack.aliasSource !== vendor.searchAliases) {
        haystack = {
          text: normalize([app.marketProfiles.searchText(vendor), market.name, marketTranslation.name, market.province, app.national.provinceName ? app.national.provinceName(market.province, 'en') : '', market.district].join(' ')),
          names: names(vendor), products: productEvidence(vendor), productSource: vendor.products, aliasSource: vendor.searchAliases
        };
        vendorSearch.set(vendor, haystack);
      }
      if (haystack.names.includes(query) || names(market).includes(query)) return true;
      return terms.every(function (term, index) { return productKinds[index] ? haystack.products[productKinds[index]] : haystack.text.includes(term); });
    });
    var shopMatches = new Set(matchingShops.map(function (vendor) { return vendor.marketId; }));
    records.content.forEach(function (item) { if (query && !productQuery && (item.shops || []).some(function (shop) { return matches(shop, state.query); })) shopMatches.add(item.marketId); });
    function marketMatches(market) {
      if (names(market).includes(query)) return true;
      if (!productQuery) return app.national.match(market, state.query);
      var products = productEvidence(market);
      return terms.every(function (term, index) { return productKinds[index] ? products[productKinds[index]] : app.national.match(market, term); });
    }
    var videoMarkets = new Set(records.posts.map(function (post) { return post.marketId; }));
    var radius = [1, 5, 10, 25].includes(Number(state.radius)) ? Number(state.radius) : 10;
    var sortByDistance = origin && (state.sort === 'distance' || (!state.sort && scope === 'nearby'));
    var radiusActive = origin && (state.mode === 'nearby' || scope === 'nearby');
    function withinRadius(entry) { return !radiusActive || (entry.distance !== null && entry.distance <= radius); }
    var markets = records.markets.map(function (market) {
      return { market: market, distance: origin && app.national.positioned(market) ? app.geo.haversine(origin, market) : null };
    }).filter(function (entry) {
      var market = entry.market;
      if (state.coverage === 'seoul' && market.province !== '서울특별시') return false;
      if (state.province && market.province !== state.province) return false;
      if (state.district && market.district !== state.district) return false;
      if (state.category && !shopMatches.has(market.id) && !(categoryPattern && categoryPattern.test((market.products || []).join(' ')))) return false;
      if (scope === 'welcome') return false;
      if (state.videos && !videoMarkets.has(market.id)) return false;
      if (scope === 'search') return marketMatches(market) || shopMatches.has(market.id);
      if (scope === 'region') return (!state.province || market.province === state.province) && (!state.district || market.district === state.district);
      return true;
    });
    // Shops inherit area/category/media eligibility, but not their market's radius.
    var eligibleMarketIds = new Set(markets.map(function (entry) { return entry.market.id; }));
    markets = markets.filter(withinRadius);
    function relevance(market) {
      if (!query) return state.coverage === 'seoul' && market.profile ? 1 : 0;
      return normalize(market.name) === query ? 4 : normalize(market.name).startsWith(query) ? 3 : shopMatches.has(market.id) ? 2 : 1;
    }
    markets.sort(function (left, right) {
      if (sortByDistance) {
        var difference = (left.distance === null ? Infinity : left.distance) - (right.distance === null ? Infinity : right.distance);
        if (difference && !Number.isNaN(difference)) return difference;
      }
      return relevance(right.market) - relevance(left.market) || compareNames(left.market.name, right.market.name) || compareNames(left.market.province, right.market.province);
    });
    var marketIds = new Set(markets.map(function (entry) { return entry.market.id; }));
    var tag = normalize(state.tag).replace(/^#+/, '');
    var content = records.content.filter(function (item) {
      if (!marketIds.has(item.marketId)) return false;
      if (tag && !(item.tags || []).some(function (value) { return normalize(value).includes(tag); })) return false;
      var market = records.byId[item.marketId];
      return scope !== 'search' || marketMatches(market) || (!productQuery && (item.shops || []).some(function (shop) { return matches(shop, state.query); }));
    });
    var selectedVendors = matchingShops.filter(function (vendor) { return eligibleMarketIds.has(vendor.marketId); }).map(function (vendor) {
      var market = records.byId[vendor.marketId];
      var vendorPositioned = app.national.positioned(vendor);
      var point = vendorPositioned ? vendor : app.national.positioned(market) ? market : null;
      return { vendor: vendor, market: market, distance: origin && point ? app.geo.haversine(origin, point) : null, distanceApproximate: Boolean(origin && point && !vendorPositioned), relevance: query && normalize(vendor.name) === query ? 1 : 0 };
    }).filter(withinRadius).sort(function (left, right) {
      if (sortByDistance) {
        var difference = (left.distance === null ? Infinity : left.distance) - (right.distance === null ? Infinity : right.distance);
        if (difference && !Number.isNaN(difference)) return difference;
      }
      return right.relevance - left.relevance || compareNames(left.vendor.name, right.vendor.name);
    });
    return { scope: scope, markets: markets, vendors: selectedVendors, content: content, videoMarkets: videoMarkets, radius: radius };
  }
  function resultType(selection, state) {
    var query = normalize(state.query);
    // A nearby shop may survive even when its parent market has no usable location.
    var entries = selection.markets.concat(selection.vendors);
    if (query && entries.some(function (entry) { return names(entry.market).includes(query); })) return 'markets';
    if (state.category && selection.vendors.length) return 'shops';
    if (!query) return 'markets';
    // Keep a product query on shops even when no recorded shop goods match.
    if (queryTerms(state.query).some(productKind)) return 'shops';
    if (entries.some(function (entry) { return matches(areaText(entry.market), state.query); })) return 'markets';
    return selection.vendors.length ? 'shops' : 'markets';
  }
  app.nearbyMarkets = { select: select, matches: matches, resultType: resultType };
})();
