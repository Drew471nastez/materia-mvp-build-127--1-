
(function () {
  try {
    var root = document.currentScript.previousElementSibling;
    if (!root || root.getAttribute('data-rv-state') !== 'wait') return;
    var ids = JSON.parse(window.localStorage.getItem('materia__recently-viewed-products') || '[]');
    if (!Array.isArray(ids)) return;
    var current = root.getAttribute('data-rv-current') || '';
    ids = ids.map(String).filter(function (id) { return /^[A-Za-z0-9_-]{1,64}$/.test(id) && id !== current; });
    var track = root.querySelector('[data-r7k-track]');
    if (!ids.length || !track || track.children.length) return;
    var count = Math.min(Math.max(1, +root.getAttribute('data-rv-limit') || 8), ids.length);
    var cols = +root.getAttribute('data-rv-cols') || 5, colsM = +root.getAttribute('data-rv-cols-m') || 2;
    for (var i = 0; i < count; i++) { var li = document.createElement('li'); li.className = 'r7rv__item r7rv__ghost'; li.setAttribute('aria-hidden', 'true'); track.appendChild(li); }
    root.setAttribute('data-over-d', count > cols ? 'true' : 'false');
    root.setAttribute('data-over-m', count > colsM ? 'true' : 'false');
    root.style.setProperty('--rv-f-d', String(count > cols ? cols / count : 1));
    root.style.setProperty('--rv-f-m', String(count > colsM ? (colsM + 0.15) / count : 1));
    track.setAttribute('aria-busy', 'true');
    root.hidden = false;
    /* Storelib keeps this row out of the page until the "You may also like" row has drawn (html.sl-rows-hold,
       lib/storelib-theme/compat/shop-rows.ts), so the two never show the same product. A page that is not a
       product's and has no such row above this one has nothing to wait for. */
    if (!current && !document.querySelector('product-recommendations,[data-section-type="related-products"],.sec__related-product,[data-section-type*="recommendation"]')) document.documentElement.classList.remove('sl-rows-hold');
  } catch (e) {}
})();
