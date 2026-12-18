(function () {
  'use strict';
  var app = window.MM;
  var details = document.getElementById('optionalDetection');
  var host = document.getElementById('optionalViewer');
  var viewer;
  if (!details || !host || !app.Viewer) return;
  details.addEventListener('toggle', function () {
    if (details.open && !viewer) {
      var sample = app.data.stores.find(function (store) { return store.camera; });
      if (sample) viewer = app.Viewer.create(host, sample, { detections: true });
    }
    var video = host.querySelector('video');
    if (video) { if (details.open) video.play().catch(function () {}); else video.pause(); }
  });
  // Only the explicit footer/tool shortcut opens the optional demonstration.
  if (location.hash === '#live') details.open = true;
})();
