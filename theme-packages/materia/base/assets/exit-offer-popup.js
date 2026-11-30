/* Materia Themes. Exit offer popup (sections/exit-offer-popup.liquid).
   The shared popup manager (materia-popups.js) opens and closes it, keeps focus inside, holds the
   page scroll and remembers "how often" when it closes. This file decides WHEN it opens:
   - computers: the pointer leaves the page through the top (toward the tabs or address bar), or a
     delay, or only from a #exit-offer link;
   - phones and tablets: a quick swipe back up the page after reading down it, a pause without any
     touch or scroll, or both;
   - never before "Wait at least" seconds on the page, never twice on one page, and not while
     "how often" says it was shown recently (the manager's own keys are read, so both agree).
   It also runs the copy-code button, the countdown and the phone sheet's drag handle. */
(function () {
  'use strict';
  var END = 'materia:eo-end:';

  function setup(P) {
    var roots = document.querySelectorAll('[data-eo]:not([data-eo-ready])');
    Array.prototype.forEach.call(roots, function (root) {
      root.setAttribute('data-eo-ready', '');
      var CFG = {};
      try { CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}'); } catch (e) {}
      var id = root.getAttribute('data-popup-root');
      var card = root.querySelector('[data-eo-card]');
      var design = !!CFG.design;
      var freq = CFG.frequency || {};
      var key = 'materia:popup:' + id;

      // The same test the manager makes before it arms a popup.
      function suppressed() {
        var raw = P.store.get(key);
        if (raw === 'never' || raw === 'done') return true;
        var until = parseInt(raw || '0', 10);
        if (until && Date.now() < until) return true;
        if (freq.mode === 'session' && P.store.get(key, true)) return true;
        return false;
      }

      var timers = [];
      var api = P.register({
        id: id, root: root, dialog: card, backdrop: root.querySelector('[data-eo-shade]'),
        design: design, preview: CFG.preview,
        trigger: { mode: 'manual', selector: 'a[href="#exit-offer"], [data-exit-offer-open]' },
        frequency: { mode: freq.mode, days: freq.days },
        open: function () { root.hidden = false; root.classList.add('is-open'); startCountdowns(); },
        close: function () { root.classList.remove('is-open'); root.hidden = true; },
        // As a drawer, the whole panel slides in from its side and back out (the manager runs it).
        slide: function () {
          var side = drawerSide();
          return side ? { el: panel, off: 'translate3d(' + (side * 100) + '%,0,0)' } : null;
        }
      });
      if (!api) return;

      // ---- drawer: which side the panel slides from (desktop and tablets above 640px) ----
      var panel = root.querySelector('[data-eo-panel]');
      function drawerSide() {
        if (!panel || !panel.animate) return 0;
        try {
          if (!matchMedia('(min-width: 641px)').matches) return 0;
          if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
        } catch (e) { return 0; }
        if (root.classList.contains('eo--d-drawer_right')) return 1;
        if (root.classList.contains('eo--d-drawer_left')) return -1;
        return 0;
      }
      // ---- when it opens ------------------------------------------------
      var fired = false;
      var since = Date.now();
      var minMs = Math.max(0, +CFG.minTime || 0) * 1000;
      var cleanups = [];
      function on(target, type, fn, opts) { target.addEventListener(type, fn, opts); cleanups.push(function () { target.removeEventListener(type, fn, opts); }); }
      function stopAll() { cleanups.splice(0).forEach(function (fn) { try { fn(); } catch (e) {} }); timers.splice(0).forEach(clearTimeout); }
      function fire() {
        if (fired || design || suppressed() || api.isOpen()) return;
        if (Date.now() - since < minMs) return;
        if (P.covered && P.covered()) return; // a drawer or menu is open: wait for the next sign
        fired = true; stopAll(); api.show();
      }
      var fine = false;
      try { fine = matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (e) {}

      if (!design && !suppressed()) {
        if (fine) {
          if (CFG.desktop === 'exit') {
            on(document, 'mouseout', function (e) { if (!e.relatedTarget && e.clientY <= 8) fire(); });
          } else if (CFG.desktop === 'delay') {
            timers.push(setTimeout(fire, Math.max(minMs, (+CFG.delay || 20) * 1000)));
          }
        } else {
          var mode = CFG.mobile || 'both';
          if (mode === 'scroll_up' || mode === 'both') {
            // Read down the page, then a quick swipe back up: a shopper heading for the back button or the address bar.
            var deepest = 0, lastY = window.scrollY, lastT = performance.now(), upRun = 0;
            on(window, 'scroll', function () {
              var y = window.scrollY, t = performance.now(), dy = y - lastY, dt = Math.max(1, t - lastT);
              if (y > deepest) deepest = y;
              if (dy < 0) {
                upRun += -dy;
                if (deepest > window.innerHeight * 0.8 && upRun > 180 && (-dy / dt) > 1.2) fire();
              } else if (dy > 0) upRun = 0;
              lastY = y; lastT = t;
            }, { passive: true });
          }
          if (mode === 'idle' || mode === 'both') {
            var idleMs = Math.max(5, +CFG.idle || 25) * 1000, idleTimer = 0;
            var reset = function () { clearTimeout(idleTimer); idleTimer = setTimeout(fire, Math.max(idleMs, minMs - (Date.now() - since))); };
            ['touchstart', 'scroll', 'keydown', 'pointerdown'].forEach(function (ev) { on(ev === 'scroll' ? window : document, ev, reset, { passive: true }); });
            cleanups.push(function () { clearTimeout(idleTimer); });
            reset();
          }
        }
      }

      // ---- copy code ------------------------------------------------------
      Array.prototype.forEach.call(root.querySelectorAll('[data-eo-copy]'), function (btn) {
        btn.addEventListener('click', function () {
          var code = btn.getAttribute('data-code');
          var text = btn.querySelector('[data-eo-code-text]');
          P.copy(code).then(function () {
            btn.classList.add('is-copied');
            if (text) { text.textContent = CFG.copied || 'Copied'; setTimeout(function () { text.textContent = code; btn.classList.remove('is-copied'); }, 1600); }
          }).catch(function () {
            if (text) { var r = document.createRange(); r.selectNodeContents(text); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
          });
        });
      });

      // ---- added to cart from the popup: step aside for the cart drawer --------
      // (materia-blocks fires cart:updated right before it opens the drawer; closing at once keeps
      // the popup from sitting on top of it, and "how often" is remembered as for any close).
      var onCart = function (e) {
        if (!api.isOpen() || !e.detail || e.detail.source !== 'materia-blocks') return;
        api.hide({ reason: 'close', instant: true });
      };
      document.addEventListener('cart:updated', onCart);

      // ---- countdown ------------------------------------------------------
      var ticking = null;
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      function startCountdowns() {
        var boxes = root.querySelectorAll('[data-eo-countdown]');
        if (!boxes.length) return;
        var items = Array.prototype.map.call(boxes, function (box) {
          var end;
          if (box.getAttribute('data-mode') === 'date') {
            var raw = (box.getAttribute('data-end') || '').trim().replace(' ', 'T');
            end = raw ? new Date(raw).getTime() : NaN;
          } else {
            var stored = parseInt(P.store.get(END + id, true) || '0', 10);
            var mins = Math.max(1, +box.getAttribute('data-minutes') || 15);
            if (!stored || design) { stored = Date.now() + mins * 60000; if (!design) P.store.set(END + id, String(stored), true); }
            end = stored;
          }
          return { box: box, end: end, hide: box.getAttribute('data-hide-end') === 'true', h: box.querySelector('[data-eo-h]'), m: box.querySelector('[data-eo-m]'), s: box.querySelector('[data-eo-s]') };
        });
        var draw = function () {
          var now = Date.now();
          items.forEach(function (it) {
            if (isNaN(it.end)) { it.box.hidden = !design; return; }
            var left = Math.max(0, Math.floor((it.end - now) / 1000));
            it.h.textContent = pad(Math.floor(left / 3600)); it.m.textContent = pad(Math.floor(left % 3600 / 60)); it.s.textContent = pad(left % 60);
            if (!left && it.hide && !design) it.box.hidden = true;
          });
        };
        draw();
        clearInterval(ticking);
        ticking = setInterval(function () { if (!root.isConnected) { clearInterval(ticking); return; } if (!root.hidden) draw(); }, 1000);
      }
      if (design) startCountdowns();

      // ---- phone sheet: drag the handle down to close ---------------------------
      var handle = root.querySelector('[data-eo-handle]');
      var sheetMode = function () { return root.classList.contains('eo--sheet') && window.matchMedia('(max-width: 640px)').matches; };
      if (handle) {
        var y0 = null, dy = 0, t0 = 0;
        handle.addEventListener('pointerdown', function (e) {
          if (!sheetMode()) return;
          y0 = e.clientY; dy = 0; t0 = e.timeStamp; card.classList.add('is-dragging');
          try { handle.setPointerCapture(e.pointerId); } catch (err) {}
          e.preventDefault();
        });
        handle.addEventListener('pointermove', function (e) {
          if (y0 == null) return;
          dy = Math.max(0, e.clientY - y0);
          card.style.transform = 'translate3d(0,' + dy + 'px,0)';
        });
        var drop = function (e) {
          if (y0 == null) return;
          var fast = dy > 30 && (e.timeStamp - t0) < 220;
          y0 = null; card.classList.remove('is-dragging');
          if (dy > 80 || fast) { api.hide({ reason: 'swipe' }); setTimeout(function () { card.style.transform = ''; }, 450); }
          else {
            card.style.transition = 'transform .25s cubic-bezier(.22,1,.36,1)'; card.style.transform = '';
            setTimeout(function () { card.style.transition = ''; }, 260);
          }
        };
        handle.addEventListener('pointerup', drop);
        handle.addEventListener('pointercancel', drop);
      }

      // The editor removes the section: stop listening.
      root.__eoStop = function () { stopAll(); clearInterval(ticking); document.removeEventListener('cart:updated', onCart); };
      window['EO_open_' + id] = function () { api.show(); };
    });
  }

  function boot() { (window.MateriaPopupsQueue = window.MateriaPopupsQueue || []).push(function () { setup(window.MateriaPopups); }); }
  boot();
  if (!window.__eoReload) {
    window.__eoReload = true;
    document.addEventListener('shopify:section:load', function (e) { if (e.target && e.target.querySelector && e.target.querySelector('[data-eo]')) boot(); });
    document.addEventListener('shopify:section:unload', function (e) {
      var r = e.target && e.target.querySelector && e.target.querySelector('[data-eo]');
      if (r && r.__eoStop) r.__eoStop();
    });
  }
})();
