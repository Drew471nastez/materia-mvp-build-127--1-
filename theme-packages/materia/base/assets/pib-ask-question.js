/* Materia Themes. Product block "Ask a question" (snippets/pib-ask-question.liquid).
   - A native <dialog> opened with showModal (focus stays inside, Esc closes); the backdrop
     fades between 0 and its resting shade, never darker, so there is no black flash.
   - Desktop: a centred card. Phones: a bottom sheet (drag the handle down to close) or full screen.
   - The message and hidden fields follow the chosen variant each time the modal opens.
   - After the platform posts the form and reloads the page with #<form id>, the modal opens again on
     its thank-you message (or its errors). Validation, honeypot and single send come from
     assets/contact-form-guard.js. */
(function () {
  if (customElements.get('ask-question')) return;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const OUT_MS = 220;

  class AskQuestion extends HTMLElement {
    connectedCallback() {
      if (this._ready) return; this._ready = true;
      this.dialog = this.querySelector('[data-paq-dialog]');
      this.panel = this.querySelector('[data-paq-panel]');
      this.form = this.querySelector('[data-paq-form]');
      this.body = this.querySelector('[data-paq-body]');
      const v = this.querySelector('[data-paq-variants]');
      try { this.variants = v ? JSON.parse(v.textContent) : null; } catch (_) { this.variants = null; }
      this.trigger = this.querySelector('[data-paq-open]');
      this.trigger.addEventListener('click', () => this.open());
      this.querySelector('[data-paq-close]').addEventListener('click', () => this.close());
      this.dialog.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
      // Tab and Shift+Tab cycle inside the popup.
      this.dialog.addEventListener('keydown', e => {
        if (e.key !== 'Tab') return;
        const list = [...this.dialog.querySelectorAll('button, [href], input:not([type=hidden]):not([name=mt_hp_website]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      // A click on the dim backdrop (outside the panel) closes.
      this.dialog.addEventListener('pointerdown', e => { this._downOutside = e.target === this.dialog; });
      this.dialog.addEventListener('click', e => { if (e.target === this.dialog && this._downOutside) this.close(); });
      this.bindSheetDrag();
      this.afterPost();
    }

    get onPhone() { return window.matchMedia('(max-width: 749px)').matches; }

    currentVariantId() {
      const root = this.closest('[data-section], .shopify-section, section') || document;
      const input = root.querySelector('form[action*="/cart/add"] [name="id"]') || document.querySelector('form[action*="/cart/add"] [name="id"]');
      const fromUrl = new URLSearchParams(location.search).get('variant');
      return (input && input.value) || fromUrl || '';
    }

    syncVariant() {
      if (!this.variants) return;
      const id = this.currentVariantId(); const title = this.variants[id];
      if (!title) return;
      const product = this.dataset.title;
      const label = this.querySelector('[data-paq-variant]'); if (label) label.textContent = title;
      const hid = this.querySelector('[data-paq-product]'); if (hid) hid.value = product + ' – ' + title;
      const url = this.querySelector('[data-paq-product-url]'); if (url) url.value = this.dataset.url + '?variant=' + id;
      // Only rewrite the message while it is still the untouched starting line.
      if (this.body && (this.body.value.trim() === '' || this.body.value.trim() === (this.body.dataset.start || '').trim() || this.body.dataset.auto === '1')) {
        const line = this.dataset.prefix + ' ' + product + ' (' + title + ')';
        this.body.value = line + '\n'; this.body.dataset.start = line; this.body.dataset.auto = '1';
      }
    }

    open(opts = {}) {
      if (this.dialog.open) return;
      this.syncVariant();
      clearTimeout(this._t);
      this.dialog.classList.remove('is-out');
      this.dialog.classList.toggle('is-sheet', this.onPhone && this.dataset.mobile === 'sheet');
      this.dialog.classList.toggle('is-full', this.onPhone && this.dataset.mobile === 'full');
      this._scrollY = window.scrollY;
      // Lock the page without a jump: the scrollbar's width is kept as padding while it is hidden.
      const gap = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--paq-gap', gap + 'px');
      this.dialog.showModal();
      document.documentElement.classList.add('paq-lock');
      requestAnimationFrame(() => requestAnimationFrame(() => this.dialog.classList.add('is-in')));
      // Thank-you or error state: focus the close button; otherwise the first field to fill in.
      const showingResult = !!(this.dialog.querySelector('[data-paq-done]') && this.querySelector('[data-paq-fields]')?.hidden);
      const first = showingResult ? this.dialog.querySelector('[data-paq-close]') : this.dialog.querySelector('input:not([type=hidden]):not([name=mt_hp_website]), textarea');
      if (first) first.focus({ preventScroll: true });
    }

    close() {
      if (!this.dialog.open || this.dialog.classList.contains('is-out')) return;
      const done = () => {
        this.dialog.classList.remove('is-in', 'is-out');
        this.panel.style.transform = '';
        this.dialog.close();
        document.documentElement.classList.remove('paq-lock');
        document.documentElement.style.removeProperty('--paq-gap');
        this.trigger.focus({ preventScroll: true });
      };
      if (reduced()) return done();
      this.dialog.classList.add('is-out');
      this.dialog.classList.remove('is-in');
      this._t = setTimeout(done, OUT_MS);
    }

    bindSheetDrag() {
      const handle = this.querySelector('.paq__handle'); if (!handle) return;
      let y0 = null, dy = 0;
      const start = e => { if (!this.dialog.classList.contains('is-sheet')) return; y0 = e.clientY; dy = 0; this.panel.style.transition = 'none'; handle.setPointerCapture?.(e.pointerId); };
      const move = e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); this.panel.style.transform = 'translateY(' + dy + 'px)'; };
      const end = () => { if (y0 == null) return; y0 = null; this.panel.style.transition = ''; if (dy > 80) this.close(); else this.panel.style.transform = ''; };
      handle.addEventListener('pointerdown', start); handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
    }

    // The platform reloads the page after a contact post. Only this form's own post reopens the modal;
    // another contact form's post on the same page must not leave a thank-you note in this one.
    afterPost() {
      const mine = location.hash === '#' + this.dataset.formId;
      const doneEl = this.querySelector('[data-paq-done]');
      const errEl = this.querySelector('[data-paq-errors]');
      const fields = this.querySelector('[data-paq-fields]');
      if (!mine) {
        if (doneEl) doneEl.remove();
        if (errEl) errEl.remove();
        return;
      }
      if (doneEl && fields) fields.hidden = true;
      if (doneEl || errEl) {
        const go = () => this.open({ keepState: true });
        if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
      }
    }
  }
  customElements.define('ask-question', AskQuestion);

  // Editor: selecting the block opens its modal so it can be styled; deselecting closes it.
  document.addEventListener('shopify:block:select', e => { const el = e.target.querySelector?.('ask-question') || (e.target.matches?.('ask-question') ? e.target : null); if (el) el.open(); });
  document.addEventListener('shopify:block:deselect', e => { const el = e.target.querySelector?.('ask-question') || (e.target.matches?.('ask-question') ? e.target : null); if (el) el.close(); });
})();
