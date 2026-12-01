/* Materia Themes. Collection tabs (sections/collection-tab): the tab row and
   the reveal on scroll, for every instance on the page. Loaded once (deferred),
   it sets up each [data-collection-tab] root and sets a redrawn one up again on
   storelib:section-load / shopify:section:load. The row is measured only after
   layout (a ResizeObserver's first call), never right after a click or a
   redraw. */
(function () {
  if (window.MateriaCollectionTabs) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Run fn once layout is clean: a ResizeObserver reports right after layout. */
  function afterLayout(el, fn) {
    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(function () { ro.disconnect(); fn(); });
      ro.observe(el);
    } else {
      window.requestAnimationFrame(fn);
    }
  }

  var mqDesk = window.matchMedia('(min-width: 768px)');

  /* A tab other than the first arrives as <template data-ct-lazy> (storefront only): its cards are put in
     place the first time the tab is opened, then the theme's card set-up runs on them. */
  function inflate(panel) {
    var tpl = panel && panel.querySelector(':scope > template[data-ct-lazy]');
    if (!tpl) return;
    panel.appendChild(tpl.content.cloneNode(true));
    tpl.remove();
    [function () { window.initLazyloadItem && window.initLazyloadItem(); },
     function () { window.BlsLazyloadImg && window.BlsLazyloadImg.init && window.BlsLazyloadImg.init(panel); },
     function () { window.MateriaWishlist && window.MateriaWishlist.sync && window.MateriaWishlist.sync(panel); }
    ].forEach(function (fn) { try { fn(); } catch (_) {} });
  }

  /* Carousel: a scroll-snap row (CSS) with arrows, dots or a progress bar, optional loop and autoplay,
     and mouse drag on desktop. Active only at the breakpoint(s) the section chose. */
  function carouselOn(section) {
    return mqDesk.matches ? section.getAttribute('data-ct-display') === 'carousel' : section.getAttribute('data-ct-mcarousel') === 'true';
  }
  function setupCarousel(section, panel) {
    var track = panel && panel.querySelector('[data-ct-track]');
    var ui = panel && panel.querySelector('[data-ct-ui]');
    if (!track || !ui || track.__ctCar) return;
    var car = track.__ctCar = { timer: 0, paused: false, visible: true };
    var prev = ui.querySelector('[data-ct-prev]'), next = ui.querySelector('[data-ct-next]');
    var dots = ui.querySelector('nav-dots'), bar = ui.querySelector('[data-ct-progress]');
    var loop = section.getAttribute('data-ct-loop') === 'true';
    var speed = parseInt(section.getAttribute('data-ct-autoplay'), 10) || 0;
    var rtl = function () { return getComputedStyle(track).direction === 'rtl'; };
    var max = function () { return Math.max(0, track.scrollWidth - track.clientWidth); };
    var pos = function () { return Math.abs(track.scrollLeft); };
    var page = function () { var item = track.firstElementChild; var gap = parseFloat(getComputedStyle(track).columnGap) || 0; var w = item ? item.getBoundingClientRect().width + gap : track.clientWidth; return Math.max(w, Math.floor((track.clientWidth + gap) / w) * w); };
    function go(dir) {
      var m = max(), p = pos(), to;
      if (dir > 0) to = (loop && p >= m - 2) ? 0 : Math.min(m, p + page());
      else to = (loop && p <= 2) ? m : Math.max(0, p - page());
      track.scrollTo({ left: rtl() ? -to : to, behavior: 'smooth' });
    }
    function update() {
      var on = carouselOn(section), m = max();
      ui.hidden = !on || m < 4;
      if (ui.hidden) return;
      var p = pos();
      if (prev) prev.disabled = !loop && p <= 2;
      if (next) next.disabled = !loop && p >= m - 2;
      if (bar) bar.parentNode.style.setProperty('--ct-progress', m ? (p / m).toFixed(3) : 0);
      if (dots && dots.set) { var pages = Math.max(1, Math.round(m / page()) + 1); dots.set(Math.min(pages - 1, Math.round((p / (m || 1)) * (pages - 1))), pages); }
    }
    var raf = 0;
    track.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }, { passive: true });
    if (prev) prev.addEventListener('click', function () { go(-1); restart(); });
    if (next) next.addEventListener('click', function () { go(1); restart(); });
    if (dots) dots.addEventListener('nav-dots:go', function (e) { var pages = Math.max(1, Math.round(max() / page()) + 1); var to = pages > 1 ? (e.detail.index / (pages - 1)) * max() : 0; track.scrollTo({ left: rtl() ? -to : to, behavior: 'smooth' }); restart(); });
    // Mouse drag (touch and trackpads scroll natively).
    var drag = null;
    // One mouse-drag engine for every row (global.js): it drags, glides and settles; touch stays native.
    track.setAttribute('data-drag-scroll', '');
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !carouselOn(section) || max() < 4) return;
      drag = { x: e.clientX, left: track.scrollLeft, moved: false, id: e.pointerId };
    });
    track.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      if (!drag.moved) { drag.moved = true; track.classList.add('is-dragging'); try { track.setPointerCapture(drag.id); } catch (_) {} }
      track.scrollLeft = drag.left - dx;
    });
    function endDrag() {
      if (!drag) return;
      var moved = drag.moved; drag = null;
      if (!moved) return;
      // Settle on the nearest card, then let snapping take over again.
      var item = track.firstElementChild; var gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      var w = item ? item.getBoundingClientRect().width + gap : 1; var to = Math.round(pos() / w) * w;
      track.classList.remove('is-dragging');
      track.scrollTo({ left: rtl() ? -to : to, behavior: 'smooth' });
      var stop = function (ev) { ev.preventDefault(); ev.stopPropagation(); };
      track.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(function () { track.removeEventListener('click', stop, true); }, 0);
      restart();
    }
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    // Autoplay: only while the tab is shown, on screen and not hovered/focused; never with reduced motion or in the editor.
    function tick() { if (!car.paused && car.visible && carouselOn(section) && !panel.hasAttribute('inert') && !document.hidden) go(1); }
    function restart() { if (!speed || reduce.matches || (window.Shopify && Shopify.designMode)) return; clearInterval(car.timer); car.timer = setInterval(tick, speed * 1000); }
    if (speed) {
      section.addEventListener('pointerenter', function () { car.paused = true; });
      section.addEventListener('pointerleave', function () { car.paused = false; });
      section.addEventListener('focusin', function () { car.paused = true; });
      section.addEventListener('focusout', function () { car.paused = false; });
      if ('IntersectionObserver' in window) { car.io = new IntersectionObserver(function (es) { car.visible = es[es.length - 1].isIntersecting; }); car.io.observe(track); }
      restart();
    }
    if ('ResizeObserver' in window) { car.ro = new ResizeObserver(update); car.ro.observe(track); }
    mqDesk.addEventListener('change', update);
    car.update = update;
    car.destroy = function () { clearInterval(car.timer); car.io && car.io.disconnect(); car.ro && car.ro.disconnect(); mqDesk.removeEventListener('change', update); };
    afterLayout(track, update);
  }

  function initTabs(root) {
    if (!root || root.__tiTabs) return;
    root.__tiTabs = true;
    var nav = root.querySelector('.ti-tabs__nav');
    var panelsWrap = root.querySelector('.ti-tabs__panels');
    var btns = Array.prototype.slice.call(root.querySelectorAll('.ti-tabs__btn'));
    var panels = Array.prototype.slice.call(root.querySelectorAll('.ti-tabs__panel'));
    if (!nav || !btns.length) return;
    var isRtl = function () { return getComputedStyle(nav).direction === 'rtl'; };
    var current = function () { return btns.filter(function (b) { return b.classList.contains('is-active'); })[0] || btns[0]; };

    function reveal(btn, smooth) {
      if (nav.scrollWidth <= nav.clientWidth + 1) return;
      var left = btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2;
      nav.scrollTo({ left: left, behavior: smooth && !reduce.matches ? 'smooth' : 'auto' });
    }

    function activate(btn, focus) {
      if (!btn) return;
      if (focus) btn.focus({ preventScroll: true });
      if (btn.classList.contains('is-active')) return;
      var blockId = btn.getAttribute('data-block-id');
      btns.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-active', on);
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
      if (panelsWrap) panelsWrap.setAttribute('data-switched', '');
      var sectionEl = root.closest('[data-collection-tab]');
      panels.forEach(function (p) {
        var on = p.getAttribute('data-block-id') === blockId;
        if (on) { inflate(p); if (sectionEl) setupCarousel(sectionEl, p); }
        p.classList.toggle('is-active', on);
        p.classList.toggle('active', on);
        p.removeAttribute('hidden');
        if (on) { p.removeAttribute('inert'); p.removeAttribute('aria-hidden'); }
        else { p.setAttribute('inert', ''); p.setAttribute('aria-hidden', 'true'); }
      });
      if (select && select.value !== blockId) select.value = blockId;
      afterLayout(nav, function () { reveal(btn, true); });
      panels.forEach(function (p) { var t = p.querySelector('[data-ct-track]'); if (t && t.__ctCar) t.__ctCar.update(); });
    }

    nav.addEventListener('click', function (e) {
      var btn = e.target.closest('.ti-tabs__btn');
      if (btn && nav.contains(btn)) activate(btn, false);
    });
    nav.addEventListener('keydown', function (e) {
      var i = btns.indexOf(e.target.closest('.ti-tabs__btn'));
      if (i < 0) return;
      var step = isRtl() ? -1 : 1, next = null;
      if (e.key === 'ArrowRight') next = btns[(i + step + btns.length) % btns.length];
      else if (e.key === 'ArrowLeft') next = btns[(i - step + btns.length) % btns.length];
      else if (e.key === 'Home') next = btns[0];
      else if (e.key === 'End') next = btns[btns.length - 1];
      if (!next) return;
      e.preventDefault();
      activate(next, true);
    });
    if (current() !== btns[0]) afterLayout(nav, function () { reveal(current(), false); });
    // Tab header as a dropdown: choosing an entry opens that tab.
    var select = root.querySelector('[data-ct-select]');
    if (select) select.addEventListener('change', function () {
      var b = btns.filter(function (x) { return x.getAttribute('data-block-id') === select.value; })[0];
      if (b) activate(b, false);
    });
    // The open tab's carousel (the others are set up when first opened).
    var sectionRoot = root.closest('[data-collection-tab]');
    var openPanel = panels.filter(function (p) { return p.classList.contains('is-active'); })[0] || panels[0];
    if (sectionRoot && openPanel) setupCarousel(sectionRoot, openPanel);
    root.addEventListener('shopify:block:select', function (e) {
      var id = e.target && e.target.getAttribute && e.target.getAttribute('data-block-id');
      var btn = id && btns.filter(function (b) { return b.getAttribute('data-block-id') === id; })[0];
      if (btn) activate(btn, false);
    });
  }

  function initReveal(section) {
    if (section.__ctReveal) return;
    section.__ctReveal = true;
    var animation = section.getAttribute('data-ct-animation');
    if (window.mtIsRedraw?.(section) || !('IntersectionObserver' in window)) {
      section.classList.add('is-revealed');
    } else if (animation && animation !== 'none') {
      // The first report says where the section sits: in the first screen (or
      // above it) it simply shows; further down it is armed (hidden, CSS) and
      // reveals once as it is scrolled to, then lets go of its layer.
      var first = true;
      var io = new IntersectionObserver(function (entries, obs) {
        var e = entries[entries.length - 1];
        if (first) {
          first = false;
          var rb = e.rootBounds, shown = !!rb && e.boundingClientRect.top < rb.top + (rb.bottom - rb.top) / 0.94;
          if (e.isIntersecting || shown || e.boundingClientRect.bottom <= 0 || !section.hasAttribute('data-ct-reveal')) {
            section.classList.add('is-revealed'); obs.unobserve(section); return;
          }
          section.setAttribute('data-ct-armed', '');
          return;
        }
        if (!e.isIntersecting) return;
        obs.unobserve(section);
        section.classList.add('is-revealed');
        setTimeout(function () { section.removeAttribute('data-ct-armed'); }, 1000);
      }, { threshold: 0, rootMargin: '0px 0px -6% 0px' });
      io.observe(section);
      section.__ctIO = io;
    } else {
      section.classList.add('is-revealed');
    }
  }

  function setup(scope) {
    var list = [];
    if (scope.matches && scope.matches('[data-collection-tab]')) list.push(scope);
    Array.prototype.push.apply(list, scope.querySelectorAll('[data-collection-tab]'));
    list.forEach(function (section) {
      initTabs(section.querySelector('[data-ti-tabs]'));
      initReveal(section);
    });
  }

  function onLoad(e) {
    var target = e.target && e.target.nodeType === 1 ? e.target : null;
    var id = e.detail && e.detail.sectionId;
    var byId = id && document.getElementById('section-' + id);
    if (byId) setup(byId);
    if (target) setup(target);
    if (!byId && !target) setup(document);
  }

  /* The builder redraws a section by swapping its markup, which drops the
     section's own <link> until the copy in the new markup loads. A copy in
     <head> keeps the rules applied through the swap (same file, same rules). */
  function keepStyles() {
    var link = document.querySelector('link[href*="collection-tab.css"]');
    if (!link || link.parentNode === document.head || document.head.querySelector('link[data-ct-kept]')) return;
    var copy = link.cloneNode();
    copy.setAttribute('data-ct-kept', '');
    document.head.appendChild(copy);
  }

  window.MateriaCollectionTabs = { setup: setup };
  keepStyles();
  setup(document);
  ['storelib:section-load', 'shopify:section:load'].forEach(function (name) {
    document.addEventListener(name, onLoad);
  });
  // The editor removed a section before it was scrolled to: stop watching it (the observer kept the
  // removed section in memory, one more on every redraw).
  document.addEventListener('shopify:section:unload', function (e) {
    var scope = e.target; if (!scope || !scope.querySelectorAll) return;
    var list = Array.prototype.slice.call(scope.querySelectorAll('[data-collection-tab]'));
    if (scope.matches && scope.matches('[data-collection-tab]')) list.push(scope);
    list.forEach(function (section) {
      if (section.__ctIO) { section.__ctIO.disconnect(); section.__ctIO = null; }
      Array.prototype.forEach.call(section.querySelectorAll('[data-ct-track]'), function (t) { if (t.__ctCar) { t.__ctCar.destroy(); t.__ctCar = null; } });
    });
  });
})();
