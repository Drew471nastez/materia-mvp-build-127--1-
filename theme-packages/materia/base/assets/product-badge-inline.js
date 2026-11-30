/* product-badge-inline: moved from snippets/product-extras.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Sale badge placed next to the price. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __sid = __s.getAttribute('data-sid');
  var __bid = __s.getAttribute('data-bid');
  (function () {
(function() {
  var move = function() {
    var badge = document.querySelector('#shopify-section-' + __sid + ' .product-detail__information .sale_badge[data-block-id="' + __bid + '"]');
    var priceWrap = document.querySelector('#shopify-section-' + __sid + ' .product-detail__information #price-' + __sid + '');
    if (!badge || !priceWrap) return;
    if (priceWrap.contains(badge)) return;
    priceWrap.classList.add('has-inline-badge');
    priceWrap.appendChild(badge);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', move);
  else move();
  document.addEventListener('variant:change', move);
  var n = 0; var i = setInterval(function(){ move(); if (++n >= 20) clearInterval(i); }, 150);
})();
})();
})();
