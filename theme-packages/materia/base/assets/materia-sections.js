/* Materia Themes. Behaviours of the sections styled in materia-sections.css.
   Each is a custom element, so a section the editor draws again starts itself:
   <ms-tabs>        tabs (arrow keys, Home/End); a panel's products are drawn the first time it is opened
   <ms-autoplay>    moves the <mt-rail> inside it on a timer (paused on hover, focus, hidden tab, reduced motion, the editor)
   <ms-hover-list>  a list of names; the one under the pointer (or in focus) shows its picture
   <ms-locator>     a list of stores; the open one shows its details and its map
   [data-ms-bundle] a bundle: ticks and variant pickers keep the total and the items to add up to date */
(() => {
  if (window.MateriaSections) return;
  window.MateriaSections = true;
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };
  const inEditor = () => !!(window.Shopify && window.Shopify.designMode);

  /* ---------- <ms-tabs> ---------- */
  define('ms-tabs', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      this.tabs = [...this.querySelectorAll('[role="tab"]')];
      this.panels = this.tabs.map(t => this.querySelector('#' + CSS.escape(t.getAttribute('aria-controls'))));
      this.tabs.forEach((t, i) => {
        t.addEventListener('click', () => this.show(i));
        t.addEventListener('keydown', e => {
          const n = this.tabs.length; let k = null;
          const rtl = getComputedStyle(this).direction === 'rtl';
          if (e.key === 'ArrowRight') k = (i + (rtl ? -1 : 1) + n) % n;
          else if (e.key === 'ArrowLeft') k = (i + (rtl ? 1 : -1) + n) % n;
          else if (e.key === 'Home') k = 0;
          else if (e.key === 'End') k = n - 1;
          if (k == null) return;
          e.preventDefault(); this.show(k); this.tabs[k].focus();
        });
      });
      // The editor: selecting a Tab block opens that tab.
      this.addEventListener('shopify:block:select', e => {
        const i = this.tabs.findIndex(t => t === e.target || t.contains(e.target)); if (i > -1) this.show(i, true);
      });
    }
    fill(panel) {
      const tpl = panel && panel.querySelector(':scope > template'); if (!tpl) return;
      panel.appendChild(tpl.content.cloneNode(true)); tpl.remove();
      // Product cards drawn later get the theme's own picture and card starters.
      try { if (window.BlsLazyloadImg && window.BlsLazyloadImg.init) window.BlsLazyloadImg.init(panel); } catch (_) {}
      try { if (typeof window.initLazyloadItem === 'function') window.initLazyloadItem(); } catch (_) {}
      try { if (typeof window.initializeScrollAnimationTrigger === 'function') window.initializeScrollAnimationTrigger(panel, 'load'); } catch (_) {}
    }
    show(i, instant) {
      this.tabs.forEach((t, k) => {
        const on = k === i; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
        const p = this.panels[k]; if (!p) return;
        if (on) { this.fill(p); p.hidden = false; p.classList.toggle('is-in', !instant && !reduce()); }
        else { p.hidden = true; p.classList.remove('is-in'); }
      });
      const tab = this.tabs[i]; const list = tab && tab.parentNode;
      if (list && list.scrollWidth > list.clientWidth) list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: reduce() ? 'auto' : 'smooth' });
    }
  });

  /* ---------- <ms-autoplay data-seconds="5"> around an <mt-rail> ---------- */
  define('ms-autoplay', class extends HTMLElement {
    connectedCallback() {
      this.stop();
      const sec = Number(this.dataset.seconds) || 0;
      if (!sec || reduce() || inEditor()) return;
      const track = this.querySelector('[data-rail-track]'); if (!track) return;
      let hold = false, seen = false;
      const step = () => {
        if (hold || !seen || document.hidden) return;
        const max = track.scrollWidth - track.clientWidth; if (max < 4) return;
        const dir = getComputedStyle(track).direction === 'rtl' ? -1 : 1;
        const first = track.firstElementChild; const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
        const one = first ? first.getBoundingClientRect().width + gap : track.clientWidth;
        if (Math.abs(track.scrollLeft) >= max - 4) track.scrollTo({ left: 0, behavior: 'smooth' });
        else track.scrollBy({ left: dir * one, behavior: 'smooth' });
      };
      this._t = setInterval(step, sec * 1000);
      const on = () => { hold = true; }, off = () => { hold = false; };
      this.addEventListener('pointerenter', on); this.addEventListener('pointerleave', off);
      this.addEventListener('focusin', on); this.addEventListener('focusout', off);
      this.addEventListener('touchstart', on, { passive: true });
      if ('IntersectionObserver' in window) { this._io = new IntersectionObserver(es => { seen = es.some(e => e.isIntersecting); }); this._io.observe(this); } else seen = true;
    }
    stop() { clearInterval(this._t); this._io && this._io.disconnect(); }
    disconnectedCallback() { this.stop(); }
  });

  /* ---------- <ms-hover-list> ---------- */
  define('ms-hover-list', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      this.items = [...this.querySelectorAll('[data-hover-item]')];
      this.slides = [...this.querySelectorAll('[data-hover-slide]')];
      this.cta = this.querySelector('[data-hover-cta]');
      this.items.forEach((li, i) => {
        li.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.show(i); });
        li.addEventListener('focusin', () => this.show(i));
      });
      this.addEventListener('shopify:block:select', e => {
        const i = this.items.findIndex(li => li === e.target || li.contains(e.target));
        if (i > -1) { this.show(i); const li = this.items[i]; const list = li.parentNode; if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: li.offsetLeft, behavior: 'smooth' }); }
      });
    }
    show(i) {
      this.items.forEach((li, k) => li.classList.toggle('is-on', k === i));
      this.slides.forEach((s, k) => { const on = k === i; s.classList.toggle('is-on', on); s.tabIndex = -1; if (on) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true'); });
      const link = this.items[i] && this.items[i].querySelector('a[href]');
      if (this.cta && link) this.cta.href = link.href;
    }
  });

  /* ---------- <ms-locator> ---------- */
  define('ms-locator', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      this.stores = [...this.querySelectorAll('[data-store]')];
      this.map = this.querySelector('[data-store-map]');
      this.stores.forEach((s, i) => {
        const tab = s.querySelector('[data-store-tab]');
        tab && tab.addEventListener('click', () => this.show(i, true));
      });
      this.addEventListener('shopify:block:select', e => { const i = this.stores.findIndex(s => s === e.target || s.contains(e.target)); if (i > -1) this.show(i, true); });
      // The map is fetched when the section comes near the screen, never with the page.
      if (this.map && 'IntersectionObserver' in window) {
        const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); this._near = true; this.draw(); } }, { rootMargin: '300px 0px' });
        io.observe(this.map);
      } else { this._near = true; this.draw(); }
    }
    current() { return Math.max(0, this.stores.findIndex(s => s.classList.contains('is-on'))); }
    show(i, user) {
      const was = this.current();
      this.stores.forEach((s, k) => {
        const on = k === i; s.classList.toggle('is-on', on);
        const tab = s.querySelector('[data-store-tab]'); if (tab) tab.setAttribute('aria-expanded', String(on));
        const more = s.querySelector('[data-store-more]'); if (more) more.inert = !on;
      });
      if (i !== was || !this._drawn) this.draw();
    }
    draw() {
      if (!this.map || !this._near) return;
      const s = this.stores[this.current()]; const src = s && s.dataset.map;
      const frame = this.map.querySelector('iframe');
      if (!src) { if (frame) frame.remove(); this.map.removeAttribute('data-loading'); return; }
      if (frame && frame.getAttribute('src') === src) return;
      this._drawn = true;
      const f = document.createElement('iframe');
      f.title = (s.dataset.name || '') + ' – ' + (this.dataset.mapLabel || 'Map');
      f.loading = 'lazy'; f.referrerPolicy = 'no-referrer-when-downgrade'; f.setAttribute('allowfullscreen', '');
      this.map.setAttribute('data-loading', '');
      f.addEventListener('load', () => this.map.removeAttribute('data-loading'), { once: true });
      setTimeout(() => this.map.removeAttribute('data-loading'), 6000);
      f.src = src;
      if (frame) frame.replaceWith(f); else this.map.appendChild(f);
    }
  });

  /* ---------- bundle ---------- */
  const money = (root, cents) => {
    const fmt = root.dataset.moneyFormat;
    try { if (fmt && window.Shopify && typeof window.Shopify.formatMoney === 'function') return window.Shopify.formatMoney(cents, fmt); } catch (_) {}
    try { return new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency: root.dataset.currency || 'USD' }).format(cents / 100); } catch (_) { return (cents / 100).toFixed(2); }
  };
  const syncBundle = root => {
    const rows = [...root.querySelectorAll('[data-bundle-row]')];
    let total = 0, compare = 0; const ids = [];
    rows.forEach(row => {
      const check = row.querySelector('[data-bundle-check]');
      const select = row.querySelector('[data-bundle-variant]');
      const opt = select && select.tagName === 'SELECT' ? select.selectedOptions[0] : select;
      if (!opt) return;
      const d = opt.dataset; const available = d.available !== 'false';
      const price = row.querySelector('[data-bundle-price]');
      if (price && d.price) price.innerHTML = (d.compareHtml ? '<s>' + d.compareHtml + '</s>' : '') + d.price;
      if (check) { if (!available) check.checked = false; check.disabled = !available; }
      const on = available && (!check || check.checked);
      row.classList.toggle('is-off', !on);
      if (!on) return;
      ids.push(select.value); total += Number(d.cents) || 0; compare += Math.max(Number(d.compare) || 0, Number(d.cents) || 0);
    });
    root.dataset.items = ids.join(',');
    const pct = Math.min(90, Math.max(0, Number(root.dataset.discount) || 0));
    const min = Number(root.dataset.discountMin) || 2;
    const cut = pct && ids.length >= min ? Math.round(total * (100 - pct) / 100) : total;
    const sum = root.querySelector('[data-bundle-total]'); if (sum) sum.innerHTML = money(root, cut);
    const was = root.querySelector('[data-bundle-compare]'); if (was) was.innerHTML = compare > cut ? money(root, compare) : '';
    const count = root.querySelector('[data-bundle-count]'); if (count) count.textContent = ids.length;
    const btn = root.querySelector('[data-buy]'); if (btn && !root.hasAttribute('data-sample')) btn.disabled = !ids.length;
  };
  document.addEventListener('change', e => { const root = e.target.closest && e.target.closest('[data-ms-bundle]'); if (root) syncBundle(root); });
  const startBundles = scope => (scope || document).querySelectorAll('[data-ms-bundle]').forEach(syncBundle);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => startBundles()); else startBundles();
  document.addEventListener('shopify:section:load', e => startBundles(e.target));
})();
