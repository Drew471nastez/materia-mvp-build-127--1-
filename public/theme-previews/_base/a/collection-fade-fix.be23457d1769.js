/* collection-fade-fix: moved from sections/main-collection-product.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
(function(){
  /* === FADE FIX — EDITOR RE-RENDER ONLY ===
     Binds ONLY to shopify:section:load (the editor's section-swap event).
     Doesn't run on scroll, hover, click, mousemove, focus — so hover and
     AJAX states are guaranteed untouched.

     On the event: walk each .grid__item in this section and clear any
     inline opacity/transform/visibility styles the theme's scroll-anim JS
     set during initial render. Strip pre-reveal class only from outer
     wrappers, never from descendants. */
  var SID = __sid;
  function fixFadedCards(){
    var sec = document.getElementById('shopify-section-' + SID);
    if (!sec) return;
    var items = sec.querySelectorAll('#product-grid .grid__item');
    items.forEach(function(card){
      // Clear inline style only on the OUTER card + its direct motion-element child
      card.style.opacity = '';
      card.style.visibility = '';
      card.style.transform = '';
      var directWrappers = card.querySelectorAll(
        ':scope > motion-element, ' +
        ':scope > .product-item, ' +
        ':scope > .product-card, ' +
        ':scope > .card-wrapper, ' +
        ':scope > .scroll-trigger'
      );
      directWrappers.forEach(function(w){
        w.style.opacity = '';
        w.style.visibility = '';
        w.style.transform = '';
      });
      // Strip pre-reveal class ONLY from the outer card and direct wrappers
      ['scroll-trigger','fade-in-up','fade-in','slide-in'].forEach(function(cls){
        if (card.classList.contains(cls) && card.style.opacity !== '0') {
          // leave the class but clear inline opacity (above)
        }
      });
    });
  }

  // Fire ONLY on the theme editor section reload event. Added once per section: the editor runs this
  // script again on every redraw, and each run used to add one more page-wide listener.
  var RL = window.__mtSectionReload = window.__mtSectionReload || {};
  if (!RL['grid:' + SID]) {
    RL['grid:' + SID] = true;
    document.addEventListener('shopify:section:load', function(e){
      if (e.detail && e.detail.sectionId === SID) {
        // Small delay so theme's own init runs first, then we clean up
        setTimeout(fixFadedCards, 50);
        setTimeout(fixFadedCards, 300);
      }
    });
  }

  // Also fire ONCE on initial DOMContentLoaded — for the case where the editor
  // navigates between sections and the scroll-trigger observer never inits
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fixFadedCards);
  } else {
    setTimeout(fixFadedCards, 100);
  }
})();
})();
