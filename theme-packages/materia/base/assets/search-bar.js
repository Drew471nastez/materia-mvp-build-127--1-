/* Materia Themes. Header search "Input bar" (Theme settings > Search > How search opens).
   Live predictive results under the field, drawn by sections/search-centered-results
   (Section Rendering API on /search/suggest). Debounced 180ms; an older request is
   cancelled when a newer one starts and answers are kept per query. Combobox pattern:
   the field keeps focus, the arrow keys move a highlight (aria-activedescendant),
   Enter opens the highlighted result or submits the search, Esc closes, a click or
   focus outside closes. On screens below 1025px the panel fills the screen under the
   field. Several bars on a page (header + phone row) each run on their own. */
(function () {
  if (customElements.get('search-bar')) return;
  var OPTION = 'a.sc-link, a.sc-card, a.sc-chip, a.sc-view-all';
  var uid = 0;

  class SearchBar extends HTMLElement {
    connectedCallback() {
      if (this._ready) return;
      this._ready = true;
      this.form = this.querySelector('form');
      this.input = this.querySelector('.msb__input');
      this.clearBtn = this.querySelector('[data-msb-clear]');
      this.panel = this.querySelector('[data-msb-panel]');
      this.results = this.querySelector('[data-msb-results]');
      this.cache = new Map();
      this.controller = null;
      this.timer = 0;
      this.active = -1;
      this.renders = 0;
      this.uid = ++uid;
      this.ac = new AbortController();
      var sig = { signal: this.ac.signal };

      this.input.addEventListener('input', () => this.onInput(), sig);
      this.input.addEventListener('focus', () => { if (this.input.value.trim() && this.results.innerHTML.trim()) this.open(); }, sig);
      this.input.addEventListener('keydown', (e) => this.onKey(e), sig);
      this.clearBtn.addEventListener('click', () => {
        this.input.value = '';
        this.clearBtn.hidden = true;
        this.close();
        this.input.focus({ preventScroll: true });
      }, sig);
      this.form.addEventListener('submit', (e) => { if (!this.input.value.trim()) e.preventDefault(); }, sig);
      document.addEventListener('pointerdown', (e) => { if (!this.contains(e.target)) this.close(); }, sig);
      document.addEventListener('focusin', (e) => { if (!this.contains(e.target)) this.close(); }, sig);
      this.results.addEventListener('click', (e) => {
        var chip = e.target.closest('a.sc-chip[data-sc-term]');
        if (chip) { e.preventDefault(); this.input.value = chip.dataset.scTerm; this.onInput(true); this.input.focus({ preventScroll: true }); }
      }, sig);
      window.addEventListener('resize', () => { if (!this.panel.hidden) this.place(); }, sig);
    }
    disconnectedCallback() { if (this.ac) this.ac.abort(); this._ready = false; }

    onInput(now) {
      var term = this.input.value.trim();
      this.clearBtn.hidden = !this.input.value;
      clearTimeout(this.timer);
      this.setActive(-1);
      if (!term) { this.close(); return; }
      if (now === true) this.search(); else this.timer = setTimeout(() => this.search(), 180);
    }

    search() {
      var term = this.input.value.trim();
      if (!term) return;
      var key = term.replace(/\s+/g, ' ').toLowerCase();
      if (this.controller) this.controller.abort();
      if (this.cache.has(key)) { this.controller = null; this.show(this.cache.get(key)); return; }
      var mine = this.controller = typeof AbortController === 'function' ? new AbortController() : null;
      this.classList.add('is-loading');
      var d = this.dataset;
      var url = d.suggestUrl + '?q=' + encodeURIComponent(term) +
        '&resources[type]=' + (d.searchAll === 'true' ? 'product,collection,article,page,query' : 'product,collection,page,query') +
        '&resources[limit]=' + (parseInt(d.limit, 10) || 6) + '&resources[limit_scope]=each' +
        '&resources[options][prefix]=last&resources[options][unavailable_products]=last' +
        '&section_id=' + d.section;
      fetch(url, mine ? { signal: mine.signal } : undefined)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then((text) => {
          if (mine !== this.controller) return;
          this.controller = null;
          var doc = new DOMParser().parseFromString(text, 'text/html');
          var el = doc.getElementById('shopify-section-' + d.section);
          var html = el ? el.innerHTML : '';
          this.cache.set(key, html);
          if (this.cache.size > 30) this.cache.delete(this.cache.keys().next().value);
          this.classList.remove('is-loading');
          if (this.input.value.trim().replace(/\s+/g, ' ').toLowerCase() !== key) return;
          this.show(html);
        })
        .catch((e) => { if (e && e.name === 'AbortError') return; this.classList.remove('is-loading'); });
    }

    show(html) {
      this.classList.remove('is-loading');
      this.results.innerHTML = html;
      this.renders++;
      this.results.querySelectorAll('.sc-list, .sc-grid, .sc-chips').forEach((g) => {
        g.setAttribute('role', 'group');
        var h = g.closest('.sc-links__group, .sc-block');
        h = h && h.querySelector('.sc-heading');
        if (h) { if (!h.id) h.id = 'msb' + this.uid + '-h' + this.renders + '-' + Math.random().toString(36).slice(2, 7); g.setAttribute('aria-labelledby', h.id); }
      });
      this.setActive(-1);
      if (window.BlsLazyloadImg && window.BlsLazyloadImg.init) { try { window.BlsLazyloadImg.init(this.results); } catch (e) {} }
      this.open();
    }

    options() {
      var list = [].slice.call(this.results.querySelectorAll(OPTION)).filter((el) => el.offsetParent !== null);
      list.forEach((el, i) => {
        if (el.getAttribute('role') !== 'option') { el.setAttribute('role', 'option'); el.setAttribute('aria-selected', 'false'); el.tabIndex = -1; }
        if (!el.id) el.id = 'msb' + this.uid + '-o' + this.renders + '-' + i;
      });
      return list;
    }

    setActive(i) {
      var list = this.options();
      list.forEach((el) => el.setAttribute('aria-selected', 'false'));
      this.active = i;
      if (i < 0 || !list[i]) { this.active = -1; this.input.removeAttribute('aria-activedescendant'); return; }
      list[i].setAttribute('aria-selected', 'true');
      this.input.setAttribute('aria-activedescendant', list[i].id);
      list[i].scrollIntoView({ block: 'nearest' });
    }

    onKey(e) {
      if (e.key === 'Escape') {
        if (!this.panel.hidden) { e.preventDefault(); e.stopPropagation(); this.close(); }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (this.panel.hidden) { if (this.results.innerHTML.trim() && this.input.value.trim()) this.open(); else return; }
        var list = this.options();
        if (!list.length) return;
        e.preventDefault();
        var n = list.length, i = this.active;
        i = e.key === 'ArrowDown' ? (i < 0 ? 0 : (i + 1) % n) : (i < 0 ? n - 1 : (i - 1 + n) % n);
        this.setActive(i);
        return;
      }
      if (e.key === 'Enter' && this.active > -1 && !this.panel.hidden) {
        var el = this.options()[this.active];
        if (!el) return;
        e.preventDefault();
        if (el.matches('a.sc-chip[data-sc-term]')) { this.input.value = el.dataset.scTerm; this.onInput(true); return; }
        window.location.href = el.href;
      }
    }

    place() {
      if (window.matchMedia('(max-width: 1024.98px)').matches) {
        var r = this.form.getBoundingClientRect();
        this.style.setProperty('--msb-sheet-top', Math.max(0, Math.round(r.bottom + 8)) + 'px');
      } else {
        this.style.removeProperty('--msb-sheet-top');
      }
    }

    open() {
      this.place();
      if (!this.panel.hidden) return;
      this.panel.hidden = false;
      this.input.setAttribute('aria-expanded', 'true');
      this.classList.add('is-open');
    }

    close() {
      clearTimeout(this.timer);
      if (this.panel.hidden) return;
      this.panel.hidden = true;
      this.setActive(-1);
      this.input.setAttribute('aria-expanded', 'false');
      this.classList.remove('is-open', 'is-loading');
    }
  }
  customElements.define('search-bar', SearchBar);
})();
