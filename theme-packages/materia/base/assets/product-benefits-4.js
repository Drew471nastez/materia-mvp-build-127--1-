/* Materia Themes. Product Benefits 4 (sections/product-benefits-4.storelib).
   Draws the desktop lines once the stage is in view and moves the phone
   slider by one card with the arrows. Sets up every instance on the page,
   once each, and again for a section the builder draws again. */
(function () {
  if (window.MateriaPb4) return;

  function setup(root) {
    var stage = root.querySelector('[data-pb4h-stage]');
    if (stage && !stage.__pb4hInit) {
      stage.__pb4hInit = true;
      // A section the theme editor draws again after a setting change shows its lines at once;
      // on a page load (storefront and editor alike) they draw as the stage scrolls into view.
      if (stage.closest('[data-mt-redrawn]') || (window.mtIsRedraw && window.mtIsRedraw(root)) || !('IntersectionObserver' in window)) { stage.classList.add('pb4h--revealed'); }
      else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            stage.classList.add('pb4h--revealed');
            io.disconnect();
          }
        });
      }, { threshold: 0.25, rootMargin: '0px 0px -80px 0px' });
      io.observe(stage);
      stage.__pb4hIO = io;
      }
    }

    var slider = root.querySelector('[data-pb4h-slider]');
    if (slider && !slider.__pb4hInit) {
      slider.__pb4hInit = true;
      var prev = root.querySelector('[data-pb4h-prev]');
      var next = root.querySelector('[data-pb4h-next]');
      var scrollByCard = function (dir) {
        var card = slider.querySelector('.pb4h__slide');
        if (!card) return;
        var w = card.getBoundingClientRect().width + 16;
        slider.scrollBy({ left: dir * w, behavior: 'smooth' });
      };
      if (prev) prev.addEventListener('click', function () { scrollByCard(-1); });
      if (next) next.addEventListener('click', function () { scrollByCard(1); });
    }
  }

  function init(scope) {
    var s = scope && scope.querySelectorAll ? scope : document;
    if (s.matches && s.matches('[data-pb4h-root]')) setup(s);
    s.querySelectorAll('[data-pb4h-root]').forEach(setup);
  }

  window.MateriaPb4 = { init: init };
  init(document);
  ['storelib:section-load', 'shopify:section:load'].forEach(function (name) { document.addEventListener(name, function (e) { init(e.target); }); });
  // The editor removed the section before it was scrolled to: stop watching it (kept it in memory).
  document.addEventListener('shopify:section:unload', function (e) {
    var scope = e.target; if (!scope || !scope.querySelectorAll) return;
    scope.querySelectorAll('[data-pb4h-stage]').forEach(function (st) { if (st.__pb4hIO) { st.__pb4hIO.disconnect(); st.__pb4hIO = null; } });
  });
})();
