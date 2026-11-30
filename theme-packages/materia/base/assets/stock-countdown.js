/* Materia Themes. Stock countdown block: shows the selected variant's real stock (or the merchant's
   number for variants without tracked stock) and follows variant changes. */
(() => {
  if (customElements.get('stock-countdown')) return;
  class StockCountdown extends HTMLElement {
    connectedCallback() {
      try { this.variants = JSON.parse(this.querySelector('[data-sc-variants]').textContent) || []; } catch (e) { this.variants = []; }
      this.form = this.closest('.shopify-section, section, [id^="shopify-section-"]') || document;
      this.onChange = () => this.sync();
      this.form.addEventListener('change', this.onChange);
      const id = this.form.querySelector('form[action*="/cart/add"] input[name="id"]');
      this.idInput = id;
    }
    disconnectedCallback() { this.form && this.form.removeEventListener('change', this.onChange); }
    count(v) {
      if (!v || !v.a) return 0;
      const src = this.dataset.src, thr = +this.dataset.threshold || 30, fixed = +this.dataset.fixed || 9;
      if (src === 'fixed') return fixed;
      if (v.t && v.q > 0 && v.q <= thr) return v.q;
      if (!v.t && src === 'auto') return fixed;
      return 0;
    }
    update(variant) {
      const id = String(variant && variant.id != null ? variant.id : variant);
      const v = this.variants.find((x) => String(x.id) === id);
      if (!v) return;
      let n = this.count(v);
      if (n < 1 && this.dataset.editor === 'true') n = +this.dataset.fixed || 9;
      this.hidden = n < 1;
      if (n < 1) return;
      const num = this.querySelector('[data-sc-num]');
      if (num) num.textContent = n;
      const pct = Math.max(4, Math.min(100, (n / (+this.dataset.threshold || 30)) * 100));
      this.style.setProperty('--sc-pct', pct + '%');
    }
    sync() { requestAnimationFrame(() => { const id = this.idInput ? this.idInput.value : new URLSearchParams(location.search).get('variant'); if (id) this.update(id); }); }
  }
  customElements.define('stock-countdown', StockCountdown);
})();
