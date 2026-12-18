(function () {
  'use strict';
  var app = window.MM;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  var cached;
  var provinceNames = { '서울특별시': 'Seoul', '부산광역시': 'Busan', '대구광역시': 'Daegu', '인천광역시': 'Incheon', '광주광역시': 'Gwangju', '대전광역시': 'Daejeon', '울산광역시': 'Ulsan', '세종특별자치시': 'Sejong', '경기도': 'Gyeonggi', '강원특별자치도': 'Gangwon', '충청북도': 'North Chungcheong', '충청남도': 'South Chungcheong', '전북특별자치도': 'Jeonbuk', '전라남도': 'South Jeolla', '경상북도': 'North Gyeongsang', '경상남도': 'South Gyeongsang', '제주특별자치도': 'Jeju' };
  var mediaFiles = ['seoul-media-en', 'seoul-media-ko', 'seoul-media-world', 'media-expansion-national', 'media-discovery-20261026', 'market-visits-youtube-ko', 'market-visits-youtube-en', 'market-visits-social', 'social-expansion-x', 'social-expansion-tiktok', 'social-expansion-asia', 'media-ja-zh-20261028', 'social-previews'];
  var vendorFiles = ['vendor-research-seoul', 'vendor-research-wonju', 'vendor-research-national', 'vendor-research-yeongdeungpo', 'vendor-expansion-wonju', 'vendor-expansion-seoul', 'vendor-expansion-metro', 'vendor-expansion-regions', 'vendor-seoul-official-20261028'];
  var sourceFiles = ['markets', 'market-extras', 'market-websites', 'market-official-social', 'market-archive', 'seoul-market-profiles', 'seoul-social-posts', 'market-context-expansion', 'onnuri-summary', 'stall-observations'].concat(mediaFiles, vendorFiles);
  var vendorRequests = new Map();
  var vendorStates = new WeakMap();
  var marketMediaRequests = new WeakMap();
  function fetchMarketMedia(marketId) {
    // Optional in-page enrichment shares the asset-loading window. The deadline
    // covers response bodies too, even when fetch ignores AbortController.
    if (typeof setTimeout !== 'function' || typeof clearTimeout !== 'function') return Promise.resolve(null);
    return new Promise(function (resolve) {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var settled = false;
      function finish(data) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(data);
      }
      var timer = setTimeout(function () {
        finish(null);
        if (controller) controller.abort();
      }, 2000);
      // Some asset-only test fetchers throw synchronously for API paths.
      Promise.resolve().then(function () {
        return fetch('/api/market-media' + (marketId ? '?marketId=' + encodeURIComponent(marketId) : ''), { cache: 'no-store', signal: controller ? controller.signal : undefined });
      }).then(function (response) {
        return response.ok ? response.json() : null;
      }).then(finish, function () { finish(null); });
    });
  }
  function mediaDate(value, timestamp) {
    if (typeof value !== 'string') return NaN;
    var day = value.slice(0, 10);
    var date = new Date(day + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return NaN;
    if (!timestamp && value === day) return date.getTime();
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return NaN;
    return Date.parse(value);
  }
  function mediaURL(value) {
    if (typeof value !== 'string' || !value.startsWith('https://') || /[\s<>"'\\\u0000-\u001f\u007f]/.test(value)) return null;
    try {
      var url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
    } catch (error) { return null; }
  }
  function mediaVideoURL(value, videoId) {
    var url = mediaURL(value);
    if (!url || typeof videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
    if (url.hostname === 'youtu.be') return url.pathname.replace(/\/$/, '') === '/' + videoId ? url.href : null;
    if (!['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
    if (url.pathname === '/watch') return url.searchParams.getAll('v').length === 1 && url.searchParams.get('v') === videoId ? url.href : null;
    return new RegExp('^/(shorts|embed|live)/' + videoId + '/?$').test(url.pathname) ? url.href : null;
  }
  function mergeMarketMedia(data, byId, posts, links, marketId) {
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.posts) || !Array.isArray(data.links) || (data.updatedAt !== null && !Number.isFinite(mediaDate(data.updatedAt, true)))) return null;
    var now = Date.now();
    var maxAge = 30 * 24 * 60 * 60 * 1000;
    var added = [];
    function validate(item, video) {
      if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.marketId !== 'string' || !byId[item.marketId] || byId[item.marketId].id !== item.marketId) return null;
      if (marketId && item.marketId !== marketId) return null;
      if (['id', 'title', 'languageEvidence', 'matchEvidence'].some(function (field) { return typeof item[field] !== 'string' || !item[field].trim(); }) || !['ko', 'en', 'ja', 'zh'].includes(item.language)) return null;
      var fetched = mediaDate(item.fetchedAt, true), expires = mediaDate(item.expiresAt, true), published = mediaDate(item.publishedAt, false);
      if (![fetched, expires, published].every(Number.isFinite) || fetched > now || fetched < now - maxAge || expires <= now || expires <= fetched || expires - fetched > maxAge || published > fetched) return null;
      var source;
      if (video) {
        if (item.provider !== 'youtube' || item.platform !== 'youtube' || (item.kind !== undefined && item.kind !== 'video') || item.languageBasis !== 'creator-audio-metadata') return null;
        source = mediaVideoURL(item.source, item.videoId);
      } else {
        if (item.provider !== 'naver' || item.kind !== 'article' || (item.platform !== undefined && item.platform !== 'web') || item.languageBasis !== 'article-text' || item.language !== 'ko') return null;
        var url = mediaURL(item.url);
        source = url && url.href;
      }
      if (!source) return null;
      // Copy only the supported source fields. Automated metadata never grants
      // featured visits, verified images, language-neutral playback or overrides.
      var result = {};
      ['id', 'marketId', 'provider', 'title', 'language', 'languageBasis', 'languageEvidence', 'matchEvidence', 'fetchedAt', 'expiresAt'].forEach(function (field) { result[field] = item[field]; });
      ['originalTitle', 'author', 'publisher', 'context', 'summary'].forEach(function (field) { if (typeof item[field] === 'string') result[field] = item[field]; });
      if (item.summaryLanguage === item.language) result.summaryLanguage = item.language;
      // Existing cards consume a source publication day, never a retrieval date.
      result.publishedAt = item.publishedAt.slice(0, 10);
      if (video) { result.platform = 'youtube'; result.videoId = item.videoId; result.source = source; }
      else { result.kind = 'article'; result.platform = 'web'; result.url = source; result.sourceAccess = 'search-index-only'; }
      return result;
    }
    function identity(item, video) {
      var market = byId[item.marketId];
      var url = !video && mediaURL(item.url);
      return JSON.stringify([video ? item.videoId : url ? url.href : item.url, market ? market.id : item.marketId, item.language]);
    }
    [[data.posts, posts, true], [data.links, links, false]].forEach(function (group) {
      var incoming = group[0], existing = group[1], video = group[2];
      var seen = new Set(existing.map(function (item) { return identity(item, video); }));
      incoming.slice(0, marketId ? 60 : 500).forEach(function (item) {
        var accepted = validate(item, video);
        if (!accepted) return;
        var key = identity(accepted, video);
        if (seen.has(key)) return;
        seen.add(key);
        existing.push(accepted);
        added.push(accepted);
      });
    });
    return added;
  }
  function contentRecord(item, byId) {
    var market = byId[item.marketId];
    return Object.assign({}, item, {
      id: item.id || market.id + ':' + (item.source || item.url),
      contentType: item.platform === 'youtube' ? 'video' : /social|channel|채널|SNS|블로그/i.test(item.kind) ? 'social' : /article|news|기사|보도|뉴스/i.test(item.kind) ? 'article' : 'guide',
      location: { basis: 'market-record', coordinates: app.national.positioned(market) ? [market.lng, market.lat] : null, address: market.address || market.landAddress, source: market.source, asOf: market.asOf }
    });
  }
  function fetchVendors(name) {
    if (!vendorRequests.has(name)) vendorRequests.set(name, fetch('assets/data/' + name + '.json?v=20261026', { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('Onnuri data unavailable');
      return response.json();
    }).catch(function (error) { vendorRequests.delete(name); throw error; }));
    return vendorRequests.get(name);
  }
  function setOnnuriSummary(records, summary) {
    if (!summary || summary.schemaVersion !== 1 || !summary.totals || !Array.isArray(summary.marketColumns) || !Array.isArray(summary.markets) || !summary.source || !app.national.safeLink(summary.source.url)) throw new Error('Invalid Onnuri summary');
    var byMarket = Object.create(null);
    summary.markets.forEach(function (row) {
      var entry = Object.fromEntries(summary.marketColumns.map(function (field, index) { return [field, row[index]]; }));
      if (!records.byId[entry.marketId] || !Number.isInteger(entry.rawRowCount) || !Number.isInteger(entry.uniqueListingCount) || entry.rawRowCount < entry.uniqueListingCount) throw new Error('Invalid Onnuri coverage');
      entry.dataset = 'onnuri'; entry.status = 'partial'; entry.loaded = false;
      entry.source = summary.source; entry.checkedAt = summary.importedAt;
      entry.sourceDate = summary.sourceDate; entry.sourceDateBasis = summary.sourceDateBasis; entry.pageDateMismatch = summary.pageDateMismatch;
      entry.note = '온누리 원본 ' + entry.rawRowCount + '행 · 구분된 원본 목록 ' + entry.uniqueListingCount + '개 · 기존 점포 연결 ' + entry.curatedMatchCount + '개. 고유 사업체·현재 영업의 전수조사가 아닙니다. ' + summary.caveat;
      entry.translations = { en: { note: entry.rawRowCount + ' original Onnuri rows; ' + entry.uniqueListingCount + ' distinct source listings; ' + entry.curatedMatchCount + ' attached to curated shops. Listings are not verified unique businesses or a current tenant census. The page reports 125,589 rows; the downloaded file has 225,803. ' + summary.sourceDate + ' is a page date, not a verified row date.' } };
      byMarket[entry.marketId] = entry;
    });
    records.onnuri = Object.assign({}, summary, { byMarket: byMarket, unavailable: false, catalogLoaded: false, loadErrors: [] });
    records.vendorCoverage = records.vendorCoverage.filter(function (entry) { return entry.dataset !== 'onnuri'; }).concat(Object.values(byMarket));
  }
  function applyVendors(records, data, marketId, state) {
    var fields = ['id', 'marketId', 'name', 'productsRaw', 'paperVoucher', 'digitalVoucher', 'registrationYear', 'sourceMarketName', 'region', 'sourceRows', 'matchStatus', 'curatedId', 'matchReview', 'category'];
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.columns) || !Array.isArray(data.rows) || fields.some(function (field, index) { return data.columns[index] !== field; }) || (marketId && data.marketId !== marketId)) throw new Error('Invalid Onnuri pack');
    // Validate the complete pack before mutating the shared records.
    var rows = data.rows.map(function (row) {
      var item = Object.fromEntries(fields.map(function (field, index) { return [field, row[index]]; }));
      if (!records.byId[item.marketId] || (marketId && item.marketId !== marketId) || typeof item.id !== 'string' || !item.id.startsWith(item.marketId + '-onnuri-') || typeof item.name !== 'string' || !item.name.trim() || (item.productsRaw !== null && typeof item.productsRaw !== 'string') || !Array.isArray(item.sourceRows) || !item.sourceRows.length || item.sourceRows.some(function (number) { return !Number.isInteger(number) || number < 1; })) throw new Error('Invalid Onnuri listing');
      return item;
    });
    var meta = records.onnuri;
    var expected = marketId ? meta.byMarket[marketId] : meta.totals;
    var ids = new Set(rows.map(function (row) { return row.id; }));
    var sourceRows = rows.flatMap(function (row) { return row.sourceRows; });
    if (rows.length !== expected.uniqueListingCount || ids.size !== rows.length || sourceRows.length !== expected.rawRowCount || new Set(sourceRows).size !== sourceRows.length || sourceRows.some(function (number) { return number > meta.downloadedRowCount; })) throw new Error('Onnuri pack counts do not reconcile');
    rows.forEach(function (item) {
      if (state.applied.has(item.id)) return;
      var evidence = { dataset: 'onnuri', listingId: item.id, sourceRows: item.sourceRows,
        paperVoucher: item.paperVoucher, digitalVoucher: item.digitalVoucher, registrationYear: item.registrationYear,
        productsRaw: item.productsRaw, sourceMarketName: item.sourceMarketName, region: item.region,
        matchStatus: item.matchStatus, matchReview: item.matchReview, source: meta.source, checkedAt: meta.importedAt,
        sourceDate: meta.sourceDate, sourceDateBasis: meta.sourceDateBasis, pageDateMismatch: meta.pageDateMismatch };
      var existing = item.curatedId && state.byId.get(item.curatedId);
      if (existing && existing.marketId === item.marketId) {
        if (!Array.isArray(existing.voucherEvidence)) existing.voucherEvidence = [];
        existing.voucherEvidence.push(evidence);
      } else {
        var title = meta.source.title;
        if (item.matchReview === 'ambiguous-name') title += ' · 동명 미해결 / Unresolved same-name';
        if (item.sourceRows.length > 1) title += ' · 원본 ' + item.sourceRows.length + '행 / grouped source rows';
        var vendor = { id: item.id, marketId: item.marketId, name: item.name,
          products: item.productsRaw ? [item.productsRaw] : [], category: item.category, menu: [],
          address: null, phone: null, stall: null, lat: null, lng: null,
          source: { url: meta.source.url, title: title }, checkedAt: meta.importedAt,
          sourceDate: meta.sourceDate, sourceDateBasis: meta.sourceDateBasis, pageDateMismatch: meta.pageDateMismatch,
          sourceRows: item.sourceRows, matchReview: item.matchReview, voucherEvidence: [evidence],
          evidence: item.sourceRows.length + ' original CSV row(s); region/market-name link (' + item.matchStatus + '). Registration year is voucher registration, not opening year. ' + meta.caveat };
        records.vendors.push(vendor);
        state.byId.set(vendor.id, vendor);
      }
      state.applied.add(item.id);
    });
    var loaded = marketId ? [marketId] : Object.keys(meta.byMarket);
    loaded.forEach(function (id) { if (meta.byMarket[id]) meta.byMarket[id].loaded = true; });
    if (!marketId) meta.catalogLoaded = true;
  }
  // Each region keeps one patch colour everywhere (quilt, tags); chosen so neighbouring quilt patches differ.
  var regionTones = { '서울특별시': 'sky', '경상남도': 'plum', '부산광역시': 'saffron', '경기도': 'jade', '경상북도': 'persimmon', '대구광역시': 'sky', '전라남도': 'jade', '강원특별자치도': 'plum', '전북특별자치도': 'saffron', '충청남도': 'persimmon', '충청북도': 'jade', '인천광역시': 'sky', '울산광역시': 'plum', '대전광역시': 'saffron', '광주광역시': 'persimmon', '제주특별자치도': 'jade', '세종특별자치시': 'sky' };
  app.national = {
    regionTone: function (province) { return regionTones[province] || 'sky'; },
    regionShort: function (province) {
      var short = { '충청북도': '충북', '충청남도': '충남', '전북특별자치도': '전북', '전라남도': '전남', '경상북도': '경북', '경상남도': '경남' };
      return app.i18n.text(short[province] || province.replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, ''), provinceNames[province] || province);
    },
    provinceName: function (value, language) { return app.i18n.text ? app.i18n.text(value, provinceNames[value] || value, language) : (language || app.i18n.lang) === 'en' ? provinceNames[value] || value : value; },
    ensureWebContext: function (host) {
      if (location.protocol !== 'file:') return true;
      var page = location.pathname.split('/').pop();
      if (!['index.html', 'map.html', 'market.html', 'shop.html'].includes(page)) page = 'index.html';
      var preview = new URL(page, 'http://127.0.0.1:8000/');
      preview.search = location.search;
      preview.hash = location.hash;
          host.setAttribute('aria-busy', 'false');
      host.innerHTML = '<section class="national-empty" role="alert" aria-labelledby="localPreviewTitle"><h1 id="localPreviewTitle">' + (text('지도를 보려면 웹 미리보기를 열어주세요', 'Open the web preview to load the map')) + '</h1><p>' + (text('HTML 파일을 직접 열어 시장 데이터를 불러올 수 없습니다. 로컬 웹 미리보기에서 열면 검색어와 선택한 시장을 그대로 이어볼 수 있어요.', 'This page was opened as a file. Browsers cannot fetch the market data this way. Open the locally served website instead; your search and selected market will be kept.')) + '</p><a class="btn btn--primary" href="' + app.dom.esc(preview.href) + '">' + (text('웹 미리보기에서 지도 열기', 'Open working web preview')) + '</a><p>' + (text('연결되지 않으면 real website 폴더에서 아래 명령어를 실행한 뒤 링크를 다시 열어주세요:', 'If the preview is unavailable, run this command from the real website folder, then open the link again:')) + '</p><pre><code>python3 server.py</code></pre><p class="national-note">' + (text('기본 주소: http://127.0.0.1:8000. 다른 포트를 설정했다면 해당 주소를 이용하세요. 브라우저 보안 설정을 해제할 필요가 없습니다.', 'Default address: http://127.0.0.1:8000. If you configured another port, use that address instead. Do not disable browser security.')) + '</p></section>';
      return false;
    },
    load: function () {
      var mediaRequest = !cached ? fetchMarketMedia() : null;
      if (!cached) cached = Promise.all(sourceFiles.map(function (name) {
        return fetch('assets/data/' + name + '.json?v=20261026', { cache: 'no-store' }).then(function (response) {
          if (!response.ok) throw new Error('Market data unavailable');
          return response.json().then(function (data) {
            var required = name === 'stall-observations' ? ['stalls'] : vendorFiles.includes(name) ? ['vendors', 'markets'] : mediaFiles.includes(name) ? ['posts', 'links', 'overrides'] : name === 'market-context-expansion' ? ['profiles'] : name === 'market-archive' ? ['layouts', 'links'] : name === 'market-extras' ? ['markets', 'posts'] : name === 'seoul-market-profiles' ? ['profiles', 'vendors'] : ['seoul-social-posts', 'market-official-social'].includes(name) ? ['links'] : ['markets'];
            if (!data || required.some(function (field) { return !Array.isArray(data[field]); })) throw new Error('Invalid market data');
            return data;
          });
        }).catch(function (error) {
          if (name === 'markets') throw error;
          return { markets: [], posts: [], layouts: [], links: [], profiles: [], vendors: [], overrides: [], unavailable: true };
        });
      })).then(async function (loaded) {
        var files = Object.fromEntries(sourceFiles.map(function (name, index) { return [name, loaded[index]]; }));
        var markets = files['markets'].markets.concat(files['market-extras'].markets);
        var byId = Object.create(null);
        markets.forEach(function (market) {
          byId[market.id] = market;
          if (market.legacyId) byId[market.legacyId] = market;
        });
        // Only reviewed directories enter the in-page viewer. An arbitrary
        // source-record website is not evidence of identity or iframe support.
        files['market-websites'].markets.forEach(function (site) {
          if (!site || !byId[site.id] || site.approved !== true || !app.national.safeLink(site.url) || !Array.isArray(site.evidence) || !site.evidence.length || !site.evidence.every(function (url) { return app.national.safeLink(url); })) return;
          byId[site.id].websitePreview = site;
        });
        files['seoul-market-profiles'].profiles.concat(files['market-context-expansion'].profiles).forEach(function (profile) {
          if (profile && byId[profile.marketId] && !byId[profile.marketId].profile && typeof profile.summary === 'string' && Array.isArray(profile.highlights) && Array.isArray(profile.sources) && profile.sources.length && profile.sources.every(function (source) { return source && app.national.safeLink(source.url); })) byId[profile.marketId].profile = profile;
        });
        var vendorPacks = vendorFiles.map(function (name) { return files[name]; });
        var vendorIds = new Set();
        var vendorNames = new Set();
        var vendors = files['seoul-market-profiles'].vendors.concat(vendorPacks.flatMap(function (file) { return file.vendors; })).filter(function (vendor) {
          if (!vendor || !byId[vendor.marketId] || typeof vendor.id !== 'string' || typeof vendor.name !== 'string' || !vendor.name.trim() || !Array.isArray(vendor.products) || !vendor.products.every(function (product) { return typeof product === 'string'; }) || !vendor.source || !app.national.safeLink(vendor.source.url)) return false;
          var identity = vendor.marketId + ':' + vendor.name.normalize('NFKC').replace(/\s+/g, '') + ':' + (vendor.address || vendor.stall || '');
          if (vendorIds.has(vendor.id) || vendorNames.has(identity)) return false;
          vendorIds.add(vendor.id); vendorNames.add(identity); return true;
        });
        var vendorCoverage = vendorPacks.flatMap(function (file) { return file.markets; }).filter(function (entry) { return byId[entry.marketId] && entry.source && app.national.safeLink(entry.source.url); });
        var packs = mediaFiles.map(function (name) { return files[name]; });
        var overrides = packs.flatMap(function (file) { return file.overrides; });
        function enrich(item) {
          var result = Object.assign({}, item);
          overrides.forEach(function (entry) {
            if (entry.marketId === item.marketId && ((entry.id && entry.id === item.id) || ((entry.source || entry.url) && (entry.source || entry.url) === (item.source || item.url)))) {
              ['language', 'languageBasis', 'languageEvidence', 'languageNeutral', 'languageMode', 'translations'].forEach(function (field) { if (entry[field] !== undefined) result[field] = entry[field]; });
              var sourceURL = item.source || item.url;
              if ((entry.source || entry.url) === sourceURL && entry.featuredVisit && entry.featuredVisit.evidenceURL === sourceURL) result.featuredVisit = entry.featuredVisit;
              if (entry.articleImageAudit && entry.articleImageAudit.sourceURL === sourceURL) result.articleImageAudit = entry.articleImageAudit;
              if (entry.previewAudit && entry.previewAudit.sourceURL === sourceURL) {
                result.previewAudit = entry.previewAudit;
                if (entry.thumbnail === null && entry.thumbnailMetadata === null) { delete result.thumbnail; delete result.thumbnailMetadata; }
              }
              if (entry.thumbnailMetadata && entry.thumbnailMetadata.status === 'verified' && entry.thumbnailMetadata.sourceURL === sourceURL && entry.thumbnailMetadata.url === entry.thumbnail && app.national.safeLink(entry.thumbnail)) {
                result.thumbnail = entry.thumbnail;
                result.thumbnailMetadata = entry.thumbnailMetadata;
              }
              if (entry.creatorMetadata && entry.creatorMetadata.status === 'verified' && entry.creatorMetadata.sourceURL === sourceURL && entry.creatorMetadata.checkedAt) result.creatorMetadata = entry.creatorMetadata;
            }
          });
          return result;
        }
        var identities = new Set();
        var posts = files['market-extras'].posts.concat(packs.flatMap(function (file) { return file.posts; })).map(enrich).filter(function (post) {
          var identity = post.marketId + ':' + post.source;
          if (!byId[post.marketId] || !app.national.safeLink(post.source) || identities.has(identity)) return false;
          identities.add(identity); return true;
        });
        var links = files['market-archive'].links.concat(files['seoul-social-posts'].links, packs.flatMap(function (file) { return file.links; })).map(enrich).filter(function (item) {
          var identity = item.marketId + ':' + item.url;
          if (!byId[item.marketId] || !app.national.safeLink(item.url) || identities.has(identity)) return false;
          identities.add(identity); return true;
        });
        mergeMarketMedia(await mediaRequest, byId, posts, links);
        var content = posts.concat(links).map(function (item) { return contentRecord(item, byId); });
        var curatedUnavailable = !!files['seoul-market-profiles'].unavailable || vendorPacks.some(function (file) { return file.unavailable; });
        var records = { markets: markets, byId: byId, posts: posts, vendors: vendors, vendorCoverage: vendorCoverage, curatedVendorsUnavailable: curatedUnavailable, vendorsUnavailable: curatedUnavailable, archive: Object.assign({}, files['market-archive'], { links: links }), content: content, supplementalCount: files['market-extras'].markets.length, mediaUnavailable: !!(files['market-extras'].unavailable || files['market-archive'].unavailable || files['seoul-social-posts'].unavailable || packs.some(function (file) { return file.unavailable; })), profilesUnavailable: !!(files['seoul-market-profiles'].unavailable || files['market-context-expansion'].unavailable), meta: files['markets'] };
        records.officialSocial = files['market-official-social'].links;
        try { setOnnuriSummary(records, files['onnuri-summary']); }
        catch (error) { records.onnuri = { unavailable: true, byMarket: {}, totals: {}, loadErrors: [] }; records.vendorsUnavailable = true; }
        if (app.stallObservations) await app.stallObservations.attach(records, files['stall-observations']);
        return records;
      }).catch(function (error) { cached = null; throw error; });
      return cached;
    },
    loadMarketMedia: function (records, marketId) {
      if (!records || !records.byId || typeof marketId !== 'string' || !records.byId[marketId] || records.byId[marketId].id !== marketId) return Promise.resolve(records);
      var requests = marketMediaRequests.get(records);
      if (!requests) { requests = new Map(); marketMediaRequests.set(records, requests); }
      if (!requests.has(marketId)) requests.set(marketId, fetchMarketMedia(marketId).then(function (data) {
        var added = mergeMarketMedia(data, records.byId, records.posts, records.archive.links, marketId);
        if (added) added.forEach(function (item) { records.content.push(contentRecord(item, records.byId)); });
        else requests.delete(marketId); // A later activation may retry a failed optional read.
        return records;
      }).catch(function () { requests.delete(marketId); return records; }));
      return requests.get(marketId);
    },
    loadVendors: async function (records, marketId) {
      var state = vendorStates.get(records);
      if (!state) {
        state = { byId: new Map(records.vendors.map(function (vendor) { return [vendor.id, vendor]; })), applied: new Set(), tasks: new Map(), failures: new Set() };
        vendorStates.set(records, state);
      }
      if (marketId) {
        var market = records.byId[marketId];
        if (!market) return records.vendors;
        marketId = market.id;
      }
      if (records.onnuri.catalogLoaded || (marketId && records.onnuri.byMarket[marketId] && records.onnuri.byMarket[marketId].loaded)) {
        if (app.stallObservations && app.stallObservations.reconcile) app.stallObservations.reconcile(records);
        return records.vendors;
      }
      var key = marketId || 'all';
      if (!state.tasks.has(key)) state.tasks.set(key, (async function () {
        var name = marketId ? 'onnuri-markets/' + marketId : 'onnuri-catalog';
        try {
          if (records.onnuri.unavailable) setOnnuriSummary(records, await fetchVendors('onnuri-summary'));
          if (marketId && !records.onnuri.byMarket[marketId]) return;
          applyVendors(records, await fetchVendors(name), marketId, state);
          if (marketId) state.failures.delete(key);
          else state.failures.clear();
        } catch (error) {
          vendorRequests.delete(name);
          if (records.onnuri.catalogLoaded || (marketId && records.onnuri.byMarket[marketId] && records.onnuri.byMarket[marketId].loaded)) {
            state.failures.delete(key); return;
          }
          state.failures.add(key);
          throw error;
        } finally {
          records.onnuri.loadErrors = Array.from(state.failures);
          records.vendorsUnavailable = records.curatedVendorsUnavailable || records.onnuri.unavailable || state.failures.size > 0;
          state.tasks.delete(key);
        }
      })());
      await state.tasks.get(key);
      if (app.stallObservations && app.stallObservations.reconcile) app.stallObservations.reconcile(records);
      return records.vendors;
    },
    safeLink: function (value) {
      try {
        var link = new URL(value);
        return ['https:', 'http:'].indexOf(link.protocol) >= 0 && !link.username && !link.password ? link.href : null;
      } catch (error) { return null; }
    },
    href: function (market) { return 'market.html?m=' + encodeURIComponent(market.id); },
    positioned: function (market) { return Number.isFinite(market.lat) && Number.isFinite(market.lng) && Math.abs(market.lat) <= 90 && Math.abs(market.lng) <= 180; },
    mapHref: function (market) { return 'map.html?m=' + encodeURIComponent(market.id); },
    locationTag: function (market) {
          var escape = app.dom.esc;
      var note = text('출처의 시장 기준 위치입니다. 게시물의 촬영 GPS가 아닙니다.', 'Market location from the cited record; not the original post’s GPS.');
      return '<div class="content-location"><a class="location-market" href="' + app.national.href(market) + '">' + escape(market.name) + '</a><span>' + escape(market.province + ' · ' + market.district) + '</span><a class="location-map" href="' + app.national.mapHref(market) + '" title="' + escape((market.address || '') + ' · ' + note) + '">' + (app.national.positioned(market) ? (text('시장 위치 ↗', 'Market on map ↗')) : (text('주소 연결 · 좌표 미제공', 'Address only · no coordinates'))) + '</a></div>';
    },
    geoJSON: function (content, records) {
      return { type: 'FeatureCollection', features: content.map(function (item) {
        var market = records.byId[item.marketId];
        return { type: 'Feature', id: item.id, geometry: item.location.coordinates ? { type: 'Point', coordinates: item.location.coordinates } : null, properties: { marketId: market.id, marketName: market.name, address: item.location.address, title: item.title, url: item.source || item.url, publisher: item.author || item.publisher, contentType: item.contentType, checkedAt: item.checkedAt, locationBasis: 'market-record-not-capture-gps', coordinateSource: item.location.source, coordinateAsOf: item.location.asOf } };
      }) };
    },
    match: function (market, query) {
      var normalize = function (value) { return String(value || '').normalize('NFKC').toLowerCase().replace(/서울특별시|서울시/g, '서울').replace(/\s+/g, ''); };
      var translated = market.profile && market.profile.translations && market.profile.translations.en || {};
      var haystack = normalize([market.name, market.province, provinceNames[market.province], market.district, market.address, translated.name].concat(market.products || [], translated.highlights || []).join(' '));
      return String(query || '').trim().split(/\s+/).every(function (term) { return haystack.includes(normalize(term)); });
    }
  };
})();
