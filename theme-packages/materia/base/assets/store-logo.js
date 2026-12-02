/* Materia Themes. Fills [data-store-logo] images (snippets/store-logo) with the
   header's logo when Settings › Brand has none. On success the column's text
   ([data-store-logo-text] in the same cell) is kept for screen readers only. */
(() => {
  const hide = (el) => { el.style.cssText += ';position:absolute!important;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0'; };
  function fill(scope) {
    const slots = (scope || document).querySelectorAll('img[data-store-logo]');
    if (!slots.length) return;
    const img = [...document.querySelectorAll('.header__logo .header__normal-logo img, .header__logo img')].find((i) => (i.currentSrc || i.src) && !/transparent/.test(i.className));
    const svg = img ? null : document.querySelector('.header__logo .header__logo-svg svg, .header__logo svg');
    if (!img && !svg) return;
    slots.forEach((slot) => {
      const cell = slot.closest('[data-store-logo-scope]') || slot.parentElement;
      if (img) {
        slot.src = img.currentSrc || img.src;
        slot.removeAttribute('width');
        slot.removeAttribute('hidden');
        slot.removeAttribute('data-store-logo');
      } else {
        const wrap = document.createElement('span');
        wrap.className = slot.className;
        wrap.setAttribute('role', 'img');
        wrap.setAttribute('aria-label', slot.alt);
        wrap.appendChild(svg.cloneNode(true));
        slot.replaceWith(wrap);
      }
      if (cell) cell.querySelectorAll('[data-store-logo-text]').forEach(hide);
    });
  }
  const run = (scope) => fill(scope);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => run());
  else run();
  document.addEventListener('shopify:section:load', (e) => run(e.target));
})();
