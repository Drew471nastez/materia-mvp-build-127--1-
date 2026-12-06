/* Materia Themes. Keeps the desktop menu on one line inside the header bar.
   Header > Menu > When links don't fit (data-menu-overflow on the header):
     more   - links that don't fit move into a "More" dropdown at the end
     shrink - the gaps and text get a little smaller first, then "More"
     wrap   - links go on a second row and the bar grows to hold it
   Header > Menu > Search bar on narrow screens (data-search-narrow):
     icon   - the search field turns into the search icon before links move
   Runs from 1025px (below that the menu is the phone drawer), on resize,
   when fonts load and when the header is redrawn in the editor. */
(function () {
  if (window.__materiaMenuFit) return;
  window.__materiaMenuFit = true;
  var DESKTOP = window.matchMedia('(min-width: 1025px)');
  var CHEV = '<svg class="hs-more__chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function items(ul) {
    var out = [];
    for (var i = 0; i < ul.children.length; i++) {
      var li = ul.children[i];
      // Links the desktop menu shows (the phone drawer's extra rows, such as
      // the account and wishlist links, are display: none here).
      if (li.classList.contains('level0') && !li.classList.contains('hs-more') && (li.classList.contains('hs-fit-hide') || li.offsetWidth > 0)) out.push(li);
    }
    return out;
  }

  function fits(ul, header) {
    var list = items(ul).filter(function (li) { return !li.classList.contains('hs-fit-hide'); });
    var more = ul.querySelector(':scope > .hs-more:not([hidden])');
    if (more) list.push(more);
    if (!list.length) return true;
    var top = list[0].offsetTop;
    for (var i = 1; i < list.length; i++) if (Math.abs(list[i].offsetTop - top) > 4) return false;
    if (ul.scrollWidth > ul.clientWidth + 1) return false;
    // The menu column must not run under the icons.
    var actions = header.querySelector('.header__action');
    if (actions) {
      var a = actions.getBoundingClientRect();
      var rtl = getComputedStyle(ul).direction === 'rtl';
      var lo = Infinity, hi = -Infinity;
      list.forEach(function (li) { var r = li.getBoundingClientRect(); if (r.width) { lo = Math.min(lo, r.left); hi = Math.max(hi, r.right); } });
      var logo = header.querySelector('.header__logo');
      var lr = logo ? logo.getBoundingClientRect() : null;
      // Only when the icons sit beside the menu on the same row.
      if (a.width && a.top < (list[0].getBoundingClientRect().bottom) && a.bottom > list[0].getBoundingClientRect().top) {
        if (!rtl && a.left > lo && hi > a.left - 8) return false;
        if (rtl && a.right < hi && lo < a.right + 8) return false;
      }
      if (lr && lr.width && !rtl && lr.right > lo + 1 && lr.left < lo) return false;
      // Logo in the middle (centered designs): no link may run under it.
      if (lr && lr.width) {
        for (var k = 0; k < list.length; k++) {
          var ir = list[k].getBoundingClientRect();
          if (ir.width && ir.right > lr.left + 1 && ir.left < lr.right - 1 && ir.bottom > lr.top && ir.top < lr.bottom) return false;
        }
      }
    }
    return true;
  }

  function rows(ul) {
    var tops = [];
    items(ul).forEach(function (li) { if (!li.classList.contains('hs-fit-hide') && li.offsetWidth) { var t = li.offsetTop; if (!tops.some(function (x) { return Math.abs(x - t) < 5; })) tops.push(t); } });
    var more = ul.querySelector(':scope > .hs-more:not([hidden])');
    if (more && !tops.some(function (x) { return Math.abs(x - more.offsetTop) < 5; })) tops.push(more.offsetTop);
    return tops.length;
  }

  function moreItem(ul, label) {
    var li = ul.querySelector(':scope > .hs-more');
    if (li) return li;
    li = document.createElement('li');
    li.className = 'level0 hs-more';
    li.hidden = true;
    li.innerHTML = '<menu-item class="relative static-1025 flex align-center header-color px-15">' +
      '<button type="button" class="hs-more__btn btn-reset no-underline py-10 relative lh-normal inline-flex min-h-1025-50 z-1 align-center pointer" aria-expanded="false" aria-haspopup="true"><span></span>' + CHEV + '</button>' +
      '</menu-item><ul class="hs-more__list list-unstyled" role="list"></ul>';
    li.querySelector('.hs-more__btn span').textContent = label;
    var btn = li.querySelector('.hs-more__btn');
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      li.classList.toggle('is-open', open);
    });
    li.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && li.classList.contains('is-open')) { btn.setAttribute('aria-expanded', 'false'); li.classList.remove('is-open'); btn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (!li.contains(e.target) && li.classList.contains('is-open')) { btn.setAttribute('aria-expanded', 'false'); li.classList.remove('is-open'); }
    });
    ul.appendChild(li);
    return li;
  }

  function fillMore(li, hidden) {
    var list = li.querySelector('.hs-more__list');
    list.textContent = '';
    hidden.forEach(function (src) {
      var a = src.tagName === 'A' ? src : src.querySelector('menu-item > a, :scope > a');
      if (!a) return;
      var row = document.createElement('li');
      var link = document.createElement('a');
      link.className = 'hs-more__link no-underline';
      link.href = a.getAttribute('href') || '#';
      if (a.target) link.target = a.target;
      if (a.getAttribute('aria-current')) link.setAttribute('aria-current', a.getAttribute('aria-current'));
      link.textContent = (a.querySelector('span') || a).textContent.trim();
      row.appendChild(link);
      // One level of the link's own sub links, so nothing becomes unreachable.
      var subs = src.querySelectorAll('.subchildmenu > li > menu-item > a, .subchildmenu > li > a');
      if (subs.length) {
        var sub = document.createElement('ul');
        sub.className = 'hs-more__sub list-unstyled';
        Array.prototype.forEach.call(subs, function (s) {
          var r = document.createElement('li'); var l = document.createElement('a');
          l.className = 'hs-more__link hs-more__link--sub no-underline';
          l.href = s.getAttribute('href') || '#';
          l.textContent = (s.querySelector('span') || s).textContent.trim();
          r.appendChild(l); sub.appendChild(r);
        });
        row.appendChild(sub);
      }
      list.appendChild(row);
    });
  }

  function reset(header, ul) {
    header.classList.remove('hs-fit-1', 'hs-fit-2', 'hs-search-icon', 'hs-sec-in-more');
    items(ul).forEach(function (li) { li.classList.remove('hs-fit-hide'); });
    var more = ul.querySelector(':scope > .hs-more');
    if (more) { more.hidden = true; more.classList.remove('is-open'); }
  }

  // The search field must not run into the logo (centered logo designs, where the menu sits on
  // its own row): with "Search bar on narrow screens: icon" the field becomes the icon instead.
  function searchClashes(header) {
    var s = header.querySelector('.header_search');
    var logo = header.querySelector('.header__logo');
    if (!s || !logo) return false;
    var sr = s.getBoundingClientRect();
    var lr = logo.getBoundingClientRect();
    var mark = logo.querySelector('a') || logo;
    var mr = mark.getBoundingClientRect();
    if (!sr.width || !lr.width) return false;
    var left = Math.min(lr.left, mr.left), right = Math.max(lr.right, mr.right);
    var sameRow = sr.top < lr.bottom && sr.bottom > lr.top;
    return sameRow && sr.left < right + 12 && sr.right > left - 12;
  }

  function fit(header) {
    fitMenu(header);
    if (DESKTOP.matches && !header.classList.contains('hs-search-icon') &&
        header.getAttribute('data-search-narrow') === 'icon' && header.querySelector('.msb-toggle-mobile') &&
        document.getElementById('search-form') && searchClashes(header)) {
      header.classList.add('hs-search-icon');
    }
  }

  function fitMenu(header) {
    var ul = header.querySelector('.header__menu .navigation.horizontal .horizontal-list');
    if (!ul) return;
    var mode = header.getAttribute('data-menu-overflow') || 'more';
    reset(header, ul);
    var canIcon = header.getAttribute('data-search-narrow') === 'icon' && header.querySelector('.msb-toggle-mobile') && document.getElementById('search-form');
    header.classList.toggle('hs-menu-wrap', mode === 'wrap');
    if (!DESKTOP.matches) return;
    if (mode === 'wrap') {
      // Second row: the search field turns into the icon first, so the menu needs as few rows as it can;
      // it never takes more than two rows: past that the rest goes into "More".
      if (canIcon && !fits(ul, header)) header.classList.add('hs-search-icon');
      if (rows(ul) <= 2) return;
    } else if (fits(ul, header)) return;
    if (canIcon && mode !== 'wrap') {
      header.classList.add('hs-search-icon');
      if (fits(ul, header)) return;
    }
    // Header > Secondary menu: when space runs out, its links join the "More" list instead of crowding the icons.
    var secLinks = Array.prototype.slice.call(header.querySelectorAll('.hs-secondary .hs-secondary__link'));
    if (secLinks.length) header.classList.add('hs-sec-in-more');
    if (mode === 'shrink') {
      header.classList.add('hs-fit-1'); if (fits(ul, header)) return;
      header.classList.remove('hs-fit-1'); header.classList.add('hs-fit-2'); if (fits(ul, header)) return;
    }
    var all = items(ul);
    if (all.length < 2 && !secLinks.length) return;
    var more = moreItem(ul, header.getAttribute('data-more-label') || 'More');
    more.hidden = false;
    var hidden = [];
    var ok = mode === 'wrap' ? function () { return rows(ul) <= 2; } : function () { return fits(ul, header); };
    if (!ok()) {
      for (var i = all.length - 1; i >= 0; i--) {
        all[i].classList.add('hs-fit-hide');
        hidden.unshift(all[i]);
        if (ok()) break;
      }
    }
    fillMore(more, hidden.concat(secLinks));
  }

  var queued = new WeakMap();
  function schedule(header) {
    if (queued.get(header)) return;
    queued.set(header, true);
    requestAnimationFrame(function () { queued.delete(header); fit(header); });
  }

  function watch(header) {
    if (header.__menuFit) { schedule(header); return; }
    header.__menuFit = true;
    if ('ResizeObserver' in window) {
      var last = 0;
      new ResizeObserver(function (entries) {
        var w = Math.round(entries[0].contentRect.width);
        if (w !== last) { last = w; schedule(header); }
      }).observe(header);
    }
    schedule(header);
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll('header.header[data-menu-overflow]'), watch);
  }
  init();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  window.addEventListener('load', init);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(init);
  DESKTOP.addEventListener ? DESKTOP.addEventListener('change', init) : DESKTOP.addListener(init);
  document.addEventListener('shopify:section:load', init);
  document.addEventListener('storelib:section-load', init);
  window.MateriaMenuFit = { refresh: init };
})();
