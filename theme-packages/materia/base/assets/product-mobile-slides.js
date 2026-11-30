/* product-mobile-slides: moved from snippets/product-extras.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Phone gallery: slides per view. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __sid = __s.getAttribute('data-sid');
  var __spv = __s.getAttribute('data-spv');
  (function () {
(function() {
  function apply() {
    if (window.innerWidth >= 750) return;
    var sec = (document.getElementById("MainProduct-" + __sid + "") || document.getElementById("shopify-section-" + __sid + ""));
    if (!sec) return;
    var swiperEl = sec.querySelector('.product-detail__media .swiper, .product-detail__media slide-section');
    if (!swiperEl) return;
    var sw = swiperEl.swiper;
    if (!sw) return setTimeout(apply, 200);
    try {
      sw.params.slidesPerView = Number(__spv);
      sw.params.spaceBetween = 8;
      sw.update();
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
  setTimeout(apply, 800);
  window.addEventListener('resize', apply);
})();
})();
})();
