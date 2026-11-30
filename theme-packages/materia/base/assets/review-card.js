/* Materia Themes — Review card block: arrow and optional autoplay fade between reviews. */
(() => {
  if (customElements.get('mt-review-card')) return;
  class MtReviewCard extends HTMLElement {
    connectedCallback() {
      this.slides = [...this.querySelectorAll('[data-rc-slide]')];
      if (this.slides.length < 2) return;
      this.i = Math.max(0, this.slides.findIndex((s) => s.classList.contains('is-active')));
      this.next = this.querySelector('[data-rc-next]');
      this.onNext = () => { this.go(this.i + 1); this.restart(); };
      if (this.next) this.next.addEventListener('click', this.onNext);
      this.delay = parseFloat(this.dataset.autoplay || '0') * 1000;
      this.onEnter = () => this.stop(); this.onLeave = () => this.restart();
      this.addEventListener('pointerenter', this.onEnter); this.addEventListener('pointerleave', this.onLeave);
      this.addEventListener('focusin', this.onEnter); this.addEventListener('focusout', this.onLeave);
      this.onSelect = (e) => { if (this.contains(e.target)) this.stop(); };
      document.addEventListener('shopify:block:select', this.onSelect);
      this.restart();
    }
    disconnectedCallback() { this.stop(); document.removeEventListener('shopify:block:select', this.onSelect); }
    go(n) {
      const len = this.slides.length; this.i = ((n % len) + len) % len;
      this.slides.forEach((s, k) => {
        const on = k === this.i; s.classList.toggle('is-active', on);
        if (on) { s.removeAttribute('aria-hidden'); s.inert = false; } else { s.setAttribute('aria-hidden', 'true'); s.inert = true; }
      });
    }
    stop() { clearInterval(this.t); this.t = null; }
    restart() {
      this.stop();
      if (!this.delay || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (window.Shopify && Shopify.designMode) return;
      this.t = setInterval(() => this.go(this.i + 1), this.delay);
    }
  }
  customElements.define('mt-review-card', MtReviewCard);
})();
