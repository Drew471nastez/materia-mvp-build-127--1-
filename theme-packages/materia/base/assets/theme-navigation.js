/* Warm bounded, visible product destinations and real product neighbours.
   Native navigation retains form behaviour, history and the browser's cache. */
(() => {
  if (window.__materiaNavigation) return;
  window.__materiaNavigation = true;
  /* No loading bar on a page change: the next page fades in by itself (page
     transition settings), and links are fetched ahead, so it opens at once. */
  // On-demand diagnostics only: no telemetry, fetch, storage or URL query data.
  // Run materiaNavigationTiming() on the affected published page.
  window.materiaNavigationTiming = () => {
    const nav = performance.getEntriesByType('navigation')[0];
    if (!nav) return null;
    const round = value => Math.round(value);
    const elapsed = value => value > 0 ? round(value) : null;
    return {
      type: nav.type,
      route: location.pathname,
      documentPath: new URL(nav.name).pathname,
      serverResponseMs: round(nav.responseStart - nav.requestStart),
      documentDownloadMs: round(nav.responseEnd - nav.responseStart),
      domReadyMs: elapsed(nav.domContentLoadedEventEnd),
      loadMs: elapsed(nav.loadEventEnd),
      firstContentfulPaintMs: elapsed(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
      slowResources: performance.getEntriesByType('resource')
        .filter(entry => /^https?:/.test(entry.name) && ['script','link','css','img','fetch','xmlhttprequest'].includes(entry.initiatorType))
        .sort((a,b) => b.duration - a.duration).slice(0,8)
        .map(entry => ({path:new URL(entry.name,location.href).pathname,kind:entry.initiatorType,durationMs:round(entry.duration)})),
    };
  };
  const connection = navigator.connection;
  const net = connection?.effectiveType || '';
  // Save-data and 2G: do not prefetch. A second download fights the page
  // the visitor is already waiting on.
  if (connection?.saveData || /2g/.test(net)) return;
  const limited = net === '3g';
  // Checkout is Storelib's own page and pays through Stripe. When a shopper
  // heads for a checkout button (or opens the cart page), the connection to
  // Stripe is opened ahead, once. The checkout page itself is never fetched
  // early: Storelib keeps it out of prefetching on purpose.
  let checkoutWarm = false;
  const warmCheckout = () => {
    if (checkoutWarm) return;
    checkoutWarm = true;
    // The platform's checkout runs on the store's own domain: nothing to open ahead.
    if (window.Shopify && window.Shopify.shop && !window.Shopify.storelib) return;
    for (const href of ['https://js.stripe.com', 'https://api.stripe.com']) {
      const link = document.createElement('link');
      link.rel = 'preconnect'; link.href = href; link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    }
  };
  const checkoutTarget = '[name="checkout"], .btn-checkout, a[href*="/checkout"], [data-checkout]';
  const nearCheckout = event => { if (event.target.closest?.(checkoutTarget)) warmCheckout(); };
  document.addEventListener('pointerover', nearCheckout, {passive: true});
  document.addEventListener('touchstart', nearCheckout, {passive: true});
  document.addEventListener('focusin', nearCheckout);
  if (/^\/cart\/?$/.test(location.pathname)) warmCheckout();
  // WHAT IS FETCHED AHEAD (round 71). Storelib's own speculation rules
  // already fetch a link a desktop visitor rests on or presses (and draw it
  // when that is safe), and on a phone the few links that stay in view for a
  // second, once the page has loaded (lib/storelib-theme/compat). This file
  // used to add up to a dozen more pages on top, all at once, while the page
  // was still loading: menu links, the bottom bar, every product in view.
  // Measured, those competed with the page's own pictures and were rarely
  // the page opened next. Where the browser has speculation rules the theme
  // now leaves it to Storelib; elsewhere a link is fetched only on intent:
  // a mouse resting on it, keyboard focus, or the touch that starts a tap,
  // at most six a page, one at a time on a slow connection.
  const speculation = !!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules'));
  if (speculation) return;
  const skip = /\/(cart|checkout|account|search|apps|api|admin|builder)(\/|$)|logout|add-to-cart|\/add(\/|$)/i;
  // A query that changes something (adds to the cart, signs out, removes or
  // clears a thing) is never fetched early: fetching it would do it.
  const acts = /[?&](add-to-cart|add|action|logout|remove|delete|clear|return_to|checkout)(=|&|$)/i;
  const warmed = new Set();
  const cap = limited ? 2 : 6;
  const warm = anchor => {
    if (!anchor || anchor.target || anchor.hasAttribute('download') || anchor.hasAttribute('data-no-prefetch') || anchor.relList.contains('nofollow')) return;
    let url;
    try { url = new URL(anchor.href, location.href); } catch { return; }
    if (url.origin !== location.origin || url.pathname === location.pathname || skip.test(url.pathname) || acts.test(url.search) || navigator.onLine === false) return;
    url.hash = '';
    if (warmed.has(url.href) || warmed.size >= cap) return;
    warmed.add(url.href);
    const hint = document.createElement('link');
    hint.rel = 'prefetch'; hint.as = 'document'; hint.href = url.href;
    document.head.appendChild(hint);
  };
  // A press starts the next page before the click finishes. One link, the
  // one under the finger. Browsers with speculation rules already do this.
  document.addEventListener('touchstart', event => {
    const anchor = event.target.closest?.('a[href]');
    if (anchor) warm(anchor);
  }, {passive: true, capture: true});
  let hoverTimer = 0;
  document.addEventListener('pointerover', event => {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    const anchor = event.target.closest?.('a[href]');
    clearTimeout(hoverTimer);
    if (anchor) hoverTimer = setTimeout(() => warm(anchor), 65);
  }, {passive: true});
  document.addEventListener('focusin', event => warm(event.target.closest?.('a[href]')));

})();
