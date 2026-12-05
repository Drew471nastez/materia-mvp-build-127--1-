/* Materia Themes. Product offers built for Storelib's cart and checkout:
   Bundle and Quantity offer (snippets/product-offers.storelib), Upsell Pro
   (snippets/upsell-pro.storelib) and Pair with (product-info-blocks).

   Every add is one POST to /cart/add.js carrying items[] with variant ids as
   strings (Storelib ids are not numbers), then the cart drawer is redrawn and,
   where the block says so, opened.

   Each line an offer adds carries line item properties that say which offer
   it came from (docs/upsells-storelib.md has the contract):
     _sl_offer        bundle | quantity_break | upsell | pair
     _sl_offer_id     the Storelib offer id, when the store has a matching one
     _sl_group        one id per press, shared by every line of that add
     _sl_block        the block that added it
     _sl_source       the product whose page it was added from
     _sl_tier, _sl_paid_qty, _sl_free_qty, _sl_discount   quantity breaks
   Properties starting with "_" are hidden in the cart. Storelib checkout
   prices the order again on the server; nothing here changes a charge.

   A discount code set on a block is applied after the add with the cart's
   own discount request (POST /cart/update.js with "discount").

   On the platform there is no offers endpoint: blocks use their own settings. A
   saving is shown only where the block names a discount code (created in
   the store admin under Discounts) together with the saving that code gives, and the
   code is applied to the cart with the add. Image fields are sent with the add
   as multipart form data, the way the platform stores line item files. */
(function () {
  if (window.MateriaProductOffers) return;
  /* Storefronts on the platform (and its theme editor) have no /api/offers or
     /cart/upload: offers come from block settings, files go with the add. */
  const IS_SHOPIFY = !!(window.Shopify && window.Shopify.shop);

  // Writes a price, keeping the server-drawn text when no formatter has loaded.
  const putMoney = (el, cents, format) => { const text = money(cents, format); if (el && text) el.textContent = text; };
  const money = (cents, format) => {
    const value = Math.max(0, Math.round(Number(cents) || 0));
    if (window.Shopify && typeof window.Shopify.formatMoney === 'function') {
      try { const text=document.createElement('textarea');text.innerHTML=window.Shopify.formatMoney(value, format || window.cartStrings?.money_format);return text.value; } catch (_) {}
    }
    // Storelib formats hundredths, including zero-decimal currencies.
    // Never guess a currency or perform another conversion here.
    return '';
  };

  const addUrl = () => String(window.routes?.cart_add_url || ((window.Shopify&&Shopify.routes&&Shopify.routes.root)||'/')+'cart/add').replace(/\.js$/, '') + '.js';
  const updateUrl = () => String(window.routes?.cart_update_url || ((window.Shopify&&Shopify.routes&&Shopify.routes.root)||'/')+'cart/update').replace(/\.js$/, '') + '.js';
  const changeUrl = () => String(window.routes?.cart_change_url || ((window.Shopify&&Shopify.routes&&Shopify.routes.root)||'/')+'cart/change').replace(/\.js$/, '') + '.js';
  const jsonHeaders = {'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'};
  const findCart = () => document.querySelector('cart-notification') || document.querySelector('cart-drawer');
  const sectionIds = cart => (cart && typeof cart.getSectionsToRender === 'function') ? cart.getSectionsToRender().map(s => s.id) : [];
  let groupSeq = 0;
  const groupId = prefix => `${prefix}-${Date.now().toString(36)}${(++groupSeq).toString(36)}`;
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // One theme-owned label/spinner contract for legacy and Storelib offers.
  function actionLabel(button, addedText = 'Added') {
    let label = button.querySelector('[data-label], [data-btn-label], .po-button__text');
    if (!label) {
      label = document.createElement('span'); label.dataset.label = '';
      while (button.firstChild) label.append(button.firstChild);
      button.append(label);
    }
    button.classList.add('offer-action'); label.classList.add('hidden-on-load');
    button.querySelectorAll(':scope > .btn-icon').forEach(icon=>icon.classList.add('hidden-on-load'));
    button.dataset.idleLabel ||= label.textContent;
    if (!button.querySelector('.offer-action__sizer')) {
      const sizer = document.createElement('span'); sizer.className = 'offer-action__sizer';
      sizer.setAttribute('aria-hidden', 'true');
      for (const text of [button.dataset.idleLabel, addedText]) { const size = document.createElement('span'); size.dataset.labelSize = text; sizer.append(size); }
      button.append(sizer);
      if (!button.querySelector(':scope > .icon-load')) {
        const spinner = document.createElement('span'); spinner.className = 'icon-load';
        spinner.setAttribute('aria-hidden', 'true'); button.append(spinner);
      }
    }
    return label;
  }
  function actionBusy(button, busy, addedText) {
    actionLabel(button, addedText);
    button.classList.toggle('loading', busy);
    if (busy) { button._offerAriaLabel=button.getAttribute('aria-label');button.setAttribute('aria-label',button.dataset.loadingText|| (window.mtUiStrings||{}).adding_to_cart || 'Adding to cart');button.setAttribute('aria-busy', 'true'); button.disabled = true; }
    else { if(button._offerAriaLabel!=null)button.setAttribute('aria-label',button._offerAriaLabel);else button.removeAttribute('aria-label');button.removeAttribute('aria-busy'); button.disabled = false; }
  }
  const selectReady = select => !!select?.value && !!select.selectedOptions[0] && !select.selectedOptions[0].disabled;
  const selectionKey = items => JSON.stringify(items.map(i => [String(i.id), Number(i.quantity)||1]).sort((a,b)=>a[0].localeCompare(b[0])));

  /* Items are in the cart but the block's discount code was refused. */
  const codeRefusedText = code => `Added to cart, but the discount code ${code} could not be applied, so the saving shown is not included.`;
  const friendlyError = status => status === 429 ? ((window.cartStrings && window.cartStrings.error) || 'Too many requests right now. Please try again in a moment.') : ((window.cartStrings && window.cartStrings.error) || 'This item could not be added. Please try again.');
  /* A refused add: the platform's reason ("All 3 … are in your cart.") is the
     description; message is only "Cart Error". Too fast, busy or no answer at
     all gets the friendly sentence instead of "Failed to fetch". */
  const cartReason = (data, status) => (status === 429 || status >= 500) ? friendlyError(status) : ((data && ((typeof data.description === 'string' && data.description.trim()) || (typeof data.errors === 'string' && data.errors) || data.message)) || '');
  const offline = error => { if (error && !error.userMessage && error.name === 'TypeError') error.userMessage = friendlyError(0); return error; };
  async function post(url, body) {
    const response = await fetch(url, {method: 'POST', headers: jsonHeaders, body: JSON.stringify(body), credentials: 'same-origin'}).catch(error => { throw offline(error); });
    let data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok || (data && data.status && Number(data.status) >= 400)) {
      const message = cartReason(data, response.status);
      const error = new Error(message || 'HTTP ' + response.status);
      error.userMessage = message || friendlyError(response.status);
      throw error;
    }
    return data || {};
  }

  /* The platform's product recommendations, once per address per visit. */
  const recCache = new Map();
  function readRecommendations(url) {
    if (!recCache.has(url)) {
      let stored = null;
      try { stored = JSON.parse(sessionStorage.getItem('materia:recs:' + url) || 'null'); } catch (_) {}
      recCache.set(url, stored && stored.expires > Date.now() ? Promise.resolve(stored.data) : fetch(url, {headers: {Accept: 'application/json'}, credentials: 'same-origin'})
        .then(r => (r.ok ? r.json() : null))
        .then(data => { if (data) { try { sessionStorage.setItem('materia:recs:' + url, JSON.stringify({expires: Date.now() + 600000, data: {products: (data.products || []).slice(0, 10)}})); } catch (_) {} } return data; })
        .catch(() => null));
    }
    return recCache.get(url);
  }

  /* Reads a Storelib offers endpoint once per address. A store or a platform
     without it answers 404 and the block keeps its own settings. */
  const offerCache = new Map();
  function readOffers(url) {
    if (IS_SHOPIFY && /^\/api\/offers/.test(url)) return Promise.resolve(null);
    const cached = offerCache.get(url);
    if (!cached || cached.expires <= Date.now()) {
      offerCache.set(url, {expires:Date.now()+60000, value:fetch(url, {headers: {Accept: 'application/json'}, credentials: 'same-origin'})
        .then(r => (r.ok ? r.json() : null)).catch(() => null)});
    }
    return offerCache.get(url).value;
  }

  function renderDrawer(cart, data) {
    if (!cart || !data || !data.sections) return false;
    let rendered = false;
    sectionIds(cart).forEach(id => {
      const target = document.getElementById(id);
      const markup = data.sections[id];
      if (!target || !markup) return;
      const html = new DOMParser().parseFromString(markup, 'text/html');
      const incoming = html.querySelector('#minicart-form') || html.getElementById(id);
      if (!incoming) return;
      rendered = true;
      if (!(typeof window.materiaPatchDrawerCart === 'function' && window.materiaPatchDrawerCart(target, incoming))) target.innerHTML = incoming.innerHTML;
    });
    try { cart.cartAction?.(); } catch (_) {}
    if (rendered) cart.classList.remove('is-empty');
    return rendered;
  }

  async function refreshCounts() {
    try {
      const cart = await (await fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+'cart.js', {headers: {Accept: 'application/json'}, cache:'no-store'})).json();
      if (cart.item_count == null) return cart;
      document.querySelectorAll('.cart-count').forEach(el => {
        el.innerHTML = el.classList.contains('cart-count-drawer') ? `(${cart.item_count})` : (cart.item_count > 100 ? '~' : cart.item_count);
        el.classList.remove('hidden');
      });
      document.querySelector('header-total-price')?.updateTotal?.(cart);
      document.querySelector('free-ship-progress-bar')?.init?.(cart.total_price);
      document.dispatchEvent(new CustomEvent('cart:updated', {detail: {source: 'product-offers', cart}}));
      return cart;
    } catch (_) { return null; }
  }

  /* Drops empty properties so a plain line stays plain. */
  function cleanItems(items) {
    return items.map(item => {
      const line = {id: String(item.id), quantity: Math.max(1, parseInt(item.quantity, 10) || 1)};
      const props = {};
      Object.entries(item.properties || {}).forEach(([k, v]) => { if (v !== '' && v != null && !(typeof File !== 'undefined' && v instanceof File)) props[k] = String(v); });
      if (Object.keys(props).length) line.properties = props;
      if (item.selling_plan) line.selling_plan = String(item.selling_plan);
      return line;
    });
  }

  /** Adds every line in one request, applies an optional code, redraws the
      drawer and opens it unless open is false. */
  /* Lines with an image field go one by one as multipart form data (the platform
     keeps the file on the line item); the rest go together as JSON. */
  async function postFileLine(item, ids) {
    const form = new FormData();
    form.append('id', String(item.id));
    form.append('quantity', String(Math.max(1, parseInt(item.quantity, 10) || 1)));
    Object.entries(item.properties || {}).forEach(([k, v]) => { if (v !== '' && v != null) form.append(`properties[${k}]`, v); });
    if (item.selling_plan) form.append('selling_plan', String(item.selling_plan));
    if (ids.length) { form.append('sections', ids.join(',')); form.append('sections_url', window.location.pathname); }
    const response = await fetch(addUrl(), {method: 'POST', body: form, credentials: 'same-origin', headers: {Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'}}).catch(error => { throw offline(error); });
    let data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok || (data && data.status && Number(data.status) >= 400)) {
      const message = cartReason(data, response.status);
      const error = new Error(message || 'HTTP ' + response.status); error.userMessage = message || friendlyError(response.status); throw error;
    }
    return data || {};
  }
  const hasFile = item => Object.values(item.properties || {}).some(v => typeof File !== 'undefined' && v instanceof File);
  async function addLines(items, options = {}) {
    const cart = findCart();
    const ids = sectionIds(cart);
    const fileItems = items.filter(hasFile);
    const plainItems = items.filter(item => !hasFile(item));
    const body = {items: cleanItems(plainItems)};
    if (ids.length && !options.discountCode) { body.sections = ids; body.sections_url = window.location.pathname; }
    let data = {};
    for (const item of fileItems) data = await postFileLine(item, options.discountCode || plainItems.length ? [] : ids);
    if (plainItems.length) data = await post(addUrl(), body);
    if (options.discountCode) {
      let codes = [];
      try {
        const current = await (await fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+'cart.js', {headers: {Accept: 'application/json'}})).json();
        codes = (current.discount_codes || []).map(d => d && d.code).filter(Boolean);
      } catch (_) {}
      if (!codes.some(code => code.toLowerCase() === options.discountCode.toLowerCase())) codes.push(options.discountCode);
      const update = {discount: codes.join(',')};
      if (ids.length) { update.sections = ids; update.sections_url = window.location.pathname; }
      try {
        data = await post(updateUrl(), update);
        /* The platform answers an unknown or ineligible code with applicable:false.
           Say so, so a saving the block showed is never silently missing. */
        const wanted = options.discountCode.toLowerCase().split(',').map(code => code.trim()).filter(Boolean);
        const refused = (data.discount_codes || []).filter(d => d && d.applicable === false && wanted.includes(String(d.code).toLowerCase())).map(d => d.code);
        if (refused.length) data.codeRejected = refused.join(', ');
      } catch (_) { /* the items are in; a refused code is shown in the cart */ }
    }
    if (!cart) {
      if (options.open !== false) window.location.href = window.routes?.cart_url || '/cart';
      else refreshCounts();
      return data;
    }
    const rendered = renderDrawer(cart, data);
    // Bundled sections already contain authoritative totals and cart lines.
    // Header counts must not delay the drawer or the button's confirmation.
    if (rendered && options.open !== false) { try { await cart.open?.(); } catch (_) {} }
    const counts = refreshCounts();
    if (!rendered) {
      const confirmed = await counts;
      if (confirmed?.items && typeof cart.applyCartState === 'function') await cart.applyCartState(confirmed);
    }
    /* utils.js declares publish and PUB_SUB_EVENTS as page globals. */
    if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
      try { publish(PUB_SUB_EVENTS.cartUpdate, {source: options.source || 'product-offers', cartData: data}); } catch (_) {}
    }
    if (!rendered && options.open !== false) { try { await cart.open?.(); } catch (_) {} }
    return data;
  }

  /** Takes one variant out of the cart again (Pair with's second press). */
  async function removeVariant(id) {
    const cart = findCart();
    const ids = sectionIds(cart);
    const body = {id: String(id), quantity: 0};
    if (ids.length) { body.sections = ids; body.sections_url = window.location.pathname; }
    const data = await post(changeUrl(), body);
    if (cart) renderDrawer(cart, data);
    refreshCounts();
    return data;
  }

  /* A variant as an <option> or a hidden input describes it. */
  function variantFrom(control) {
    if (!control) return null;
    const source = control.tagName === 'SELECT' ? control.selectedOptions[0] : control;
    if (!source) return null;
    return {
      id: String(control.value),
      price: Number(source.dataset.price) || 0,
      compare: Number(source.dataset.compare) || 0,
      available: source.dataset.available !== 'false',
    };
  }

  async function personalization(form) {
    if (!form) return {};
    if (!form.reportValidity()) throw new Error('Complete the required product fields.');
    const properties = {};
    for (const [name, value] of new FormData(form)) {
      const match = name.match(/^properties\[(.+)\]$/);
      if (!match) continue;
      if (value instanceof File) {
        if (!value.size) continue;
        if (IS_SHOPIFY) { properties[match[1]] = value; continue; }
        const body = new FormData(); body.append('file', value);
        const response = await fetch(((window.Shopify&&Shopify.routes&&Shopify.routes.root)||'/')+'cart/upload', {method:'POST',credentials:'same-origin',body});
        const result = await response.json();
        if (!response.ok || !result.upload?.value) throw new Error(result.message || result.description || 'Unable to upload this image.');
        properties[match[1]] = result.upload.value;
      } else if (value !== '') properties[match[1]] = value;
    }
    return properties;
  }

  // Offer choices own their totals, not the page product's variant price.
  // Keep native input events inside the offer; broad page/platform change
  // handlers must not mistake a tier or an add-on variant for the main picker.
  function isolateOfferChoices(root) {
    const notify = event => {
      if (!event.target.matches?.('input, select, textarea')) return;
      event.stopPropagation();
      if (event.type === 'change') queueMicrotask(() => {
        if (root.isConnected) root.dispatchEvent(new CustomEvent('materia:offer-selection-change', {
          bubbles: true, detail: {formId: root.dataset.formId || '', blockId: root.dataset.blockId || ''},
        }));
      });
    };
    ['input', 'change'].forEach(type => root.addEventListener(type, notify, {signal: root.events.signal}));
  }

  // Notify the quantity widget itself (validation and +/- state), without
  // announcing an offer's quantity as a page-level pricing/variant change.
  function syncOfferQuantity(input, quantity) {
    const value = String(quantity);
    if (input.value === value) return;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
  }

  class OfferBase extends HTMLElement {
    connectedCallback() {
      this.events?.abort();
      this.events = new AbortController();
      isolateOfferChoices(this);
      this.format = this.dataset.moneyFormat || '';
      this.button = this.querySelector('[data-offer-add]');
      this.message = this.querySelector('[data-message]');
      this.addedText = this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added';
      if (this.button) {actionLabel(this.button, this.addedText);this.button.dataset.loadingText=this.dataset.loadingText||'';}
      this.addEventListener('change', () => {
        this.selectionVersion = (this.selectionVersion || 0) + 1;
        // Only an "Added" button or a shown message needs resetting; an idle button is left as it is,
        // so picking a choice changes nothing but the choice itself.
        if (this.button && this.button.dataset.added === 'true') { this.button.dataset.added = 'false'; actionLabel(this.button, this.addedText).textContent = this.button.dataset.idleLabel; }
        if (this.message && (this.message.textContent || !this.message.hidden)) this.say('');
      }, {signal:this.events.signal});
      this.button?.addEventListener('click', () => this.submit(), {signal: this.events.signal});
      document.addEventListener('cart:updated', event => {
        const items = event.detail?.cart?.items;
        if (!Array.isArray(items) || !this._addedItems || this.button?.dataset.added !== 'true') return;
        const present = this._addedItems.every(line => items.filter(item => String(item.variant_id || item.id) === String(line.id)).reduce((n,item) => n + Number(item.quantity || 0), 0) >= line.quantity);
        if (!present) { this.button.dataset.added = 'false'; actionLabel(this.button,this.addedText).textContent = this.button.dataset.idleLabel; this.say(''); }
      }, {signal:this.events.signal});
      document.addEventListener('change', event => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement) || input.name !== 'id') return;
        const form = input.form || input.closest('form');
        /* form.id would be the form's own name="id" input, so read the attribute. */
        if (form && form.getAttribute('id') === this.dataset.formId) { this.selectionVersion = (this.selectionVersion || 0) + 1; if (this.button) { this.button.dataset.added='false'; actionLabel(this.button,this.addedText).textContent=this.button.dataset.idleLabel; } this.onVariant(String(input.value)); }
      }, {signal: this.events.signal});
      this.setup();
      if(this.localName==='quantity-offer')watchTierImages(this);
      if (this.button) this.button.hidden = this.dataset.showButton === 'false' || this.dataset.purchaseAction === 'main';
      scheduleMainOfferButtons();
    }
    disconnectedCallback() { this.events?.abort(); unwatchTierImages(this); scheduleMainOfferButtons(); }
    form() { return this.dataset.formId ? document.getElementById(this.dataset.formId) : null; }
    formVariant() {
      const input = this.form()?.querySelector('[name="id"]');
      return input && input.value ? String(input.value) : '';
    }
    say(text, tone) {
      if (!this.message) return;
      this.message.textContent = text || '';
      this.message.hidden = !text;
      this.message.dataset.tone = tone || '';
      this.message.classList.toggle('visually-hidden', tone === 'success');
    }
    async run(items, discountCode, mainIds) {
      if (mainBusy.has(this.form()) || !this.button || this.button.getAttribute('aria-busy') === 'true') return;
      this.say('');
      const version = this.selectionVersion || 0;
      actionBusy(this.button, true, this.addedText);
      try {
        const ids = new Set((mainIds && mainIds.length ? mainIds : [items[0]?.id]).map(String));
        const own = items.find(item => ids.has(String(item.id)));
        if (own) own.properties = {...await personalization(this.form()),...own.properties};
        // The subscription picked in the product form travels with the product's own line.
        if (own && this.form()) { try { const plan = new FormData(this.form()).get('selling_plan'); if (plan) own.selling_plan = plan; } catch (_) {} }
        const result = await addLines(items, {discountCode,open:this.dataset.openDrawer!=='false', source: this.localName});
        if ((this.selectionVersion || 0) === version) {
          this._addedItems = items.map(item => ({id:String(item.id),quantity:item.quantity}));
          this.button.dataset.added = 'true';
          actionLabel(this.button, this.addedText).textContent = this.addedText;
          if (result?.codeRejected) this.say(codeRefusedText(result.codeRejected), 'error');
          else this.say(this.addedText, 'success');
        }
      }
      catch (error) { this.say(error.userMessage || error.message || this.dataset.error || window.cartStrings?.error || '', 'error'); }
      finally { actionBusy(this.button, false, this.addedText); this.update(); }
    }
    setup() {}
    onVariant() {}
  }

  class ProductBundle extends OfferBase {
    setup() {
      this.lines = [...this.querySelectorAll('[data-line]')];
      this.addEventListener('change', event => {
        /* Option buttons drive the line's own select, which the bundle reads. */
        if (event.target.matches('[data-pill]')) {
          const select = event.target.closest('[data-line]')?.querySelector('select[data-line-variant]');
          if (select && select.value !== event.target.value) {
            select.value = event.target.value;
            select.dispatchEvent(new Event('change', {bubbles: true}));
          }
          return;
        }
        if (event.target.matches('select[data-line-variant]')) this.lineImage(event.target);
        if (event.target.matches('[data-line-check], [data-line-variant]')) this.update();
      }, {signal: this.events.signal});
      const current = this.formVariant();
      if (current) this.onVariant(current); else this.update();
      this.ready = this.syncStorelib();
    }
    /* A bundle the store made under Products > Upsells and bundles with exactly
       these products is the one checkout takes off: show its saving and tag
       the lines with its id. */
    async syncStorelib() {
      const productId = this.dataset.productId;
      if (!productId || this.dataset.storelibSync === 'off') return;
      const data = await readOffers(`/api/offers?product=${encodeURIComponent(productId)}`);
      if (!this.isConnected || !data || !Array.isArray(data.bundles)) return;
      const mine = this.lines.map(l => String(l.dataset.productId)).sort().join(',');
      const match = data.bundles.find(b => Array.isArray(b.items) && b.items.map(i => String(i.id)).sort().join(',') === mine);
      if (!match) return;
      const full = Number(match.fullCents) || 0; const price = Number(match.priceCents) || 0;
      this.offer = {
        id: String(match.offerId || ''),
        type: match.discountType === 'amount' ? 'amount' : 'percent',
        value: Number(match.discountValue) || 0,
        /* An amount off each set, in cents, as the store priced the set. */
        amountCents: full > price ? full - price : 0,
        fullCents: full,
      };
      this.dataset.offerId = this.offer.id;
      this.toggleAttribute('data-storelib-offer', true);
      const note = this.querySelector('[data-offer-note]');
      if (note) note.hidden = false;
      this.update();
    }
    onVariant(id) {
      const select = this.querySelector('[data-main-line] select[data-line-variant]');
      if (select && [...select.options].some(o => o.value === id) && select.value !== id) { select.value = id; this.lineImage(select); }
      this.update();
    }
    /* The line shows the chosen option's picture and button state. */
    lineImage(select) {
      const line = select.closest('[data-line]'); if (!line) return;
      const option = select.selectedOptions[0];
      const img = line.querySelector('.po-line__media img');
      if (img && option && option.dataset.image) { img.src = option.dataset.image; img.removeAttribute('srcset'); }
      line.querySelectorAll('[data-pill]').forEach(radio => { radio.checked = radio.value === select.value; });
    }
    variantOf(line) { return variantFrom(line.querySelector('[data-line-variant]')); }
    saving(total, count) {
      if (this.offer) {
        if (this.dataset.currency && this.dataset.storeCurrency && this.dataset.currency!==this.dataset.storeCurrency) return 0;
        return total === this.offer.fullCents ? this.offer.amountCents : 0;
      }
      // The platform: the block's discount code takes the saving off; the block
      // shows the saving that code gives the full set.
      const pct = Math.min(100, Math.max(0, Number(this.dataset.discount) || 0));
      if (IS_SHOPIFY && pct > 0 && (this.dataset.discountCode || this.dataset.discountMode === 'automatic')) return Math.round(total * pct / 100);
      return 0;
    }
    update() {
      const showCompare = this.dataset.showCompare === 'true';
      let total = 0; let count = 0; let complete = true;
      this.lines.forEach(line => {
        const variant = this.variantOf(line);
        const check = line.querySelector('[data-line-check]');
        const usable = !!variant && variant.available;
        line.toggleAttribute('data-unavailable', !usable);
        const included = usable && check?.checked;
        line.toggleAttribute('data-excluded', !included);
        if (!included) complete = false;
        if (variant) {
          const price = line.querySelector('[data-line-price]');
          const compare = line.querySelector('[data-line-compare]');
          putMoney(price, variant.price, this.format);
          if (compare) {
            const show = showCompare && variant.compare > variant.price;
            compare.hidden = !show;
            compare.textContent = show ? money(variant.compare, this.format) : '';
          }
        }
        if (included) { total += variant.price; count += 1; }
      });
      /* The saving is shown for a complete set, as Storelib's bundles take it off. */
      const saving = complete ? this.saving(total, count) : 0;
      const totalEl = this.querySelector('[data-total]');
      const compareEl = this.querySelector('[data-total-compare]');
      const savingEl = this.querySelector('[data-saving]');
      if (totalEl) totalEl.textContent = money(total - saving, this.format);
      if (compareEl) { compareEl.hidden = !saving; compareEl.textContent = saving ? money(total, this.format) : ''; }
      if (savingEl) {
        savingEl.hidden = !saving;
        const amount = savingEl.querySelector('[data-saving-amount]');
        if (amount) amount.textContent = money(saving, this.format);
      }
      const countEl = this.querySelector('[data-count]');
      if (countEl) countEl.textContent = String(count);
      this.complete = complete;
      this.shownSaving = saving;
      if (!this.offer) { const note = this.querySelector('[data-offer-note]'); if (note) note.hidden = !saving; }
      scheduleMainOfferButtons();
      if (this.button) this.button.disabled = count === 0 || this.button.getAttribute('aria-busy') === 'true';
    }
    selection() {
      const group = groupId('bundle');
      const lines = this.lines.filter(line => {
        const variant = this.variantOf(line);
        return variant && variant.available && line.querySelector('[data-line-check]')?.checked;
      });
      if (!lines.length) return {items:[], mainIds:[]};
      const items = lines.map(line => {
        const variant = this.variantOf(line);
        const properties = this.complete ? {
          _sl_offer: 'bundle',
          _sl_offer_id: this.offer?.id || '',
          _sl_group: group,
          _sl_block: this.dataset.blockId || '',
          _sl_source: this.dataset.productId || '',
          _sl_discount: this.offer ? `${this.offer.type}:${this.offer.value}` : (Number(this.dataset.discount) > 0 ? `percent:${Number(this.dataset.discount)}` : ''),
        } : {
          _sl_offer: 'bundle_partial',
          _sl_group: group,
          _sl_block: this.dataset.blockId || '',
          _sl_source: this.dataset.productId || '',
        };
        return {id: variant.id, quantity: 1, properties};
      });
      return {items, mainIds:lines.filter(line=>line.hasAttribute('data-main-line')).map(line=>this.variantOf(line).id), discountCode:this.complete ? (this.dataset.discountCode || '') : ''};
    }
    submit() { const selected=this.selection(); if(selected.items.length)this.run(selected.items,selected.discountCode,selected.mainIds);
    }
  }

  class QuantityOffer extends OfferBase {
    selection() {
      const variant=this.variant(),tier=this.tier();
      if(!variant?.available || !tier)return {items:[],mainIds:[]};
      return {items:[{id:variant.id,quantity:this.unitsOf(tier),properties:this.propertiesOf(tier,groupId('quantity'))}],mainIds:[variant.id],quantityTier:true,discountCode:tier.dataset.discountCode||''};
    }
    setup() {
      try { this.variants = JSON.parse(this.querySelector('script[data-variants]')?.textContent || '[]'); } catch (_) { this.variants = []; }
      try { this.selected = String(JSON.parse(this.querySelector('script[data-selected]')?.textContent || '""')); } catch (_) { this.selected = ''; }
      this.radios = [...this.querySelectorAll('.po-tier__radio')];
      if (this.radios.length && !this.radios.some(r => r.checked)) this.radios[0].checked = true;
      this.addEventListener('change', event => {
        if (event.target.matches('.po-tier__radio')) {
          this._noTier = false;
          this.update(); this.syncForm();
        }
      }, {signal: this.events.signal});
      /* The shopper's own quantity wins: typing (or +/-) a tier's quantity
         picks that tier; any other quantity leaves the tiers, so Add to cart
         adds what the field shows instead of the tier's number. */
      if (this.dataset.syncForm === 'true') {
        const onQuantity = event => {
          const input = event.target;
          if (this._syncing || !input.matches?.('input[name="quantity"]') || input.dataset.quantityOffer != null) return;
          const form = this.form();
          if (!form) return;
          const fromSticky = !!input.form && input.form !== form && mainFormFor(input.form) === form;
          if (input.form !== form && input.getAttribute('form') !== this.dataset.formId && !fromSticky) return;
          const qty = parseInt(input.value, 10);
          if (!(qty > 0)) return;
          /* A quantity typed in the sticky bar becomes the product's quantity. */
          if (fromSticky) {
            this._syncing = true;
            try { form.querySelectorAll('input[name="quantity"]').forEach(field => syncOfferQuantity(field, qty)); } finally { this._syncing = false; }
          }
          const match = this.radios.find(radio => this.unitsOf(radio) === qty);
          if (match) {
            this._noTier = false;
            if (!match.checked) { match.checked = true; this.update(); }
            this.syncForm();
          } else if (!this._noTier) {
            this._noTier = true;
            this.radios.forEach(radio => { radio.checked = false; });
            form.querySelectorAll('input[data-quantity-offer-property]').forEach(el => el.remove());
            this.update();
          }
        };
        document.addEventListener('change', onQuantity, {signal: this.events.signal});
        document.addEventListener('input', onQuantity, {signal: this.events.signal});
      }
      this.selected = this.formVariant() || this.selected;
      this.update();
      this.syncForm();
      this.ready = this.syncStorelib();
    }
    /* Quantity breaks the store set up in Storelib, when the platform lists
       them (docs/upsells-storelib.md, GET /api/offers?product=<id>). A tier
       with the same paid and free quantity shows the store's saving. */
    async syncStorelib() {
      const productId = this.dataset.productId;
      if (!productId || this.dataset.storelibSync === 'off') return;
      const embedded=parse(this.dataset.offers);
      const data=embedded?.quantityBreaks?.length?embedded:await readOffers(`/api/offers?product=${encodeURIComponent(productId)}`);
      if (!this.isConnected || !data || !Array.isArray(data.quantityBreaks) || !data.quantityBreaks.length) return;
      const offer = data.quantityBreaks[0];
      /* Storelib prices a tier in the store's base currency (offer.priceCents
         is the offer variant there) and converts the tier total; the same
         steps here give the cart's own number, not one a few cents off. */
      const base = Number(offer.priceCents) || 0;
      const shown = this.variants.find(v => String(v.id) === String(offer.variantId));
      this.storelibRate = base > 0 && shown && shown.price > 0 ? shown.price / base : 0;
      let matched = false;
      this.radios.forEach(radio => {
        const paid = this.paidOf(radio); const free = this.freeOf(radio);
        const tier = (offer.tiers || []).find(t => Number(t.quantity) === paid && (Number(t.freeQuantity) || 0) === free);
        if (!tier) return;
        matched = true;
        radio.dataset.offerId = String(offer.offerId || '');
        if (tier.discountType === 'percent') radio.dataset.discount = String(Number(tier.discountValue) || 0);
        else if (tier.discountType === 'amount') { radio.dataset.discount = '0'; radio.dataset.amount = String(Number(tier.discountValue) || 0); }
        else if (tier.discountType === 'free' || tier.discountType == null) radio.dataset.discount = '0';
      });
      if (matched) {
        this.toggleAttribute('data-storelib-offer', true);
        const note = this.querySelector('[data-offer-note]');
        if (note) note.hidden = false;
        this.update();
        this.syncForm();
      }
    }
    onVariant(id) { this.selected = id; this.update(); }
    variant() {
      return this.variants.find(v => String(v.id) === this.selected) || this.variants.find(v => v.available) || this.variants[0] || null;
    }
    tier() { return this.radios.find(r => r.checked) || (this._noTier ? null : this.radios[0] || null); }
    paidOf(radio) { return Math.max(1, parseInt(radio.dataset.paid || radio.value, 10) || 1); }
    freeOf(radio) { return Math.max(0, parseInt(radio.dataset.free || '0', 10) || 0); }
    unitsOf(radio) { return this.paidOf(radio) + this.freeOf(radio); }
    /* What a tier costs for this variant: paid units at the tier's price, free units at nothing. */
    priceOf(radio, variant) {
      const paid = this.paidOf(radio); const free = this.freeOf(radio); const units = paid + free;
      // The platform: a tier with its own discount code is priced as that code prices it.
      // Automatic mode: the store's automatic discount in the store admin gives it.
      const coded = IS_SHOPIFY && !radio.dataset.offerId && (!!radio.dataset.discountCode || this.dataset.discountMode === 'automatic') && ((Number(radio.dataset.configuredDiscount) || 0) > 0 || free > 0);
      const authorized = !!radio.dataset.offerId || coded;
      const percent = authorized ? Math.min(100, Math.max(0, Number(coded ? radio.dataset.configuredDiscount : radio.dataset.discount) || 0)) : 0;
      const amount = authorized ? Math.max(0, Number(radio.dataset.amount) || 0) : 0;
      const rate = authorized ? this.storelibRate || 0 : 0;
      let total;
      if (rate > 0) {
        const eachBase = Math.round(Math.round(variant.price / rate) * (100 - percent) / 100);
        total = Math.max(0, Math.round((eachBase * paid - amount) * rate));
      } else {
        const eachPaid = Math.round(variant.price * (100 - percent) / 100);
        total = authorized ? Math.max(0, eachPaid * paid - amount) : variant.price * units;
      }
      const plain = percent === 0 && free === 0 && amount === 0;
      const compareEach = plain ? Math.max(variant.price, variant.compare || 0) : variant.price;
      const compare = compareEach * units;
      return {paid, free, units, percent, total, each: Math.round(total / units), compare, saving: Math.max(0, compare - total), discounted: authorized && (percent > 0 || free > 0 || amount > 0)};
    }
    update() {
      scheduleMainOfferButtons();
      const variant = this.variant();
      if (!variant) return;
      const showCompare = this.dataset.showCompare === 'true';
      this.radios.forEach(radio => {
        const p = this.priceOf(radio, variant);
        const card = radio.closest('.po-tier');
        const total = card.querySelector('[data-tier-total]');
        const compare = card.querySelector('[data-tier-compare]');
        const eachEl = card.querySelector('[data-tier-each]');
        const save = card.querySelector('[data-tier-saving]');
        /* Text and visibility are written only when they change, so picking a tier
           repaints the cards' colours and nothing else. */
        const put = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
        const show = (el, on) => { if (el && el.hidden === on) el.hidden = !on; };
        // The percent pill's visibility is set once, below (it also needs the Save label).
        put(total, money(p.total, this.format));
        put(eachEl, money(p.each, this.format));
        if (compare) {
          const on = showCompare && p.compare > p.total;
          show(compare, on);
          put(compare, on ? money(p.compare, this.format) : '');
        }
        if (save) {
          show(save, p.saving > 0);
          put(save.querySelector('[data-tier-saving-amount]'), money(p.saving, this.format));
        }
        const percentEl = card.querySelector('[data-tier-percent]');
        if (percentEl) {
          const configured = Number(radio.dataset.configuredDiscount) || 0;
          const shown = p.percent > 0 ? p.percent : (!radio.dataset.offerId && (radio.dataset.discountCode || this.dataset.discountMode === 'automatic') && configured > 0 ? configured : 0);
          const label = (this.dataset.saveLabel || '').trim();
          const on = shown > 0 && !!label;
          if (percentEl.hidden === on) percentEl.hidden = !on;
          const value = percentEl.querySelector('[data-tier-percent-value]');
          if (value && shown > 0 && value.textContent !== String(shown)) value.textContent = String(shown);
        }
      });
      /* "The saving comes off at checkout" goes with a chosen tier that has one. */
      if (!this.hasAttribute('data-storelib-offer')) {
        const note = this.querySelector('[data-offer-note]'); const chosen = this.tier();
        if (note) {
          /* The note keeps its place while any tier has a saving and fades with the choice, so picking
             a tier never moves the button below it. */
          const on = !!(chosen && this.priceOf(chosen, variant).discounted);
          const any = on || [...this.querySelectorAll('.po-tier__radio')].some(r => { try { return this.priceOf(r, variant).discounted; } catch (_) { return false; } });
          if (note.hidden === any) note.hidden = !any; if (note.hasAttribute('data-dim') === on) note.toggleAttribute('data-dim', !on);
        }
      }
      if (this.button) {
        this.button.disabled = !variant.available || this.button.getAttribute('aria-busy') === 'true';
        const text = this.button.querySelector('.po-button__text');
        if (text) {
          if (!this.label) this.label = text.textContent;
          const want = variant.available ? (this.button.dataset.added === 'true' ? this.addedText : this.button.dataset.idleLabel || this.label) : (this.dataset.soldOut || this.label);
          if (text.textContent !== want) text.textContent = want;
        }
      }
    }
    propertiesOf(radio, group) {
      const variant = this.variant();
      if (!variant) return {};
      const p = this.priceOf(radio, variant);
      if (p.units === 1 && p.percent === 0 && !Number(radio.dataset.amount)) return {};
      return {
        _sl_offer: 'quantity_break',
        _sl_offer_id: radio.dataset.offerId || '',
        _sl_group: group,
        _sl_block: this.dataset.blockId || '',
        _sl_source: this.dataset.productId || '',
        _sl_tier: String(this.radios.indexOf(radio) + 1),
        _sl_paid_qty: String(p.paid),
        _sl_free_qty: String(p.free),
        _sl_discount: Number(radio.dataset.amount) ? `amount:${radio.dataset.amount}` : (p.percent ? `percent:${p.percent}` : (p.free ? 'free' : '')),
      };
    }
    /* The tier sets the product form's quantity, so the main Add to cart and
       Buy now use it too, and puts the tier's properties in the form. A form
       without a quantity field gets a hidden one. */
    syncForm() {
      if (this.dataset.syncForm !== 'true') return;
      const form = this.form();
      const tier = this.tier();
      if (!form || !tier) return;
      const qty = String(this.unitsOf(tier));
      let inputs = [...new Set([...document.querySelectorAll(`input[name="quantity"][form="${CSS.escape(this.dataset.formId)}"]`), ...form.querySelectorAll('input[name="quantity"]')])];
      /* The sticky bar's quantity shows the tier too. */
      const sticky = this.dataset.formId.startsWith('product-form-') ? document.getElementById(STICKY_PREFIX + this.dataset.formId.slice('product-form-'.length)) : null;
      const stickyInputs = sticky ? [...sticky.querySelectorAll('input[name="quantity"]')] : [];
      if (!inputs.length) {
        const hidden = document.createElement('input');
        hidden.type = 'hidden'; hidden.name = 'quantity'; hidden.dataset.quantityOffer = '';
        form.appendChild(hidden);
        inputs = [hidden];
      }
      this._syncing = true;
      try { inputs.forEach(input => syncOfferQuantity(input, qty)); stickyInputs.forEach(input => syncOfferQuantity(input, qty)); } finally { this._syncing = false; }
      form.querySelectorAll('input[data-quantity-offer-property]').forEach(el => el.remove());
      Object.entries(this.propertiesOf(tier, groupId('qty'))).forEach(([key, value]) => {
        if (value === '') return;
        const hidden = document.createElement('input');
        hidden.type = 'hidden'; hidden.name = `properties[${key}]`; hidden.value = value;
        hidden.dataset.quantityOfferProperty = '';
        form.appendChild(hidden);
      });
    }
    submit() {
      const variant = this.variant();
      const tier = this.tier();
      if (!variant || !variant.available || !tier) return;
      this.run([{id: String(variant.id), quantity: this.unitsOf(tier), properties: this.propertiesOf(tier, groupId('qty'))}], tier.dataset.discountCode || '');
    }
  }

  /* Upsell Pro: an Add button on each card, or tick cards and add them together. */
  class UpsellPro extends HTMLElement {
    connectedCallback() {
      this.events?.abort();
      this.events = new AbortController();
      isolateOfferChoices(this);
      const signal = this.events.signal;
      this.format = this.dataset.moneyFormat || '';
      this.cards = [...this.querySelectorAll('[data-upsell-card]')];
      this.querySelectorAll('[data-upsell-add], [data-upsell-add-selected]').forEach(button => actionLabel(button, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added'));
      this.addedVariants ||= new Set();
      try {
        const variants = JSON.parse(this.querySelector('[data-upsell-cart-variants]')?.textContent || '[]');
        if (Array.isArray(variants)) variants.forEach(id => this.addedVariants.add(String(id)));
      } catch (_) {}
      this.addEventListener('change', event => {
        const card = event.target.closest('[data-upsell-card]');
        if (!card) return;
        if (event.target.matches('[data-upsell-variant]')) this.applyVariant(card);
        this.updateTotal();
      }, {signal});
      this.addEventListener('click', event => {
        const button = event.target.closest('[data-upsell-add]');
        if (button && this.contains(button)) { event.preventDefault(); this.addOne(button.closest('[data-upsell-card]'), button); return; }
        const all = event.target.closest('[data-upsell-add-selected]');
        if (all && this.contains(all)) { event.preventDefault(); this.addSelected(all); }
      }, {signal});
      this.cards.forEach(card => this.applyVariant(card));
      this.querySelectorAll('[data-upsell-add-selected], [data-upsell-add]').forEach(button=>{button.hidden=this.dataset.showButton==='false'||this.dataset.purchaseAction==='main';});
      scheduleMainOfferButtons();
      document.addEventListener('cart:updated', event => {
        const items = event.detail?.cart?.items;
        if (!Array.isArray(items)) return;
        this.addedVariants = new Set(items.map(item => String(item.variant_id || item.id)));
        this.cards.forEach(card => this.applyVariant(card));
        this.updateTotal();
      }, {signal});
      this.updateTotal();
      if (this.dataset.source === 'auto') this.loadRecommendations();
    }
    /* Product source "Picked, then recommended": the slots after the picked
       products show the platform's own recommendations for this product. The
       server draws products from the product's collection first, so the
       block is never empty; they are swapped only when the platform recommends
       others. Never this product, a picked one, or (Hide unavailable) a sold
       out one. */
    async loadRecommendations() {
      const productId = String(this.dataset.productId || '');
      const list = this.querySelector('.upsell-pro__list');
      if (!productId || !list || this._recsLoaded === productId) return;
      this._recsLoaded = productId;
      const autoCards = this.cards.filter(card => card.hasAttribute('data-upsell-auto'));
      const slots = Math.max(0, (Number(this.dataset.max) || 3) - (this.cards.length - autoCards.length));
      if (!slots) return;
      const base = String(this.dataset.recommendUrl || '/recommendations/products').replace(/\.json$/, '');
      const url = `${base}.json?product_id=${encodeURIComponent(productId)}&limit=10&intent=related`;
      const data = await readRecommendations(url);
      if (!this.isConnected || !data || !Array.isArray(data.products)) return;
      const exclude = new Set(String(this.dataset.exclude || '').split(',').filter(Boolean).concat(productId));
      const hideSoldOut = this.dataset.hideUnavailable === 'true';
      const picks = data.products.filter(p => p && !exclude.has(String(p.id)) && (!hideSoldOut || p.available) && Array.isArray(p.variants) && p.variants.length).slice(0, slots);
      if (!picks.length) return;
      if (picks.map(p => String(p.id)).join() === autoCards.map(card => card.dataset.productId).join()) return;
      const options = parse(this.dataset.cardOptions) || {};
      const fresh = picks.map(product => this.buildCard(product, options));
      autoCards.forEach(card => card.remove());
      fresh.forEach(card => { list.append(card); if (!reduceMotion()) card.classList.add('upsell-card--enter'); });
      this.cards = [...this.querySelectorAll('[data-upsell-card]')];
      this.querySelectorAll('[data-upsell-add]').forEach(button => { actionLabel(button, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added'); button.hidden = this.dataset.showButton === 'false' || this.dataset.purchaseAction === 'main'; });
      this.cards.forEach(card => this.applyVariant(card));
      this.updateTotal();
    }
    buildCard(product, o) {
      const variants = product.variants;
      const first = variants.find(v => v.available) || variants[0];
      const card = node('div', 'upsell-card');
      card.setAttribute('role', 'listitem');
      card.dataset.upsellCard = ''; card.dataset.upsellAuto = '';
      card.dataset.productId = String(product.id); card.dataset.productHandle = product.handle || '';
      card.dataset.variantId = String(first.id); card.dataset.price = String(first.price);
      if (!product.available) { card.classList.add('is-soldout'); card.toggleAttribute('data-unavailable', true); }
      const url = product.url || `/products/${product.handle}`;
      const title = product.title || '';
      if (o.mode === 'selected') {
        const id = `${this.id}-${product.id}`;
        const check = node('input', 'upsell-card__check'); check.type = 'checkbox'; check.id = id; check.dataset.upsellCheck = '';
        check.setAttribute('aria-label', title); check.checked = !!o.preselect && !!product.available; check.disabled = !product.available;
        const pick = node('label', 'upsell-card__pick'); pick.htmlFor = id;
        pick.innerHTML = '<span class="upsell-card__box" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12" fill="none"><path d="M3.5 8.5l3 3 6-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
        card.append(check, pick);
      }
      const featured = product.featured_image && typeof product.featured_image === 'object' ? product.featured_image.src : product.featured_image;
      const image = pictureUrl(String(featured || '').replace(/^\/\//, 'https://'));
      if (o.show_image && image) {
        const link = node('a', 'upsell-card__media'); link.href = url; link.tabIndex = -1; link.setAttribute('aria-hidden', 'true');
        const img = node('img'); const size = Number(o.image_size_px) || 56;
        /* Shop files live under /cdn/shop on every storefront domain: load them from this one. */
        try { const u = new URL(image); u.searchParams.set('width', '300'); img.src = u.pathname.startsWith('/cdn/shop/') ? u.pathname + u.search : u.href; } catch (_) { img.src = image; }
        img.alt = ''; img.width = size; img.height = size; img.loading = 'lazy'; img.decoding = 'async';
        link.append(img); card.append(link);
      }
      const info = node('div', 'upsell-card__info');
      const name = node('a', 'upsell-card__title', title); name.href = url; info.append(name);
      if (o.show_subtitle) {
        const sub = ({product_type: product.type, vendor: product.vendor, custom: o.custom_subtitle})[o.subtitle_source];
        if (sub) info.append(node('span', 'upsell-card__sub', sub));
      }
      if (o.show_price) {
        const price = node('div', 'upsell-card__price');
        const amount = node('span'); amount.dataset.upsellPrice = ''; price.append(amount);
        if (o.show_compare_at) { const compare = node('s'); compare.dataset.upsellCompare = ''; compare.hidden = true; price.append(compare); }
        if (o.show_sale_badge && o.sale_badge_text) { const badge = node('span', 'upsell-card__sale-badge', o.sale_badge_text); badge.dataset.upsellSale = ''; badge.hidden = true; price.append(badge); }
        info.append(price);
      }
      const soldOut = this.dataset.soldoutText || (window.mtUiStrings||{}).sold_out || 'Sold out';
      if (variants.length > 1 && o.show_variant_selector) {
        const wrap = node('div', 'upsell-card__variant');
        const select = node('select', 'upsell-card__variant-select'); select.dataset.upsellVariant = '';
        select.setAttribute('aria-label', `${title}: ${o.select_label || 'Choose an option'}`);
        variants.forEach(v => {
          const option = node('option', null, v.available ? v.title : `${v.title} (${soldOut})`);
          option.value = String(v.id); option.dataset.price = String(v.price); option.dataset.compare = String(v.compare_at_price || 0);
          option.dataset.available = String(!!v.available); option.disabled = !v.available; option.selected = v.id === first.id;
          select.append(option);
        });
        wrap.append(select); info.append(wrap);
      } else {
        const hidden = node('input'); hidden.type = 'hidden'; hidden.dataset.upsellVariant = ''; hidden.value = String(first.id);
        hidden.dataset.price = String(first.price); hidden.dataset.compare = String(first.compare_at_price || 0); hidden.dataset.available = String(!!first.available);
        info.append(hidden);
      }
      card.append(info);
      if (o.mode !== 'selected') {
        const action = node('div', 'upsell-card__action');
        const button = node('button', 'btn upsell-card__btn'); button.type = 'button';
        Object.assign(button.dataset, {themeButton: 'secondary', slButton: '', buttonRole: 'secondary', upsellAdd: ''});
        const text = product.available ? (this.dataset.buttonText || (window.mtUiStrings||{}).add || 'Add') : soldOut;
        button.setAttribute('aria-label', `${this.dataset.buttonText || (window.mtUiStrings||{}).add || 'Add'}: ${title}`);
        button.hidden = o.show_button === false; button.disabled = !product.available;
        const label = node('span', null, text); label.dataset.label = ''; button.append(label);
        action.append(button); card.append(action);
      }
      return card;
    }
    disconnectedCallback() { this.events?.abort(); scheduleMainOfferButtons(); }
    form() { return this.dataset.formId ? document.getElementById(this.dataset.formId) : null; }
    selection() { const group=groupId('upsell');return {items:this.selectedCards().map(card=>this.lineOf(card,group)),mainIds:[]}; }
    applyVariant(card) {
      const control = card.querySelector('[data-upsell-variant]');
      const variant = variantFrom(control);
      if (!variant) return;
      card.dataset.variantId = variant.id;
      card.dataset.price = String(variant.price);
      card.toggleAttribute('data-unavailable', !variant.available);
      const price = card.querySelector('[data-upsell-price]');
      const compare = card.querySelector('[data-upsell-compare]');
      const badge = card.querySelector('[data-upsell-sale]');
      putMoney(price, variant.price, this.format);
      const onSale = variant.compare > variant.price;
      if (compare) { compare.hidden = !(onSale && this.dataset.showCompare === 'true'); compare.textContent = onSale ? money(variant.compare, this.format) : ''; }
      if (badge) badge.hidden = !onSale;
      const button = card.querySelector('[data-upsell-add]');
      if (button) {
        const added = this.addedVariants.has(String(variant.id));
        card.classList.toggle('is-added', added);
        button.setAttribute('aria-pressed', String(added));
        button.disabled = !variant.available || card.classList.contains('is-loading');
        const label = button.querySelector('[data-label]') || button;
        label.textContent = variant.available ? (added ? this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added' : this.dataset.buttonText || button.dataset.idleLabel) : (this.dataset.soldoutText || button.dataset.idleLabel);
      }
      const check = card.querySelector('[data-upsell-check]');
      if (check) { check.disabled = !variant.available; if (!variant.available) check.checked = false; }
    }
    selectedCards() {
      return this.cards.filter(card => card.querySelector('[data-upsell-check]')?.checked && !card.hasAttribute('data-unavailable') && card.dataset.variantId);
    }
    updateTotal() {
      scheduleMainOfferButtons();
      const picked = this.selectedCards();
      const total = picked.reduce((sum, card) => sum + (Number(card.dataset.price) || 0), 0);
      const totalEl = this.querySelector('[data-upsell-total]');
      if (totalEl) totalEl.textContent = money(total, this.format);
      const countEl = this.querySelector('[data-upsell-count]');
      if (countEl) countEl.textContent = String(picked.length);
      const all = this.querySelector('[data-upsell-add-selected]');
      if (all) {
        all.disabled = picked.length === 0 || all.getAttribute('aria-busy') === 'true';
        const added = picked.length > 0 && picked.every(card => this.addedVariants.has(String(card.dataset.variantId)));
        all.dataset.added = String(added);
        const label = all.querySelector('[data-label]') || all.querySelector('span');
        if (label) {
          this.selectedLabel ||= label.textContent;
          label.textContent = added ? this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added' : this.selectedLabel;
        }
      }
      this.cards.forEach(card => card.toggleAttribute('data-picked', !!card.querySelector('[data-upsell-check]')?.checked));
    }
    lineOf(card, group) {
      return {id: card.dataset.variantId, quantity: 1, properties: {
        _sl_offer: 'upsell', _sl_group: group, _sl_block: this.dataset.blockId || '', _sl_source: this.dataset.productId || '',
      }};
    }
    async addOne(card, button) {
      if (mainBusy.has(this.form()) || !card || card.classList.contains('is-loading') || card.hasAttribute('data-unavailable') || !card.dataset.variantId) return;
      const label = button.querySelector('[data-label]') || button;
      const text = this.dataset.buttonText || label.textContent;
      card.querySelector('[data-action-error]')?.remove();
      const variantId = String(card.dataset.variantId);
      card.classList.add('is-loading');
      actionBusy(button, true, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added');
      try {
        await addLines([this.lineOf(card, groupId('upsell'))], {open: this.dataset.openDrawer === 'true', source: 'upsell-pro'});
        this.addedVariants.add(variantId);
        this.applyVariant(card);
      } catch (error) {
        let message = card.querySelector('[data-action-error]');
        if (!message) { message = document.createElement('p'); message.dataset.actionError = ''; message.className = 'upsell-pro__message'; message.setAttribute('role','alert'); card.append(message); }
        message.textContent = error.userMessage || this.dataset.errorText || error.message || text;
      } finally {
        card.classList.remove('is-loading');
        actionBusy(button, false, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added');
        button.disabled = card.hasAttribute('data-unavailable');
      }
    }
    async addSelected(button) {
      const picked = this.selectedCards();
      if (mainBusy.has(this.form()) || !picked.length || button.getAttribute('aria-busy') === 'true') return;
      const message = this.querySelector('[data-message]');
      if (message) { message.hidden = true; message.textContent = ''; }
      actionBusy(button, true, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added');
      const group = groupId('upsell');
      const lines = picked.map(card => this.lineOf(card, group));
      try {
        await addLines(lines, {open: this.dataset.openDrawer === 'true', source: 'upsell-pro'});
        lines.forEach(line => this.addedVariants.add(String(line.id)));
        this.cards.forEach(card => this.applyVariant(card));
        if (message) { message.textContent = this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added'; message.hidden = false; message.dataset.tone = 'success'; message.classList.add('visually-hidden'); }
      } catch (error) {
        if (message) { message.textContent = error.userMessage || this.dataset.errorText || ''; message.hidden = !message.textContent; message.dataset.tone = 'error'; message.classList.remove('visually-hidden'); }
      } finally {
        actionBusy(button, false, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added');
        this.updateTotal();
      }
    }
  }

  /* Pair with: each card adds its chosen option, a second press takes it out. */
  class PairWith extends HTMLElement {
    connectedCallback() {
      this.events?.abort();
      this.events = new AbortController();
      isolateOfferChoices(this);
      const signal = this.events.signal;
      this.format = this.dataset.moneyFormat || '';
      this.addEventListener('change', event => {
        if (event.target.matches('[data-variant-select]')) this.applyVariant(event.target.closest('.pw-card'));
      }, {signal});
      this.addEventListener('click', event => {
        const button = event.target.closest('[data-add-btn]');
        if (button && this.contains(button)) this.toggle(button.closest('.pw-card'), button);
      }, {signal});
      this.cards = [...this.querySelectorAll('.pw-card')];
      this.cards.forEach(card => this.applyVariant(card));
      this.querySelectorAll('[data-add-btn]').forEach(button=>button.hidden=this.dataset.showButton==='false'||this.dataset.purchaseAction==='main');
      scheduleMainOfferButtons();
      fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+'cart.js', {headers: {Accept: 'application/json'}}).then(r => r.json()).then(cart => {
        const inCart = new Set((cart.items || []).map(i => String(i.variant_id || i.id)));
        this.cards.forEach(card => this.mark(card, inCart.has(String(card.dataset.variantId))));
      }).catch(() => {});
    }
    disconnectedCallback() { this.events?.abort(); scheduleMainOfferButtons(); }
    form(){return this.dataset.formId?document.getElementById(this.dataset.formId):null;}
    selection(){const group=groupId('pair');return {items:this.cards.filter(card=>card.querySelector('[data-pw-picked]')?.checked && variantFrom(card.querySelector('[data-variant-select]'))?.available).map(card=>({id:card.dataset.variantId,quantity:1,properties:{_sl_offer:'pair',_sl_group:group,_sl_block:this.dataset.blockId||''}})),mainIds:[]};}
    applyVariant(card) {
      if (!card) return;
      const variant = variantFrom(card.querySelector('[data-variant-select]'));
      if (!variant) return;
      card.dataset.variantId = variant.id;
      const price = card.querySelector('.pw-price [data-price]');
      const compare = card.querySelector('.pw-price [data-compare]');
      putMoney(price, variant.price, this.format);
      if (compare) { compare.hidden = !(variant.compare > variant.price); compare.textContent = variant.compare > variant.price ? money(variant.compare, this.format) : ''; }
      const button = card.querySelector('[data-add-btn]');
      if (button) button.disabled = !variant.available;
      const pick=card.querySelector('[data-pw-picked]');if(pick){pick.disabled=!variant.available;if(!variant.available)pick.checked=false;}
      this.mark(card, false);
    }
    mark(card, added) {
      const button = card.querySelector('[data-add-btn]');
      if (!button) return;
      button.classList.toggle('is-added', added);
      button.setAttribute('aria-pressed', added ? 'true' : 'false');
      const label = actionLabel(button, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added');
      label.textContent = added ? (this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added') : (this.dataset.buttonText || button.dataset.idleLabel);
    }
    async toggle(card, button) {
      if (mainBusy.has(this.form()) || !card || !card.dataset.variantId || button.getAttribute('aria-busy') === 'true') return;
      actionBusy(button, true, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added');
      card.querySelector('[data-action-error]')?.remove();
      try {
        if (button.classList.contains('is-added')) { await removeVariant(card.dataset.variantId); this.mark(card, false); }
        else {
          await addLines([{id: card.dataset.variantId, quantity: 1, properties: {_sl_offer: 'pair', _sl_group: groupId('pair'), _sl_block: this.dataset.blockId || '', _sl_source: this.dataset.productId || ''}}], {open: this.dataset.openDrawer === 'true', source: 'pair-with'});
          this.mark(card, true);
        }
      } catch (error) {
        button.classList.add('is-error');
        setTimeout(() => button.classList.remove('is-error'), reduceMotion() ? 0 : 700);
        let message = card.querySelector('[data-action-error]');
        if (!message) { message = document.createElement('p'); message.dataset.actionError = ''; message.className = 'pw-message'; message.setAttribute('role', 'alert'); card.append(message); }
        message.textContent = error.userMessage || this.dataset.errorText || window.cartStrings?.error || 'This item could not be added. Please try again.';
      } finally { actionBusy(button, false, this.dataset.addedText || (window.mtUiStrings||{}).added || 'Added'); button.disabled = variantFrom(card.querySelector('[data-variant-select]'))?.available === false; }
    }
  }

  const node = (tag, cls, text) => {
    const el = document.createElement(tag); if (cls) el.className = cls;
    if (text != null) el.textContent = String(text); return el;
  };
  const parse = value => { try { return JSON.parse(value || 'null'); } catch (_) { return null; } };
  const pictureUrl = value => {
    let raw = '';
    if (typeof value === 'string') raw = value;
    else if (value && typeof value === 'object') return pictureUrl(value.src || value.url || value.preview_image || value.image || '');
    raw = String(raw || '').trim();
    if (!raw || raw.includes('[object Object]')) return '';
    try {
      const url = new URL(raw, location.href);
      if (!['http:', 'https:'].includes(url.protocol)) return '';
      return url.href;
    } catch (_) { return ''; }
  };
  // The canvas patches attributes/children without reconnecting custom elements.
  // Update only artwork: preserve selected tier, cart state and product gallery.
  const tierImageWatches=new WeakMap();
  function refreshTierImages(root){
    if(!root.isConnected)return;
    const options=parse(root.dataset.options)||{},overrides=root._tierImageOverrides||{};
    // Written only when a value changes: a repeat run leaves the offer's style untouched,
    // so it never restyles the cards in the middle of a tier's colour fade.
    const setData=(k,v)=>{if(root.dataset[k]!==v)root.dataset[k]=v;};
    const style0=root.style,setProp=(t,v)=>{if(style0.getPropertyValue(t)!==String(v))style0.setProperty(t,v);};
    const remProp=t=>{if(style0.getPropertyValue(t)!=='')style0.removeProperty(t);};
    setData('tierImagePosition',({beside:'left',above:'top'})[options.tier_image_position]||options.tier_image_position||'auto');
    setData('tierImagePreset',options.style||root.dataset.style||'cards');
    for(const [key,token,fallback]of [['tier_image_size','--tier-image-size',48],['tier_image_gap','--tier-image-gap',8],['tier_image_radius','--tier-image-radius',6]])if(key!=='tier_image_size'||Number(options.tier_image_size)>0)setProp(token,(Number.isFinite(Number(options[key]))?Number(options[key]):fallback)+'px');
    if(!(Number(options.tier_image_size)>0))remProp('--tier-image-size');
    if(!options.custom_style)setProp('--tier-image-radius','var(--input-border-radius,var(--rounded-radius,6px))');
    setProp('--tier-image-fit',options.tier_image_fit==='cover'?'cover':'contain');
    root.querySelectorAll('.po-tier[data-tier-index]').forEach(row=>{
      const index=row.dataset.tierIndex,key='tier_'+index+'_image';
      const stored=root.getAttribute('data-tier-image-'+index);
      const picked=Object.prototype.hasOwnProperty.call(overrides,key)?overrides[key]:stored||options[key];
      const cleared=picked==null||picked==='';
      let src=pictureUrl(picked);
      if(!src&&!cleared)src=pictureUrl(root.getAttribute('data-tier-image-'+index));
      const style=options.style||root.dataset.style||root.querySelector('.po-qty')?.dataset.style;
      if(!src&&cleared&&style==='image_tiles')src=pictureUrl(root.dataset.image);
      let img=row.querySelector('.po-tier__image');
      if(!src){img?.remove();return;}
      if(!img){img=node('img','po-tier__image');img.width=120;img.height=120;img.loading='eager';img.decoding='async';(row.querySelector('.po-tier__main')||row.querySelector('.po-tier__card')).prepend(img);}
      if(img.getAttribute('src')!==src){img.removeAttribute('srcset');img.src=src;}
      const alt=(typeof picked==='object'&&picked?.alt)||options['tier_'+index+'_caption']||options['tier_'+index+'_label']||root.dataset.title||'';
      if(img.alt!==alt)img.alt=alt;
    });
  }
  function unwatchTierImages(root){const watch=tierImageWatches.get(root);if(watch){watch.observer.disconnect();cancelAnimationFrame(watch.frame);tierImageWatches.delete(root);}}
  function watchTierImages(root){
    unwatchTierImages(root);
    const watch={frame:0},schedule=()=>{if(!watch.frame)watch.frame=requestAnimationFrame(()=>{watch.frame=0;refreshTierImages(root);});};
    watch.observer=new MutationObserver(records=>{
      for(const record of records)if(record.type==='attributes'&&record.target===root){
        if(record.attributeName==='data-options'){const updated=parse(root.dataset.options)||{};root._tierImageOverrides=Object.fromEntries([1,2,3,4].map(index=>['tier_'+index+'_image',updated['tier_'+index+'_image']??null]));}
        const match=record.attributeName.match(/^data-tier-image-([1-4])$/);
        if(match)(root._tierImageOverrides||={})['tier_'+match[1]+'_image']=root.getAttribute(record.attributeName);
      }
      schedule();
    });
    watch.observer.observe(root,{attributes:true,attributeFilter:['data-options','data-tier-image-1','data-tier-image-2','data-tier-image-3','data-tier-image-4','data-image','data-style'],childList:true,subtree:true});
    tierImageWatches.set(root,watch);refreshTierImages(root);
  }
  document.addEventListener('storelib:settings-change',event=>{
    const detail=event.detail||{};let settings=detail.settings||{};
    const blockId=typeof detail.block==='object'?detail.block?.id:detail.block||detail.blockId;
    let roots=[...document.querySelectorAll('quantity-offer,storelib-product-offers[data-kind="quantity_offer"]')];
    const sectionId=typeof detail.section==='object'?detail.section?.id:detail.section||detail.sectionId;
    if(sectionId)roots=roots.filter(root=>{const section=root.closest('.shopify-section,[data-section-id]');return section&&(section.id==='shopify-section-'+sectionId||section.id===sectionId||section.dataset.sectionId===sectionId);});
    if(blockId)roots=roots.filter(root=>root.dataset.blockId===blockId);
    const target=event.target?.closest?.('quantity-offer,storelib-product-offers[data-kind="quantity_offer"]');if(target)roots=roots.filter(root=>root===target);
    if(roots.length!==1)return; // Never apply one block's upload to another.
    settings=settings[roots[0].dataset.blockId]?.settings||settings[roots[0].dataset.blockId]||settings;
    const images=Object.fromEntries(Object.entries(settings).filter(([key])=>/^tier_[1-4]_image$/.test(key)||['tier_image_position','tier_image_size','tier_image_gap','tier_image_radius','tier_image_fit'].includes(key)));
    if(!Object.keys(images).length)return;
    const root=roots[0];root.dataset.options=JSON.stringify({...parse(root.dataset.options),...root._tierImageOverrides,...images});
    Object.assign(root._tierImageOverrides||={},images);refreshTierImages(root);
  });
  ['storelib:section-load','shopify:section:load'].forEach(type=>document.addEventListener(type,event=>{
    const scope=event.target?.querySelectorAll?event.target:document;
    const selector='quantity-offer,storelib-product-offers[data-kind="quantity_offer"]';
    const roots=[...scope.querySelectorAll(selector)];if(scope.matches?.(selector))roots.push(scope);
    roots.forEach(root=>{delete root._tierImageOverrides;watchTierImages(root);});
  }));
  let nativeOfferSequence=0;
  /* rate: store currency per base unit (offer variant price here / its
     priceCents in the offer), set in draw. Storelib
     prices a tier in the base currency and converts the total, so the same
     steps give the cart's own number. */
  const tierPrice = (tier, variant, rate = 0) => {
    const paid = Math.max(1, Number(tier.quantity) || 1), free = Math.max(0, Number(tier.freeQuantity) || 0);
    const percent = tier.discountType === 'percent' ? Math.min(100, Math.max(0, Number(tier.discountValue) || 0)) : 0;
    const amount = tier.discountType === 'amount' ? Math.max(0, Number(tier.discountValue) || 0) : 0;
    const total = rate > 0
      ? Math.max(0, Math.round((Math.round(Math.round(variant.price / rate) * (100-percent) / 100) * paid - amount) * rate))
      : Math.max(0, Math.round(variant.price * (100-percent) / 100) * paid - amount);
    const plain = !free && !percent && !amount;
    const compare = (plain ? Math.max(variant.price, variant.compare || 0) : variant.price) * (paid+free);
    return {total,compare,quantity:paid+free,each:Math.round(total/(paid+free))};
  };
  class StorelibProductOffers extends HTMLElement {
    connectedCallback() {
      this.events?.abort(); this.events = new AbortController();
      isolateOfferChoices(this);
      this.instance ||= ++nativeOfferSequence;
      this.options = parse(this.dataset.options) || {};
      this.dataset.purchaseAction=this.options.purchase_action || 'own';
      if(this.dataset.kind==='upsell_pro' && this.dataset.purchaseAction!=='own')this.options.add_mode='selected';
      Object.keys(this.options).forEach(key=>{if(typeof this.options[key]==='string'){const text=document.createElement('textarea');text.innerHTML=this.options[key];this.options[key]=text.value;}});
      this.addedText=this.options.added_text || this.options.added_label || (window.mtUiStrings||{}).added || 'Added';
      this.variants = (parse(this.dataset.variants) || []).map(v => ({id:String(v.id),price:Number(v.price ?? v.priceCents)||0,compare:Number(v.compare_at_price)||0,available:v.available!==false,title:v.title||v.name||''}));
      this.selected = this.dataset.selected;
      this.market = !!this.dataset.currency && !!this.dataset.storeCurrency && this.dataset.currency !== this.dataset.storeCurrency;
      const signal=this.events.signal;
      document.addEventListener('change',e=>{
        if (e.target.name==='id' && e.target.form?.getAttribute('id')===this.dataset.formId) { this.selected=String(e.target.value); this.paintPrices(); }
      },{signal});
      document.addEventListener('cart:updated',e=>{
        if (!Array.isArray(e.detail?.cart?.items)) return;
        this.cartRevision = (this.cartRevision || 0) + 1;
        this.confirmedCart=e.detail.cart;
        this.paintButtons();
        this.dataset.cartProductQuantity=String(e.detail.cart.items.filter(i=>String(i.product_id)===this.dataset.productId).reduce((n,i)=>n+Number(i.quantity||0),0));
      },{signal});
      const payload=parse(this.dataset.offers);
      if (payload && typeof payload==='object') { this.draw(payload); this.ready=Promise.resolve(); }
      else this.ready=readOffers('/api/offers?product='+encodeURIComponent(this.dataset.productId)).then(data=>{if(this.isConnected && !signal.aborted){this.offerLoadFailed=!data;if(data)this.draw(data);}});
      if(this.dataset.kind==='quantity_offer')watchTierImages(this);
      scheduleMainOfferButtons();
    }
    disconnectedCallback(){
      unwatchTierImages(this);
      this.events?.abort(); scheduleMainOfferButtons();
      this.form()?.querySelectorAll('[data-native-offer-owner="'+this.instance+'"]').forEach(input=>input.remove());
    }
    form(){return this.dataset.formId ? document.getElementById(this.dataset.formId) : null;}
    selection(){
      const entry=this.actions?.[this.dataset.kind==='bundle'?(this.selectedBundle||0):0];
      const items=entry?.action()||[],mainIds=this.dataset.kind==='upsell_pro'?[]:items.filter(i=>this.variants.some(v=>String(v.id)===String(i.id))).map(i=>String(i.id));
      return {items,mainIds,quantityTier:this.dataset.kind==='quantity_offer',discountCode:this.dataset.kind==='quantity_offer'?this.codeFor(this.chosen):''};
    }
    variant(){const id=this.form()?.querySelector('[name="id"]')?.value || this.selected;return this.variants.find(v=>v.id===String(id))||this.variants.find(v=>v.available)||this.variants[0];}
    amount(value){return money(value,this.dataset.moneyFormat);}
    draw(data){
      this.rows=[];
      const kind=this.dataset.kind, offers=kind==='quantity_offer'?data.quantityBreaks:kind==='bundle'?data.bundles:data.checkoutOffers;
      if(!Array.isArray(offers)||!offers.length)return;
      this.replaceChildren();
      this.actions=[];
      this.upsellChoices=[];
      const s=this.options;
      const box=node('div',kind==='upsell_pro'?'upsell-pro':kind==='quantity_offer'?'po po-qty':'po po-bundle');box.dataset.style=s.style||'cards';
      if(kind==='quantity_offer'){box.dataset.indicator=s.selected_indicator||'radio';box.dataset.imagePosition=s.tier_image_position||'beside';if(Number.isFinite(Number(s.tier_image_size)))box.style.setProperty('--po-tier-image',Math.min(120,Math.max(40,Number(s.tier_image_size)))+'px');}
      const numeric=kind==='upsell_pro'?{padding_top:'--up-pt',padding_bottom:'--up-pb',gap:'--up-gap',image_size_px:'--up-img',heading_size:'--up-heading-size',heading_gap:'--up-heading-gap'}:{padding_top:'--po-pad-top',padding_bottom:'--po-pad-bottom'};
      Object.entries(numeric).forEach(([key,token])=>{if(s[key]!=null && Number.isFinite(Number(s[key])))box.style.setProperty(token,Math.max(0,Number(s[key]))+'px');});
      if(s.accent_color)box.style.setProperty('--po-accent',s.accent_color);
      if(s.custom_style){
        for(const [key,token] of Object.entries({custom_picker_height:'--offer-picker-height',custom_picker_radius:'--offer-picker-radius',custom_picker_width:'--offer-picker-width'}))if(s[key]!=null && Number.isFinite(Number(s[key])))box.style.setProperty(token,Math.max(0,Number(s[key]))+'px');
        for(const [key,token] of Object.entries({custom_picker_bg:'--offer-picker-bg',custom_picker_text:'--offer-picker-text',custom_picker_border:'--offer-picker-border',muted_color:'--up-muted-c'}))if(s[key])box.style.setProperty(token,s[key]);
        box.dataset.customStyle='';
        if(s.show_border)box.dataset.border='';if(s.show_shadow)box.dataset.shadow='';
        const tokens=kind==='upsell_pro'?{bg_color:'--up-bg',text_color:'--up-text',card_bg:'--up-card-bg',border_color:'--up-border',button_bg:'--up-btn-bg',button_text_color:'--up-btn-ink'}:{custom_bg:'--po-c-bg',custom_text:'--po-c-text',custom_heading:'--po-c-heading',custom_border:'--po-c-border',custom_selected:'--po-c-selected',custom_save:'--po-c-save',custom_badge_bg:'--po-c-badge-bg',custom_badge_text:'--po-c-badge-text',custom_selected_bg:'--po-c-sel-bg',custom_selected_text:'--po-c-sel-ink'};
        Object.entries(tokens).forEach(([key,token])=>{if(s[key])box.style.setProperty(token,s[key]);});
        if(kind==='quantity_offer'){if(s.custom_selected_bg)box.dataset.selBg='';if(s.custom_selected_text)box.dataset.selInk='';}
        const dimensions=kind==='upsell_pro'?{card_radius:'--up-card-radius',button_radius:'--up-btn-radius'}:{custom_radius:'--po-c-radius',custom_gap:'--po-c-gap',custom_border_width:'--po-c-bw'};
        Object.entries(dimensions).forEach(([key,token])=>{if(s[key]!=null && Number.isFinite(Number(s[key])))box.style.setProperty(token,Math.max(0,Number(s[key]))+'px');});
      }
      if(s.caption){const cap=node('p','po-caption');cap.append(node('span','',s.caption));box.append(cap);}
      const headingText=Object.prototype.hasOwnProperty.call(s,'heading')?s.heading:(offers[0].title||'');
      if(headingText)box.append(node('h2',kind==='upsell_pro'?'upsell-pro__heading':'po-heading h5',headingText));
      if(s.text||s.subheading)box.append(node('p',kind==='upsell_pro'?'upsell-pro__sub':'po-text',s.text||s.subheading));this.append(box);
      this.box=box;
      if(kind==='quantity_offer')this.quantity(offers[0]);
      else if(kind==='bundle')offers.forEach((offer,index)=>{
        if(this.dataset.purchaseAction!=='own' && offers.length>1){
          const choice=node('label','po-note'),radio=node('input');radio.type='radio';radio.name='linked-bundle-'+this.instance;radio.checked=index===(this.selectedBundle||0);radio.setAttribute('aria-label',offer.title||'Bundle '+(index+1));
          choice.append(radio,document.createTextNode(' '+(offer.title||'Bundle '+(index+1))));box.append(choice);
          radio.addEventListener('change',()=>{this.selectedBundle=index;},{signal:this.events.signal});
        }
        this.bundle(offer);
      });
      else {
        offers.filter(offer=>{
          const item=offer.product;if(!item)return false;
          if(s.hide_current_product!==false && String(item.id)===this.dataset.productId)return false;
          return !(s.hide_unavailable!==false && (item.available===false || (item.variants?.length && item.variants.every(v=>v.available===false))));
        }).slice(0,Number(s.max_products)||3).forEach(offer=>this.upsell(offer));
        if(s.add_mode==='selected'){
          const footer=node('div','upsell-pro__footer');box.append(footer);
          this.button(footer,s.add_selected_label|| (window.mtUiStrings||{}).add_chosen || 'Add chosen items',()=>this.upsellChoices.filter(c=>c.check.checked && selectReady(c.select)).map(c=>({id:c.select.value,quantity:1,properties:{_sl_offer_id:c.offer.offerId,_sl_offer:'upsell'}})));
        }
      }
      this.paintPrices();
    }
    button(parent,label,action){
      const button=node('button','btn btn-primary po-button'+(this.dataset.kind==='upsell_pro'?(parent.classList.contains('upsell-pro__footer')?' upsell-pro__add':' upsell-card__btn'):''));const text=node('span','po-button__text hidden-on-load',label);button.append(text);button.type='button';button.dataset.themeButton='primary';button.dataset.slButton='';button.dataset.buttonRole='primary';
      actionLabel(button, this.addedText || (window.mtUiStrings||{}).added || 'Added');
      button.dataset.loadingText=this.options.adding_label || '';
      button.hidden=this.options.show_button===false || this.dataset.purchaseAction==='main';
      this.actions ||= [];this.actions.push({button,text,label,action});
      const status=node('p','po-message'+(this.dataset.kind==='upsell_pro'?' upsell-pro__message':''));status.setAttribute('role','status');status.hidden=true;
      parent.append(button,status);
      button.addEventListener('click',async()=>{
        if(mainBusy.has(this.form()) || button.getAttribute('aria-busy')==='true')return;
        actionBusy(button,true,this.addedText || (window.mtUiStrings||{}).added || 'Added');status.textContent='';status.hidden=true;status.classList.remove('visually-hidden');
        try{
          const lines=action();if(!lines?.length)return;
          const own=lines.find(line=>this.variants.some(v=>v.id===String(line.id)));
          if(own)own.properties={...await personalization(this.form()),...own.properties};
          await addLines(lines,{open:this.dataset.kind==='upsell_pro'?safelyOpen(this.options):this.options.open_cart_after_add!==false,discountCode:this.dataset.kind==='quantity_offer'?this.codeFor(this.chosen):'',source:'storelib-offers'});
          button._addedSelection=selectionKey(lines);button._addedRevision=this.cartRevision || 0;button.dataset.added='true';text.textContent=this.addedText|| (window.mtUiStrings||{}).added || 'Added';status.textContent=text.textContent;status.classList.add('visually-hidden');status.hidden=false;
        }catch(error){status.textContent=error.userMessage||error.message||this.options.error_text||'';status.hidden=false;}
        finally{actionBusy(button,false,this.addedText || (window.mtUiStrings||{}).added || 'Added');this.paintPrices();}
      },{signal:this.events.signal});return button;
    }
    paintButtons(){
      for(const entry of this.actions||[]){
        const lines=entry.action();entry.button.disabled=!lines?.length||entry.button.getAttribute('aria-busy')==='true';
        if(!this.confirmedCart || entry.button._addedRevision === (this.cartRevision || 0)){const added=lines.length>0&&entry.button._addedSelection===selectionKey(lines);entry.button.dataset.added=String(added);entry.text.textContent=added?this.addedText|| (window.mtUiStrings||{}).added || 'Added':entry.label;continue;}
        const added=lines.length>0&&lines.every(line=>this.confirmedCart.items.filter(i=>String(i.variant_id||i.id)===String(line.id)).reduce((n,i)=>n+Number(i.quantity||0),0)>=line.quantity);
        entry.button.dataset.added=String(added);entry.text.textContent=added?this.addedText|| (window.mtUiStrings||{}).added || 'Added':entry.label;
      }
    }
    tierSlot(index, tier){
      const s=this.options||{};
      let n=index+1;

      const picked=s['tier_'+n+'_image'];
      const uploaded=pictureUrl(picked);
      return {
        n,
        image: uploaded || ((picked||s.style==='image_tiles') ? pictureUrl(this.getAttribute('data-tier-image-'+n) || (parse(this.dataset.tierImages)||[])[n-1]) || pictureUrl(this.dataset.image) : ''),
        alt: (picked && typeof picked==='object' && picked.alt) || s['tier_'+n+'_caption'] || s['tier_'+n+'_label'] || '',
        caption: s['tier_'+n+'_caption'] || '',
        badge: s['tier_'+n+'_badge'] || '',
        code: String(s['tier_'+n+'_code']||'').trim(),
      };
    }
    codeFor(tier){
      return (this.rows||[]).find(row=>row.tier===tier)?.slot?.code || '';
    }
    quantity(offer){
      const tiers=(offer.tiers||[]).map((tier,index)=>({tier,index})).filter(({index})=>this.options['tier_'+(index+1)+'_enable']!==false);
      const wanted=(Number(this.options.default_tier)||1)-1;
      const initial=Math.max(0,tiers.findIndex(({index})=>index===wanted));
      const group=node('div','po-tiers');group.setAttribute('role','radiogroup');group.setAttribute('aria-label',this.options.heading||offer.title|| (window.mtUiStrings||{}).quantity || 'Quantity');this.box.append(group);
      tiers.forEach(({tier,index},i)=>{
        const slot=this.tierSlot(index,tier);
        const label=node('label','po-tier'),radio=node('input','po-tier__radio');radio.type='radio';radio.name='native-tier-'+this.instance;radio.checked=i===initial;radio.value=String(Number(tier.quantity)+Number(tier.freeQuantity||0));
        label.dataset.tierIndex=String(index+1);
        const card=node('span','po-tier__card'),main=node('span','po-tier__main'),prices=node('span','po-tier__prices');
        if(slot.image){const img=node('img','po-tier__image');img.src=slot.image;img.alt=slot.alt||tier.label||this.dataset.title||'';img.width=120;img.height=120;img.loading='lazy';img.decoding='async';main.append(img);}
        main.append(node('span','po-tier__label',tier.label||slot.caption||radio.value));
        if(slot.caption)main.append(node('span','po-tier__caption',slot.caption));
        const percent=node('span','po-tier__save');percent.dataset.tierPercent='';percent.hidden=true;
        const you=node('span','po-tier__yousave');you.dataset.tierSaving='';you.hidden=true;const youAmount=node('span');youAmount.dataset.tierSavingAmount='';
        if(this.options.you_save_label){you.append(document.createTextNode(this.options.you_save_label+' '),youAmount);main.append(you);}
        if(this.options.save_label)main.append(percent);
        card.append(node('span','po-tier__dot'),main,prices);
        const badge=tier.badge||slot.badge;
        if(badge){label.classList.add('po-tier--badged');card.append(node('span','po-tier__badge',badge));}
        const total=node('span','po-tier__total'),compare=node('s','po-tier__compare'),each=node('span','po-tier__each');prices.append(total,compare,each);label.append(radio,card);group.append(label);
        radio.addEventListener('change',()=>{this.chosen=tier;this.syncQuantity();this.paintButtons();},{signal:this.events.signal});
        this.rows.push({tier,total,compare,each,percent,you,youAmount,slot});
      });
      this.offerId=offer.offerId;this.chosen=tiers[initial]?.tier;this.syncQuantity();
      {const base=Number(offer.priceCents)||0,v=this.variants.find(x=>String(x.id)===String(offer.variantId));this.rate=base>0&&v&&v.price>0?v.price/base:0;}
      if(!this.form())this.variantPicker(this.box);
      this.addButton=this.button(this.box,this.options.button_label|| (window.mtUiStrings||{}).add_to_cart || 'Add to cart',()=>{
        const variant=this.variant();if(!variant?.available||!this.chosen)return [];
        const price=tierPrice(this.chosen,variant,this.rate);
        return [{id:variant.id,quantity:price.quantity,properties:{_sl_offer_id:offer.offerId,_sl_offer:'quantity_break',_sl_paid_qty:String(this.chosen.quantity||''),_sl_free_qty:String(this.chosen.freeQuantity||0),_sl_block:this.dataset.blockId||'',_sl_source:this.dataset.productId||''}}];
      });
      if((this.dataset.compact==='true' && this.form()) || this.options.show_button===false)this.addButton.hidden=true;
      if(this.options.checkout_note){const note=node('p','po-note',this.options.checkout_note);note.dataset.offerNote='';this.box.append(note);}
    }
    syncQuantity(){
      if(!this.chosen || this.options.sync_form_quantity===false)return;
      const form=this.form();if(!form)return;
      const quantity=Number(this.chosen.quantity)+Number(this.chosen.freeQuantity||0);
      let inputs=[...form.elements].filter(el=>el.name==='quantity');
      if(!inputs.length){const input=node('input');input.type='hidden';input.name='quantity';input.dataset.nativeOfferOwner=String(this.instance);form.append(input);inputs=[input];}
      inputs.forEach(input => syncOfferQuantity(input, quantity));
      let offerInput=form.querySelector('[data-native-offer-id]');
      if(!offerInput){offerInput=node('input');offerInput.type='hidden';offerInput.name='properties[_sl_offer_id]';offerInput.dataset.nativeOfferId='';form.append(offerInput);}
      offerInput.dataset.nativeOfferOwner=String(this.instance);
      offerInput.value=this.offerId||'';
    }
    variantPicker(parent,variants=this.variants){
      const wrap=node('span','po-select'),select=node('select');select.setAttribute('aria-label',this.options.option_label||'Variant');
      variants.forEach(v=>{const option=node('option','',v.title||v.name||'Default');option.value=String(v.id);option.disabled=v.available===false;select.append(option);});
      const tracksProduct=variants===this.variants;
      if(tracksProduct && [...select.options].some(o=>o.value===this.selected))select.value=this.selected;
      select.addEventListener('change',()=>{if(tracksProduct){this.selected=select.value;this.paintPrices();}},{signal:this.events.signal});wrap.append(select);parent.append(wrap);return select;
    }
    paintPrices(){
      scheduleMainOfferButtons();
      this.paintButtons();
      const variant=this.variant();if(this.addButton)this.addButton.disabled=!variant?.available || this.addButton.getAttribute('aria-busy')==='true';
      if(!variant)return;
      for(const row of this.rows||[]){
        const p=tierPrice(row.tier,variant,this.rate), monetary=!this.market||(!['amount','percent'].includes(row.tier.discountType));
        row.total.textContent=monetary?this.amount(p.total):(row.tier.label||'');row.compare.hidden=!monetary||p.compare<=p.total||this.options.show_compare===false;
        row.compare.textContent=monetary?this.amount(p.compare):'';
        const showEach=monetary && p.quantity>1 && !!this.options.per_item_label;
        row.each.hidden=!showEach;row.each.textContent=showEach?this.amount(p.each)+' '+this.options.per_item_label:'';
        if(row.percent){
          const percent=row.tier.discountType==='percent'?Number(row.tier.discountValue)||0:0;
          row.percent.hidden=!(monetary && percent>0 && this.options.save_label);
          row.percent.textContent=row.percent.hidden?'':this.options.save_label+' '+percent+'%';
        }
        if(row.you){
          const saving=monetary?Math.max(0,p.compare-p.total):0;
          row.you.hidden=!(saving>0 && this.options.you_save_label);
          if(row.youAmount)row.youAmount.textContent=row.you.hidden?'':this.amount(saving);
        }
      }
    }
    bundle(offer){
      const list=node('ul','po-bundle__lines');this.box.append(list);const controls=[];
      (offer.items||[]).forEach(item=>{
        const row=node('li','po-line'),label=node('label','po-line__label'),check=node('input');check.type='checkbox';check.checked=true;check.setAttribute('aria-label',item.title|| (window.mtUiStrings||{}).product || 'Product');
        label.append(check);this.image(label,item);label.append(node('span','po-line__title',item.title));row.append(label);list.append(row);
        const variants=(item.variants?.length?item.variants:[{id:item.id,name:item.title,priceCents:item.priceCents}]).map(v=>({...v,title:v.name,price:v.priceCents}));
        const select=this.variantPicker(row,variants);controls.push({item,check,select,initial:select.value});
      });
      const price=node('p','po-summary__amount'),compare=node('s','po-summary__compare'),label=node('p','po-note',offer.label||'');
      const paint=()=>{const exact=!this.market&&controls.every(c=>c.check.checked&&c.select.value===c.initial);price.textContent=exact?this.amount(offer.priceCents):'';compare.textContent=exact?this.amount(offer.fullCents):'';compare.hidden=!exact||offer.fullCents<=offer.priceCents||this.options.show_compare===false;this.paintButtons();};
      list.addEventListener('change',paint,{signal:this.events.signal});this.box.append(compare,price,label);paint();
      this.button(this.box,this.options.button_label|| (window.mtUiStrings||{}).add_bundle || 'Add bundle to cart',()=>controls.some(c=>c.check.checked && !selectReady(c.select))?[]:controls.filter(c=>c.check.checked).map(c=>({id:c.select.value,quantity:1,properties:{_sl_offer_id:offer.offerId,_sl_offer:'bundle'}})));

    }
    upsell(offer){
      const item=offer.product;if(!item)return;
      const card=node('div','upsell-card'),info=node('div','upsell-card__info');this.image(card,item);info.append(node('span','upsell-card__title',item.title));
      if(this.options.show_subtitle!==false)info.append(node('span','upsell-card__sub',this.options.subtitle_source==='custom'?this.options.custom_subtitle||'':offer.label||''));
      card.append(info);this.box.append(card);
      const variants=item.variants?.length?item.variants:[{id:item.id,name:item.title}];const select=this.variantPicker(info,variants);
      if(this.options.show_variant_selector===false || variants.length<2)select.parentElement.hidden=true;
      const price=node('span','upsell-card__price');price.textContent=!this.market?this.amount(offer.offerPriceCents):'';info.append(price);
      price.hidden=this.options.show_price===false;
      select.addEventListener('change',()=>{price.textContent='';this.paintButtons();},{signal:this.events.signal});
      if(this.options.add_mode==='selected'){
        const label=node('label','upsell-card__pick'),check=node('input','native-up-check');check.type='checkbox';check.disabled=!selectReady(select);check.checked=this.options.preselect!==false && !check.disabled;check.setAttribute('aria-label',item.title|| (window.mtUiStrings||{}).product || 'Product');label.append(check);card.prepend(label);this.upsellChoices.push({check,select,offer,initial:select.value});
        check.addEventListener('change',()=>{card.toggleAttribute('data-picked',check.checked);this.paintButtons();},{signal:this.events.signal});card.toggleAttribute('data-picked',check.checked);
      }else this.button(card,this.options.upsell_button_text|| (window.mtUiStrings||{}).add || 'Add',()=>selectReady(select)?[{id:select.value,quantity:1,properties:{_sl_offer_id:offer.offerId,_sl_offer:'upsell'}}]:[]);
    }
    image(parent,item){
      if(this.options.show_images===false||this.options.show_image===false||!item.imageUrl)return;
      try{const url=new URL(item.imageUrl,location.href);if(!['http:','https:'].includes(url.protocol))return;const img=node('img');img.src=url.href;img.alt=item.title||'';img.width=56;img.height=56;img.loading='lazy';img.decoding='async';if(this.dataset.kind==='upsell_pro'){const wrap=node('span','upsell-card__media');wrap.style.borderRadius=this.options.image_shape==='square'?'0':this.options.image_shape==='rounded'?'10px':'8px';wrap.append(img);parent.append(wrap);}else{img.className='po-line__media';parent.append(img);}}catch(_){}
    }
  }
  // A quantity offer that mirrors its tier into the main form also routes the
  // main Add to cart / Buy now through the offer while the chosen tier has a
  // discount code, so the saving the block shows is actually applied.
  const linkedMode = provider => ['main','both'].includes(provider.dataset.purchaseAction || provider.options?.purchase_action)
    || (provider.localName==='quantity-offer' && provider.dataset.syncForm==='true' && !!provider.tier?.()?.dataset.discountCode);
  const mainProviders = form => [...document.querySelectorAll('product-bundle,quantity-offer,upsell-pro,pair-with,storelib-product-offers')].filter(provider => provider.isConnected && linkedMode(provider) && provider.form?.() === form);
  const mainBusy = new WeakSet();
  /* The sticky Add to cart bar has its own form. When an offer is linked to
     the product's main buttons, the bar adds the same selection as the main
     Add to cart (tier quantity, bundle, upsells), not just one item. */
  const STICKY_PREFIX = 'sticky-addcart-form-';
  const mainFormFor = form => {
    const id = form?.getAttribute?.('id') || '';
    return id.startsWith(STICKY_PREFIX) ? (document.getElementById('product-form-' + id.slice(STICKY_PREFIX.length)) || form) : form;
  };

  let mainWireFrame=0;
  function scheduleMainOfferButtons(){if(!mainWireFrame)mainWireFrame=requestAnimationFrame(()=>{mainWireFrame=0;wireMainOfferButtons();});}
  function wireMainOfferButtons() {
    document.querySelectorAll('[data-selected-purchase-price], [data-offer-unit-price-label]').forEach(el=>el.remove());
    document.querySelectorAll('[data-offer-price-active]').forEach(el=>el.removeAttribute('data-offer-price-active'));
    const forms=new Set([...document.querySelectorAll('product-bundle,quantity-offer,upsell-pro,pair-with,storelib-product-offers')].filter(linkedMode).map(provider=>provider.form?.()).filter(Boolean));
    document.querySelectorAll('[data-storelib-buy-now], [data-offer-buy-now]').forEach(button => {
      const linked=forms.has(button.form);
        // Storelib's single-product Buy now must not race the combined cart
        // action. Restore its hook as soon as the linked block is removed.
        if (linked) { button.dataset.offerBuyNow=''; button.removeAttribute('data-storelib-buy-now'); }
        else { button.setAttribute('data-storelib-buy-now',''); delete button.dataset.offerBuyNow; }
    });
  }

  function mainStatus(form, text, error = false) {
    let message = form.parentElement.querySelector('[data-main-offer-status]');
    if (!message) { message=document.createElement('p');message.dataset.mainOfferStatus='';message.className='po-message';message.setAttribute('role','status');form.after(message); }
    message.textContent=text;message.hidden=!text;message.classList.toggle('visually-hidden', !error);
    return message;
  }

  function mainSelection(form, providers) {
    const data=new FormData(form), id=String(data.get('id')||form.querySelector('[name="id"]')?.value||''), quantity=Math.max(1,parseInt(data.get('quantity'),10)||1);
    if (!id) throw new Error('Choose an available product variant.');
    const selections=providers.map(provider=>({provider,...provider.selection()}));
    const tier=selections.find(s=>s.quantityTier && s.items.length);
    const sets=tier ? tier.items[0].quantity : quantity;
    // A linked bundle is the purchase, even when the page product is not
    // selected. Upsells alone still accompany the page product.
    const replacement=selections.find(s=>!s.quantityTier && (s.provider.localName==='product-bundle'||s.provider.dataset.kind==='bundle'));
    const items=new Map(), codes=new Set();
    function merge(line) {
      const key=String(line.id),old=items.get(key);
      if(old){old.quantity=Math.max(old.quantity,line.quantity);old.properties={...line.properties,...old.properties};}
      else items.set(key,{...line,id:key,properties:{...line.properties}});
    }
    if (!replacement) merge({id,quantity:sets});
    // Bundle sets replace the primary line, rather than adding it twice.
    selections.filter(s=>!s.quantityTier).forEach(s=>{
      s.items.forEach(item=>merge({...item,quantity:item.quantity*(s.provider.localName==='product-bundle'||s.provider.dataset.kind==='bundle'?sets:1)}));
      if(s.discountCode)codes.add(s.discountCode);
    });
    if(tier){const primary=replacement?.mainIds?.[0]||id;merge({...tier.items[0],id:primary});if(tier.discountCode)codes.add(tier.discountCode);}
    if (!items.size) throw new Error('Select at least one available item.');
    const primaryIds=new Set(replacement ? (replacement.mainIds || []) : [id]);
    return {items:[...items.values()],primaryIds,codes:[...codes].join(','),selections};
  }

  async function continueCartCheckout(form) {
    const cart=findCart(),checkout=cart?.querySelector('button[name="checkout"].btn-checkout');
    if (checkout && !checkout.disabled && checkout.getAttribute('aria-disabled')!=='true') {
      checkout.click(); // The cart's own checkout button (cart terms included), never a made-up API.
    } else if (checkout) {
      await cart.open?.();
      mainStatus(form,'Review your cart and confirm the required terms to continue.',true);
      cart.querySelector('[data-cart-terms] input, input[name="agree"]')?.focus({preventScroll:true});
    } else window.location.assign(window.routes?.cart_url || '/cart');
  }

  async function submitMainOffers(form, button, buyNow) {
    if(mainBusy.has(form))return;
    const providers=mainProviders(form);if(!providers.length)return;
    if(providers.some(provider=>provider.querySelector('[aria-busy="true"]'))){mainStatus(form,'An add is already in progress. Please wait.',true);return;}
    mainBusy.add(form);mainStatus(form,'');
    const controls=[...new Set([...form.querySelectorAll('button[type="submit"],input[type="submit"]'),...providers.flatMap(provider=>[...provider.querySelectorAll('button')])])].map(el=>[el,el.disabled]);
    controls.forEach(([el])=>el.disabled=true);
    const loadingText=providers.map(provider=>provider.dataset.loadingText||provider.options?.adding_label).find(Boolean);
    if(loadingText)button.dataset.loadingText=loadingText;
    actionBusy(button,true);
    try {
      await Promise.all(providers.map(provider=>provider.ready));
      if(!form.isConnected || providers.some(p=>!p.isConnected))throw new Error('The product selection changed. Please try again.');
      if(providers.some(p=>p.offerLoadFailed))throw new Error('Unable to load the active offers. Please try again.');
      const plan=mainSelection(form,providers);
      const properties=await personalization(form);
      if(!form.isConnected || providers.some(p=>!p.isConnected))throw new Error('The product selection changed. Please try again.');
      plan.items.forEach(item=>{if(plan.primaryIds.has(String(item.id)))item.properties={...properties,...item.properties};});
      const result=await addLines(plan.items,{open:!buyNow,discountCode:plan.codes,source:'main-product-offers'});
      plan.selections.forEach(selection=>{
        const provider=selection.provider;
        if(provider.localName==='storelib-product-offers'){
          const entry=provider.actions?.[provider.dataset.kind==='bundle'?(provider.selectedBundle||0):0];
          if(entry){entry.button._addedSelection=selectionKey(selection.items);entry.button._addedRevision=provider.cartRevision||0;provider.paintButtons();}
        }
        if(provider.addedVariants){selection.items.forEach(item=>provider.addedVariants.add(String(item.id)));provider.cards.forEach(card=>provider.applyVariant(card));provider.updateTotal();}
        if(provider.localName==='pair-with')provider.cards.filter(card=>selection.items.some(item=>String(item.id)===String(card.dataset.variantId))).forEach(card=>provider.mark(card,true));
        if(provider.button instanceof HTMLElement){provider.button.dataset.added='true';actionLabel(provider.button,provider.addedText).textContent=provider.addedText;}
      });
      if(result?.codeRejected)mainStatus(form,codeRefusedText(result.codeRejected),true);
      else mainStatus(form,providers[0].addedText||providers[0].dataset.addedText|| (window.mtUiStrings||{}).added || 'Added');
      if(buyNow)await continueCartCheckout(form);
    } catch(error){mainStatus(form,error.userMessage||error.message||'These items could not be added. Please try again.',true);}
    finally {
      actionBusy(button,false);controls.forEach(([el,disabled])=>el.disabled=disabled);
      mainBusy.delete(form);
    }
  }

  // Capture only explicitly linked forms; normal product/cart forms retain
  // their existing Storelib behavior. Mouse, keyboard and requestSubmit agree.
  window.addEventListener('click',event=>{
    const button=event.target.closest?.('button[type="submit"],input[type="submit"],[data-storelib-buy-now],[data-offer-buy-now]');
    const form=mainFormFor(button?.form);
    if(!form || button.disabled || !mainProviders(form).length)return;
    event.preventDefault();event.stopImmediatePropagation();
    submitMainOffers(form,button,button.hasAttribute('data-offer-buy-now')||button.hasAttribute('data-storelib-buy-now')||button.name==='checkout');
  },true);
  window.addEventListener('submit',event=>{
    const form=mainFormFor(event.target);if(!mainProviders(form).length)return;
    const button=event.submitter||form.querySelector('button[type="submit"]');if(!button)return;
    event.preventDefault();event.stopImmediatePropagation();
    submitMainOffers(form,button,button.hasAttribute('data-offer-buy-now')||button.hasAttribute('data-storelib-buy-now')||button.name==='checkout');
  },true);
  /* The platform: the product's own Buy now ([data-storelib-buy-now], no offer
     block linked to the form) adds this item, with its quantity, options and
     personalisation fields, and goes straight to the checkout. */
  async function shopifyBuyNow(form, button) {
    if (mainBusy.has(form)) return;
    const scope = form.closest('.product-detail__information') || document;
    const fields = [...scope.querySelectorAll('product-property input')];
    if (fields.some(input => !input.reportValidity())) return;
    mainBusy.add(form);
    actionBusy(button, true);
    try {
      const body = new FormData(form);
      body.delete('checkout');
      for (const [key, value] of [...body.entries()]) {
        if (typeof File !== 'undefined' && value instanceof File && !value.size) body.delete(key);
        else if (value === '' && /^properties\[/.test(key)) body.delete(key);
      }
      fields.forEach(input => {
        if (!input.name || input.form === form) return;
        if (input.type === 'file') { if (input.files && input.files[0]) body.set(input.name, input.files[0]); }
        else if (input.value) body.set(input.name, input.value);
      });
      if (!body.get('id')) throw new Error('Choose an available product variant.');
      const response = await fetch(addUrl(), {method: 'POST', body, credentials: 'same-origin', headers: {Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest'}}).catch(error => { throw offline(error); });
      let data = null;
      try { data = await response.json(); } catch (_) {}
      if (!response.ok || (data && data.status && Number(data.status) >= 400)) {
        const error = new Error(cartReason(data, response.status) || ((window.cartStrings && window.cartStrings.error) || 'This item could not be added. Please try again.'));
        error.userMessage = error.message; throw error;
      }
      const root = String(window.routes?.root_url || window.Shopify?.routes?.root || '/').replace(/\/?$/, '/');
      window.location.assign(root + 'checkout');
    } catch (error) {
      mainStatus(form, error.userMessage || error.message || ((window.cartStrings && window.cartStrings.error) || 'This item could not be added. Please try again.'), true);
      actionBusy(button, false);
    } finally {
      mainBusy.delete(form);
    }
  }
  if (IS_SHOPIFY) {
    window.addEventListener('click', event => {
      const button = event.target.closest?.('[data-storelib-buy-now]');
      const form = button?.form;
      if (!form || button.disabled || button.getAttribute('aria-disabled') === 'true' || mainProviders(form).length) return;
      event.preventDefault(); event.stopImmediatePropagation();
      shopifyBuyNow(form, button);
    }, true);
  }
  ['DOMContentLoaded','storelib:section-load','shopify:section:load'].forEach(type=>document.addEventListener(type,scheduleMainOfferButtons));
  const safelyOpen = options => options.open_drawer_after_add === true;
  window.MateriaProductOffers = {addLines, removeVariant, money, tierPrice};
  if (!customElements.get('storelib-product-offers')) customElements.define('storelib-product-offers',StorelibProductOffers);
  if (!customElements.get('product-bundle')) customElements.define('product-bundle', ProductBundle);
  if (!customElements.get('quantity-offer')) customElements.define('quantity-offer', QuantityOffer);
  if (!customElements.get('upsell-pro')) customElements.define('upsell-pro', UpsellPro);
  if (!customElements.get('pair-with')) customElements.define('pair-with', PairWith);
})();
