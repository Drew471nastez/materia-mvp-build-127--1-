/* Materia Themes. <nav-dots>: the theme's one pagination control for carousels.
   Two ways to drive it:
   1. A carousel sets its state: el.set(index, count) (or the data-count / data-index attributes) and
      listens for the bubbling "nav-dots:go" event ({detail: {index}}) to move itself.
   2. Standalone: data-track="<selector>" (looked up inside the closest [data-nav-scope], else the parent)
      binds to a horizontal scroll-snap track; pages, the current page and clicks are handled here.
   Styles (data-style): dots (active dot stretches into a pill), bars, line (segments that fill), numbers.
   Buttons say "<label> N" and the current one carries aria-current; hidden when there is one page. */
(() => {
  if (customElements.get('nav-dots')) return;
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  class NavDots extends HTMLElement {
    static get observedAttributes() { return ['data-count', 'data-index']; }
    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
      this.addEventListener('click', this._click = e => {
        const b = e.target.closest('[data-nav-dot]'); if (!b || !this.contains(b)) return;
        const index = +b.dataset.navDot;
        if (this._track) this._scrollTo(index);
        this.dispatchEvent(new CustomEvent('nav-dots:go', { bubbles: true, detail: { index } }));
      });
      const sel = this.dataset.track;
      if (sel && !this._track) {
        const scope = this.closest('[data-nav-scope]') || this.parentElement;
        const t = scope && scope.querySelector(sel);
        if (t) this._bind(t);
      }
      this._draw();
    }
    disconnectedCallback() {
      if (this._click) this.removeEventListener('click', this._click);
      if (this._track) { this._track.removeEventListener('scroll', this._ask); this._ro && this._ro.disconnect(); this._track = null; }
    }
    attributeChangedCallback() { this._draw(); }
    set(index, count) {
      if (count != null && String(count) !== this.dataset.count) this.dataset.count = String(count);
      if (String(index) !== this.dataset.index) this.dataset.index = String(index);
    }
    _draw() {
      const count = Math.max(0, Math.min(50, parseInt(this.dataset.count || '0', 10) || 0));
      const index = Math.max(0, Math.min(count - 1, parseInt(this.dataset.index || '0', 10) || 0));
      this.hidden = count < 2;
      this.style.setProperty('--nd-count', count);
      this.style.setProperty('--nd-index', index);
      if (this.childElementCount !== count) {
        const label = this.dataset.label || (window.mtUiStrings||{}).go_to_slide || 'Go to slide';
        const numbers = this.dataset.style === 'numbers';
        const frag = document.createDocumentFragment();
        for (let i = 0; i < count; i++) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'nav-dots__btn'; b.dataset.navDot = String(i);
          b.setAttribute('aria-label', label + ' ' + (i + 1));
          if (numbers) b.textContent = String(i + 1).padStart(2, '0');
          frag.appendChild(b);
        }
        this.replaceChildren(frag);
      }
      for (const b of this.children) {
        const on = +b.dataset.navDot === index;
        b.classList.toggle('is-on', on);
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      }
    }
    _bind(track) {
      this._track = track;
      let frame = 0;
      this._ask = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; this._sync(); }); };
      track.addEventListener('scroll', this._ask, { passive: true });
      if ('ResizeObserver' in window) { this._ro = new ResizeObserver(this._ask); this._ro.observe(track); }
      this._sync();
    }
    _metrics() {
      const t = this._track, max = Math.max(0, t.scrollWidth - t.clientWidth);
      const pages = max > 4 ? Math.min(12, Math.ceil(t.scrollWidth / t.clientWidth - 0.05)) : 0;
      return { t, max, pages };
    }
    _sync() {
      const { t, max, pages } = this._metrics();
      const pos = Math.abs(t.scrollLeft);
      this.set(pages < 2 ? 0 : Math.round((pos / (max || 1)) * (pages - 1)), pages);
    }
    _scrollTo(i) {
      const { t, max, pages } = this._metrics();
      const dir = getComputedStyle(t).direction === 'rtl' ? -1 : 1;
      t.scrollTo({ left: dir * (pages < 2 ? 0 : (max * i) / (pages - 1)), behavior: reduce() ? 'auto' : 'smooth' });
    }
  }
  customElements.define('nav-dots', NavDots);
})();
