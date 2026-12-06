
  (function () {
    var root = document.querySelector('#shopify-section-weeks [data-tow]');
    if (!root || root.__tow) return; root.__tow = true;
    var rail = root.querySelector('[data-tow-rail]'), prev = root.querySelector('[data-tow-prev]'), next = root.querySelector('[data-tow-next]');
    if (!rail || !prev || !next) return;
    function step() { var c = rail.querySelector('.tow__card'); return c ? c.getBoundingClientRect().width + 16 : 320; }
    function sync() { prev.disabled = rail.scrollLeft < 8; next.disabled = rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 8; }
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    prev.addEventListener('click', function () { rail.scrollBy({ left: -step(), behavior: calm ? 'auto' : 'smooth' }); });
    next.addEventListener('click', function () { rail.scrollBy({ left: step(), behavior: calm ? 'auto' : 'smooth' }); });
    rail.addEventListener('scroll', sync, { passive: true }); window.addEventListener('resize', sync); sync();
  })();
