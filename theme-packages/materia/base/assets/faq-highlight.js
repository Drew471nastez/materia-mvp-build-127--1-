/* Materia Themes. FAQ – Highlight: opens and closes the questions. The editor opens a question when its block is selected. */
(() => {
  if (window.MateriaFaqHighlight) return;
  window.MateriaFaqHighlight = true;
  const set = (item, open) => {
    item.classList.toggle('is-open', open);
    const btn = item.querySelector('.fqh__q');
    const panel = item.querySelector('.fqh__a-wrap');
    if (btn) btn.setAttribute('aria-expanded', String(open));
    if (panel) panel.toggleAttribute('inert', !open);
  };
  const toggle = (item, open) => {
    const root = item.closest('[data-fqh]');
    if (open && root && root.dataset.fqhMultiple !== 'true') {
      root.querySelectorAll('[data-fqh-item].is-open').forEach((o) => { if (o !== item) set(o, false); });
    }
    set(item, open);
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('.fqh__q');
    if (!btn) return;
    const item = btn.closest('[data-fqh-item]');
    if (item) toggle(item, !item.classList.contains('is-open'));
  });
  document.addEventListener('keydown', (e) => {
    const btn = e.target.closest && e.target.closest('.fqh__q');
    if (!btn || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const all = [...btn.closest('[data-fqh]').querySelectorAll('.fqh__q')];
    const i = all.indexOf(btn);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
    e.preventDefault();
    all[next].focus();
  });
  document.addEventListener('shopify:block:select', (e) => {
    const item = e.target.closest && e.target.closest('[data-fqh-item]');
    if (item) toggle(item, true);
  });
})();
