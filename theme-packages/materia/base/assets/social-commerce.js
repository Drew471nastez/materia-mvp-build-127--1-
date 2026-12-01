/* Materia Themes. Shared viewer for the Instagram shop and Shoppable video sections.
   <sc-shop> sits inside a section. It holds one <template data-sc-item> per post or video and one
   <dialog data-sc-dialog>. Any [data-sc-open="N"] inside the same section opens item N:
   - the item's media (video with sound and controls, an embedded YouTube/Vimeo, or a picture) and
   - its product panel (snippets/sc-product: price, options, Add to cart through <mt-buy>).
   Previous/next buttons, arrow keys, swipe (phones: up/down or sideways) move between items.
   The native modal <dialog> keeps focus inside and closes on Esc; focus returns to the card.
   It also plays card videos marked [data-sc-autoplay] only while they are on screen, and gives
   [data-sc-track] rows mouse drag, arrows and dots. */
(() => {
  if (customElements.get('sc-shop')) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const saveData = !!(navigator.connection && navigator.connection.saveData);

  /* Card videos: play muted while on screen, pause off screen (never with reduced motion or data saver). */
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting && !reduced.matches && !saveData && !v.closest('[data-sc-paused]')) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        const p = v.play(); if (p && p.catch) p.catch(() => {});
      } else if (!v.paused) v.pause();
    }
  }, { threshold: 0.4 }) : null;

  /* Mouse drag on a scroll-snap row (touch scrolls natively). A drag never counts as a click. */
  function bindTrack(track) {
    if (track._scBound) return; track._scBound = true;
    let down = false, x0 = 0, s0 = 0, moved = false, last = 0, vx = 0, lt = 0;
    // One mouse-drag engine for every row (global.js): it drags, glides and settles; touch stays native.
    track.setAttribute('data-drag-scroll', '');
    track.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      down = true; moved = false; x0 = e.clientX; s0 = track.scrollLeft; last = e.clientX; lt = e.timeStamp; vx = 0;
    });
    track.addEventListener('pointermove', e => {
      if (!down) return; const dx = e.clientX - x0;
      if (!moved && Math.abs(dx) < 6) return;
      if (!moved) { moved = true; track.classList.add('is-dragging'); try { track.setPointerCapture(e.pointerId); } catch (_) {} }
      track.scrollLeft = s0 - dx;
      const dt = e.timeStamp - lt; if (dt > 0) vx = (e.clientX - last) / dt; last = e.clientX; lt = e.timeStamp;
    });
    const end = () => {
      if (!down) return; down = false;
      if (!moved) return;
      track._scMovedAt = performance.now();
      track.classList.remove('is-dragging');
      const fling = Math.max(-track.clientWidth * .5, Math.min(track.clientWidth * .5, -vx * 120)); track.scrollBy({ left: fling, behavior: reduced.matches ? 'auto' : 'smooth' });
    };
    track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
    track.addEventListener('click', e => { if (track._scMovedAt && performance.now() - track._scMovedAt < 250) { e.preventDefault(); e.stopPropagation(); } }, true);
    track.addEventListener('dragstart', e => e.preventDefault());
    const root = track.closest('[data-sc-rail]');
    if (root) {
      const step = dir => { const card = track.querySelector('[data-sc-card]'); const w = card ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 0) : track.clientWidth; track.scrollBy({ left: dir * w, behavior: reduced.matches ? 'auto' : 'smooth' }); };
      const prev = root.querySelector('[data-sc-prev]'), next = root.querySelector('[data-sc-next]');
      prev && prev.addEventListener('click', () => step(-1)); next && next.addEventListener('click', () => step(1));
      const sync = () => {
        const max = track.scrollWidth - track.clientWidth - 2;
        if (prev) prev.disabled = track.scrollLeft <= 2;
        if (next) next.disabled = track.scrollLeft >= max;
        root.toggleAttribute('data-sc-fits', max <= 0);
      };
      track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
      if (window.ResizeObserver) new ResizeObserver(sync).observe(track);
      sync();
    }
  }

  customElements.define('sc-shop', class extends HTMLElement {
    connectedCallback() {
      if (this._on) return; this._on = true;
      this.section = this.closest('.shopify-section') || this.parentElement;
      this.dialog = this.querySelector('[data-sc-dialog]');
      this.items = [...this.querySelectorAll('template[data-sc-item]')];
      this.index = 0;
      this.section.querySelectorAll('video[data-sc-autoplay]').forEach(v => io && io.observe(v));
      this.section.querySelectorAll('[data-sc-track]').forEach(bindTrack);
      if (!this.dialog || !this.items.length) return;
      this.stage = this.dialog.querySelector('[data-sc-stage]');
      this.panel = this.dialog.querySelector('[data-sc-panel]');
      this.counter = this.dialog.querySelector('[data-sc-count]');
      this.onOpen = e => {
        const t = e.target.closest('[data-sc-open]');
        if (!t || !this.section.contains(t) || t.closest('a[href]:not([data-sc-open])') || e.target.closest('[data-sc-skip]')) return;
        if (e.target.closest('[data-msr-play]') || e.target.closest('[data-sv-cta]')) return;
        e.preventDefault(); this.trigger = t; this.open(Number(t.dataset.scOpen) || 0);
      };
      this.section.addEventListener('click', this.onOpen);
      this.section.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-sc-open]:not(button):not(a)')) { e.preventDefault(); this.trigger = e.target; this.open(Number(e.target.dataset.scOpen) || 0); }
      });
      this.dialog.querySelector('[data-sc-close]')?.addEventListener('click', () => this.close());
      this.dialog.querySelector('[data-sc-prev-item]')?.addEventListener('click', () => this.go(-1));
      this.dialog.querySelector('[data-sc-next-item]')?.addEventListener('click', () => this.go(1));
      this.dialog.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
      this.dialog.addEventListener('click', e => { if (e.target === this.dialog) this.close(); });
      this.dialog.addEventListener('keydown', e => {
        if (e.target.closest('select, input, textarea')) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); this.go(1); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); this.go(-1); }
      });
      /* Swipe between items on touch screens; a vertical swipe on the media also changes item (reels feel). */
      let sx = 0, sy = 0, st = 0;
      this.stage.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = e.timeStamp; }, { passive: true });
      this.stage.addEventListener('touchend', e => {
        const t = e.changedTouches[0]; const dx = t.clientX - sx, dy = t.clientY - sy;
        if (e.timeStamp - st > 700) return;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) this.go(dx < 0 ? 1 : -1);
        else if (Math.abs(dy) > 60) this.go(dy < 0 ? 1 : -1);
      }, { passive: true });
      // Aborted when the editor removes this viewer, so redraws don't pile up document listeners.
      this._ac = new AbortController();
      document.addEventListener('shopify:section:unload', e => { if (e.target.contains(this)) this.close(true); }, { signal: this._ac.signal });
    }
    disconnectedCallback() { if (this.section && this.onOpen) this.section.removeEventListener('click', this.onOpen); this._ac && this._ac.abort(); }
    fill(i) {
      const n = this.items.length; this.index = (i + n) % n;
      const frag = this.items[this.index].content.cloneNode(true);
      const media = frag.querySelector('[data-sc-media]'), panel = frag.querySelector('[data-sc-panel-content]');
      this.stage.replaceChildren(); this.panel.replaceChildren();
      if (media) {
        const d = media.dataset; let el;
        if (d.kind === 'video' && d.src) {
          el = document.createElement('video');
          Object.assign(el, { src: d.src, controls: true, playsInline: true, loop: true, preload: 'auto' });
          el.setAttribute('playsinline', ''); if (d.poster) el.poster = d.poster;
          if (!reduced.matches) { el.autoplay = true; el.addEventListener('loadeddata', () => { const p = el.play(); if (p && p.catch) p.catch(() => { el.muted = true; el.play().catch(() => {}); }); }, { once: true }); }
        } else if (d.kind === 'embed' && d.embed) {
          el = document.createElement('iframe');
          el.src = d.embed; el.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; el.allowFullscreen = true; el.title = d.alt || '';
        } else if (d.image) {
          el = document.createElement('img'); el.src = d.image; el.alt = d.alt || ''; el.decoding = 'async';
          if (d.srcset) { el.srcset = d.srcset; el.sizes = '(min-width: 750px) 60vw, 100vw'; }
        }
        if (el) { el.className = 'sc-viewer__media-el'; this.stage.appendChild(el); }
      }
      if (panel) this.panel.appendChild(panel);
      this.dialog.toggleAttribute('data-sc-no-panel', !panel || !panel.querySelector('.sc-prod, [data-sc-caption]'));
      if (this.counter) this.counter.textContent = (this.index + 1) + ' / ' + n;
      this.dialog.toggleAttribute('data-sc-single', n < 2);
      this.panel.scrollTop = 0;
    }
    open(i) {
      this.section.setAttribute('data-sc-paused', '');
      this.section.querySelectorAll('video').forEach(v => { if (!v.paused) v.pause(); });
      this.fill(i);
      if (!this.dialog.open) {
        this.dialog.classList.remove('is-closing');
        this.dialog.showModal();
        document.documentElement.classList.add('sc-lock');
      }
      const close = this.dialog.querySelector('[data-sc-close]'); close && close.focus({ preventScroll: true });
    }
    go(d) { if (this.items.length > 1) this.fill(this.index + d); }
    close(now) {
      if (!this.dialog.open) return;
      const done = () => {
        this.dialog.classList.remove('is-closing');
        this.stage.replaceChildren(); this.panel.replaceChildren();
        if (this.dialog.open) this.dialog.close();
        document.documentElement.classList.remove('sc-lock');
        this.section.removeAttribute('data-sc-paused');
        this.section.querySelectorAll('video[data-sc-autoplay]').forEach(v => { if (io) { io.unobserve(v); io.observe(v); } });
        if (this.trigger && this.trigger.isConnected) this.trigger.focus({ preventScroll: true });
      };
      if (now || reduced.matches) return done();
      this.dialog.classList.add('is-closing');
      setTimeout(done, 220);
    }
  });
})();
