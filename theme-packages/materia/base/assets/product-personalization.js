/* product-personalization: moved from snippets/product-personalization.liquid. Each instance loads this file with its values in data attributes,
   so the code below runs once per instance, exactly as the inline script did.
   Personalization fields preview. */
(function () {
  var __s = document.currentScript;
  if (!__s) return;
  var __bid = __s.getAttribute('data-bid');
  (function () {
  (function () {
    var root = document.querySelector('[data-block-preview-root="' + __bid + '"] product-property'); if (!root || root.dataset.ready) return; root.dataset.ready = '1';
    root.querySelectorAll('[data-count]').forEach(function (field) {
      var out = field.parentNode.querySelector('[data-counter]'); if (!out) return;
      var paint = function () { out.textContent = field.value.length + ' / ' + field.maxLength; out.classList.toggle('is-full', field.value.length >= field.maxLength); };
      field.addEventListener('input', paint); paint();
    });
    var form = document.getElementById(root.dataset.formId); if (!form) return;
    /* Empty optional fields are not sent as blank line item properties; a missing required note or choice stops the add and points at the field. */
    form.addEventListener('formdata', function (e) { root.querySelectorAll('textarea, select').forEach(function (f) { if (f.name && !f.value) e.formData.delete(f.name); }); });
    form.addEventListener('submit', function (e) {
      var bad = Array.prototype.find.call(root.querySelectorAll('textarea, select'), function (f) { return !f.checkValidity(); });
      if (bad) { e.preventDefault(); e.stopImmediatePropagation(); bad.reportValidity(); }
    }, true);
  })();
})();
})();
