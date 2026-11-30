/* pib-sold-now: moved from snippets/product-info-blocks.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   "Sold in the last hours" counter: updates on variant change. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __bid = __s.getAttribute('data-bid');
  (function () {
(function(){
  const root  = document.getElementById('SPN-' + __bid + '');
  if(!root) return;

  const text  = root.querySelector('.spn__text');
  const cfgEl = document.getElementById('SPNMap-' + __bid + '');
  const cfg = cfgEl ? JSON.parse(cfgEl.textContent) : {auto:false, source:'manual', qtyMap:{}};

  function render(qty){
    const tpl = text.dataset.template || '';
    const auto = text.dataset.auto === 'true';
    if (!auto){
     
      text.textContent = tpl;
      return;
    }
 
    text.textContent = tpl.replace('{{qty}}', qty ?? 0);
  }

  function updateFromCurrentVariant(variantId){
    const q = (cfg.qtyMap && typeof cfg.qtyMap[variantId] !== 'undefined') ? cfg.qtyMap[variantId] : 0;
    render(q);
  }


  if (cfg.auto){
    if (cfg.source === 'specific'){
      const fixed = parseInt(text.dataset.fixedqty || '0', 10);
      render(isNaN(fixed) ? 0 : fixed);
    } else {
      updateFromCurrentVariant(String(cfg.currentVariantId || ''));
    }
  } else {
    render(); 
  }


  if (cfg.auto && cfg.source === 'current'){

    document.addEventListener('variant:change', function(e){
      const v = e.detail && (e.detail.variant || e.detail);
      if (!v || !v.id) return;
      updateFromCurrentVariant(String(v.id));
    });

    const select = document.querySelector('form[action*="/cart/add"] select[name="id"]');
    if (select){
      select.addEventListener('change', function(){
        /* Storelib's variant ids are uuids: read as they are, never as numbers. */
        if (this.value) updateFromCurrentVariant(String(this.value));
      });
    }
  }
})();
})();
})();
