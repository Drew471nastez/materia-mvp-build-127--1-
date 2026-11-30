/* promobanner: moved from sections/promobanner.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
    (function(){
      var SID = __sid;
      var I18N_COPIED_UPPER = (__s.getAttribute('data-copied') || '');
      function setup(P){
        var root = document.querySelector('.promo-banner-pro[data-section-id="' + SID + '"]');
        if (!root || root.__pbp) return;
        root.__pbp = true;
        var codeBtn = root.querySelector('.pbp-code');
        var copyBtn = root.querySelector('.pbp-copy');
        var form = root.querySelector('.pbp-nl-formel-' + SID);
        var api = null;

        // Copy the code (the code or the icon), and say so for 3 seconds.
        function copyCode(){
          var code = codeBtn && codeBtn.dataset.code;
          if (!code) return;
          P.copy(code).catch(function(){}).then(function(){
            codeBtn.textContent = I18N_COPIED_UPPER;
            codeBtn.classList.add('is-copied');
            if (copyBtn) copyBtn.classList.add('is-copied');
            setTimeout(function(){
              codeBtn.textContent = codeBtn.dataset.code || '';
              codeBtn.classList.remove('is-copied');
              if (copyBtn) copyBtn.classList.remove('is-copied');
            }, 3000);
          });
        }
        if (codeBtn) codeBtn.addEventListener('click', copyCode);
        if (copyBtn) copyBtn.addEventListener('click', copyCode);

        // The form is posted the ordinary way (the platform's CAPTCHA needs it). The platform marks every
        // customer form on the page as posted, so the result shows only when the page came back
        // on this form's #id; a popup reopens on it.
        var back = form && !P.design && P.posted ? P.posted(form) : '';
        if (form && !P.design) {
          var okEl = form.querySelector('[data-storelib-success]');
          var errEl = form.querySelector('[data-mt-form-errors]');
          if (okEl) okEl.hidden = back !== 'ok';
          if (errEl) errEl.hidden = back !== 'error';
          if (back === 'ok') form.setAttribute('data-state', 'done');
        }

        if (!root.classList.contains('promo-banner-pro--as-popup')) return;   // drawn inline, not as a popup
        var CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}');
        api = P.register({
          id: SID, root: root, dialog: root.querySelector('.pbp-card'), backdrop: root.querySelector('.pbp-overlay'),
          design: CFG.design, preview: CFG.preview, trigger: CFG.trigger, frequency: CFG.frequency,
          open: function(){ root.classList.add('pbp-open'); },
          close: function(){ root.classList.remove('pbp-open'); }
        });
        if (form) new MutationObserver(function(){
          if (form.getAttribute('data-state') === 'done' && api) api.done(365);
        }).observe(form, { attributes: true, attributeFilter: ['data-state'] });
        if (back) api.show();
        if (back === 'ok') api.done(365);
        window['PBP_open_' + SID] = function(){ api.show(); };
        window['PBP_close_' + SID] = function(){ api.hide(); };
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
