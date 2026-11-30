/* Materia Themes. Boutique rail (sections/boutique-rail.liquid, styles in section-boutique-rail.css).
   <boutique-rail>: hover turns a garment and swings its hanger (a damped pendulum, rotate only); a press
   opens the focus view, a centred card in a modal <dialog> (focus stays inside; Esc, the × and the
   backdrop close it; ← → and a sideways swipe on the picture step between garments) with the garment's
   pictures, its options (pills, colour swatches or a list), quantity and Add to cart. Add to cart posts
   to /cart/add.js with the cart drawer's sections, redraws the theme's drawer (<cart-notification>),
   updates every .cart-count and opens the drawer, the same way the theme's own forms do.
   Every movement is transform or opacity. */
(() => {
  if (customElements.get('boutique-rail')) return;
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EASE = 'cubic-bezier(.22, 1, .36, 1)';
  const addUrl = () => String(window.routes?.cart_add_url || '/cart/add').replace(/\.js$/, '') + '.js';
  const findCart = () => document.querySelector('cart-notification') || document.querySelector('cart-drawer');
  const sectionIds = cart => (cart && typeof cart.getSectionsToRender === 'function') ? cart.getSectionsToRender().map(s => s.id) : [];
  // A picture fades in once it has loaded (the CSS hides it until then).
  const whenReady = (img, el = img) => {
    if (!img) { el && el.classList.add('is-ready'); return; }
    const done = () => el.classList.add('is-ready');
    if (img.complete && img.naturalWidth) done();
    else { img.addEventListener('load', done, {once: true}); img.addEventListener('error', done, {once: true}); }
  };

  function renderDrawer(cart, data) {
    if (!cart || !data || !data.sections) return;
    sectionIds(cart).forEach(id => {
      const target = document.getElementById(id), markup = data.sections[id];
      if (!target || !markup) return;
      const html = new DOMParser().parseFromString(markup, 'text/html');
      const incoming = html.querySelector('#minicart-form') || html.getElementById(id);
      if (!incoming) return;
      if (!(typeof window.materiaPatchDrawerCart === 'function' && window.materiaPatchDrawerCart(target, incoming))) target.innerHTML = incoming.innerHTML;
    });
    try { cart.cartAction?.(); } catch (_) {}
    cart.classList.remove('is-empty');
  }
  async function refreshCounts() {
    try {
      const cart = await (await fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+'cart.js', {headers: {Accept: 'application/json'}, cache: 'no-store'})).json();
      if (cart.item_count == null) return;
      document.querySelectorAll('.cart-count').forEach(el => {
        el.innerHTML = el.classList.contains('cart-count-drawer') ? `(${cart.item_count})` : (cart.item_count > 100 ? '~' : cart.item_count);
        el.classList.remove('hidden');
      });
      document.querySelector('header-total-price')?.updateTotal?.(cart);
      document.querySelector('free-ship-progress-bar')?.init?.(cart.total_price);
      document.dispatchEvent(new CustomEvent('cart:updated', {detail: {source: 'boutique-rail', cart}}));
    } catch (_) {}
  }
  // Adds the lines and redraws the drawer; the caller decides when the drawer opens.
  async function addItems(items, fallbackError) {
    const cart = findCart(), ids = sectionIds(cart), body = {items};
    if (ids.length) { body.sections = ids; body.sections_url = window.location.pathname; }
    const res = await fetch(addUrl(), {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: JSON.stringify(body)});
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok || (data && data.status && Number(data.status) >= 400)) {
      const reason = res.status === 429 || res.status >= 500 ? '' : (data && (data.description || data.message)) || '';
      throw new Error(reason || window.cartStrings?.error || fallbackError);
    }
    renderDrawer(cart, data);
    await refreshCounts();
    if (typeof window.publish === 'function' && window.PUB_SUB_EVENTS) { try { window.publish(window.PUB_SUB_EVENTS.cartUpdate, {source: 'boutique-rail', cartData: data}); } catch (_) {} }
    return cart;
  }
  function openCart(cart) {
    if (cart && typeof cart.open === 'function') cart.open();
    else if (!cart) window.location.href = window.routes?.cart_url || '/cart';
  }

  class BoutiqueRail extends HTMLElement {
    connectedCallback() {
      // Moved in the page (not redrawn): its garments are wired already; only the observers restart.
      if (this._ready) { if (this.ro) this.tracks.forEach(t => this.ro.observe(t)); if (this.io && !this._seen) this.io.observe(this); return; }
      this._ready = true;
      this.tracks = [...this.querySelectorAll('[data-track]')];
      this.nameEl = this.querySelector('[data-name]');
      this.dots = this.querySelector('[data-dots]');
      this.button = this.querySelector('[data-button]');
      this.querySelectorAll('.brail__pic').forEach(pic => whenReady(pic.querySelector('.brail__side') || pic.querySelector('img'), pic));
      const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
      this.tracks.forEach(track => {
        const items = [...track.querySelectorAll('.brail__item')];
        track._items = items;
        items.forEach((li, i) => {
          const btn = li.querySelector('.brail__g'), data = li.querySelector('[data-g-data]');
          try { li._data = data ? JSON.parse(data.textContent) : null; } catch (_) { li._data = null; }
          btn.addEventListener('pointerenter', () => { if (fine.matches) this.hot(li, this._vx || 1); });
          btn.addEventListener('pointerdown', () => this.preload(li));
          btn.addEventListener('focus', () => this.hot(li));
          btn.addEventListener('click', () => this.open(i, btn));
        });
        track.addEventListener('pointermove', e => { if (this._lx != null) { const v = e.clientX - this._lx; if (v) this._vx = v; } this._lx = e.clientX; }, {passive: true});
        track.addEventListener('pointerleave', () => { this._lx = null; this.hot(null); });
        track.addEventListener('focusout', e => { if (!track.contains(e.relatedTarget)) this.hot(null); });
        track.addEventListener('scroll', () => this.queueSync(), {passive: true});
      });
      if ('ResizeObserver' in window) { this.ro = new ResizeObserver(() => this.queueSync()); this.tracks.forEach(t => this.ro.observe(t)); }
      this.setTrack(this.tracks.find(t => !t.hidden) || this.tracks[0]);
      const step = () => this.track.clientWidth * 0.7;
      this.querySelector('[data-prev]')?.addEventListener('click', () => this.track.scrollBy({left: -step(), behavior: calm() ? 'auto' : 'smooth'}));
      this.querySelector('[data-next]')?.addEventListener('click', () => this.track.scrollBy({left: step(), behavior: calm() ? 'auto' : 'smooth'}));
      this.tabs = [...this.querySelectorAll('[data-tab]')];
      this.tabs.forEach(tab => tab.addEventListener('click', () => this.switchTo(tab)));
      // Drop onto the rail when it comes into view (at once when the editor redraws it, or with reduced motion).
      if (this.track && this.track.hasAttribute('data-drop')) {
        const show = () => { this._seen = true; this.tracks.forEach(t => { if (!t.hidden) t.classList.add('is-in'); }); };
        if (this.closest('[data-mt-redrawn]') || calm() || !('IntersectionObserver' in window)) show();
        else { this.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { show(); this.io.disconnect(); } }, {threshold: 0.2}); this.io.observe(this); }
      } else this._seen = true;
      this.setupFocus();
      // The editor: selecting a Garment block opens the tab it hangs on, brings it into view and turns it to face you.
      this.addEventListener('shopify:block:select', e => {
        const li = e.target.closest && e.target.closest('.brail__item'); if (!li) return;
        if (this.dialog?.open) this.close();
        const track = li.closest('[data-track]');
        if (track && track !== this.track) { const tab = this.tabs.find(b => b.dataset.tab === track.dataset.track); if (tab) this.switchTo(tab, true); }
        this.tracks.forEach(t => t.classList.add('is-in')); this._seen = true;
        this.querySelectorAll('.is-picked').forEach(x => x.classList.remove('is-picked'));
        li.classList.add('is-picked');
        const t = this.track, r = li.getBoundingClientRect(), tr = t.getBoundingClientRect();
        t.scrollBy({left: (r.left + r.width / 2) - (tr.left + tr.width / 2), behavior: calm() ? 'auto' : 'smooth'});
        this.push(li, 0.8);
      });
      this.addEventListener('shopify:block:deselect', e => { e.target.closest?.('.brail__item')?.classList.remove('is-picked'); });
    }
    disconnectedCallback() {
      this.io?.disconnect(); this.ro?.disconnect();
      cancelAnimationFrame(this._swRaf); cancelAnimationFrame(this._raf); this._swRaf = this._raf = 0;
      if (this.dialog?.open) { try { this.dialog.close(); } catch (_) {} }
      document.documentElement.classList.remove('brail-lock');
    }
    setTrack(track) {
      this.track = track; this.items = track ? track._items : [];
      this._dot = null;
      if (this.dots) this.dots.innerHTML = this.items.length > 1 ? this.items.map(() => '<span class="brail__dot"></span>').join('') : '';
      this.queueSync();
    }
    queueSync() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.sync(); }); }
    sync() {
      const t = this.track; if (!t || t.hidden) return;
      // Measured with no garment turned, so a hover never shows or hides the arrows.
      const max = t.scrollWidth - t.clientWidth;
      if (!this._hot) this.toggleAttribute('data-overflow', max > 4);
      const prev = this.querySelector('[data-prev]'), next = this.querySelector('[data-next]');
      if (prev) prev.disabled = t.scrollLeft < 4;
      if (next) next.disabled = t.scrollLeft > max - 4;
      if (this.dots && this.dots.children.length) {
        const idx = max > 0 ? Math.round((t.scrollLeft / max) * (this.items.length - 1)) : 0;
        if (idx !== this._dot) { this._dot = idx; [...this.dots.children].forEach((d, k) => d.classList.toggle('is-on', k === idx)); }
      }
    }
    // Another collection: the garments lift off, the new ones drop on, the background cross-fades.
    switchTo(tab, instant) {
      const next = this.tracks.find(t => t.dataset.track === tab.dataset.tab);
      if (!next || next === this.track) return;
      this.tabs.forEach(b => b.setAttribute('aria-pressed', String(b === tab)));
      const own = this.querySelector('[data-bg="' + tab.dataset.tab + '"]');
      this.querySelectorAll('[data-bg]').forEach(bg => bg.classList.toggle('is-on', own ? bg === own : bg.dataset.bg === '0'));
      if (this.button && this.button.hasAttribute('data-follow-tab') && tab.dataset.url) this.button.href = tab.dataset.url;
      this.hot(null);
      const prev = this.track, token = (this._switch = (this._switch || 0) + 1);
      const enter = () => {
        if (token !== this._switch) return;
        prev.hidden = true; prev.classList.remove('is-leaving');
        next.hidden = false; next.scrollLeft = 0; this.setTrack(next);
        if (next.hasAttribute('data-drop') && this._seen && !instant && !calm()) { next.classList.remove('is-in'); void next.offsetWidth; next.classList.add('is-in'); }
        else next.classList.add('is-in');
      };
      if (instant || calm()) return enter();
      prev.classList.add('is-leaving');
      setTimeout(enter, 300);
    }
    hot(li, vx = 1) {
      if (this._hot === li) return;
      const dir = vx < 0 ? -1 : 1, speed = Math.min(1.25, Math.max(0.6, Math.abs(vx) / 12));
      if (this._hot) { this._hot.classList.remove('is-hot'); this.push(this._hot, 0.35 * dir); }
      this._hot = li;
      this.track?.classList.toggle('has-hot', !!li);
      if (li) {
        li.classList.add('is-hot');
        this.push(li, speed * dir);
        this.push(li.previousElementSibling, -0.3); this.push(li.nextElementSibling, 0.3);
        this.preload(li);
      }
      // The name takes the caption's place in the same cell, on one line: nothing under the rail moves.
      if (!this.nameEl) return;
      const d = li && li._data, title = li ? ((d && d.title) || li.dataset.title || '') : '';
      if (title) {
        this.nameEl.textContent = title;
        const price = (d && d.price) || li.dataset.price;
        if (price) { const sm = document.createElement('small'); sm.textContent = price; this.nameEl.appendChild(sm); }
        this.classList.add('is-naming');
      } else this.classList.remove('is-naming');
    }
    // The focus view's first picture, fetched as soon as a garment is pointed at or pressed.
    preload(li) {
      const d = li && li._data; if (!d || li._pre) return;
      const src = (d.images && d.images[0]) || d.front;
      if (!src) { li._pre = []; return; }
      const im = Object.assign(new Image(), {decoding: 'async', src});
      // Decoded ahead as well as fetched, so it can be shown in the very frame the view opens.
      if (im.decode) im.decode().catch(() => {});
      li._pre = [im];
    }
    // Damped pendulum: a gentle push, then smaller and smaller swings until it hangs still.
    push(li, kick) {
      const g = li && li.querySelector && li.querySelector('.brail__g'); if (!g) return;
      if (this._swing == null) this._swing = calm() ? 0 : parseFloat(getComputedStyle(this).getPropertyValue('--swing')) || 0;
      if (!this._swing) return;
      const s = g._sw || (g._sw = {a: 0, v: 0});
      s.v -= kick * this._swing * 6.6;
      g.classList.add('is-swinging');
      (this._sw || (this._sw = new Set())).add(g);
      if (!this._swRaf) { this._swT = performance.now(); this._swRaf = requestAnimationFrame(t => this.swingTick(t)); }
    }
    swingTick(t) {
      const dt = Math.min(0.033, Math.max(0, (t - this._swT) / 1000)), lim = this._swing * 1.8; this._swT = t;
      this._sw.forEach(g => {
        const s = g._sw; s.v += (-44 * s.a - 2.6 * s.v) * dt; s.a = Math.max(-lim, Math.min(lim, s.a + s.v * dt));
        if (Math.abs(s.a) < 0.02 && Math.abs(s.v) < 0.08) { s.a = s.v = 0; g.style.rotate = ''; g.classList.remove('is-swinging'); this._sw.delete(g); }
        else g.style.rotate = s.a.toFixed(3) + 'deg';
      });
      this._swRaf = this._sw.size ? requestAnimationFrame(n => this.swingTick(n)) : 0;
    }

    /* ---------- Focus view ---------- */
    setupFocus() {
      const d = this.querySelector('[data-focus-dialog]'); this.dialog = d; if (!d) return;
      this.f = n => d.querySelector('[data-f-' + n + ']');
      this.card = this.f('card');
      this.f('close').addEventListener('click', () => this.close());
      this.f('prev').addEventListener('click', () => this.step(-1));
      this.f('next').addEventListener('click', () => this.step(1));
      d.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
      // A press on the backdrop (outside the card) closes it.
      this.f('wrap').addEventListener('click', e => { if (e.target === e.currentTarget) this.close(); });
      d.addEventListener('keydown', e => {
        // Tab stays inside, and the page's own focus traps (a popup underneath) never take it.
        if (e.key === 'Tab') { e.stopPropagation(); return this.trap(e); }
        // Esc is handled here, before the page's own Esc handlers (which may stop the dialog's cancel).
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); return; }
        if (e.target.closest('input, select, [data-f-slides]')) return;
        if (e.key === 'ArrowLeft') this.step(-1);
        if (e.key === 'ArrowRight') this.step(1);
      });
      this.f('atc').addEventListener('click', () => this.add());
      // The pictures: a native scroll-snap row (a swipe follows the finger and glides with its own momentum).
      const sl = this.f('slides');
      this.slideAt = () => (sl.clientWidth ? Math.round(sl.scrollLeft / sl.clientWidth) : 0);
      this.goSlide = (k, smooth = true) => { const n = sl.children.length; k = Math.max(0, Math.min(n - 1, k)); sl.scrollTo({left: k * sl.clientWidth, behavior: smooth && !calm() ? 'smooth' : 'auto'}); };
      let sraf = 0;
      sl.addEventListener('scroll', () => { if (!sraf) sraf = requestAnimationFrame(() => { sraf = 0; this.paintSlides(); }); }, {passive: true});
      this.f('iprev').addEventListener('click', () => this.goSlide(this.slideAt() - 1));
      this.f('inext').addEventListener('click', () => this.goSlide(this.slideAt() + 1));
      this.f('dots').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) this.goSlide(+b.dataset.k); });
      sl.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); this.goSlide(this.slideAt() + (e.key === 'ArrowRight' ? 1 : -1)); } });
      // A sideways swipe on the picture past its first or last photo steps to the previous or next garment.
      const media = this.f('media');
      let x0 = null, y0 = 0, k0 = 0;
      media.addEventListener('touchstart', e => { if (e.touches.length !== 1) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; k0 = this.slideAt(); }, {passive: true});
      media.addEventListener('touchend', e => {
        if (x0 == null) return;
        const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0, n = sl.children.length; x0 = null;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        if (dx < 0 && k0 === n - 1 && this.slideAt() === n - 1) this.step(1);
        else if (dx > 0 && k0 === 0 && this.slideAt() === 0) this.step(-1);
      }, {passive: true});
      media.addEventListener('touchcancel', () => { x0 = null; }, {passive: true});
      // Quantity: the theme's <quantity-input>; if its script is not on the page, the buttons still count.
      const qty = this.f('qty');
      if (qty) qty.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b || customElements.get('quantity-input')) return;
        const inp = qty.querySelector('input');
        inp.value = String(Math.max(1, (parseInt(inp.value, 10) || 1) + (b.name === 'plus' ? 1 : -1)));
      });
    }
    // Focus stays in the view: Tab from the last control goes to the first, and back.
    trap(e) {
      const list = [...this.dialog.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter(el => !el.disabled && !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || !this.dialog.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !this.dialog.contains(at))) { e.preventDefault(); first.focus(); }
    }
    // Only garments that are products open in the focus view; samples are skipped.
    shoppable() { return this.items.map((li, i) => li._data ? i : -1).filter(i => i > -1); }
    step(dir) {
      if (!this.dialog || !this.dialog.open || this.dialog.classList.contains('is-closing')) return;
      const list = this.shoppable(); if (list.length < 2) return;
      this.show(list[(list.indexOf(this.index) + dir + list.length) % list.length], dir);
    }
    open(i, from) {
      const li = this.items[i], data = li && li._data;
      if (!data) return;
      if (!this.dialog || this.dataset.focus === 'false') { window.location.href = data.url; return; }
      // Pressed again while the view is closing: the close finishes at once and this garment opens.
      if (this.dialog.classList.contains('is-closing') && this._endClose) this._endClose();
      if (this.dialog.open) return;
      this.from = from;
      this.index = null; this.show(i, 0);
      this.dialog.classList.remove('is-closing');
      // While the card moves in, nothing inside it runs a transition of its own (see the CSS).
      this.dialog.classList.add('is-opening');
      // The page keeps its place: the scroll bar's room is kept (scrollbar-gutter), so nothing shifts.
      document.documentElement.classList.add('brail-lock');
      this.dialog.showModal();
      this.f('body').scrollTop = 0;
      this.f('close').focus({preventScroll: true});
      const d = this.dialog; this.motion(true).then(() => { if (!d.classList.contains('is-closing')) d.classList.remove('is-opening'); });
    }
    close() {
      const d = this.dialog; if (!d || !d.open) return Promise.resolve();
      if (d.classList.contains('is-closing')) return this._closing || Promise.resolve();
      d.classList.add('is-closing'); d.classList.remove('is-opening');
      clearTimeout(this._rest); clearTimeout(this._added);
      let done;
      this._closing = new Promise(r => { done = r; });
      const end = this._endClose = () => {
        if (this._endClose !== end) return; this._endClose = null;
        (this._anims || []).forEach(a => a.cancel()); this._anims = [];
        const bg = this.f('bg'); bg.style.opacity = this.card.style.opacity = this.card.style.transform = '';
        d.close(); d.classList.remove('is-closing');
        document.documentElement.classList.remove('brail-lock');
        this.from && this.from.focus({preventScroll: true});
        done();
      };
      this.motion(false).then(end);
      return this._closing;
    }
    // Open: backdrop fades in (240 ms), the card scales from .96 and fades in (300 ms).
    // Close: both go in about 220 ms, starting from wherever the opening had got to.
    motion(opening) {
      const bg = this.f('bg'), card = this.card;
      (this._anims || []).forEach(a => { try { a.commitStyles(); } catch (_) {} a.cancel(); });
      this._anims = [];
      if (calm() || !card.animate) { bg.style.opacity = card.style.opacity = card.style.transform = ''; return Promise.resolve(); }
      const anims = opening
        ? [bg.animate([{opacity: 0}, {opacity: 1}], {duration: 240, easing: 'cubic-bezier(.2, 0, 0, 1)'}),
           card.animate([{opacity: 0, transform: 'translateY(10px) scale(.96)'}, {opacity: 1, transform: 'none'}], {duration: 300, easing: EASE})]
        : [bg.animate([{opacity: 0}], {duration: 220, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards'}),
           card.animate([{opacity: 0, transform: 'translateY(6px) scale(.97)'}], {duration: 220, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards'})];
      this._anims = anims;
      return Promise.all(anims.map(a => a.finished.catch(() => {})));
    }
    // The garment's pictures: the first shows at once (it is loaded), the rest load as they come into view.
    slides(g, li) {
      const sl = this.f('slides');
      const list = (g.images && g.images.length ? g.images : [g.front, g.back]).filter(Boolean);
      this.list = list;
      sl.setAttribute('aria-label', g.title);
      sl.replaceChildren();
      list.forEach((src, k) => {
        const fig = document.createElement('figure'); fig.className = 'bf__slide';
        const im = document.createElement('img');
        im.alt = g.title + (list.length > 1 ? ' (' + (k + 1) + '/' + list.length + ')' : '');
        im.draggable = false; im.width = 1200; im.height = 1500;
        // Its own opacity, set here: the view opens as one movement, so no picture fades in on top of it
        // (the theme's picture reveal leaves a picture with an opacity of its own alone).
        im.style.opacity = '1';
        if (k === 0) {
          // The first picture is there in the opening frame: the sharp one when it is already
          // fetched, otherwise the rail's own picture (on screen, so loaded), swapped for the
          // sharp one once that is decoded - same picture, same place, nothing to see.
          im.decoding = 'sync'; im.setAttribute('fetchpriority', 'high');
          const pre = li._pre && li._pre[0];
          const rail = [...li.querySelectorAll('.brail__front, .brail__pic img, .brail__g img')].find(x => x.complete && x.naturalWidth && x.currentSrc);
          if ((pre && pre.complete && pre.naturalWidth) || !rail) im.src = src;
          else {
            im.src = rail.currentSrc;
            const hi = pre || new Image(); if (!pre) hi.src = src;
            const swap = () => { if (im.isConnected && this.list === list) im.src = src; };
            (hi.decode ? hi.decode() : Promise.reject()).then(swap, () => { if (hi.complete) swap(); else hi.addEventListener('load', swap, {once: true}); });
          }
        } else { im.decoding = 'async'; im.loading = 'lazy'; im.src = src; }
        fig.appendChild(im);
        sl.appendChild(fig);
      });
      sl.scrollLeft = 0;
      const n = list.length, dots = this.f('dots');
      dots.hidden = n < 2; this.f('iprev').hidden = this.f('inext').hidden = n < 2;
      dots.innerHTML = n > 1 ? list.map((_, k) => '<button type="button" class="bf__dot" data-k="' + k + '" aria-label="' + (k + 1) + ' / ' + n + '"' + (k === 0 ? ' aria-current="true"' : '') + '></button>').join('') : '';
      this.f('iprev').disabled = true; this.f('inext').disabled = n < 2;
      // The garment's other pictures are fetched once the view has opened, so a swipe never waits for one.
      clearTimeout(this._rest);
      if (n > 1) this._rest = setTimeout(() => { if (this.list === list) [...sl.querySelectorAll('img[loading="lazy"]')].forEach(x => { x.loading = 'eager'; }); }, 420);
    }
    paintSlides() {
      const sl = this.f('slides'), n = sl.children.length, k = this.slideAt();
      [...this.f('dots').children].forEach((b, j) => b.setAttribute('aria-current', String(j === k)));
      this.f('iprev').disabled = k <= 0; this.f('inext').disabled = k >= n - 1;
    }
    show(i, dir) {
      const li = this.items[i]; if (!li || !li._data) return;
      const list = this.shoppable(), d = this.dialog, moving = dir && d.open && d.animate && !calm();
      const media = this.f('media');
      // Between garments: the picture in view slides out and fades as the next slides in from the arrow's side.
      if (moving) {
        const sl = this.f('slides'), cur = sl.children[this.slideAt()] && sl.children[this.slideAt()].querySelector('img');
        if (cur && cur.currentSrc) {
          const gh = document.createElement('img'); gh.className = 'bf__ghost'; gh.alt = ''; gh.src = cur.currentSrc;
          gh.style.cssText = 'position:absolute;inset:0;z-index:1;width:100%;height:var(--bf-mh,100%);object-fit:contain;pointer-events:none;opacity:1';
          media.appendChild(gh);
          gh.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateX(' + (-dir * 48) + 'px)'}], {duration: 240, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards'}).finished.then(() => gh.remove(), () => gh.remove());
        }
      }
      this.index = i; const g = li._data; this.g = g;
      this.preload(li);
      const pad = x => String(x).padStart(2, '0');
      this.f('count').textContent = pad(list.indexOf(i) + 1) + ' / ' + pad(list.length);
      this.f('prev').hidden = this.f('next').hidden = list.length < 2;
      this.f('title').textContent = g.title; this.f('name').textContent = g.title;
      const link = this.f('link'); link.href = g.url; link.textContent = g.linkText || ''; link.hidden = !g.linkText;
      this.slides(g, li);
      if (moving) {
        this.f('slides').animate([{opacity: 0, transform: 'translateX(' + (dir * 48) + 'px)'}, {opacity: 1, transform: 'none'}], {duration: 300, delay: 30, easing: EASE, fill: 'backwards'});
        d.querySelector('.bf__info').animate([{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 260, easing: EASE});
        this.f('body').scrollTop = 0;
      }
      this.variant = g.variants.find(v => v.available) || g.variants[0];
      this.buildOptions(g);
      const qty = this.f('qty');
      if (qty) {
        const inp = qty.querySelector('input'); inp.value = '1'; inp.dispatchEvent(new Event('change'));
        qty.querySelectorAll('button .visually-hidden').forEach(sp => { sp.dataset.t = sp.dataset.t || sp.textContent.trim(); sp.textContent = sp.dataset.t + ' ' + g.title; });
      }
      this.f('msg').textContent = '';
      this.f('cart').hidden = true;
      this.pairs(g);
      this.paint(false);
      // The garments either side are fetched now, so the arrows never wait for a picture.
      const at = list.indexOf(i);
      [list[(at + 1) % list.length], list[(at - 1 + list.length) % list.length]].forEach(k => this.preload(this.items[k]));
    }
    // Every option as the product needs it: colour swatches (Theme settings > Variant swatches), a list
    // for an option with many values, pills otherwise. A product with one variant shows none.
    buildOptions(g) {
      const box = this.f('options'); box.replaceChildren();
      if (g.variants.length === 1 && g.variants[0].options[0] === 'Default Title') return;
      (g.options || []).forEach((opt, k) => {
        const fs = document.createElement('fieldset'); fs.className = 'bf__opt'; fs.dataset.k = k;
        const lg = document.createElement('legend'); const nm = document.createElement('span'); nm.textContent = opt.name; lg.appendChild(nm);
        if (opt.kind === 'swatch') lg.appendChild(document.createElement('b'));
        fs.appendChild(lg);
        if (opt.kind === 'select') {
          const sel = document.createElement('select'); sel.className = 'bf__select'; sel.setAttribute('aria-label', opt.name);
          opt.values.forEach(val => { const o = document.createElement('option'); o.value = val.v; o.textContent = val.v; sel.appendChild(o); });
          sel.addEventListener('change', () => this.pick(k, sel.value));
          fs.appendChild(sel);
        } else {
          const vals = document.createElement('div'); vals.className = 'bf__vals';
          opt.values.forEach(val => {
            const b = document.createElement('button'); b.type = 'button'; b.dataset.val = val.v;
            if (opt.kind === 'swatch') {
              b.className = 'bf__sw'; b.setAttribute('aria-label', val.v); b.title = val.v;
              const sw = document.createElement('span'); sw.style.setProperty('--sw', val.sw || val.v.toLowerCase().replace(/\s+/g, '')); b.appendChild(sw);
            } else { b.className = 'bf__val'; b.textContent = val.v; }
            b.addEventListener('click', () => this.pick(k, val.v));
            vals.appendChild(b);
          });
          fs.appendChild(vals);
        }
        box.appendChild(fs);
      });
    }
    // The variant for a chosen value: the same choices with this one changed, else the first that has it (in stock first).
    pick(k, val) {
      const g = this.g, want = this.variant.options.slice(); want[k] = val;
      this.variant = g.variants.find(v => v.options.every((o, j) => o === want[j])) || g.variants.find(v => v.options[k] === val && v.available) || g.variants.find(v => v.options[k] === val) || this.variant;
      this.paint(true);
    }
    paint(changed) {
      const v = this.variant, g = this.g;
      const pr = this.f('price'); pr.textContent = '';
      if (v.compare) { const s = document.createElement('s'); s.textContent = v.compare; pr.appendChild(s); }
      const now = document.createElement('span'); now.textContent = v.price; pr.appendChild(now);
      const soldOut = this.dataset.soldOutLabel || '';
      this.f('options').querySelectorAll('.bf__opt').forEach(fs => {
        const k = +fs.dataset.k;
        const off = val => { const want = v.options.slice(); want[k] = val; const m = g.variants.find(x => x.options.every((o, j) => o === want[j])); return !m || !m.available; };
        fs.querySelectorAll('[data-val]').forEach(b => { b.setAttribute('aria-pressed', String(v.options[k] === b.dataset.val)); b.classList.toggle('is-off', off(b.dataset.val)); });
        const sel = fs.querySelector('select');
        if (sel) { sel.value = v.options[k]; [...sel.options].forEach(o => { o.textContent = o.value + (off(o.value) ? ' – ' + soldOut : ''); }); }
        const b = fs.querySelector('legend b'); if (b) b.textContent = v.options[k];
      });
      // The variant's own picture comes into view.
      if (changed && v.image && this.list) {
        const k = this.list.indexOf(v.image);
        if (k > -1) this.goSlide(k);
        else { const first = this.f('slides').querySelector('img'); if (first) { first.src = v.image; this.goSlide(0); } }
      }
      const atc = this.f('atc'); atc.disabled = !v.available; atc.classList.remove('is-added'); clearTimeout(this._added);
      atc.textContent = v.available ? this.dataset.addLabel : soldOut;
    }
    // The pieces it is worn with (Garment block > Wear it with), each with its own add button.
    pairs(g) {
      const wrap = this.f('with'), box = this.f('pairs'); if (!wrap || !box) return;
      box.replaceChildren();
      (g.with || []).forEach(w => {
        const row = document.createElement('div'); row.className = 'bf__pair';
        row.innerHTML = '<img alt="" width="52" height="60" decoding="async" style="opacity:1"><div style="min-width:0"><a></a><span></span></div><button type="button" class="bf__plus"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>';
        const img = row.querySelector('img'); if (w.image) img.src = w.image; else img.remove();
        const a = row.querySelector('a'); a.href = w.url; a.textContent = w.title;
        row.querySelector('span').textContent = w.price + (w.option ? ' · ' + w.option : '');
        const plus = row.querySelector('.bf__plus'); plus.setAttribute('aria-label', (this.dataset.addLabel || '') + ': ' + w.title);
        if (!w.available || !w.variant) plus.disabled = true;
        plus.addEventListener('click', async () => {
          plus.setAttribute('aria-busy', 'true'); this.f('msg').textContent = '';
          try { await addItems([{id: w.variant, quantity: 1}], this.dataset.errorLabel); plus.classList.add('is-done'); this.f('cart').hidden = false; }
          catch (e) { this.f('msg').textContent = e.message; }
          finally { plus.removeAttribute('aria-busy'); }
        });
        box.appendChild(row);
      });
      wrap.hidden = !(g.with && g.with.length);
    }
    async add() {
      const atc = this.f('atc'), msg = this.f('msg'), stay = this.dataset.afterAdd === 'stay';
      const qty = this.f('qty'), n = Math.max(1, parseInt(qty ? qty.querySelector('input').value : '1', 10) || 1);
      atc.setAttribute('aria-busy', 'true'); msg.textContent = '';
      try {
        const cart = await addItems([{id: this.variant.id, quantity: n}], this.dataset.errorLabel);
        if (stay) {
          atc.classList.add('is-added'); atc.textContent = this.dataset.addedLabel;
          this.f('cart').hidden = false;
          clearTimeout(this._added); this._added = setTimeout(() => this.paint(false), 2400);
        } else {
          // The view closes first (the page stays where it is), then the theme's cart drawer opens.
          await this.close();
          openCart(cart);
        }
      } catch (e) { msg.textContent = e.message; }
      finally { atc.removeAttribute('aria-busy'); }
    }
  }
  customElements.define('boutique-rail', BoutiqueRail);
})();
