/* spin-wheel-popup-run: moved from sections/spin-wheel-popup.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  var SID = __sid;
  var WON_KEY = 'sw_won_' + SID;
  var RESPIN_KEY = 'sw_respins_' + SID;
  var LAST_KEY = 'sw_last_' + SID;   // the slice the wheel stopped on, kept (session) across the form's post

  function setup(P){
    var root = document.querySelector('[data-popup-root="' + SID + '"]');
    if (!root || root.__sw) return;
    root.__sw = true;
    var CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}');
    // The spin words and timings are read from the config each time, so a builder edit applies at once.
    var SPIN = {};
    function spinCfg(){ try { SPIN = (JSON.parse(root.getAttribute('data-popup-config') || '{}').spin) || {}; } catch (e) {} return SPIN; }
    spinCfg();
    var card = root.querySelector('.sw-card-' + SID);
    var form = root.querySelector('.sw-formel-' + SID);
    var spinBtn = form ? form.querySelector('.sw-spin-btn-' + SID) : null;
    var wheel = root.querySelector('.sw-wheel-svg-' + SID);
    var segments = Array.prototype.slice.call(root.querySelectorAll('[data-sw-segment]'));
    root.__swFit = function(){ segments = Array.prototype.slice.call(root.querySelectorAll('[data-sw-segment]')); fitLabels(); };
    var titleEl = root.querySelector('[data-sw-win-title]');
    var codeEl = root.querySelector('[data-sw-win-code]');
    var labelEl = root.querySelector('[data-sw-win-label-text]');
    var respinBtn = root.querySelector('[data-sw-respin]');
    var design = !!CFG.design;
    var rotation = 0, running = false, closeTimer = 0, resetTimer = 0;
    var respinsLeft = parseInt(P.store.get(RESPIN_KEY) || '', 10);
    if (!isFinite(respinsLeft)) respinsLeft = +SPIN.respins || 0;

    var api = P.register({
      id: SID, root: root, dialog: card, backdrop: root.querySelector('.sw-overlay-' + SID),
      design: design, preview: CFG.preview,
      trigger: Object.assign({ selector: '[data-sw-trigger="' + SID + '"]' }, CFG.trigger),
      frequency: { mode: CFG.frequency.mode === 'every_visit' ? 'always' : CFG.frequency.mode, days: CFG.frequency.days },
      open: function(){ root.classList.add('sw-open'); requestAnimationFrame(fitLabels); },
      close: function(){ root.classList.remove('sw-open'); clearTimeout(closeTimer); }
    });

    // Labels shrink until they fit their slice (measured once painted).
    function fitLabels(){
      var n = segments.length;
      if (!n) return;
      var r = 68;
      var maxW = Math.min(2 * Math.PI * r / n, 2 * r * Math.sin(Math.PI / n)) * 0.65;
      segments.forEach(function(text){
        var size = parseFloat(text.getAttribute('font-size')) || 11;
        for (var i = 0; i < 18; i++) {
          var box; try { box = text.getBBox(); } catch (e) { return; }
          if (!box.width || (box.width <= maxW && box.height <= r * 0.35) || size <= 5) break;
          size -= 1; text.setAttribute('font-size', size);
        }
      });
    }

    // Weighted pick; a weight of 0 never wins.
    function pick(){
      var w = segments.map(function(s){ var v = parseFloat(s.getAttribute('data-sw-weight')); return isFinite(v) && v >= 0 ? v : 1; });
      var total = w.reduce(function(a, b){ return a + b; }, 0);
      if (total <= 0) return Math.floor(Math.random() * segments.length);
      var x = Math.random() * total;
      for (var i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
      return w.length - 1;
    }
    // Slice i spans [i, i+1] x step degrees clockwise from the top, where the
    // pointer is. Turning the wheel by R puts local angle (360 - R) under it.
    function landed(){
      var step = 360 / segments.length;
      var under = ((360 - rotation % 360) % 360 + 360) % 360;
      return Math.min(segments.length - 1, Math.floor(under / step));
    }
    function spin(done){
      spinCfg();
      if (!wheel || !segments.length) { done(null); return; }
      var i = pick();
      var step = 360 / segments.length;
      var jitter = (Math.random() - 0.5) * step * 0.6;              // stays well inside the slice
      var target = (360 - ((i + 0.5) * step + jitter) % 360) % 360;
      var base = rotation - rotation % 360;
      rotation = base + (Math.max(3, +SPIN.turns || 5)) * 360 + target;
      var quick = P.reduced();
      wheel.style.transform = 'rotate(' + rotation + 'deg)';
      setTimeout(function(){ done(segments[landed()]); }, quick ? 60 : (+SPIN.seconds || 5) * 1000 + 120);
    }

    function reveal(seg){
      spinCfg();
      root.classList.add('sw-spun');
      if (!seg) return;
      var code = seg.getAttribute('data-sw-code') || '';
      var win = !!code;
      root.setAttribute('data-sw-result', win ? 'win' : 'none');
      if (titleEl) titleEl.textContent = win ? (seg.getAttribute('data-sw-label') || '') : (SPIN.noWin || '');
      if (labelEl) labelEl.hidden = !win;
      if (codeEl) { codeEl.textContent = code; codeEl.dataset.code = code; codeEl.style.display = win ? '' : 'none'; }
      root.classList.toggle('sw-can-respin', !win && respinsLeft > 0);
      var focus = win ? codeEl : (respinsLeft > 0 ? respinBtn : root.querySelector('.sw-close-' + SID));
      if (focus) { try { focus.focus({ preventScroll: true }); } catch (e) {} }
      if (win && !design) { P.store.set(WON_KEY, '1'); api && api.done(); }
      if (design) { clearTimeout(resetTimer); resetTimer = setTimeout(function(){ root.classList.remove('sw-spun', 'sw-can-respin'); }, 8000); }
    }

    function run(done){
      if (running) return;
      running = true;
      var label = spinBtn ? spinBtn.textContent : '';
      if (spinBtn) { spinBtn.disabled = true; spinBtn.textContent = SPIN.spinning || label; }
      root.classList.add('sw-spinning');
      spin(function(seg){
        running = false;
        root.classList.remove('sw-spinning');
        if (spinBtn) { spinBtn.disabled = false; spinBtn.textContent = label; }
        reveal(seg);
        if (typeof done === 'function') done();
      });
    }

    // The email goes to Storelib's Subscribers through the form itself
    // (data-storelib-form="subscribe"); the spin starts on that same submit.
    // The wheel spins first and shows the prize; then the form is sent to the platform the
    // ordinary way (requestSubmit), so the platform's spam check (CAPTCHA) can add its token.
    // While data-sw-hold is on the form, the theme's form script leaves this submit alone.
    // The page comes back (on the form's #id) with the result: the popup reopens on the prize
    // the wheel stopped on, or on the form with its error (sending it again keeps that prize).
    var back = form && !design && P.posted ? P.posted(form) : '';
    var last = parseInt(P.store.get(LAST_KEY, true) || '', 10);
    if (!(last >= 0 && last < segments.length)) last = -1;
    function settle(i){
      var step = 360 / segments.length;
      rotation = (360 - (i + 0.5) * step) % 360;
      if (wheel) { wheel.style.transition = 'none'; wheel.style.transform = 'rotate(' + rotation + 'deg)'; void wheel.getBoundingClientRect(); wheel.style.transition = ''; }
    }
    if (back === 'ok') {
      P.store.rm(LAST_KEY, true);
      var err0 = form.querySelector('[data-mt-form-errors]'); if (err0) err0.hidden = true;
      api.show();
      if (last >= 0) { settle(last); reveal(segments[last]); }
    } else if (back === 'error') {
      api.show();
    } else if (form) {
      // The platform marks every customer form on the page; the error belongs to another form.
      var errX = form.querySelector('[data-mt-form-errors]'); if (errX && !design) errX.hidden = true;
    }
    if (form) form.addEventListener('submit', function(e){
      if (form.dataset.swReady === '1') return;
      var email = form.querySelector('input[type="email"]');
      if (email && email.checkValidity && !email.checkValidity()) return;
      e.preventDefault();
      // The theme's form script and the platform's CAPTCHA see only the submit that sends the form.
      e.stopImmediatePropagation();
      if (running) return;
      if (design) { run(); return; }
      var after = function(){
        form.dataset.swReady = '1';
        form.removeAttribute('data-sw-hold');
        P.store.set(LAST_KEY, String(landed()), true);
        setTimeout(function(){ try { form.requestSubmit ? form.requestSubmit() : form.submit(); } catch (err) {} }, 1600);
      };
      // Sent again after an error: the prize it already won, without another spin.
      if (back === 'error' && last >= 0) { settle(last); reveal(segments[last]); after(); return; }
      run(after);
    });
    if (respinBtn) respinBtn.addEventListener('click', function(){
      if (running || respinsLeft <= 0) return;
      respinsLeft -= 1;
      if (!design) P.store.set(RESPIN_KEY, String(respinsLeft));
      root.classList.remove('sw-spun', 'sw-can-respin');
      run();
    });
    if (codeEl) codeEl.addEventListener('click', function(){
      var code = (codeEl.dataset.code || '').trim();
      if (!code) return;
      P.copy(code).catch(function(){}).then(function(){
        codeEl.classList.add('is-copied');
        codeEl.textContent = SPIN.copied || code;
        setTimeout(function(){ codeEl.classList.remove('is-copied'); codeEl.textContent = code; }, 2200);
        if (SPIN.closeAfterCopy && !design) { clearTimeout(closeTimer); closeTimer = setTimeout(function(){ api.hide(); }, (+SPIN.closeDelay || 10) * 1000); }
      });
    });

    window['SW_open_' + SID] = function(){ api.show(); };
    window['SW_close_' + SID] = function(){ api.hide(); };
    window['SW_reset_' + SID] = function(){ P.store.rm(WON_KEY); P.store.rm(RESPIN_KEY); api.reset(); respinsLeft = +SPIN.respins || 0; root.classList.remove('sw-spun', 'sw-can-respin'); };
  }

  function boot(){ (window.MateriaPopupsQueue = window.MateriaPopupsQueue || []).push(setup); }
  boot();
  function reload(e){ if (e.detail && String(e.detail.sectionId) === SID) boot(); }
  // Once per section: the editor runs this script again each time it redraws the section, and
  // every run used to add two more page-wide listeners.
  var RL = window.__mtSectionReload = window.__mtSectionReload || {};
  if (!RL[SID]) {
    RL[SID] = true;
    document.addEventListener('storelib:section-load', reload);
    document.addEventListener('shopify:section:load', reload);
  }
})();
})();
