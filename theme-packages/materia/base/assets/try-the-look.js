/* Materia Themes. Try the Look (sections/try-the-look.liquid).
   The runway: the lineup follows a drag, a swipe or a sideways trackpad swipe
   1:1 and settles on the nearest look at the speed it was let go; arrows,
   steps, keys and autoplay move it too. Autoplay pauses while the shopper
   hovers, drags, focuses or has the look open, while the section is off
   screen or the tab hidden, and never runs in the editor.
   The glass circle follows the mouse over the stage ("View" over the look in
   focus, "Drag" beside it). A click on the look in focus opens it in a modal
   card (a sheet on a phone, which can be dragged down to close): the dim
   fades while the card rises, closing plays it backwards; Esc, the close
   button and the dim close it, focus stays inside while it is open and
   returns to the look after.
   Adds: one POST to /cart/add.js with items[] and the theme's cart drawer
   sections, then the drawer (<cart-notification>) is redrawn and opened and
   every .cart-count updates. Nothing here changes a price. */
(() => {
  if (customElements.get('try-the-look')) return;
  const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const isPhone = () => window.matchMedia('(max-width: 749px)').matches;
  const addUrl = () => String(window.routes?.cart_add_url || '/cart/add').replace(/\.js$/, '') + '.js';
  const findCart = () => document.querySelector('cart-notification') || document.querySelector('cart-drawer');
  const sectionIds = cart => (cart && typeof cart.getSectionsToRender === 'function') ? cart.getSectionsToRender().map(s => s.id || s.section).filter(Boolean) : [];
  const money = (cents, format) => {
    const f = format || '${{amount}}';
    const key = (f.match(/\{\{\s*(\w+)\s*\}\}/) || [])[1] || 'amount';
    const num = (d, ts, ds) => { const x = (Math.round(cents) / 100).toFixed(d).split('.'); x[0] = x[0].replace(/\B(?=(\d{3})+(?!\d))/g, ts); return x.join(ds); };
    const map = {amount: [2, ',', '.'], amount_no_decimals: [0, ',', '.'], amount_with_comma_separator: [2, '.', ','], amount_no_decimals_with_comma_separator: [0, '.', ','], amount_with_apostrophe_separator: [2, "'", '.'], amount_with_space_separator: [2, ' ', ','], amount_no_decimals_with_space_separator: [0, ' ', ',']};
    return f.replace(/\{\{\s*\w+\s*\}\}/, num(...(map[key] || map.amount))).replace(/<[^>]*>/g, '');
  };
  const toId = v => (/^\d+$/.test(String(v)) ? Number(v) : String(v));
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function renderDrawer(cart, data) {
    if (!cart || !data || !data.sections) return false;
    let rendered = false;
    sectionIds(cart).forEach(id => {
      const target = document.getElementById(id);
      const markup = data.sections[id];
      if (!target || !markup) return;
      const html = new DOMParser().parseFromString(markup, 'text/html');
      const incoming = html.querySelector('#minicart-form') || html.getElementById(id);
      if (!incoming) return;
      rendered = true;
      if (!(typeof window.materiaPatchDrawerCart === 'function' && window.materiaPatchDrawerCart(target, incoming))) target.innerHTML = incoming.innerHTML;
    });
    try { cart.cartAction?.(); } catch (_) {}
    if (rendered) cart.classList.remove('is-empty');
    return rendered;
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
      document.dispatchEvent(new CustomEvent('cart:updated', {detail: {source: 'try-the-look', cart}}));
    } catch (_) {}
  }

  /* Adds the lines, redraws the drawer and counts. Opening the drawer is left to the caller (after the card has closed). */
  async function addItems(items) {
    const cart = findCart();
    const ids = sectionIds(cart);
    const body = {items};
    if (ids.length) { body.sections = ids; body.sections_url = window.location.pathname; }
    const response = await fetch(addUrl(), {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: JSON.stringify(body)});
    let data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok || (data && data.status && Number(data.status) >= 400)) {
      const reason = response.status === 429 || response.status >= 500 ? '' : (data && (data.description || data.message)) || '';
      throw new Error(reason || window.cartStrings?.error || 'This could not be added. Please try again.');
    }
    renderDrawer(cart, data);
    // Counts and other listeners update in the background; the drawer doesn't wait for them.
    refreshCounts();
    return () => {
      if (cart && typeof cart.open === 'function') cart.open();
      else if (!cart) window.location.href = window.routes?.cart_url || '/cart';
    };
  }

  // Pause reasons for autoplay (bit flags)
  const P = {hover: 1, focus: 2, off: 4, user: 8, modal: 16, drag: 32, page: 64};

  class TryTheLook extends HTMLElement {
    connectedCallback() {
      if (this._ready) return;
      this.stage = this.querySelector('[data-stage]');
      if (!this.stage) return;
      this._ready = true;
      this.models = [...this.stage.querySelectorAll('[data-model]')];
      this.steps = [...this.querySelectorAll('[data-step]')];
      this.looks = [...this.querySelectorAll('.ttl__panel > [data-look]')];
      this.view = this.querySelector('[data-view]');
      this.lb = this.querySelector('[data-lb]');
      this.i = 0;
      this.ac = new AbortController();
      const o = {signal: this.ac.signal};
      this.querySelector('[data-prev]')?.addEventListener('click', () => this.go(this.i - 1), o);
      this.querySelector('[data-next]')?.addEventListener('click', () => this.go(this.i + 1), o);
      this.steps.forEach((s, k) => s.addEventListener('click', () => this.go(k), o));
      // One listener serves the panel and the opened card alike (the card holds copies of the same buttons).
      this.addEventListener('click', e => this.onClick(e), o);
      this.addEventListener('change', e => { const s = e.target.closest && e.target.closest('select[data-opt]'); const it = s && s.closest('.ttl__item'); if (it) this.pick(it, +s.dataset.opt, s.value); }, o);
      // Stage pictures fade in once decoded (a picture already there shows at once).
      this.querySelectorAll('.ttl__fit img').forEach(img => {
        const done = () => img.classList.add('is-loaded');
        if (img.complete && img.naturalWidth) done(); else { img.addEventListener('load', done, {once: true}); img.addEventListener('error', done, {once: true}); }
      });
      this.addEventListener('pointerover', e => this.pinHover(e, true), o);
      this.addEventListener('pointerout', e => this.pinHover(e, false), o);
      this.stage.addEventListener('keydown', e => {
        const m = e.target.closest && e.target.closest('[data-model]');
        if (m && m.classList.contains('is-on') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.openView(m); }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); this.go(this.i + (e.key === 'ArrowRight' ? 1 : -1)); this.models[this.i]?.focus({preventScroll: true}); }
      }, o);
      if (this.lb) {
        this.lb.addEventListener('click', e => { if (e.target === this.lb || (e.target.matches && e.target.matches('[data-lb-bg]'))) this.closeView(); }, o);
        this.lb.addEventListener('cancel', e => { e.preventDefault(); this.closeView(); }, o);
        this.lb.addEventListener('keydown', e => this.trapTab(e), o);
      }
      this.initCursor(); this.initDrag(); this.initWheel(); this.initSheetDrag();

      // Autoplay: only on screen, never in the editor or with reduced motion
      this.sec = +this.dataset.autoplay || 0;
      this.paused = 0;
      this.playBtn = this.querySelector('[data-play]');
      this.playBtn?.addEventListener('click', () => this.pause(P.user, !(this.paused & P.user)), o);
      const calm = this.hasAttribute('data-editor') || (window.Shopify && Shopify.designMode) || reduce();
      this.canPlay = this.sec > 0 && !calm && this.models.length > 1;
      if (this.canPlay) {
        this.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.pause(P.hover, true); }, o);
        this.addEventListener('pointerleave', () => this.pause(P.hover, false), o);
        this.addEventListener('focusin', e => { if (!this.lb || !this.lb.contains(e.target)) this.pause(P.focus, true); }, o);
        this.addEventListener('focusout', e => { if (!this.contains(e.relatedTarget)) this.pause(P.focus, false); }, o);
        document.addEventListener('visibilitychange', () => this.pause(P.page, document.hidden), o);
        if ('IntersectionObserver' in window) {
          this.paused |= P.off;
          this.io = new IntersectionObserver(es => es.forEach(e => this.pause(P.off, !e.isIntersecting)), {threshold: 0.25});
          this.io.observe(this);
        }
        this.schedule();
      } else if (this.playBtn) {
        this.playBtn.hidden = true;
      }

      // Editor: selecting a Look block brings it into focus.
      document.addEventListener('shopify:block:select', e => {
        if (!this.contains(e.target)) return;
        const k = this.models.findIndex(m => m === e.target || m.contains(e.target));
        if (k > -1) { if (this.lb?.open) this.closeView(true); this.go(k); }
      }, o);
      this.layout();
    }

    disconnectedCallback() {
      this.ac?.abort();
      this.io?.disconnect();
      clearTimeout(this._t); clearTimeout(this._settle); clearTimeout(this._wt);
      document.documentElement.classList.remove('ttl-lock');
      this._ready = false;
    }

    /* ---------- autoplay ---------- */
    pause(flag, on) {
      const was = this.paused;
      this.paused = on ? (this.paused | flag) : (this.paused & ~flag);
      if (flag === P.user && this.playBtn) {
        this.playBtn.querySelector('[data-i-pause]').hidden = !!on;
        this.playBtn.querySelector('[data-i-play]').hidden = !on;
      }
      if (was === this.paused) return;
      this.schedule(!!(was && !this.paused));
    }
    // Starts (or resumes, keeping the time left) the timer; the progress line runs and holds with it.
    schedule(resume) {
      clearTimeout(this._t);
      if (!this.canPlay) return;
      if (this.paused) {
        if (this._due) this._left = Math.max(0, this._due - performance.now());
        this._due = 0;
        this.toggleAttribute('data-hold', !!this._left);
        if (!this._left) this.removeAttribute('data-playing');
        return;
      }
      const left = resume && this._left ? this._left : this.sec * 1000;
      if (!resume || !this._left) this.restartFill();
      this._left = 0;
      this.setAttribute('data-playing', '');
      this.removeAttribute('data-hold');
      this._due = performance.now() + left;
      this._t = setTimeout(() => { this._due = 0; this.go(this.i + 1); }, left);
    }
    restartFill() {
      const s = this.steps[this.i];
      this.setAttribute('data-playing', '');
      if (s) { s.classList.remove('is-on'); void s.offsetWidth; s.classList.add('is-on'); }
    }

    /* ---------- clicks ---------- */
    onClick(e) {
      const t = e.target; if (!t.closest) return;
      if (t.closest('[data-lb-close]')) return this.closeView();
      const pin = t.closest('[data-pin]');
      if (pin) {
        // A phone: the dot opens the look as a sheet with its piece shown (the pieces under the runway are a narrow row there).
        if (!pin.closest('[data-lb]') && isPhone() && this.lb) { const m = pin.closest('[data-model]'); if (m && m.classList.contains('is-on')) return this.openView(m, pin.dataset.pin); }
        const m = pin.closest('[data-model]');
        if (m && !pin.closest('[data-lb]') && !m.classList.contains('is-on')) return this.go(this.models.indexOf(m));
        return this.pinGo(pin);
      }
      const model = t.closest('[data-model]');
      if (model && this.stage.contains(model)) {
        if (this._swiped) return;
        const k = this.models.indexOf(model);
        return k === this.i ? this.openView(model) : this.go(k);
      }
      const val = t.closest('.ttl__val');
      if (val) { const it = val.closest('.ttl__item'); if (it) this.pick(it, +val.dataset.opt, val.dataset.val); return; }
      const add = t.closest('[data-add]');
      if (add) return this.add(add, [{id: toId(add.dataset.add), quantity: 1}], () => { add.classList.add('is-done'); setTimeout(() => add.classList.remove('is-done'), 1600); });
      const all = t.closest('[data-all]');
      if (all) { const items = all.dataset.all.split(',').filter(Boolean).map(id => ({id: toId(id), quantity: 1})); if (items.length) this.add(all, items); }
    }

    async add(btn, items, done) {
      if (btn.getAttribute('aria-busy') === 'true') return;
      const m = btn.closest('[data-look]')?.querySelector('[data-msg]') || btn.parentElement?.querySelector('[data-msg]'); if (m) { m.textContent = ''; m.classList.remove('is-error'); }
      // Loading: the label fades out and a spinner turns in its place, so the button keeps its size.
      if (!btn.querySelector(':scope > .ttl__spin')) { const sp = document.createElement('span'); sp.className = 'ttl__spin'; sp.setAttribute('aria-hidden', 'true'); btn.append(sp); }
      btn.classList.remove('is-done', 'is-error'); btn.classList.add('is-loading'); btn.setAttribute('aria-busy', 'true');
      const started = performance.now();
      try {
        const openDrawer = await addItems(items);
        // A very fast answer still shows the spinner long enough to read as feedback.
        const wait = 260 - (performance.now() - started); if (wait > 0) await new Promise(r => setTimeout(r, wait));
        btn.classList.remove('is-loading'); btn.classList.add('is-done');
        setTimeout(() => btn.classList.remove('is-done'), 1600);
        if (done) done();
        // The card closes first, then the drawer slides in: one panel moves at a time.
        if (this.lb?.open) await this.closeView();
        openDrawer();
      } catch (err) {
        btn.classList.remove('is-loading'); btn.classList.add('is-error');
        setTimeout(() => btn.classList.remove('is-error'), 600);
        if (m) { m.textContent = err.message; m.classList.add('is-error'); }
      } finally { btn.removeAttribute('aria-busy'); btn.classList.remove('is-loading'); }
    }

    /* ---------- pins ---------- */
    // The pieces list that belongs to a pin: the card's copy when the look is open, the panel's otherwise.
    listFor(pin) { return pin.closest('[data-lb]') ? this.lb.querySelector('[data-lb-panel]') : this.looks[this.i]; }
    pinHover(e, on) {
      const pin = e.target.closest && e.target.closest('[data-pin]'); if (!pin || (e.relatedTarget && pin.contains(e.relatedTarget))) return;
      pin.classList.toggle('is-hot', on); this.listFor(pin)?.querySelector('[data-item="' + pin.dataset.pin + '"]')?.classList.toggle('is-hot', on);
    }
    // A dot: its piece is brought into view and marked.
    pinGo(pin) {
      const it = this.listFor(pin)?.querySelector('[data-item="' + pin.dataset.pin + '"]'); if (!it) return;
      const list = it.parentElement, card = pin.closest('.ttl__card'), behavior = reduce() ? 'auto' : 'smooth';
      if (list.scrollWidth > list.clientWidth + 2) list.scrollTo({left: it.offsetLeft - list.offsetLeft - 16, behavior});
      else if (list.scrollHeight > list.clientHeight + 2) list.scrollTo({top: it.offsetTop - list.offsetTop, behavior});
      else if (card && card.scrollHeight > card.clientHeight + 2) card.scrollTo({top: Math.max(0, it.offsetTop - card.clientHeight * 0.35), behavior});
      [pin, it].forEach(x => x.classList.add('is-hot')); clearTimeout(pin._t);
      pin._t = setTimeout(() => [pin, it].forEach(x => x.classList.remove('is-hot')), 1500);
      it.classList.remove('is-pulse'); void it.offsetWidth; it.classList.add('is-pulse');
    }

    /* ---------- variants ---------- */
    variantsOf(it) {
      if (!it._v) { try { it._v = JSON.parse(it.querySelector('[data-variants]')?.textContent || '[]'); } catch (_) { it._v = []; } }
      return it._v;
    }
    selection(it) {
      return [...it.querySelectorAll('[data-opt-row]')].map(row => {
        const sel = row.querySelector('select');
        return sel ? sel.value : (row.querySelector('.ttl__val[aria-pressed="true"]')?.dataset.val ?? null);
      });
    }
    // The same piece in the other copy (the panel's list or the opened card's), so both always show the same choice.
    twin(it) {
      const look = it.closest('[data-look]'); if (!look) return null;
      const other = this.lb?.contains(it) ? this.looks[+look.dataset.look] : (this.lb?.open ? this.lb.querySelector('[data-lb-panel] [data-look="' + look.dataset.look + '"]') : null);
      return other && other !== look ? other.querySelector('.ttl__item[data-item="' + it.dataset.item + '"]') : null;
    }
    setValue(it, oi, value) {
      const row = it.querySelector('[data-opt-row="' + oi + '"]'); if (!row) return;
      const sel = row.querySelector('select');
      if (sel) { sel.value = value; [...sel.options].forEach(o => o.toggleAttribute('selected', o.value === value)); }
      else row.querySelectorAll('.ttl__val').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === value)));
    }
    // A value is chosen: the variant with it and the other current values (or, when that combination does not
    // exist, the closest one that has it) becomes the piece's variant.
    pick(it, oi, value, mirror = true) {
      const vs = this.variantsOf(it); if (!vs.length) return;
      const sel = this.selection(it); sel[oi] = value;
      let v = vs.find(x => x.o.every((o, i) => o === sel[i]));
      if (!v) {
        const withIt = vs.filter(x => x.o[oi] === value);
        const score = x => x.o.reduce((n, o, i) => n + (o === sel[i] ? 1 : 0), 0) + (x.a ? 0.5 : 0);
        v = withIt.sort((a, b) => score(b) - score(a))[0];
        if (!v) return;
      }
      v.o.forEach((o, i) => this.setValue(it, i, o));
      this.update(it, v);
      if (mirror) { const tw = this.twin(it); if (tw) this.pick(tw, oi, value, false); }
    }
    update(it, v) {
      const vs = this.variantsOf(it), sel = v.o;
      it.querySelectorAll('[data-opt-row]').forEach((row, i) => {
        const ok = val => vs.some(x => x.a && x.o[i] === val && x.o.every((o, j) => j === i || o === sel[j]));
        row.querySelectorAll('.ttl__val').forEach(b => b.classList.toggle('is-unavailable', !ok(b.dataset.val)));
        const s = row.querySelector('select');
        if (s) [...s.options].forEach(o => { const bad = !ok(o.value); o.classList.toggle('is-unavailable', bad); o.textContent = o.value + (bad ? ' (' + (it.querySelector('[data-add]')?.dataset.sold || (window.mtUiStrings||{}).sold_out || 'Sold out') + ')' : ''); });
        const cur = row.querySelector('[data-opt-cur]'); if (cur) cur.textContent = sel[i];
      });
      const price = it.querySelector('[data-price]');
      if (price) {
        price.replaceChildren();
        if (v.ch) { const s = document.createElement('s'); s.textContent = v.ch; price.append(s); }
        const n = document.createElement('span'); n.textContent = v.ph; price.append(n);
      }
      const add = it.querySelector('[data-add]');
      if (add) {
        add.dataset.add = v.id; add.dataset.p = v.p; add.disabled = !v.a;
        const label = v.a ? add.dataset.label : add.dataset.sold;
        const name = it.querySelector('.ttl__name')?.textContent || '';
        add.setAttribute('aria-label', label + ': ' + name);
        const t = add.querySelector('.ttl__add-t'); if (t) t.textContent = label;
      }
      const img = it.querySelector('[data-thumb]');
      if (img && v.i && img.getAttribute('src') !== v.i) {
        const pre = new Image(); pre.src = v.i;
        const swap = () => { img.srcset = v.s || ''; img.src = v.i; img.classList.remove('is-swapping'); };
        img.classList.add('is-swapping');
        (pre.decode ? pre.decode() : Promise.resolve()).then(swap, swap);
      }
      this.bundle(it.closest('[data-look]'));
    }
    // "Complete the look": the total and the lines follow each piece's chosen variant.
    bundle(look) {
      if (!look) return;
      const adds = [...look.querySelectorAll('.ttl__item:not(.is-sample) [data-add]')]; if (!adds.length) return;
      const total = adds.reduce((n, a) => n + (+a.dataset.p || 0), 0);
      const pct = +this.dataset.pct || 0, fmt = this.dataset.money;
      look.querySelectorAll('[data-total]').forEach(el => { el.textContent = money(Math.floor(total * (100 - pct) / 100), fmt); });
      look.querySelectorAll('[data-total-full]').forEach(el => { el.textContent = money(total, fmt); });
      const all = look.querySelector('.ttl__all');
      if (all) { const ids = adds.filter(a => !a.disabled).map(a => a.dataset.add); all.dataset.all = ids.join(','); all.disabled = !ids.length; }
    }

    /* ---------- glass circle ---------- */
    initCursor() {
      const st = this.stage, v = this.view;
      this._mode = () => {};
      if (!v) return;
      let x = 0, y = 0, raf = 0;
      const place = () => { raf = 0; v.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; };
      this._mode = m => { if (v.dataset.mode === m || (!m && !v.dataset.mode)) return; if (!v.dataset.mode) place(); if (m) v.dataset.mode = m; else delete v.dataset.mode; st.toggleAttribute('data-cursor', !!m); };
      const o = {signal: this.ac.signal};
      st.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        let mode = '';
        if (this._drag) mode = 'drag';
        else if (!e.target.closest('[data-pin], button, a')) {
          const m = e.target.closest('[data-model]');
          mode = m && m.classList.contains('is-on') && e.target.closest('.ttl__fit') ? 'view' : (this.models.length > 1 ? 'drag' : '');
        }
        const r = st.getBoundingClientRect(); x = Math.round(e.clientX - r.left); y = Math.round(e.clientY - r.top);
        if (!v.dataset.mode) place(); else if (!raf) raf = requestAnimationFrame(place);
        this._mode(mode);
      }, o);
      st.addEventListener('pointerleave', () => { if (!this._drag) this._mode(''); }, o);
      st.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && v.dataset.mode === 'view') v.classList.add('is-press'); }, o);
      st.addEventListener('pointerup', () => v.classList.remove('is-press'), o);
    }

    /* ---------- drag / swipe ---------- */
    // The whole lineup follows 1:1, then a flick or a past-a-third drag settles on the next look.
    // One step is the gap between two looks on the stage (the same sum as the CSS transform).
    stepWidth() { const mw = parseFloat(getComputedStyle(this).getPropertyValue('--mw')) || 0.42; return Math.max(60, this.stage.clientHeight * mw * 0.55); }
    follow(px) {
      this._pending = px;
      if (!this._frame) this._frame = requestAnimationFrame(() => { this._frame = 0; if (this._drag) this.layout(this._pending / this._step); });
    }
    beginMove(isMouse) {
      this.stage.classList.add('is-drag'); this.stage.classList.remove('is-settling');
      if (this.view && isMouse) { this._mode('drag'); this.view.classList.add('is-grabbing'); }
      this.pause(P.drag, true);
    }
    // Settles on the look nearest to where the lineup was let go, at the speed it was moving (px per ms).
    settle(dx, vel, cancel) {
      const st = this.stage, step = this._step;
      cancelAnimationFrame(this._frame); this._frame = 0; this._drag = 0;
      st.classList.remove('is-drag'); this.view?.classList.remove('is-grabbing');
      const proj = -dx / step; let n = Math.round(proj);
      if (Math.abs(vel) > 0.35 && (vel < 0) === (dx < 0)) n = vel < 0 ? Math.max(1, Math.ceil(proj - 0.25)) : Math.min(-1, Math.floor(proj + 0.25));
      else if (!n && Math.abs(proj) > 0.3) n = proj > 0 ? 1 : -1;
      if (cancel) n = 0;
      n = Math.max(-2, Math.min(2, n));
      this._swiped = true; setTimeout(() => { this._swiped = false; }, 80);
      // Momentum: the ease-out curve starts at about four times its average speed, so 4 x distance / speed keeps the release speed.
      const left = Math.abs(n * step + dx), v = Math.abs(vel), along = Math.sign(-(n * step + dx)) === Math.sign(vel);
      const ms = v > 0.15 && along ? Math.max(240, Math.min(620, 4 * left / v)) : Math.max(320, Math.min(560, 260 + left * 0.9));
      st.style.setProperty('--settle', Math.round(ms) + 'ms'); st.style.setProperty('--settle-ease', 'cubic-bezier(.2, .8, .2, 1)');
      st.classList.add('is-settling'); clearTimeout(this._settle);
      this._settle = setTimeout(() => { st.classList.remove('is-settling'); st.style.removeProperty('--settle'); st.style.removeProperty('--settle-ease'); }, ms + 40);
      this.pause(P.drag, false);
      this.go(this.i + n);
    }
    initDrag() {
      const st = this.stage, o = {signal: this.ac.signal};
      let x0 = null, y0 = 0, lastX = 0, lastT = 0, vel = 0, isMouse = false;
      st.addEventListener('dragstart', e => e.preventDefault(), o);
      st.addEventListener('pointerdown', e => {
        if (e.button > 0 || this.models.length < 2 || e.target.closest('[data-pin], button, a')) return;
        x0 = lastX = e.clientX; y0 = e.clientY; lastT = e.timeStamp; vel = 0; this._drag = 0; isMouse = e.pointerType === 'mouse';
        this._step = this.stepWidth();
      }, o);
      st.addEventListener('pointermove', e => {
        if (x0 == null) return; const dx = e.clientX - x0;
        if (!this._drag) {
          if (Math.abs(dx) < 6) return;
          if (Math.abs(e.clientY - y0) > Math.abs(dx)) { x0 = null; return; }
          this.beginMove(isMouse);
          try { st.setPointerCapture(e.pointerId); } catch (_) {}
        }
        const dt = e.timeStamp - lastT; if (dt > 0) vel = 0.75 * ((e.clientX - lastX) / dt) + 0.25 * vel;
        lastX = e.clientX; lastT = e.timeStamp; this._drag = dx || 0.01;
        this.follow(dx);
      }, o);
      const end = e => {
        if (x0 == null) return; x0 = null;
        const dx = this._drag; if (!dx) return;
        if (e.timeStamp - lastT > 90) vel = 0;
        this.settle(dx, vel, e.type === 'pointercancel');
      };
      st.addEventListener('pointerup', end, o); st.addEventListener('pointercancel', end, o);
      // Only the stage's own capture ending counts (a look under the finger can hold the pointer first).
      st.addEventListener('lostpointercapture', e => { if (e.target === st) end(e); }, o);
    }
    // Trackpad: a sideways two-finger swipe moves the lineup with the fingers, the trackpad's own momentum carries it
    // on, and when the stream of wheel events stops it settles on the look it is nearest to.
    initWheel() {
      const st = this.stage;
      let acc = 0, active = false;
      st.addEventListener('wheel', e => {
        if (this.models.length < 2 || e.ctrlKey) return;
        if (!active && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        e.preventDefault();
        const d = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
        if (!active) { active = true; acc = 0; this._step = this.stepWidth(); this.beginMove(false); }
        // The lineup moves a little slower than the fingers and at most just past one look, so one swipe is one look.
        const max = this._step * 1.2;
        acc = Math.max(-max, Math.min(max, acc - d * 0.6));
        this._drag = acc || 0.01;
        this.follow(acc);
        clearTimeout(this._wt);
        this._wt = setTimeout(() => { active = false; this.settle(acc || 0.01, 0); acc = 0; }, 120);
      }, {passive: false, signal: this.ac.signal});
    }

    /* ---------- the opened look ---------- */
    openView(m, pinNo) {
      const lb = this.lb; if (!lb || lb.open) return;
      const k = this.models.indexOf(m), look = this.looks[k];
      this._opener = m;
      lb.querySelector('[data-lb-num]').textContent = m.dataset.num && m.dataset.num !== m.dataset.title ? m.dataset.num : '';
      lb.querySelector('[data-lb-title]').textContent = m.dataset.title || '';
      const fig = lb.querySelector('[data-lb-fig]'), fit = m.querySelector('.ttl__fit');
      fig.replaceChildren();
      if (fit) {
        // The same picture as on the stage (same srcset and sizes, so the one already loaded: nothing blinks).
        const c = fit.cloneNode(true);
        c.style.setProperty('--ar', getComputedStyle(m).getPropertyValue('--ar'));
        c.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
        c.querySelectorAll('.is-hot').forEach(x => x.classList.remove('is-hot'));
        fig.append(c);
      }
      const panel = lb.querySelector('[data-lb-panel]'); panel.replaceChildren();
      if (look) {
        const c = look.cloneNode(true); c.hidden = false; c.classList.remove('is-in');
        c.querySelectorAll('.is-hot, .is-pulse, .is-swapping').forEach(x => x.classList.remove('is-hot', 'is-pulse', 'is-swapping'));
        // ids stay unique: the card's copies of the option labels get their own
        c.querySelectorAll('[id]').forEach(x => { const id = x.id; x.id = id + '-lb'; c.querySelectorAll('[aria-labelledby="' + id + '"]').forEach(y => y.setAttribute('aria-labelledby', id + '-lb')); c.querySelectorAll('label[for="' + id + '"]').forEach(y => y.setAttribute('for', id + '-lb')); });
        c.querySelectorAll('[data-msg]').forEach(x => { x.textContent = ''; });
        panel.append(c);
      }
      this._mode('');
      this.pause(P.modal, true);
      lb.classList.remove('is-closing');
      lb.showModal();
      lb.querySelector('[data-lb-close]')?.focus({preventScroll: true});
      const card = lb.querySelector('.ttl__card'); if (card) card.scrollTop = 0;
      // The page's scroll is locked once the card is up: locking re-lays out the page, which would hold up the first frame.
      this.lbMotion(true).then(() => {
        if (lb.open && !lb.classList.contains('is-closing')) document.documentElement.classList.add('ttl-lock');
        if (pinNo) { const pin = fig.querySelector('[data-pin="' + pinNo + '"]'); if (pin) this.pinGo(pin); }
      });
    }
    closeView(instant) {
      const lb = this.lb;
      if (!lb || !lb.open) return Promise.resolve();
      if (lb.classList.contains('is-closing')) return this._closing || Promise.resolve();
      lb.classList.add('is-closing');
      const finish = () => {
        lb.close(); lb.classList.remove('is-closing');
        (this._lbAnims || []).forEach(a => a.cancel()); this._lbAnims = [];
        lb.querySelector('.ttl__card').style.transform = ''; lb.querySelector('[data-lb-bg]').style.opacity = '';
        document.documentElement.classList.remove('ttl-lock');
        if (this._opener && this._opener.isConnected) this._opener.focus({preventScroll: true});
        this._closing = null;
        this.pause(P.modal, false);
      };
      if (instant) { finish(); return Promise.resolve(); }
      this._closing = this.lbMotion(false).then(finish);
      return this._closing;
    }
    // Keeps Tab inside the card while it is open.
    trapTab(e) {
      if (e.key !== 'Tab') return;
      const items = [...this.lb.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null || x === document.activeElement);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !this.lb.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    // Open: the dim fades in while the card rises (a sheet slides up on a phone), about a third of a second.
    // Close: shorter and from wherever the card is, also mid-open or mid-drag. Transform and opacity only.
    lbMotion(opening) {
      const lb = this.lb, card = lb.querySelector('.ttl__card'), bg = lb.querySelector('[data-lb-bg]');
      if (!lb.animate || reduce()) { (this._lbAnims || []).forEach(a => a.cancel()); this._lbAnims = []; card.style.transform = bg.style.opacity = ''; return Promise.resolve(); }
      const sheet = isPhone();
      let anims;
      if (opening) {
        (this._lbAnims || []).forEach(a => a.cancel()); card.style.transform = bg.style.opacity = '';
        anims = [
          bg.animate([{opacity: 0}, {opacity: 1}], {duration: 260, easing: 'cubic-bezier(.2, 0, 0, 1)', fill: 'both'}),
          card.animate(sheet ? [{transform: 'translate3d(0, 100%, 0)'}, {transform: 'translate3d(0, 0, 0)'}] : [{opacity: 0, transform: 'translate3d(0, 16px, 0) scale(.98)'}, {opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)'}], {duration: sheet ? 340 : 300, easing: sheet ? 'cubic-bezier(.32, .72, 0, 1)' : 'cubic-bezier(.22, 1, .36, 1)', fill: 'both'})
        ];
      } else {
        (this._lbAnims || []).forEach(a => { try { a.commitStyles(); } catch (_) {} a.cancel(); });
        anims = [
          bg.animate([{opacity: 0}], {duration: 200, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards'}),
          card.animate(sheet ? [{transform: 'translate3d(0, 100%, 0)'}] : [{opacity: 0, transform: 'translate3d(0, 10px, 0) scale(.985)'}], {duration: sheet ? 240 : 180, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards'})
        ];
      }
      this._lbAnims = anims;
      return Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => { if (opening && this._lbAnims === anims) { anims.forEach(a => a.cancel()); this._lbAnims = []; } });
    }
    // Phone: the sheet follows the finger down from its top (or from anywhere once its content is scrolled to the top);
    // let go past a quarter of its height, or with a flick, and it closes from there; otherwise it springs back.
    initSheetDrag() {
      const lb = this.lb; if (!lb) return;
      const card = lb.querySelector('.ttl__card'), bg = lb.querySelector('[data-lb-bg]'), o = {signal: this.ac.signal};
      let y0 = null, x0 = 0, dy = 0, lastY = 0, lastT = 0, v = 0, on = false, raf = 0;
      card.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' || !isPhone() || lb.classList.contains('is-closing') || e.target.closest('button, a, input, select')) return;
        if (card.scrollTop > 0) return;
        y0 = lastY = e.clientY; x0 = e.clientX; lastT = e.timeStamp; dy = 0; v = 0; on = false;
      }, o);
      card.addEventListener('pointermove', e => {
        if (y0 == null) return; const d = e.clientY - y0;
        if (!on) {
          if (Math.abs(d) < 6 && Math.abs(e.clientX - x0) < 6) return;
          if (d <= 0 || Math.abs(e.clientX - x0) > Math.abs(d) || card.scrollTop > 0) { y0 = null; return; }
          on = true; (this._lbAnims || []).forEach(a => { try { a.commitStyles(); } catch (_) {} a.cancel(); }); this._lbAnims = [];
          try { card.setPointerCapture(e.pointerId); } catch (_) {}
        }
        const dt = e.timeStamp - lastT; if (dt > 0) v = 0.7 * ((e.clientY - lastY) / dt) + 0.3 * v;
        lastY = e.clientY; lastT = e.timeStamp; dy = Math.max(0, d);
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; card.style.transform = 'translate3d(0,' + dy + 'px,0)'; bg.style.opacity = String(Math.max(0, 1 - dy / (card.offsetHeight || 1))); });
      }, o);
      const end = e => {
        if (y0 == null) return; y0 = null; if (!on) return; on = false; cancelAnimationFrame(raf); raf = 0;
        if (e.timeStamp - lastT > 90) v = 0;
        card.style.transform = 'translate3d(0,' + dy + 'px,0)';
        if (dy > card.offsetHeight * 0.25 || v > 0.5) return this.closeView();
        const a = card.animate([{transform: 'translate3d(0, 0, 0)'}], {duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards'});
        const b = bg.animate([{opacity: 1}], {duration: 260, easing: 'ease-out', fill: 'forwards'});
        this._lbAnims = [a, b];
        Promise.all([a.finished, b.finished]).then(() => { card.style.transform = ''; bg.style.opacity = ''; a.cancel(); b.cancel(); if (this._lbAnims && this._lbAnims[0] === a) this._lbAnims = []; }, () => {});
      };
      card.addEventListener('pointerup', end, o); card.addEventListener('pointercancel', end, o);
    }

    /* ---------- moving between looks ---------- */
    go(k) {
      const n = this.models.length; if (!n) return;
      const prev = this.i;
      this.i = ((k % n) + n) % n;
      this.layout();
      if (prev !== this.i) {
        const look = this.looks[this.i];
        if (look && !reduce()) { look.classList.remove('is-in'); void look.offsetWidth; look.classList.add('is-in'); }
      }
      // A new look always gets the full time (a paused timer's leftover belonged to the previous look).
      if (this.canPlay) { this._left = 0; this._due = 0; this.schedule(); }
    }
    layout(off = 0) {
      const n = this.models.length, edge = Math.min(2, (n - 1) / 2) + 0.01;
      this.models.forEach((m, k) => {
        let d = k - this.i + off; while (d > n / 2) d -= n; while (d <= -n / 2) d += n;
        const prev = m._d; m._d = d;
        // A look that wraps round from one end to the other jumps there unseen and fades in, instead of sliding across the stage.
        if (prev != null && Math.abs(d - prev) > n / 2) { m.setAttribute('data-jump', ''); m.style.setProperty('--d', d); m.style.setProperty('--a', Math.abs(d)); void m.offsetWidth; requestAnimationFrame(() => m.removeAttribute('data-jump')); }
        else { m.style.setProperty('--d', d); m.style.setProperty('--a', Math.abs(d)); }
        m.toggleAttribute('data-far', Math.abs(d) > edge);
        if (!off) { m.classList.toggle('is-on', d === 0); m.tabIndex = d === 0 ? 0 : -1; m.setAttribute('aria-hidden', String(d !== 0)); }
      });
      if (off) { this.models[this.i]?.classList.remove('is-on'); return; }
      this.steps.forEach((s, k) => { s.classList.toggle('is-on', k === this.i); s.classList.toggle('is-done', k < this.i); if (k === this.i) s.setAttribute('aria-current', 'true'); else s.removeAttribute('aria-current'); });
      this.looks.forEach((l, k) => { l.hidden = k !== this.i; });
    }
  }
  customElements.define('try-the-look', TryTheLook);
})();
