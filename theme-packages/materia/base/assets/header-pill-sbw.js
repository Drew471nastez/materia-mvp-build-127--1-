/* Materia Themes. Pill header: the scrollbar width (--mat-sbw), moved out of sections/header.liquid so browsers cache it. */
(function () {
            /* Expose the scrollbar width so the pill can offset itself by the exact
         amount the page reserves when a drawer opens. The theme locks the page
         with overflow:hidden on <html> AND adds padding-right equal to a forced
         overflow:scroll probe (see getScrollBarWidth in utils.js). The pill is
         position:fixed, so when that gutter is removed it would widen/shift to
         the right; we cancel it 1:1 with margin-right: var(--mat-sbw).
         
         We MUST measure the SAME way the theme does — a forced-scroll probe —
         not `innerWidth - documentElement.clientWidth`. The latter reads 0 when
         the page scrolls on <body> instead of <html> (a common case), which left
         the pill uncompensated and is exactly why it still widened to the right.
         The probe returns the real gutter regardless of which element scrolls,
         and 0 on overlay-scrollbar devices (most phones) where nothing moves. */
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
      /* One set for the page: a builder redraw of the header runs this again. */
      if (window.__materiaSbwBound) return;
      window.__materiaSbwBound = true;
      window.addEventListener('resize', setSbw, { passive: true });
      /* Capture phase so we win the race against the drawer-opening click and
         refresh the value the instant before the page is locked. */
      document.addEventListener('pointerdown', setSbw, { capture: true, passive: true });
      document.addEventListener('touchstart', setSbw, { capture: true, passive: true });
      document.addEventListener('keydown', setSbw, { capture: true, passive: true });
    })();
