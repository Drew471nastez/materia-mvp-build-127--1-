/* Materia Themes. Moved from sections/gallery-images.liquid. */
  if (!customElements.get('gallery-images')) {
    customElements.define('gallery-images', class extends HTMLElement {
      connectedCallback() {
        if (this._ready) return; this._ready = true;
        this.list = this.querySelector('[data-list]');
        const prev = this.querySelector('[data-prev]'), next = this.querySelector('[data-next]');
        if (this.dataset.layout === 'carousel' && this.list && prev && next) {
          const step = dir => { const item = this.list.querySelector('.gim__item'); if (!item) return; const gap = parseFloat(getComputedStyle(this.list).columnGap) || 0; this.list.scrollBy({ left: dir * (item.offsetWidth + gap), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
          prev.addEventListener('click', () => step(-1)); next.addEventListener('click', () => step(1));
          let raf = 0;
          const sync = () => { raf = 0; const max = this.list.scrollWidth - this.list.clientWidth; const x = Math.abs(this.list.scrollLeft); this.toggleAttribute('data-fits', max < 2); prev.disabled = x < 2; next.disabled = x > max - 2; };
          this.list.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
          if ('ResizeObserver' in window) new ResizeObserver(sync).observe(this.list);
          sync();
        }
        this.lb = this.querySelector('[data-lb]');
        if (!this.lb) return;
        this.tiles = [...this.querySelectorAll('[data-open]')];
        this.img = this.lb.querySelector('[data-lb-img]'); this.cap = this.lb.querySelector('[data-lb-cap]');
        this.tiles.forEach((t, k) => {
          t.addEventListener('click', () => this.open(k, t));
          // The large picture is fetched as soon as the tile is pointed at, so the lightbox opens with it ready.
          const warm = () => { if (!t._warm) { t._warm = new Image(); t._warm.src = t.dataset.full; } };
          t.addEventListener('pointerenter', warm, { once: true }); t.addEventListener('focus', warm, { once: true }); t.addEventListener('touchstart', warm, { once: true, passive: true });
        });
        this.lb.querySelector('[data-lb-close]').addEventListener('click', () => this.close());
        this.lb.querySelector('[data-lb-prev]').addEventListener('click', () => this.show(this.i - 1));
        this.lb.querySelector('[data-lb-next]').addEventListener('click', () => this.show(this.i + 1));
        this.lb.addEventListener('click', e => { if (e.target === this.lb || e.target.matches('[data-lb-stage]')) this.close(); });
        this.lb.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
        this.lb.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') this.show(this.i - 1); if (e.key === 'ArrowRight') this.show(this.i + 1); });
        let x0 = null;
        this.lb.addEventListener('pointerdown', e => { x0 = e.clientX; });
        this.lb.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50) this.show(this.i + (dx < 0 ? 1 : -1)); });
      }
      open(k, from) {
        this._from = from; this.lb.toggleAttribute('data-single', this.tiles.length < 2);
        this.show(k, true); this.lb.showModal();
      }
      show(k, instant) {
        const n = this.tiles.length; if (!n) return;
        this.i = (k + n) % n; const t = this.tiles[this.i];
        const set = () => { this.img.src = t.dataset.full; this.img.alt = t.dataset.caption || ''; this.cap.textContent = t.dataset.caption || ''; this.img.classList.remove('is-swap'); };
        if (instant) return set();
        this.img.classList.add('is-swap'); clearTimeout(this._sw); this._sw = setTimeout(set, 160);
      }
      close() {
        const lb = this.lb; if (!lb.open || lb.classList.contains('is-closing')) return;
        const done = () => { lb.classList.remove('is-closing'); lb.close(); if (this._from) this._from.focus({ preventScroll: true }); };
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
        lb.classList.add('is-closing'); setTimeout(done, 200);
      }
    });
  }
