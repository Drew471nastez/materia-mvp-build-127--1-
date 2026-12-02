/* Materia Themes. Pricing cards: the Monthly / Yearly switch.
   Both prices are already in each card; this only flips data-period on the
   section and the tabs' aria-selected, so nothing resizes. Arrow keys move
   between the two tabs. Re-binds on editor section reloads. */
(() => {
  if (window.MateriaPricingCards) return;
  window.MateriaPricingCards = true;
  const set = (root, period) => {
    root.dataset.period = period;
    root.querySelectorAll('[data-pc-period]').forEach((tab) => {
      const on = tab.dataset.pcPeriod === period;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
  };
  const init = (scope) => {
    (scope || document).querySelectorAll('[data-pricing-cards]').forEach((root) => {
      if (root.__pc) return;
      root.__pc = true;
      const tabs = [...root.querySelectorAll('[data-pc-period]')];
      if (!tabs.length) return;
      set(root, root.dataset.period || 'monthly');
      tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => set(root, tab.dataset.pcPeriod));
        tab.addEventListener('keydown', (e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          e.preventDefault();
          const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          set(root, next.dataset.pcPeriod);
          next.focus();
        });
      });
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init());
  else init();
  document.addEventListener('shopify:section:load', (e) => init(e.target));
})();
