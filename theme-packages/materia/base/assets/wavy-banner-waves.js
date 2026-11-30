/* Materia Themes. Wavy banner: the waves hold still under reduced motion and while off screen.
   Moved out of sections/wavyrichtextbanner.liquid; each section loads it with its id in data-sid. */
(function () {
  var me = document.currentScript, sid = me && me.getAttribute('data-sid');
  if (!sid) return;
  var root = document.querySelector('.Loudz-' + sid + '.LoudzWavyBannerSection');
  if (!root || root.dataset.waveInit) return;
  root.dataset.waveInit = '1';
  var svgs = root.querySelectorAll('svg');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function setRun(on) { svgs.forEach(function (s) { if (s.pauseAnimations) { on ? s.unpauseAnimations() : s.pauseAnimations(); } }); }
  if (reduce) { setRun(false); return; }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { es.forEach(function (e) { setRun(e.isIntersecting); }); }).observe(root);
  }
})();
