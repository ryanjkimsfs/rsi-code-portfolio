(function () {
  'use strict';
  var app = window.MM;
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  var railNumber = 0;
  var cleanup = new WeakMap();
  function mount(host, label) {
    if (!host || host.dataset.railBound) return;
    host.dataset.railBound = 'true';
    if (!host.id) host.id = 'mediaRail' + (++railNumber);
    host.classList.add('media-rail');
    host.setAttribute('tabindex', '0');
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', label);
    var controls = document.createElement('div');
    controls.className = 'rail-controls';
    controls.innerHTML = '<span>' + (text('옆으로 넘겨보세요', 'Swipe or use the arrows')) + '</span><button type="button" data-step="-1" aria-controls="' + host.id + '" aria-label="' + app.dom.esc(label) + (text(' · 이전', ' · Previous')) + '"><svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button><button type="button" data-step="1" aria-controls="' + host.id + '" aria-label="' + app.dom.esc(label) + (text(' · 다음', ' · Next')) + '"><svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>';
    host.before(controls);
    function update() {
      controls.querySelector('[data-step="-1"]').disabled = host.scrollLeft < 2;
      controls.querySelector('[data-step="1"]').disabled = host.scrollLeft + host.clientWidth >= host.scrollWidth - 2;
    }
    function move(direction) {
      var card = host.firstElementChild;
      var step = card ? card.getBoundingClientRect().width + 18 : host.clientWidth;
      host.scrollBy({ left: direction * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    controls.addEventListener('click', function (event) { var button = event.target.closest('[data-step]'); if (button) move(Number(button.dataset.step)); });
    function keydown(event) { if (event.target !== host || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return; event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); }
    host.addEventListener('keydown', keydown);
    host.addEventListener('scroll', update, { passive: true });
    var resize = new ResizeObserver(update);
    resize.observe(host);
    var mutations = new MutationObserver(function () { host.scrollLeft = 0; update(); });
    mutations.observe(host, { childList: true });
    cleanup.set(host, function () { resize.disconnect(); mutations.disconnect(); host.removeEventListener('scroll', update); host.removeEventListener('keydown', keydown); controls.remove(); });
    update();
  }
  function release(host) {
    var dispose = cleanup.get(host);
    if (dispose) dispose();
    cleanup.delete(host);
    delete host.dataset.railBound;
    host.scrollLeft = 0;
  }
  app.mediaRail = { mount: mount, release: release };
})();
