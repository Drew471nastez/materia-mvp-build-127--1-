/* Materia Themes. Countdowns in the extra hero blocks (snippets/hero-extra-block).
   One shared timer ticks every [data-hx-countdown] on the page; blocks added
   or redrawn in the theme editor are picked up on the next tick. */
(() => {
  if (window.MateriaHeroExtras) return;
  window.MateriaHeroExtras = true;
  const pad = n => String(Math.max(0, n)).padStart(2, '0');
  const tick = () => {
    const now = Date.now();
    document.querySelectorAll('[data-hx-countdown]').forEach(el => {
      const end = Date.parse(el.getAttribute('data-hx-countdown'));
      if (isNaN(end)) return;
      let s = Math.max(0, Math.floor((end - now) / 1000));
      const d = Math.floor(s / 86400); s -= d * 86400;
      const h = Math.floor(s / 3600); s -= h * 3600;
      const m = Math.floor(s / 60); s -= m * 60;
      if (el.hasAttribute('data-hx-short')) {
        const t = el.querySelector('[data-hx-time]');
        if (t) t.textContent = (d ? d + 'd ' : '') + pad(h) + ':' + pad(m) + ':' + pad(s);
        return;
      }
      const set = (u, v) => { const n = el.querySelector('[data-u="' + u + '"]'); if (n && n.textContent !== v) n.textContent = v; };
      set('d', pad(d)); set('h', pad(h)); set('m', pad(m)); set('s', pad(s));
    });
  };
  tick();
  setInterval(tick, 1000);
})();
