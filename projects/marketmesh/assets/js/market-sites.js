(function () {
  'use strict';
  var app = window.MM, esc = app.dom.esc;
  var copy = {
    association: ['연합시장 전체의 점포 안내입니다. 선택한 시장 외의 점포도 포함됩니다.', 'This association-wide directory also includes shops outside the selected market.', '这是市场联合会的店铺目录，也包含所选市场以外的店铺。', '市場連合の店舗案内です。選択した市場以外の店舗も含まれます。'],
    mixedArea: ['시장과 주변 상권을 함께 안내하는 홈페이지입니다.', 'This website covers the market and surrounding shopping area.', '该网站介绍市场及周边商业区域。', 'このサイトは市場と周辺の商店街を案内しています。'],
    complex: ['종합시장 전체 안내입니다. 신관 이외 건물의 점포도 포함됩니다.', 'This complex-wide directory includes shops outside the new building.', '这是综合市场的整体目录，也包含新馆以外的店铺。', '複合市場全体の案内です。新館以外の店舗も含まれます。'],
    combinedMarkets: ['함께 운영되는 시장들의 통합 점포 안내입니다.', 'This is a combined shop directory for the jointly operated markets.', '这是联合运营市场的综合店铺目录。', '共同運営される市場の統合店舗案内です。'],
    foodAlley: ['시장 안 닭똥집 골목의 점포 안내입니다.', 'This directory covers the market’s chicken-gizzard food alley.', '该目录介绍市场内的鸡胗美食街店铺。', '市場内の鶏砂肝グルメ通りの店舗案内です。'],
    eventIllustrated: ['야시장 행사 메뉴 안내입니다. 음식 이미지는 실제 상품 사진이 아닌 예시 이미지입니다.', 'Night-market event menu. Food images are illustrations, not actual product photographs.', '这是夜市活动菜单。食品图片为示意图，并非实际商品照片。', '夜市イベントのメニューです。料理画像は実際の商品写真ではなくイメージです。'],
    catalogue: ['상품 판매 페이지입니다. 전체 입점 점포 목록은 아닙니다.', 'Product catalogue; this is not a complete tenant directory.', '这是商品销售目录，并非全部入驻店铺名单。', '商品販売ページです。全入居店舗の一覧ではありません。'],
    featuredShop: ['공식 홈페이지에 소개된 한 점포의 정보입니다.', 'An individual shop feature published on the official market website.', '这是市场官网刊登的一家店铺介绍。', '市場の公式サイトに掲載された一店舗の紹介です。'],
    floorGuide: ['층별 취급품목 안내입니다.', 'A guide to the goods sold on each floor.', '各楼层经营商品指南。', '各階の取扱商品の案内です。'],
    official: ['공식 홈페이지', 'Official website', '官方网站', '公式サイト'],
    shops: ['점포 정보 보기', 'View shop information', '查看店铺信息', '店舗情報を見る'],
    retry: ['처음부터 보기', 'Start again', '返回首页', '最初から見る'],
    loading: ['홈페이지에 연결하는 중…', 'Connecting to the website…', '正在连接网站…', 'サイトに接続中…'],
    slow: ['화면이 보이지 않으면 점포 정보를 이용해 주세요.', 'If the page does not appear, use the shop information.', '若页面无法显示，请查看店铺信息。', '表示されない場合は店舗情報をご利用ください。'],
    credit: ['시장 홈페이지', 'Market website', '市场网站', '市場ホームページ'],
    description: ['아래는 해당 시장 홈페이지 화면입니다.', 'The market website is displayed below.', '下方显示的是该市场的网站页面。', '以下は該当する市場のホームページです。'],
    visit: ['시장 홈페이지로 이동', 'Visit market website', '访问市场网站', '市場ホームページを開く'],
    newTab: ['새 탭에서 열기', 'Opens in a new tab', '在新标签页中打开', '新しいタブで開く'],
    note: ['원문 언어로 표시됩니다. 일부 새 창 기능은 지원하지 않습니다.', 'Shown in the source language. Some pop-up features are unavailable.', '内容以原文语言显示，部分弹窗功能不可用。', '原文の言語で表示します。一部の別ウィンドウ機能は利用できません。'],
    secure: ['이 홈페이지 연결은 보안 페이지에서 표시할 수 없어 시장 정보를 대신 표시합니다.', 'This website link cannot be embedded on a secure page. Market information is shown instead.', '此网站链接无法嵌入安全页面，现显示市场信息。', 'このサイトのリンクは安全なページに埋め込めないため、市場情報を表示します。']
  };
  function local(values) { return values[Math.max(0, ['ko', 'en', 'zh', 'ja'].indexOf(app.i18n.lang))]; }
  function t(key) { return local(copy[key]); }
  function get(market) { return market && market.websitePreview; }
  function mount(host, market, options) {
    var selected = get(market);
    if (!host || !selected || !options || !options.onInformation) return;
    var displayName = Array.isArray(selected.names) && selected.names.length === 4 ? local(selected.names) : app.marketProfiles.name(market);
    var version = 0, timer;
    host.classList.add('market-site-viewer', 'market-site-inline');
    host.innerHTML = '<div class="market-site-toolbar"><div class="market-site-heading"><h1 id="previewTitle" tabindex="-1" data-site-name>' + esc(displayName) + '</h1><p class="market-site-address">' + esc(market.address || market.landAddress || market.province || '') + '</p>' + app.marketProfiles.phone(market, true) + '<div class="market-site-source"><div class="market-site-source-copy"><span data-site-credit>' + t('credit') + ' · ' + esc(new URL(selected.url).hostname.replace(/^www\./, '')) + '</span><p class="market-site-description">* ' + t('description') + '</p></div><a class="btn market-site-visit" data-site-visit href="' + esc(selected.url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(t('visit') + ' · ' + displayName + ' · ' + t('newTab')) + '">' + t('visit') + '</a></div></div><div class="market-site-actions"><button type="button" class="btn" data-site-shops>' + esc(options.informationLabel || t('shops')) + '</button><button type="button" class="btn" data-site-retry>' + t('retry') + '</button></div></div>' +
      (copy[selected.scope] ? '<p class="market-site-scope">' + t(selected.scope) + '</p>' : '') + '<p class="market-site-status" role="status" aria-live="polite"></p><div class="market-site-body"></div><p class="market-site-note">' + t('note') + '</p>';
    host.querySelector('.market-site-source').insertAdjacentHTML('afterend', app.marketProfiles.officialSocial(market, options.records));
    var body = host.querySelector('.market-site-body'), status = host.querySelector('.market-site-status');
    var retry = host.querySelector('[data-site-retry]');
    function information(message) {
      clearTimeout(timer); version++;
      options.onInformation(message || '');
    }
    function website() {
      // Never weaken browser security or proxy a site to strip its framing rules.
      if (location.protocol === 'https:' && selected.url.startsWith('http:')) { information(t('secure')); return; }
      clearTimeout(timer);
      var request = ++version;
      body.replaceChildren();
      body.setAttribute('aria-busy', 'true'); status.textContent = t('loading');
      var frame = document.createElement('iframe');
      frame.title = displayName + ' · ' + t('official');
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.addEventListener('load', function () {
        if (request !== version || !host.isConnected) return;
        clearTimeout(timer); body.setAttribute('aria-busy', 'false'); status.textContent = '';
        // Cross-origin load also fires on some failures; never announce verified success here.
      });
      frame.addEventListener('error', function () { if (request === version && host.isConnected) information(t('slow')); });
      frame.src = selected.url; body.append(frame);
      timer = setTimeout(function () { if (request === version && host.isConnected) { body.setAttribute('aria-busy', 'false'); status.textContent = t('slow'); } }, 12000);
    }
    host.querySelector('[data-site-shops]').addEventListener('click', function () { information(''); });
    retry.addEventListener('click', website);
    website();
  }
  app.marketSites = { get: get, mount: mount, title: function () { return t('official'); } };
})();
