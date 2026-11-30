/* Materia Themes. Countdown bars (snippets/countdown-bar). Ticks the timer once a second, handles
   the end (hide, message, keep at zero, or start counting to the same time each day), copies the
   discount code and remembers a closed bar. In the theme editor the bar never hides itself. */
(() => {
  if (customElements.get('countdown-bar')) return;
  const pad = (n) => (n < 10 ? '0' : '') + n;

  class CountdownBar extends HTMLElement {
    connectedCallback() {
      const ds = this.dataset;
      this.editor = 'editor' in ds || !!(window.Shopify && window.Shopify.designMode);
      this.nums = {};
      this.querySelectorAll('[data-u]').forEach((n) => { this.nums[n.dataset.u] = n; });
      this.timer = this.querySelector('.cdb__timer');
      this.ended = this.querySelector('.cdb__ended');
      this.daily = ds.mode === 'daily';
      this.deadline = this.daily ? this.nextDaily() : this.endDate();
      if (!this.deadline) this.deadline = 0;

      const close = this.querySelector('.cdb__close');
      if (close) close.addEventListener('click', () => this.dismiss());
      const code = this.querySelector('.cdb__code');
      if (code) code.addEventListener('click', () => this.copy(code));

      if (!this.editor && 'close' in ds && this.wasDismissed()) { this.hidden = true; return; }
      this.tick();
      this.iv = setInterval(() => this.tick(), 1000);
    }

    disconnectedCallback() { clearInterval(this.iv); }

    // Minutes east of UTC for the chosen time zone; null = the visitor's own clock.
    offset() { return this.dataset.tz === 'visitor' ? null : parseInt(this.dataset.tzOff || '0', 10); }

    at(y, mo, d, h, mi) {
      const off = this.offset();
      if (off === null) return new Date(y, mo, d, h, mi, 0).getTime();
      return Date.UTC(y, mo, d, h, mi, 0) - off * 60000;
    }

    endDate() {
      const m = (this.dataset.endLocal || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})T(\d{1,2}):(\d{2})/);
      if (m) return this.at(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      const s = parseInt(this.dataset.end || '0', 10);
      return s > 0 ? s * 1000 : 0;
    }

    nextDaily() {
      const m = (this.dataset.daily || '').match(/^(\d{1,2}):(\d{2})/);
      const h = m ? Math.min(23, +m[1]) : 23, mi = m ? Math.min(59, +m[2]) : 59;
      const now = Date.now(), off = this.offset();
      const base = off === null ? new Date(now) : new Date(now + off * 60000);
      const get = (k) => (off === null ? base['get' + k]() : base['getUTC' + k]());
      let t = this.at(get('FullYear'), get('Month'), get('Date'), h, mi);
      while (t <= now) t += 86400000;
      return t;
    }

    tick() {
      let left = this.deadline - Date.now();
      if (left <= 0) {
        if (this.daily || this.dataset.expire === 'restart_daily') {
          this.daily = true;
          this.deadline = this.nextDaily();
          left = this.deadline - Date.now();
        } else {
          left = 0;
          this.finish();
        }
      }
      const total = Math.floor(left / 1000);
      const showDays = this.dataset.days !== 'false';
      const d = Math.floor(total / 86400);
      const h = showDays ? Math.floor((total % 86400) / 3600) : Math.floor(total / 3600);
      const v = { d, h, m: Math.floor((total % 3600) / 60), s: total % 60 };
      for (const k in this.nums) {
        const txt = pad(v[k]);
        if (this.nums[k].textContent !== txt) this.nums[k].textContent = txt;
      }
    }

    finish() {
      if (this.done) return;
      this.done = true;
      clearInterval(this.iv);
      this.setAttribute('data-expired', '');
      const how = this.dataset.expire;
      if (how === 'hide' && !this.editor) this.hidden = true;
      if (how === 'message' && this.ended) { if (this.timer) this.timer.hidden = true; this.ended.hidden = false; }
    }

    key() { return 'mt-' + this.dataset.key; }

    wasDismissed() {
      try {
        const v = localStorage.getItem(this.key()) || sessionStorage.getItem(this.key());
        return !!v && (v === 's' || +v > Date.now());
      } catch (e) { return false; }
    }

    dismiss() {
      this.hidden = true;
      if (this.editor) return;
      try {
        const days = parseInt(this.dataset.remember || '0', 10);
        if (days > 0) localStorage.setItem(this.key(), String(Date.now() + days * 86400000));
        else sessionStorage.setItem(this.key(), 's');
      } catch (e) {}
    }

    copy(btn) {
      const code = btn.dataset.code || '';
      const done = () => {
        const lbl = btn.querySelector('.cdb__code-lbl');
        const status = this.querySelector('.cdb__status');
        const said = btn.dataset.copied || 'Copied';
        btn.setAttribute('data-done', '');
        if (lbl) lbl.textContent = said;
        if (status) status.textContent = said + ': ' + code;
        clearTimeout(this.ct);
        this.ct = setTimeout(() => {
          btn.removeAttribute('data-done');
          if (lbl) lbl.textContent = lbl.dataset.label || '';
          if (status) status.textContent = '';
        }, 2000);
      };
      const fallback = () => {
        const t = document.createElement('textarea');
        t.value = code; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); } catch (e) {}
        t.remove(); done();
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(code).then(done, fallback);
      else fallback();
    }
  }

  customElements.define('countdown-bar', CountdownBar);
})();
