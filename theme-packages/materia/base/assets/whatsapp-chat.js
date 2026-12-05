/* Materia Themes. WhatsApp chat button (sections/whatsapp-chat).
   Shows the button after a delay or scroll, opens and closes the greeting card, and lifts the
   button over whatever sits at the bottom of the screen: the phone navigation bar, the sticky
   Add to cart, an open cookie banner, and a Back to top button on the same side. */
(() => {
  if (window.MateriaWhatsApp) return;
  window.MateriaWhatsApp = true;
  const editor = () => !!(window.Shopify && window.Shopify.designMode);
  const SEEN = 'materia:wac:seen';
  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  };
  const roots = () => document.querySelectorAll('[data-wac]');

  // The theme editor's canvas is a sandboxed frame. A new tab opened from it inherits the sandbox, and
  // WhatsApp then answers "api.whatsapp.com is blocked / refused to connect". So inside the editor (or any
  // frame) the chat is not opened: a short note explains it and offers the link to copy. On the storefront
  // and the theme preview the plain link opens WhatsApp in a new tab, with no script in the way.
  function framed() { try { return window.top !== window.self; } catch (e) { return true; } }
  function note(root, url) {
    if (!root) return;
    let box = root.querySelector('.wac__note');
    if (!box) {
      box = document.createElement('div');
      box.className = 'wac__note';
      box.setAttribute('role', 'status');
      const p = document.createElement('p');
      p.textContent = 'WhatsApp opens on your live store and preview link. The theme editor blocks it.';
      const row = document.createElement('div');
      row.className = 'wac__note-row';
      const input = document.createElement('input');
      input.readOnly = true;
      input.setAttribute('aria-label', 'WhatsApp link');
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Copy link';
      copy.addEventListener('click', (ev) => {
        ev.stopPropagation();
        input.select();
        const done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy link'; }, 1400); };
        try { navigator.clipboard.writeText(input.value).then(done, () => { document.execCommand('copy'); done(); }); }
        catch (err) { try { document.execCommand('copy'); done(); } catch (e2) {} }
      });
      row.append(input, copy);
      box.append(p, row);
      (root.querySelector('[data-wac-card]') || root).appendChild(box);
    }
    box.querySelector('input').value = url;
    box.hidden = false;
  }
  // WhatsApp Web on computers, when chosen: swap the link itself, so a normal click still opens it.
  function useWeb(root) {
    const web = root.getAttribute('data-wac-web');
    if (!web || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    root.querySelectorAll('[data-wac-go], a[data-wac-btn]').forEach((a) => a.setAttribute('href', web));
  }

  function reveal(root) {
    if (!root.hasAttribute('data-wait')) return;
    const delay = (parseInt(root.dataset.delay, 10) || 0) * 1000;
    const pct = parseInt(root.dataset.scroll, 10) || 0;
    let done = false, timer = 0;
    const show = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      root.removeAttribute('data-wait');
      queue();
    };
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      if (max <= 0 || (scrollY / max) * 100 >= pct) show();
    };
    if (pct > 0) { window.addEventListener('scroll', onScroll, { passive: true }); onScroll(); }
    if (delay > 0 || pct === 0) timer = setTimeout(show, delay);
  }

  function setOpen(root, open, focus) {
    const card = root.querySelector('[data-wac-card]');
    const btn = root.querySelector('[data-wac-btn]');
    if (!card || !btn) return;
    if (open) {
      card.hidden = false;
      // let the hidden → shown change paint before the transition starts
      requestAnimationFrame(() => root.setAttribute('data-open', ''));
      btn.setAttribute('aria-expanded', 'true');
      const dot = root.querySelector('[data-wac-dot]');
      if (dot) { dot.setAttribute('data-seen', ''); if (!editor()) store.set(SEEN, '1'); }
      if (focus) setTimeout(() => { const go = card.querySelector('[data-wac-go]'); if (go) go.focus({ preventScroll: true }); }, 60);
    } else {
      root.removeAttribute('data-open');
      btn.setAttribute('aria-expanded', 'false');
      setTimeout(() => { if (!root.hasAttribute('data-open')) card.hidden = true; }, 320);
      if (focus) btn.focus({ preventScroll: true });
    }
  }

  // ---- lift over bottom bars ----
  const BARS = 'sticky-add-cart.show-sticky-cart, mobile-navigation-bar, .mobile-navigation-bar, cookie-consent[data-open] [data-consent-panel]';
  const SIDE_BUTTONS = '.buttontoppro .is-visible, back-to-top.is-visible, back-to-top[data-visible]';
  let frame = 0;
  let chase = 0;
  function measure() {
    frame = 0;
    let moving = false;
    const h = innerHeight;
    roots().forEach((root) => {
      const btn = root.querySelector('[data-wac-btn]');
      if (!btn || !root.getClientRects().length) return;
      const cs = getComputedStyle(root);
      const baseBottom = parseFloat(cs.bottom) || 0;
      let need = 0;
      document.querySelectorAll(BARS).forEach((el) => {
        if (!el.getClientRects().length) return;
        const st = getComputedStyle(el);
        if (st.visibility === 'hidden' || st.display === 'none' || +st.opacity === 0) return;
        const r = el.getBoundingClientRect();
        if (r.height && r.top > h * 0.35 && r.bottom > h * 0.6 && r.top < h) need = Math.max(need, h - r.top + 10);
      });
      // A Back to top button in the same corner: stack above it.
      const mine = btn.getBoundingClientRect();
      const left = root.getBoundingClientRect().left, right = root.getBoundingClientRect().right;
      document.querySelectorAll(SIDE_BUTTONS).forEach((el) => {
        if (root.contains(el)) return;
        const r = el.getBoundingClientRect();
        if (!r.width || r.top < h * 0.5) return;
        const overlapX = r.left < right && r.right > left;
        if (overlapX) need = Math.max(need, h - r.top + 10);
      });
      // A recent-sales toast that is showing under this button (it spans the
      // whole width on phones): sit above it instead of on its close button.
      document.querySelectorAll('[data-fo-state="shown"]').forEach((el) => {
        if (root.contains(el)) return;
        const st = getComputedStyle(el);
        if (st.visibility === 'hidden' || st.display === 'none') return;
        const r = el.getBoundingClientRect();
        if (!r.width || r.top < h * 0.4 || r.top >= h) return;
        if (r.left < right && r.right > left) need = Math.max(need, h - r.top + 10);
      });
      void mine;
      const lift = Math.max(0, Math.round(need - baseBottom));
      const now = root.style.getPropertyValue('--wac-lift');
      const next = lift ? lift + 'px' : '';
      if (now !== next) { if (next) root.style.setProperty('--wac-lift', next); else root.style.removeProperty('--wac-lift'); }
      // Something under the button is still sliding (a toast coming in or
      // lifting over Back to top): follow it frame by frame until it settles.
      if (root._wacNeed !== need) { root._wacNeed = need; moving = true; }
    });
    if (moving && ++chase < 90) queue(); else chase = 0;
  }
  function queue() { if (!frame) frame = requestAnimationFrame(measure); }
  let settle = 0;
  window.addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(queue, 140); }, { passive: true });
  window.addEventListener('resize', queue, { passive: true });
  document.addEventListener('materia:bottom-inset', queueSoon);
  document.addEventListener('materia:float-moved', queueSoon);
  document.addEventListener('materia:consent', () => setTimeout(queue, 450));
  // A toast or bar that changes state then slides into place: measure again once it has moved, or the
  // button keeps the old height and sits on the recent-sales toast for about a second.
  let later = 0;
  function queueSoon() { queue(); clearTimeout(later); later = setTimeout(queue, 520); }
  try {
    new MutationObserver(queueSoon).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-open', 'hidden', 'data-visible', 'data-fo-state'] });
  } catch (e) {}
  document.addEventListener('transitionend', (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('[data-fo-state], mobile-navigation-bar, [class*="btt-back"]')) queue();
  }, true);

  // ---- clicks (delegated, so redrawn sections in the editor keep working) ----
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wac-btn]');
    if (btn && btn.tagName === 'BUTTON') {
      const root = btn.closest('[data-wac]');
      setOpen(root, !root.hasAttribute('data-open'), e.detail === 0);
      return;
    }
    const x = e.target.closest('[data-wac-close]');
    if (x) { setOpen(x.closest('[data-wac]'), false, true); return; }
    const go = e.target.closest('[data-wac-go], a[data-wac-btn]');
    if (go) {
      const root = go.closest('[data-wac]');
      const dot = root && root.querySelector('[data-wac-dot]');
      if (dot) { dot.setAttribute('data-seen', ''); store.set(SEEN, '1'); }
      if (editor() || framed()) { e.preventDefault(); note(root, go.href); }
      return;
    }
    roots().forEach((root) => { if (root.hasAttribute('data-open') && !root.contains(e.target)) setOpen(root, false, false); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    roots().forEach((root) => { if (root.hasAttribute('data-open')) setOpen(root, false, root.contains(document.activeElement)); });
  });

  function init(scope) {
    (scope || document).querySelectorAll('[data-wac]').forEach((root) => {
      if (root.dataset.wacReady) return;
      root.dataset.wacReady = '1';
      if (store.get(SEEN) && !editor()) { const dot = root.querySelector('[data-wac-dot]'); if (dot) dot.setAttribute('data-seen', ''); }
      useWeb(root);
      reveal(root);
    });
    queue();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init()); else init();
  document.addEventListener('shopify:section:load', (e) => init(e.target));
  document.addEventListener('shopify:section:select', (e) => {
    const root = e.target.querySelector && e.target.querySelector('[data-wac]');
    if (root) { root.removeAttribute('data-wait'); setOpen(root, true, false); }
  });
  document.addEventListener('shopify:section:deselect', (e) => {
    const root = e.target.querySelector && e.target.querySelector('[data-wac]');
    if (root) setOpen(root, false, false);
  });
})();
