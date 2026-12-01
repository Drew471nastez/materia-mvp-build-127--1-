/* Materia Themes. Before/after intro: the first time a comparison slider scrolls into view, its divider
   glides a little to one side, then the other, and settles back where it started (about 1.4s).
   Works for <ba-compare> (Before & After – Side by Side, --pos) and the Before & After sliders
   ([data-bam-compare], --bam-pos). Only the position variable is written, once per frame, so the
   picture clip and the handle move together. Stops at once when the shopper touches, clicks or uses
   the keyboard on it; skipped with reduced motion. Turned on per section ([data-ba-intro]). */
(() => {
  if (window.MateriaBeforeAfterIntro) return;
  window.MateriaBeforeAfterIntro = true;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  // [time share, offset from start in % points]
  const path = [[0, 0], [0.34, -14], [0.72, 9], [1, 0]];
  const DURATION = 1400;
  const done = new WeakSet();

  const target = (el) => {
    if (el.matches('ba-compare')) return { el, prop: '--pos', start: () => parseFloat(el.dataset.start) || 50 };
    return { el, prop: '--bam-pos', start: () => parseFloat(el.style.getPropertyValue('--bam-pos')) || 50 };
  };

  function play(el) {
    if (done.has(el)) return;
    done.add(el);
    if (reduced.matches) return;
    const t = target(el);
    const start = t.start();
    let raf = 0, t0 = 0, stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      el.classList.remove('is-intro');
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((n) => el.removeEventListener(n, stop, true));
    };
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((n) => el.addEventListener(n, stop, { capture: true, passive: true }));
    el.classList.add('is-intro');
    const frame = (now) => {
      if (stopped) return;
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / DURATION);
      let i = 1;
      while (i < path.length - 1 && p > path[i][0]) i++;
      const [a0, v0] = path[i - 1], [a1, v1] = path[i];
      const local = ease((p - a0) / (a1 - a0));
      const pos = Math.max(2, Math.min(98, start + v0 + (v1 - v0) * local));
      el.style.setProperty(t.prop, pos.toFixed(2) + '%');
      if (p < 1) raf = requestAnimationFrame(frame);
      else { el.style.setProperty(t.prop, start + '%'); stop(); }
    };
    raf = requestAnimationFrame(frame);
  }

  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting && (e.intersectionRatio >= 0.55 || e.intersectionRect.height >= innerHeight * 0.5)) { io.unobserve(e.target); setTimeout(() => play(e.target), 180); }
    }
  }, { threshold: [0, 0.25, 0.4, 0.55, 0.7, 1] }) : null;

  function scan() {
    document.querySelectorAll('[data-ba-intro] ba-compare, [data-ba-intro] [data-bam-compare]').forEach((el) => {
      if (done.has(el) || el.dataset.baIntroWatch) return;
      el.dataset.baIntroWatch = '1';
      if (io) io.observe(el);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  document.addEventListener('shopify:section:load', scan);
})();
