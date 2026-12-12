// The scene stays static. A few small stars fade independently over it.
(function (root) {
  'use strict';
  function init(layer) {
    if (!layer || root.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var stars = document.createDocumentFragment();
    for (var i = 0; i < 42; i++) {
      var star = document.createElement('i');
      var x = Math.random() * (i < 14 ? 100 : 13);
      star.style.left = (i % 2 ? x : 100 - x) + '%';
      star.style.top = (Math.random() * 100) + '%';
      star.style.width = (3 + Math.random() * 8) + 'px';
      star.style.animationDuration = (3 + Math.random() * 4) + 's';
      star.style.animationDelay = (-Math.random() * 6) + 's';
      stars.appendChild(star);
    }
    layer.appendChild(stars);
  }
  root.GenshinBackdrop = { init: init };
})(window);
