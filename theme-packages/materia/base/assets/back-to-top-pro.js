/* back-to-top-pro: moved from sections/Back-to-top-pro.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  var SID = __sid;
  function setup(){
    var btn = document.querySelector('[data-back-to-top="' + SID + '"]');
    if (!btn || btn.__btt) return;
    btn.__btt = true;
    // A redraw sets up the new button: the old one's listeners go with it.
    if (window['__bttStop_' + SID]) window['__bttStop_' + SID]();
    var unit = btn.getAttribute('data-show-unit') === 'percent' ? 'percent' : 'px';
    var showAfter = parseFloat(btn.getAttribute('data-show-after')) || 0;
    btn.style.setProperty('--btt-size-n', btn.getAttribute('data-btt-size') || '46');
    var frame = 0, shown = null, pageH = 0, lastP = -1, ro = null;
    // Page height from a ResizeObserver (reported after layout), never read inside a scroll frame.
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(function(es){ pageH = es[es.length - 1].contentRect.height; queue(); });
      ro.observe(document.body);
    }
    // One read per frame: how far down the page is drives the reveal and the progress (--p, 0 to 1).
    function update(){
      frame = 0;
      var y = window.scrollY;
      var max = (pageH || document.documentElement.scrollHeight) - window.innerHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      var on = unit === 'percent' ? (p * 100 >= showAfter && y > 0) : y > showAfter;
      if (on !== shown) { shown = on; btn.classList.toggle('is-visible', on); }
      var rp = Math.round(p * 1000) / 1000;
      if (rp !== lastP) { lastP = rp; btn.style.setProperty('--p', String(rp)); }
    }
    function queue(){ if (!frame) frame = requestAnimationFrame(update); }
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue, { passive: true });
    btn.addEventListener('click', function(){
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      // Keyboard users continue from the top of the page.
      var start = document.querySelector('#MainContent, main, [role="main"]');
      if (start) {
        if (!start.hasAttribute('tabindex')) start.setAttribute('tabindex', '-1');
        try { start.focus({ preventScroll: true }); } catch (e) {}
      }
    });
    queue();
    window['__bttStop_' + SID] = function(){ if (ro) ro.disconnect(); window.removeEventListener('scroll', queue); window.removeEventListener('resize', queue); cancelAnimationFrame(frame); frame = 0; };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true }); else setup();
  function reload(e){ if (e.detail && String(e.detail.sectionId) === SID) setup(); }
  // Theme editor: selecting the section shows the button where it sits, even at the top of the page.
  function preview(e, on){ if (!e.detail || String(e.detail.sectionId) !== SID) return; var b = document.querySelector('[data-back-to-top="' + SID + '"]'); if (b) b.classList.toggle('is-preview', on); }
  // Once per section: the editor runs this script again each time it redraws the section.
  var RL = window.__mtSectionReload = window.__mtSectionReload || {};
  if (!RL[SID]) {
    RL[SID] = true;
    document.addEventListener('storelib:section-load', reload);
    document.addEventListener('shopify:section:load', function(e){ reload(e); if (window.Shopify && Shopify.designMode) preview(e, true); });
    document.addEventListener('shopify:section:select', function(e){ preview(e, true); });
    document.addEventListener('shopify:section:deselect', function(e){ preview(e, false); });
  }
})();
})();
