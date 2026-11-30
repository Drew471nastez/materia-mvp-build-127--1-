/* pib-pair-with: moved from snippets/product-info-blocks.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Pair-with block: slider arrows and edge fades. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __bid = __s.getAttribute('data-bid');
  var __slider = __s.getAttribute('data-slider');
  (function () {
(function(){
  var root  = document.getElementById('PairWith-' + __bid + '');
  if(!root) return;

  /* Prices, options and adding: shopify/assets/product-offers.js (pair-with). */
  if (__slider === 'true') {

  var track = document.getElementById('pw-track-' + __bid + '');
  var prev  = root.querySelector('[data-prev]');
  var next  = root.querySelector('[data-next]');
  if(track && prev && next){
    function itemWidth(){
      var first = track.querySelector('.pw-card'); var gap = parseInt(getComputedStyle(track).gap || '0',10);
      return first ? first.getBoundingClientRect().width + gap : 0;
    }
    prev.addEventListener('click', function(){ track.scrollBy({left:-itemWidth(), behavior:'smooth'}); });
    next.addEventListener('click', function(){ track.scrollBy({left: itemWidth(), behavior:'smooth'}); });
  }


  (function(){
    var wrap = root.querySelector('[data-fade-wrap]'); if(!wrap) return;
    function parseRGB(str){ var m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i); if(!m) return [255,255,255]; return [parseInt(m[1],10), parseInt(m[2],10), parseInt(m[3],10)]; }
    function luminance(r,g,b){ r/=255; g/=255; b/=255; return 0.2126*r + 0.7152*g + 0.0722*b; }
    var bg = getComputedStyle(root).backgroundColor; if(!bg || bg==='rgba(0, 0, 0, 0)' || bg==='transparent'){ bg = getComputedStyle(document.body).backgroundColor; }
    var rgb = parseRGB(bg); var L = luminance(rgb[0], rgb[1], rgb[2]);
    wrap.classList.remove('fade-white','fade-black');
    if(L >= 0.92){ wrap.classList.add('fade-white'); }
    else if(L <= 0.08){ wrap.classList.add('fade-black'); }
  })();
  }
})();
})();
})();
