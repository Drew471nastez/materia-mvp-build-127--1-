/* Materia Themes. Endless rows for the Icon marquee and 3D ribbons sections.
   Each [data-mq-track] holds two identical [data-mq-group]s and its CSS moves it by half its width,
   so the loop is seamless. This script only makes each group at least as wide as the screen (by
   repeating its own items) and pauses rows that are off screen. Without it the rows still move. */
(() => {
  if (window.MateriaScrollRibbons) return;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => e.target.classList.toggle('is-off', !e.isIntersecting));
  }, { rootMargin: '120px 0px' }) : null;

  function fill(track) {
    const groups = track.querySelectorAll(':scope > [data-mq-group]');
    if (groups.length < 2) return;
    const [a, b] = groups;
    const base = a.dataset.mqBase || a.innerHTML;
    a.dataset.mqBase = base;
    if (!base.trim()) return;
    const need = Math.max(track.parentElement ? track.parentElement.clientWidth : 0, window.innerWidth) + 40;
    a.innerHTML = base;
    const baseW = a.scrollWidth;
    // Extra copies only fill the row: screen readers and the keyboard meet the words once.
    let extra = '';
    let guard = 0;
    while (a.scrollWidth < need && guard < 12) { extra += base; a.innerHTML = base + '<span class="mq-dup" aria-hidden="true" inert>' + extra + '</span>'; guard++; }
    b.innerHTML = base + (extra ? '<span class="mq-dup">' + extra + '</span>' : '');
    // Keep the speed the merchant set: seconds per pass of the words, however many copies fill the row.
    const perCopy = parseFloat(track.dataset.mqCopy);
    const reps = parseFloat(a.dataset.mqReps) || 1;
    if (perCopy > 0 && baseW > 0) {
      const copies = (a.scrollWidth / baseW) * reps;
      track.style.animationDuration = (perCopy * copies).toFixed(2) + 's';
    }
  }

  function init(root) {
    if (!root || root.dataset.mqReady === '1') return;
    root.dataset.mqReady = '1';
    root.querySelectorAll('[data-mq-track]').forEach(fill);
    if (io) io.observe(root);
  }

  function scan(scope) { (scope || document).querySelectorAll('[data-mq-root]').forEach(init); }

  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => document.querySelectorAll('[data-mq-root] [data-mq-track]').forEach(fill), 200);
  });
  document.addEventListener('shopify:section:load', (e) => scan(e.target));
  document.addEventListener('shopify:section:unload', (e) => {
    e.target.querySelectorAll('[data-mq-root]').forEach((r) => io && io.unobserve(r));
  });
  window.MateriaScrollRibbons = { scan };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => scan());
  else scan();
})();
