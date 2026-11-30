/* countdown-promo-popup-run: moved from sections/countdown-promo-popup.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  var SID = __sid;
  var I18N_COPIED = (__s.getAttribute('data-copied') || '');

  function setup(P){
    var root = document.querySelector('[data-popup-root="' + SID + '"]');
    if (!root || root.__cdp) return;
    root.__cdp = true;
    var CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}');
    var card = root.querySelector('.cdp-card-' + SID);
    var overlay = root.querySelector('.cdp-overlay-' + SID);
    var codeBtn = root.querySelector('[data-cdp-code]');
    var cdEl = root.querySelector('[data-cdp-countdown]');
    var cdStatus = root.querySelector('p[data-cdp-status]');
    var timer = 0;

    // Countdown: counts down to the end date (the visitor's own clock and zone).
    function calendarOk(s){var m=/^\s*(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s||''));if(!m)return true;var y=+m[1],mo=+m[2],d=+m[3];return mo>=1&&mo<=12&&d>=1&&d<=new Date(Date.UTC(y,mo,0)).getUTCDate();}
    // The end is read on every tick, so a builder edit of it is followed at once.
    function target(){ return cdEl && calendarOk(cdEl.dataset.cdpEnd) ? Date.parse(cdEl.dataset.cdpEnd || '') : NaN; }
    var targetMs = target();
    var nums = cdEl ? cdEl.querySelectorAll('[data-cdp-num]') : [];
    if (cdEl && isNaN(targetMs)) { cdEl.style.display = 'none'; }
    function pad(n){ return n < 10 ? '0' + n : String(n); }
    function ended(){ return !isNaN(targetMs) && targetMs - Date.now() <= 0; }
    function tick(){
      targetMs = target();
      if (!cdEl || isNaN(targetMs)) return false;
      var diff = targetMs - Date.now();
      if (diff <= 0) {
        root.setAttribute('data-cd-ended', '');
        if (cdStatus) cdStatus.hidden = false;
        nums.forEach(function(n){ n.textContent = '00'; });
        return false;
      }
      root.removeAttribute('data-cd-ended');
      if (cdStatus) cdStatus.hidden = true;
      var s = Math.floor(diff / 1000);
      var vals = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
      nums.forEach(function(n, i){ if (vals[i] != null) n.textContent = pad(vals[i]); });
      return true;
    }
    function start(){ stop(); tick(); timer = setInterval(tick, 1000); }
    function stop(){ clearInterval(timer); timer = 0; }
    tick();

    // An offer that has ended is not offered: the popup stays closed on the site.
    if (CFG.hideEnded && ended() && !CFG.design) return;

    var api = P.register({
      id: SID, root: root, dialog: card, backdrop: overlay,
      design: CFG.design, preview: CFG.preview,
      trigger: Object.assign({ selector: '[data-cdp-trigger="' + SID + '"]' }, CFG.trigger),
      frequency: { mode: CFG.frequency.mode === 'every_visit' ? 'always' : CFG.frequency.mode, days: CFG.frequency.days },
      open: function(){ root.classList.add('cdp-open'); root.setAttribute('aria-hidden', 'false'); start(); },
      close: function(){ root.classList.remove('cdp-open'); root.setAttribute('aria-hidden', 'true'); stop(); }
    });

    if (codeBtn) {
      var codeText = codeBtn.querySelector('[data-cdp-code-text]');
      codeBtn.addEventListener('click', function(){
        var code = (codeBtn.dataset.cdpCode || '').trim();
        if (!code) return;
        P.copy(code).catch(function(){}).then(function(){
          codeBtn.classList.add('is-copied');
          if (codeText) codeText.textContent = I18N_COPIED;
          setTimeout(function(){ codeBtn.classList.remove('is-copied'); if (codeText) codeText.textContent = codeBtn.dataset.cdpCode || ''; }, 2200);
        });
      });
    }
    window['CDP_open_' + SID] = function(){ api && api.show(); };
    window['CDP_close_' + SID] = function(){ api && api.hide(); };
    window['CDP_reset_' + SID] = function(){ api && api.reset(); };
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
