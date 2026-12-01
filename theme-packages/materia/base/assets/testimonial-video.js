/* testimonial-video: moved from sections/testimonial-video.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
  (function () {
    var sid = __sid;
    function init() {
      var section = document.getElementById('community-stories-slider-' + sid);
      if (!section || section.__ctvInited) return;
      section.__ctvInited = true;

      var viewport = section.querySelector('[data-ctv-viewport]');
      var rail = section.querySelector('[data-ctv-rail]');
      var progress = section.querySelector('[data-ctv-progress]');
      var fill = section.querySelector('[data-ctv-progress-fill]');

      /* assets/live-testimonials.js does the same when this script did not run (a builder redraw); the flag keeps it to one. */
      /* ---- 1. Keep videos alive: play visible ones, pause off-screen ones to
         avoid exceeding the browser's concurrent-decoder limit (the usual cause
         of frozen first frames), and auto-resume if anything stalls or another
         script pauses them. We never pause a video that's on screen. ---- */
      var videos = section.querySelectorAll('video');
      function inView(v) {
        var r = v.getBoundingClientRect();
        return r.bottom > 0 && r.top < (window.innerHeight || document.documentElement.clientHeight) &&
               r.right > 0 && r.left < (window.innerWidth || document.documentElement.clientWidth);
      }
      /* Never under reduced motion: the cards then show their first frame. */
      var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (still) Array.prototype.forEach.call(videos, function (v) { v.autoplay = false; v.removeAttribute('autoplay'); try { v.pause(); } catch (e) {} });
      function kick(v) { if (still) return; v.muted = true; v.playsInline = true; var p = v.play(); if (p && p.catch) p.catch(function(){}); }
      if ('IntersectionObserver' in window) {
        var vio = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { kick(en.target); }
            else { try { en.target.pause(); } catch (e) {} }
          });
        }, { threshold: 0.05 });
        Array.prototype.forEach.call(videos, function (v) { vio.observe(v); });
        /* Editor redraws: drop the old instance's observer instead of keeping one per redraw. */
        var vioKey = '__ctvVio_' + sid;
        if (window[vioKey]) window[vioKey].disconnect();
        window[vioKey] = vio;
      }
      document.addEventListener('shopify:section:unload', function onUnload(e) {
        if (!e.detail || e.detail.sectionId !== sid) return;
        document.removeEventListener('shopify:section:unload', onUnload);
        ['__ctvVio_', '__ctvRo_'].forEach(function (k) { if (window[k + sid]) { window[k + sid].disconnect(); window[k + sid] = null; } });
      });
      Array.prototype.forEach.call(videos, function (v) {
        ['stalled', 'suspend', 'error', 'pause'].forEach(function (ev) {
          v.addEventListener(ev, function () {
            if (inView(v)) { try { kick(v); } catch (e) {} }
          });
        });
      });

      if (!viewport || !rail) return;

      /* ---- 2. Progress bar + centre-when-it-fits ---- */
      function update() {
        var max = rail.scrollWidth - rail.clientWidth;
        var fits = max <= 1;
        rail.classList.toggle('is-centered', fits);
        viewport.classList.toggle('is-static', fits);
        if (!progress || !fill) return;
        var pct = fits ? 0 : Math.max(0, Math.min(100, (rail.scrollLeft / max) * 100));
        fill.style.width = pct + '%';
        progress.setAttribute('aria-valuenow', Math.round(pct));
      }
      if (progress) {
        progress.addEventListener('click', function (e) {
          var rect = progress.getBoundingClientRect();
          var pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          var max = rail.scrollWidth - rail.clientWidth;
          rail.scrollTo({ left: max * pct, behavior: 'smooth' });
        });
      }
      var ticking = false;
      rail.addEventListener('scroll', function () {
        if (!ticking) { window.requestAnimationFrame(function () { update(); ticking = false; }); ticking = true; }
      }, { passive: true });
      // Page wide listeners remove themselves once this slider is gone (the
      // builder draws the section again), so they never pile up.
      function whileHere(target, type, fn, opts) {
        function h(e) { if (!rail.isConnected) { target.removeEventListener(type, h, opts); return; } fn(e); }
        target.addEventListener(type, h, opts);
      }
      // Measured after the browser has laid the page out, never while the
      // page loads: a ResizeObserver reports the rail and its cards once they
      // have a size (before the first paint) and again only when one changes.
      // Reading scrollWidth here at DOMContentLoaded forced the whole page's
      // first layout inside this script (50-130ms).
      if ('ResizeObserver' in window) {
        var ro = new ResizeObserver(function () {
          if (!rail.isConnected) { ro.disconnect(); return; }
          update();
        });
        ro.observe(rail);
        Array.prototype.forEach.call(rail.children, function (card) { ro.observe(card); });
        // One observer per section: an observer watching elements the editor removed never fires again, so the
        // previous one is disconnected whenever the slider is set up again (editor redraws), instead of piling up.
        var roKey = '__ctvRo_' + sid;
        if (window[roKey]) window[roKey].disconnect();
        window[roKey] = ro;
      } else {
        whileHere(window, 'resize', update);
        window.requestAnimationFrame(update);
      }

      /* Mouse dragging is owned by the shared native-scroll handler. Touch stays native. */
      /* ---- 4. Keyboard ---- */
      viewport.tabIndex = 0;
      viewport.addEventListener('keydown', function (e) {
        var step = rail.clientWidth * 0.8;
        if (e.key === 'ArrowRight') { rail.scrollBy({ left: step, behavior: 'smooth' }); e.preventDefault(); }
        if (e.key === 'ArrowLeft') { rail.scrollBy({ left: -step, behavior: 'smooth' }); e.preventDefault(); }
      });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init, { once: true });
    } else { init(); }
    function onLoad(e) {
      if (e.detail && e.detail.sectionId === sid) {
        var s = document.getElementById('community-stories-slider-' + sid);
        if (s) s.__ctvInited = false;
        init();
      }
    }
    if (!window['__ctvLoad_' + sid]) {
      window['__ctvLoad_' + sid] = true;
      document.addEventListener('shopify:section:load', onLoad);
      document.addEventListener('storelib:section-load', onLoad);
    }
  })();
})();
