(function () {
  'use strict';
  var app = window.MM;
  var english = app.i18n.lang === 'en';
  var escape = app.dom.esc;
  var byId = function (id) { return document.getElementById(id); };
  var key = 'marketmesh.vendorProfiles.v1';
  var fields = [
    ['about', '가게 소개', 'About the shop', 600],
    ['specialties', '주요 상품·전문 품목', 'Specialties', 180],
    ['owner', '대표자 (공개할 이름만)', 'Owner (public name only)', 80],
    ['hours', '영업시간', 'Opening hours', 120],
    ['closed', '휴무일', 'Closed days', 120],
    ['phone', '점포 전화번호', 'Business phone', 40],
    ['fulfilment', '픽업·배송 안내', 'Pickup and delivery', 240],
    ['payments', '결제 수단', 'Payment methods', 160]
  ];
  function read() {
    try {
      var value = JSON.parse(localStorage.getItem(key) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (error) { return {}; }
  }
  function profile(store) {
    var saved = read()[store.id] || {};
    var defaults = {
      about: app.pick(store.blurb),
      specialties: store.products.slice(0, 4).map(app.pick).join(' · '),
      owner: app.pick(store.owner), hours: app.pick(store.hours), closed: app.pick(store.closedDays),
      phone: store.phone, fulfilment: app.pick(store.delivery),
      payments: store.pay.map(function (method) { return app.t('pay.' + method); }).join(' · ')
    };
    fields.forEach(function (field) { if (typeof saved[field[0]] === 'string') defaults[field[0]] = saved[field[0]].slice(0, field[3]); });
    defaults.gallery = Array.isArray(saved.gallery) ? saved.gallery.filter(function (photo) { return typeof photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo); }).slice(0, 4) : [];
    defaults.updatedAt = Number.isFinite(saved.updatedAt) && saved.updatedAt > 0 ? saved.updatedAt : null;
    return defaults;
  }
  function save(store, patch) {
    var all = read();
    all[store.id] = Object.assign({}, all[store.id], patch, { updatedAt: Date.now() });
    localStorage.setItem(key, JSON.stringify(all));
  }
  app.vendorProfile = profile;
  function message(text) { byId('profileStatus').textContent = text; }

  if (byId('profileEditor')) {
    var merchant = app.data.storeById[app.owner.stallId()] || app.data.stores[0];
    var current = profile(merchant);
    byId('profileEditor').innerHTML = '<h1>' + (english ? 'Your shop, at a glance' : '우리 가게를 소개하세요') + '</h1>' +
      '<p>' + (english ? 'Local preview only. Changes stay in this browser; this is not a verified business account.' : '이 브라우저에만 저장되는 미리보기입니다. 실제 사업자 인증이나 공개 등록이 아닙니다.') + '</p>' +
      '<form id="profileForm" class="profile-form">' + fields.map(function (field) {
        return '<label for="profile-' + field[0] + '">' + escape(english ? field[2] : field[1]) +
          '<textarea id="profile-' + field[0] + '" name="' + field[0] + '" maxlength="' + field[3] + '" rows="' + (field[0] === 'about' ? 4 : 2) + '">' + escape(current[field[0]] || '') + '</textarea></label>';
      }).join('') + '<div class="profile-form__actions"><button class="btn btn--primary" type="submit">' + (english ? 'Save profile' : '소개 저장') + '</button>' +
      '<a class="btn" href="' + app.url.store(merchant.id) + '">' + (english ? 'Customer preview' : '손님 화면 미리보기') + '</a></div></form>' +
      '<p id="profileStatus" role="status"></p><h2>' + (english ? 'Shop gallery' : '점포 사진첩') + '</h2>' +
      '<p>' + (english ? 'Up to 4 photos, 8 MB each. Photos are resized and saved on this device only.' : '최대 4장, 사진당 8MB. 사진을 축소해 이 기기에만 저장합니다.') + '</p>' +
      '<label for="galleryUpload">' + (english ? 'Add shop photographs' : '점포 사진 추가') + '</label><input id="galleryUpload" type="file" accept="image/jpeg,image/png,image/webp" multiple><div id="galleryManage" class="shop-gallery"></div>';
    byId('profileForm').addEventListener('submit', function (event) {
      event.preventDefault();
      var patch = {};
      fields.forEach(function (field) { patch[field[0]] = byId('profile-' + field[0]).value.trim().slice(0, field[3]); });
      if (patch.phone && !/^[+\d\s().-]{3,40}$/.test(patch.phone)) { message(english ? 'Enter a valid business phone number.' : '전화번호 형식을 확인해주세요.'); return; }
      try { save(merchant, patch); message(english ? 'Profile saved on this device.' : '이 기기에 소개를 저장했습니다.'); }
      catch (error) { message(english ? 'Could not save. Browser storage may be full or disabled.' : '저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.'); }
    });
    function paintGalleryManager() {
      byId('galleryManage').innerHTML = (profile(merchant).gallery || []).map(function (photo, index) {
        return '<figure><img src="' + escape(photo) + '" alt="' + (english ? 'Shop photo ' : '점포 사진 ') + (index + 1) + '"><button class="btn" type="button" data-remove-photo="' + index + '">' + (english ? 'Remove photo ' : '사진 삭제 ') + (index + 1) + '</button></figure>';
      }).join('');
    }
    byId('galleryManage').addEventListener('click', function (event) {
      var button = event.target.closest('[data-remove-photo]');
      if (!button) return;
      var photos = (profile(merchant).gallery || []).slice();
      photos.splice(Number(button.dataset.removePhoto), 1);
      try { save(merchant, { gallery: photos }); paintGalleryManager(); byId('galleryUpload').focus(); message(english ? 'Photo removed.' : '사진을 삭제했습니다.'); }
      catch (error) { message(english ? 'Could not save changes.' : '변경 사항을 저장하지 못했습니다.'); }
    });
    byId('galleryUpload').addEventListener('change', async function () {
      var input = this;
      var files = Array.from(input.files);
      var photos = (profile(merchant).gallery || []).slice();
      if (files.length + photos.length > 4 || files.some(function (file) { return file.size > 8 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/.test(file.type); })) {
        message(english ? 'Use up to 4 JPEG, PNG or WebP photos, each below 8 MB.' : '8MB 이하 JPG·PNG·WebP 사진을 총 4장까지 선택해주세요.'); input.value = ''; return;
      }
      input.disabled = true;
      message(english ? 'Preparing photographs…' : '사진을 준비하는 중…');
      try {
        for (var file of files) {
          var photo = await new Promise(function (resolve, reject) {
            var image = new Image();
            var url = URL.createObjectURL(file);
            image.onload = function () {
              try {
                var scale = Math.min(1, 1200 / Math.max(image.width, image.height));
                var canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
                canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', .75));
              } catch (error) { reject(error); } finally { URL.revokeObjectURL(url); }
            };
            image.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
            image.src = url;
          });
          photos.push(photo);
        }
        save(merchant, { gallery: photos }); paintGalleryManager(); message(english ? 'Gallery saved on this device.' : '사진첩을 이 기기에 저장했습니다.');
      } catch (error) { message(english ? 'Could not save photographs. Try smaller files or check browser storage.' : '저장하지 못했습니다. 더 작은 사진이나 브라우저 저장 공간을 확인해주세요.'); }
      finally { input.disabled = false; input.value = ''; }
    });
    paintGalleryManager();
  }

  if (byId('vendorAbout')) {
    var store = app.data.storeById[app.url.param('s')] || app.data.stores[0];
    function paintProfile() {
      var details = profile(store);
      byId('shopIntro').querySelector('div > p').textContent = details.about;
      byId('shopIntro').querySelector('.shop-intro__meta').textContent = details.hours + ' · ' + store.products.length + (english ? ' products' : '개 상품');
      var information = { owner: 'owner', hours: 'hours', closed: 'closed', delivery: 'fulfilment', pay: 'payments' };
      byId('sidePanel').querySelectorAll('.deflist > div').forEach(function (row) {
        Object.keys(information).forEach(function (name) {
          if (row.querySelector('dt').textContent === app.t('common.' + name)) row.querySelector('dd').textContent = details[information[name]] || (english ? 'Not provided' : '미등록');
        });
      });
      byId('vendorAbout').innerHTML = '<h2>' + (english ? 'Meet the vendor' : '점포 소개') + '</h2>' +
        '<p class="profile-source">' + (details.updatedAt ? (english ? 'Locally edited · not verified · ' : '이 기기에서 수정 · 미검증 · ') + app.fmt.stamp(new Date(details.updatedAt)) : (english ? 'Sample profile · not verified business information' : '예시 소개 · 실제 사업자 정보로 검증되지 않았습니다')) + '</p>' +
        '<p class="shop-story">' + escape(details.about) + '</p><dl class="profile-facts">' + fields.slice(1).map(function (field) {
          return '<div><dt>' + escape(english ? field[2] : field[1]) + '</dt><dd>' + escape(details[field[0]] || (english ? 'Not provided' : '미등록')) + '</dd></div>';
        }).join('') + '</dl>';
      var phone = details.phone.replace(/[^+\d]/g, '');
      document.querySelectorAll('#shopIntro a[href^="tel:"],#sidePanel a[href^="tel:"],#sidePanel a[href^="sms:"]').forEach(function (link) {
        var sms = link.getAttribute('href').indexOf('sms:') === 0;
        if (phone) link.setAttribute('href', (sms ? 'sms:' : 'tel:') + phone);
        else link.removeAttribute('href');
        if (link.closest('dd')) link.textContent = details.phone || (english ? 'Not provided' : '미등록');
      });
      var pictures = (details.gallery || []).slice();
      var uploaded = app.owner.photoSrc(store);
      if (uploaded && pictures.indexOf(uploaded) < 0) pictures.unshift(uploaded);
      byId('shopGallery').innerHTML = '<h2>' + (english ? 'From the shop' : '점포 사진') + '</h2>' +
        (pictures.length ? '<div class="shop-gallery">' + pictures.map(function (src, index) { return '<a href="' + escape(src) + '" data-gallery-photo><img loading="lazy" decoding="async" src="' + escape(src) + '" alt="' + escape(app.pick(store)) + ' ' + (index + 1) + '"></a>'; }).join('') + '</div>' :
        '<p class="muted">' + (english ? 'No merchant photographs have been uploaded. Product images below are illustrative.' : '아직 상인이 등록한 점포 사진이 없습니다. 아래 상품 이미지는 예시입니다.') + '</p>');
    }
    var dialog = document.createElement('dialog');
    dialog.className = 'photo-dialog';
    dialog.setAttribute('aria-label', english ? 'Shop photograph' : '점포 사진');
    dialog.innerHTML = '<form method="dialog"><button class="btn">' + (english ? 'Close photograph' : '사진 닫기') + '</button></form><img alt="">';
    document.body.appendChild(dialog);
    byId('shopGallery').addEventListener('click', function (event) {
      var link = event.target.closest('[data-gallery-photo]');
      if (!link) return;
      event.preventDefault(); dialog.querySelector('img').src = link.getAttribute('href'); dialog.querySelector('img').alt = link.querySelector('img').alt; dialog.showModal();
    });
    paintProfile();
    byId('sidePanel').addEventListener('click', function (event) { if (event.target.closest('#favBtn')) paintProfile(); });
    app.owner.onChange(paintProfile);
    window.addEventListener('storage', function (event) { if (event.key === key) paintProfile(); });
  }
})();
