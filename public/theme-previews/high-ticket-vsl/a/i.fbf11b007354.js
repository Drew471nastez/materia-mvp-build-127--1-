
  (function () {
    var api = window.__hsMenuFit;
    if (!api) {
      var wide = window.matchMedia('(min-width: 1025px)');
      var seen = [];
      var span = function (ul, nav) {
        var lo = Infinity, hi = -Infinity, kids = ul.children;
        for (var i = 0; i < kids.length; i++) {
          var r = kids[i].getBoundingClientRect();
          if (!r.width) continue;
          if (r.left < lo) lo = r.left;
          if (r.right > hi) hi = r.right;
        }
        return hi > lo ? hi - lo : 0;
      };
      /* Logo centered, split navigation (round 70): each half keeps the links that fit between the logo and its own edge (the icons on the right); the rest wait in the phone menu. No More beside a centred logo. */
      var fitSplit = function (nav) {
        var inner = nav.closest('header-inner');
        var logo = inner && inner.querySelector(':scope > .header__logo');
        var act = inner && inner.querySelector(':scope > .header__action');
        var lists = nav.querySelectorAll(':scope > .navigation__menu-content > .horizontal-list');
        for (var l = 0; l < lists.length; l++) {
          var kids = lists[l].querySelectorAll(':scope > li[data-hs-i]');
          for (var k = 0; k < kids.length; k++) kids[k].removeAttribute('data-hs-folded');
        }
        if (!wide.matches || !inner || !logo || lists.length < 2) return;
        var box = inner.getBoundingClientRect(), lr = logo.getBoundingClientRect();
        var gap = 24;
        var rooms = [lr.left - box.left - gap, (act ? act.getBoundingClientRect().left : box.right) - lr.right - 2 * gap];
        for (var n = 0; n < 2; n++) {
          var items = lists[n].querySelectorAll(':scope > li[data-hs-i]');
          for (var m = items.length - 1; m > 0 && span(lists[n]) > rooms[n] + 0.5; m--) items[m].setAttribute('data-hs-folded', '');
        }
      };
      var fit = function (nav) {
        if (nav.hasAttribute('data-hs-split')) { fitSplit(nav); return; }
        var ul = nav.querySelector('.horizontal-list');
        if (!ul) return;
        var more = ul.querySelector(':scope > [data-hs-more]');
        if (!more) { ul.removeAttribute('data-hs-wait'); return; }
        /* Never held unseen (round 67): waiting for the menu's font hid the links on every page load and change, then they popped in. Measured in the size-matched stand-in font now, and again when the font arrives (loadingdone, below). An older header's markup may still carry the wait: it goes. */
        ul.removeAttribute('data-hs-wait');
        var items = ul.querySelectorAll(':scope > li[data-hs-i]');
        var rows = more.querySelectorAll('[data-hs-more-i]');
        var i;
        for (i = 0; i < items.length; i++) items[i].removeAttribute('data-hs-folded');
        for (i = 0; i < rows.length; i++) rows[i].hidden = true;
        ul.removeAttribute('data-hs-fold');
        if (!wide.matches) return;
        var room = nav.getBoundingClientRect().width;
        if (!room || span(ul) <= room + 0.5) return;
        ul.setAttribute('data-hs-fold', '');
        for (i = items.length - 1; i >= 0 && span(ul) > room + 0.5; i--) {
          items[i].setAttribute('data-hs-folded', '');
          var row = more.querySelector('[data-hs-more-i="' + items[i].getAttribute('data-hs-i') + '"]');
          if (row) row.hidden = false;
        }
      };
      var ro = window.ResizeObserver ? new ResizeObserver(function (list) {
        for (var i = 0; i < list.length; i++) fit(list[i].target);
      }) : null;
      var all = function () {
        seen = seen.filter(function (n) { return n.isConnected; });
        document.querySelectorAll('.header__menu nav.navigation:not(.mobile)').forEach(function (n) {
          if (seen.indexOf(n) < 0) { seen.push(n); if (ro) ro.observe(n); }
        });
        seen.forEach(fit);
      };
      api = window.__hsMenuFit = { fit: fit, all: all };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(all);
      if (wide.addEventListener) wide.addEventListener('change', all);
      if (document.fonts) {
        document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', all);
      }
      window.addEventListener('load', all);
      document.addEventListener('shopify:section:load', all);
      document.addEventListener('storelib:section-load', all);
      if (!ro) window.addEventListener('resize', all, { passive: true });
      document.addEventListener('click', function (e) {
        var open = document.querySelectorAll('[data-hs-more].visible');
        var t = e.target.closest && e.target.closest('[data-hs-more-toggle]');
        for (var i = 0; i < open.length; i++) {
          if (!t || !open[i].contains(t)) { if (!open[i].contains(e.target)) { open[i].classList.remove('visible'); open[i].querySelector('[data-hs-more-toggle]').setAttribute('aria-expanded', 'false'); } }
        }
        if (!t) return;
        e.preventDefault();
        var li = t.closest('[data-hs-more]');
        var on = !li.classList.contains('visible');
        li.classList.toggle('visible', on);
        t.setAttribute('aria-expanded', String(on));
      });
    }
    api.all();
  })();
