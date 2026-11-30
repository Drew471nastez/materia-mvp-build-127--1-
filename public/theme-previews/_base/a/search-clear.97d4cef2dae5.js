/* Materia Themes. Search page clear button: shows while the field has text, clears it and keeps the focus there,
   and an empty search isn't sent. Moved out of sections/main-search.liquid; bound once per form, also after editor redraws. */
(() => {
  const bind = (scope) => {
    (scope || document).querySelectorAll('[data-ms-form]').forEach((form) => {
      if (form.dataset.msBound) return;
      form.dataset.msBound = '1';
      const input = form.querySelector('[data-ms-input]'), clear = form.querySelector('[data-ms-clear]');
      if (!input || !clear) return;
      const sync = () => { clear.hidden = input.value === ''; };
      input.addEventListener('input', sync);
      clear.addEventListener('click', () => { input.value = ''; sync(); input.focus({ preventScroll: true }); });
      form.addEventListener('submit', (e) => { if (!input.value.trim()) { e.preventDefault(); input.focus({ preventScroll: true }); } });
    });
  };
  if (!window.MateriaSearchClear) {
    window.MateriaSearchClear = bind;
    document.addEventListener('shopify:section:load', (e) => bind(e.target));
  }
  bind();
})();
