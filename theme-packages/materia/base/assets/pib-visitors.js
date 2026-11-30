/* pib-visitors: moved from snippets/pib-visitors.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Live visitors counter element. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  (function () {
  if (!customElements.get('materia-visitors')) {
    customElements.define('materia-visitors', class extends HTMLElement {
      connectedCallback() {
        if (this._on) return; this._on = true;
        var el = this.querySelector('[data-pvc-count]'); if (!el) return;
        var min = +this.dataset.min || 1, max = Math.max(min, +this.dataset.max || min), every = Math.max(3, +this.dataset.every || 8) * 1000;
        var n = Math.min(max, Math.max(min, parseInt(el.textContent, 10) || min));
        var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var tick = function () {
          if (document.hidden || max === min) return;
          var step = (Math.floor(Math.random() * 3) + 1) * (Math.random() < 0.5 ? -1 : 1);
          var next = Math.min(max, Math.max(min, n + step));
          if (next === n) next = Math.min(max, Math.max(min, n - step));
          if (next === n) return;
          n = next;
          if (still) { el.textContent = n; return; }
          el.classList.add('is-tick');
          setTimeout(function () { el.textContent = n; el.classList.remove('is-tick'); }, 250);
        };
        this._t = setInterval(tick, every);
      }
      disconnectedCallback() { clearInterval(this._t); this._on = false; }
    });
  }
})();
})();
