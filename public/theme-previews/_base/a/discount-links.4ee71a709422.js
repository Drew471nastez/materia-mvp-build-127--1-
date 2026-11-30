/* Materia Themes. "Apply code" buttons (popups, promo banner) link to /discount/CODE?redirect=PATH.
   Opening that link directly leaves a theme preview (the platform then shows "Theme cannot be previewed")
   and breaks inside the theme editor, whose canvas runs on another host. So the code is applied in the
   background and the visitor goes to PATH on the same page context, preview included. */
(() => {
  if (window.MateriaDiscountLinks) return;
  window.MateriaDiscountLinks = true;
  const editor = () => !!(window.SlTheme && window.SlTheme.designMode) || document.documentElement.classList.contains('shopify-design-mode');
  const root = () => ((window.SlTheme && window.SlTheme.routes && window.SlTheme.routes.root) || '/').replace(/\/?$/, '/');

  function parse(link) {
    const raw = link.getAttribute('href') || '';
    let u;
    try { u = new URL(raw, location.href); } catch (e) { return null; }
    // Only this store's own discount links (/discount/CODE, or /fr/discount/CODE in another language).
    // A link to another site, or a page that merely has "discount" in its address, is left alone.
    let canon = '';
    try { canon = new URL(document.querySelector('link[rel="canonical"]').href).origin; } catch (e) {}
    if (u.origin !== location.origin && u.origin !== canon) return null;
    const m = u.pathname.match(/^(?:\/[a-z]{2,3}(?:-[a-z0-9]{2,4})?)?\/discount\/([^/]+)\/?$/i);
    if (!m) return null;
    let code = m[1], to = '';
    try { code = decodeURIComponent(code); } catch (e) {}
    to = u.searchParams.get('redirect') || '';
    // Only same-store paths: never follow a redirect to another site.
    if (!to || !to.startsWith('/') || to.startsWith('//')) to = root();
    return { code: code.trim(), to };
  }

  function keepPreview(path) {
    const here = new URLSearchParams(location.search);
    const id = here.get('preview_theme_id');
    if (!id) return path;
    const u = new URL(path, location.origin);
    if (!u.searchParams.has('preview_theme_id')) u.searchParams.set('preview_theme_id', id);
    return u.pathname + u.search + u.hash;
  }

  function copy(text) {
    try { navigator.clipboard && navigator.clipboard.writeText(text); } catch (e) {}
  }

  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('a[href*="discount/"]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const d = parse(link);
    if (!d || !d.code) return;
    e.preventDefault();
    copy(d.code);
    if (editor()) {
      // The editor canvas can't open store pages; show that the click worked.
      link.setAttribute('data-applied', '');
      setTimeout(() => link.removeAttribute('data-applied'), 1500);
      return;
    }
    if (link.getAttribute('aria-busy') === 'true') return;
    // Used the offer: the popup it came from counts as answered, so it doesn't ask again.
    const pop = link.closest('[data-popup-root]');
    const P = window.MateriaPopups;
    if (pop && P && P.store) { try { P.store.set('materia:popup:' + pop.getAttribute('data-popup-root'), 'done'); } catch (err) {} }
    link.setAttribute('aria-busy', 'true');
    const go = () => { __slGo("assign",keepPreview(d.to)); };
    fetch(root() + 'discount/' + encodeURIComponent(d.code), { credentials: 'same-origin', redirect: 'follow' })
      .then(go, go);
  }, true);
})();
