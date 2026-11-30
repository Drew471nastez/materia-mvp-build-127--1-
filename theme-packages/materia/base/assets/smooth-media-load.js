/* Materia Themes. Smooth image reveal (moved from snippets/smooth-media-load.liquid; the scroll
   animation setting comes from the script tag's data-scroll-animation). */
(function () {
  var root = document.documentElement;
  // Once per page, even when the snippet is drawn twice (Storelib).
  if (window.__mtMediaLoad) return;
  window.__mtMediaLoad = true;
  if (!root.classList.contains('mt-img-reveal')) root.classList.add('mt-img-reveal');
  var rm = false;
  try { rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var canFade = !rm && ((document.currentScript && document.currentScript.dataset.scrollAnimation) || 'none') !== 'none' && !!Element.prototype.animate;
  var FADE_MS = 550, CACHED_MS = 90, EASE = 'cubic-bezier(.22, .61, .36, 1)';

  // Has the page painted yet? (This runs at the end of <body>, so it may have.)
  var painted = false;
  try { painted = performance.getEntriesByType('paint').length > 0; } catch (e) {}
  if (!painted) {
    var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
    raf(function () { raf(function () { painted = true; }); });
  }

  var seen = ('WeakSet' in window) ? new WeakSet() : null;
  var SKIP = /(?:^|\s)(secondary-image|opacity-0|invisible)(?:\s|$)/;

  function eligible(el) {
    if (el.tagName !== 'IMG' && el.tagName !== 'VIDEO') { return false; }
    if (el.getAttribute('fetchpriority') === 'high') { return false; }
    var cn = (typeof el.className === 'string') ? el.className : '';
    if (cn && SKIP.test(cn)) { return false; }
    // A dialog's own gallery (the quick view) shows its pictures itself: no fade (Storelib).
    if (el.closest && el.closest('[data-mt-instant]')) { return false; }
    // Product pictures inside a .bls-image-js area have the skeleton reveal.
    if (cn.indexOf('bls-loaded-image') !== -1 && el.closest && el.closest('.bls-image-js')) { return false; }
    return true;
  }

  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 &&
      r.top < (window.innerHeight || root.clientHeight) && r.left < (window.innerWidth || root.clientWidth);
  }

  // The reveal: opacity 0 -> its own opacity and a slight settle (scale 1.02 -> 1), compositor
  // only, one-shot with no fill. A picture that carries a transform of its own only fades.
  function play(el) {
    if (!canFade || el.__mtFaded) { return; }
    // Its section's reveal is moving it right now (animation.js): one movement, never a fade on top.
    if (el.getAnimations && el.getAnimations().some(function (a) { return a.constructor === window.Animation && a.playState === 'running'; })) { return; }
    if (el.closest && el.closest('.scroll-trigger--armed')) { return; }
    // A box around it is fading right now (a bar sliding in, a drawer, a card's own entrance): no fade inside a fade.
    for (var up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      if (up.getAnimations && up.getAnimations().some(function (a) {
        if (a.playState !== 'running') { return false; }
        if (a.transitionProperty) { return a.transitionProperty === 'opacity'; }
        var k = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
        return k.some(function (f) { return f.opacity != null && f.opacity !== '' && +f.opacity < 0.99; });
      })) { return; }
    }
    if (el.style.opacity !== '' || (el.closest && el.closest('[data-mt-redrawn]'))) { return; }
    var cs = getComputedStyle(el);
    var to = parseFloat(cs.opacity);
    if (!(to > 0.05)) { return; }                     // hidden by design: leave it
    el.__mtFaded = 1;
    var a = { opacity: 0 }, b = { opacity: to };
    if (cs.transform === 'none') { a.transform = 'scale(1.02)'; b.transform = 'none'; }
    try { el.animate([a, b], { duration: FADE_MS, easing: EASE }); } catch (e) {}
  }

  function reveal(el, t0) {
    var st = view(el);
    if (st && st.rep) {
      // The in-view observer knows: a picture that came into view while it loaded fades in when
      // it arrives; one that loaded off screen fades as it is scrolled to (see onView).
      if (st.seen || !st.vis || !painted) { return; }
      if (!st.want && (Date.now() - t0) < CACHED_MS) { st.seen = true; return; }
      st.seen = true;
      if (viewIO) { viewIO.unobserve(el); }
      play(el);
      return;
    }
    if (!canFade || !painted || (Date.now() - t0) < CACHED_MS) { return; }
    if (!onScreen(el)) { return; }
    play(el);
  }

  /* ---- Pictures that scroll into view: never an abrupt pop ----
     A picture already loaded (the lookahead fetched it, or the browser did) used to simply be
     there when it was scrolled to. Now every picture in the page's content that was not on
     screen at first paint plays the same fade the first time it comes into view. Off when its
     section plays its own reveal at that moment (one movement, not a fade inside a fade), in a
     section the editor just redrew, for slides that come in from the side (a carousel moving),
     for the priority picture and for hover/secondary pictures. The browser's own visibility
     report, so it is right inside the theme editor's frame too. */
  var views = ('WeakMap' in window) ? new WeakMap() : null;
  function view(el) { return views ? views.get(el) : null; }
  var viewIO = null;
  function onView(entries) {
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i], el = e.target, st = view(el);
      if (!st) { continue; }
      var r = e.boundingClientRect, rb = e.rootBounds;
      var w = rb ? rb.right : (window.innerWidth || root.clientWidth);
      if (!st.rep) {
        // First report: where it sits when it is first drawn. On screen and there: it is part
        // of the first paint (or of an inserted block) and simply shows.
        st.rep = true; st.vis = e.isIntersecting;
        if (st.vis && el.complete) { st.seen = true; viewIO.unobserve(el); }
        continue;
      }
      if (!e.isIntersecting) {
        st.vis = false;
        // Level with the screen but outside it sideways: a slide waiting in a carousel.
        st.side = r.bottom > 0 && r.top < (rb ? rb.bottom : (window.innerHeight || root.clientHeight)) && (r.right <= 0 || r.left >= w);
        continue;
      }
      st.vis = true;
      if (st.seen) { continue; }
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) { continue; }
      var armed = el.closest && el.closest('.scroll-trigger--armed:is(.fade_in, .slide_in, .zoom_in, .subtle_rise, .cinematic, .blur_up, .slide_side, .mask_reveal, .soft_zoom, .spring_up), [data-ct-armed]');
      // A product picture held at opacity 0 by its skeleton (.bls-image-js) fades in from the layout's own script.
      var product = el.classList.contains('bls-loading-image') && !!el.closest('.bls-image-js');
      if (st.side || (r.left < -1 || r.right > w + 1) && el.closest('.swiper, swiper-slider, .swiper-wrapper, [class*="marquee"], [class*="carousel"], [class*="scroll"]')) {
        st.seen = true; viewIO.unobserve(el); continue;
      }
      if (el.complete && el.naturalWidth > 0 && !product) {
        st.seen = true; viewIO.unobserve(el);
        // A jump (an anchor, a restored position) or a fling, or a picture scrolled back to from
        // above: it simply shows, like the sections around it (animation.js).
        if (!armed && !(window.__mtMovingFast && window.__mtMovingFast()) && r.top >= (rb ? rb.top : 0)) { play(el); }
        continue;
      }
      if (product) { st.seen = true; viewIO.unobserve(el); continue; }   // its skeleton reveal fades it in on load
      // Still on its way while on screen: the calm tint now, the fade when it arrives.
      st.want = true;
      if (!el.complete) { el.classList.add('media-fade-wait'); }
      if (!el.__mtWait) {
        el.__mtWait = 1;
        (function (img, t0) {
          function end(ok) { img.classList.remove('media-fade-wait'); if (ok) { reveal(img, t0); } }
          img.addEventListener('load', function () { end(true); }, { once: true });
          img.addEventListener('error', function () { end(false); }, { once: true });
        })(el, Date.now());
      }
    }
  }
  function watchView(ctx) {
    if (!views || !('IntersectionObserver' in window)) { return; }
    if (!viewIO) { viewIO = new IntersectionObserver(onView); }
    var list = (ctx.tagName === 'IMG') ? [ctx] : (ctx.getElementsByTagName ? ctx.getElementsByTagName('img') : []);
    for (var i = 0; i < list.length; i++) {
      var img = list[i];
      if (views.has(img)) { continue; }
      var cn = (typeof img.className === 'string') ? img.className : '';
      if (img.getAttribute('fetchpriority') === 'high' || img.hasAttribute('data-no-fade') || (cn && SKIP.test(cn))) { continue; }
      // The page's content and the footer, not the header, menus, drawers or popups.
      if (!img.closest || !img.closest('main, #MainContent, .shopify-section-group-footer-group') || img.closest('header, .section-header, dialog, [role="dialog"]')) { continue; }
      views.set(img, { rep: false, vis: false, seen: false, side: false, want: false });
      viewIO.observe(img);
    }
  }

  function prep(el) {
    if (!eligible(el)) { return; }
    if (seen) { if (seen.has(el)) { return; } seen.add(el); }
    var isImg = el.tagName === 'IMG';
    // Already shown, already failed, or no picture asked for yet: nothing to wait for.
    if (isImg ? el.complete : (el.readyState >= 2 || el.hasAttribute('poster'))) { return; }
    var t0 = Date.now();
    var tint = setTimeout(function () { el.classList.add('media-fade-wait'); }, CACHED_MS);
    function done(ok) {
      clearTimeout(tint);
      el.classList.remove('media-fade-wait');
      if (ok) { reveal(el, t0); }
    }
    el.addEventListener(isImg ? 'load' : 'loadeddata', function () { done(true); }, { once: true });
    el.addEventListener('error', function () { done(false); }, { once: true });
  }

  function scan(ctx) {
    if (ctx.tagName === 'IMG' || ctx.tagName === 'VIDEO') { prep(ctx); return; }
    if (!ctx.querySelectorAll) { return; }
    var nodes = ctx.querySelectorAll('img, video');
    for (var i = 0; i < nodes.length; i++) { prep(nodes[i]); }
  }

  /* ---- Lookahead: lazy pictures near the screen load before they arrive ---- */
  var ahead = null;
  function watchAhead(ctx) {
    if (!ahead) { return; }
    var list = (ctx.tagName === 'IMG') ? [ctx] : (ctx.querySelectorAll ? ctx.querySelectorAll('img[loading="lazy"]') : []);
    for (var i = 0; i < list.length; i++) {
      var img = list[i];
      if (img.getAttribute('loading') === 'lazy' && !img.complete) { ahead.observe(img); }
    }
  }
  function startAhead() {
    if (!('IntersectionObserver' in window)) { return; }
    var conn = navigator.connection;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) { return; }
    ahead = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e.isIntersecting) { continue; }
        var img = e.target;
        ahead.unobserve(img);
        if (img.complete || img.getAttribute('loading') !== 'lazy') { continue; }
        // Not shown (a closed menu panel, a hidden slide or tab): leave it to the browser.
        // (Opacity is not a test: sections waiting for their scroll animation are at 0.)
        if (img.checkVisibility && !img.checkVisibility({ visibilityProperty: true })) { continue; }
        // Still below/beside the screen: fetch now, but behind what is on screen.
        var fp = img.getAttribute('fetchpriority');
        if (!onScreen(img) && (!fp || fp === 'auto')) { img.setAttribute('fetchpriority', 'low'); }
        img.setAttribute('loading', 'eager');
      }
    }, { rootMargin: '800px 400px' });
    watchAhead(document);
  }

  scan(document);
  watchView(document);

  if ('MutationObserver' in window) {
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType !== 1) { continue; }
          scan(added[j]);
          watchAhead(added[j]);
          watchView(added[j]);
        }
      }
    }).observe(root, { childList: true, subtree: true });
  }

  // Only after the page has loaded (and the browser is idle), so the first
  // paint and the first pictures never share the network with it.
  function later() { (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(startAhead, { timeout: 1500 }); }
  if (document.readyState === 'complete') { later(); } else { window.addEventListener('load', later, { once: true }); }
})();
