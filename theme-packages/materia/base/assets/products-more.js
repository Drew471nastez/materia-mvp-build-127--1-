/* Materia Themes. Moved from sections/products-feature-tile.liquid. */
  (function () {
    // Products > More products: the rows past the first ones are hidden on desktop until Load more
    // (each press shows the next rows). Mobile and the carousel layout show everything.
    if (window.__mtpMore) return; window.__mtpMore = true;
    function setup(root) {
      root.querySelectorAll('[data-mtp-more]').forEach(function (wrap) {
        if (wrap.hasAttribute('data-mtp-js')) return;
        var step = parseInt(wrap.getAttribute('data-mtp-step'), 10) || 8;
        var items = Array.prototype.slice.call(wrap.querySelectorAll('.mt-rail__track > *'));
        var shown = step;
        var box = wrap.querySelector('[data-mtp-more-wrap]');
        function paint() {
          items.forEach(function (el, i) { if (i >= shown) el.setAttribute('data-mtp-hide', ''); else el.removeAttribute('data-mtp-hide'); });
          if (box) box.hidden = shown >= items.length;
        }
        paint(); wrap.setAttribute('data-mtp-js', '');
        var btn = wrap.querySelector('[data-mtp-load]');
        if (btn) btn.addEventListener('click', function () {
          var first = items[shown];
          shown += step; paint();
          if (first) { var a = first.querySelector('a[href]'); if (a) a.focus({ preventScroll: true }); }
        });
      });
    }
    function all() { setup(document); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
    document.addEventListener('shopify:section:load', function (e) { setup(e.target || document); });
  })();
