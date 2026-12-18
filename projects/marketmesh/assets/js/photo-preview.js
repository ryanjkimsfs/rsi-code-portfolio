// Reuse the same product gallery and prices as the full shop and market views.
(function () {
  'use strict';
  const {stalls} = window.photoPreview;
  const picker = document.getElementById('stall');
  const language = document.getElementById('language');
  const host = document.getElementById('detail');
  const prev = document.getElementById('prev'), next = document.getElementById('next');
  const copy = {
    en:['Shop','Previous shop','Next shop','Language'],
    ko:['가게','이전 가게','다음 가게','언어'],
    ja:['店舗','前の店舗','次の店舗','言語'],
    zh:['店铺','上一家','下一家','语言']
  };
  const served = /^https?:$/.test(location.protocol);
  if (served) {
    try {
      const saved = JSON.parse(localStorage.getItem('mm.v1.lang'));
      if (Object.hasOwn(copy, saved)) language.value = saved;
      else if (document.referrer.startsWith(location.origin + '/')) language.value = 'ko';
    } catch (_) { /* The gallery also works with storage disabled. */ }
    const brand = document.querySelector('header img'), link = document.createElement('a');
    link.href = 'index.html';
    link.onclick = rememberLanguage;
    brand.replaceWith(link);
    link.append(brand);
  }
  function rememberLanguage() {
    if (!served) return;
    try { localStorage.setItem('mm.v1.lang', JSON.stringify(language.value)); } catch (_) {}
  }
  const app = window.MM = {i18n:{lang:language.value}, dom:{esc(value) {
    return String(value).replace(/[&<>"']/g, k => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  }}};
  window.addEventListener('DOMContentLoaded', () => {
    const counts = new Map();
    for (const item of window.marketMeshProducts || []) {
      if (!counts.has(item.vendor)) counts.set(item.vendor, new Set());
      counts.get(item.vendor).add(item.product);
    }
    const count = s => counts.get(s.vendorId)?.size || 0;
    stalls.sort((a,b) => count(b) - count(a) || a.name.localeCompare(b.name,'ko'));
    for (const s of stalls) picker.add(new Option(s.name, s.vendorId));
    const first = stalls.find(s => s.name === '복실청과') || stalls[0];
    const initial = new URLSearchParams(location.search).get('s');
    picker.value = stalls.find(s => s.vendorId === initial)?.vendorId || first.vendorId;
    app.stallObservations.lookupPreview = vendor => stalls.find(s => s.vendorId === vendor.id);

    function render() {
      const s = stalls[picker.selectedIndex], vendor = {id:s.vendorId, name:s.name, marketId:s.marketId};
      const lang = language.value;
      app.i18n.lang = document.documentElement.lang = lang;
      const [label, back, forward, languages] = copy[lang];
      document.querySelector('label[for="stall"]').textContent = label;
      prev.setAttribute('aria-label', back);
      next.setAttribute('aria-label', forward);
      language.setAttribute('aria-label', languages);
      document.title = 'MarketMesh · ' + s.name;
      const heading = '<div class="shop-title" aria-live="polite" aria-atomic="true"><p lang="ko">' +
        app.dom.esc(s.marketName) + '</p><h1 lang="ko">' + app.dom.esc(s.name) + '</h1></div>';
      host.innerHTML = heading + app.stallObservations.gallery(vendor) + app.stallObservations.prices(vendor);
      if (served) {
        const link = document.createElement('a');
        link.className = 'shop-link';
        link.onclick = rememberLanguage;
        link.href = 'shop.html?s=' + encodeURIComponent(s.vendorId);
        link.textContent = {ko:'가게 정보', en:'Shop details', ja:'店舗情報', zh:'店铺详情'}[lang] + ' →';
        host.querySelector('.shop-title').append(link);
      }
      app.stallObservations.bind(host, vendor);
    }
    function step(direction) {
      picker.selectedIndex = (picker.selectedIndex + direction + stalls.length) % stalls.length;
      selectShop();
    }
    function selectShop() {
      if (served) {
        const url = new URL(location.href);
        url.searchParams.set('s', picker.value);
        history.replaceState(null, '', url);
      }
      render();
    }
    prev.onclick = () => step(-1);
    next.onclick = () => step(1);
    picker.onchange = selectShop;
    language.onchange = () => {
      rememberLanguage();
      render();
    };
    render();
  });
})();
