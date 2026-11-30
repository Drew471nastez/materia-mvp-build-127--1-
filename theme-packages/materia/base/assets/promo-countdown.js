/* Materia Themes. Moved from sections/promotion-banner.liquid. */
  if (!customElements.get('promo-countdown')) {
    customElements.define('promo-countdown', class extends HTMLElement {
      connectedCallback() {
        // "2026-12-31 23:59" is read as the visitor's local time; a full ISO date with a zone is honoured as written.
        const raw = (this.dataset.end || '').trim().replace(' ', 'T');
        this.end = new Date(raw).getTime();
        if (isNaN(this.end)) { if (window.Shopify && Shopify.designMode) { this.hidden = false; } return; }
        this.q = k => this.querySelector('[data-' + k + ']');
        this.tick = this.tick.bind(this); this.tick();
        if (this.end > Date.now()) this.timer = setInterval(this.tick, 1000);
      }
      disconnectedCallback() { clearInterval(this.timer); }
      tick() {
        let left = Math.max(0, this.end - Date.now());
        if (!left) { clearInterval(this.timer); if (this.dataset.ended === 'hide' && !(window.Shopify && Shopify.designMode)) { this.hidden = true; return; } }
        const s = Math.floor(left / 1000), p = n => String(n).padStart(2, '0');
        this.q('d').textContent = p(Math.floor(s / 86400)); this.q('h').textContent = p(Math.floor(s % 86400 / 3600));
        this.q('m').textContent = p(Math.floor(s % 3600 / 60)); this.q('s').textContent = p(s % 60);
        this.hidden = false;
      }
    });
  }
