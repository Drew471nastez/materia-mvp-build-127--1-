/* Materia Themes. Video review carousel (sections/video-review-carousel.liquid).
   The row is a native scroll-snap track (touch swipes it natively). With a mouse it follows
   the pointer 1:1 while dragged (snap off), glides on with the release speed, then settles on
   the nearest card. A drag is never a click: past 6px the click that follows is swallowed.
   Video cards open a large player with sound (dialog) or play muted in place (setting);
   "play while on screen" runs the muted inline video only while the card is visible. */
(() => {
  if (customElements.get('video-review-carousel')) return;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function init(root) {
    if (!root || root.__vrc) return;
    root.__vrc = true;
    const track = root.querySelector('[data-vrc-track]');
    if (!track) return;
    const prev = root.querySelector('[data-vrc-prev]'), next = root.querySelector('[data-vrc-next]');
    const lb = root.querySelector('[data-vrc-lb]'), stage = root.querySelector('[data-vrc-lb-stage]');
    const mode = root.dataset.videoMode || 'lightbox';
    const ac = new AbortController(), on = { signal: ac.signal };
    root.__vrcCleanup = () => { ac.abort(); io && io.disconnect(); };

    // ---- arrows ---------------------------------------------------------
    const step = () => { const c = track.querySelector('.vrc__card'); return c ? c.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 0) : track.clientWidth; };
    const sync = () => {
      const max = track.scrollWidth - track.clientWidth - 2;
      if (prev) prev.disabled = track.scrollLeft <= 2;
      if (next) next.disabled = track.scrollLeft >= max;
    };
    prev && prev.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: reduce() ? 'auto' : 'smooth' }), on);
    next && next.addEventListener('click', () => track.scrollBy({ left: step(), behavior: reduce() ? 'auto' : 'smooth' }), on);
    track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true, signal: ac.signal });
    window.addEventListener('resize', sync, { passive: true, signal: ac.signal });
    sync();

    // ---- mouse drag: 1:1, glide, settle --------------------------------
    let down = null, moved = false, glide = 0;
    const settle = () => {
      track.classList.remove('is-dragging', 'is-gliding');
      const s = step(); if (!s) return;
      const target = Math.round(track.scrollLeft / s) * s;
      track.scrollTo({ left: target, behavior: reduce() ? 'auto' : 'smooth' });
    };
    // One mouse-drag engine for every row (global.js): it drags, glides and settles; touch stays native.
    track.setAttribute('data-drag-scroll', '');
    track.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      cancelAnimationFrame(glide);
      down = { x: e.clientX, left: track.scrollLeft, t: e.timeStamp, lastX: e.clientX, lastT: e.timeStamp, v: 0, id: e.pointerId };
      moved = false;
    }, on);
    track.addEventListener('pointermove', e => {
      if (!down || e.pointerId !== down.id) return;
      const dx = e.clientX - down.x;
      if (!moved) {
        if (Math.abs(dx) < 6) return;
        moved = true; track.classList.add('is-dragging');
        try { track.setPointerCapture(e.pointerId); } catch (_) {}
      }
      const dt = Math.max(1, e.timeStamp - down.lastT);
      down.v = 0.8 * ((e.clientX - down.lastX) / dt) + 0.2 * down.v;
      down.lastX = e.clientX; down.lastT = e.timeStamp;
      track.scrollLeft = down.left - dx;
      e.preventDefault();
    }, on);
    const up = e => {
      if (!down) return;
      const d = down; down = null;
      if (!moved) return;
      // A short glide in the release direction (px per ms -> px per frame), then the snap.
      let v = (e && e.timeStamp - d.lastT > 80) ? 0 : -d.v * 16;
      if (reduce() || Math.abs(v) < 1) { settle(); return; }
      track.classList.remove('is-dragging'); track.classList.add('is-gliding');
      const tick = () => {
        track.scrollLeft += v; v *= 0.92;
        if (Math.abs(v) > 0.6) glide = requestAnimationFrame(tick); else settle();
      };
      glide = requestAnimationFrame(tick);
    };
    track.addEventListener('pointerup', up, on);
    track.addEventListener('pointercancel', up, on);
    // The click after a drag is not a click.
    track.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, { capture: true, signal: ac.signal });
    track.addEventListener('dragstart', e => e.preventDefault(), on);

    // ---- videos ---------------------------------------------------------
    const play = (card, yes) => {
      const v = card.querySelector('.vrc__inline'); if (!v) return;
      if (yes) { v.muted = true; const p = v.play(); p && p.catch(() => {}); card.classList.add('is-playing'); }
      else { v.pause(); v.muted = true; card.classList.remove('is-playing', 'has-sound'); }
    };
    let hoverPlay = false;
    const closeLb = () => {
      if (!lb || !lb.open) return;
      const done = () => { lb.classList.remove('is-closing'); lb.close(); stage.replaceChildren(); };
      if (reduce()) return done();
      lb.classList.add('is-closing'); setTimeout(done, 200);
    };
    track.addEventListener('click', e => {
      const btn = e.target.closest('[data-vrc-video]'); if (!btn) return;
      const card = btn.closest('.vrc__card');
      const full = card.querySelector('template[data-vrc-full]');
      if (mode === 'lightbox' && full && lb) {
        track.querySelectorAll('.vrc__card.is-playing').forEach(c => play(c, false));
        stage.replaceChildren(full.content.cloneNode(true));
        lb.showModal();
        const v = stage.querySelector('video'); if (v) { const p = v.play(); p && p.catch(() => {}); }
      } else if (hoverPlay && card.classList.contains('is-playing')) {
        // Hover already plays it silently: a click turns the sound on (and off again).
        const v = card.querySelector('.vrc__inline'); if (v) { v.muted = !v.muted; card.classList.toggle('has-sound', !v.muted); }
      } else {
        play(card, !card.classList.contains('is-playing'));
      }
    }, on);
    if (lb) {
      root.querySelector('[data-vrc-lb-close]').addEventListener('click', closeLb, on);
      lb.addEventListener('click', e => { if (e.target === lb) closeLb(); }, on);
      lb.addEventListener('cancel', e => { e.preventDefault(); closeLb(); }, on);
    }
    hoverPlay = mode === 'inline' && matchMedia('(hover: hover)').matches;
    if (hoverPlay) {
      track.addEventListener('pointerover', e => { const c = e.target.closest('.vrc__card--video'); if (c && !down) play(c, true); }, on);
      track.addEventListener('pointerout', e => { const c = e.target.closest('.vrc__card--video'); if (c && !c.contains(e.relatedTarget)) play(c, false); }, on);
    }
    let io = null;
    if (root.dataset.autoplay === 'true' && 'IntersectionObserver' in window && !reduce()) {
      io = new IntersectionObserver(es => es.forEach(en => play(en.target, en.isIntersecting && en.intersectionRatio > 0.6)), { threshold: [0, 0.6] });
      track.querySelectorAll('.vrc__card--video').forEach(c => io.observe(c));
    }
  }

  // A tiny custom element so the editor's redraws (new markup) set themselves up once.
  customElements.define('video-review-carousel', class extends HTMLElement {});
  const run = (scope) => (scope || document).querySelectorAll('[data-vrc]').forEach(init);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => run());
  else run();
  document.addEventListener('shopify:section:load', e => run(e.target));
  document.addEventListener('shopify:section:unload', e => e.target.querySelectorAll('[data-vrc]').forEach(r => r.__vrcCleanup && r.__vrcCleanup()));
})();
