/* Materia Themes. Scratch card popup (sections/scratch-card-popup.liquid).
   The shared popup manager (materia-popups.js) opens and closes it; this file runs the
   scratch layer: a canvas painted with the card texture that the pointer erases. Every
   ~120ms of scratching the cleared share is sampled; past the threshold the canvas fades
   out and the popup moves on (email form, or the code at once). "Reveal" does the same
   for keyboard and screen-reader users. After the customer form is sent the page reloads;
   the popup reopens on the code. */
(function () {
  'use strict';
  var REVEALED = 'materia:scp-revealed:';
  var PENDING = 'materia:scp-sent:';  // set when the email form is sent (this tab)
  var WON = 'materia:scp-won:';       // the code was shown: don't open on later pages

  function paint(canvas, cfg) {
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    var c = canvas.getContext('2d', { willReadFrequently: true });
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    var w = r.width, h = r.height, base = cfg.color || '#cfcfcf';
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    if (cfg.texture === 'lines') {
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
      for (var x = -h; x < w; x += 7) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + h, 0); c.stroke(); }
    }
    if (cfg.texture === 'lines' || cfg.texture === 'dots') {
      var n = Math.round(w * h / (cfg.texture === 'dots' ? 90 : 160));
      for (var i = 0; i < n; i++) {
        c.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.07)';
        c.fillRect(Math.random() * w, Math.random() * h, 1.2, 1.2);
      }
    }
    if (cfg.texture === 'foil') {
      var g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, 'rgba(255,255,255,.0)'); g.addColorStop(.45, 'rgba(255,255,255,.55)'); g.addColorStop(.55, 'rgba(255,255,255,.15)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    if (cfg.label) {
      c.fillStyle = 'rgba(0,0,0,.5)';
      c.font = '500 ' + Math.max(13, Math.min(18, w / 28)) + 'px ' + (getComputedStyle(canvas).fontFamily || 'sans-serif');
      c.textAlign = 'center'; c.textBaseline = 'middle';
      var label = String(cfg.label).toUpperCase().split('').join(String.fromCharCode(8202));
      c.fillText(label, w / 2, h / 2);
    }
    c.globalCompositeOperation = 'destination-out';
    c.lineCap = 'round'; c.lineJoin = 'round';
    // The brush erases fully: an opaque colour (the texture's see-through ones only thinned the coat).
    c.strokeStyle = '#000'; c.fillStyle = '#000';
    return true;
  }

  function cleared(canvas) {
    var c = canvas.getContext('2d', { willReadFrequently: true }), W = canvas.width, H = canvas.height;
    if (!W || !H) return 0;
    var data = c.getImageData(0, 0, W, H).data, step = Math.max(4, Math.round(Math.sqrt(W * H / 2500))) * 4, seen = 0, clear = 0;
    for (var y = 0; y < H; y += step / 4) {
      for (var x = 0; x < W; x += step / 4) {
        seen++;
        if (data[((y | 0) * W + (x | 0)) * 4 + 3] < 40) clear++;
      }
    }
    return seen ? clear / seen * 100 : 0;
  }

  function setup(P) {
    var roots = document.querySelectorAll('[data-scp]');
    Array.prototype.forEach.call(roots, function (root) {
      if (root.__scp) return;
      root.__scp = true;
      var id = root.getAttribute('data-popup-root');
      var CFG = {};
      try { CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}'); } catch (e) {}
      var S = CFG.scratch || {};
      var design = !!CFG.design;
      var card = root.querySelector('[data-scp-card]');
      var canvas = root.querySelector('[data-scp-canvas]');
      var form = root.querySelector('[data-scp-form]');
      var codeBox = root.querySelector('[data-scp-code]');
      var copyBtn = root.querySelector('[data-scp-copy]');
      var painted = false, revealed = false, down = false, last = null, sampleT = 0;

      function show(sel, on) { Array.prototype.forEach.call(root.querySelectorAll(sel), function (n) { n.hidden = !on; }); }
      function stage(name) {
        // before → after (form or code) → done (code after the email)
        show('[data-scp-before]', name === 'before');
        show('[data-scp-after]', name === 'after' || name === 'done');
        show('[data-scp-done]', name === 'done');
        if (name === 'done') show('.scp__sub [data-scp-after]', false);
        var codeNow = name === 'done' || (name === 'after' && CFG.codeTiming === 'after_scratch');
        if (codeBox) codeBox.hidden = !codeNow;
        if (name === 'done' && form) form.closest('[data-scp-after]').querySelectorAll('form, .scp__consent').forEach(function (n) { n.hidden = true; });
      }
      function reveal(instant) {
        if (revealed) return;
        revealed = true;
        root.classList.add('is-revealed');
        if (instant || P.reduced()) canvas.style.transition = 'none';
        stage('after');
        if (!design) P.store.set(REVEALED + id, '1', true);
        var focusTo = root.querySelector('[data-scp-after] input[type="email"]') || copyBtn;
        if (focusTo && !instant) setTimeout(function () { try { focusTo.focus({ preventScroll: true }); } catch (e) {} }, 380);
      }
      function reset() {
        revealed = false; root.classList.remove('is-revealed'); canvas.style.transition = '';
        stage('before'); painted = paint(canvas, S);
      }

      var api = P.register({
        id: id, root: root, dialog: card, backdrop: root.querySelector('[data-scp-shade]'),
        design: design, preview: CFG.preview,
        trigger: Object.assign({ selector: 'a[href="#scratch"], [data-scratch-open]' }, CFG.trigger),
        frequency: { mode: CFG.frequency && CFG.frequency.mode, days: CFG.frequency && CFG.frequency.days },
        open: function () {
          root.hidden = false;
          root.classList.add('is-open');
          requestAnimationFrame(function () { if (!revealed) painted = paint(canvas, S); });
        },
        close: function () { root.classList.remove('is-open'); root.hidden = true; }
      });
      if (!api) return;

      // Phones: the sheet's handle drags the sheet down; past 80px (or a quick flick) it closes.
      var handle = root.querySelector('[data-scp-handle]');
      var sheetMode = function () { return root.classList.contains('scp--sheet') && window.matchMedia('(max-width: 640px)').matches; };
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
          if (dy > 80 || fast) {
            api.hide({ reason: 'swipe' });
            setTimeout(function () { card.style.transform = ''; }, 450);
          } else {
            card.style.transition = 'transform .25s cubic-bezier(.22,1,.36,1)';
            card.style.transform = '';
            setTimeout(function () { card.style.transition = ''; }, 260);
          }
        };
        handle.addEventListener('pointerup', drop);
        handle.addEventListener('pointercancel', drop);
      }

      function point(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
      function scratch(a, b) {
        var c = canvas.getContext('2d', { willReadFrequently: true });
        c.lineWidth = +S.brush || 26;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.beginPath(); c.arc(b.x, b.y, (+S.brush || 26) / 2, 0, Math.PI * 2); c.fill();
      }
      function sample() {
        sampleT = 0;
        if (!revealed && cleared(canvas) >= (+S.threshold || 50)) reveal(false);
      }
      canvas.addEventListener('pointerdown', function (e) {
        if (revealed) return;
        if (!painted) painted = paint(canvas, S);
        down = true; last = point(e);
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        scratch(last, last); e.preventDefault();
      });
      canvas.addEventListener('pointermove', function (e) {
        if (!down || revealed) return;
        var p = point(e); scratch(last, p); last = p;
        if (!sampleT) sampleT = setTimeout(sample, 120);
      });
      var up = function () { if (!down) return; down = false; last = null; clearTimeout(sampleT); sample(); };
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
      var rb = root.querySelector('[data-scp-reveal]');
      if (rb) rb.addEventListener('click', function () { reveal(false); });
      window.addEventListener('resize', function () { if (root.classList.contains('is-open') && !revealed) painted = paint(canvas, S); }, { passive: true });

      if (copyBtn) copyBtn.addEventListener('click', function () {
        var code = copyBtn.getAttribute('data-code') || '';
        var text = copyBtn.querySelector('[data-scp-code-text]');
        P.copy(code).catch(function () {}).then(function () {
          copyBtn.classList.add('is-copied');
          if (text) text.textContent = CFG.copied || 'Copied';
          setTimeout(function () { copyBtn.classList.remove('is-copied'); if (text) text.textContent = code; }, 2000);
          api.done(365);
        });
      });

      // Back from the customer form: open on the code (sent) or on the form with its error.
      // The form's #id brings the shopper back to it; if that is lost (the platform's challenge page,
      // another redirect), the note left at submit plus ?customer_posted=true still counts.
      var back = form && !design && P.posted ? P.posted(form) : '';
      if (!back && form && !design && P.store.get(PENDING + id, true)) {
        var url = String(window.__mtPostedUrl || location.href);
        if (/[?&]customer_posted=true/.test(url) || form.querySelector('[data-mt-form-posted]')) back = 'ok';
      }
      if (form && !design) form.addEventListener('submit', function () { P.store.set(PENDING + id, '1', true); });
      if (back === 'ok') {
        P.store.rm(PENDING + id, true);
        if (!design) P.store.set(WON + id, '1');
        revealed = true; root.classList.add('is-revealed'); api.show({ instant: true }); stage('done'); api.done(365);
      }
      else if (back === 'error') { revealed = true; root.classList.add('is-revealed'); api.show({ instant: true }); stage('after'); }
      else if (!design && P.store.get(WON + id)) { api.done(365); stage('done'); }
      else if (!design && P.store.get(REVEALED + id, true)) { revealed = true; root.classList.add('is-revealed'); stage('after'); }
      else stage('before');
      if (form && !back) { var err = form.querySelector('[data-mt-form-errors]'); if (err && !design) err.hidden = true; }

      root.__scpReset = reset;
      window['SCP_open_' + id] = function () { api.show(); };
      window['SCP_reset_' + id] = function () { P.store.rm(REVEALED + id, true); P.store.rm(WON + id); P.store.rm(PENDING + id, true); api.reset(); reset(); };
    });
  }

  function boot() { (window.MateriaPopupsQueue = window.MateriaPopupsQueue || []).push(setup); }
  boot();
  // The editor draws the section again: set the new markup up (the old one is gone).
  if (!window.__scpReload) {
    window.__scpReload = true;
    document.addEventListener('shopify:section:load', function (e) { if (e.target && e.target.querySelector && e.target.querySelector('[data-scp]')) boot(); });
  }
})();
