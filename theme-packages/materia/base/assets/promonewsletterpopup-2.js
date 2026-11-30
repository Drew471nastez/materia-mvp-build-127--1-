/* promonewsletterpopup-2: moved from sections/promonewsletterpopup-2.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  var SID = __sid;
  function setup(P){
    var root = document.getElementById('loudz-' + SID);
    if (!root || root.__pn2 || root.hasAttribute('data-pg-inline')) return;
    root.__pn2 = true;
    var CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}');
    var popup = root.querySelector('.loudz__popup');
    var box = root.querySelector('.loudz__container');
    var form = root.querySelector('form');
    var api = P.register({
      id: SID, root: root, dialog: box, backdrop: popup,
      design: CFG.design, preview: CFG.preview, trigger: CFG.trigger, frequency: CFG.frequency,
      open: function(){ popup.classList.add('active'); box.classList.add('active'); },
      close: function(){ popup.classList.remove('active'); box.classList.remove('active'); }
    });
    // Signed up (materia-forms.js marks the form done): not offered again for 30 days.
    if (form) new MutationObserver(function(){
      if (form.getAttribute('data-state') === 'done' && api) api.done(30);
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
    window['openPromoNewsletter_' + SID] = function(){ api.show(); };
    window['closePromoNewsletter_' + SID] = function(){ api.hide(); };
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
