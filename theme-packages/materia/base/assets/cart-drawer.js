/* Materia Themes. Cart drawer scripts, moved out of the drawer snippets so
   they are one cached file instead of inline script on every page. Loaded
   deferred by snippets/cart-drawer-sheets; each part runs in the order it was
   drawn (cart-drawer-addons, cart-drawer-polish, cart-drawer-sheets), keeps
   its own window flag, and an error in one does not stop the next. */
/* == snippets/cart-drawer-addons == */
try {
  (function(){
    /* The cutoff is in the store's time: data-tz is the store's UTC offset (+0200), so the bar counts to the
       same moment for every visitor, wherever they are. */
    function storeOffsetMin(tz){
      var m = /^([+-])(\d\d):?(\d\d)$/.exec(tz || '');
      if (!m) return -new Date().getTimezoneOffset();
      return (m[1] === '-' ? -1 : 1) * (parseInt(m[2],10) * 60 + parseInt(m[3],10));
    }
    function pad(n){ return n < 10 ? '0' + n : '' + n; }
    function cdaTick(){
      var bars = document.querySelectorAll('[data-cd-urgency]');
      bars.forEach(function(el){
        var tpl = el.getAttribute('data-template') || '';
        var cutoff = (el.getAttribute('data-cutoff') || '16:00').split(':');
        var H = parseInt(cutoff[0],10), M = parseInt(cutoff[1],10) || 0;
        if (isNaN(H)) H = 16;
        var off = storeOffsetMin(el.getAttribute('data-tz'));
        var nowMs = Date.now();
        var store = new Date(nowMs + off * 60000);
        var endMs = Date.UTC(store.getUTCFullYear(), store.getUTCMonth(), store.getUTCDate(), H, M, 0) - off * 60000;
        var cutoffSec = H * 3600 + M * 60;
        var diff = (endMs - nowMs) / 1000;
        if (diff <= 0) {
          if (el.getAttribute('data-after') === 'tomorrow') diff += 86400;
          else {
            /* Past the cutoff: the bar leaves the layout, no space lingers. */
            if (!el.hidden) el.hidden = true;
            if (el.style.display !== 'none') el.style.display = 'none';
            return;
          }
        }
        if (el.hidden) el.hidden = false;
        if (el.style.display === 'none') el.style.display = '';
        var h = Math.floor(diff / 3600);
        var m = Math.floor((diff % 3600) / 60);
        var sec = Math.floor(diff % 60);
        var style = el.getAttribute('data-style') || 'bar';
        if (style === 'progress') {
          var p = cutoffSec > 0 && diff <= cutoffSec ? (cutoffSec - diff) / cutoffSec : 0;
          el.style.setProperty('--cda-urgency-p', p.toFixed(4));
        }
        var slot = el.querySelector('.cda-urgency__text');
        if (!slot) return;
        var timer = slot.querySelector('.cda-urgency__timer');
        if (style === 'boxes') {
          var parts = {h: pad(h), m: pad(m), s: pad(sec)};
          if (timer && timer.querySelector('[data-u]')) {
            timer.querySelectorAll('[data-u]').forEach(function(b){ var v = parts[b.getAttribute('data-u')]; if (b.textContent !== v) b.textContent = v; });
            return;
          }
          var boxes = '<strong class="cda-urgency__timer cda-urgency__timer--boxes"><b data-u="h">' + parts.h + '</b><i>:</i><b data-u="m">' + parts.m + '</b><i>:</i><b data-u="s">' + parts.s + '</b></strong>';
          slot.innerHTML = tpl.indexOf('{time}') !== -1 ? escapeHtml(tpl).replace('{time}', boxes) : escapeHtml(tpl) + ' ' + boxes;
          return;
        }
        var time = (h > 0 ? pad(h) + ':' : '') + pad(m) + ':' + pad(sec);
        if (timer) {
          /* Change the text in place: replacing it each second woke every page-wide DOM observer. */
          var tn = timer.firstChild;
          if (tn && tn.nodeType === 3 && !tn.nextSibling) { if (tn.nodeValue !== time) tn.nodeValue = time; }
          else if (timer.textContent !== time) timer.textContent = time;
        } else {
          var t = '<strong class="cda-urgency__timer">' + time + '</strong>';
          slot.innerHTML = tpl.indexOf('{time}') !== -1 ? escapeHtml(tpl).replace('{time}', t) : escapeHtml(tpl) + ' ' + t;
        }
      });
    }
    function escapeHtml(v){ var d = document.createElement('div'); d.textContent = v; return d.innerHTML; }
    /* Each tick (and every redraw) also wakes the parts that need a fresh element: live shipping rates and
       the platform's express checkout buttons. Both only act on elements they haven't handled yet. */
    var cdaTickTimers = cdaTick;
    cdaTick = function(){ cdaTickTimers(); try { window.cdaAfterRender && window.cdaAfterRender(); } catch (e) {} };
    /* Always run a tick on each render so newly-injected addons refresh
       immediately when the cart drawer is re-rendered after add/remove. */
    cdaTick();
    /* Single global interval — set only once. */
    if (!window.__cdaUrgencyInterval) {
      window.__cdaUrgencyInterval = setInterval(cdaTick, 1000);
    }
    /* Expose so cart-update code can call it explicitly if needed */
    window.cdaTick = cdaTick;
  })();
} catch (error) { setTimeout(() => { throw error; }); }
/* == end snippets/cart-drawer-addons == */
/* == snippets/cart-drawer-polish == */
try {
(() => {
  if (window.__materiaDrawerPresentationV6) return;
  window.__materiaDrawerPresentationV6 = true;
  const editor = () => !!window.Shopify?.designMode || document.documentElement.classList.contains('shopify-design-mode');
  // Editor state survives a live re-render or a reload of the preview frame.
  // A sandboxed frame can refuse sessionStorage, so window.name is the fallback.
  const key = 'materia.drawer.preview.v3';
  const read = () => {
    let raw = null;
    try { raw = sessionStorage.getItem(key); } catch (_) {}
    if (!raw && typeof window.name === 'string' && window.name.startsWith(key + '=')) raw = window.name.slice(key.length + 1);
    try { const saved = JSON.parse(raw); return saved && Date.now() - saved.time < 600000 ? saved : null; } catch (_) { return null; }
  };
  let state = editor() ? read() : null;
  let saveTimer = 0;
  const save = () => {
    const raw = JSON.stringify(state);
    try { sessionStorage.setItem(key, raw); } catch (_) {}
    try { if (!window.name || window.name.startsWith(key + '=')) window.name = key + '=' + raw; } catch (_) {}
  };
  const getCart = () => document.getElementById('minicart_wrapper');
  const isOpen = cart => !!cart && (cart.classList.contains('open') || !!cart.querySelector('.minicart__wrapper.open'));
  const restore = () => {
    if (!state?.open) return;
    const cart = getCart(); if (!cart) return;
    // Shown open in place, without sliding in again.
    const html = document.documentElement;
    html.classList.add('materia-drawer-restoring');
    cart.classList.add('open'); cart.querySelector('.minicart__wrapper')?.classList.add('open');
    html.classList.add('open-drawer', 'open-minicart');
    const scroll = cart.querySelector('.minicart-scroll'); if (scroll && state.scroll) scroll.scrollTop = state.scroll;
    if (state.sheet) {
      cart.querySelector('.cart__addon-content#' + state.sheet)?.classList.add('is-open');
      const opener = cart.querySelector('[data-open="' + state.sheet + '"]');
      opener?.classList.add('open'); opener?.setAttribute('aria-expanded', 'true');
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      html.classList.remove('materia-drawer-restoring');
      // open() was not called on a redrawn element: give it its click-away close.
      if (cart.isConnected && typeof cart.onBodyClick === 'function') {
        document.body.removeEventListener('click', cart.onBodyClick);
        document.body.addEventListener('click', cart.onBodyClick);
      }
    }));
  };
  // Editor only. The builder redraws sections with unsaved settings but not
  // the layout, where this drawer lives. The cart-drawer-live section holds an
  // inert copy of the drawer that the builder does redraw; after each redraw
  // the drawer takes the new settings from the copy, in place, keeping this
  // browser's items, the open state, the scroll position and an open sheet.
  if (editor()) {
    state = state || {open: false, scroll: 0, sheet: '', time: Date.now()};
    const persist = cart => {
      if (!cart) return;
      state = {open: isOpen(cart), scroll: cart.querySelector('.minicart-scroll')?.scrollTop || 0, sheet: cart.querySelector('.cart__addon-content.is-open')?.id || '', time: Date.now()};
      clearTimeout(saveTimer); saveTimer = setTimeout(save, 200);
    };
    const syncAttributes = (live, fresh, keep) => {
      for (const {name} of [...live.attributes]) if (!fresh.hasAttribute(name) && name !== 'tabindex') live.removeAttribute(name);
      for (const {name, value} of [...fresh.attributes]) {
        if (name === 'class') { const next = [value, ...keep.filter(c => live.classList.contains(c))].join(' '); if (live.className !== next) live.className = next; }
        else if (live.getAttribute(name) !== value) live.setAttribute(name, value);
      }
    };
    let lastSource = null, retry = 0;
    const applySource = () => {
      const source = document.querySelector('template[data-cart-drawer-source]');
      const cart = getCart();
      if (!source || !cart) return;
      const markup = source.innerHTML;
      if (lastSource === null) { lastSource = markup; return; }
      if (markup === lastSource) return;
      // Wait while the shopper is typing in the drawer or dragging a sheet.
      const active = document.activeElement;
      if ((cart.contains(active) && active.matches('input, textarea, select')) || cart.querySelector('.cart__addon-content.is-dragging, cart-item-variant-switch.is-loading')) { clearTimeout(retry); retry = setTimeout(applySource, 400); return; }
      const content = document.importNode(source.content, true);
      const fresh = content.querySelector('#minicart_wrapper');
      const wrapper = cart.querySelector('.minicart__wrapper'), next = fresh?.querySelector('.minicart__wrapper');
      if (!fresh || !wrapper || !next) return;
      lastSource = markup;
      const scroll = cart.querySelector('.minicart-scroll')?.scrollTop || 0;
      const sheet = cart.querySelector('.cart__addon-content.is-open')?.id || '';
      // The copy is drawn without this browser's cart: keep the items on screen.
      const liveBody = wrapper.querySelector('#minicart-form'), nextBody = next.querySelector('#minicart-form');
      const liveCount = liveBody?.querySelectorAll('.cart-item').length || 0, nextCount = nextBody?.querySelectorAll('.cart-item').length || 0;
      if (liveBody && nextBody && (liveCount !== nextCount || !liveCount)) {
        const liveList = liveBody.querySelector('#minicart .items'), nextList = nextBody.querySelector('#minicart .minicart-body .items');
        const items = liveBody.querySelector('#minicart .minicart-body');
        const target = nextBody.querySelector('#minicart .minicart-body, #minicart .cart-body');
        if (liveCount && liveList && nextList && nextBody.querySelector('.cart-footer')) {
          // Only the rows move; messages around them follow the new settings.
          nextList.replaceWith(liveList);
          nextBody.querySelector('.cart-editor-preview')?.remove();
          for (const selector of ['[data-cart-subtotal-price]', '[data-discounts-list]']) {
            const from = liveBody.querySelector(selector), to = nextBody.querySelector(selector);
            if (from && to) to.innerHTML = from.innerHTML;
          }
        } else if (liveCount && items && target && nextBody.querySelector('.cart-footer')) {
          target.replaceWith(items);
          nextBody.querySelector('.cart-editor-preview')?.remove();
          for (const selector of ['[data-cart-subtotal-price]', '[data-discounts-list]']) {
            const from = liveBody.querySelector(selector), to = nextBody.querySelector(selector);
            if (from && to) to.innerHTML = from.innerHTML;
          }
        } else {
          nextBody.replaceWith(liveBody);
        }
        const label = cart.querySelector('.cart-count-drawer')?.textContent;
        if (label) next.querySelectorAll('.cart-count-drawer').forEach(el => { el.textContent = label; });
        const bar = cart.querySelector('free-ship-progress-bar'), nextBar = next.querySelector('free-ship-progress-bar');
        if (bar && nextBar) nextBar.setAttribute('data-order', bar.dataset.order || '0');
      }
      // Colour blocks are tagged with data-cart-drawer-style; update each by
      // name, add a new one, remove one the new settings no longer write.
      const liveBlocks = new Map([...document.querySelectorAll('style[data-cart-drawer-style]')].filter(el => !el.closest('template')).map(el => [el.dataset.cartDrawerStyle, el]));
      const freshBlocks = [...content.querySelectorAll('style[data-cart-drawer-style]')];
      for (const style of freshBlocks) {
        const current = liveBlocks.get(style.dataset.cartDrawerStyle);
        if (current) { if (current.textContent !== style.textContent) current.textContent = style.textContent; liveBlocks.delete(style.dataset.cartDrawerStyle); }
        else cart.before(style.cloneNode(true));
      }
      liveBlocks.forEach(style => style.remove());
      syncAttributes(cart, fresh, ['open', 'cart-refreshing']);
      syncAttributes(wrapper, next, ['open']);
      wrapper.replaceChildren(...next.childNodes);
      const scroller = wrapper.querySelector('.minicart-scroll'); if (scroller) scroller.scrollTop = scroll;
      if (sheet) { wrapper.querySelector('#' + sheet)?.classList.add('is-open'); const opener = wrapper.querySelector('[data-open="' + sheet + '"]'); opener?.classList.add('open'); opener?.setAttribute('aria-expanded', 'true'); }
      cart.cartAction?.();
      window.cdaTick?.();
      document.querySelector('free-ship-progress-bar')?.init?.(document.querySelector('free-ship-progress-bar').dataset.order);
      document.dispatchEvent(new CustomEvent('materia:cart-drawer-updated'));
    };
    // Safety net: if the visible drawer itself is ever replaced, the new one
    // opens in place and keeps this browser's rows.
    const carry = (old, fresh) => {
      const oldList = old.querySelector('#minicart .items'), oldBody = old.querySelector('#minicart-form'), newBody = fresh.querySelector('#minicart-form');
      const had = old.querySelectorAll('.cart-item').length;
      if (!had || !oldBody || !newBody || fresh.querySelectorAll('.cart-item').length === had) return;
      const newList = newBody.querySelector('#minicart .minicart-body .items'), empty = newBody.querySelector('#minicart .cart-body');
      if (oldList && newList) newList.replaceWith(oldList);
      else if (empty && newBody.querySelector('.cart-footer')) empty.replaceWith(old.querySelector('#minicart .minicart-body'));
      else newBody.replaceChildren(...oldBody.childNodes);
      newBody.querySelector('.cart-editor-preview')?.remove();
      const label = old.querySelector('.cart-count-drawer')?.textContent;
      if (label) fresh.querySelectorAll('.cart-count-drawer').forEach(el => { el.textContent = label; });
      for (const selector of ['[data-cart-subtotal-price]', '[data-discounts-list]']) {
        const from = old.querySelector(selector), to = fresh.querySelector(selector);
        if (from && to) to.innerHTML = from.innerHTML;
      }
    };
    // Watch for the builder redrawing the copy, and the drawer for the shopper's own changes.
    let removed = null;
    new MutationObserver(records => {
      let replaced = false;
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node.nodeType !== 1 || node.isConnected) continue;
          const old = node.id === 'minicart_wrapper' ? node : (node.firstElementChild ? node.querySelector('#minicart_wrapper') : null);
          if (old && !old.closest('template')) { removed = old; replaced = true; }
        }
        for (const node of record.addedNodes) if (node.nodeType === 1 && (node.id === 'minicart_wrapper' || (node.firstElementChild && node.querySelector('#minicart_wrapper')))) replaced = true;
      }
      if (replaced) {
        const fresh = getCart();
        if (fresh && removed && fresh !== removed) { if (removed.classList.contains('open') || removed.querySelector('.minicart__wrapper.open')) persist(removed); carry(removed, fresh); }
        removed = null;
        restore(); watchCart();
      }
      if (records.some(r => r.target.closest?.('#shopify-section-cart-drawer-live') || [...r.addedNodes].some(n => n.nodeType === 1 && (n.id === 'shopify-section-cart-drawer-live' || n.querySelector?.('template[data-cart-drawer-source]'))))) applySource();
    }).observe(document.body || document.documentElement, {subtree: true, childList: true, characterData: true});
    const cartWatch = new MutationObserver(() => persist(getCart()));
    const watchCart = () => { cartWatch.disconnect(); const cart = getCart(); if (cart) cartWatch.observe(cart, {subtree: true, attributes: true, attributeFilter: ['class']}); };
    watchCart();
    window.addEventListener('pagehide', () => { clearTimeout(saveTimer); persist(getCart()); save(); });
    document.addEventListener('scroll', event => { if (event.target.matches?.('.minicart-scroll')) persist(getCart()); }, {capture: true, passive: true});
    const boot = () => { applySource(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
  }
  document.addEventListener('click', event => {
    const scrim = event.target.closest?.('.cart-drawer-sheet-scrim'); if (!scrim) return;
    event.preventDefault(); const cart = scrim.closest('cart-notification');
    cart.querySelectorAll('.cart__addon-content.is-open').forEach(sheet => sheet.classList.remove('is-open'));
    cart.querySelectorAll('.mini_cart_addon_btn.open').forEach(button => { button.classList.remove('open'); button.setAttribute('aria-expanded', 'false'); });
  });
  if (editor()) restore();
})();
} catch (error) { setTimeout(() => { throw error; }); }
/* == end snippets/cart-drawer-polish == */
/* == snippets/cart-drawer-sheets == */
try {
(() => {
  if (window.__materiaCartSheetsV2) return;
  window.__materiaCartSheetsV2 = true;
  // Dragging a sheet down to close it is materiaSheetDrag in materia-experience.js,
  // shared with the country picker and the variant editor.
  const dragging = () => !!document.querySelector('#minicart_wrapper .cart__addon-content.is-dragging');

  function closeSheet(sheet) {
    const cart = sheet.closest('cart-notification');
    sheet.classList.remove('is-open');
    const opener = cart?.querySelector('.mini_cart_addon_btn[data-open="' + sheet.id + '"]');
    opener?.classList.remove('open');
    opener?.setAttribute('aria-expanded', 'false');
    if (sheet.contains(document.activeElement)) opener?.focus({preventScroll: true});
  }

  // Opening, cancelling and saving are handled here for every drawer render,
  // including bodies swapped in after a cart change. Capture phase, so the
  // older per-element listeners do not run a second time.
  function openSheet(button) {
    const cart = button.closest('cart-notification');
    const sheet = cart?.querySelector('#' + CSS.escape(button.dataset.open));
    if (!sheet) return;
    const wasOpen = sheet.classList.contains('is-open');
    cart.querySelectorAll('.cart__addon-content.is-open').forEach(open => closeSheet(open));
    if (wasOpen) return;
    sheet.classList.add('is-open');
    button.classList.add('open');
    button.setAttribute('aria-expanded', 'true');
    if (sheet.id === 'shipping') {
      const country = sheet.querySelector('#address_country');
      if (country?.options.length && !country.dataset.filled && typeof window.Shopify?.CountryProvinceSelector === 'function' && !country.dataset.ready) {
        try { new window.Shopify.CountryProvinceSelector('address_country', 'address_province', {hideElement: 'address_province_container'}); country.dataset.ready = 'true'; } catch (_) {}
      }
      fillCountries(sheet);
    }
    if (window.matchMedia('(pointer: coarse)').matches) {
      if (!sheet.hasAttribute('tabindex')) sheet.setAttribute('tabindex', '-1');
      sheet.focus({preventScroll: true});
    } else {
      sheet.querySelector('textarea, input:not([type="hidden"]), select')?.focus({preventScroll: true});
    }
  }
  async function saveNote(button) {
    const sheet = button.closest('.cart__addon-content');
    const field = sheet?.querySelector('textarea');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(window.routes?.cart_update_url || '/cart/update.js', {
        method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({note: field ? field.value : ''})
      });
      if (!response.ok) throw new Error(String(response.status));
      if (field) field.defaultValue = field.value;
      closeSheet(sheet);
    } catch (_) {
      if (typeof window.showToast === 'function' && window.cartStrings?.error) window.showToast(window.cartStrings.error, 3000, 'modal-error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }
  document.addEventListener('click', event => {
    const target = event.target;
    if (!target.closest?.('#minicart_wrapper')) return;
    const opener = target.closest('.mini_cart_addon_btn[data-open]');
    const cancel = !opener && target.closest('.cart__addon-content .btn-cancel');
    const note = !opener && !cancel && target.closest('.cart__addon-content [data-action="note"]');
    const gift = !opener && !cancel && !note && target.closest('.cart__addon-content .add-giftwrap');
    const leave = !opener && !cancel && !note && !gift && target.closest('#minicart-form .close-cart');
    if (!opener && !cancel && !note && !gift && !leave) return;
    event.preventDefault();
    event.stopPropagation();
    if (leave) { const cart = leave.closest('cart-notification'); if (typeof cart?.close === 'function') cart.close(); }
    else if (opener) openSheet(opener);
    else if (cancel) closeSheet(cancel.closest('.cart__addon-content'));
    else if (note) saveNote(note);
    else {
      const cart = gift.closest('cart-notification');
      if (typeof cart?.addGiftwrapClick === 'function') cart.addGiftwrapClick({preventDefault() {}, currentTarget: gift});
    }
  }, true);

  // Shipping estimate. Storelib may send no country list: fill one in the
  // shopper's language, with provinces where checkout asks for them.
  const COUNTRIES = 'AD AE AF AG AI AL AM AO AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PS PT PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
  const PROVINCES = {IT: "AG Agrigento|AL Alessandria|AN Ancona|AO Aosta|AR Arezzo|AP Ascoli Piceno|AT Asti|AV Avellino|BA Bari|BT Barletta-Andria-Trani|BL Belluno|BN Benevento|BG Bergamo|BI Biella|BO Bologna|BZ Bolzano|BS Brescia|BR Brindisi|CA Cagliari|CL Caltanissetta|CB Campobasso|CE Caserta|CT Catania|CZ Catanzaro|CH Chieti|CO Como|CS Cosenza|CR Cremona|KR Crotone|CN Cuneo|EN Enna|FM Fermo|FE Ferrara|FI Firenze|FG Foggia|FC Forlì-Cesena|FR Frosinone|GE Genova|GO Gorizia|GR Grosseto|IM Imperia|IS Isernia|AQ L'Aquila|SP La Spezia|LT Latina|LE Lecce|LC Lecco|LI Livorno|LO Lodi|LU Lucca|MC Macerata|MN Mantova|MS Massa-Carrara|MT Matera|ME Messina|MI Milano|MO Modena|MB Monza e Brianza|NA Napoli|NO Novara|NU Nuoro|OR Oristano|PD Padova|PA Palermo|PR Parma|PV Pavia|PG Perugia|PU Pesaro e Urbino|PE Pescara|PC Piacenza|PI Pisa|PT Pistoia|PN Pordenone|PZ Potenza|PO Prato|RG Ragusa|RA Ravenna|RC Reggio Calabria|RE Reggio Emilia|RI Rieti|RN Rimini|RM Roma|RO Rovigo|SA Salerno|SS Sassari|SV Savona|SI Siena|SR Siracusa|SO Sondrio|SU Sud Sardegna|TA Taranto|TE Teramo|TR Terni|TO Torino|TP Trapani|TN Trento|TV Treviso|TS Trieste|UD Udine|VA Varese|VE Venezia|VB Verbano-Cusio-Ossola|VC Vercelli|VR Verona|VV Vibo Valentia|VI Vicenza|VT Viterbo", US: "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming", CA: "AB Alberta|BC British Columbia|MB Manitoba|NB New Brunswick|NL Newfoundland and Labrador|NT Northwest Territories|NS Nova Scotia|NU Nunavut|ON Ontario|PE Prince Edward Island|QC Quebec|SK Saskatchewan|YT Yukon"};
  function fillCountries(sheet) {
    const country = sheet.querySelector('#address_country');
    const province = sheet.querySelector('#address_province');
    const box = sheet.querySelector('#address_province_container');
    if (!country) return;
    const real = [...country.options].filter(option => option.value);
    if (!real.length) {
      let names = null;
      try { names = new Intl.DisplayNames([country.dataset.locale || document.documentElement.lang || 'en'], {type: 'region'}); } catch (_) {}
      const list = COUNTRIES.map(code => [code, names?.of(code) || code]).sort((a, b) => a[1].localeCompare(b[1]));
      country.replaceChildren(...list.map(([code, name]) => { const option = new Option(name, code); option.dataset.code = code; return option; }));
      const wanted = (country.dataset.defaultCountry || '').toUpperCase();
      if (COUNTRIES.includes(wanted)) country.value = wanted;
      country.dataset.filled = 'true';
    }
    const syncProvinces = () => {
      if (!province) return;
      const selected = country.selectedOptions[0];
      let entries = null;
      try { entries = JSON.parse(selected?.dataset.provinces || 'null'); } catch (_) {}
      if (!entries?.length) entries = (PROVINCES[selected?.dataset.code || country.value] || '').split('|').filter(Boolean).map(item => [item.slice(0, item.indexOf(' ')), item.slice(item.indexOf(' ') + 1)]);
      if (entries.length) province.replaceChildren(...entries.map(([value, name]) => new Option(name || value, value)));
      else province.replaceChildren();
      if (box) { box.hidden = !entries.length; box.style.display = entries.length ? '' : 'none'; }
    };
    if (!country.dataset.bound) {
      country.dataset.bound = 'true';
      country.addEventListener('change', syncProvinces);
    }
    if (!province?.options.length) syncProvinces();
    // Another script (the platform's country/province helper) can hide the state
    // row; the platform needs the state for countries that have them.
    else if (box) { box.hidden = false; box.style.display = ''; }
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('#minicart_wrapper [data-action="shipping"]');
    if (!button) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (button.disabled) return;
    const panel = button.closest('#shipping'), message = panel?.querySelector('.addon-message');
    if (!panel || !message) return;
    fillCountries(panel);
    const country = panel.querySelector('#address_country');
    const selected = country?.selectedOptions[0];
    const params = new URLSearchParams();
    // Standard rates expect the country name; a filled list carries the code.
    params.set('shipping_address[zip]', panel.querySelector('#AddressZip')?.value.trim() || '');
    params.set('shipping_address[country]', country?.dataset.filled ? (selected?.textContent || '') : (country?.value || ''));
    params.set('shipping_address[country_code]', selected?.dataset.code || '');
    params.set('shipping_address[province]', panel.querySelector('#address_province')?.value || '');
    const showFallback = () => {
      message.classList.remove('error');
      const fallback = panel.querySelector('[data-shipping-fallback]');
      if (fallback) message.replaceChildren(...[...fallback.children].map(node => node.cloneNode(true)));
      else message.textContent = message.dataset.unavailable || '';
    };
    button.disabled = true; message.replaceChildren(); message.setAttribute('aria-busy', 'true');
    try {
      const base = String(window.routes?.cart_url || '/cart').replace(/\/$/, '');
      const response = await fetch(base + '/shipping_rates.json?' + params, {credentials: 'same-origin', headers: {Accept: 'application/json'}});
      let data = null;
      try { data = await response.json(); } catch (_) {}
      if (!data || response.status === 404 || response.status === 405 || (response.ok && !Array.isArray(data.shipping_rates))) { showFallback(); return; }
      if (!response.ok) {
        // The platform says what is wrong with the address, field by field
        // ({"zip":["is not valid for United States"]}): show that, readably.
        const field = key => ({zip: panel.querySelector('label[for="AddressZip"]')?.textContent.trim() || 'Zip', country: panel.querySelector('label[for="address_country"]')?.textContent.trim() || 'Country', province: panel.querySelector('label[for="address_province"]')?.textContent.trim() || (window.mtUiStrings||{}).province || 'Province'}[key] || '');
        const text = Object.entries(data).map(([key, value]) => [field(key), [].concat(value).join(', ')].filter(Boolean).join(' ')).join('. ');
        const error = new Error(text); error.fromShopify = true; throw error;
      }
      message.classList.remove('error');
      // Remembered for the drawer's live "Estimated shipping" line.
      try { localStorage.setItem('mt:ship-addr', JSON.stringify({zip: params.get('shipping_address[zip]'), country: params.get('shipping_address[country_code]') || params.get('shipping_address[country]'), province: params.get('shipping_address[province]')})); window.cdaEtaRefresh?.(); } catch (_) {}
      if (!data.shipping_rates.length) { showFallback(); return; }
      const list = document.createElement('ul'); list.className = 'shipping-rates';
      for (const rate of data.shipping_rates) {
        const li = document.createElement('li'); li.className = 'shipping-rate';
        const name = document.createElement('span'); name.className = 'shipping-rate__name'; name.textContent = rate.name;
        const price = document.createElement('span'); price.className = 'shipping-rate__price';
        price.textContent = window.Shopify?.formatMoney ? window.Shopify.formatMoney(Math.round(Number(rate.price) * 100), window.cartStrings?.money_format) : String(rate.price) + (window.cartStrings?.cart_symbol ? ' ' + window.cartStrings.cart_symbol : '');
        li.append(name, price);
        if (message.dataset.showDeliveryDays === 'true' && rate.delivery_days?.length) {
          const days = document.createElement('span'); days.className = 'shipping-rate__eta';
          days.textContent = [...new Set(rate.delivery_days)].join('–') + ' ' + (rate.delivery_days.at(-1) === 1 ? message.dataset.deliveryDayOne : message.dataset.deliveryDaysOther);
          li.append(days);
        }
        list.append(li);
      }
      message.append(list);
    } catch (error) {
      message.classList.add('error'); message.textContent = (error.fromShopify && error.message) || window.cartStrings?.error || error.message;
    } finally { button.disabled = false; message.removeAttribute('aria-busy'); }
  }, true);

  // The dimmed page behind the drawer always closes it, even when the drawer
  // was re-rendered by the editor and its own listeners are not attached.
  // The close buttons always close the drawer, also after the builder redraws
  // it and the buttons it bound at start are gone.
  document.addEventListener('click', event => {
    const button = event.target.closest?.('#minicart_wrapper :is(.close-cart-button, .close-cart)');
    if (!button || button.closest('.cart__addon-content')) return;
    const cart = button.closest('cart-notification') || document.getElementById('minicart_wrapper');
    if (typeof cart?.close !== 'function') return;
    event.preventDefault();
    cart.close();
  });
  document.addEventListener('click', event => {
    if (!event.target.closest?.('.overlayminicart')) return;
    const cart = document.getElementById('minicart_wrapper');
    if (cart?.classList.contains('open') && typeof cart.close === 'function') cart.close();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || dragging()) return;
    const cart = document.getElementById('minicart_wrapper');
    if (!cart?.classList.contains('open') || cart.querySelector('.cart__addon-content.is-open, cart-item-variant-switch:not([hidden])')) return;
    if (typeof cart.close === 'function') cart.close();
  });

  // Readable text whatever scheme is picked. Some schemes are made for text
  // over dark photos (white text on a white background); in the drawer that
  // hides the title, products and quantities. When the scheme's text has less
  // than 3:1 contrast with its background, the drawer's text, headings, icons
  // and dividers switch to near black (or near white on a dark background).
  // Buttons keep their own colours.
  const rgb = value => { const m = String(value).match(/[\d.]+/g); return m && m.length >= 3 ? m.slice(0, 4).map(Number) : null; };
  const luminance = ([r, g, b]) => { const c = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * c(r) + .7152 * c(g) + .0722 * c(b); };
  const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  function ensureInk() {
    const cart = document.getElementById('minicart_wrapper');
    const panel = cart?.querySelector('.minicart__wrapper');
    if (!panel) return;
    const style = getComputedStyle(panel);
    const bg = rgb(style.backgroundColor), fg = rgb(style.color);
    let ink = document.getElementById('materia-cart-ink');
    if (!bg || (bg.length === 4 && bg[3] === 0)) { ink?.remove(); return; }
    const color = luminance(bg) > .35 ? '#1a1a1a' : '#f5f5f5';
    // A main button filled with the drawer's own background gets a thin edge.
    const button = cart.querySelector('.btn-checkout, .minicart-action.btn-primary');
    const fill = button && rgb(getComputedStyle(button).backgroundColor);
    const edge = fill && (fill.length < 4 || fill[3] > 0) && contrast(bg, fill) < 1.3
      ? `html body #minicart_wrapper.minicart :is(.btn-checkout, .minicart-action.btn-primary, .cart__addon-content :is(.btn-save, .coupon-apply)) { box-shadow: inset 0 0 0 1px ${color} !important; }` : '';
    const unreadable = fg && contrast(bg, fg) < 3;
    if (!unreadable && !edge) { ink?.remove(); return; }
    const css = edge + (unreadable ? `html body #minicart_wrapper.minicart, html body #minicart_wrapper.minicart :is(.minicart__wrapper, .minicart-form, .cart-footer, .drawer-bottom, .cart__addon-content) {
  --color-text: ${color} !important; --color-heading: ${color} !important; --color-border: color-mix(in srgb, ${color} 18%, transparent) !important; color: ${color} !important; }
html body #minicart_wrapper.minicart :is(.minicart-heading, .minicart-heading *, .cart-count, .cart-count-drawer, .close-cart-button, .close-cart-button svg, .close-cart-button svg path, .countdown-inner *, .cart-empty :is(h1, h2, h3, h4, h5, h6, .h6, p), .minicart__product-name, .minicart__product-name a, .minicart__item-variant, .product-option, .quantity-input, .quantity__button, .minicart__item-edit, .cart-remove, .cart-remove svg, .subtotal :is(h5, .subtotal-price), .cart-terms__text, .cart-tool-label, .cart-shipping-label, .mini_cart_addon_btn, .cart-recommend .minicart-heading, .cart-recommend .product-item__name, .cart-recommend .product-item__name a, .cart-recommend .price) {
  color: ${color} !important; }
html body #minicart_wrapper.minicart :is(.quantity-input, .minicart__actions, .minicart__item-edit, .cart-terms__check, .cart-addons, .cart-addons > div) { border-color: color-mix(in srgb, ${color} 22%, transparent) !important; }` : '');
    if (!ink) { ink = document.createElement('style'); ink.id = 'materia-cart-ink'; document.head.append(ink); }
    if (ink.textContent !== css) ink.textContent = css;
  }
  // Reading the drawer's colours forces a style pass of the whole page, so it
  // is done only when they can matter: once while the page is idle after
  // load, and in the frame the drawer opens if anything changed since (a
  // style added, new drawer markup). A closed drawer is never checked again
  // on every change; it was three or four forced passes (60-90ms) per load.
  let inkFrame = 0, inkDirty = true;
  const drawerShown = () => {
    if (document.documentElement.classList.contains('open-minicart')) return true;
    const cart = document.getElementById('minicart_wrapper');
    return !!cart && (cart.classList.contains('open') || !!cart.querySelector('.minicart__wrapper.open'));
  };
  const runInk = () => { inkFrame = 0; if (!inkDirty) return; inkDirty = false; ensureInk(); };
  const queueInk = () => {
    inkDirty = true;
    if (inkFrame || !drawerShown()) return;
    inkFrame = requestAnimationFrame(runInk);
  };
  const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, {timeout: 3000}) : fn => setTimeout(fn, 600);
  const inkWhenIdle = () => idle(() => { if (inkDirty && !inkFrame) runInk(); });
  if (document.readyState === 'complete') inkWhenIdle(); else window.addEventListener('load', inkWhenIdle, {once: true});
  if (drawerShown()) queueInk();
  document.addEventListener('materia:cart-drawer-updated', queueInk);
  // Check again when the drawer opens and when its markup or colours arrive.
  new MutationObserver(queueInk).observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
  new MutationObserver(records => { if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.id === 'minicart_wrapper' || (n.tagName === 'STYLE' && n.id !== 'materia-cart-ink'))))) queueInk(); })
    .observe(document.body || document.documentElement, {subtree: true, childList: true});

})();
} catch (error) { setTimeout(() => { throw error; }); }
/* == end snippets/cart-drawer-sheets == */
/* == checkout button price (Cart Drawer > Checkout button text) ==
   "Checkout · price" mirrors the drawer subtotal, whichever path updated it
   (patched totals, optimistic quantity paint, a full redraw). */
try {
  (function(){
    if (window.__materiaCheckoutPrice) return;
    window.__materiaCheckoutPrice = true;
    let frame = 0;
    const sync = () => {
      frame = 0;
      document.querySelectorAll('#minicart_wrapper [data-checkout-price]').forEach(slot => {
        const scope = slot.closest('#minicart-form') || document.getElementById('minicart_wrapper');
        const total = scope && scope.querySelector('[data-cart-subtotal-price]');
        const text = total && total.textContent.replace(/\s+/g, ' ').trim();
        if (text && slot.textContent !== text) slot.textContent = text;
      });
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(sync); };
    const watch = () => {
      const drawer = document.getElementById('minicart_wrapper');
      if (!drawer || drawer.__materiaCheckoutWatch) return;
      drawer.__materiaCheckoutWatch = true;
      new MutationObserver(queue).observe(drawer, {subtree: true, childList: true, characterData: true});
      queue();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch, {once: true}); else watch();
    document.addEventListener('materia:cart-drawer-updated', () => { watch(); queue(); });
    document.addEventListener('shopify:section:load', () => setTimeout(watch));
  })();
} catch (error) { setTimeout(() => { throw error; }); }
/* == "You might also like" carousel (snippets/minicart-form-body, cart-recommend-card) ==
   Native scroll-snap: touch swipes scroll it, the arrows move one card and
   turn off at either end, and each card's select sets the variant, price and
   Add button. The form itself is added by CartNotification. */
try {
  (function(){
    if (customElements.get('cart-rec-carousel')) return;
    const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    class CartRecCarousel extends HTMLElement {
      connectedCallback() {
        if (this._ready) return;
        this._ready = true;
        this.track = this.querySelector('[data-cart-rec-track]');
        this.prev = this.querySelector('[data-cart-rec-prev]');
        this.next = this.querySelector('[data-cart-rec-next]');
        if (!this.track) return;
        this._update = () => { this._frame = 0; this.update(); };
        this._queue = () => { if (!this._frame) this._frame = requestAnimationFrame(this._update); };
        this.track.addEventListener('scroll', this._queue, {passive: true});
        this.prev?.addEventListener('click', () => this.go(-1));
        this.next?.addEventListener('click', () => this.go(1));
        this.addEventListener('change', event => {
          if (event.target.matches?.('.cart-rec__select')) this.pick(event.target);
        });
        // Variant chips: a tap picks; arrow keys move along the row (one tab stop per card).
        this.addEventListener('click', event => {
          const chip = event.target.closest?.('.cart-rec__chip');
          if (chip && this.contains(chip)) { event.preventDefault(); this.choose(chip); }
        });
        this.addEventListener('keydown', event => {
          const chip = event.target.closest?.('.cart-rec__chip'); if (!chip) return;
          const keys = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}; let d = keys[event.key]; if (!d) return;
          if (this.rtl && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) d = -d;
          const all = [...chip.parentElement.querySelectorAll('.cart-rec__chip')]; const next = all[(all.indexOf(chip) + d + all.length) % all.length];
          event.preventDefault(); next.focus({preventScroll: true}); this.choose(next);
        });
        if (window.ResizeObserver) { this._ro = new ResizeObserver(this._queue); this._ro.observe(this.track); }
        this._mo = new MutationObserver(this._queue);
        this._mo.observe(this.track, {childList: true});
        this._queue();
      }
      disconnectedCallback() {
        this._ro?.disconnect(); this._mo?.disconnect(); this._ready = false;
        cancelAnimationFrame(this._frame); this._frame = 0;
      }
      get rtl() { return getComputedStyle(this.track).direction === 'rtl'; }
      step() {
        const slide = this.track.querySelector('.cart-rec__slide');
        if (!slide) return this.track.clientWidth;
        const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
        return slide.getBoundingClientRect().width + gap;
      }
      go(dir) {
        const left = this.step() * dir * (this.rtl ? -1 : 1);
        this.track.scrollBy({left, behavior: reduced() ? 'auto' : 'smooth'});
      }
      update() {
        const t = this.track;
        if (!t) return;
        const pos = Math.abs(t.scrollLeft), max = t.scrollWidth - t.clientWidth;
        const scrollable = max > 2;
        this.classList.toggle('is-static', !scrollable);
        if (this.prev) this.prev.disabled = !scrollable || pos <= 2;
        if (this.next) this.next.disabled = !scrollable || pos >= max - 2;
      }
      // A chip: mark it, set the form's variant, bring it fully into view, then update the card.
      choose(chip) {
        if (chip.getAttribute('aria-checked') === 'true') return;
        const row = chip.parentElement, card = chip.closest('[data-cart-rec-card]');
        row.querySelectorAll('.cart-rec__chip').forEach(c => { const on = c === chip; c.setAttribute('aria-checked', String(on)); c.tabIndex = on ? 0 : -1; });
        const input = card?.querySelector('input[name="id"]'); if (input) input.value = chip.dataset.variant;
        const r = row.getBoundingClientRect(), c = chip.getBoundingClientRect();
        if (c.left < r.left + 4 || c.right > r.right - 4) row.scrollBy({left: (c.left + c.width / 2) - (r.left + r.width / 2), behavior: reduced() ? 'auto' : 'smooth'});
        this.pick(chip);
      }
      pick(select) {
        const card = select.closest('[data-cart-rec-card]');
        const chip = select.classList.contains('cart-rec__chip');
        const option = chip ? {value: select.dataset.variant, dataset: select.dataset, disabled: select.hasAttribute('data-sold-out')} : select.selectedOptions[0];
        if (!card || !option) return;
        const now = card.querySelector('.cart-rec__price-now');
        if (now && option.dataset.price) now.textContent = option.dataset.price;
        let was = card.querySelector('.cart-rec__price-was');
        if (option.dataset.compare) {
          if (!was) { was = document.createElement('s'); was.className = 'cart-rec__price-was'; now?.after(was); }
          was.textContent = option.dataset.compare;
        } else was?.remove();
        const img = card.querySelector('.cart-rec__img');
        if (img && img.tagName === 'IMG') {
          // A variant without its own picture shows the product's again.
          if (img.dataset.recSrc == null) { img.dataset.recSrc = img.getAttribute('src') || ''; img.dataset.recSrcset = img.getAttribute('srcset') || ''; }
          if (option.dataset.image) { img.removeAttribute('srcset'); img.src = option.dataset.image; }
          else if (img.getAttribute('src') !== img.dataset.recSrc) { img.src = img.dataset.recSrc; if (img.dataset.recSrcset) img.setAttribute('srcset', img.dataset.recSrcset); }
        }
        const button = card.querySelector('.cart-rec__add');
        if (button) {
          const off = option.disabled;
          button.disabled = off;
          button.toggleAttribute('aria-disabled', off);
          if (off) button.setAttribute('aria-disabled', 'true');
          // "Added" follows the chosen variant: shown only when that one is in the cart.
          const label = button.querySelector('.pc-atc__label');
          const added = !!this.closest('cart-notification')?._recommendationAdded?.has(String(option.value));
          if (label) {
            label.dataset.addLabel ??= label.textContent;
            label.textContent = added ? (this.closest('[data-added-text]')?.dataset.addedText || label.dataset.addLabel) : label.dataset.addLabel;
          }
          button.dataset.added = String(added);
        }
      }
    }
    customElements.define('cart-rec-carousel', CartRecCarousel);
  })();
} catch (error) { setTimeout(() => { throw error; }); }

/* == checkout agreement helper (drawer and cart page) ==
   A checkout button waiting for the agreement is disabled, and a disabled button says nothing when it is
   pressed. A press on it now shows the hint under the checkbox and points at the box. Express checkout
   buttons ([data-terms-gated]) stay visible but are switched off until the box is ticked. */
(() => {
  if (window.__mtTermsHint) return;
  window.__mtTermsHint = true;
  const boxFor = key => document.getElementById(key === 'drawer' ? 'cart-terms-agree-drawer' : 'cart-terms-agree');
  const sync = () => {
    document.querySelectorAll('[data-terms-gated]').forEach(group => {
      const agreed = !!boxFor(group.dataset.termsGated)?.checked;
      group.toggleAttribute('inert', !agreed);
      group.setAttribute('aria-disabled', agreed ? 'false' : 'true');
    });
    ['drawer', 'page'].forEach(key => {
      const box = boxFor(key); if (!box) return;
      // The tick is remembered while the cart is redrawn (a quantity change swaps the whole drawer body).
      if (box.dataset.termsSeen !== '1') { box.dataset.termsSeen = '1'; if (window['__mtTermsAgreed_' + key] && !box.checked) { box.checked = true; box.dispatchEvent(new Event('change', {bubbles: true})); } }
      if (box.checked) { const terms = box.closest('cart-terms, .cart-terms'); terms?.classList.remove('is-missing'); const hint = terms?.querySelector('.cart-terms__hint'); if (hint) hint.hidden = true; }
    });
  };
  const remind = key => {
    const box = boxFor(key); if (!box || box.checked) return;
    const terms = box.closest('cart-terms, .cart-terms'); if (!terms) return;
    const hint = terms.querySelector('.cart-terms__hint'); if (hint) hint.hidden = false;
    terms.classList.remove('is-missing'); void terms.offsetWidth; terms.classList.add('is-missing');
    terms.scrollIntoView({block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    box.focus({preventScroll: true});
  };
  document.addEventListener('change', event => {
    const box = event.target; if (!box?.matches?.('#cart-terms-agree-drawer, #cart-terms-agree')) return;
    window['__mtTermsAgreed_' + (box.id === 'cart-terms-agree' ? 'page' : 'drawer')] = box.checked;
    sync();
  });
  // Disabled controls swallow the click, so the press is matched by position instead.
  document.addEventListener('pointerup', event => {
    for (const control of document.querySelectorAll('[data-requires-terms][disabled], [data-requires-terms][aria-disabled="true"], [data-terms-gated][inert]')) {
      const r = control.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) { remind(control.dataset.requiresTerms || control.dataset.termsGated); return; }
    }
  }, true);
  ['DOMContentLoaded', 'cart:refresh', 'cart:updated', 'materia:cart-drawer-updated', 'shopify:section:load'].forEach(name => document.addEventListener(name, sync));
  if ('MutationObserver' in window) {
    let frame = 0;
    new MutationObserver(records => {
      if (frame) return;
      if (!records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('[data-terms-gated], .cart-terms, cart-terms, #minicart-form') || n.querySelector?.('[data-terms-gated], .cart-terms__input'))))) return;
      frame = requestAnimationFrame(() => { frame = 0; sync(); });
    }).observe(document.documentElement, {childList: true, subtree: true});
  }
  sync();
})();

/* == Cart boosters that talk to the platform (snippets/cart-drawer-addons, minicart-form-body) ==
   Free gift: added to the cart once the order reaches the amount, removed when it drops below.
   Live shipping: the cheapest real rate for the visitor's address.
   Express checkout: the platform's buttons start again after the drawer is redrawn. */
try {
  (function(){
    if (window.__cdaShopify) return;
    window.__cdaShopify = true;
    const root = () => String(window.Shopify?.routes?.root || '/').replace(/\/?$/, '/');
    const json = {'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'};
    const drawer = () => document.querySelector('cart-notification') || document.querySelector('cart-drawer');
    const sectionIds = cart => (cart && typeof cart.getSectionsToRender === 'function') ? cart.getSectionsToRender().map(x => x.id || x.section).filter(Boolean) : [];
    const money = cents => {
      const f = window.cartStrings?.money_format || '${{amount}}';
      try { if (typeof window.Shopify?.formatMoney === 'function') { const v = window.Shopify.formatMoney(cents, f); if (v && !/NaN|undefined/.test(v)) return v; } } catch (_) {}
      const key = (f.match(/\{\{\s*(\w+)\s*\}\}/) || [])[1] || 'amount';
      const map = {amount: [2, ',', '.'], amount_no_decimals: [0, ',', '.'], amount_with_comma_separator: [2, '.', ','], amount_no_decimals_with_comma_separator: [0, '.', ','], amount_with_apostrophe_separator: [2, "'", '.'], amount_with_space_separator: [2, ' ', ','], amount_no_decimals_with_space_separator: [0, ' ', ',']};
      const [d, ts, ds] = map[key] || map.amount; const x = (Math.round(cents) / 100).toFixed(d).split('.'); x[0] = x[0].replace(/\B(?=(\d{3})+(?!\d))/g, ts);
      return f.replace(/\{\{\s*\w+\s*\}\}/, x.join(ds)).replace(/<[^>]*>/g, '');
    };

    function redraw(cart, data) {
      if (!cart || !data || !data.sections) return;
      sectionIds(cart).forEach(id => {
        const target = document.getElementById(id), markup = data.sections[id];
        if (!target || !markup) return;
        const doc = new DOMParser().parseFromString(markup, 'text/html');
        const incoming = doc.querySelector('#minicart-form') || doc.getElementById(id);
        if (!incoming) return;
        if (!(typeof window.materiaPatchDrawerCart === 'function' && window.materiaPatchDrawerCart(target, incoming))) target.innerHTML = incoming.innerHTML;
      });
      try { cart.cartAction?.(); } catch (_) {}
      window.cdaTick?.();
    }
    async function counts(source) {
      try {
        const c = await (await fetch(root() + 'cart.js', {headers: {Accept: 'application/json'}, cache: 'no-store'})).json();
        document.querySelectorAll('.cart-count').forEach(el => { el.innerHTML = el.classList.contains('cart-count-drawer') ? `(${c.item_count})` : (c.item_count > 100 ? '~' : c.item_count); el.classList.remove('hidden'); });
        document.querySelector('header-total-price')?.updateTotal?.(c);
        document.querySelector('free-ship-progress-bar')?.init?.(c.total_price);
        document.dispatchEvent(new CustomEvent('cart:updated', {detail: {source, cart: c}}));
      } catch (_) {}
    }

    /* ---------- Free gift ---------- */
    const giftCfg = () => { const el = document.querySelector('script[data-cd-gift]'); if (!el) return null; try { return JSON.parse(el.textContent); } catch (_) { return null; } };
    let giftBusy = false, giftTimer = 0, ownUntil = 0, hadGift = null;
    const isGift = line => !!(line.properties && line.properties._materia_gift);
    async function giftCheck() {
      const cfg = giftCfg(); if (!cfg || !cfg.variant) return;
      if (giftBusy) { giftSchedule(); return; }
      giftBusy = true;
      const start = performance.now();
      try {
        const cart = await (await fetch(root() + 'cart.js', {headers: {Accept: 'application/json'}, cache: 'no-store'})).json();
        const lines = cart.items || [];
        const gifts = lines.filter(isGift);
        const others = lines.filter(l => !isGift(l));
        const eligible = others.reduce((t, l) => t + (l.final_line_price || 0), 0);
        const threshold = Math.max(1, Math.round((Number(cfg.threshold) || 0) * Number(window.Shopify?.currency?.rate || 1)));
        const reached = others.length > 0 && eligible >= threshold;
        const declinedKey = 'mt:gift-declined:' + cart.token;
        let ss = null; try { ss = window.sessionStorage; } catch (_) {}
        // The shopper took the gift out themselves: it is not put back until the order drops below and comes back.
        if (reached && hadGift === true && !gifts.length) ss?.setItem(declinedKey, '1');
        if (!reached) ss?.removeItem(declinedKey);
        let body = null, url = '';
        if (reached && !gifts.length && cfg.available && ss?.getItem(declinedKey) !== '1') {
          url = 'cart/add.js'; body = {items: [{id: cfg.variant, quantity: 1, properties: {_materia_gift: '1'}}]};
        } else if (reached && (gifts.length > 1 || (gifts[0] && gifts[0].quantity > 1))) {
          const updates = {}; gifts.forEach((g, i) => { updates[g.key] = i ? 0 : 1; }); url = 'cart/update.js'; body = {updates};
        } else if (!reached && gifts.length) {
          const updates = {}; gifts.forEach(g => { updates[g.key] = 0; }); url = 'cart/update.js'; body = {updates};
        }
        hadGift = gifts.length > 0;
        if (!body) return;
        const cartEl = drawer(); const ids = sectionIds(cartEl);
        if (ids.length) { body.sections = ids; body.sections_url = window.location.pathname; }
        const res = await fetch(root() + url, {method: 'POST', credentials: 'same-origin', headers: json, body: JSON.stringify(body)});
        const data = await res.json().catch(() => null);
        if (!res.ok) return;
        hadGift = url === 'cart/add.js' ? true : (reached && gifts.length > 0);
        redraw(cartEl, data);
        await counts('materia-gift');
      } catch (_) {
      } finally {
        ownUntil = performance.now(); ownStart = start; giftBusy = false;
      }
    }
    let ownStart = 0;
    function giftSchedule() { clearTimeout(giftTimer); giftTimer = setTimeout(giftCheck, 350); }
    // Any cart request on the page (theme, apps) is seen once it finishes; the gift's own requests are skipped.
    if ('PerformanceObserver' in window) {
      try {
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) {
            if (!/\/cart\/(add|change|update|clear)(\.js)?(\?|$)/.test(e.name)) continue;
            if (e.startTime >= ownStart && e.startTime <= ownUntil) continue;
            if (giftBusy) continue;
            giftSchedule(); return;
          }
        }).observe({type: 'resource', buffered: false});
      } catch (_) {}
    }
    document.addEventListener('cart:updated', e => { if (e.detail?.source !== 'materia-gift') giftSchedule(); });
    document.addEventListener('cart:refresh', giftSchedule);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', giftSchedule, {once: true}); else giftSchedule();

    /* ---------- Live shipping rates ---------- */
    const etaCache = new Map();
    function etaAddress(el) {
      let saved = null; try { saved = JSON.parse(localStorage.getItem('mt:ship-addr') || 'null'); } catch (_) {}
      if (saved && saved.country) return saved;
      return {country: el.dataset.country || '', province: el.dataset.province || '', zip: el.dataset.zip || ''};
    }
    async function etaRates(addr) {
      const q = new URLSearchParams();
      q.set('shipping_address[zip]', addr.zip || ''); q.set('shipping_address[country]', addr.country || ''); q.set('shipping_address[country_code]', addr.country || ''); q.set('shipping_address[province]', addr.province || '');
      const base = root() + 'cart/';
      // The platform works the rates out in the background: ask, then collect (202 = still working).
      const prep = await fetch(base + 'prepare_shipping_rates.json?' + q, {method: 'POST', credentials: 'same-origin', headers: {Accept: 'application/json'}});
      if (prep.ok || prep.status === 202) {
        for (let i = 0; i < 8; i++) {
          const r = await fetch(base + 'async_shipping_rates.json?' + q, {credentials: 'same-origin', headers: {Accept: 'application/json'}, cache: 'no-store'});
          if (r.status === 200) { const d = await r.json().catch(() => null); if (d && Array.isArray(d.shipping_rates)) return d.shipping_rates; if (!d || d.shipping_rates !== null) break; }
          else if (r.status !== 202) break;
          await new Promise(res => setTimeout(res, 400 + i * 150));
        }
      }
      const r = await fetch(base + 'shipping_rates.json?' + q, {credentials: 'same-origin', headers: {Accept: 'application/json'}});
      if (!r.ok) return null;
      const d = await r.json().catch(() => null);
      return d && Array.isArray(d.shipping_rates) ? d.shipping_rates : null;
    }
    function etaPaint(el, rates) {
      if (!rates || !rates.length) return;
      const best = rates.slice().sort((a, b) => Number(a.price) - Number(b.price))[0];
      const cents = Math.round(Number(best.price) * 100);
      const price = el.querySelector('[data-eta-price]'), name = el.querySelector('[data-eta-name]'), win = el.querySelector('[data-eta-window]');
      if (price) { price.textContent = cents === 0 ? (el.dataset.free || '') : money(cents); price.classList.toggle('cda-eta__price--free', cents === 0); }
      if (name) name.textContent = best.presentment_name || best.name || '';
      const days = Array.isArray(best.delivery_days) ? [...new Set(best.delivery_days)].filter(n => n != null) : [];
      if (win && days.length) { win.textContent = days.join('–') + ' ' + (days[days.length - 1] === 1 ? el.dataset.dayOne : el.dataset.dayOther); win.hidden = false; }
    }
    async function etaRun(el) {
      el.dataset.etaDone = '1';
      const addr = etaAddress(el); if (!addr.country) return;
      const key = JSON.stringify(addr) + '|' + (el.dataset.total || '');
      let ss = null; try { ss = window.sessionStorage; } catch (_) {}
      const cached = etaCache.get(key) || (ss && JSON.parse(ss.getItem('mt:eta:' + key) || 'null'));
      if (cached) { etaPaint(el, cached); return; }
      el.setAttribute('aria-busy', 'true');
      try {
        const rates = await etaRates(addr);
        if (rates && rates.length) { etaCache.set(key, rates); try { ss?.setItem('mt:eta:' + key, JSON.stringify(rates)); } catch (_) {} }
        if (el.isConnected) etaPaint(el, rates);
      } catch (_) {
      } finally { el.removeAttribute('aria-busy'); }
    }
    window.cdaEtaRefresh = () => document.querySelectorAll('[data-cd-eta-live]').forEach(el => { delete el.dataset.etaDone; etaRun(el); });

    /* ---------- Express checkout buttons ---------- */
    function expressInit() {
      const fresh = document.querySelectorAll('[data-cda-express]:not([data-cda-init])');
      if (!fresh.length) return;
      fresh.forEach(el => el.setAttribute('data-cda-init', ''));
      try { window.Shopify?.StorefrontExpressButtons?.initialize?.(); } catch (_) {}
      try { window.Shopify?.PaymentButton?.init?.(); } catch (_) {}
    }

    /* ---------- Free gift message in the visitor's currency ----------
       Liquid knows the gift amount only in the store's currency; with another
       market currency the message and the fill are redrawn at the live rate, the
       same rate the automatic gift uses, so "Spend X more" matches when it lands. */
    function giftAnnounce() {
      const rate = Number(window.Shopify?.currency?.rate) || 1;
      document.querySelectorAll('.cda-announce[data-gift-threshold]').forEach(el => {
        const store = Number(el.dataset.giftThreshold) || 0, eligible = Number(el.dataset.giftEligible) || 0;
        if (!store) return;
        const threshold = Math.max(1, Math.round(store * rate));
        const key = threshold + ':' + eligible;
        if (el.dataset.giftSynced === key) return;
        el.dataset.giftSynced = key;
        if (rate === 1) return;
        const text = el.querySelector('.cda-announce__text');
        const esc = v => { const d = document.createElement('div'); d.textContent = String(v ?? ''); return d.innerHTML; };
        let html, pct;
        if (eligible >= threshold) { html = el.dataset.giftDone || ''; pct = 1; }
        else {
          // The server printed 1234.56 in the store's money format: reuse its symbol and separators.
          const cents = threshold - eligible, sample = el.dataset.giftSample || '', m = sample.match(/1(\D?)234(\D)56/);
          const [whole, frac] = (cents / 100).toFixed(2).split('.');
          const n = !m && sample.match(/1(\D?)23[45](?!\d)/); // formats without decimals (JPY, KRW)
          const money = m ? sample.replace(m[0], whole.replace(/\B(?=(\d{3})+(?!\d))/g, m[1]) + m[2] + frac)
            : n ? sample.replace(n[0], String(Math.round(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, n[1]))
            : (cents / 100).toFixed(2);
          html = (el.dataset.giftTpl || '{amount}').replace('{amount}', '<strong class="cda-announce__amount">' + esc(money) + '</strong>');
          pct = Math.max(0, Math.min(1, eligible / threshold));
        }
        if (text && text.innerHTML !== html) text.innerHTML = html;
        el.style.setProperty('--cda-gift-p', String(pct));
      });
    }

    window.cdaAfterRender = () => {
      document.querySelectorAll('[data-cd-eta-live]:not([data-eta-done])').forEach(etaRun);
      expressInit();
      giftAnnounce();
    };
    // The first express buttons were started by the platform with the page.
    document.querySelectorAll('[data-cda-express]').forEach(el => el.setAttribute('data-cda-init', ''));
    window.cdaAfterRender();
  })();
} catch (error) { setTimeout(() => { throw error; }); }

