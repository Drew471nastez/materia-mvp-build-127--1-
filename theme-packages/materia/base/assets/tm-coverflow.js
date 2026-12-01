/* Materia Themes. Testimonial – Coverflow (sections/tm-coverflow). One continuous position drives
   every card: --o (signed offset from the middle), --a (its size) and --x (horizontal step), written
   once per animation frame. Drag and swipe follow the pointer 1:1, a throw carries on and settles on
   the nearest card. Only the middle card's video plays; its neighbours load their metadata. */
(() => {
  if (customElements.get('tm-coverflow')) return;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stepX = (a) => 3 * (1 - Math.pow(0.75, a));

  class TmCoverflow extends HTMLElement {
    connectedCallback() {
      this.stage = this.querySelector('[data-stage]');
      this.cards = [...this.querySelectorAll('[data-card]')];
      this.dots = [...this.querySelectorAll('[data-dot]')];
      this.n = this.cards.length;
      if (!this.stage || !this.n) return;
      this.loop = this.dataset.loop === 'true' && this.n > 2;
      this.sides = parseInt(this.dataset.sides, 10) || 3;
      this.phone = matchMedia('(max-width: 749px)');
      this.cards.forEach((c) => c.removeAttribute('data-far'));
      this.rotateEvery = (parseInt(this.dataset.rotate, 10) || 0) * 1000;
      this.autoplay = this.dataset.autoplay === 'true';
      this.pos = this.target = parseInt(this.dataset.start, 10) || 0;
      this.center = -1;
      this.raf = 0; this.last = 0; this.ac = new AbortController();
      const o = { signal: this.ac.signal };
      this.phone.addEventListener('change', () => this.render(), o);
      this.stage.addEventListener('pointerdown', (e) => this.down(e), o);
      this.stage.addEventListener('click', (e) => this.click(e), Object.assign({ capture: true }, o));
      this.stage.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.go(this.target - 1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); this.go(this.target + 1); }
      }, o);
      this.querySelector('[data-prev]')?.addEventListener('click', () => this.go(this.target - 1), o);
      this.querySelector('[data-next]')?.addEventListener('click', () => this.go(this.target + 1), o);
      this.dots.forEach((d) => d.addEventListener('click', () => this.go(this.nearest(+d.dataset.dot)), o));
      ['pointerenter', 'focusin'].forEach((t) => this.addEventListener(t, () => { this.hover = true; this.schedule(); }, o));
      ['pointerleave', 'focusout'].forEach((t) => this.addEventListener(t, () => { this.hover = false; this.schedule(); }, o));
      document.addEventListener('visibilitychange', () => this.schedule(), o);
      document.addEventListener('shopify:block:select', (e) => {
        const i = this.cards.findIndex((c) => c.contains(e.target) || c === e.target);
        if (i > -1) { this.editorHold = true; this.go(this.nearest(i)); }
      }, o);
      document.addEventListener('shopify:block:deselect', () => { this.editorHold = false; this.schedule(); }, o);
      this.io = new IntersectionObserver((en) => {
        this.inView = en[0].isIntersecting;
        if (this.inView) this.media(); else this.pauseAll();
        this.schedule();
      }, { rootMargin: '200px 0px' });
      this.io.observe(this);
      this.render();
      this.settled();
    }
    disconnectedCallback() {
      this.ac?.abort(); this.io?.disconnect(); cancelAnimationFrame(this.raf); clearTimeout(this.timer);
    }
    // Index of card i closest to the current target (loop picks the short way round).
    nearest(i) {
      if (!this.loop) return i;
      const base = Math.round(this.target);
      let d = (((i - base) % this.n) + this.n) % this.n;
      if (d > this.n / 2) d -= this.n;
      return base + d;
    }
    clampPos(p) { return this.loop ? p : Math.max(0, Math.min(this.n - 1, p)); }
    go(t) {
      this.target = this.clampPos(Math.round(t));
      this.animate();
      this.schedule();
    }
    animate() {
      if (this.raf) return;
      this.last = performance.now();
      const tick = (now) => {
        const dt = Math.min(64, now - this.last); this.last = now;
        if (!this.dragging) {
          if (reduced()) this.pos = this.target;
          else this.pos = this.target + (this.pos - this.target) * Math.exp(-dt / 85);
          if (Math.abs(this.pos - this.target) < 0.0005) this.pos = this.target;
        }
        this.render();
        if (this.dragging || this.pos !== this.target) this.raf = requestAnimationFrame(tick);
        else { this.raf = 0; this.settled(); }
      };
      this.raf = requestAnimationFrame(tick);
    }
    render() {
      const n = this.n, p = this.pos;
      const sides = this.phone.matches ? 1 : this.sides;
      const fadeEnd = this.loop ? Math.min(sides + 1, n / 2) : sides + 1;
      const fadeStart = Math.max(0, Math.min(sides, fadeEnd - 1.2));
      let best = 0, bestA = 1e9;
      for (let i = 0; i < n; i++) {
        let o = i - p;
        if (this.loop) { o = ((o % n) + n) % n; if (o > n / 2) o -= n; }
        const a = Math.abs(o);
        const c = this.cards[i], st = c.style;
        st.setProperty('--o', o.toFixed(4));
        st.setProperty('--a', a.toFixed(4));
        st.setProperty('--x', (Math.sign(o) * stepX(a)).toFixed(4));
        st.zIndex = String(100 - Math.round(a * 10));
        // Cards fade in and out continuously at the edge of the visible range, so a card
        // entering (or wrapping round when looping) never pops in.
        const fade = Math.max(0, Math.min(1, (fadeEnd - a) / (fadeEnd - fadeStart)));
        st.setProperty('--fade', fade.toFixed(3));
        const out = fade <= 0;
        if (out !== c.hasAttribute('data-out')) c.toggleAttribute('data-out', out);
        if (a < bestA) { bestA = a; best = i; }
      }
      if (best !== this.center) {
        if (this.center > -1) this.cards[this.center].removeAttribute('data-center');
        this.cards[best].setAttribute('data-center', '');
        this.dots.forEach((d, j) => d.setAttribute('aria-current', j === best ? 'true' : 'false'));
        this.center = best;
      }
    }
    settled() {
      const idx = ((Math.round(this.target) % this.n) + this.n) % this.n;
      this.cards.forEach((c, i) => {
        c.setAttribute('aria-hidden', i === idx ? 'false' : 'true');
        c.querySelectorAll('a, button').forEach((el) => { el.tabIndex = i === idx ? 0 : -1; });
        if (i !== idx) this.stop(c);
      });
      this.media();
    }
    // Middle card ± 1 get their <video> (metadata only); the middle one plays muted when autoplay is on.
    media() {
      if (!this.inView) return;
      const idx = ((Math.round(this.target) % this.n) + this.n) % this.n;
      [-1, 0, 1].forEach((d) => {
        const i = this.loop ? (idx + d + this.n) % this.n : idx + d;
        const c = this.cards[i]; if (!c) return;
        const v = this.video(c);
        if (v && d === 0 && this.autoplay && !c.classList.contains('is-playing')) {
          v.muted = true; v.loop = true;
          v.play().then(() => v.classList.add('is-on')).catch(() => {});
        }
      });
    }
    video(c) {
      let v = c.querySelector('video');
      if (v) return v;
      const tpl = c.querySelector('template[data-src]');
      if (!tpl) return null;
      const frag = tpl.content.cloneNode(true);
      v = frag.querySelector('video'); if (!v) return null;
      v.removeAttribute('controls'); v.removeAttribute('autoplay');
      v.playsInline = true; v.preload = 'metadata'; v.muted = true;
      c.querySelector('[data-media]').appendChild(frag);
      return c.querySelector('video');
    }
    stop(c) {
      const v = c.querySelector('video');
      if (v) { v.pause(); v.muted = true; v.classList.remove('is-on'); }
      c.classList.remove('is-playing');
    }
    pauseAll() { this.cards.forEach((c) => this.stop(c)); }
    playWithSound(c) {
      const v = this.video(c); if (!v) return;
      this.cards.forEach((o) => { if (o !== c) this.stop(o); });
      v.muted = false; v.loop = true;
      c.classList.add('is-playing');
      v.play().then(() => v.classList.add('is-on')).catch(() => { v.muted = true; v.play().then(() => v.classList.add('is-on')).catch(() => {}); });
      this.schedule();
    }
    click(e) {
      if (this.moved) { e.preventDefault(); e.stopPropagation(); this.moved = false; return; }
      const card = e.target.closest('[data-card]');
      if (!card || e.target.closest('[data-prev],[data-next]')) return;
      const i = this.cards.indexOf(card);
      if (i !== this.center) { e.preventDefault(); this.go(this.nearest(i)); return; }
      if (e.target.closest('[data-play]')) { e.preventDefault(); this.playWithSound(card); return; }
      if (card.classList.contains('is-playing') && !e.target.closest('a')) {
        const v = card.querySelector('video'); if (v) { v.paused ? v.play() : v.pause(); }
      }
    }
    down(e) {
      if (e.button !== 0 || e.target.closest('[data-prev],[data-next]')) return;
      this.px = e.clientX; this.py = e.clientY; this.startPos = this.pos; this.moved = false; this.tracking = true;
      this.samples = [{ t: e.timeStamp, x: e.clientX }];
      const w = this.cards[0].offsetWidth || 300;
      const sp = parseFloat(getComputedStyle(this).getPropertyValue('--spx')) || 1;
      this.pxPer = w * stepX(1) * sp;
      const move = (ev) => {
        if (!this.tracking) return;
        const dx = ev.clientX - this.px, dy = ev.clientY - this.py;
        if (!this.dragging) {
          if (Math.abs(dx) < 4 || Math.abs(dx) < Math.abs(dy)) return;
          this.dragging = true; this.moved = true; this.classList.add('is-dragging');
          try { this.stage.setPointerCapture(ev.pointerId); } catch (_) {}
          this.animate();
        }
        ev.preventDefault();
        this.pos = this.clampSoft(this.startPos - dx / this.pxPer);
        this.render();
        this.samples.push({ t: ev.timeStamp, x: ev.clientX });
        if (this.samples.length > 6) this.samples.shift();
      };
      const up = (ev) => {
        this.tracking = false;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        if (!this.dragging) return;
        this.dragging = false; this.classList.remove('is-dragging');
        const s = this.samples, a = s[0], b = s[s.length - 1];
        const v = b.t > a.t && ev.timeStamp - b.t < 80 ? (b.x - a.x) / (b.t - a.t) : 0; // px per ms
        let t = this.pos - (v * 110) / this.pxPer;
        const from = Math.round(this.startPos);
        if (Math.abs(this.pos - this.startPos) > 0.08 && Math.round(t) === from) t = from + Math.sign(this.pos - this.startPos);
        t = Math.max(from - 2, Math.min(from + 2, t));
        this.go(t);
      };
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    }
    clampSoft(p) {
      if (this.loop) return p;
      if (p < 0) return p * 0.35;
      if (p > this.n - 1) return this.n - 1 + (p - (this.n - 1)) * 0.35;
      return p;
    }
    schedule() {
      clearTimeout(this.timer);
      if (!this.rotateEvery || this.hover || this.dragging || this.editorHold || !this.inView || document.hidden || reduced()) return;
      if (this.cards.some((c) => c.classList.contains('is-playing'))) return;
      this.timer = setTimeout(() => {
        if (!this.loop && Math.round(this.target) >= this.n - 1) this.go(0); else this.go(this.target + 1);
      }, this.rotateEvery);
    }
  }
  customElements.define('tm-coverflow', TmCoverflow);
})();
