/* Materia Themes. Benefits Showcase Split (sections/benefits-showcase-split.liquid).
   A tap on a pin brings its label forward; in the theme editor, selecting a
   Pin block does the same, so the merchant sees which hotspot they edit. */
(() => {
  if (customElements.get('benefits-showcase')) return;
  class BenefitsShowcase extends HTMLElement {
    connectedCallback() {
      this.onClick = e => {
        const pin = e.target.closest('[data-pin]');
        if (pin) this.activate(pin.classList.contains('is-active') ? null : pin);
      };
      this.addEventListener('click', this.onClick);
      if (this.hasAttribute('data-editor')) {
        this.onSelect = e => { if (this.contains(e.target) && e.target.matches('[data-pin]')) this.activate(e.target); };
        this.onDeselect = e => { if (this.contains(e.target) && e.target.matches('[data-pin]')) this.activate(null); };
        document.addEventListener('shopify:block:select', this.onSelect);
        document.addEventListener('shopify:block:deselect', this.onDeselect);
      }
    }
    disconnectedCallback() {
      this.removeEventListener('click', this.onClick);
      if (this.onSelect) {
        document.removeEventListener('shopify:block:select', this.onSelect);
        document.removeEventListener('shopify:block:deselect', this.onDeselect);
      }
    }
    activate(pin) {
      this.querySelectorAll('[data-pin]').forEach(p => {
        const on = p === pin;
        p.classList.toggle('is-active', on);
        p.querySelector('.bss__dot')?.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
  }
  customElements.define('benefits-showcase', BenefitsShowcase);
})();
