/* Materia Themes. Review sections (tm-mosaic, tm-creators): play a video card when its play button is
   pressed (one at a time), and open or close a mosaic cut off with "Show more". Delegated, so
   sections redrawn in the theme editor keep working. */
(() => {
  if (window.MateriaTmMedia) return;
  window.MateriaTmMedia = true;

  function stopOthers(except) {
    document.querySelectorAll('[data-tm-video][data-playing] video').forEach((v) => { if (v !== except) v.pause(); });
  }

  function play(box) {
    let video = box.querySelector('video');
    if (!video) {
      const tpl = box.querySelector('template[data-tm-src]');
      if (!tpl) return;
      box.appendChild(tpl.content.cloneNode(true));
      video = box.querySelector('video');
      if (!video) return;
      video.addEventListener('play', () => stopOthers(video));
    }
    box.setAttribute('data-playing', '');
    const p = video.play();
    if (p && p.catch) p.catch(() => {});
    video.focus({ preventScroll: true });
  }

  // Opens or closes a mosaic cut off with "Show more". The clip's height glides between the cut-off
  // and the full height (Web Animations), and the soft fade at the bottom eases in or out with it.
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function more(root, open) {
    const btn = root.querySelector('[data-tm-more-btn]');
    const clip = root.querySelector('[data-tm-more-body]');
    if (!btn || !clip) return;
    if (!btn.dataset.more) btn.dataset.more = btn.textContent.trim();
    if (clip._tmAnim) { clip._tmAnim.cancel(); clip._tmAnim = null; }
    const from = clip.getBoundingClientRect().height;
    if (open) {
      root.removeAttribute('data-collapsed');
      root.setAttribute('data-open', '');
      btn.setAttribute('aria-expanded', 'true');
      if (btn.dataset.less) btn.textContent = btn.dataset.less; else btn.closest('.tmm__more').hidden = true;
    } else {
      root.removeAttribute('data-open');
      root.setAttribute('data-collapsed', '');
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = btn.dataset.more;
    }
    const to = clip.getBoundingClientRect().height;
    if (!reduced() && Math.abs(to - from) > 2 && clip.animate) {
      root.setAttribute('data-anim', '');
      const ms = Math.min(900, Math.max(420, Math.abs(to - from) * 0.45));
      const anim = clip.animate([{ height: from + 'px', maxHeight: from + 'px' }, { height: to + 'px', maxHeight: to + 'px' }], { duration: ms, easing: 'cubic-bezier(.45, 0, .2, 1)' });
      clip._tmAnim = anim;
      const done = () => { if (clip._tmAnim === anim) { clip._tmAnim = null; root.removeAttribute('data-anim'); } };
      anim.onfinish = done; anim.oncancel = done;
    }
    if (!open) {
      // Closing from far down the wall: bring the section back into view together with the closing motion.
      const top = root.getBoundingClientRect().top + scrollY - 120;
      if (scrollY > top) window.scrollTo({ top, behavior: reduced() ? 'auto' : 'smooth' });
    }
  }

  // Hide the button when everything already fits.
  function fitOne(root) {
    if (!root.hasAttribute('data-collapsed')) return;
    const body = root.querySelector('[data-tm-more-body]');
    const bar = root.querySelector('.tmm__more');
    if (!body || !bar) return;
    const limit = parseFloat(getComputedStyle(body).maxHeight) || 0;
    const fits = limit && body.scrollHeight <= limit + 4;
    root.toggleAttribute('data-fits', !!fits);
    bar.hidden = !!fits;
  }
  // Cards grow after the first measure (photos load lazily, fonts swap in): measured again whenever the
  // content changes size, so a wall that stops fitting gets its Show more button back instead of being cut off.
  const ro = 'ResizeObserver' in window ? new ResizeObserver((entries) => {
    entries.forEach((e) => { const root = e.target.closest('[data-tm-more]'); if (root) fitOne(root); });
  }) : null;
  function fit(scope) {
    (scope || document).querySelectorAll('[data-tm-more]').forEach((root) => {
      const body = root.querySelector('[data-tm-more-body]');
      // A ResizeObserver reports each element once right after it is laid out, so a watched wall is
      // measured then, without forcing the page to lay out early; without one, measure now.
      if (!ro) { fitOne(root); return; }
      if (body && !body.__tmmWatched) { body.__tmmWatched = true; ro.observe(body.firstElementChild || body); }
    });
  }
  document.addEventListener('shopify:section:unload', (e) => {
    if (!ro) return;
    e.target.querySelectorAll && e.target.querySelectorAll('[data-tm-more-body]').forEach((b) => ro.unobserve(b.firstElementChild || b));
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tm-play]');
    if (btn) { play(btn.closest('[data-tm-video]')); return; }
    const m = e.target.closest('[data-tm-more-btn]');
    if (m) { const root = m.closest('[data-tm-more]'); more(root, !root.hasAttribute('data-open')); }
  });

  const run = () => fit();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  window.addEventListener('load', run);
  let t = 0;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(run, 150); }, { passive: true });
  document.addEventListener('shopify:section:load', (e) => fit(e.target));
})();
