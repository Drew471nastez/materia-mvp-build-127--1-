/* Materia Themes. Small shared behaviours for the Custom content, Simple
   product grid and Products with feature tile sections. Each is a custom
   element, so a section the editor draws again starts itself:
   <mt-rail>      a scroll-snap row with arrows, dots and mouse drag
   <mt-compare>   before / after picture with a draggable (and keyboard) divider
   <mt-countdown> counts down to a date
   <mt-video>     loads its video only when asked for (or when scrolled to)
   <mt-buy>       add one variant, or a bundle, to the cart and open the drawer
   <mt-spots>     hotspots on a picture that open a small product card */
(() => {
  if (window.MateriaBlocks) return;
  window.MateriaBlocks = true;
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };

  /* ---------- cart ---------- */
  const addUrl = () => String((window.routes && window.routes.cart_add_url) || '/cart/add').replace(/\.js$/, '') + '.js';
  /* A variant id as the store gives it: a uuid on Storelib, so it is sent as written (Number() made it NaN, sent as null). */
  const toId = v => (/^\d+$/.test(String(v)) ? Number(v) : String(v));
  const findCart = () => document.querySelector('cart-notification') || document.querySelector('cart-drawer');
  const sectionIds = cart => (cart && typeof cart.getSectionsToRender === 'function') ? cart.getSectionsToRender().map(s => s.id || s.section).filter(Boolean) : [];
  async function addItems(items) {
    const cart = findCart(); const ids = sectionIds(cart); const body = { items };
    if (ids.length) { body.sections = ids; body.sections_url = window.location.pathname; }
    const res = await fetch(addUrl(), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(body) });
    let data = null; try { data = await res.json(); } catch (_) {}
    if (!res.ok || (data && data.status && Number(data.status) >= 400)) {
      const reason = res.status === 429 || res.status >= 500 ? '' : (data && (data.description || data.message)) || '';
      throw new Error(reason || (window.cartStrings && window.cartStrings.error) || 'This could not be added. Please try again.');
    }
    let drawn = false;
    if (cart && data && data.sections) ids.forEach(id => {
      const target = document.getElementById(id); const markup = data.sections[id]; if (!target || !markup) return;
      const html = new DOMParser().parseFromString(markup, 'text/html');
      const incoming = html.querySelector('#minicart-form') || html.getElementById(id); if (!incoming) return;
      drawn = true;
      if (!(typeof window.materiaPatchDrawerCart === 'function' && window.materiaPatchDrawerCart(target, incoming))) target.innerHTML = incoming.innerHTML;
    });
    try { cart && cart.cartAction && cart.cartAction(); } catch (_) {}
    if (drawn) cart.classList.remove('is-empty');
    try {
      const c = await (await fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+'cart.js', { headers: { Accept: 'application/json' }, cache: 'no-store' })).json();
      if (c.item_count != null) {
        document.querySelectorAll('.cart-count').forEach(el => { el.innerHTML = el.classList.contains('cart-count-drawer') ? '(' + c.item_count + ')' : (c.item_count > 100 ? '~' : c.item_count); el.classList.remove('hidden'); });
        const total = document.querySelector('header-total-price'); if (total && total.updateTotal) total.updateTotal(c);
        const bar = document.querySelector('free-ship-progress-bar'); if (bar && bar.init) bar.init(c.total_price);
        document.dispatchEvent(new CustomEvent('cart:updated', { detail: { source: 'materia-blocks', cart: c } }));
      }
    } catch (_) {}
    if (cart && typeof cart.open === 'function') cart.open();
    else if (!cart) window.location.href = (window.routes && window.routes.cart_url) || '/cart';
  }

  /* <mt-buy>: [data-variant] (a select or hidden input) or data-items="id,id" on the element; [data-buy] is the button. */
  define('mt-buy', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      const select = this.querySelector('select[data-variant]');
      const price = this.querySelector('[data-buy-price]');
      const btn = this.querySelector('[data-buy]');
      const sync = () => {
        if (!select) return; const o = select.selectedOptions[0]; if (!o) return;
        if (price && o.dataset.price) price.innerHTML = o.dataset.price;
        if (btn) { btn.disabled = o.dataset.available === 'false'; const l = btn.querySelector('[data-buy-label]'); if (l) l.textContent = btn.disabled ? (btn.dataset.soldOut || l.textContent) : (btn.dataset.label || l.textContent); }
      };
      if (select) { select.addEventListener('change', sync); sync(); }
      if (btn) btn.addEventListener('click', async e => {
        e.preventDefault(); if (btn.getAttribute('aria-busy') === 'true') return;
        const msg = this.querySelector('[data-buy-msg]'); if (msg) msg.textContent = '';
        let items = [];
        if (this.dataset.items) items = this.dataset.items.split(',').filter(Boolean).map(id => ({ id: toId(id), quantity: 1 }));
        else { const v = this.querySelector('[data-variant]'); if (v && v.value) items = [{ id: toId(v.value), quantity: 1 }]; }
        if (!items.length) return;
        btn.setAttribute('aria-busy', 'true'); btn.classList.add('loading');
        try { await addItems(items); } catch (err) { if (msg) msg.textContent = err.message; }
        finally { btn.removeAttribute('aria-busy'); btn.classList.remove('loading'); }
      });
    }
  });

  /* ---------- <mt-rail> ---------- */
  define('mt-rail', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      // One switch for every listener this rail adds (window ones included): a rail the editor removes stops listening.
      const ac = this._ac = new AbortController(); const sig = { signal: ac.signal };
      const track = this.track = this.querySelector('[data-rail-track]'); if (!track) return;
      this.prev = this.querySelector('[data-rail-prev]'); this.next = this.querySelector('[data-rail-next]'); this.dots = this.querySelector('[data-rail-dots]');
      const rtl = () => getComputedStyle(track).direction === 'rtl';
      const page = dir => { track.scrollBy({ left: dir * (rtl() ? -1 : 1) * Math.max(120, track.clientWidth * 0.85), behavior: reduce() ? 'auto' : 'smooth' }); };
      this.prev && this.prev.addEventListener('click', () => page(-1), sig);
      this.next && this.next.addEventListener('click', () => page(1), sig);
      let frame = 0; const update = () => { frame = 0; this.update(); };
      const ask = () => { if (!frame) frame = requestAnimationFrame(update); };
      track.addEventListener('scroll', ask, { passive: true, signal: ac.signal });
      if ('ResizeObserver' in window) { this._ro = new ResizeObserver(ask); this._ro.observe(track); }
      // Mouse drag (touch scrolls natively). The row follows the pointer 1:1 with snapping off; on release it
      // glides on with the throw's speed and eases onto the nearest card, then snapping is switched back on
      // exactly at that card, so nothing jumps.
      let x0 = null, s0 = 0, moved = 0, pid = null, samples = [], glide = 0;
      const stopGlide = () => { if (glide) { cancelAnimationFrame(glide); glide = 0; } };
      // from: where the row is now; v: pointer speed (px/ms, + = pointer moving right); start: where the drag began.
      const snapTo = (fromRaw, vRaw, startRaw) => {
        const max = track.scrollWidth - track.clientWidth;
        if (max <= 0) { track.classList.remove('is-dragging'); return; }
        // Worked out in "logical" positions (0 at the row's start, growing towards its end) so right-to-left
        // rows, whose scrollLeft runs from 0 down to -max, glide and snap the same way.
        const r = rtl(); const sg = r ? -1 : 1;
        const from = fromRaw * sg, start = startRaw * sg, v = vRaw * sg;
        const cs = getComputedStyle(track);
        const pad = parseFloat(r ? cs.scrollPaddingRight : cs.scrollPaddingLeft) || 0;
        const tb = track.getBoundingClientRect();
        const at = c => { const b = c.getBoundingClientRect(); return r ? tb.right - b.right - pad : b.left - tb.left - pad; };
        // Card stops, plus the very end of the row.
        const stops = [...new Set([...track.children].map(c => Math.round(Math.min(max, Math.max(0, from + at(c))))).concat(max))].sort((a, b) => a - b);
        // A throw carries on and slows down: distance = v² / (2 × deceleration), capped at about two row widths.
        const decel = 0.003;
        const carry = Math.sign(v) * Math.min(track.clientWidth * 2, (v * v) / (2 * decel));
        const aim = from - carry;
        let best = stops.reduce((a, b) => (Math.abs(b - aim) < Math.abs(a - aim) ? b : a), stops[0]);
        // Any real drag moves at least one card in its direction, so short drags never spring back.
        const moved = from - start;
        if (Math.abs(moved) >= 8) {
          const here = stops.reduce((a, b) => (Math.abs(b - start) < Math.abs(a - start) ? b : a), stops[0]);
          if (moved > 0 && best <= here) best = stops.find(x => x > here + 1) ?? max;
          if (moved < 0 && best >= here) best = [...stops].reverse().find(x => x < here - 1) ?? 0;
        }
        const dist = best - from;
        if (reduce() || Math.abs(dist) < 1) { track.scrollLeft = best * sg; track.classList.remove('is-dragging'); return; }
        // Starts at the throw's own speed (v is pointer speed, so the row moves at -v) and eases out onto the card.
        const ms = Math.min(750, Math.max(320, Math.sqrt(Math.abs(dist)) * 28));
        const k = Math.max(0, Math.min(3, (-v * ms) / dist || 0));
        const t0 = performance.now();
        const ease = t => k * (t - 2 * t * t + t * t * t) + (3 * t * t - 2 * t * t * t);
        const step = now => {
          const t = Math.min(1, (now - t0) / ms);
          track.scrollLeft = (from + dist * ease(t)) * sg;
          if (t < 1) { glide = requestAnimationFrame(step); return; }
          glide = 0; track.scrollLeft = best * sg; track.classList.remove('is-dragging');
        };
        glide = requestAnimationFrame(step);
      };
      track.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.button || !this.hasAttribute('data-scrolls')) return;
        stopGlide(); x0 = e.clientX; s0 = track.scrollLeft; moved = 0; pid = e.pointerId; samples = [[e.timeStamp, e.clientX]];
      }, sig);
      track.addEventListener('pointermove', e => {
        if (x0 == null || e.pointerId !== pid) return; const dx = e.clientX - x0;
        if (!moved && Math.abs(dx) < 3) return;
        if (!moved) { track.classList.add('is-dragging'); try { track.setPointerCapture(pid); } catch (err) {} }
        moved = dx || 0.01; track.scrollLeft = s0 - dx;
        samples.push([e.timeStamp, e.clientX]); if (samples.length > 6) samples.shift();
      }, sig);
      const end = e => {
        if (x0 == null || (e && e.pointerId !== pid)) return; x0 = null;
        try { track.releasePointerCapture(pid); } catch (err) {}
        if (!moved) return;
        // speed of the last ~100ms of the throw, in px per ms (positive = pointer moving right)
        const now = e ? e.timeStamp : performance.now();
        const recent = samples.filter(sm => now - sm[0] < 100);
        const first = recent[0] || samples[0], last = samples[samples.length - 1];
        const v = last && first && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
        snapTo(track.scrollLeft, Math.max(-4, Math.min(4, v)), s0);
        const stop = ev => { ev.preventDefault(); ev.stopPropagation(); }; track.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => track.removeEventListener('click', stop, true), 60);
      };
      track.addEventListener('pointerup', end, sig); track.addEventListener('pointercancel', end, sig); track.addEventListener('lostpointercapture', e => { if (x0 != null) end(e); }, sig);
      track.addEventListener('wheel', stopGlide, { passive: true, signal: ac.signal });
      track.addEventListener('touchstart', stopGlide, { passive: true, signal: ac.signal });
      track.addEventListener('dragstart', e => { if (this.hasAttribute('data-scrolls')) e.preventDefault(); }, sig);
      this.update();
    }
    disconnectedCallback() { this._ro && this._ro.disconnect(); this._ac && this._ac.abort(); this._navGo = null; this._on = false; }
    update() {
      const t = this.track; if (!t) return;
      const max = t.scrollWidth - t.clientWidth; const scrolls = max > 4;
      this.toggleAttribute('data-scrolls', scrolls);
      // A row that scrolls sideways can be reached with Tab and moved with the arrow keys when its cards hold no link
      // or button of their own (WCAG 2.1.1); a row that fits, or one the theme already made focusable, is left alone.
      if (scrolls && !t.hasAttribute('tabindex') && !t.querySelector('a[href],button,input,select,textarea,[tabindex]')) { t.tabIndex = 0; t._mtTab = true; } else if (!scrolls && t._mtTab) { t.removeAttribute('tabindex'); t._mtTab = false; }
      const pos = Math.abs(t.scrollLeft);
      if (this.prev) this.prev.disabled = pos < 4;
      if (this.next) this.next.disabled = pos > max - 4;
      if (!this.dots) return;
      const pages = scrolls ? Math.min(12, Math.ceil(t.scrollWidth / t.clientWidth - 0.05)) : 0;
      if (this.dots.tagName === 'NAV-DOTS') {
        // The theme's shared dots (snippets/nav-dots): set its state; it says which page was asked for.
        if (!this._navGo) this.dots.addEventListener('nav-dots:go', this._navGo = e => { const dir = getComputedStyle(t).direction === 'rtl' ? -1 : 1; const m = t.scrollWidth - t.clientWidth; const n = +this.dots.dataset.count || 0; t.scrollTo({ left: dir * (n < 2 ? 0 : (m * e.detail.index) / (n - 1)), behavior: reduce() ? 'auto' : 'smooth' }); });
        this.dots.dataset.count = String(pages);
        this.dots.dataset.index = String(pages < 2 ? 0 : Math.round((pos / max) * (pages - 1)));
        return;
      }
      if (this.dots.childElementCount !== pages) {
        this.dots.innerHTML = '';
        for (let i = 0; i < pages; i++) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'mt-rail__dot';
          b.setAttribute('aria-label', (this.dataset.dotLabel || (window.mtUiStrings||{}).go_to_slide || 'Go to slide') + ' ' + (i + 1));
          b.addEventListener('click', () => { const dir = getComputedStyle(t).direction === 'rtl' ? -1 : 1; t.scrollTo({ left: dir * (pages < 2 ? 0 : (max * i) / (pages - 1)), behavior: reduce() ? 'auto' : 'smooth' }); });
          this.dots.appendChild(b);
        }
      }
      const on = pages < 2 ? 0 : Math.round((pos / max) * (pages - 1));
      [...this.dots.children].forEach((d, i) => { d.classList.toggle('is-on', i === on); if (i === on) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    }
  });

  /* ---------- <mt-compare> ---------- */
  define('mt-compare', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      const range = this.querySelector('input[type="range"]'); if (!range) return;
      const set = () => this.style.setProperty('--pos', range.value + '%');
      range.addEventListener('input', set); set();
    }
  });

  /* ---------- <mt-countdown data-end="2027-01-01T00:00:00"> ---------- */
  define('mt-countdown', class extends HTMLElement {
    connectedCallback() {
      clearInterval(this._t);
      const end = Date.parse(this.dataset.end || ''); if (isNaN(end)) return;
      const cell = k => this.querySelector('[data-cd="' + k + '"]');
      const pad = n => String(n).padStart(2, '0');
      const tick = () => {
        let s = Math.max(0, Math.floor((end - Date.now()) / 1000));
        const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
        [['d', d], ['h', h], ['m', m], ['s', s]].forEach(([k, v]) => { const el = cell(k); if (el && el.textContent !== pad(v)) el.textContent = pad(v); });
        if (end <= Date.now()) { clearInterval(this._t); this.setAttribute('data-ended', ''); const done = this.querySelector('[data-cd-done]'); if (done) done.hidden = false; if (this.dataset.hideEnded === 'true') { const g = this.querySelector('[data-cd-grid]'); if (g) g.hidden = true; } }
      };
      tick(); this._t = setInterval(tick, 1000);
    }
    disconnectedCallback() { clearInterval(this._t); }
  });

  /* ---------- <mt-video> ---------- */
  define('mt-video', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      const btn = this.querySelector('[data-video-play]');
      const load = auto => {
        if (this._loaded) return; this._loaded = true;
        const tpl = this.querySelector('template'); if (!tpl) return;
        const frame = this.querySelector('[data-video-frame]') || this;
        frame.appendChild(tpl.content.cloneNode(true));
        this.setAttribute('data-playing', '');
        const v = frame.querySelector('video');
        if (v) { if (auto) v.muted = true; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
      };
      if (btn) btn.addEventListener('click', () => load(false));
      if (this.dataset.autoplay === 'true' && !reduce() && 'IntersectionObserver' in window) {
        const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); load(true); } }, { rootMargin: '100px 0px' });
        io.observe(this);
      }
    }
  });

  /* ---------- <mt-spots> ---------- */
  define('mt-spots', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      const spots = [...this.querySelectorAll('[data-spot]')];
      const close = except => spots.forEach(s => { if (s !== except) { s.setAttribute('aria-expanded', 'false'); s.parentNode.classList.remove('is-open'); } });
      spots.forEach(s => s.addEventListener('click', e => {
        e.stopPropagation(); const open = s.getAttribute('aria-expanded') !== 'true';
        close(s); s.setAttribute('aria-expanded', String(open)); s.parentNode.classList.toggle('is-open', open);
      }));
      this.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
      document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('.mt-spots__card')) close(); });
    }
  });
})();
