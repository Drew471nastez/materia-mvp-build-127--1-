/* promotional-image-popup: moved from sections/Promotional-image-popup.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  var SID = __sid;
  function setup(P){
    var root = document.querySelector('[data-popup-root="' + SID + '"]');
    if (!root || root.__ib) return;
    root.__ib = true;
    var CFG = JSON.parse(root.getAttribute('data-popup-config') || '{}');
    // "Hide on phones": the banner is not offered below 1024px.
    if (CFG.phoneOff && !CFG.design && window.matchMedia && matchMedia('(max-width: 1023px)').matches) return;
    P.register({
      id: SID, root: root, dialog: root.querySelector('.promobanner-popup-inner-' + SID), backdrop: root,
      design: CFG.design, preview: CFG.preview, trigger: CFG.trigger, frequency: CFG.frequency,
      open: function(){ root.classList.add('active'); },
      close: function(){ root.classList.remove('active'); }
    });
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
