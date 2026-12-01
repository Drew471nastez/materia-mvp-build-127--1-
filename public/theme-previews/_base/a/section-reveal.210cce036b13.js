/* Materia Themes. Moved out of layout/theme.liquid so browsers cache it. */
(function() {
          // The section picker's preview (one section, mt-preview) shows everything at once;
          // a full page in the editor is never treated as a preview.
          var html = document.documentElement;
          if (html.classList.contains('mt-preview')) {
            var notPreview = function () {
              var main = document.getElementById('MainContent') || document.querySelector('main');
              if (main && main.querySelectorAll(':scope > .shopify-section').length > 1) html.classList.remove('mt-preview');
            };
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', notPreview); else notPreview();
          }
          var me = document.currentScript;
          var anim = me && me.getAttribute('data-anim');
          if (!anim || anim === 'none') return;
          // Add section / Add block still previews: everything is shown at once.
          if (document.documentElement.classList.contains('mt-preview')) return;

          // Runs in the theme editor too, so sections reveal there as on the storefront.

          // Skip these — chrome/utility sections that should never animate-in.
          var SKIP_PATTERN = /(header|footer|announcement|top[-_]?bar|popup|cookie|gdpr|consent|back[-_]?to[-_]?top|mobile[-_]?navigation|mobile[-_]?nav[-_]?bar|password|age[-_]?verifier|preloader|search[-_]?popup|social[-_]?floating|overlay[-_]?group|header[-_]?group|footer[-_]?group)/i;

          function shouldSkip(s) {
            if (!s) return true;
            if (s.dataset.noReveal === '1') return true;
            if (s.dataset.tiRevealInit === '1') return true;
            if (s.classList.contains('scroll-trigger')) return true;
            if (s.querySelector('[data-ti-no-reveal]')) return true;
            // In a page's template (not a header / footer group), "header" or "footer" in a
            // section's name is content (a blog header, a page header), never the store's chrome.
            var hay = (s.id || '') + ' ' + (s.className || '');
            if (/^shopify-section-template--/.test(s.id || '')) hay = hay.replace(/header|footer/gi, '');
            if (SKIP_PATTERN.test(hay)) return true;
            var main = document.getElementById('MainContent') || document.querySelector('main');
            var first = main && main.querySelector(':scope > .shopify-section');
            if (first && s === first) return true;
            return false;
          }

          var SECTION_ANIM = { fade: 'fade_in', fade_up: 'slide_in', left: 'slide_side', right: 'slide_side', zoom: 'zoom_in' };
          var ANIM_CLASSES = ['scroll-trigger', 'ti-section-reveal', 'fade_in', 'slide_in', 'zoom_in', 'subtle_rise', 'cinematic', 'blur_up', 'slide_side', 'mask_reveal', 'soft_zoom', 'spring_up', 'scroll-trigger--armed', 'scroll-trigger--offscreen', 'scroll-trigger--parts'];
          // The editor drew a section again: forget what it had, so a changed "Entrance animation" applies.
          function resetReveal(s) {
            if (!s || !s.classList || !s.classList.contains('shopify-section') || s.dataset.tiRevealInit !== '1') return;
            ANIM_CLASSES.forEach(function(c) { s.classList.remove(c); });
            s.removeAttribute('data-reveal-side');
            delete s.dataset.tiRevealInit;
          }

          function applyReveal(root) {
            root = root || document;
            var sections = Array.from(root.querySelectorAll('.shopify-section'));
            if (root.matches && root.matches('.shopify-section')) sections.unshift(root);
            sections.forEach(function(s) {
              // Sections that join the theme's animation themselves mark their timing style
              // with data-mt-reveal: they take the theme's reveal as they are, like before.
              var own = !s.classList.contains('scroll-trigger') && s.querySelector('style[data-mt-reveal]');
              // data-mt-reveal="live": the storefront only; in the editor the theme-wide reveal applies.
              if (own && own.closest('.shopify-section') === s && !(own.getAttribute('data-mt-reveal') === 'live' && (document.documentElement.classList.contains('shopify-design-mode') || (window.SlTheme && window.SlTheme.designMode)))) s.classList.add('scroll-trigger', anim);
              if (shouldSkip(s)) return;
              s.dataset.tiRevealInit = '1';
              // The section's own "Entrance animation" (a hidden marker it prints), else the theme's choice.
              var mark = s.querySelector('[data-section-anim]'), pick = mark ? mark.getAttribute('data-section-anim') : '';
              if (pick === 'none') {
                // Shown at once: neither the section nor its cards move.
                s.querySelectorAll('.scroll-trigger').forEach(function(el) { el.setAttribute('data-animation-done', ''); });
                return;
              }
              if (pick === 'left' || pick === 'right') s.setAttribute('data-reveal-side', pick);
              s.classList.add('scroll-trigger', 'ti-section-reveal', SECTION_ANIM[pick] || anim);
            });
            if (typeof initializeScrollAnimationTrigger === 'function') initializeScrollAnimationTrigger(root);
          }

          function boot() {
            applyReveal(document);

            // Observe future section insertions (theme editor, AJAX, etc.).
            if ('MutationObserver' in window) {
              var mo = new MutationObserver(function(muts) {
                var hit = false;
                for (var i = 0; i < muts.length; i++) {
                  var added = muts[i].addedNodes;
                  for (var j = 0; j < added.length; j++) {
                    var n = added[j];
                    if (n && n.nodeType === 1 && (n.classList && n.classList.contains('shopify-section') || (n.querySelector && n.querySelector('.shopify-section')))) {
                      hit = true; break;
                    }
                  }
                  if (hit) break;
                }
                if (hit) applyReveal(document);
              });
              mo.observe(document.body, { childList: true, subtree: true });
            }

            // Theme editor: re-apply on section load/reorder/select.
            if (window.SlTheme && window.SlTheme.designMode) {
              document.addEventListener('shopify:section:load', function(e) {
                resetReveal(e.target);
                applyReveal(e.target.parentNode || document);
              });
              document.addEventListener('shopify:section:reorder', function() {
                applyReveal(document);
              });
            }
          }

          // Deferred: wait for DOMContentLoaded, so every other deferred script has run first (as when this was inline).
          if (document.readyState === 'complete') {
            boot();
          } else {
            document.addEventListener('DOMContentLoaded', boot);
          }
        })();
