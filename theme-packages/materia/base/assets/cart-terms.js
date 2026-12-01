/* Materia Themes. Cart page terms checkbox: the checkout buttons stay disabled until the box is ticked.
   Loaded with defer from sections/main-cart-items; the buttons are drawn disabled, so they stay locked until it runs. */
(function () {
  if (window.__cartTermsInit) return;
  window.__cartTermsInit = true;
  function bindTermsCheckbox(box) {
    if (!box || box.__termsBound) return;
    box.__termsBound = true;
    var scope = box.getAttribute('id') === 'cart-terms-agree-drawer' ? 'drawer' : 'page';
    function sync() {
      var checked = box.checked;
      document.querySelectorAll('[data-requires-terms="' + scope + '"]').forEach(function (btn) {
        if (checked) {
          btn.removeAttribute('disabled');
          btn.removeAttribute('aria-disabled');
        } else {
          btn.setAttribute('disabled', '');
          btn.setAttribute('aria-disabled', 'true');
        }
      });
    }
    box.addEventListener('change', sync);
    sync();
  }
  function scan() {
    bindTermsCheckbox(document.getElementById('cart-terms-agree'));
    bindTermsCheckbox(document.getElementById('cart-terms-agree-drawer'));
  }
  scan();
  document.addEventListener('DOMContentLoaded', scan);
  // Re-scan when cart drawer / cart-items re-renders
  document.addEventListener('cart:refresh', scan);
  document.addEventListener('cart:updated', scan);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
})();
