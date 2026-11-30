
  (function () {
    var root = document.documentElement;
    if (root.hasAttribute('data-mt-modality')) return;
    /* Pointer until the shopper really presses Tab or an arrow key in the page: focus moved by script
       (a dialog closing, a slider, the theme editor selecting a block from its sidebar, whose clicks never
       reach this page) never draws a ring for mouse and touch shoppers. */
    root.setAttribute('data-mt-modality', 'pointer');
    var KEYS = { Tab: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Home: 1, End: 1, PageUp: 1, PageDown: 1 };
    var pointer = function () { root.setAttribute('data-mt-modality', 'pointer'); };
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', function (e) { if (e.isTrusted && KEYS[e.key] && !e.metaKey && !e.ctrlKey && !e.altKey) root.setAttribute('data-mt-modality', 'keyboard'); }, true);
    ['shopify:section:select', 'shopify:block:select', 'shopify:section:load', 'shopify:section:deselect', 'shopify:block:deselect'].forEach(function (n) { document.addEventListener(n, pointer); });
  })();
