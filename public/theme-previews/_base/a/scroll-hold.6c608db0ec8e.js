/* Materia Themes. Holds the page still while a drawer, menu, search, quick view or popup is open,
   without hiding the page scrollbar. The theme's locks used to set overflow:hidden on <html>, so the
   scrollbar vanished on open and came back on close. Now <html> gets .mt-held, which keeps the normal
   overflow (see layout-guard.css), and wheel, touch and scroll keys that would move the page are
   cancelled. Inside an open panel's own scrolling parts they scroll as usual and never chain to the page. */
(() => {
  if (window.MateriaScrollHold) return;
  const html = document.documentElement;
  // Classes the theme's drawers and overlays put on <html> (or <body>) while they hold the page.
  const HTML_LOCKS = ['open-drawer', 'open-popup', 'mt-lock', 'facets-locked', 'pc-lock', 'brail-lock', 'ttl-lock', 'av-locked', 'paq-lock', 'sc-lock'];
  const BODY_LOCKS = ['tingle-enabled'];
  const KEYS = { ' ': 1, Spacebar: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1, ArrowUp: 1, ArrowDown: 1 };
  let held = false;
  let touchY = 0;
  let touchX = 0;

  function popoverOpen() {
    // Popover panels with a dimmed page behind: the filter sheet, and the product page's question and share dialogs.
    try { return !!document.querySelector('.facets-sort__panel:popover-open, .mt-product-dialog:popover-open'); } catch (e) { return false; }
  }
  function wanted() {
    const b = document.body;
    if (HTML_LOCKS.some((c) => html.classList.contains(c))) return true;
    if (b && BODY_LOCKS.some((c) => b.classList.contains(c))) return true;
    if (html.style.overflow === 'hidden' || (b && b.style.overflow === 'hidden')) return true;
    return popoverOpen();
  }

  // True when the gesture would scroll something inside an open panel (not the page itself).
  function scrollsInside(target, dy) {
    for (let el = target && target.nodeType === 1 ? target : target && target.parentElement; el && el !== document.body && el !== html; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        if (dy < 0 ? el.scrollTop > 0 : dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : true) return true;
      }
    }
    return false;
  }
  function onWheel(e) {
    if (e.ctrlKey) return; // pinch zoom
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // sideways carousels inside a panel
    if (!scrollsInside(e.target, e.deltaY)) e.preventDefault();
  }
  function onTouchStart(e) {
    const t = e.touches && e.touches[0];
    touchY = t ? t.clientY : 0;
    touchX = t ? t.clientX : 0;
  }
  function onTouchMove(e) {
    if (e.touches && e.touches.length > 1) return; // pinch zoom
    const t = e.touches && e.touches[0];
    const y = t ? t.clientY : touchY;
    const x = t ? t.clientX : touchX;
    if (Math.abs(touchX - x) > Math.abs(touchY - y)) return; // sideways swipes on rails inside a panel
    if (!scrollsInside(e.target, touchY - y)) e.preventDefault();
  }
  function onKey(e) {
    if (!KEYS[e.key] || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (/^( |Spacebar)$/.test(e.key) && /^(BUTTON|A|SUMMARY)$/.test(t.tagName)))) return;
    if (!scrollsInside(t, /Up|Home/.test(e.key) ? -1 : 1)) e.preventDefault();
  }

  function sync() {
    const on = wanted();
    if (on === held) return;
    held = on;
    const m = on ? 'addEventListener' : 'removeEventListener';
    document[m]('wheel', onWheel, { passive: false, capture: true });
    document[m]('touchstart', onTouchStart, { passive: true, capture: true });
    document[m]('touchmove', onTouchMove, { passive: false, capture: true });
    document[m]('keydown', onKey, true);
    html.classList.toggle('mt-held', on);
  }

  const mo = new MutationObserver(sync);
  mo.observe(html, { attributes: true, attributeFilter: ['class', 'style'] });
  const watchBody = () => { if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] }); };
  if (document.body) watchBody(); else document.addEventListener('DOMContentLoaded', watchBody, { once: true });
  document.addEventListener('toggle', sync, true); // popover filters
  // Back/forward cache: a page restored with a lock class still set must not stay held.
  window.addEventListener('pageshow', sync);
  sync();
  window.MateriaScrollHold = { sync, isHeld: () => held };
})();
