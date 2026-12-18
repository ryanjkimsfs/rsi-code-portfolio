/* =============================================================================
 * MarketMesh · core.js
 * Shared runtime for every page: language, formatting, storage, cart, activity
 * tracking, search (incl. Korean 초성 search), geolocation, and the shell UI
 * (header / footer / cart drawer / toasts) that each page injects.
 * ========================================================================== */
(function (global) {
  'use strict';

  var MM = global.MM || (global.MM = {});
  var D = MM.data;
  MM.icon = function (name) {
    return '<img class="ui-icon" src="assets/vendor/lucide/' + name + '.svg" width="18" height="18" alt="" aria-hidden="true">';
  };

  /* ============================================================== storage == */
  var LS_PREFIX = 'mm.v1.';
  var storage = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(LS_PREFIX + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(value)); } catch (e) {}
      return value;
    },
    remove: function (key) {
      try { localStorage.removeItem(LS_PREFIX + key); } catch (e) {}
    }
  };
  MM.storage = storage;

  /* ================================================================ i18n === */
  var STRINGS = {
    ko: {
      'brand.tagline': '우리 동네 시장, 점포와 상품을 한곳에서',
      'nav.merchant': '사장님 공간', 'nav.home': '시장 찾기', 'nav.markets': '가게 둘러보기', 'nav.live': '실시간 매대', 'nav.demo': '실시간 시장 내 제품 확인',
      'nav.map': '지도', 'nav.picks': 'AI 추천', 'nav.cart': '장바구니',
      'nav.search.placeholder': '시장명·지역·취급품목 검색',
      'nav.search.go': '검색',
      'lang.toggle': '언어',
      'common.market': '시장', 'common.store': '점포', 'common.product': '상품',
      'common.stall': '점포번호', 'common.category': '업종', 'common.owner': '대표',
      'common.since': '개업', 'common.hours': '영업시간', 'common.closed': '휴무',
      'common.phone': '전화', 'common.pay': '결제', 'common.rating': '평점',
      'common.reviews': '후기', 'common.parking': '주차', 'common.transit': '교통',
      'common.address': '주소', 'common.delivery': '배송',
      'common.all': '전체', 'common.more': '더보기', 'common.back': '뒤로',
      'common.close': '닫기', 'common.won': '원', 'common.min': '분 전',
      'common.hour': '시간 전', 'common.day': '일 전', 'common.justNow': '방금 전',
      'common.km': 'km', 'common.m': 'm', 'common.loading': '불러오는 중…',
      'common.none': '해당 결과가 없습니다.',
      'filter.country': '국가', 'filter.state': '시·도', 'filter.city': '시·군·구',
      'filter.market': '시장', 'filter.category': '업종', 'filter.sort': '정렬',
      'sort.recommended': '추천순', 'sort.live': '실시간 우선', 'sort.fresh': '사진 최신순',
      'sort.rating': '평점순', 'sort.name': '이름순', 'sort.distance': '가까운 순',
      'live.badge': 'DEMO', 'live.photo': '사진', 'live.none': '미등록',
      'live.viewers': '명 시청 중', 'live.latency': '지연',
      'photo.updated': '사진 업데이트', 'photo.none': '등록된 사진 없음',
      'photo.fresh': '최신', 'photo.ok': '오늘 촬영', 'photo.stale': '갱신 필요',
      'photo.hint': '시연용 매대 사진입니다. 실제 상품 상태는 점포에 확인하세요.',
      'zoom.in': '확대', 'zoom.out': '축소', 'zoom.reset': '초기화',
      'zoom.full': '전체화면', 'zoom.snap': '스냅샷', 'zoom.hint': '드래그로 이동 · 휠로 확대',
      'detect.title': 'AI 상품 인식', 'detect.on': '박스 표시', 'detect.off': '박스 숨김',
      'detect.count': '개 품목 인식', 'detect.conf': '정확도',
      'detect.priceAi': 'AI 추정가', 'detect.priceAiHelp': '가격표 인식 결과로, 실제 가격과 다를 수 있습니다. 결제 전 점포에 확인하세요.',
      'detect.updated': '인식 갱신',
      'store.contact': '점포 연락', 'store.call': '전화 걸기', 'store.sms': '문자 보내기',
      'store.route': '길찾기', 'store.share': '공유', 'store.fav': '즐겨찾기',
      'store.faved': '즐겨찾기 해제', 'store.enter': '점포 페이지 열기',
      'store.products': '오늘 매대 상품', 'store.info': '점포 정보',
      'store.noCamera': '이 점포는 실시간 카메라가 없습니다.',
      'store.noPhoto': '사진과 카메라가 아직 등록되지 않았습니다.',
      'cart.title': '장바구니', 'cart.empty': '아직 담은 상품이 없습니다.',
      'cart.add': '담기', 'cart.added': '담았습니다', 'cart.remove': '삭제',
      'cart.subtotal': '상품 금액', 'cart.delivery': '배송비', 'cart.discount': '온누리 할인',
      'cart.total': '결제 예상 금액', 'cart.checkout': '주문하기', 'cart.clear': '비우기',
      'cart.count': '개', 'cart.free': '무료', 'cart.view': '장바구니 보기',
      'cart.pickup': '시장 직접 수령', 'cart.deliver': '당일 배송',
      'ai.title': 'AI 장보기 추천', 'ai.sub': '담은 상품과 둘러본 점포를 보고 다음에 살 것을 제안합니다.',
      'ai.refresh': '다시 추천', 'ai.grok': 'xAI Grok 실시간 추천',
      'ai.local': '오프라인 추천 엔진', 'ai.thinking': '추천을 만드는 중…',
      'ai.why': '추천 이유', 'ai.bundle': '오늘의 장바구니 묶음',
      'ai.empty': '상품을 담거나 점포를 둘러보면 추천이 정확해집니다.',
      'ai.pairWith': '함께 사면 좋아요',
      'map.title': '시장 지도', 'map.nearby': '가까운 시장', 'map.locate': '내 위치로 정렬',
      'map.locating': '위치 확인 중…', 'map.denied': '위치 권한이 없어 기본 순서로 표시합니다.',
      'map.floor': '시장 배치도', 'map.region': '지역 지도', 'map.legend': '범례',
      'map.selectStall': '배치도에서 점포를 선택하세요.',
      'search.title': '검색 결과', 'search.for': '검색어', 'search.results': '건',
      'search.recent': '최근 검색', 'search.suggest': '추천 검색어', 'search.clear': '지우기',
      'search.inMarkets': '시장', 'search.inStores': '점포', 'search.inProducts': '상품',
      'hero.1.kicker': '지금 켜져 있는 매대',
      'hero.1.title': '오늘 아침의 매대를\n집에서 그대로 봅니다.',
      'hero.1.body': '가좌시장 신선청과 A-12. 카메라는 켜져 있고, 사과는 조금 전에 새로 깔렸습니다.',
      'hero.2.kicker': '당겨서 고르기',
      'hero.2.title': '상처 하나까지\n당겨서 확인하세요.',
      'hero.2.body': '화면을 당기면 매대 끝까지 보입니다. 눈으로 고른 물건만 담으면 됩니다.',
      'hero.3.kicker': '가까운 시장부터',
      'hero.3.title': '8개 시장,\n24개 점포가 연결돼 있습니다.',
      'hero.3.body': '위치를 켜면 가까운 시장부터 보여드립니다. 사진만 올리는 점포는 찍은 시각까지 함께 표시합니다.',
      'hero.scroll': '스크롤',
      'hero.loading': '매대 불러오는 중',
      'skip': '본문 바로가기',
      'layout.title': '점포 배치',
      'layout.zones': '구역',
      'layout.unregistered': '미등록 점포',
      'home.hero.title': '시장 매대를,\n집에서 그대로 봅니다.',
      'home.hero.sub': '전국 전통시장 점포의 실시간 카메라와 매대 사진을 확인하고, AI가 인식한 오늘의 상품을 그대로 장바구니에 담으세요.',
      'home.hero.cta1': '실시간 매대 보기', 'home.hero.cta2': '시장 찾기',
      'home.stat.markets': '연결된 시장', 'home.stat.stores': '등록 점포',
      'home.stat.cams': '실시간 카메라', 'home.stat.items': '인식 품목',
      'home.find': '지역으로 시장 찾기', 'home.findSub': '국가 → 시·도 → 시·군·구 → 시장 순으로 좁혀 보세요.',
      'home.go': '이 시장 보기', 'home.live': '매대를 가까이 둘러보세요',
      'home.liveSub': '녹화 영상과 샘플 상품 감지 화면입니다. 확대·이동 기능을 체험해 보세요.',
      'home.fresh': '방금 갱신된 매대 사진', 'home.freshSub': '카메라가 없는 점포는 사진과 촬영 시각으로 신선도를 확인합니다.',
      'home.markets': '연결된 전통시장', 'home.how': '이용 방법',
      'how.1.t': '시장을 고릅니다', 'how.1.d': '지역 필터나 지도에서 가까운 시장을 찾습니다.',
      'how.2.t': '매대를 확인합니다', 'how.2.d': '실시간 카메라를 확대·이동하거나, 사진과 촬영 시각을 봅니다.',
      'how.3.t': '상품을 담습니다', 'how.3.d': 'AI가 인식한 품목을 그대로 담고 필요하면 점포에 전화합니다.',
      'how.4.t': 'AI가 제안합니다', 'how.4.d': '담은 상품에 맞춰 다음에 살 것을 추천받습니다.',
      'market.stores': '시장 속 점포', 'market.preview': '매대 미리보기',
      'market.selectStore': '점포를 선택하면 여기에서 미리 볼 수 있습니다.',
      'market.info': '시장 정보', 'market.filterHint': '업종과 정렬을 바꿔 보세요.',
      'market.liveOnly': '실시간 점포만',
      'foot.rights': '© MarketMesh', 'foot.note': '본 사이트는 전통시장 활성화를 위한 사회공헌 프로젝트의 일환으로 주변 전통시장 정보를 소비자들이 쉽게 찾을 수 있도록 만든 무료 사이트입니다.',
      'toast.copied': '링크를 복사했습니다.', 'toast.fav': '즐겨찾기에 추가했습니다.',
      'toast.unfav': '즐겨찾기에서 뺐습니다.', 'toast.snap': '스냅샷을 저장했습니다.',
      'pay.card': '카드', 'pay.onnuri': '온누리상품권', 'pay.zeropay': '제로페이', 'pay.cash': '현금',
      'stock.high': '재고 충분', 'stock.low': '마감 임박', 'stock.soldout': '품절',
      'stall.closed': '오늘 휴무', 'stall.open': '영업 중',
      'owner.entry': '사장님 화면', 'owner.cta': '이 점포 사장님이신가요?'
    },
    en: {
      'brand.tagline': 'Discover local markets, independent shops and their products',
      'nav.merchant': 'For merchants', 'nav.home': 'Markets', 'nav.markets': 'Explore shops', 'nav.live': 'Live stalls', 'nav.demo': 'Live market products',
      'nav.map': 'Map', 'nav.picks': 'AI picks', 'nav.cart': 'Cart',
      'nav.search.placeholder': 'Search markets, areas, goods',
      'nav.search.go': 'Search',
      'lang.toggle': 'Language',
      'common.market': 'Market', 'common.store': 'Stall', 'common.product': 'Product',
      'common.stall': 'Stall no.', 'common.category': 'Trade', 'common.owner': 'Owner',
      'common.since': 'Since', 'common.hours': 'Hours', 'common.closed': 'Closed',
      'common.phone': 'Phone', 'common.pay': 'Payment', 'common.rating': 'Rating',
      'common.reviews': 'reviews', 'common.parking': 'Parking', 'common.transit': 'Transit',
      'common.address': 'Address', 'common.delivery': 'Delivery',
      'common.all': 'All', 'common.more': 'See all', 'common.back': 'Back',
      'common.close': 'Close', 'common.won': 'KRW', 'common.min': 'min ago',
      'common.hour': 'h ago', 'common.day': 'd ago', 'common.justNow': 'just now',
      'common.km': 'km', 'common.m': 'm', 'common.loading': 'Loading…',
      'common.none': 'No results.',
      'filter.country': 'Country', 'filter.state': 'State', 'filter.city': 'City',
      'filter.market': 'Market', 'filter.category': 'Trade', 'filter.sort': 'Sort',
      'sort.recommended': 'Recommended', 'sort.live': 'Live first', 'sort.fresh': 'Freshest photo',
      'sort.rating': 'Rating', 'sort.name': 'Name', 'sort.distance': 'Nearest',
      'live.badge': 'DEMO', 'live.photo': 'PHOTO', 'live.none': 'NOT SET',
      'live.viewers': 'watching', 'live.latency': 'latency',
      'photo.updated': 'Photo updated', 'photo.none': 'No photo on file',
      'photo.fresh': 'fresh', 'photo.ok': 'shot today', 'photo.stale': 'needs refresh',
      'photo.hint': 'This stall has no camera and posts photos only, so check the capture time.',
      'zoom.in': 'Zoom in', 'zoom.out': 'Zoom out', 'zoom.reset': 'Reset',
      'zoom.full': 'Fullscreen', 'zoom.snap': 'Snapshot', 'zoom.hint': 'Drag to pan · scroll to zoom',
      'detect.title': 'AI product detection', 'detect.on': 'Show boxes', 'detect.off': 'Hide boxes',
      'detect.count': 'items detected', 'detect.conf': 'confidence',
      'detect.priceAi': 'AI-read price', 'detect.priceAiHelp': 'Read from the paper price tag; it may be wrong. Confirm with the stall before paying.',
      'detect.updated': 'Detection refreshed',
      'store.contact': 'Contact stall', 'store.call': 'Call', 'store.sms': 'Text',
      'store.route': 'Directions', 'store.share': 'Share', 'store.fav': 'Save',
      'store.faved': 'Saved', 'store.enter': 'Open stall page',
      'store.products': "Today's counter", 'store.info': 'Stall info',
      'store.noCamera': 'This stall has no live camera.',
      'store.noPhoto': 'No photo or camera registered yet.',
      'cart.title': 'Cart', 'cart.empty': 'Nothing in the cart yet.',
      'cart.add': 'Add', 'cart.added': 'Added', 'cart.remove': 'Remove',
      'cart.subtotal': 'Subtotal', 'cart.delivery': 'Delivery', 'cart.discount': 'Onnuri discount',
      'cart.total': 'Estimated total', 'cart.checkout': 'Place order', 'cart.clear': 'Clear',
      'cart.count': 'items', 'cart.free': 'Free', 'cart.view': 'View cart',
      'cart.pickup': 'Pick up at the market', 'cart.deliver': 'Same-day delivery',
      'ai.title': 'AI shopping picks', 'ai.sub': 'Suggested from what you added and the stalls you browsed.',
      'ai.refresh': 'Re-run', 'ai.grok': 'Live picks by xAI Grok',
      'ai.local': 'Offline recommender', 'ai.thinking': 'Building picks…',
      'ai.why': 'Why', 'ai.bundle': "Today's basket bundle",
      'ai.empty': 'Add something or browse a stall and the picks get sharper.',
      'ai.pairWith': 'Goes well with',
      'map.title': 'Market map', 'map.nearby': 'Markets near you', 'map.locate': 'Sort by my location',
      'map.locating': 'Locating…', 'map.denied': 'Location denied, so this is the default order.',
      'map.floor': 'Stall layout', 'map.region': 'Area map', 'map.legend': 'Legend',
      'map.selectStall': 'Pick a stall on the layout.',
      'search.title': 'Search results', 'search.for': 'Query', 'search.results': 'results',
      'search.recent': 'Recent', 'search.suggest': 'Try', 'search.clear': 'Clear',
      'search.inMarkets': 'Markets', 'search.inStores': 'Stalls', 'search.inProducts': 'Products',
      'hero.1.kicker': 'A counter that is on right now',
      'hero.1.title': "See this morning's counter\nfrom your own kitchen.",
      'hero.1.body': 'Gajwa Market, stall A-12. The camera is on, and the apples went out a few minutes ago.',
      'hero.2.kicker': 'Pull it closer',
      'hero.2.title': 'Zoom in until you can\nsee every bruise.',
      'hero.2.body': 'Drag across the counter, then add only what you like the look of.',
      'hero.3.kicker': 'Nearest market first',
      'hero.3.title': 'Eight markets,\ntwenty four stalls, connected.',
      'hero.3.body': 'Turn on location and the closest market comes first. Photo-only stalls show the minute the picture was taken.',
      'hero.scroll': 'SCROLL',
      'hero.loading': 'loading the counter',
      'skip': 'Skip to content',
      'layout.title': 'Stall layout',
      'layout.zones': 'Zones',
      'layout.unregistered': 'not on MarketMesh yet',
      'home.hero.title': 'See the counter\nbefore you leave home.',
      'home.hero.sub': 'Watch live stall cameras and freshly stamped counter photos from traditional markets, then add exactly what the AI sees on the table.',
      'home.hero.cta1': 'Watch live stalls', 'home.hero.cta2': 'Find a market',
      'home.stat.markets': 'Markets connected', 'home.stat.stores': 'Stalls listed',
      'home.stat.cams': 'Live cameras', 'home.stat.items': 'Items detected',
      'home.find': 'Find a market by area', 'home.findSub': 'Narrow it down: country → state → city → market.',
      'home.go': 'Open this market', 'home.live': 'Take a closer look at the counter',
      'home.liveSub': 'Recorded footage with sample product annotations. Try digital zoom and pan.',
      'home.fresh': 'Just-refreshed counter photos', 'home.freshSub': 'Stalls without a camera show a photo and the exact time it was taken.',
      'home.markets': 'Connected markets', 'home.how': 'How it works',
      'how.1.t': 'Pick a market', 'how.1.d': 'Use the area filter or the map to find one near you.',
      'how.2.t': 'Check the counter', 'how.2.d': 'Zoom and pan the live camera, or read the photo timestamp.',
      'how.3.t': 'Add what you see', 'how.3.d': 'Add the AI-detected items, and call the stall if you need to ask.',
      'how.4.t': 'Let the AI suggest', 'how.4.d': 'Get the next thing to buy based on what is in your basket.',
      'market.stores': 'Stalls in this market', 'market.preview': 'Counter preview',
      'market.selectStore': 'Select a stall to preview it here.',
      'market.info': 'Market info', 'market.filterHint': 'Try another trade or sort order.',
      'market.liveOnly': 'Live stalls only',
      'foot.rights': '© MarketMesh', 'foot.note': 'This free website is a community project supporting traditional markets by helping people easily find information about markets near them.',
      'toast.copied': 'Link copied.', 'toast.fav': 'Saved.',
      'toast.unfav': 'Removed from saved.', 'toast.snap': 'Snapshot saved.',
      'pay.card': 'Card', 'pay.onnuri': 'Onnuri voucher', 'pay.zeropay': 'ZeroPay', 'pay.cash': 'Cash',
      'stock.high': 'In stock', 'stock.low': 'Almost gone', 'stock.soldout': 'Sold out',
      'stall.closed': 'Closed today', 'stall.open': 'Open now',
      'owner.entry': 'For stall owners', 'owner.cta': 'Do you run this stall?'
    }
  };

  // UI phrases only. Source titles, captions, credits and proper names are never
  // passed through this dictionary automatically. Values are [Japanese, Chinese].
  var UI_TRANSLATIONS = {
    "Details loaded.": ["詳細を読み込みました。", "详情已加载。"],
    "· Additional records could not load.": ["· 追加データを読み込めませんでした。", "· 无法加载更多资料。"],
    "Looking for a product or a market?": ["お探しの商品や市場はありますか？", "在找什么商品或市场？"],
    "Find what you need at markets near you.": ["欲しい商品を、近くの市場で探しましょう。", "在附近的市场寻找需要的商品。"],
    "Matching shops": ["検索に合うお店", "符合搜索条件的店铺"],
    "No recorded shops match this search yet.": ["この検索条件に合う店舗情報はまだありません。", "暂无符合搜索条件的店铺记录。"],
    "Back to map": ["地図に戻る", "返回地图"],
    "Back to search and results": ["検索メニューと一覧に戻る", "返回搜索菜单及结果列表"],
    "Market details": ["市場情報", "市场信息"],
    "Explore markets through stories": ["文章・記事で出会う市場", "通过文章认识市场"],
    "Published ·": ["公開日 ·", "发布日期 ·"],
    "Phone numbers transcribed from the photographed sign; current availability is unverified.": ["写真の看板から確認した電話番号です。現在使用されているかは未確認です。", "电话号码抄录自照片中的招牌，尚未确认目前是否仍在使用。"],
    "Grouped": ["同名の記録を", "已合并"],
    "same-name records. These may refer to different businesses.": ["件まとめています。別の店舗を指す場合があります。", "条同名记录，可能属于不同店铺。"],
    "Market website ↗": ["市場ホームページ ↗", "市场网站 ↗"],
    "Preview": ["プレビュー", "预览"],
    "Explore markets": ["市場を探す", "浏览市场"],
    "Loading details…": ["詳細を読み込み中…", "正在加载详情…"],
    "Open shop page": ["店舗ページを開く", "打开店铺页面"],
    "Open market page": ["市場ページを開く", "打开市场页面"],
    "Breadcrumb": ["現在地", "当前位置"],
    "Shop": ["店舗", "店铺"],
    "Approx.": ["約 ", "约 "],
    "market locations": ["か所の市場所在地", "个市场位置"],
    "No results. Try another area or search.": ["該当する結果がありません。地域や検索語を変えてください。", "没有找到结果，请尝试其他地区或关键词。"],
    "Browse shops": ["お店を見る", "浏览店铺"],
    "min ago": ["分前", "分钟前"],
    "h ago": ["時間前", "小时前"],
    "d ago": ["日前", "天前"],
    "Illustrative market photograph": ["市場のイメージ写真", "市场示意照片"],
    "Illustrative photo · not this market": ["イメージ写真 · この市場ではありません", "示意照片 · 非本市场"],
    "Resized & display-cropped": ["サイズ変更・表示用トリミング済み", "已调整尺寸并裁剪展示"],
    "This item is sold out or the stall is closed.": ["この商品は売り切れ、または店舗は休業中です。", "商品已售罄或店铺已休息。"],
    "Language": ["言語", "语言"],
    "Open menu": ["メニューを開く", "打开菜单"],
    "Product detection demo": ["商品検出デモ", "商品识别演示"],
    "Discover local markets, independent shops and their products": ["地域の市場、個人商店、商品を探す", "发现本地市场、独立店铺和商品"],
    "For merchants": ["出店者向け", "商家专区"],
    "Markets": ["市場", "市场"],
    "Explore shops": ["お店を見る", "逛店铺"],
    "Live stalls": ["売り場ライブ", "摊位直播"],
    "Map": ["地図", "地图"],
    "AI picks": ["AIのおすすめ", "AI推荐"],
    "Cart": ["カート", "购物车"],
    "Search markets, areas, goods": ["市場名・地域・商品を検索", "搜索市场、地区或商品"],
    "Search": ["検索", "搜索"],
    "Market": ["市場", "市场"],
    "Stall": ["店舗", "店铺"],
    "Product": ["商品", "商品"],
    "Stall no.": ["店舗番号", "店铺编号"],
    "Trade": ["業種", "经营类别"],
    "Owner": ["代表者", "经营者"],
    "Since": ["開業", "开业"],
    "Hours": ["営業時間", "营业时间"],
    "Closed": ["定休日", "休息日"],
    "Phone": ["電話", "电话"],
    "Payment": ["支払い", "支付方式"],
    "Rating": ["評価", "评分"],
    "reviews": ["レビュー", "条评价"],
    "Parking": ["駐車場", "停车场"],
    "Transit": ["交通", "交通"],
    "Address": ["住所", "地址"],
    "Delivery": ["配送", "配送"],
    "All": ["すべて", "全部"],
    "See all": ["すべて見る", "查看全部"],
    "Back": ["戻る", "返回"],
    "Close": ["閉じる", "关闭"],
    "KRW": ["ウォン", "韩元"],
    "just now": ["たった今", "刚刚"],
    "km": ["km", "km"],
    "m": ["m", "m"],
    "Loading…": ["読み込み中…", "正在加载…"],
    "No results.": ["該当する結果がありません。", "没有符合条件的结果。"],
    "Country": ["国", "国家"],
    "State": ["広域自治体", "道／广域市"],
    "City": ["市・郡・区", "市／郡／区"],
    "Sort": ["並び順", "排序"],
    "Recommended": ["おすすめ順", "推荐排序"],
    "Live first": ["ライブ優先", "直播优先"],
    "Freshest photo": ["写真が新しい順", "照片由新到旧"],
    "Name": ["名前順", "按名称"],
    "Nearest": ["距離が近い順", "距离由近到远"],
    "DEMO": ["デモ", "演示"],
    "PHOTO": ["写真", "照片"],
    "NOT SET": ["未登録", "未登记"],
    "watching": ["人が視聴中", "人正在观看"],
    "latency": ["遅延", "延迟"],
    "Photo updated": ["写真更新", "照片更新"],
    "No photo on file": ["登録写真なし", "暂无照片"],
    "fresh": ["最新", "最新"],
    "shot today": ["本日撮影", "今日拍摄"],
    "needs refresh": ["更新が必要", "需要更新"],
    "This stall has no camera and posts photos only, so check the capture time.": ["この店舗はカメラがなく写真のみを掲載しています。撮影時刻をご確認ください。", "该店无摄像头，仅提供照片，请留意拍摄时间。"],
    "Zoom in": ["拡大", "放大"],
    "Zoom out": ["縮小", "缩小"],
    "Reset": ["リセット", "重置"],
    "Fullscreen": ["全画面", "全屏"],
    "Snapshot": ["スナップショット", "截图"],
    "Drag to pan · scroll to zoom": ["ドラッグで移動 · スクロールで拡大縮小", "拖动平移 · 滚动缩放"],
    "AI product detection": ["AI商品検出", "AI商品识别"],
    "Show boxes": ["枠を表示", "显示标框"],
    "Hide boxes": ["枠を隠す", "隐藏标框"],
    "items detected": ["品目を検出", "种商品已识别"],
    "confidence": ["信頼度", "置信度"],
    "AI-read price": ["AI読み取り価格", "AI识别价格"],
    "Read from the paper price tag; it may be wrong. Confirm with the stall before paying.": ["値札から読み取った価格で、誤りの可能性があります。支払い前に店舗にご確認ください。", "价格由价签识别，可能有误。付款前请向店铺确认。"],
    "Detection refreshed": ["検出を更新", "识别已更新"],
    "Contact stall": ["店舗に連絡", "联系店铺"],
    "Call": ["電話する", "拨打电话"],
    "Text": ["SMSを送る", "发送短信"],
    "Directions": ["道順", "路线"],
    "Share": ["共有", "分享"],
    "Save": ["保存", "收藏"],
    "Saved": ["保存済み", "已收藏"],
    "Open stall page": ["店舗ページを開く", "打开店铺页面"],
    "Today's counter": ["今日の売り場商品", "今日在售商品"],
    "Stall info": ["店舗情報", "店铺信息"],
    "This stall has no live camera.": ["この店舗にはライブカメラがありません。", "该店暂无直播摄像头。"],
    "No photo or camera registered yet.": ["写真やカメラはまだ登録されていません。", "尚未登记照片或摄像头。"],
    "Nothing in the cart yet.": ["カートに商品がありません。", "购物车暂无商品。"],
    "Add": ["追加", "加入"],
    "Added": ["追加しました", "已加入"],
    "Remove": ["削除", "移除"],
    "Subtotal": ["商品小計", "商品小计"],
    "Onnuri discount": ["オンヌリ割引", "Onnuri优惠"],
    "Estimated total": ["お支払い予定額", "预计总额"],
    "Place order": ["注文する", "下单"],
    "Clear": ["クリア", "清空"],
    "items": ["点", "件"],
    "Free": ["無料", "免费"],
    "View cart": ["カートを見る", "查看购物车"],
    "Pick up at the market": ["市場で受け取る", "到市场自提"],
    "Same-day delivery": ["当日配送", "当日配送"],
    "AI shopping picks": ["AI買い物おすすめ", "AI购物推荐"],
    "Suggested from what you added and the stalls you browsed.": ["カートの商品や閲覧した店舗からおすすめします。", "根据已加入的商品和浏览过的店铺推荐。"],
    "Re-run": ["もう一度おすすめ", "重新推荐"],
    "Live picks by xAI Grok": ["xAI Grokによるおすすめ", "xAI Grok实时推荐"],
    "Offline recommender": ["オフラインおすすめ機能", "离线推荐"],
    "Building picks…": ["おすすめを作成中…", "正在生成推荐…"],
    "Why": ["おすすめの理由", "推荐理由"],
    "Today's basket bundle": ["今日の買い物セット", "今日组合推荐"],
    "Add something or browse a stall and the picks get sharper.": ["商品を追加したり店舗を見ると、おすすめの精度が上がります。", "加入商品或浏览店铺后，推荐会更准确。"],
    "Goes well with": ["一緒に買うなら", "搭配购买"],
    "Market map": ["市場マップ", "市场地图"],
    "Markets near you": ["近くの市場", "附近市场"],
    "Sort by my location": ["現在地から近い順", "按距当前位置排序"],
    "Locating…": ["現在地を確認中…", "正在定位…"],
    "Location denied, so this is the default order.": ["位置情報を利用できないため、標準の順番で表示します。", "未获定位权限，按默认顺序显示。"],
    "Stall layout": ["店舗配置図", "店铺分布图"],
    "Area map": ["地域マップ", "地区地图"],
    "Legend": ["凡例", "图例"],
    "Pick a stall on the layout.": ["配置図から店舗を選んでください。", "请在分布图上选择店铺。"],
    "Search results": ["検索結果", "搜索结果"],
    "Query": ["検索語", "关键词"],
    "results": ["件", "条结果"],
    "Recent": ["最近の検索", "最近搜索"],
    "Try": ["おすすめの検索", "推荐搜索"],
    "Stalls": ["店舗", "店铺"],
    "Products": ["商品", "商品"],
    "A counter that is on right now": ["今、映っている売り場", "正在展示的摊位"],
    "See this morning's counter\nfrom your own kitchen.": ["今朝の売り場を\nご自宅から。", "足不出户，\n查看今早的摊位。"],
    "Gajwa Market, stall A-12. The camera is on, and the apples went out a few minutes ago.": ["Gajwa MarketのA-12店舗。カメラが稼働中で、数分前にリンゴが並びました。", "Gajwa Market A-12摊位。摄像头已开启，苹果刚刚上架。"],
    "Pull it closer": ["近づいて見る", "拉近看看"],
    "Zoom in until you can\nsee every bruise.": ["小さな傷まで\n拡大して確認。", "放大画面，\n查看细小碰伤。"],
    "Drag across the counter, then add only what you like the look of.": ["売り場をドラッグして、気に入った商品だけを追加できます。", "拖动查看整个摊位，只加入看中的商品。"],
    "Nearest market first": ["近くの市場から", "先看附近市场"],
    "Eight markets,\ntwenty four stalls, connected.": ["8つの市場と\n24店舗がつながっています。", "连接8个市场，\n24家店铺。"],
    "Turn on location and the closest market comes first. Photo-only stalls show the minute the picture was taken.": ["位置情報を許可すると近くの市場から表示します。写真のみの店舗では撮影時刻も確認できます。", "开启定位后优先显示附近市场。仅提供照片的店铺也会显示拍摄时间。"],
    "SCROLL": ["スクロール", "向下滚动"],
    "loading the counter": ["売り場を読み込み中", "正在加载摊位"],
    "Skip to content": ["本文へ移動", "跳至正文"],
    "Zones": ["区画", "分区"],
    "not on MarketMesh yet": ["MarketMesh未登録", "尚未加入MarketMesh"],
    "See the counter\nbefore you leave home.": ["出かける前に\n売り場を見てみよう。", "出门前，\n先看看摊位。"],
    "Watch live stall cameras and freshly stamped counter photos from traditional markets, then add exactly what the AI sees on the table.": ["伝統市場のカメラや撮影時刻付きの写真を見て、AIが認識した商品をカートに追加できます。", "查看传统市场的实时摄像头和带拍摄时间的照片，将AI识别的商品加入购物车。"],
    "Watch live stalls": ["売り場ライブを見る", "查看摊位直播"],
    "Find a market": ["市場を探す", "寻找市场"],
    "Markets connected": ["接続済み市場", "已连接市场"],
    "Stalls listed": ["登録店舗", "已登记店铺"],
    "Live cameras": ["ライブカメラ", "直播摄像头"],
    "Items detected": ["検出した品目", "已识别商品"],
    "Find a market by area": ["地域から市場を探す", "按地区寻找市场"],
    "Narrow it down: country → state → city → market.": ["国 → 広域自治体 → 市・郡・区 → 市場の順に絞り込みます。", "按国家 → 道／广域市 → 市／郡／区 → 市场逐步筛选。"],
    "Open this market": ["この市場を見る", "查看该市场"],
    "Take a closer look at the counter": ["売り場をもっと近くで", "近距离查看摊位"],
    "Recorded footage with sample product annotations. Try digital zoom and pan.": ["録画映像と商品検出のサンプルです。拡大・移動をお試しください。", "这是录播视频和商品标注示例，可尝试缩放和平移。"],
    "Just-refreshed counter photos": ["更新されたばかりの売り場写真", "刚更新的摊位照片"],
    "Stalls without a camera show a photo and the exact time it was taken.": ["カメラのない店舗では、写真と正確な撮影時刻を表示します。", "无摄像头的店铺提供照片及准确拍摄时间。"],
    "Connected markets": ["つながっている市場", "已连接的市场"],
    "How it works": ["使い方", "使用方法"],
    "Pick a market": ["市場を選ぶ", "选择市场"],
    "Use the area filter or the map to find one near you.": ["地域フィルターや地図で近くの市場を探せます。", "通过地区筛选或地图寻找附近市场。"],
    "Check the counter": ["売り場を確認する", "查看摊位"],
    "Zoom and pan the live camera, or read the photo timestamp.": ["カメラを拡大・移動するか、写真の撮影時刻を確認します。", "缩放、平移直播画面，或查看照片拍摄时间。"],
    "Add what you see": ["見つけた商品を追加", "加入看中的商品"],
    "Add the AI-detected items, and call the stall if you need to ask.": ["AIが検出した商品を追加し、不明な点は店舗に電話で確認できます。", "加入AI识别的商品，如有疑问可致电店铺。"],
    "Let the AI suggest": ["AIにおすすめを聞く", "让AI推荐"],
    "Get the next thing to buy based on what is in your basket.": ["カートの商品に合わせて、次に買う商品を提案します。", "根据购物车中的商品推荐下一件商品。"],
    "Stalls in this market": ["この市場の店舗", "市场内店铺"],
    "Counter preview": ["売り場プレビュー", "摊位预览"],
    "Select a stall to preview it here.": ["店舗を選ぶと、ここにプレビューを表示します。", "选择店铺后可在此预览。"],
    "Market info": ["市場情報", "市场信息"],
    "Try another trade or sort order.": ["業種や並び順を変えてみてください。", "可尝试更改经营类别或排序。"],
    "Live stalls only": ["ライブ店舗のみ", "仅显示直播店铺"],
    "Traditional-market digital shopping demo": ["伝統市場デジタル買い物デモ", "传统市场数字购物演示"],
    "This free website is a community project supporting traditional markets by helping people easily find information about markets near them.": ["この無料サイトは、身近な伝統市場の情報を簡単に探せるようにする、伝統市場の活性化を目指す社会貢献プロジェクトです。", "本网站是旨在振兴传统市场的公益项目，为消费者提供便捷查找周边传统市场信息的免费服务。"],
    "Link copied.": ["リンクをコピーしました。", "链接已复制。"],
    "Saved.": ["保存しました。", "已收藏。"],
    "Removed from saved.": ["保存を解除しました。", "已取消收藏。"],
    "Snapshot saved.": ["スナップショットを保存しました。", "截图已保存。"],
    "Card": ["カード", "银行卡"],
    "Onnuri voucher": ["オンヌリ商品券", "Onnuri商品券"],
    "ZeroPay": ["ZeroPay", "ZeroPay"],
    "Cash": ["現金", "现金"],
    "In stock": ["在庫あり", "有货"],
    "Almost gone": ["残りわずか", "库存不多"],
    "Sold out": ["売り切れ", "已售罄"],
    "Closed today": ["本日休業", "今日休息"],
    "Open now": ["営業中", "营业中"],
    "For stall owners": ["出店者向け", "商家专区"],
    "Do you run this stall?": ["この店舗のオーナーですか？", "您是该店店主吗？"],
    "Search an area, market, shop or product…": ["地域・市場・店舗・商品を検索…", "搜索地区、市场、店铺或商品…"],
    "traditionalmarket": ["traditionalmarket", "traditionalmarket"],
    "Near you": ["近く", "附近"],
    "Korea": ["韓国", "韩国"],
    "Loading shops…": ["お店を読み込み中…", "正在加载店铺…"],
    "Additional shop records could not load.": ["追加の店舗情報を読み込めませんでした。", "无法加载更多店铺信息。"],
    "Address unavailable": ["住所情報なし", "暂无地址"],
    "· straight line": ["· 直線距離", "· 直线距离"],
    "View all shops": ["すべての店舗を見る", "查看全部店铺"],
    "© MarketMesh": ["© MarketMesh", "© MarketMesh"],
    "Total site views": ["サイト全体の閲覧数", "网站总浏览量"],
    "Page opens and feature clicks": ["ページ表示・機能のクリック", "页面打开与功能点击"],
    "View count unavailable.": ["閲覧数を読み込めません。", "暂时无法加载浏览量。"],
    "Total site visitors": ["サイト累計訪問者", "网站累计访客"],
    "Visitors": ["訪問者数", "访客数"],
    "By browser ·": ["ブラウザ単位 ·", "按浏览器统计 ·"],
    "onward": ["以降", "起"],
    "Visitor count unavailable.": ["訪問者数を読み込めません。", "暂时无法加载访客数。"],
    "Find nearby markets": ["近くの市場を探す", "查找附近市场"],
    "Market search results": ["市場の検索結果", "市场搜索结果"],
    "Within radius": ["検索範囲", "距离范围内"],
    "View shops in this market": ["市場内の店舗情報を見る", "查看市场内店铺信息"],
    "Phone number unavailable": ["電話番号情報なし", "暂无电话号码"],
    "Phone ·": ["電話番号 ·", "电话 ·"],
    "Source:": ["出典:", "来源:"],
    "Shops in this market": ["この市場のお店", "市场内店铺"],
    "No shop listings are available yet.": ["店舗情報はまだありません。", "暂无店铺信息。"],
    "View market layout": ["市場案内図を見る", "查看市场导览图"],
    "View shop": ["店舗を見る", "查看店铺"],
    "Explore this market": ["この市場を探検", "探索该市场"],
    "shop listings": ["件の店舗情報", "条店铺信息"],
    "markets": ["市場", "个市场"],
    "· loading more…": ["· 追加情報を読み込み中…", "· 正在加载更多…"],
    "No results. Try another area or product.": ["結果がありません。地域や商品名を変えてみてください。", "没有结果，请尝试其他地区或商品名。"],
    "Use Near me to see markets ordered by distance from you.": ["「近くを探す」で、現在地から近い順に市場を表示します。", "使用“附近”可按距离查看市场。"],
    "No markets within this radius. Try a larger radius.": ["この範囲に市場がありません。範囲を広げてみてください。", "范围内没有市场，请扩大搜索半径。"],
    "All platforms": ["すべてのプラットフォーム", "全部平台"],
    "posts": ["件の投稿", "条帖子"],
    "Choose a tag or type your own.": ["タグを選ぶか入力してください。", "请选择或输入标签。"],
    "Market posts": ["市場の投稿", "市场帖子"],
    "No sourced posts match this area, platform and tag.": ["この地域・プラットフォーム・タグに一致する投稿はまだありません。", "暂无符合地区、平台和标签的已核实帖子。"],
    "Shop photographs and goods are linked to their sources.": ["店舗の写真と取扱商品は出典から確認できます。", "店铺照片和商品均附有来源链接。"],
    "featured ·": ["件を先に表示 ·", "条优先展示 ·"],
    "videos": ["本の動画", "个视频"],
    "Articles & guides": ["記事・ガイド", "文章与指南"],
    "No articles or guides are available for this area yet.": ["この地域の記事やガイドはまだありません。", "该地区暂无文章或指南。"],
    "Near me": ["近くを探す", "附近"],
    "Allow location access in your browser.": ["ブラウザーで位置情報の利用を許可してください。", "请在浏览器中允许定位。"],
    "Location access is off. You can search by area instead.": ["位置情報がオフになっています。地域から検索できます。", "定位已关闭，可按地区搜索。"],
    "Could not locate you. Try again or choose an area.": ["現在地を確認できませんでした。再試行するか地域を選んでください。", "无法定位，请重试或选择地区。"],
    "Ordered by straight-line distance from you.": ["現在地からの直線距離順で表示します。", "按距当前位置的直线距离排序。"],
    "Location accuracy may be low.": ["位置情報の誤差が大きい可能性があります。", "定位误差可能较大。"],
    "Use Near me to search within this radius.": ["「近くを探す」で選んだ範囲内を検索します。", "点击“附近”可搜索所选半径范围。"],
    "Choose an area": ["地域を選択", "选择地区"],
    "Map unavailable. Choose a market from the list.": ["地図を利用できません。一覧から市場を選んでください。", "地图不可用，请从列表选择市场。"],
    "markets ·": ["市場 ·", "个市场 ·"],
    "shop listings. Market snapshot: 2025-11-10. Shop listings combine Onnuri records and official market directories.": ["件の店舗情報。市場データ基準日：2025-11-10。オンヌリ加盟店資料と市場公式案内を使用しています。", "条店铺信息。市场资料基准日：2025-11-10。店铺信息结合Onnuri名录与市场官方指南。"],
    "Additional merchant records could not load. Basic search remains available.": ["追加の加盟店資料を読み込めませんでした。基本検索は利用できます。", "无法加载更多商家资料，基本搜索仍可使用。"],
    "Could not load markets.": ["市場情報を読み込めませんでした。", "无法加载市场信息。"],
    "Try again": ["再試行", "重试"],
    "Market visit": ["市場訪問", "市场探访"],
    "Market visit starts at": ["市場訪問の開始位置", "市场探访开始于"],
    "Play video:": ["動画を再生：", "播放视频："],
    "Play video": ["動画を再生", "播放视频"],
    "Select English under Settings → Audio track in the player. English captions are requested; the default audio may differ.": ["プレーヤーの「設定 → 音声トラック」でEnglishを選んでください。英語字幕を要求しますが、初期音声は異なる場合があります。", "请在播放器“设置 → 音轨”中选择English。系统会请求英文字幕，但默认音轨可能不同。"],
    "Watch original ↗": ["元の動画を見る ↗", "观看原视频 ↗"],
    "Player not working? Return to preview": ["再生できませんか？プレビューに戻る", "无法播放？返回预览"],
    "Preview restored. Try again or open the original link below.": ["プレビューに戻りました。再試行するか下の原文リンクを開いてください。", "已返回预览。请重试或打开下方原链接。"],
    "If playback is unavailable, open the original link.": ["再生できない場合は、元のリンクを開いてください。", "若无法播放，请打开原链接。"],
    "View post": ["投稿を見る", "查看帖子"],
    "Open original": ["原文を開く", "打开原文"],
    "Open the original post to see its photos or video.": ["写真や動画は元の投稿を開いてご覧ください。", "请打开原帖查看照片或视频。"],
    "Original preview:": ["元のプレビュー：", "原始预览："],
    "Original post image:": ["元の投稿画像：", "原帖图片："],
    "About this post": ["この投稿について", "关于此帖子"],
    "Photos and videos open in the original post.": ["写真や動画は元の投稿でご覧いただけます。", "照片和视频可在原帖中查看。"],
    "Written post summary · video playback requires verified language.": ["投稿文の要約 · 動画の再生には言語の確認が必要です。", "帖子文字摘要 · 视频播放需要核实语言。"],
    "Only clicking View post loads the platform’s player; it may use cookies.": ["「投稿を見る」を押すとプラットフォームのプレーヤーを読み込みます。Cookieが使われる場合があります。", "点击“查看帖子”后才加载平台播放器，可能使用Cookie。"],
    "Original post ↗": ["元の投稿 ↗", "原始帖子 ↗"],
    "Copy post link:": ["投稿リンクをコピー：", "复制帖子链接："],
    "Copy link": ["リンクをコピー", "复制链接"],
    "Original creator": ["元の投稿者", "原发布者"],
    "Use the original-post link to copy its address.": ["元の投稿リンクからアドレスをコピーしてください。", "请通过原帖链接复制地址。"],
    "Post link copied.": ["投稿リンクをコピーしました。", "帖子链接已复制。"],
    "Could not copy. Use the original-post link.": ["コピーできませんでした。元の投稿リンクをご利用ください。", "无法复制，请使用原帖链接。"],
    "Loading Instagram…": ["Instagramを読み込み中…", "正在加载Instagram…"],
    "Loading YouTube…": ["YouTubeを読み込み中…", "正在加载YouTube…"],
    "Show more": ["もっと見る", "查看更多"],
    "Showing all": ["すべて表示中", "已显示全部"],
    "No featured visits match this area and language yet. Explore other visits below.": ["この地域と言語に合う著名人の訪問動画はまだありません。下の他の訪問動画をご覧ください。", "暂无符合该地区与语言的名人探访视频，请浏览下方其他探访视频。"],
    "No verified videos match this area and video language.": ["この地域と選択言語に合う確認済みの動画がありません。", "暂无符合该地区与所选语言的已核实视频。"],
    "Market videos": ["市場の動画", "市场视频"],
    "See more market visits": ["他の市場訪問を見る", "查看更多市场探访"],
    "Choose a published plan": ["公開案内図を選択", "选择已发布的导览图"],
    "Fit": ["全体表示", "适应画面"],
    "Shop layout": ["店舗配置図", "店铺分布图"],
    "Official indoor map · partial preview": ["公式屋内地図 · 一部のプレビュー", "官方室内地图 · 局部预览"],
    "Market area map · not individual stall positions": ["市場の区画案内図 · 個別店舗の位置ではありません", "市场区域导览图 · 非具体摊位位置"],
    "Checked": ["確認", "核实"],
    "Plan as of": ["図面の基準日", "图纸基准日"],
    "Source published": ["資料公開日", "资料发布日期"],
    "Publication date unavailable": ["公開日不明", "未提供发布日期"],
    "Unaltered publisher original. Current shops may differ.": ["発行元の原図をそのまま表示します。現在の店舗構成と異なる場合があります。", "原样展示发布方原图，可能与当前店铺情况不同。"],
    "Original image ↗": ["元の画像 ↗", "原始图片 ↗"],
    "View publisher source ↗": ["発行元の資料を見る ↗", "查看发布方原始资料 ↗"],
    "Open official indoor map ↗": ["公式屋内地図を開く ↗", "打开官方室内地图 ↗"],
    "This plan is available on the publisher’s site. Open the original using the source links.": ["この案内図は発行元のサイトで閲覧できます。出典リンクから原図を開いてください。", "此导览图可在发布方网站查看，请通过来源链接打开原图。"],
    "Loading original plan…": ["原図を読み込み中…", "正在加载原始导览图…"],
    "Zoom in, then scroll inside the plan to pan.": ["拡大後、図の内側をスクロールして移動してください。", "放大后，在图内滚动即可平移。"],
    "Plan unavailable here. Use the original image or publisher link below.": ["案内図を読み込めません。下の元画像または発行元のリンクをご利用ください。", "无法加载导览图，请使用下方原图或发布方链接。"],
    "Detailed shop location unavailable": ["店舗の詳細位置は未提供", "未提供店铺详细位置"],
    "Location details from the cited directory. We have not added an unverified stall pin to this plan.": ["引用した名簿の位置情報です。未確認の店舗ピンは案内図に追加していません。", "位置来自所引用的名录，未在图上添加未经核实的摊位标记。"],
    "Find your way inside": ["市場内の道案内", "市场内部导览"],
    "Expand market plan": ["大きな案内図を開く", "展开市场导览图"],
    "Article": ["記事", "文章"],
    "Guide": ["ガイド", "指南"],
    "Social post": ["SNS投稿", "社交帖子"],
    "Official channel · not an individual post": ["公式チャンネル · 個別の投稿ではありません", "官方频道 · 非单篇帖子"],
    "Article image source:": ["記事画像の出典：", "文章图片来源："],
    "Original title": ["原題", "原始标题"],
    "Search-index evidence only · full source not accessed": ["検索索引のみの根拠 · 原文は直接閲覧できていません", "仅凭搜索索引核实 · 未直接访问全文"],
    "Published": ["公開日", "发布时间"],
    "date unavailable": ["日付不明", "未提供日期"],
    "Market social posts": ["市場のSNS投稿", "市场社交帖子"],
    "Preview original images with creator credit. Only clicking View post loads the platform player or opens the original.": ["投稿者のクレジット付きで元画像を表示します。「投稿を見る」を押すとプレーヤーまたは元の投稿が開きます。", "预览原始图片并注明作者。点击“查看帖子”后才加载播放器或打开原帖。"],
    "Read a little more": ["もう少し読む", "继续阅读"],
    "Original reporting, guides and channels. Past events and visitor opinions are not current guarantees.": ["元の記事・ガイド・チャンネルです。過去の出来事や訪問者の意見は、現在の状況を保証しません。", "原始报道、指南及频道。过往事件和访客观点不代表当前情况。"],
    "Market social stories": ["市場のSNSストーリー", "市场社交故事"],
    "No verified posts yet.": ["確認済みの投稿はまだありません。", "暂无已核实帖子。"],
    "Market articles and guides": ["市場の記事・ガイド", "市场文章与指南"],
    "No matching articles or channels have been verified yet.": ["条件に合う記事やチャンネルはまだ確認できていません。", "暂无符合条件的已核实文章或频道。"],
    "Inside the market": ["市場の中へ", "走进市场"],
    "Original publisher plan, covering only the labelled section. Current tenancies are not guaranteed.": ["発行元の原図で、表示された区画のみを対象としています。現在の入居店舗を保証するものではありません。", "发布方原图仅涵盖标示区域，不保证当前入驻店铺情况。"],
    "No verified stall plan yet. View the market’s location instead.": ["確認済みの店舗配置図はまだありません。市場の所在地をご確認ください。", "暂无已核实的店铺分布图，可查看市场位置。"],
    "Open original plan ↗": ["原図を開く ↗", "打开原始导览图 ↗"],
    "Open location map ↗": ["位置地図を開く ↗", "打开位置地图 ↗"],
    "Full market details ↗": ["市場の詳細を見る ↗", "查看市场完整信息 ↗"],
    "Walk through on video": ["動画で歩いてみる", "跟随视频逛市场"],
    "Location map · not a stall layout": ["位置地図 · 店舗配置図ではありません", "位置地图 · 非店铺分布图"],
    "We have not verified a public floor plan for this exact market.": ["この市場の公開配置図はまだ確認できていません。", "尚未核实该市场的公开平面图。"],
    "location map": ["位置地図", "位置地图"],
    "Source coordinates are also unavailable. Search the original map by address.": ["出典に座標がありません。元の地図で住所を検索してください。", "来源也未提供坐标，请在原地图中按地址搜索。"],
    "Open Naver Maps ↗": ["Naver Mapsを開く ↗", "打开Naver Maps ↗"],
    "Map unavailable. Please use the Naver Maps link.": ["地図を利用できません。Naver Mapsのリンクをご利用ください。", "地图不可用，请使用Naver Maps链接。"],
    "Open the web preview to load the map": ["地図を見るにはウェブプレビューを開いてください", "请打开网页预览以加载地图"],
    "This page was opened as a file. Browsers cannot fetch the market data this way. Open the locally served website instead; your search and selected market will be kept.": ["このページはファイルとして開かれています。この方法では市場データを取得できません。ローカルサーバーのサイトを開くと、検索内容と選択した市場を引き継げます。", "此页面以本地文件方式打开，浏览器无法加载市场数据。请打开本地服务器提供的网站，搜索条件和已选市场会保留。"],
    "Open working web preview": ["ウェブプレビューを開く", "打开网页预览"],
    "If the preview is unavailable, run this command from the real website folder, then open the link again:": ["接続できない場合はreal websiteフォルダーで次のコマンドを実行し、リンクを開き直してください：", "若预览不可用，请在real website文件夹运行以下命令，然后重新打开链接："],
    "Default address: http://127.0.0.1:8000. If you configured another port, use that address instead. Do not disable browser security.": ["標準アドレス：http://127.0.0.1:8000。別のポートを設定した場合はそのアドレスをご利用ください。ブラウザーのセキュリティを無効にしないでください。", "默认地址：http://127.0.0.1:8000。如设置了其他端口，请使用对应地址。无需关闭浏览器安全设置。"],
    "Market location from the cited record; not the original post’s GPS.": ["引用資料にある市場の位置です。投稿の撮影GPSではありません。", "位置来自所引资料，并非原帖拍摄GPS。"],
    "Market on map ↗": ["市場の位置 ↗", "市场位置 ↗"],
    "Address only · no coordinates": ["住所のみ · 座標なし", "仅地址 · 无坐标"],
    "No coordinates · listed only": ["座標なし · 一覧のみ", "未提供坐标 · 仅列表展示"],
    "View market location": ["市場の位置を見る", "查看市场位置"],
    "No markets found. Try another region or search.": ["市場が見つかりません。地域や検索語を変えてください。", "未找到市场，请尝试其他地区或关键词。"],
    "Share your location to see nearby markets and distances.": ["位置情報を共有すると、近くの市場と距離を表示します。", "允许定位后可查看附近市场及距离。"],
    "Use my location": ["現在地を使う", "使用当前位置"],
    "Straight-line distance from you ·": ["現在地からの直線距離 ·", "距当前位置的直线距离 ·"],
    "No markets with source coordinates in this radius. Try a wider radius.": ["この範囲に座標が確認された市場がありません。範囲を広げてください。", "该范围内没有已核实坐标的市场，请扩大半径。"],
    "on map": ["件を地図に表示", "个已显示在地图"],
    "without coordinates": ["件は座標なし", "个未提供坐标"],
    "View source": ["出典を見る", "查看来源"],
    "No shops verified from public sources yet.": ["公開資料で確認した店舗情報はまだありません。", "暂无经公开来源核实的店铺信息。"],
    "Shop information could not load. Try the market details page.": ["店舗情報を読み込めませんでした。市場の詳細ページをご確認ください。", "无法加载店铺信息，请查看市场详情页。"],
    "Goods not provided": ["取扱品目は未提供", "未提供经营商品"],
    "The source has no coordinates. This market is listed without a pin.": ["出典に座標がないため、ピンなしで一覧に表示しています。", "来源未提供坐标，因此仅列出市场，不标注地图位置。"],
    "Market details": ["市場案内", "市场详情"],
    "Naver Maps": ["Naver Maps", "Naver Maps"],
    "Shops with sources": ["出典のある店舗", "有来源记录的店铺"],
    "Selected market": ["選択した市場", "所选市场"],
    "Market information": ["市場情報", "市场信息"],
    "Finding your location…": ["現在地を確認中…", "正在定位…"],
    "Location unavailable. Check permission or search by region.": ["現在地を利用できません。位置情報の権限を確認するか地域で検索してください。", "无法获取位置，请检查定位权限或按地区搜索。"],
    "Distances from your location · used only in this tab.": ["現在地からの距離 · このタブ内でのみ使用します。", "距当前位置的距离 · 仅在此标签页使用。"],
    "Market, area or goods": ["市場名・地域・取扱商品", "市场、地区或商品"],
    "Explore": ["全国の", "探索韩国的"],
    "traditional markets across Korea.": ["の伝統市場を探せます。", "个传统市场。"],
    "Could not load market data. Please retry.": ["市場データを読み込めませんでした。再試行してください。", "无法加载市场数据，请重试。"],
    "Seoul": ["ソウル", "首尔"],
    "Busan": ["釜山", "釜山"],
    "Daegu": ["大邱", "大邱"],
    "Incheon": ["仁川", "仁川"],
    "Gwangju": ["光州", "光州"],
    "Daejeon": ["大田", "大田"],
    "Ulsan": ["蔚山", "蔚山"],
    "Sejong": ["世宗", "世宗"],
    "Gyeonggi": ["京畿道", "京畿道"],
    "Gangwon": ["江原道", "江原道"],
    "North Chungcheong": ["忠清北道", "忠清北道"],
    "South Chungcheong": ["忠清南道", "忠清南道"],
    "Jeonbuk": ["全北", "全北"],
    "South Jeolla": ["全羅南道", "全罗南道"],
    "North Gyeongsang": ["慶尚北道", "庆尚北道"],
    "South Gyeongsang": ["慶尚南道", "庆尚南道"],
    "Jeju": ["済州", "济州"],
    "Not provided by source": ["出典に情報なし", "来源未提供"],
    "Available": ["あり", "有"],
    "Not available": ["なし", "无"],
    "Market not found": ["市場が見つかりません", "未找到市场"],
    "Browse all markets": ["全国の市場を見る", "浏览所有市场"],
    "Explore shops & products": ["店舗・商品を見る", "浏览店铺与商品"],
    "Naver Map ↗": ["Naver Maps ↗", "Naver Maps ↗"],
    "Public engagement": ["みんなの反応", "公众互动"],
    "Market sections": ["市場のセクション", "市场内容"],
    "Shops & products": ["店舗・商品", "店铺与商品"],
    "Layout": ["案内図", "导览图"],
    "Visitor information": ["訪問案内", "到访信息"],
    "Videos": ["動画", "视频"],
    "Stories & visits": ["ストーリー・訪問記", "故事与探访"],
    "Photos": ["写真", "照片"],
    "Before you visit": ["訪問前に", "到访前须知"],
    "Market type": ["市場の種類", "市场类型"],
    "Market days": ["開市日", "开市日期"],
    "Goods listed": ["登録された取扱商品", "记录中的商品"],
    "Stalls in source": ["出典の店舗数", "来源记载的店铺数"],
    "Opened": ["開設", "开设时间"],
    "Public toilets": ["公衆トイレ", "公共卫生间"],
    "Vouchers": ["商品券", "商品券"],
    "Market days and stall totals come from the cited record, not a live register. The shop directory above may contain fewer listings.": ["開市日と店舗総数は引用資料の情報で、現在の名簿ではありません。上の店舗一覧は一部のみの場合があります。", "开市日期和店铺总数来自所引资料，并非实时名录。上方店铺目录可能仅包含部分店铺。"],
    "Website listed by source ↗": ["出典に掲載されたウェブサイト ↗", "来源列出的网站 ↗"],
    "See the market": ["市場を見てみる", "看看市场"],
    "Original creators’ videos in your selected language. These are not live; prices and opening may have changed. Use the original link if playback is restricted.": ["選んだ言語の投稿者オリジナル動画です。ライブではなく、価格や営業状況は変わっている場合があります。再生が制限される場合は元のリンクをご利用ください。", "创作者以所选语言发布的原始视频，并非直播，价格和营业情况可能已变化。若播放受限，请使用原链接。"],
    "Market photographs": ["市場の写真", "市场照片"],
    "Sources, not guesses": ["情報の出典", "信息来源"],
    "Data as of": ["データ基準日", "数据基准日"],
    "View original source ↗": ["元の資料を見る ↗", "查看原始资料 ↗"],
    "Address source ↗": ["住所の出典 ↗", "地址来源 ↗"],
    "Source addresses may include historical names or typos. Confirm current details before travelling.": ["出典の住所には旧行政名や誤記が含まれる場合があります。訪問前に現在の情報をご確認ください。", "来源地址可能包含旧行政名称或笔误，到访前请确认现有信息。"],
    "Coverage & counting policy": ["収録範囲・集計基準", "收录范围与统计标准"],
    "Copy the browser address to share this market.": ["共有するにはブラウザーのアドレスをコピーしてください。", "请复制浏览器地址以分享该市场。"],
    "Market information unavailable": ["市場情報を利用できません", "市场信息不可用"],
    "A little market context": ["市場を知る", "了解市场"],
    "· its story": ["· その歩み", "· 市场故事"],
    "Paper": ["紙", "纸质"],
    "Digital": ["デジタル", "电子"],
    "Onnuri records": ["オンヌリ加盟店資料", "Onnuri商家记录"],
    "Based on public merchant records. Confirm current acceptance with the shop. Registration year is not the opening year.": ["公開加盟店資料に基づきます。現在の利用可否は店舗にご確認ください。登録年は開業年ではありません。", "依据公开商家资料，当前是否接受请向店铺确认。登记年份不等于开业年份。"],
    "Registered": ["加盟登録", "加盟登记"],
    "unknown": ["不明", "未知"],
    "Original Onnuri data": ["オンヌリ原資料", "Onnuri原始资料"],
    "2026-07-31 is the date shown on the dataset page. Its row count differs from the download, so individual record dates remain unverified.": ["2026-07-31は資料提供ページの基準日です。ページとダウンロードの件数が異なるため、個別行の基準日は未確認です。", "2026-07-31为资料页面所示基准日。页面与下载文件的记录数不同，各行的基准日期尚未核实。"],
    "Could not save. Check your browser storage settings.": ["保存できませんでした。ブラウザーの保存設定をご確認ください。", "无法保存，请检查浏览器存储设置。"],
    "Saved on this browser only; not synced to an account.": ["このブラウザーに保存しました。アカウントとは同期されません。", "仅保存在此浏览器中，不与账号同步。"],
    "Removed from saved shops.": ["保存した店舗から削除しました。", "已从收藏店铺中移除。"],
    "Shop link copied.": ["店舗リンクをコピーしました。", "店铺链接已复制。"],
    "Copy this address to share:": ["このアドレスをコピーして共有してください：", "请复制此地址分享："],
    "Call ·": ["電話 ·", "拨打 ·"],
    "Phone unavailable": ["電話番号未確認", "暂无已核实电话号码"],
    "Market approx.": ["市場まで約", "距市场约"],
    "Historical source:": ["記録の基準年：", "历史资料年份："],
    "Search-index evidence only · Full source not accessed": ["検索索引のみの根拠 · 原文は直接閲覧できていません", "仅凭搜索索引核实 · 未直接访问全文"],
    "What they sell": ["取扱商品", "经营商品"],
    "Specific goods not provided": ["具体的な取扱商品は未提供", "未提供具体商品"],
    "Location": ["所在地", "位置"],
    "Street address unavailable · check the original directory": ["詳細住所なし · 元の名簿でご確認ください", "未提供详细地址 · 请查看原始名录"],
    "Stall ·": ["店舗位置 ·", "摊位 ·"],
    "Opening hours": ["営業時間", "营业时间"],
    "Hours unverified. Confirm with the shop before visiting.": ["営業時間は未確認です。訪問前に店舗にご確認ください。", "营业时间尚未核实，到访前请联系店铺确认。"],
    "Directions ↗": ["道順 ↗", "路线 ↗"],
    "Share link": ["リンクを共有", "分享链接"],
    "Directions opens a Naver shop search, not a verified stall pin or live opening status.": ["道順はNaverの店舗名検索を開きます。正確な店舗ピンや現在の営業を保証しません。", "路线链接打开Naver店名搜索，不保证精准摊位位置或实时营业状态。"],
    "Source-listed menu": ["出典に掲載されたメニュー", "来源列出的菜单"],
    "Same-name records need review before linking to an existing shop.": ["同名店舗があるため、既存店舗との関連付けを確認中です。", "存在同名店铺，与现有店铺的关联仍待核实。"],
    "Market layout": ["市場案内図", "市场导览图"],
    "Shop source ↗": ["店舗の原資料 ↗", "店铺原始来源 ↗"],
    "Shops inside the market": ["市場内の店舗", "市场内店铺"],
    "shops": ["店舗", "家店铺"],
    "Find what each shop sells. These are source-listed shops, not a complete tenant register. Confirm menus, opening and prices before visiting.": ["各店の取扱商品をご覧ください。出典から確認した一部の店舗で、全店舗の名簿ではありません。メニュー・営業・価格は訪問前にご確認ください。", "先了解各店商品。此处仅列出有来源记录的部分店铺，并非完整名录。菜单、营业和价格请在到访前确认。"],
    "Some shop files could not load. Refresh to try again.": ["一部の店舗資料を読み込めませんでした。更新して再試行してください。", "部分店铺资料加载失败，请刷新重试。"],
    "Search shops, products or menus": ["店舗・商品・メニューを検索", "搜索店铺、商品或菜单"],
    "e.g. fish, side dishes, noodles": ["例：魚、惣菜、麺", "例如：鱼、小菜、面条"],
    "Category": ["分類", "类别"],
    "All categories": ["すべての分類", "全部类别"],
    "Clear filters": ["絞り込みを解除", "清除筛选"],
    "Show more shops": ["店舗をもっと見る", "查看更多店铺"],
    "Shop listings are not available yet": ["店舗一覧はまだありません", "暂无店铺列表"],
    "We have a market record, but no verified shop-and-product listings yet. We do not fill this gap with sample shops.": ["市場情報はありますが、確認済みの店舗・商品情報はまだありません。架空の店舗で補うことはありません。", "已有市场记录，但暂无已核实的店铺及商品列表，不会以示例店铺填充。"],
    "Shop coverage & sources": ["店舗資料の範囲・出典", "店铺资料范围与来源"],
    "Saved shops in this market": ["この市場で保存した店舗", "此市场内已收藏店铺"],
    "No matching shops. Try another product or clear the filters.": ["一致する店舗がありません。商品名を変えるか絞り込みを解除してください。", "无匹配店铺，请尝试其他商品名或清除筛选。"],
    "Matches:": ["検索結果：", "搜索结果："],
    "shown": ["件を表示", "条已显示"],
    "Produce & fruit": ["農産物・果物", "农产品与水果"],
    "Seafood": ["水産物", "水产品"],
    "Meat & poultry": ["精肉・鶏肉", "肉类与禽类"],
    "Groceries & side dishes": ["食品・惣菜", "食品与小菜"],
    "Food & dining": ["飲食・食べ歩き", "餐饮与小吃"],
    "Clothing & accessories": ["衣類・雑貨", "服装与杂货"],
    "Home & kitchen": ["生活・台所用品", "家居与厨具"],
    "Flowers & plants": ["花・植物", "花卉与植物"],
    "Services": ["サービス", "生活服务"],
    "Other": ["その他", "其他"],
    "Search a shop, market or product…": ["店舗・市場・商品を検索…", "搜索店铺、市场或商品…"],
    "Choose a market": ["市場を選択", "选择市场"],
    "km · to market, straight line": ["km · 市場までの直線距離", "km · 距市场的直线距离"],
    "No photographed shops match these filters yet. Search all markets for more shop listings.": ["条件に合う写真付き店舗はまだありません。全国の市場から他の店舗を探せます。", "暂无符合条件的有照片店铺。可搜索全部市场以查看更多店铺。"],
    "Location unavailable. Choose an area to search.": ["位置情報を利用できません。地域を選んで検索してください。", "定位不可用，请选择地区搜索。"],
    "Ordered by distance to each shop’s market.": ["各店舗がある市場までの距離順です。", "按到各店铺所在市场的距离排序。"],
    "Could not load shops.": ["店舗を読み込めませんでした。", "无法加载店铺。"],
    "Shop information unavailable": ["店舗情報を利用できません", "店铺信息不可用"],
    "Some shop records failed to load. Refresh to try again.": ["一部の店舗情報を読み込めませんでした。更新して再試行してください。", "部分店铺记录加载失败，请刷新重试。"],
    "Check the shop link. We will not substitute a different shop.": ["店舗リンクをご確認ください。別の店舗で代替することはありません。", "请检查店铺链接，不会用其他店铺替代。"],
    "Find a shop": ["店舗を探す", "寻找店铺"],
    "Photo:": ["写真：", "照片："],
    "This listing summarizes public sources. The check date is not merchant confirmation or a guarantee of current stock, prices or opening.": ["公開資料の要約です。確認日は店舗による確認ではなく、現在の在庫・価格・営業を保証するものではありません。", "此信息为公开资料摘要，核实日期不代表商家确认，也不保证当前库存、价格或营业状态。"],
    "Stories from this shop’s market": ["この店舗がある市場のストーリー", "该店所在市场的故事"],
    "Matched to this market, not a claim that this particular shop appears in the video or article.": ["市場に関連する資料です。この店舗が動画や記事に登場するという意味ではありません。", "内容与该市场关联，不表示这家店铺一定出现在视频或文章中。"],
    "Could not load shop information": ["店舗情報を読み込めませんでした", "无法加载店铺信息"],
    "Markets:": ["市場：", "市场："],
    "My location": ["現在地", "我的位置"],
    "OpenStreetMap · fallback": ["OpenStreetMap · 代替表示", "OpenStreetMap · 备用地图"],
    "Map unavailable · use the list": ["地図を利用できません · 一覧をご利用ください", "地图不可用 · 请使用列表"],
    "Map tiles unavailable · market pins and list available": ["背景地図を読み込めません · 市場ピンと一覧は利用できます", "底图不可用 · 市场标记和列表仍可用"],
    "The map is unavailable. Select a market from the list.": ["地図を利用できません。一覧から市場を選んでください。", "地图不可用，请从列表选择市场。"],
    "Market and shop photos": ["市場・店舗の写真", "市场与店铺照片"],
    "Previous photo": ["前の写真", "上一张照片"],
    "Next photo": ["次の写真", "下一张照片"],
    "Open full-size photo:": ["写真を原寸で開く：", "打开完整尺寸照片："],
    "This photo could not load. You can open its source below.": ["写真を読み込めませんでした。下の出典リンクをご利用ください。", "照片加载失败，可打开下方来源链接。"],
    "Shop in this market": ["この市場の店舗", "市场内店铺"],
    "Market photo": ["市場の写真", "市场照片"],
    "Photo source:": ["写真の出典：", "照片来源："],
    "markets · zoom in": ["市場 · 拡大して見る", "个市场 · 放大查看"],
    "No-narration walk": ["ナレーションなしの散策", "无旁白漫步"],
    "Language unverified": ["言語未確認", "语言未核实"],
    "audio option": ["選択可能な音声", "可选音轨"],
    "subtitles": ["字幕", "字幕"],
    "on-screen text": ["画面内テキスト", "画面文字"],
    "caption · video language unverified": ["投稿文 · 動画の言語は未確認", "帖子文字 · 视频语言未核实"],
    "written post": ["投稿文", "文字帖子"],
    "Translate original ↗": ["原文を翻訳して読む ↗", "翻译阅读原文 ↗"],
    "Site language ·": ["サイトの言語 ·", "网站语言 ·"],
    "Include no-narration walks": ["ナレーションなしの散策動画を含める", "包含无旁白漫步视频"],
    "Only videos and written posts verified in your site language are shown. Change language in the header.": ["サイトの選択言語が確認された動画と投稿のみ表示します。言語はページ上部で変更できます。", "仅展示已核实为网站所选语言的视频与文字帖子。可在页首更改语言。"],
    "+ no-narration walks": ["+ ナレーションなしの散策", "+ 无旁白漫步"],
    "Swipe or use the arrows": ["スワイプまたは矢印で移動", "滑动或使用箭头"],
    "· Previous": ["· 前へ", "· 上一个"],
    "· Next": ["· 次へ", "· 下一个"],
    "Views": ["閲覧数", "浏览量"],
    "Likes": ["いいね", "点赞数"],
    "Counts unavailable": ["集計を取得できません", "统计不可用"],
    "Views —": ["閲覧数 —", "浏览量 —"],
    "Like —": ["いいね —", "点赞 —"],
    "Refresh counts": ["集計を更新", "刷新统计"],
    "Public MarketMesh totals, not social-platform counts. Views: once per browser per market per day (Korea time). Likes: one per browser, removable. An anonymous first-party cookie remembers your choice.": ["MarketMesh全体の公開集計で、SNSの数値ではありません。閲覧数は韓国時間で市場・ブラウザーごとに1日1回、いいねはブラウザーごとに1回で取り消せます。匿名の自社Cookieで選択を記憶します。", "这是MarketMesh公开统计，并非社交平台数据。浏览量按韩国时间每个浏览器、每个市场每天计一次；每个浏览器可点赞一次并可取消。匿名本站Cookie会记住选择。"],
    "Like": ["いいね", "点赞"],
    "Counts unavailable. No estimated numbers are shown. Try refreshing.": ["集計を取得できません。推定値は表示しません。更新してみてください。", "统计暂不可用，不显示估算数据。请尝试刷新。"],
    "Saved publicly.": ["公開集計に反映しました。", "已计入公开统计。"],
    "Not saved. Check your connection and allow site cookies, then retry.": ["保存できませんでした。接続とCookie設定を確認し、再試行してください。", "未保存，请检查网络并允许网站Cookie后重试。"],
    "Find the market, the shop, and what you need.": ["市場もお店も、欲しいものも。", "找到市场、店铺和心仪商品。"],
    "Try a market name, a neighbourhood, socks, or seasonal fruit.": ["市場名、地域名、靴下、旬の果物などで検索できます。", "可尝试市场名、街区、袜子或时令水果。"],
    "All goods": ["すべての商品", "全部商品"],
    "Meat": ["精肉", "肉类"],
    "Groceries": ["食料品", "食品杂货"],
    "Clothing": ["衣類", "服装"],
    "Area": ["地域", "地区"],
    "Radius": ["半径", "半径"],
    "Location off": ["位置情報オフ", "定位已关闭"],
    "Shops": ["お店", "店铺"],
    "Best match": ["関連度順", "最佳匹配"],
    "Nearest first": ["近い順", "距离优先"],
    "Show more results": ["結果をもっと見る", "查看更多结果"],
    "Fit results": ["結果全体を表示", "显示全部结果"],
    "Open full map": ["全画面の地図を開く", "打开完整地图"],
    "See more shops": ["他の店舗を見る", "查看更多店铺"],
    "Market visits with familiar faces": ["おなじみの人と市場訪問", "跟随熟悉的面孔逛市场"],
    "Explore markets through video": ["動画で出会う市場", "跟着视频逛市场"],
    "Celebrity and creator market visits": ["有名人・クリエイターの市場訪問", "名人与创作者的市场探访"],
    "Other market videos": ["その他の市場動画", "其他市场视频"],
    "No videos match this area and language yet.": ["この地域と言語に合う動画はまだありません。", "暂无符合该地区和所选语言的视频。"],
    "Market news on social media": ["SNSで見る市場の話題", "社交媒体上的市场动态"],
    "Videos, social posts & articles": ["動画・SNS・記事を見る", "查看视频、社交帖子与文章"],
    "No posts match this language, platform and tag yet.": ["この言語・プラットフォーム・タグに合う投稿はまだありません。", "暂无符合所选语言、平台和标签的帖子。"],
    "No articles or guides are available in this language yet.": ["この言語の記事やガイドはまだありません。", "暂无此语言的文章或指南。"],
    "Platform": ["プラットフォーム", "平台"],
    "Search hashtags": ["ハッシュタグを検索", "搜索话题标签"],
    "Clear tag": ["タグを解除", "清除标签"],
    "Sources": ["出典", "来源"],
    "Distances are straight-line distances to each market. Your location stays in this tab. Check hours and goods with the shop before visiting.": ["距離は市場までの直線距離です。位置情報はこのタブ内でのみ使用します。営業時間や商品は訪問前に店舗にご確認ください。", "距离为到市场的直线距离，定位仅在此标签页使用。到访前请向店铺确认营业时间与商品。"],
    "View data sources & dates": ["データの出典・日付を見る", "查看数据来源与日期"],
    "Loading markets…": ["市場を読み込み中…", "正在加载市场…"],
    "Live market products": ["市場の商品をリアルタイムで確認", "实时查看市场商品"],
    "Browse shops →": ["店舗を見る →", "浏览店铺 →"],
    "Province / city": ["広域自治体", "道／广域市"],
    "With original market plans": ["原本の市場案内図あり", "附有原始市场导览图"],
    "All regions · clear filters": ["全国 · 絞り込みを解除", "全国 · 清除筛选"],
    "Connecting map…": ["地図に接続中…", "正在连接地图…"],
    "Retry": ["再試行", "重试"],
    "Pins use source-provided market coordinates, not individual shop locations. Markets without coordinates remain in the list.": ["ピンは出典にある市場座標で、個別店舗の位置ではありません。座標のない市場も一覧に含まれます。", "标记使用来源提供的市场坐标，并非具体店铺位置。无坐标的市场仍列在列表中。"],
    "Sources and coverage": ["出典・収録範囲", "来源与收录范围"],
    "Nearby markets": ["近くの市場", "附近市场"],
    "Take a look inside and see what each shop sells.": ["お店をのぞいて、取扱商品を見てみましょう。", "走进店铺，看看各家卖什么。"],
    "Goods": ["商品", "商品"],
    "Shops in pictures": ["写真で出会うお店", "照片中的店铺"],
    "This page features shops with sourced photographs. Shops without photographs remain in each market’s shop directory.": ["出典を確認した写真のある店舗を紹介します。写真のない店舗も各市場の店舗一覧で探せます。", "本页展示有来源照片的店铺。没有照片的店铺仍可在各市场店铺目录中找到。"],
    "Search all markets & shops": ["すべての市場・店舗を検索", "搜索全部市场与店铺"],
    "Fruit": ["果物", "水果"],
    "Vegetables": ["野菜", "蔬菜"],
    "Butcher": ["精肉", "肉铺"],
    "Side dishes": ["惣菜", "小菜"],
    "Grain & nuts": ["穀物・ナッツ", "谷物与坚果"],
    "Street food": ["屋台料理", "街头小吃"],
    "Health foods": ["健康食品", "健康食品"],
    "Flowers": ["花", "花卉"],
    "South Korea": ["韓国", "韩国"],
    "Market article": ["市場の記事", "市场文章"],
    "Market guide": ["市場ガイド", "市场指南"],
    "Market video": ["市場の動画", "市场视频"],
    "Market post": ["市場の投稿", "市场帖子"],
    "Posts from these markets": ["この市場からの投稿", "来自这些市场的帖子"],
    "Agricultural products": ["農産物", "农产品"],
    "Livestock products": ["畜産物", "畜产品"],
    "Processed foods": ["加工食品", "加工食品"],
    "Restaurants": ["飲食店", "餐馆"],
    "Household goods": ["生活用品", "生活用品"],
    "Manufactured goods": ["工業製品", "工业制品"]
  };
  var LANGUAGES = { ko: '한국어', en: 'English', zh: '中文', ja: '日本語' };
  var lang = storage.get('lang', 'ko');
  if (!Object.prototype.hasOwnProperty.call(LANGUAGES, lang)) lang = 'ko';
  document.documentElement.lang = lang;
  var missingTranslations = new Set();
  // Link arrows are drawn as one SVG icon in CSS (unified.css), so a trailing ↗ or →
  // in any label, in any of the four languages, is dropped here once for every caller.
  function text(ko, en, locale) {
    return localized(ko, en, locale).replace(/\s*[↗→]\s*$/, '');
  }
  function localized(ko, en, locale) {
    var selected = Object.prototype.hasOwnProperty.call(LANGUAGES, locale) ? locale : lang;
    if (selected === 'ko') return ko == null ? '' : String(ko);
    if (selected === 'en') return en == null ? String(ko || '') : String(en);
    var source = en == null ? '' : String(en);
    var entry = UI_TRANSLATIONS[source.trim()];
    if (entry) return (source.match(/^\s*/) || [''])[0] + entry[selected === 'ja' ? 0 : 1] + (source.match(/\s*$/) || [''])[0];
    // An empty English suffix is intentional (e.g. the Korean shop-number suffix).
    if (!source || !/[A-Za-z가-힣]/.test(source)) return source;
    // Keep an unmapped new control usable and expose it to coverage tests. This
    // fallback applies to UI copy only, never to language evidence or filtering.
    missingTranslations.add(source.trim());
    return source;
  }
  function t(key) {
    return STRINGS.ko[key] != null ? text(STRINGS.ko[key], STRINGS.en[key]) : key;
  }
  function pick(obj) {
    if (obj == null) return '';
    if (typeof obj === 'string') return obj;
    // Preserve supplied names when no verified translation exists.
    if (obj[lang] != null) return obj[lang];
    if (D.categories.indexOf(obj) >= 0) return text(obj.ko, obj.en);
    return obj.ko || obj.en || '';
  }
  function present(item, field) {
    if (!item) return '';
    var translation = item.translations && item.translations[lang];
    if (translation && typeof translation[field] === 'string') return translation[field];
    if (field === 'name') return item.name || '';
    if (field === 'title') {
      if (lang === 'ko' || lang === 'en') return item.originalTitle || item.title || '';
      // Source-defined language is authoritative. Script checks only reject an
      // editorial title in another language; they never establish language.
      if (item.language === lang) {
        if (typeof item.originalTitle === 'string' && item.originalTitle.trim()) return item.originalTitle;
        var caption = item.originalCaption || item.caption || item.captionEvidence && item.captionEvidence.excerpt;
        if (typeof caption === 'string' && caption.trim()) return caption;
        var original = typeof item.title === 'string' ? item.title : '';
        var nativeScript = lang === 'ja' ? /[\u3040-\u30ff]/ : /[\u3400-\u9fff]/;
        var otherScript = lang === 'ja' ? /[가-힣]/ : /[가-힣\u3040-\u30ff]/;
        var sourceEvidence = item.languageEvidence || item.matchEvidence;
        if (sourceEvidence && !/editorial/i.test(item.titleBasis || '') && nativeScript.test(original) && !otherScript.test(original)) return original;
      }
      var label = item.kind === 'article' ? text('시장 기사', 'Market article') : item.kind === 'guide' ? text('시장 안내', 'Market guide') : item.platform === 'youtube' ? text('시장 영상', 'Market video') : text('시장 게시물', 'Market post');
      var credit = item.publisher || item.author || item.creatorMetadata && item.creatorMetadata.name;
      return label + (typeof credit === 'string' && credit ? ' · ' + credit : '');
    }
    if (item[field + 'Language'] === lang) return item[field] || '';
    return '';
  }
  MM.i18n = {
    get lang() { return lang; },
    languages: Object.freeze(Object.assign({}, LANGUAGES)),
    t: t, text: text, pick: pick, present: present,
    missing: function () { return Array.from(missingTranslations); },
    set: function (next) {
      if (!Object.prototype.hasOwnProperty.call(LANGUAGES, next) || next === lang) return false;
      lang = next;
      storage.set('lang', lang);
      storage.remove('media-language');
      document.documentElement.lang = lang;
      global.dispatchEvent(new CustomEvent('mm:language-change', { detail: { language: lang } }));
      // Existing page modules capture language at boot. Reload preserves their
      // URL filters and gives every module one consistent language selection.
      location.reload();
      return true;
    },
    toggle: function () {
      var codes = Object.keys(LANGUAGES);
      return MM.i18n.set(codes[(codes.indexOf(lang) + 1) % codes.length]);
    }
  };
  MM.t = t;
  MM.pick = pick;

  /* ============================================================ formatting = */
  function won(n) {
    var v = Math.round(Number(n) || 0);
    return '₩' + v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function ago(minutes) {
    if (minutes == null) return '—';
    if (minutes < 1) return t('common.justNow');
    if (minutes < 60) return Math.round(minutes) + (text('분 전', ' min ago'));
    if (minutes < 60 * 24) return Math.round(minutes / 60) + (text('시간 전', 'h ago'));
    return Math.round(minutes / 1440) + (text('일 전', 'd ago'));
  }
  function stamp(date) {
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }
  function dist(km) {
    if (km == null) return '';
    return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km';
  }
  MM.fmt = { won: won, ago: ago, stamp: stamp, dist: dist };

  /* ============================================================ freshness == */
  /* Photo age drives the stamp the spec asks for: it must sit under the photo
   * and be impossible to miss, because a photo-only stall is only as
   * trustworthy as the moment it was taken. */
  function freshness(store) {
    // A merchant upload overrides the seed data, so the stamp reflects what the
    // business owner actually did, not what the demo shipped with.
    var min = (MM.owner && store) ? MM.owner.photoAgeMin(store) : (store && store.photoAgeMin);
    if (!store || min == null) {
      return { tone: 'none', minutes: null, label: t('photo.none'), stampText: '—' };
    }
    var tone = min <= 60 ? 'fresh' : (min <= 24 * 60 ? 'ok' : 'stale');
    var at = new Date(Date.now() - min * 60000);
    return {
      tone: tone,
      minutes: min,
      label: tone === 'fresh' ? t('photo.fresh') : tone === 'ok' ? t('photo.ok') : t('photo.stale'),
      relative: ago(min),
      stampText: stamp(at)
    };
  }
  MM.freshness = freshness;

  /* =============================================================== images == */
  var CAT_EMOJI = {};
  D.categories.forEach(function (c) { CAT_EMOJI[c.id] = c; });

  function svgTile(emoji, text, color) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity="0.20"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0.05"/></linearGradient></defs>' +
      '<rect width="640" height="480" fill="#f3f1ec"/><rect width="640" height="480" fill="url(#g)"/>' +
      '<text x="320" y="228" font-size="120" text-anchor="middle">' + emoji + '</text>' +
      '<text x="320" y="300" font-size="26" text-anchor="middle" font-family="sans-serif" fill="#8a8578">' +
      text + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* Products without a cut-out photo fall back to a generated tile — so the
   * icon should be the actual item, not just its trade category. */
  var TAG_EMOJI = {
    apple: '🍎', pear: '🍐', grape: '🍇', berry: '🍓', citrus: '🍊', melon: '🍈',
    watermelon: '🍉', banana: '🍌', kiwi: '🥝', persimmon: '🟠', tomato: '🍅',
    cucumber: '🥒', potato: '🥔', 'sweet-potato': '🍠', onion: '🧅', chili: '🌶',
    cabbage: '🥬', greens: '🥬', chives: '🌿', broccoli: '🥦', sprouts: '🌱',
    mushroom: '🍄', chestnut: '🌰', jujube: '🌰', nuts: '🥜', oil: '🫒',
    ginseng: '🫚', mugwort: '🌿', kimchi: '🥬', pork: '🥓', beef: '🥩',
    chicken: '🍗', fish: '🐟', squid: '🦑', abalone: '🐚', dumpling: '🥟',
    tteokbokki: '🍢', gimbap: '🍙', pancake: '🥞', tea: '🍵'
  };

  function productEmoji(product) {
    var tags = product.tags || [];
    for (var i = 0; i < tags.length; i++) if (TAG_EMOJI[tags[i]]) return TAG_EMOJI[tags[i]];
    var c = CAT_EMOJI[product.cat];
    return c ? c.emoji : '🧺';
  }

  MM.img = {
    marketFigure: function (market) {
      var photos = {
        namdaemun: { author: 'Adbar', year: '2013', file: 'Namdaemun_Market_Alley.jpg', license: '3.0' },
        gwangjang: { author: 'Jocelyndurrey', year: '2015', file: 'Gwangjangmarket_inside.jpg', license: '4.0' }
      };
      var photo = photos[market.id];
      if (!photo) return '<figure class="market-photo"><img class="mhead__img" src="assets/img/stalls/' + esc(market.hero) + '.jpg" alt="' + esc(text('예시 시장 사진', 'Illustrative market photograph')) + '"><figcaption>' + (text('예시 사진 · 실제 시장 사진 아님', 'Illustrative photo · not this market')) + '</figcaption></figure>';
      return '<figure class="market-photo"><a href="' + MM.url.market(market.id) + '"><img width="600" height="400" src="assets/img/markets/' + market.id + '.jpg" alt="' + esc(pick(market)) + ' · ' + photo.year + '"></a><figcaption><a class="market-photo__name" href="' + MM.url.market(market.id) + '">' + esc(pick(market)) + '</a><span><a href="https://commons.wikimedia.org/wiki/File:' + photo.file + '" target="_blank" rel="noopener">' + photo.author + ' · ' + photo.year + '</a> / <a href="https://creativecommons.org/licenses/by-sa/' + photo.license + '/" target="_blank" rel="noopener">CC BY-SA ' + photo.license + '</a> · ' + (text('크기 조정·화면 자르기', 'Resized & display-cropped')) + '</span></figcaption></figure>';
    },
    stall: function (store, size) {
      var uploaded = MM.owner && MM.owner.photoSrc(store);
      if (uploaded) return uploaded;
      if (!store.photo) {
        var c = CAT_EMOJI[store.cat] || { emoji: '🏪', color: '#8a8578' };
        return svgTile(c.emoji, MM.t('photo.none'), c.color);
      }
      return 'assets/img/stalls/' + (size === 'thumb' ? 'thumb/' : '') + store.photo + '.jpg';
    },
    product: function (product) {
      if (product.img) return 'assets/img/products/' + product.img;
      var c = CAT_EMOJI[product.cat] || { color: '#8a8578' };
      return svgTile(productEmoji(product), pick(product), c.color);
    },
    video: function (store) {
      return store.camera ? 'assets/video/' + store.camera.src : null;
    }
  };

  /* ================================================================= urls == */
  MM.url = {
    market: function (id) { return 'market.html?m=' + encodeURIComponent(id); },
    store: function (id) { return 'store.html?s=' + encodeURIComponent(id); },
    search: function (q) { return 'search.html?q=' + encodeURIComponent(q); },
    map: function (id) { return 'map.html' + (id ? '?m=' + encodeURIComponent(id) : ''); },
    param: function (name) {
      var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search);
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
    }
  };

  /* =============================================================== search == */
  var CHOSUNG = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ',
                 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

  function chosung(str) {
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code >= 0xac00 && code <= 0xd7a3) out += CHOSUNG[Math.floor((code - 0xac00) / 588)];
      else out += str[i];
    }
    return out;
  }
  function isChosungQuery(q) {
    return /^[ㄱ-ㅎ\s]+$/.test(q);
  }
  function norm(s) { return (s || '').toString().toLowerCase().replace(/\s+/g, ''); }

  function haystack(parts) {
    var joined = parts.filter(Boolean).join(' ');
    return { plain: norm(joined), cho: norm(chosung(joined)) };
  }

  // Pre-build the index once; the catalog is static.
  var INDEX = { markets: [], stores: [], products: [] };
  D.markets.forEach(function (m) {
    INDEX.markets.push({ ref: m, hay: haystack([m.ko, m.en, m.addr.ko, m.addr.en, (m.tags || []).join(' ')]) });
  });
  D.stores.forEach(function (s) {
    var mk = D.marketById[s.marketId];
    var category = D.categoryById[s.cat];
    INDEX.stores.push({ ref: s, hay: haystack([s.ko, s.en, s.stall, mk.ko, mk.en, pick(s.blurb), s.cat, category.ko, category.en]) });
  });
  D.products.forEach(function (p) {
    var st = D.storeById[p.storeId], mk = D.marketById[p.marketId];
    INDEX.products.push({
      ref: p,
      hay: haystack([p.ko, p.en, p.origin && p.origin.ko, p.origin && p.origin.en,
                     (p.tags || []).join(' '), st.ko, st.en, mk.ko, mk.en, D.categoryById[p.cat].ko, D.categoryById[p.cat].en])
    });
  });

  function matches(entry, q, useCho) {
    return useCho ? entry.hay.cho.indexOf(q) !== -1 : entry.hay.plain.indexOf(q) !== -1;
  }

  MM.search = {
    chosung: chosung,
    query: function (raw, limit) {
      var q = norm(raw);
      var res = { markets: [], stores: [], products: [], q: raw };
      if (!q) return res;
      var useCho = isChosungQuery(raw.replace(/\s+/g, ''));
      var cap = limit || 60;
      INDEX.markets.forEach(function (e) { if (res.markets.length < cap && matches(e, q, useCho)) res.markets.push(e.ref); });
      INDEX.stores.forEach(function (e) { if (res.stores.length < cap && matches(e, q, useCho)) res.stores.push(e.ref); });
      INDEX.products.forEach(function (e) { if (res.products.length < cap && matches(e, q, useCho)) res.products.push(e.ref); });
      return res;
    },
    suggestions: function () {
      return lang === 'ko'
        ? ['샤인머스켓', '한라봉', '시금치', '삼겹살', '순무김치', 'ㅅㄱ', '가좌시장']
        : ['shine muscat', 'hallabong', 'spinach', 'pork belly', 'kimchi', 'gajwa'];
    },
    recent: {
      list: function () { return storage.get('recentSearch', []); },
      push: function (q) {
        if (!q) return;
        var list = storage.get('recentSearch', []).filter(function (x) { return x !== q; });
        list.unshift(q);
        storage.set('recentSearch', list.slice(0, 8));
      },
      clear: function () { storage.remove('recentSearch'); }
    }
  };

  /* ================================================================= cart == */
  var cartState = storage.get('cart', {});
  var cartSubs = [];

  function cartSave() {
    storage.set('cart', cartState);
    cartSubs.forEach(function (fn) { try { fn(MM.cart.items()); } catch (e) {} });
    paintCartCount();
  }

  MM.cart = {
    raw: function () { return cartState; },
    items: function () {
      var out = [];
      Object.keys(cartState).forEach(function (uid) {
        var pr = D.productByUid(uid);
        if (pr) out.push({ product: MM.owner ? MM.owner.productView(pr) : pr, qty: cartState[uid] });
      });
      return out;
    },
    count: function () {
      return Object.keys(cartState).reduce(function (n, k) { return n + cartState[k]; }, 0);
    },
    qty: function (uid) { return cartState[uid] || 0; },
    add: function (uid, qty) {
      var pr = D.productByUid(uid);
      if (!pr) return;
      if (MM.owner && !MM.owner.canOrder(pr)) {
        MM.ui.toast(text('품절이거나 오늘 휴무인 점포입니다.', 'This item is sold out or the stall is closed.'));
        return;
      }
      if (qty != null && (!Number.isInteger(qty) || qty < 1 || qty > 99)) return;
      cartState[uid] = (cartState[uid] || 0) + (qty || 1);
      cartSave();
      MM.activity.log('cart', uid);
      MM.ui.toast(pick(pr) + ' · ' + t('cart.added'));
    },
    setQty: function (uid, qty) {
      if (!Number.isInteger(qty) || qty > 99) return;
      if (qty <= 0) delete cartState[uid]; else cartState[uid] = qty;
      cartSave();
    },
    remove: function (uid) { delete cartState[uid]; cartSave(); },
    clear: function () { cartState = {}; cartSave(); },
    subtotal: function () {
      return MM.cart.items().reduce(function (sum, it) { return sum + it.product.price * it.qty; }, 0);
    },
    /* Onnuri gift vouchers are the standard traditional-market discount. */
    totals: function (mode) {
      var subtotal = MM.cart.subtotal();
      var discount = Math.floor(subtotal * 0.05);
      var deliveryFee = (mode === 'pickup' || subtotal === 0 || subtotal >= 20000) ? 0 : 3000;
      return {
        subtotal: subtotal,
        discount: discount,
        delivery: deliveryFee,
        total: Math.max(0, subtotal - discount + deliveryFee)
      };
    },
    onChange: function (fn) { cartSubs.push(fn); return fn; }
  };

  /* ============================================================= activity == */
  /* Everything the recommender is allowed to know about the shopper lives here
   * and never leaves the browser except as an anonymous profile in the xAI
   * request body. */
  MM.activity = {
    log: function (kind, id) {
      var key = kind === 'cart' ? 'actCart' : kind === 'store' ? 'actStores' :
                kind === 'product' ? 'actProducts' : kind === 'search' ? 'actSearch' : 'actMisc';
      var list = storage.get(key, []).filter(function (x) { return x !== id; });
      list.unshift(id);
      storage.set(key, list.slice(0, 25));
    },
    stores: function () { return storage.get('actStores', []); },
    products: function () { return storage.get('actProducts', []); },
    searches: function () { return storage.get('actSearch', []); },
    profile: function () {
      var now = new Date();
      return {
        lang: lang,
        hour: now.getHours(),
        weekday: now.getDay(),
        month: now.getMonth() + 1,
        cart: MM.cart.items().map(function (it) {
          return { id: it.product.uid, name: it.product.ko, nameEn: it.product.en,
                   qty: it.qty, cat: it.product.cat, tags: it.product.tags };
        }),
        viewedStores: MM.activity.stores().slice(0, 6),
        viewedProducts: MM.activity.products().slice(0, 10),
        searches: MM.activity.searches().slice(0, 6),
        favourites: MM.fav.list()
      };
    },
    clear: function () {
      ['actCart', 'actStores', 'actProducts', 'actSearch', 'actMisc'].forEach(storage.remove);
    }
  };

  MM.fav = {
    list: function () { return storage.get('fav', []); },
    has: function (id) { return MM.fav.list().indexOf(id) !== -1; },
    toggle: function (id) {
      var list = MM.fav.list();
      var i = list.indexOf(id);
      if (i === -1) { list.push(id); storage.set('fav', list); MM.ui.toast(t('toast.fav')); return true; }
      list.splice(i, 1); storage.set('fav', list); MM.ui.toast(t('toast.unfav'));
      return false;
    }
  };

  /* ================================================================== geo == */
  function haversine(a, b) {
    var R = 6371, toRad = function (d) { return d * Math.PI / 180; };
    var dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(s));
  }
  MM.geo = {
    haversine: haversine,
    last: function () { return storage.get('geo', null); },
    locate: function (cb, options) {
      if (!navigator.geolocation) { cb(null, 'unsupported'); return; }
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          var here = { lat: pos.coords.latitude, lng: pos.coords.longitude, at: Date.now() };
          if (!options || options.persist !== false) storage.set('geo', here);
          cb(here, null);
        },
        function (err) { cb(null, err && err.code === 1 ? 'denied' : 'error'); },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      );
    },
    marketsByDistance: function (here) {
      var list = D.markets.map(function (m) {
        return { market: m, km: here ? haversine(here, m) : null };
      });
      if (here) list.sort(function (a, b) { return a.km - b.km; });
      return list;
    }
  };

  /* ================================================================== dom == */
  function el(tag, attrs, html) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k.indexOf('on') === 0 && typeof attrs[k] === 'function') node.addEventListener(k.slice(2), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
    if (html != null) node.innerHTML = html;
    return node;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  MM.dom = { el: el, esc: esc,
    qs: function (sel, root) { return (root || document).querySelector(sel); },
    qsa: function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  };

  /* ============================================================== shell UI = */
  var NAV = [
    { key: 'nav.home', href: 'index.html', id: 'home' },
    { key: 'nav.demo', href: 'shops-demo.html', id: 'demo' }
  ];

  function paintCartCount() {
    MM.dom.qsa('[data-cart-count]').forEach(function (n) {
      var c = MM.cart.count();
      n.textContent = c;
      n.classList.toggle('is-zero', c === 0);
    });
  }

  MM.ui = {
    /* Fills every [data-i18n="key"] node in the document with its translation,
     * so page markup can stay language-free. */
    applyI18n: function (root) {
      MM.dom.qsa('[data-i18n]', root).forEach(function (n) {
        n.textContent = t(n.getAttribute('data-i18n'));
      });
      MM.dom.qsa('[data-ko][data-en]', root).forEach(function (n) {
        n.textContent = text(n.dataset.ko, n.dataset.en);
      });
      MM.dom.qsa('[data-i18n-ph]', root).forEach(function (n) {
        n.setAttribute('placeholder', t(n.getAttribute('data-i18n-ph')));
      });
    },

    /* Header, footer, cart drawer and toast host are injected so the six pages
     * never drift out of sync. */
    shell: function (activeId) {
      document.documentElement.lang = lang;
      if (!document.getElementById('mm-localization-css')) {
        var style = el('link', { id: 'mm-localization-css', rel: 'stylesheet', href: 'assets/css/localization.css' });
        document.head.appendChild(style);
      }
      if (/shops-demo\.html$/.test(location.pathname)) activeId = 'demo';
      var host = document.getElementById('mm-header');
      if (host) {
        host.innerHTML =
          '<header class="topbar">' +
            '<a class="brand" href="index.html" aria-label="MarketMesh">' +
              '<img src="assets/img/brand/marketmesh-wordmark.png" alt="MarketMesh" width="2172" height="724">' +
            '</a>' +
            '<nav class="topnav">' +
              NAV.map(function (n) {
                return '<a href="' + n.href + '"' + (n.id === activeId ? ' class="is-active" aria-current="page"' : '') + '>' + esc(t(n.key)) + '</a>';
              }).join('') +
            '</nav>' +
            '<form class="topsearch" role="search" id="mm-search-form">' +
              '<input type="search" id="mm-search-input" name="q" aria-label="' + esc(t('nav.search.placeholder')) + '" placeholder="' + esc(t('nav.search.placeholder')) + '" autocomplete="off">' +
              '<button type="submit" aria-label="' + esc(t('nav.search.go')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>' +
              '<div class="topsearch__pop" id="mm-search-pop" hidden></div>' +
            '</form>' +
            '<div class="topactions">' +
              '<label class="site-language" for="mm-lang"><span class="site-language-label">' + esc(text('언어', 'Language')) + '</span><select id="mm-lang" name="site-language" aria-label="' + esc(text('언어', 'Language')) + '">' + Object.keys(LANGUAGES).map(function (code) { return '<option value="' + code + '" lang="' + code + '"' + (code === lang ? ' selected' : '') + '>' + LANGUAGES[code] + '</option>'; }).join('') + '</select></label>' +
              '<button class="btn btn--cart" id="mm-cart-open">' + esc(t('nav.cart')) +
                ' <span class="pill" data-cart-count>0</span></button>' +
            '</div>' +
            '<button class="topmenu" id="mm-menu" aria-label="' + (text('메뉴 열기', 'Open menu')) + '" aria-expanded="false" aria-controls="mm-mobilenav"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' +
          '</header>' +
          '<div class="mobilenav" id="mm-mobilenav" hidden>' +
            NAV.map(function (n) { return '<a href="' + n.href + '"' + (n.id === activeId ? ' class="is-active" aria-current="page"' : '') + '>' + esc(t(n.key)) + '</a>'; }).join('') +
            '<button type="button" class="btn site-mobile-cart" id="mm-mobile-cart-open">' + esc(t('nav.cart')) + '</button>' +
          '</div>';
      }

      var foot = document.getElementById('mm-footer');
      if (foot) {
        foot.innerHTML =
          '<footer class="foot">' +
            '<div class="foot__grid">' +
              '<div>' +
                '<img class="foot__logo" src="assets/img/brand/marketmesh-wordmark.png" alt="MarketMesh" width="2172" height="724">' +
                '<p>' + esc(t('brand.tagline')) + '</p>' +
                '<p class="muted small">' + esc(t('foot.note')) + '</p>' +
              '</div>' +
              '<div><h4>' + esc(t('common.category')) + '</h4>' +
                D.categories.slice(0, 6).map(function (c) {
                  return '<a href="' + (document.body.classList.contains('national-page') ? 'index.html?q=' + encodeURIComponent(c.ko.split('·')[0]) : MM.url.search(pick(c))) + '">' + esc(pick(c)) + '</a>';
                }).join('') +
              '</div>' +
              '<div><h4>MarketMesh</h4>' +
                '<a href="map.html">' + esc(t('map.title')) + '</a>' +
                '<a href="cart.html">' + esc(t('cart.title')) + '</a>' +
                '<a href="shops-demo.html#live">' + (text('상품 감지 체험', 'Product detection demo')) + '</a>' +
              '</div>' +
            '</div>' +
            '<p class="foot__copyright" translate="no">© ' + new Date().getFullYear() + ' MarketMesh. All rights reserved.</p>' +
          '</footer>';
      }

      if (!document.getElementById('mm-toast-host')) {
        document.body.appendChild(el('div', { id: 'mm-toast-host', class: 'toasts' }));
      }
      if (!document.getElementById('mm-drawer')) {
        document.body.appendChild(el('div', { id: 'mm-drawer', class: 'drawer', hidden: 'hidden' }));
      }

      wireShell();
      paintCartCount();
      MM.ui.applyI18n(document);
    },

    toast: function (msg) {
      var host = document.getElementById('mm-toast-host');
      if (!host) return;
      var node = el('div', { class: 'toast' }, '<span>' + esc(msg) + '</span>');
      host.appendChild(node);
      setTimeout(function () { node.classList.add('is-out'); }, 2200);
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2700);
    },

    openCart: function () { renderDrawer(true); },
    closeCart: function () { renderDrawer(false); },

    /* Small reusable chunks of markup used by several pages. */
    photoStamp: function (store, opts) {
      var f = freshness(store);
      var compact = opts && opts.compact;
      if (f.tone === 'none') {
        return '<div class="stamp stamp--none"><span class="stamp__dot"></span>' +
          '<span class="stamp__text">' + esc(t('photo.none')) + '</span></div>';
      }
      return '<div class="stamp stamp--' + f.tone + '" title="' + esc(t('photo.hint')) + '">' +
        '<span class="stamp__dot"></span>' +
        '<span class="stamp__text"><b>' + esc(t('photo.updated')) + '</b> ' + esc(f.stampText) + '</span>' +
        (compact ? '' : '<span class="stamp__rel">' + esc(f.relative) + '</span>') +
        '</div>';
    },

    closedBadge: function (store) {
      if (!MM.owner || MM.owner.isOpen(store)) return '';
      return '<span class="badge badge--closed badge--inline">' + esc(t('stall.closed')) + '</span>';
    },

    liveBadge: function (store, opts) {
      // `inline: true` drops the absolute positioning so the badge can sit in
      // a normal text flow instead of over a photo.
      var extra = (opts && opts.inline) ? ' badge--inline' : '';
      if (store.camera) {
        return '<span class="badge badge--live' + extra + '"><i></i>' + esc(t('live.badge')) + '</span>';
      }
      if (store.photo) return '<span class="badge badge--photo' + extra + '">' + esc(t('live.photo')) + '</span>';
      return '<span class="badge badge--none' + extra + '">' + esc(t('live.none')) + '</span>';
    },

    catChip: function (catId) {
      var c = D.categoryById[catId];
      if (!c) return '';
      return '<span class="chip" style="--chip:' + c.color + '">' + esc(pick(c)) + '</span>';
    },

    storeCard: function (store, opts) {
      var mk = D.marketById[store.marketId];
      var o = opts || {};
      return '' +
        '<article class="scard' + (o.compact ? ' scard--compact' : '') + '" data-store="' + esc(store.id) + '">' +
          '<a class="scard__media" href="' + MM.url.store(store.id) + '">' +
            '<img loading="lazy" src="' + MM.img.stall(store, 'thumb') + '" alt="' + esc(pick(store)) + '">' +
            MM.ui.liveBadge(store) +
          '</a>' +
          '<div class="scard__body">' +
            '<div class="scard__title"><a href="' + MM.url.store(store.id) + '">' + esc(pick(store)) + '</a>' +
              '<span class="muted small">' + esc(store.stall) + '</span></div>' +
            '<div class="scard__meta">' + MM.ui.catChip(store.cat) + MM.ui.closedBadge(store) +
              '<span class="muted small">★ ' + store.rating.toFixed(1) + ' (' + store.reviews + ')</span></div>' +
            MM.ui.photoStamp(store, { compact: true }) +
            (o.hideMarket ? '' : '<a class="scard__market muted small" href="' + MM.url.market(mk.id) + '">' + esc(pick(mk)) + '</a>') +
            '<div class="scard__actions">' +
              '<a class="btn btn--sm" href="' + MM.url.store(store.id) + '">' + esc(t('store.enter')) + '</a>' +
              '<a class="btn btn--sm btn--ghost" href="tel:' + esc(store.phone) + '">' + MM.icon('phone') + ' ' + esc(t('store.call')) + '</a>' +
            '</div>' +
          '</div>' +
        '</article>';
    },

    productRow: function (product, opts) {
      var o = opts || {};
      if (MM.owner) product = MM.owner.productView(product);
      var store = D.storeById[product.storeId];
      var aiPrice = product.priceSource === 'ai';
      return '' +
        '<div class="prow" data-uid="' + esc(product.uid) + '">' +
          '<div class="prow__thumb">' +
            '<img loading="lazy" src="' + MM.img.product(product) + '" alt="' + esc(pick(product)) + '">' +
            (product.conf > 0 ? '<span class="prow__conf">' + (product.conf * 100).toFixed(1) + '%</span>' : '') +
          '</div>' +
          '<div class="prow__info">' +
            '<div class="prow__name">' + esc(pick(product)) +
              (product.stock === 'low' ? ' <span class="tag tag--warn">' + esc(t('stock.low')) + '</span>' : '') +
              (product.stock === 'soldout' ? ' <span class="tag tag--off">' + esc(t('stock.soldout')) + '</span>' : '') +
            '</div>' +
            '<div class="muted small">' + esc(pick(product.unit)) + ' · ' + esc(pick(product.origin)) +
              (o.showStore ? ' · <a href="' + MM.url.store(store.id) + '">' + esc(pick(store)) + '</a>' : '') + '</div>' +
            '<div class="prow__price"><span class="pricetag">' + esc(won(product.price)) + '</span>' +
              (aiPrice ? ' <span class="pricetag pricetag--sm pricetag--ai" title="' + esc(t('detect.priceAiHelp')) + '">' + esc(t('detect.priceAi')) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<button class="btn btn--add" data-add="' + esc(product.uid) + '">' + esc(t('cart.add')) + '</button>' +
        '</div>';
    }
  };

  /* Delegated handler so any [data-add="uid"] button works on every page. */
  document.addEventListener('click', function (e) {
    var addBtn = e.target.closest ? e.target.closest('[data-add]') : null;
    if (addBtn) {
      MM.cart.add(addBtn.getAttribute('data-add'), 1);
      addBtn.classList.add('is-added');
      setTimeout(function () { addBtn.classList.remove('is-added'); }, 900);
    }
  });

  function wireShell() {
    var langBtn = document.getElementById('mm-lang');
    if (langBtn) langBtn.addEventListener('change', function () { MM.i18n.set(this.value); });

    var cartBtn = document.getElementById('mm-cart-open');
    if (cartBtn) cartBtn.addEventListener('click', function () { MM.ui.openCart(); });
    var mobileCartBtn = document.getElementById('mm-mobile-cart-open');
    if (mobileCartBtn) mobileCartBtn.addEventListener('click', function () { MM.ui.openCart(); });

    var menuBtn = document.getElementById('mm-menu');
    var mobile = document.getElementById('mm-mobilenav');
    if (menuBtn && mobile) menuBtn.addEventListener('click', function () { mobile.hidden = !mobile.hidden; menuBtn.setAttribute('aria-expanded', String(!mobile.hidden)); });

    var form = document.getElementById('mm-search-form');
    var input = document.getElementById('mm-search-input');
    var pop = document.getElementById('mm-search-pop');
    if (form && input) {
      var preset = MM.url.param('q');
      if (preset) input.value = preset;

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = input.value.trim();
        if (!q) return;
        MM.search.recent.push(q);
        MM.activity.log('search', q);
        location.href = 'index.html?q=' + encodeURIComponent(q);
      });

      var render = function () {
        var q = input.value.trim();
        if (!q) {
          var recent = MM.search.recent.list();
          var sugg = MM.search.suggestions();
          pop.innerHTML =
            (recent.length ? '<div class="pop__head">' + esc(t('search.recent')) + '</div>' +
              recent.map(function (r) { return '<a href="' + MM.url.search(r) + '">' + MM.icon('clock') + ' ' + esc(r) + '</a>'; }).join('') : '') +
            '<div class="pop__head">' + esc(t('search.suggest')) + '</div>' +
            sugg.map(function (r) { return '<a href="' + MM.url.search(r) + '">' + MM.icon('search') + ' ' + esc(r) + '</a>'; }).join('');
          pop.hidden = false;
          return;
        }
        var res = MM.search.query(q, 5);
        var html = '';
        if (res.products.length) {
          html += '<div class="pop__head">' + esc(t('search.inProducts')) + '</div>' +
            res.products.slice(0, 5).map(function (p) {
              return '<a href="' + MM.url.store(p.storeId) + '#' + esc(p.id) + '">' +
                '<img src="' + MM.img.product(p) + '" alt="">' + esc(pick(p)) +
                '<span class="muted small">' + esc(won(p.price)) + '</span></a>';
            }).join('');
        }
        if (res.stores.length) {
          html += '<div class="pop__head">' + esc(t('search.inStores')) + '</div>' +
            res.stores.slice(0, 4).map(function (s) {
              return '<a href="' + MM.url.store(s.id) + '">' + MM.icon('shop') + ' ' + esc(pick(s)) +
                '<span class="muted small">' + esc(pick(D.marketById[s.marketId])) + '</span></a>';
            }).join('');
        }
        if (res.markets.length) {
          html += '<div class="pop__head">' + esc(t('search.inMarkets')) + '</div>' +
            res.markets.slice(0, 3).map(function (m) {
              return '<a href="' + MM.url.market(m.id) + '">' + MM.icon('map') + ' ' + esc(pick(m)) + '</a>';
            }).join('');
        }
        pop.innerHTML = html || '<div class="pop__empty">' + esc(t('common.none')) + '</div>';
        pop.hidden = false;
      };

      input.addEventListener('input', render);
      input.addEventListener('focus', render);
      document.addEventListener('click', function (e) {
        if (!form.contains(e.target)) pop.hidden = true;
      });
    }
  }

  function renderDrawer(open) {
    var host = document.getElementById('mm-drawer');
    if (!host) return;
    if (!open) { host.hidden = true; document.body.classList.remove('no-scroll'); return; }

    var items = MM.cart.items();
    var mode = storage.get('fulfilment', 'deliver');
    var tot = MM.cart.totals(mode);

    host.innerHTML =
      '<div class="drawer__scrim" data-close></div>' +
      '<aside class="drawer__panel" role="dialog" aria-label="' + esc(t('cart.title')) + '">' +
        '<div class="drawer__head"><h3>' + esc(t('cart.title')) +
          ' <span class="muted small">' + MM.cart.count() + esc(t('cart.count')) + '</span></h3>' +
          '<button class="iconbtn" data-close aria-label="' + esc(t('common.close')) + '">' + MM.icon('close') + '</button></div>' +
        (items.length ? '<div class="drawer__list">' + items.map(function (it) {
          var p = it.product, s = D.storeById[p.storeId];
          return '<div class="citem">' +
            '<img src="' + MM.img.product(p) + '" alt="">' +
            '<div class="citem__info"><b>' + esc(pick(p)) + '</b>' +
              '<span class="muted small">' + esc(pick(s)) + ' · ' + esc(pick(p.unit)) + '</span>' +
              '<span class="citem__price"><span class="pricetag pricetag--sm">' + esc(won(p.price * it.qty)) + '</span></span></div>' +
            '<div class="qty"><button data-qty="' + esc(p.uid) + '" data-delta="-1">−</button>' +
              '<span>' + it.qty + '</span>' +
              '<button data-qty="' + esc(p.uid) + '" data-delta="1">+</button></div>' +
          '</div>';
        }).join('') + '</div>' : '<div class="drawer__empty">' + esc(t('cart.empty')) + '</div>') +
        '<div class="drawer__foot">' +
          '<div class="segmented">' +
            '<button data-mode="deliver"' + (mode === 'deliver' ? ' class="is-on"' : '') + '>' + esc(t('cart.deliver')) + '</button>' +
            '<button data-mode="pickup"' + (mode === 'pickup' ? ' class="is-on"' : '') + '>' + esc(t('cart.pickup')) + '</button>' +
          '</div>' +
          '<dl class="sums">' +
            '<div><dt>' + esc(t('cart.subtotal')) + '</dt><dd>' + esc(won(tot.subtotal)) + '</dd></div>' +
            '<div><dt>' + esc(t('cart.discount')) + '</dt><dd class="minus">−' + esc(won(tot.discount)) + '</dd></div>' +
            '<div><dt>' + esc(t('cart.delivery')) + '</dt><dd>' + (tot.delivery ? esc(won(tot.delivery)) : esc(t('cart.free'))) + '</dd></div>' +
            '<div class="sums__total"><dt>' + esc(t('cart.total')) + '</dt><dd>' + esc(won(tot.total)) + '</dd></div>' +
          '</dl>' +
          '<a class="btn btn--primary btn--block" href="cart.html">' + esc(t('cart.view')) + '</a>' +
        '</div>' +
      '</aside>';

    host.hidden = false;
    document.body.classList.add('no-scroll');

    MM.dom.qsa('[data-close]', host).forEach(function (n) {
      n.addEventListener('click', function () { renderDrawer(false); });
    });
    MM.dom.qsa('[data-qty]', host).forEach(function (n) {
      n.addEventListener('click', function () {
        var uid = n.getAttribute('data-qty');
        var delta = parseInt(n.getAttribute('data-delta'), 10);
        MM.cart.setQty(uid, MM.cart.qty(uid) + delta);
        renderDrawer(true);
      });
    });
    MM.dom.qsa('[data-mode]', host).forEach(function (n) {
      n.addEventListener('click', function () {
        storage.set('fulfilment', n.getAttribute('data-mode'));
        renderDrawer(true);
      });
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') renderDrawer(false);
    if (e.key === '/' && document.activeElement && document.activeElement.tagName !== 'INPUT') {
      var input = document.getElementById('mm-search-input');
      if (input) { e.preventDefault(); input.focus(); }
    }
  });

  MM.cart.onChange(function () {
    var host = document.getElementById('mm-drawer');
    if (host && !host.hidden) renderDrawer(true);
  });
})(window);
