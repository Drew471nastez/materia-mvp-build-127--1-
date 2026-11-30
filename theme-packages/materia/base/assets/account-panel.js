/* Materia Themes. Account panel (snippets/account-panel.liquid). Any element with
   [data-account-panel-open] (the header account icon, the bottom bar's account item) opens it when
   the panel is on the page; otherwise those links simply go to the account page. Desktop: a card
   under the icon. Phones: a bottom sheet (drag the handle down or tap outside to close). */
(() => {
  if (window.MateriaAccountPanel) return;
  const PHONE = window.matchMedia('(max-width: 749.98px)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const panel = () => document.getElementById('AccountPanel');
  let opener = null, closeTimer = 0;

  function place(p, trigger) {
    const card = p.querySelector('[data-ap-card]');
    if (PHONE.matches || !trigger) { card.style.removeProperty('--ap-top'); card.style.removeProperty('--ap-right'); return; }
    const r = trigger.getBoundingClientRect();
    card.style.setProperty('--ap-top', Math.round(r.bottom + 8) + 'px');
    card.style.setProperty('--ap-right', Math.max(16, Math.round(window.innerWidth - r.right - 4)) + 'px');
  }
  function lock(on) {
    if (!PHONE.matches) return;
    document.documentElement.style.overflow = on ? 'hidden' : '';
  }
  function open(trigger) {
    let p = panel(); if (!p) return false;
    // Portal to <body> so a sticky (transformed) header never clips or offsets it.
    if (p.parentElement !== document.body) {
      document.querySelectorAll('body > account-panel#AccountPanel').forEach(old => { if (old !== p) old.remove(); });
      document.body.appendChild(p);
    }
    clearTimeout(closeTimer); p.classList.remove('is-closing');
    opener = trigger || document.activeElement;
    place(p, trigger);
    p.hidden = false;
    void p.offsetWidth;
    p.classList.add('is-open');
    lock(true);
    document.querySelectorAll('[data-account-panel-open]').forEach(t => t.setAttribute('aria-expanded', 'true'));
    const first = p.querySelector('.ap__signin, .ap__tile');
    (first || p.querySelector('[data-ap-card]')).focus({ preventScroll: true });
    return true;
  }
  function close(returnFocus = true) {
    const p = panel(); if (!p || p.hidden || p.classList.contains('is-closing')) return;
    p.classList.remove('is-open'); p.classList.add('is-closing');
    p.style.removeProperty('--ap-drag'); p.querySelector('[data-ap-card]').style.removeProperty('--ap-drag');
    lock(false);
    document.querySelectorAll('[data-account-panel-open]').forEach(t => t.setAttribute('aria-expanded', 'false'));
    const done = () => { p.classList.remove('is-closing'); if (!p.classList.contains('is-open')) p.hidden = true; };
    closeTimer = setTimeout(done, reduced.matches ? 0 : 360);
    if (returnFocus && opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-account-panel-open]');
    if (t) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
      const p = panel(); if (!p) return;
      e.preventDefault();
      if (p.classList.contains('is-open')) close(); else open(t);
      return;
    }
    if (e.target.closest && e.target.closest('#AccountPanel [data-ap-close]')) { e.preventDefault(); close(); }
  });
  document.addEventListener('keydown', e => {
    const p = panel(); if (!p || p.hidden || !p.classList.contains('is-open')) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const list = [...p.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null || el === document.activeElement);
    if (!list.length) return;
    const first = list[0], last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || !p.contains(document.activeElement))) { e.preventDefault(); last.focus({ preventScroll: true }); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus({ preventScroll: true }); }
  });
  window.addEventListener('resize', () => { const p = panel(); if (p && p.classList.contains('is-open')) place(p, opener); }, { passive: true });
  // Header scrolls away with the page on desktop: keep the card under the icon or close it.
  window.addEventListener('scroll', () => { const p = panel(); if (p && p.classList.contains('is-open') && !PHONE.matches) { const r = opener && opener.getBoundingClientRect(); if (!r || r.bottom < 0) close(false); else place(p, opener); } }, { passive: true });

  // Phones: drag the sheet down by its handle (or anywhere on the card when it isn't scrolled).
  let y0 = null, dy = 0;
  document.addEventListener('pointerdown', e => {
    const p = panel(); if (!p || !p.classList.contains('is-open') || !PHONE.matches) return;
    const card = e.target.closest && e.target.closest('#AccountPanel [data-ap-card]'); if (!card) return;
    if (!e.target.closest('[data-ap-handle]') && card.scrollTop > 0) return;
    if (e.target.closest('a, button, input')) return;
    y0 = e.clientY; dy = 0; p.classList.add('is-dragging');
  });
  document.addEventListener('pointermove', e => {
    if (y0 == null) return; const p = panel(); if (!p) return;
    dy = Math.max(0, e.clientY - y0);
    p.querySelector('[data-ap-card]').style.setProperty('--ap-drag', dy + 'px');
  }, { passive: true });
  const endDrag = () => {
    if (y0 == null) return; y0 = null; const p = panel(); if (!p) return;
    p.classList.remove('is-dragging');
    if (dy > 80) close(); else p.querySelector('[data-ap-card]').style.removeProperty('--ap-drag');
  };
  document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);

  // Theme editor: a redrawn header brings a fresh panel; drop the old one that was moved to <body>.
  document.addEventListener('shopify:section:unload', e => {
    const p = panel(); if (p && e.target && p.dataset.section && e.target.id === 'shopify-section-' + p.dataset.section) { lock(false); p.remove(); }
  });
  document.addEventListener('shopify:section:load', e => {
    const fresh = e.target && e.target.querySelector && e.target.querySelector('account-panel#AccountPanel');
    if (fresh) document.querySelectorAll('body > account-panel#AccountPanel').forEach(old => { if (old !== fresh) old.remove(); });
  });

  window.MateriaAccountPanel = { open, close };
})();
