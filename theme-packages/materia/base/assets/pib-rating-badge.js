/* pib-rating-badge: moved from snippets/product-info-blocks.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Lod rating badge: sizes the badge to its stars. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __bid = __s.getAttribute('data-bid');
  (function () {

(function(){
  var root=document.getElementById('LodRatingBadge-' + __bid + ''); if(!root) return;
  var wrap=root.querySelector('.lod-rating__wrap'); if(!wrap) return;
  var href=wrap.getAttribute('data-lod-link');
  if(href){ wrap.addEventListener('click', function(){ window.location.href = href; }); }
})();
})();
})();
