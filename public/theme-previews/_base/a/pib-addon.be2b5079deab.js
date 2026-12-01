/* pib-addon: moved from snippets/product-info-blocks.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Product add-on block: ticking card, variant select, add with the main item. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __bid = __s.getAttribute('data-bid');
  var __variantRaw = __s.getAttribute('data-variant');
  var __pidRaw = __s.getAttribute('data-pid');
  /* Kept as the store wrote them: Storelib's ids are uuids, which Number() turned into NaN (sent as "NaN" and null). */
  var __variant = __variantRaw || null;
  var __pid = __pidRaw || null;
  (function () {
(function(){
  const root = document.getElementById('PA-' + __bid + '');
  if(!root) return;

  /* Ticking adds the add-on to the cart, unticking takes it out, and a new
     option swaps the line. Variant ids stay strings (Storelib ids are not
     numbers). The tick alone adds it, so the product form does not add it
     a second time. */
  const checkbox = root.querySelector('[data-addon-check]');
  const card     = root.querySelector('[data-card]');
  const selectEl = root.querySelector('[data-variant]');
  const variantId  = __variant;
  const message  = root.querySelector('[data-addon-message]');
  let addedId = null;
  /* The added line's key, so unticking takes out only this add-on line. */
  let addedKey = null;
  const say = text => { if (message) { message.textContent = text || ''; message.hidden = !text; } };

  function getVariantId(){
    if (selectEl && selectEl.value) return String(selectEl.value);
    return variantId == null ? null : String(variantId);
  }

  async function ajax(url, payload){
    const res = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest'},
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(()=> ({}));
    if (!res.ok) throw new Error((data && (data.description || data.message)) || 'HTTP ' + res.status);
    return data;
  }

  /* Without the shared offers script: tell the header and drawer with the new cart. */
  async function refreshed(){
    let cart = null;
    try { cart = await (await fetch(((window.SlTheme&&SlTheme.routes&&SlTheme.routes.root)||'/')+'cart.js', {headers: {Accept: 'application/json'}, cache: 'no-store'})).json(); } catch (_) {}
    document.dispatchEvent(new CustomEvent('cart:refresh', {detail: {source: 'product-addon', cart}}));
    document.dispatchEvent(new CustomEvent('cart:updated', {detail: {source: 'product-addon', cart}}));
  }
  const api = () => window.MateriaProductOffers;

  async function addAddon(){
    const vid = getVariantId();
    if(!vid) return;
    card.classList.add('is-active');
    checkbox.setAttribute('aria-busy','true');
    say('');
    const line = { id: vid, quantity: 1, properties: { _sl_offer: 'addon', _sl_block: __bid, _sl_source: __pid } };
    try {
      /* The shared add redraws the cart drawer and the cart count. */
      const data = api() ? await api().addLines([line], {open: false, source: 'product-addon'}) : await ajax(((window.SlTheme&&SlTheme.routes&&SlTheme.routes.root)||'/')+'cart/add.js', { items: [line] });
      addedId = vid;
      addedKey = (data && data.items && data.items[0] && data.items[0].key) || null;
      if (!api()) refreshed();
    } catch (error) {
      checkbox.checked = false; card.classList.remove('is-active');
      say(error.userMessage || error.message || (window.cartStrings && window.cartStrings.error) || 'This item could not be added. Please try again.');
    }
    checkbox.removeAttribute('aria-busy');
  }

  async function removeAddon(){
    const vid = addedId || getVariantId();
    if(!vid) return;
    card.classList.remove('is-active');
    checkbox.setAttribute('aria-busy','true');
    say('');
    try {
      const target = addedKey || vid;
      if (api()) await api().removeVariant(target); else { await ajax(((window.SlTheme&&SlTheme.routes&&SlTheme.routes.root)||'/')+'cart/change.js', { id: target, quantity: 0 }); refreshed(); }
      addedId = null; addedKey = null;
    } catch (error) {
      checkbox.checked = true; card.classList.add('is-active');
      say(error.userMessage || error.message || 'This item could not be removed. Please try again.');
    }
    checkbox.removeAttribute('aria-busy');
  }

  async function onVariantChange(){
    if(!checkbox.checked) return;
    await removeAddon();
    await addAddon();
  }

  checkbox.addEventListener('change', (e)=>{
    if(e.target.checked){ addAddon(); }
    else { removeAddon(); }
  });

  if(selectEl){
    selectEl.addEventListener('change', onVariantChange);
  }
})();
})();
})();
