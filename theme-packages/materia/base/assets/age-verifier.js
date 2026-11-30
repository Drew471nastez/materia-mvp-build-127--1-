/* Materia Themes. Age verification (sections/age-verifier.liquid).
   The shared popup manager (materia-popups.js) shows the gate, keeps focus inside it and holds the
   page scroll; Esc and clicks outside do nothing here. This file asks the question:
   - two buttons, or a date of birth checked against the minimum age;
   - yes: the answer is kept on this browser for "Remember the answer for" days (0: this visit only)
     and the gate goes away;
   - no / too young: a message (with a "try again" link) or a trip to another address.
   The manager remembers nothing itself (frequency "always"); the answer lives in its own key,
   materia:age-ok, which the small script in the section also reads before the first paint. */
(function () {
  'use strict';
  var KEY = 'materia:age-ok';
  var DAY = 864e5;

  function answered() {
    try { var raw = localStorage.getItem(KEY); if (raw && (raw === 'forever' || parseInt(raw, 10) > Date.now())) return true; } catch (e) {}
    try { if (sessionStorage.getItem(KEY) === '1') return true; } catch (e) {}
    return false;
  }
  function keep(days) {
    try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
    if (+days > 0) { try { localStorage.setItem(KEY, String(Date.now() + days * DAY)); } catch (e) {} }
  }

  function ageOn(y, m, d, now) {
    var age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
    return age;
  }
  function realDate(y, m, d) {
    if (!(y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
    var t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d && t.getTime() <= Date.now();
  }

  function setup(P) {
    var roots = document.querySelectorAll('[data-av]:not([data-av-ready])');
    Array.prototype.forEach.call(roots, function (root) {
      root.setAttribute('data-av-ready', '');
      var CFG = {};
      try { CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}'); } catch (e) {}
      var design = !!CFG.design;
      var id = root.getAttribute('data-popup-root');
      var card = root.querySelector('[data-av-card]');
      var ask = root.querySelector('[data-av-ask]');
      var denied = root.querySelector('[data-av-denied]');
      var html = document.documentElement;
      var shade = root.querySelector('[data-av-shade]');
      if (shade) shade.addEventListener('click', function (e) { e.stopPropagation(); });

      function release() { html.classList.remove('av-locked'); }
      function step(which) {
        ask.hidden = which !== 'ask';
        denied.hidden = which !== 'denied';
      }

      var api = P.register({
        // The shade is handed over so it fades with the card; a click on it does nothing (stopped below).
        id: id, root: root, dialog: card, backdrop: shade, escape: false, design: design, preview: CFG.preview,
        gap: 0,
        trigger: { mode: 'manual' },
        frequency: { mode: 'always' },
        open: function () { root.hidden = false; },
        close: function () { root.hidden = true; if (!design) release(); }
      });
      if (!api) return;

      if (!design) {
        if (answered() || root.hasAttribute('data-av-done')) { root.hidden = true; release(); return; }
        html.classList.add('av-locked');
        api.show({ instant: true });
      }

      function pass() {
        if (design) { step('ask'); return; }
        keep(CFG.days);
        api.hide({ reason: 'close' });
      }
      function refuse() {
        if (!design && CFG.deny === 'redirect' && CFG.redirect) { window.location.href = CFG.redirect; return; }
        step('denied');
        var t = root.querySelector('[data-av-denied-title]');
        if (t) try { t.focus({ preventScroll: true }); } catch (e) {}
      }

      var yes = root.querySelector('[data-av-yes]');
      var no = root.querySelector('[data-av-no]');
      if (yes) yes.addEventListener('click', pass);
      if (no) no.addEventListener('click', refuse);

      var back = root.querySelector('[data-av-back]');
      if (back) back.addEventListener('click', function () {
        step('ask');
        var first = ask.querySelector('input, button');
        if (first) try { first.focus({ preventScroll: true }); } catch (e) {}
      });

      // ---- date of birth --------------------------------------------------
      var form = root.querySelector('[data-av-form]');
      if (form) {
        var dIn = form.querySelector('[data-av-day]'), mIn = form.querySelector('[data-av-month]'), yIn = form.querySelector('[data-av-year]');
        var err = form.querySelector('[data-av-error]');
        var inputs = Array.prototype.slice.call(form.querySelectorAll('input'));
        var say = function (msg) {
          err.textContent = msg || ''; err.hidden = !msg;
          inputs.forEach(function (i) { if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
        };
        // Digits only; a full field moves on to the next one.
        inputs.forEach(function (input, i) {
          input.addEventListener('input', function () {
            var v = input.value.replace(/\D/g, '');
            if (v !== input.value) input.value = v;
            if (err && !err.hidden) say('');
            if (v.length >= +input.maxLength && inputs[i + 1]) inputs[i + 1].focus();
          });
          input.addEventListener('keydown', function (e) {
            if (e.key === 'Backspace' && !input.value && inputs[i - 1]) { inputs[i - 1].focus(); }
          });
        });
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var d = parseInt(dIn.value, 10), m = parseInt(mIn.value, 10), y = parseInt(yIn.value, 10);
          if (yIn.value.length !== 4 || !realDate(y, m, d)) { say(CFG.invalid || 'Please enter a valid date.'); return; }
          if (ageOn(y, m, d, new Date()) < (+CFG.minAge || 18)) {
            say(''); refuse(); return;
          }
          say(''); pass();
        });
      }

      root.__avStop = function () { release(); };
    });
  }

  function boot() { (window.MateriaPopupsQueue = window.MateriaPopupsQueue || []).push(function () { setup(window.MateriaPopups); }); }
  boot();
  if (!window.__avReload) {
    window.__avReload = true;
    document.addEventListener('shopify:section:load', function (e) { if (e.target && e.target.querySelector && e.target.querySelector('[data-av]')) boot(); });
    document.addEventListener('shopify:section:unload', function (e) {
      var r = e.target && e.target.querySelector && e.target.querySelector('[data-av]');
      if (r && r.__avStop) r.__avStop();
    });
  }
})();
