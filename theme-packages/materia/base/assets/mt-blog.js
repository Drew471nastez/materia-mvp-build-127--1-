/* Materia Themes. Blog page and blog post (sections main-blog, main-article):
   - "Load more" adds the next page's post cards to the grid (a plain link without JS);
   - the sidebar's headed blocks fold on phones and tablets, and stay open on desktop;
   - pictures that follow each other in a post are set side by side (2-up grid);
   - the "copy link" share button. Runs again when the theme editor redraws a section. */
(() => {
  if (window.MateriaBlog) return;
  const desktop = matchMedia('(min-width: 990px)');

  function isMedia(el) {
    if (!el || el.nodeType !== 1) return false;
    if (/^(IMG|PICTURE|svg)$/i.test(el.tagName)) return true;
    if (!/^(P|DIV|FIGURE|A|SPAN)$/.test(el.tagName)) return false;
    if (el.textContent.trim() !== '' && el.tagName !== 'FIGURE') return false;
    const media = el.querySelectorAll('img, svg');
    return media.length === 1 && !el.querySelector('iframe, video');
  }

  function gallery(root) {
    root.querySelectorAll('.mtb-rte-grid [data-mtb-rte]:not([data-mtb-done])').forEach((rte) => {
      rte.setAttribute('data-mtb-done', '');
      const kids = Array.from(rte.children);
      let run = [];
      const flush = () => {
        while (run.length >= 2) {
          const pair = run.splice(0, 2);
          const wrap = document.createElement('div');
          wrap.className = 'mtb-rte-gallery';
          pair[0].before(wrap);
          pair.forEach((n) => wrap.appendChild(n));
        }
        run = [];
      };
      kids.forEach((k) => { if (isMedia(k)) run.push(k); else flush(); });
      flush();
    });
  }

  function syncSidebar(root, first) {
    root.querySelectorAll('details[data-mtb-collapse]').forEach((d) => {
      if (desktop.matches) d.open = true;
      else if (first && !d.hasAttribute('data-mtb-seen')) d.open = false;
      d.setAttribute('data-mtb-seen', '');
    });
  }

  function init(root, first) {
    gallery(root);
    syncSidebar(root, first);
  }

  document.addEventListener('click', (e) => {
    const sum = e.target.closest('details[data-mtb-collapse] > summary');
    if (sum && desktop.matches) { e.preventDefault(); return; }

    const more = e.target.closest('[data-mtb-loadmore]');
    if (more) {
      e.preventDefault();
      if (more.getAttribute('aria-busy') === 'true') return;
      const grid = document.getElementById(more.dataset.mtbLoadmore);
      if (!grid) { location.href = more.href; return; }
      more.setAttribute('aria-busy', 'true');
      fetch(more.href, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
        .then((html) => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const next = doc.getElementById(grid.id);
          if (!next) throw new Error('grid');
          const added = Array.from(next.children);
          added.forEach((c) => {
            c.classList.remove('scroll-trigger');
            grid.appendChild(c);
          });
          const link = doc.querySelector('[data-mtb-loadmore="' + grid.id + '"]');
          if (link) { more.href = link.href; more.removeAttribute('aria-busy'); }
          else more.closest('.mtb-loadmore')?.remove();
          const firstLink = added[0]?.querySelector('a[href]:not([tabindex="-1"])');
          if (firstLink) firstLink.focus({ preventScroll: true });
        })
        .catch(() => { location.href = more.href; });
      return;
    }

    const copy = e.target.closest('[data-mtb-copy]');
    if (copy) {
      const done = copy.querySelector('.mtb-share__done');
      const say = (t) => { if (done) { done.textContent = t; setTimeout(() => { done.textContent = ''; }, 1800); } };
      const url = copy.dataset.mtbCopy || location.href;
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => say(copy.dataset.mtbCopied || 'Copied'), () => say(url));
      else say(url);
    }
  });

  desktop.addEventListener?.('change', () => syncSidebar(document, false));
  document.addEventListener('shopify:section:load', (e) => init(e.target, true));
  document.addEventListener('shopify:block:select', (e) => {
    const d = e.target.closest?.('details[data-mtb-collapse]') || (e.target.matches?.('details[data-mtb-collapse]') ? e.target : null);
    if (d) d.open = true;
  });

  window.MateriaBlog = { init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(document, true), { once: true });
  else init(document, true);
})();
