/* Materia Themes. Behaviour for theme-wide settings (snippets/materia-settings):
   the page loading bar and the terms checkbox on product and create-account pages. */
(function () {
  if (window.MateriaSettings) return;
  window.MateriaSettings = true;

  /* ---- Page loading bar ---- */
  var loadTpl = document.getElementById('mt-page-loading');
  if (loadTpl) {
    var bar = null, slow = 0;
    var mount = function () {
      if (bar) return bar;
      bar = loadTpl.content.firstElementChild.cloneNode(true);
      document.body.appendChild(bar);
      return bar;
    };
    var start = function () {
      var el = mount();
      el.classList.remove('is-done', 'is-slow');
      void el.offsetWidth;
      el.classList.add('is-on');
      clearTimeout(slow);
      slow = setTimeout(function () { el.classList.add('is-slow'); }, 500);
    };
    var stop = function () {
      clearTimeout(slow);
      if (!bar) return;
      bar.classList.remove('is-slow');
      bar.classList.add('is-done');
      setTimeout(function () { if (bar) bar.classList.remove('is-on', 'is-done'); }, 220);
    };
    // A plain click on a link to another page of this store starts the bar.
    // On window, the last stop of the click: handlers that cancel a link (quick view, drawers) have run by then.
    window.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      var url;
      try { url = new URL(a.href, location.href); } catch (_) { return; }
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page or an anchor
      start();
    });
    window.addEventListener('pageshow', stop);   // back/forward cache: the bar must not be stuck
    window.addEventListener('pagehide', function () { clearTimeout(slow); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') stop(); });
  }

  /* ---- Terms checkbox ---- */
  var termsTpl = document.getElementById('mt-terms');
  if (termsTpl) {
    var where = termsTpl.getAttribute('data-where');
    var place = function () {
      var form, anchor;
      if (where === 'register') {
        form = document.querySelector('form[action*="/account"]:has(input[name="customer[password]"]), form.custormer-register-form');
        anchor = form && form.querySelector('button[type="submit"], input[type="submit"]');
      } else {
        // The main product's buy form: the first add-to-cart form inside the main content.
        var main = document.getElementById('MainContent') || document;
        var forms = main.querySelectorAll('form[action*="/cart/add"]');
        for (var i = 0; i < forms.length && !anchor; i++) {
          var b = forms[i].querySelector('button[type="submit"][name="add"], button[name="add"], button[type="submit"]');
          if (b && !forms[i].closest('.product-item, [data-product-card], .quick-view, dialog')) { form = forms[i]; anchor = b; }
        }
      }
      if (!form || !anchor || form.querySelector('[data-mt-terms]')) return;
      var node = termsTpl.content.firstElementChild.cloneNode(true);
      // Sit above the row that holds the button (quantity + button rows stay intact).
      var row = anchor.closest('.product-form__buttons, .product-form__submit, .ap__actions') || anchor;
      row.parentNode.insertBefore(node, row);
      var input = node.querySelector('[data-mt-terms-input]');
      var error = node.querySelector('.mt-terms__error');
      form.setAttribute('data-mt-terms-lock', '');
      var ok = function () { return input.checked; };
      var refuse = function (e) {
        e.preventDefault();
        e.stopImmediatePropagation();
        node.classList.remove('is-error'); void node.offsetWidth; node.classList.add('is-error');
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
      };
      input.addEventListener('change', function () {
        if (ok()) { form.removeAttribute('data-mt-terms-lock'); node.classList.remove('is-error'); error.hidden = true; input.removeAttribute('aria-invalid'); }
        else form.setAttribute('data-mt-terms-lock', '');
      });
      // Before the theme's own submit handling: capture phase, on the form and its submit buttons.
      form.addEventListener('submit', function (e) { if (!ok()) refuse(e); }, true);
      form.addEventListener('click', function (e) {
        var btn = e.target.closest && e.target.closest('button[type="submit"], input[type="submit"], button[name="add"]');
        if (btn && form.contains(btn) && !ok()) refuse(e);
      }, true);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place, { once: true });
    else place();
    // The editor (and the theme) can draw the product form again.
    document.addEventListener('shopify:section:load', place);
  }
})();
