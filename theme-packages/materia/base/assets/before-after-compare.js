/* Materia Themes. <ba-compare>: a before/after comparison (sections/before-and-after-image).
   Drag the handle (mouse, pen, finger), tap/click to jump (setting), follow the mouse (setting),
   keyboard on the handle (arrows, Page Up/Down, Home, End). The position is one CSS variable
   (--pos) written once per frame; the frame's box is read once when a drag starts. */
(() => {
  if (customElements.get('ba-compare')) return;
  const clamp = (v) => Math.max(0, Math.min(100, v));
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  class BaCompare extends HTMLElement {
    connectedCallback() {
      if (this._ready) return;
      this._ready = true;
      this.handle = this.querySelector('.bac__handle');
      this.vertical = this.dataset.orient === 'vertical';
      this.jump = this.dataset.jump !== 'false';
      this.follow = this.dataset.mode === 'hover';
      if (this.handle) this.handle.setAttribute('aria-orientation', this.vertical ? 'vertical' : 'horizontal');
      this.pos = clamp(parseFloat(this.dataset.start) || 50);
      this.paint(this.pos);
      this.ac = new AbortController();
      const o = { signal: this.ac.signal };
      this.addEventListener('pointerdown', (e) => this.down(e), o);
      this.addEventListener('pointermove', (e) => this.move(e), o);
      this.addEventListener('pointerup', (e) => this.up(e), o);
      this.addEventListener('pointercancel', (e) => this.up(e, true), o);
      this.addEventListener('pointerleave', () => { if (this.following) { this.following = false; this.classList.remove('is-following'); } }, o);
      this.addEventListener('click', (e) => this.click(e), o);
      this.addEventListener('dragstart', (e) => e.preventDefault(), o);
      this.handle?.addEventListener('keydown', (e) => this.key(e), o);
    }
    disconnectedCallback() { this.ac?.abort(); this._ready = false; cancelAnimationFrame(this.raf); }

    /* Position from a pointer event, with the box read once per gesture. */
    at(e) {
      const r = this.rect || this.getBoundingClientRect();
      return this.vertical ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
    }
    set(p) {
      this.pos = clamp(p);
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(this.pos); });
    }
    paint(p) {
      this.style.setProperty('--pos', p.toFixed(2) + '%');
      if (this.handle) this.handle.setAttribute('aria-valuenow', String(Math.round(p)));
      /* Labels give way when the handle is over them. */
      this.toggleAttribute('data-hide-before', p < 14);
      this.toggleAttribute('data-hide-after', p > 86);
    }
    /* Touch: drag from anywhere on a horizontal slider that isn't in a swipe carousel; otherwise only
       from the handle, so the page (or the carousel) keeps scrolling under the finger. */
    canStart(e) {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') return true;
      if (e.target.closest('.bac__handle')) return true;
      const carousel = this.closest('.bac[data-mobile="carousel"]') && window.innerWidth < 750;
      return !this.vertical && !carousel;
    }
    down(e) {
      if (e.button > 0 || !this.canStart(e)) return;
      this.rect = this.getBoundingClientRect();
      this.startX = e.clientX; this.startY = e.clientY;
      this.pid = e.pointerId; this.moved = false;
      this.onHandle = !!e.target.closest('.bac__handle');
      if (this.onHandle || !this.jump) { this.dragging = true; }
      else { this.dragging = true; }
      this.classList.add('is-dragging');
      try { this.setPointerCapture(e.pointerId); } catch (_) {}
      if (this.onHandle && e.pointerType !== 'mouse') e.preventDefault();
    }
    move(e) {
      if (this.dragging && e.pointerId === this.pid) {
        const d = this.vertical ? Math.abs(e.clientY - this.startY) : Math.abs(e.clientX - this.startX);
        if (!this.moved && d < 3 && !this.onHandle) return;
        if (!this.moved && !this.onHandle && !this.jump) {
          /* Without tap-to-jump a drag that starts on the picture still moves smoothly from where the handle is. */
          this.offset = this.pos - this.at(e);
        }
        this.moved = true;
        this.set(this.at(e) + (this.offset || 0));
        return;
      }
      if (this.follow && fine.matches && e.pointerType === 'mouse') {
        if (!this.following) { this.following = true; this.classList.add('is-following'); this.rect = this.getBoundingClientRect(); }
        this.set(this.at(e));
      }
    }
    up(e, cancelled) {
      if (!this.dragging || e.pointerId !== this.pid) return;
      this.dragging = false; this.offset = 0;
      this.classList.remove('is-dragging');
      try { this.releasePointerCapture(e.pointerId); } catch (_) {}
      this.justDragged = this.moved;
      if (!cancelled) setTimeout(() => { this.justDragged = false; }, 0);
      if (!this.follow) this.rect = null;
    }
    click(e) {
      if (this.justDragged || !this.jump || e.target.closest('.bac__handle')) return;
      this.rect = this.getBoundingClientRect();
      /* Animated by the CSS transition on --pos. */
      this.pos = clamp(this.at(e)); this.paint(this.pos);
      this.rect = null;
    }
    key(e) {
      const step = e.shiftKey ? 10 : 2;
      const back = this.vertical ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowDown'];
      const fwd = this.vertical ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowUp'];
      let p = null;
      if (back.includes(e.key)) p = this.pos - step;
      else if (fwd.includes(e.key)) p = this.pos + step;
      else if (e.key === 'PageDown') p = this.pos - 10;
      else if (e.key === 'PageUp') p = this.pos + 10;
      else if (e.key === 'Home') p = 0;
      else if (e.key === 'End') p = 100;
      if (p === null) return;
      e.preventDefault();
      this.pos = clamp(p); this.paint(this.pos);
    }
  }
  customElements.define('ba-compare', BaCompare);
})();
