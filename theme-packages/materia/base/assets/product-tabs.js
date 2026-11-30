/* Materia Themes — Product tabs block: tabs on desktop, scrolling tabs or an accordion on phones. */
(() => {
  if (customElements.get('mt-product-tabs')) return;
  const phone = matchMedia('(max-width: 749px)');
  class MtProductTabs extends HTMLElement {
    connectedCallback() {
      this.list = this.querySelector('[data-pt-list]');
      this.stage = this.querySelector('[data-pt-stage]');
      if (!this.list || !this.stage) return;
      this.tabs = [...this.list.querySelectorAll('[data-pt-tab]')];
      this.panels = [...this.stage.querySelectorAll('[data-pt-panel]')];
      if (!this.tabs.length) return;
      this.onClick = (e) => { const t = e.target.closest('[data-pt-tab]'); if (t && this.contains(t)) this.pick(t, true); };
      this.onKey = (e) => {
        if (this.accordion) return;
        const i = this.tabs.indexOf(document.activeElement); if (i < 0) return;
        let n = null;
        if (e.key === 'ArrowRight') n = (i + 1) % this.tabs.length;
        else if (e.key === 'ArrowLeft') n = (i - 1 + this.tabs.length) % this.tabs.length;
        else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = this.tabs.length - 1;
        if (n === null) return;
        e.preventDefault(); this.tabs[n].focus(); this.pick(this.tabs[n], true);
      };
      this.onMq = () => this.layout();
      this.addEventListener('click', this.onClick);
      this.list.addEventListener('keydown', this.onKey);
      phone.addEventListener('change', this.onMq);
      this.layout();
    }
    disconnectedCallback() {
      phone.removeEventListener('change', this.onMq);
    }
    panelFor(tab) { return this.panels.find((p) => p.dataset.ptIndex === tab.dataset.ptIndex); }
    layout() {
      const acc = this.classList.contains('mt-ptabs--m-accordion') && phone.matches;
      this.accordion = acc;
      this.classList.toggle('is-accordion', acc);
      if (acc) {
        this.list.removeAttribute('role');
        this.tabs.forEach((t) => {
          const p = this.panelFor(t); if (p) t.after(p);
          t.removeAttribute('role'); t.tabIndex = 0; t.removeAttribute('aria-selected');
          t.setAttribute('aria-expanded', p && !p.hidden ? 'true' : 'false');
          if (p) { p.setAttribute('role', 'region'); }
        });
      } else {
        this.list.setAttribute('role', 'tablist');
        this.panels.forEach((p) => { this.stage.appendChild(p); p.setAttribute('role', 'tabpanel'); });
        let active = this.tabs.find((t) => { const p = this.panelFor(t); return p && !p.hidden; }) || this.tabs[0];
        this.tabs.forEach((t) => { t.setAttribute('role', 'tab'); t.removeAttribute('aria-expanded'); });
        this.pick(active, false);
        if (!this.inited) { this.list.scrollLeft = 0; this.inited = true; }
      }
    }
    pick(tab, animate) {
      const p = this.panelFor(tab);
      if (this.accordion) {
        const open = tab.getAttribute('aria-expanded') !== 'true';
        tab.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (p) { p.hidden = !open; if (open && animate) this.enter(p); }
        return;
      }
      this.tabs.forEach((t) => {
        const on = t === tab; const tp = this.panelFor(t);
        t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
        if (tp) tp.hidden = !on;
      });
      if (p && animate) this.enter(p);
      if (animate && this.list.scrollWidth > this.list.clientWidth) {
        const l = tab.offsetLeft - (this.list.clientWidth - tab.offsetWidth) / 2;
        this.list.scrollTo({ left: Math.max(0, l), behavior: 'smooth' });
      }
    }
    enter(p) { p.classList.remove('is-entering'); void p.offsetWidth; p.classList.add('is-entering'); }
  }
  customElements.define('mt-product-tabs', MtProductTabs);
})();
