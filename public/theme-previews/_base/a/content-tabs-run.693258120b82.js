/* content-tabs-run: moved from sections/content-tabs.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
  (function () {
  function init() {
    if (window.MateriaFeaturesC) return;
    var root = document.getElementById('shopify-section-' + __sid);
    if (!root) return;
    var track = root.querySelector('[data-ctabs-track]');
    if (!track || track.dataset.ctabsInit) return;
    track.dataset.ctabsInit = '1';
    var prev = root.querySelector('[data-ctabs-prev]');
    var next = root.querySelector('[data-ctabs-next]');
    function step() {
      var card = track.querySelector('.ctabs__card');
      if (!card) return track.clientWidth;
      var styles = getComputedStyle(track);
      return card.getBoundingClientRect().width + (parseFloat(styles.columnGap || styles.gap) || 0);
    }
    function update() {
      if (!prev || !next) return;
      var max = track.scrollWidth - track.clientWidth - 2;
      var x = Math.abs(track.scrollLeft);
      prev.disabled = x <= 2;
      next.disabled = x >= max;
    }
    function dir() { return getComputedStyle(track).direction === 'rtl' ? -1 : 1; }
    if (prev) prev.addEventListener('click', function () { track.scrollBy({ left: -dir() * step(), behavior: 'smooth' }); });
    if (next) next.addEventListener('click', function () { track.scrollBy({ left: dir() * step(), behavior: 'smooth' }); });
    track.addEventListener('scroll', function () { window.requestAnimationFrame(update); }, { passive: true });
    // The arrows are set once the browser has laid the track out.
    if ('ResizeObserver' in window) new ResizeObserver(function () { if (track.isConnected) update(); }).observe(track);
    else window.requestAnimationFrame(update);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  })();
})();
