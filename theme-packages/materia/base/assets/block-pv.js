/* Product information block "Product videos" (snippets/pib-videos.liquid). */
if (!customElements.get('pib-videos')) {
  customElements.define('pib-videos', class extends HTMLElement {
    connectedCallback() {
      if (this._ready) return; this._ready = true;
      this.track = this.querySelector('[data-track]');
      this.cards = [...this.querySelectorAll('[data-card]')];
      this.prev = this.querySelector('[data-prev]'); this.next = this.querySelector('[data-next]');
      this.dots = this.querySelector('[data-dots]'); this.lb = this.querySelector('[data-lb]');
      this.popup = this.dataset.popup !== 'false'; this.auto = this.dataset.autoplay !== 'false';
      this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const step = dir => this.track.scrollBy({ left: dir * this.pageWidth(), behavior: this.calm ? 'auto' : 'smooth' });
      this.prev && this.prev.addEventListener('click', () => step(-1));
      this.next && this.next.addEventListener('click', () => step(1));
      let raf = 0; this.track.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; this.sync(); }); }, { passive: true });
      if ('ResizeObserver' in window) new ResizeObserver(() => this.measure()).observe(this.track); else addEventListener('resize', () => this.measure());
      this.cards.forEach((card, i) => card.querySelector('[data-open]').addEventListener('click', e => { if (this._dragged) { e.preventDefault(); return; } this.popup && this.lb ? this.open(i) : this.inline(card); }));
      this.drag(); this.previews(); this.lightbox(); this.measure();
    }
    pageWidth() { const c = this.cards[0]; if (!c) return this.track.clientWidth; const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0; const w = c.offsetWidth + gap; return Math.max(w, Math.floor((this.track.clientWidth + gap) / w) * w); }
    measure() {
      const t = this.track, scrolls = t.scrollWidth - t.clientWidth > 4;
      if (this.prev) this.prev.hidden = !scrolls; if (this.next) this.next.hidden = !scrolls;
      if (this.dots && this.dots.tagName === 'NAV-DOTS') {
        // The theme's shared dots (snippets/nav-dots): give it the page count; it says which page was asked for.
        const pages = scrolls ? Math.ceil((t.scrollWidth - t.clientWidth) / this.pageWidth() - 0.05) + 1 : 0;
        if (!this._navGo) this.dots.addEventListener('nav-dots:go', this._navGo = e => t.scrollTo({ left: e.detail.index * this.pageWidth(), behavior: this.calm ? 'auto' : 'smooth' }));
        this.dots.dataset.count = String(pages);
      } else if (this.dots) {
        const pages = scrolls ? Math.ceil((t.scrollWidth - t.clientWidth) / this.pageWidth() - 0.05) + 1 : 0;
        this.dots.hidden = pages < 2;
        if (this.dots.children.length !== pages) {
          this.dots.textContent = '';
          for (let i = 0; i < pages; i++) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pv__dot'; b.setAttribute('aria-label', String(i + 1)); b.addEventListener('click', () => t.scrollTo({ left: i * this.pageWidth(), behavior: this.calm ? 'auto' : 'smooth' })); this.dots.appendChild(b); }
        }
      }
      this.sync();
    }
    sync() {
      const t = this.track, max = t.scrollWidth - t.clientWidth, x = Math.abs(t.scrollLeft);
      if (this.prev) this.prev.disabled = x < 4; if (this.next) this.next.disabled = x > max - 4;
      if (this.dots && this.dots.tagName === 'NAV-DOTS') { const n = +this.dots.dataset.count || 0; this.dots.dataset.index = String(n < 2 ? 0 : (x > max - 4 ? n - 1 : Math.min(n - 1, Math.round(x / this.pageWidth())))); }
      else if (this.dots && this.dots.children.length) { const n = this.dots.children.length; const at = x > max - 4 ? n - 1 : Math.min(n - 1, Math.round(x / this.pageWidth())); [...this.dots.children].forEach((d, i) => d.setAttribute('aria-current', String(i === at))); }
    }
    // Mouse drag (touch scrolls natively); a drag never opens a video.
    drag() {
      const t = this.track; let x0 = null, s0 = 0;
      // One mouse-drag engine for every row (global.js): it drags, glides and settles; touch stays native.
      t.setAttribute('data-drag-scroll', '');
      t.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button) return; x0 = e.clientX; s0 = t.scrollLeft; this._dragged = false; });
      addEventListener('pointermove', e => { if (x0 == null) return; const dx = e.clientX - x0; if (!this._dragged && Math.abs(dx) < 6) return; this._dragged = true; t.classList.add('is-drag'); t.scrollLeft = s0 - dx; });
      addEventListener('pointerup', () => { if (x0 == null) return; x0 = null; if (!this._dragged) return; t.classList.remove('is-drag'); const w = this.pageWidth() / Math.max(1, Math.round(this.pageWidth() / (this.cards[0].offsetWidth + (parseFloat(getComputedStyle(t).columnGap) || 0)))); t.scrollTo({ left: Math.round(t.scrollLeft / w) * w, behavior: this.calm ? 'auto' : 'smooth' }); setTimeout(() => { this._dragged = false; }, 60); });
      t.addEventListener('dragstart', e => e.preventDefault());
    }
    // Muted previews play only while their card is on screen.
    previews() {
      const list = [...this.querySelectorAll('.pv__preview')]; if (!list.length || this.calm || !('IntersectionObserver' in window)) return;
      const io = new IntersectionObserver(es => es.forEach(e => { const v = e.target; if (e.isIntersecting && !this.lb.open) { v.muted = true; const p = v.play(); p && p.then(() => v.classList.add('is-playing')).catch(() => {}); } else { v.pause(); } }), { threshold: 0.6 });
      list.forEach(v => { v.removeAttribute('controls'); v.addEventListener('playing', () => v.classList.add('is-playing')); io.observe(v); });
      this._previews = list;
    }
    media(card, autoplay) {
      const btn = card.querySelector('[data-open]'), tpl = card.querySelector('template[data-hosted]');
      if (tpl) { const v = tpl.content.querySelector('video').cloneNode(true); v.controls = true; v.playsInline = true; if (autoplay) { v.autoplay = true; } return v; }
      const u = btn.dataset.url || ''; let src = '';
      const yt = u.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([A-Za-z0-9_-]{6,})/i), vm = u.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
      if (yt) src = 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?rel=0&playsinline=1&autoplay=' + (autoplay ? 1 : 0);
      else if (vm) src = 'https://player.vimeo.com/video/' + vm[1] + '?title=0&byline=0&portrait=0&autoplay=' + (autoplay ? 1 : 0);
      if (!src) return null;
      const f = document.createElement('iframe'); f.src = src; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.setAttribute('allowfullscreen', ''); f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = btn.getAttribute('aria-label') || 'Video'; return f;
    }
    inline(card) {
      if (card.classList.contains('is-inline')) return;
      this.cards.forEach(c => { if (c !== card) this.stopInline(c); });
      const m = this.media(card, true); if (!m) return; m.classList.add('pv__inline'); card.appendChild(m); card.classList.add('is-inline');
      if (m.tagName === 'VIDEO') { const p = m.play(); p && p.catch(() => {}); }
    }
    stopInline(card) { const m = card.querySelector('.pv__inline'); if (m) { m.remove(); card.classList.remove('is-inline'); } }
    lightbox() {
      const lb = this.lb; if (!lb) return; this.stage = lb.querySelector('[data-stage]');
      lb.querySelector('[data-close]').addEventListener('click', () => this.close());
      lb.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
      lb.addEventListener('click', e => { if (e.target === lb) this.close(); });
      const pv = lb.querySelector('[data-lb-prev]'), nx = lb.querySelector('[data-lb-next]');
      pv.addEventListener('click', () => this.show(this.at - 1)); nx.addEventListener('click', () => this.show(this.at + 1));
      if (this.cards.length < 2) { pv.hidden = true; nx.hidden = true; }
      document.addEventListener('keydown', e => { if (!lb.open || e.target.closest?.('video')) return; if (e.key === 'ArrowLeft') this.show(this.at - 1); else if (e.key === 'ArrowRight') this.show(this.at + 1); });
      // Swipe: sideways for the next video, down to close.
      let x0 = null, y0 = 0;
      lb.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      lb.addEventListener('touchend', e => { if (x0 == null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) this.show(this.at + (dx < 0 ? 1 : -1)); else if (dy > 90 && dy > Math.abs(dx) * 1.5) this.close(); }, { passive: true });
    }
    open(i) {
      this._previews && this._previews.forEach(v => v.pause());
      this._opener = this.cards[i].querySelector('[data-open]');
      this.show(i, true);
      if (!this.lb.open) { this.lb.showModal(); document.documentElement.style.overflow = 'hidden'; this.lb.querySelector('[data-close]').focus({ preventScroll: true }); }
    }
    show(i, first) {
      const n = this.cards.length; if (!first && n < 2) return; i = (i + n) % n; this.at = i;
      const card = this.cards[i], btn = card.querySelector('[data-open]'), m = this.media(card, this.auto);
      const r = parseFloat(btn.dataset.aspect) || (btn.dataset.type === 'external' ? 16 / 9 : parseFloat(getComputedStyle(card).aspectRatio.split('/').reduce((a, b) => a / b)) || 9 / 16);
      this.stage.style.setProperty('--pv-lb-ratio', String(r)); this.stage.style.setProperty('--pv-lb-ratio-n', String(r));
      this.stage.textContent = ''; if (m) { this.stage.appendChild(m); if (m.tagName === 'VIDEO' && this.auto) { const p = m.play(); p && p.catch(() => {}); } }
    }
    close() {
      const lb = this.lb; if (!lb.open || lb.classList.contains('is-closing')) return;
      const done = () => { lb.classList.remove('is-closing'); this.stage.textContent = ''; lb.close(); document.documentElement.style.overflow = ''; this._opener && this._opener.focus({ preventScroll: true }); };
      if (this.calm) return done();
      lb.classList.add('is-closing'); setTimeout(done, 220);
    }
  });
}
