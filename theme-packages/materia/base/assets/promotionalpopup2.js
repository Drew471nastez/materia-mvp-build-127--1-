/* promotionalpopup2: moved from sections/promotionalpopup2.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  var SID = __sid;
  function setup(P){
    var root = document.querySelector('[data-popup-root="' + SID + '"]');
    if (!root || root.__pp2) return;
    root.__pp2 = true;
    var CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}');
    var popup = root.querySelector('.loudz__popup');
    var form = root.querySelector('form');
    var api = P.register({
      id: SID, root: root, dialog: root.querySelector('.loudz__content-box'), backdrop: popup,
      design: CFG.design, preview: CFG.preview,
      trigger: Object.assign({ selector: '[data-loudz-open="' + SID + '"]' }, CFG.trigger),
      frequency: { mode: CFG.frequency.mode === 'every_visit' ? 'always' : CFG.frequency.mode, days: CFG.frequency.days },
      open: function(){ popup.classList.add('active'); },
      close: function(){ popup.classList.remove('active'); }
    });
    // Signed up (Storelib marks the form done): thank them, then not again for 20 days.
    if (form) new MutationObserver(function(){
      if (form.getAttribute('data-state') === 'done' && api) api.done(20);
    }).observe(form, { attributes: true, attributeFilter: ['data-state'] });
    // Back from the post (the page comes back on this form's #id): reopen on the result.
    var back = form && !CFG.design && P.posted ? P.posted(form) : '';
    if (back && api) {
      if (back === 'ok') {
        var msg = form.querySelector('[data-storelib-success]'); if (msg) msg.hidden = false;
        var err = form.querySelector('[data-mt-form-errors]'); if (err) err.hidden = true;
        form.setAttribute('data-state', 'done');
      }
      api.show();
    }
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
