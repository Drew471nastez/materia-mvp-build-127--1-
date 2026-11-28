
    (function () {
      var sec = document.getElementById('shopify-section-header');
      if (!sec) return;
      var root = document.documentElement;
      function isLocked() {
        return root.classList.contains('open-drawer') || root.classList.contains('open-search') || root.classList.contains('open-minicart') || root.classList.contains('nav-open');
      }
      function measureSbw() {
        var d = document.createElement('div');
        d.style.cssText = 'position:absolute;top:-9999px;left:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden;';
        document.body.appendChild(d);
        var w = d.offsetWidth - d.clientWidth;
        document.body.removeChild(d);
        return w < 0 ? 0 : w;
      }
      function setSbw() {
        if (isLocked()) return; // locked = gutter already removed; would misread
        root.style.setProperty('--mat-sbw', measureSbw() + 'px');
      }
      setSbw();
      if (window.__materiaSbwBound) return;
      window.__materiaSbwBound = true;
      window.addEventListener('resize', setSbw, { passive: true });
      document.addEventListener('pointerdown', setSbw, { capture: true, passive: true });
      document.addEventListener('touchstart', setSbw, { capture: true, passive: true });
      document.addEventListener('keydown', setSbw, { capture: true, passive: true });
    })();
  