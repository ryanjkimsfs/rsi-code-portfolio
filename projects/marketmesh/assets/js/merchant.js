/* =============================================================================
 * MarketMesh · merchant.js — the business owner's screen.
 *
 * Designed against one number: seconds from opening this page to a fresh photo
 * being live for shoppers. Everything else on the page is secondary to that,
 * and the layout says so.
 *
 * The median user is over 60, working with wet hands, on one phone, in a market
 * with poor light. So: large targets, plain Korean, no jargon, one action per
 * card, and every change confirmed in words rather than a silent state flip.
 * ========================================================================== */
(function (global) {
  'use strict';

  var MM = global.MM;
  var D = MM.data;
  var esc = MM.dom.esc;
  var $ = function (id) { return document.getElementById(id); };

  var stallId = MM.owner.stallId();
  if (!D.storeById[stallId]) stallId = D.stores[0].id;
  var store = D.storeById[stallId];

  MM.ui.shell();

  /* ------------------------------------------------------- stall picker -- */
  /* Stands in for login. A real build resolves the stall from the session. */
  $('stallPicker').innerHTML = D.stores.map(function (s) {
    return '<option value="' + esc(s.id) + '"' + (s.id === stallId ? ' selected' : '') + '>' +
      esc(MM.pick(s)) + ' · ' + esc(s.stall) + '</option>';
  }).join('');
  $('stallPicker').addEventListener('change', function (e) {
    MM.owner.setStall(e.target.value);
    location.reload();
  });

  /* ============================================================ status === */
  function paintStatus() {
    var f = MM.freshness(store);
    var upload = MM.owner.get(store.id);
    if (!upload || !upload.capturedAt) f = { minutes: null };
    var open = MM.owner.isOpen(store);
    var pending = MM.owner.pendingCount(store.id);
    var m = D.marketById[store.marketId];

    // The age headline is the whole job, so it gets the largest type on screen.
    var ageText, ageTone;
    if (f.minutes == null) { ageText = '아직 없음'; ageTone = 'none'; }
    else if (f.minutes < 1) { ageText = '방금'; ageTone = 'fresh'; }
    else if (f.minutes < 60) { ageText = Math.round(f.minutes) + '분 전'; ageTone = 'fresh'; }
    else if (f.minutes < 1440) { ageText = Math.round(f.minutes / 60) + '시간 전'; ageTone = 'ok'; }
    else { ageText = Math.round(f.minutes / 1440) + '일 전'; ageTone = 'stale'; }

    var advice = ageTone === 'fresh' ? '최근 업로드한 사진입니다. 촬영 시각과 다를 수 있습니다.'
      : ageTone === 'ok' ? '오늘 찍은 사진입니다. 물건이 바뀌었으면 다시 올려주세요.'
      : ageTone === 'stale' ? '사진이 오래됐습니다. 손님이 믿기 어려워합니다.'
      : '사진을 한 장 올리면 손님에게 매대가 보이기 시작합니다.';

    $('statusCard').innerHTML =
      '<div class="mstatus__row">' +
        '<div class="mstatus__age mstatus__age--' + ageTone + '">' +
          '<span class="mstatus__label">사진 올린 지</span>' +
          '<b>' + esc(ageText) + '</b>' +
          '<span class="mstatus__advice">' + esc(advice) + '</span>' +
        '</div>' +
        '<div class="mstatus__side">' +
          '<button class="mtoggle' + (open ? ' is-open' : '') + '" id="openToggle" ' +
            'aria-pressed="' + open + '">' +
            '<span class="mtoggle__dot"></span>' +
            '<span>' + (open ? '영업 중' : '오늘 휴무') + '</span>' +
          '</button>' +
          (pending ? '<a class="mpending" href="#ordersCard">주문 ' + pending + '건 대기</a>' : '') +
          '<a class="mlink" href="' + MM.url.store(store.id) + '" target="_blank" rel="noopener">' +
            '손님 화면으로 보기</a>' +
        '</div>' +
      '</div>' +
      '<p class="mstatus__who">' + esc(MM.pick(store)) + ' · ' + esc(store.stall) + ' · ' + esc(MM.pick(m)) + '</p>';

    $('openToggle').addEventListener('click', function () {
      var next = !MM.owner.isOpen(store);
      MM.owner.setOpen(store.id, next);
      MM.ui.toast(next ? '영업 중으로 바꿨습니다.' : '오늘 휴무로 바꿨습니다. 손님 화면에도 표시됩니다.');
      paintAll();
    });
  }

  /* ============================================================= photo === */
  function paintPhoto() {
    var f = MM.freshness(store);
    var src = MM.owner.photoSrc(store) || (store.photo ? MM.img.stall(store) : null);
    var kind = MM.owner.photoKind(store);

    $('photoPreview').innerHTML = src
      ? '<img src="' + src + '" alt="현재 손님에게 보이는 매대 사진">' +
        (kind === 'video' ? '<span class="mphoto__kind">영상에서 뽑은 첫 장면</span>' : '')
      : '<div class="mphoto__empty">아직 올린 사진이 없습니다</div>';

    var upload = MM.owner.get(store.id);
    $('photoNote').textContent = upload && upload.capturedAt
      ? '이 기기에 업로드한 시각: ' + MM.fmt.stamp(new Date(upload.capturedAt)) + ' · 촬영 시각이 아닙니다.'
      : '예시 사진입니다. 실제 촬영·업로드 시각은 제공되지 않았습니다.';
  }

  /* Downscale in the browser before storing: the same rule the spec sets for
   * uploads, and it keeps a market's LTE connection usable. */
  function shrink(file, maxW, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, maxW / img.width);
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { cb(null); };
      img.src = reader.result;
    };
    reader.onerror = function () { cb(null); };
    reader.readAsDataURL(file);
  }

  $('photoInput').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) { MM.ui.toast('8MB 이하 JPG·PNG·WebP 사진을 선택해주세요.'); e.target.value = ''; return; }
    MM.ui.toast('사진 올리는 중…');
    shrink(file, 1280, function (dataUrl) {
      if (!dataUrl) { MM.ui.toast('사진을 읽지 못했습니다. 다시 찍어주세요.'); return; }
      MM.owner.setPhoto(store.id, dataUrl, 'photo');
      MM.ui.toast('사진이 올라갔습니다. 손님 화면에 바로 보입니다.');
      paintAll();
    });
    e.target.value = '';
  });

  /* A clip is stored as its first frame here; a real build uploads the file and
   * transcodes it server-side. The merchant flow is identical either way. */
  $('videoInput').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    MM.ui.toast('영상에서 첫 장면을 뽑는 중…');
    var url = URL.createObjectURL(file);
    var v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true; v.src = url;
    v.onloadeddata = function () {
      v.currentTime = Math.min(0.6, (v.duration || 1) / 3);
    };
    v.onseeked = function () {
      var c = document.createElement('canvas');
      var scale = Math.min(1, 1280 / (v.videoWidth || 1280));
      c.width = Math.round((v.videoWidth || 1280) * scale);
      c.height = Math.round((v.videoHeight || 720) * scale);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      MM.owner.setPhoto(store.id, c.toDataURL('image/jpeg', 0.82), 'video');
      URL.revokeObjectURL(url);
      MM.ui.toast('영상의 대표 사진만 이 기기에 저장했습니다. 영상 재생 업로드는 지원하지 않습니다.');
      paintAll();
    };
    v.onerror = function () {
      URL.revokeObjectURL(url);
      MM.ui.toast('영상을 읽지 못했습니다.');
    };
    e.target.value = '';
  });

  /* ============================================================ orders === */
  var STATE_KO = { pending: '기다리는 중', accepted: '받았음', ready: '준비 끝', done: '전달 완료', declined: '거절함' };

  function paintOrders() {
    var rows = MM.owner.ordersForStall(store.id);
    $('orderCount').textContent = MM.owner.pendingCount(store.id);

    if (!rows.length) {
      $('orderList').innerHTML = '<p class="mempty">아직 들어온 주문이 없습니다.</p>';
      return;
    }

    $('orderList').innerHTML = rows.slice(0, 8).map(function (r) {
      var lines = r.stall.items.map(function (it) {
        var p = D.productByUid(it.uid);
        return '<li>' + esc(p ? MM.pick(p) : it.uid) + ' <b>' + it.qty + '개</b> ' +
          '<span class="muted">' + esc(MM.fmt.won(it.price * it.qty)) + '</span></li>';
      }).join('');

      var actions = r.stall.state === 'pending'
        ? '<div class="mactions mactions--row">' +
            '<button class="btn btn--primary" data-accept="' + esc(r.order.id) + '">주문 받기</button>' +
            '<button class="btn btn--ghost" data-decline="' + esc(r.order.id) + '">못 받음</button>' +
          '</div>'
        : r.stall.state === 'accepted'
        ? '<div class="mactions mactions--row">' +
            '<button class="btn btn--primary" data-ready="' + esc(r.order.id) + '">준비 끝났어요</button>' +
            '<button class="btn btn--ghost" data-weigh="' + esc(r.order.id) + '">무게 달아 금액 고치기</button>' +
          '</div>'
        : r.stall.state === 'ready'
        ? '<div class="mactions mactions--row">' +
            '<button class="btn btn--primary" data-done="' + esc(r.order.id) + '">손님에게 전달함</button>' +
          '</div>'
        : '';

      return '<article class="morder morder--' + esc(r.stall.state) + '">' +
        '<div class="morder__head">' +
          '<b>' + esc(r.order.id) + '</b>' +
          '<span class="mstate">' + esc(STATE_KO[r.stall.state] || r.stall.state) + '</span>' +
          '<span class="muted small">' + esc(MM.fmt.ago((Date.now() - r.order.placedAt) / 60000)) + '</span>' +
        '</div>' +
        '<ul class="morder__items">' + lines + '</ul>' +
        '<div class="morder__foot">' +
          '<span>' + (r.order.fulfilment === 'pickup' ? '직접 오심' : '배송') + '</span>' +
          '<b>' + esc(MM.fmt.won(r.stall.amountCaptured != null ? r.stall.amountCaptured : r.stall.amountAuthorised)) + '</b>' +
        '</div>' +
        actions +
      '</article>';
    }).join('');

    var wire = function (attr, patch, msg) {
      MM.dom.qsa('[' + attr + ']').forEach(function (b) {
        b.addEventListener('click', function () {
          MM.owner.updateStallOrder(b.getAttribute(attr), store.id, patch);
          MM.ui.toast(msg);
          paintAll();
        });
      });
    };
    wire('data-accept', { state: 'accepted' }, '주문을 받았습니다. 손님에게 알림이 갔습니다.');
    wire('data-decline', { state: 'declined', declineReason: 'sold_out' }, '거절했습니다. 손님 결제는 취소됩니다.');
    wire('data-ready', { state: 'ready' }, '준비 완료로 바꿨습니다.');
    wire('data-done', { state: 'done' }, '전달 완료로 바꿨습니다.');

    MM.dom.qsa('[data-weigh]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-weigh');
        var row = MM.owner.ordersForStall(store.id).filter(function (r) { return r.order.id === id; })[0];
        if (!row) return;
        var current = row.stall.amountAuthorised;
        var input = global.prompt('실제 무게로 단 금액을 넣어주세요 (원)', String(current));
        if (input == null) return;
        var val = parseInt(String(input).replace(/[^0-9]/g, ''), 10);
        if (!val || val <= 0) { MM.ui.toast('금액을 숫자로 넣어주세요.'); return; }
        MM.owner.updateStallOrder(id, store.id, { amountCaptured: val });
        MM.ui.toast('금액을 ' + MM.fmt.won(val) + ' 으로 고쳤습니다. 손님에게 알림이 갑니다.');
        paintAll();
      });
    });
  }

  /* ========================================================== products === */
  function paintProducts() {
    $('productList').innerHTML = store.products.map(function (p) {
      var v = MM.owner.productView(p);
      var soldOut = v.stock === 'soldout';
      return '<div class="mprod' + (soldOut ? ' is-soldout' : '') + '">' +
        '<img src="' + MM.img.product(p) + '" alt="">' +
        '<div class="mprod__info">' +
          '<b>' + esc(MM.pick(p)) + '</b>' +
          '<span class="muted small">' + esc(MM.pick(p.unit)) + ' · ' + esc(MM.pick(p.origin)) + '</span>' +
        '</div>' +
        '<div class="mprod__price">' +
          '<label class="sr-only" for="pr-' + esc(p.id) + '">' + esc(MM.pick(p)) + ' 가격</label>' +
          '<input id="pr-' + esc(p.id) + '" type="number" inputmode="numeric" min="1" max="1000000000" step="1" ' +
            'value="' + v.price + '" data-price="' + esc(p.id) + '"><span>원</span>' +
        '</div>' +
        '<button class="btn btn--sm ' + (soldOut ? 'btn--primary' : 'btn--ghost') + '" ' +
          'data-sold="' + esc(p.id) + '">' + (soldOut ? '다시 팔기' : '품절') + '</button>' +
      '</div>';
    }).join('');

    MM.dom.qsa('[data-price]').forEach(function (input) {
      input.addEventListener('change', function () {
        var val = Number(input.value);
        if (!Number.isSafeInteger(val) || val <= 0 || val > 1000000000) {
          MM.ui.toast('가격은 1원부터 10억원까지 정수로 입력해주세요.');
          input.value = MM.owner.productView(store.products.filter(function (product) { return product.id === input.getAttribute('data-price'); })[0]).price;
          return;
        }
        MM.owner.setPrice(store.id, input.getAttribute('data-price'), val);
        MM.ui.toast('가격을 바꿨습니다. 손님 화면에 바로 반영됩니다.');
      });
    });
    MM.dom.qsa('[data-sold]').forEach(function (b) {
      b.addEventListener('click', function () {
        var pid = b.getAttribute('data-sold');
        var cur = MM.owner.productView(store.products.filter(function (x) { return x.id === pid; })[0]);
        var next = cur.stock === 'soldout' ? 'high' : 'soldout';
        MM.owner.setStock(store.id, pid, next);
        MM.ui.toast(next === 'soldout' ? '품절로 표시했습니다.' : '다시 판매로 바꿨습니다.');
        paintProducts();
        $('productList').querySelector('[data-sold="' + pid + '"]').focus({ preventScroll: true });
      });
    });
  }

  /* ======================================================== detections === */
  function paintDetections() {
    var found = store.products.filter(function (p) { return p.conf > 0; });
    if (!found.length) {
      $('detectList').innerHTML = '<p class="mempty">이 점포는 아직 AI 인식 결과가 없습니다.</p>';
      return;
    }
    $('detectList').innerHTML = found.map(function (p) {
      var st = MM.owner.detectionState(store.id, p.id);
      return '<div class="mdet' + (st ? ' is-' + st : '') + '">' +
        '<img src="' + MM.img.product(p) + '" alt="">' +
        '<div class="mdet__info"><b>' + esc(MM.pick(p)) + '</b>' +
          '<span class="muted small">정확도 ' + (p.conf * 100).toFixed(0) + '%</span></div>' +
        (st === 'accepted' ? '<span class="mdet__done">확인함</span>'
         : st === 'rejected' ? '<span class="mdet__done">뺐음</span>'
         : '<div class="mactions mactions--row">' +
             '<button class="btn btn--sm btn--primary" data-ok="' + esc(p.id) + '">맞아요</button>' +
             '<button class="btn btn--sm btn--ghost" data-no="' + esc(p.id) + '">아니에요</button>' +
           '</div>') +
      '</div>';
    }).join('');

    MM.dom.qsa('[data-ok]').forEach(function (b) {
      b.addEventListener('click', function () {
        MM.owner.reviewDetection(store.id, b.getAttribute('data-ok'), 'accepted');
        paintDetections();
      });
    });
    MM.dom.qsa('[data-no]').forEach(function (b) {
      b.addEventListener('click', function () {
        MM.owner.reviewDetection(store.id, b.getAttribute('data-no'), 'rejected');
        MM.ui.toast('빼놨습니다. 다음 인식이 더 정확해집니다.');
        paintDetections();
      });
    });
  }

  /* ============================================================ camera === */
  function paintCamera() {
    $('cameraBody').innerHTML = store.camera
      ? '<div class="mcam is-on">' +
          '<div><b>예시 카메라 설정 · 연결되지 않음</b>' +
          '<span class="muted small">' + esc(store.camera.id) + ' · ' + esc(store.camera.res) + '</span></div>' +
          '<span class="muted small">실제 연결에는 스트리밍 서버가 필요합니다.</span>' +
        '</div>'
      : '<div class="mcam">' +
          '<div><b>카메라가 없습니다</b>' +
          '<span class="muted small">사진이나 영상만 올려도 손님은 매대를 볼 수 있습니다.</span></div>' +
          '<span class="muted small">설치 담당 연락처 미등록</span>' +
        '</div>';
  }

  /* ============================================================== boot === */
  function paintAll() {
    paintStatus(); paintPhoto(); paintOrders(); paintProducts(); paintDetections(); paintCamera();
  }
  paintAll();
  MM.owner.onChange(paintAll);
  setInterval(paintStatus, 30000);   // the age headline keeps counting up
})(window);
