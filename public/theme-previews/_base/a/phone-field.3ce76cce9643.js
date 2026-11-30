/* Materia Themes. Phone field with country code (snippets/cpnb-phone-field): joins the code and the number
   into the contact[phone] field the platform saves, and sends nothing when the number is empty. Moved out of the snippet;
   wires every field once, also fields drawn again by the editor. */
(function () {
  function wire(scope) {
    (scope || document).querySelectorAll('[data-cpnb-phone]').forEach(function (root) {
      if (root.__cpnbPhoneWired) return;
      root.__cpnbPhoneWired = true;
      var cc = root.querySelector('[data-cpnb-phone-cc]');
      var local = root.querySelector('[data-cpnb-phone-local]');
      var combined = root.querySelector('[data-cpnb-phone-combined]');
      if (!cc || !local || !combined) return;
      function update() {
        var localValue = (local.value || '').replace(/\D+/g, '').replace(/^0+/, '');
        if (localValue.length === 0) {
          // An empty phone isn't sent: without a name the platform ignores the field.
          combined.removeAttribute('name');
          combined.value = '';
        } else {
          combined.setAttribute('name', 'contact[phone]');
          combined.value = cc.value + localValue;
        }
      }
      cc.addEventListener('change', update);
      local.addEventListener('input', update);
      // On submit the latest value is set (covers paste and autofill).
      var form = root.closest('form');
      if (form) form.addEventListener('submit', update, true);
    });
  }
  if (!window.MateriaPhoneField) {
    window.MateriaPhoneField = wire;
    document.addEventListener('shopify:section:load', function (e) { wire(e.target); });
  }
  wire();
})();
