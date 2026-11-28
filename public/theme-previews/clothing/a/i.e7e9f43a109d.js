
    (function () {
      if ('onpagereveal' in window || !window.sessionStorage) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var root = document.documentElement, KEY = 'materia__leaving';
      try {
        var at = +sessionStorage.getItem(KEY) || 0;
        sessionStorage.removeItem(KEY);
        if (at && Date.now() - at < 4000) {
          root.setAttribute('data-mt-arriving', '');
          setTimeout(function () { root.removeAttribute('data-mt-arriving'); }, 180);
        }
      } catch (e) {}
      var timer = 0;
      function back() { clearTimeout(timer); root.removeAttribute('data-mt-leaving'); }
      /* On the window, as the click finishes: every handler of the page has had it, so a drawer, a quick view or a filter that took it over has cancelled it by now. At once, not later: a page fetched ahead can replace this one within a few milliseconds. */
      addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target.closest && e.target.closest('a[href]');
        if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
        var url;
        try { url = new URL(a.href, location.href); } catch (err) { return; }
        if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
        if (url.pathname === location.pathname && url.search === location.search) return;
        try { sessionStorage.setItem(KEY, String(Date.now())); } catch (err) {}
        root.setAttribute('data-mt-leaving', '');
        /* A link answered with a download, or a page the browser never left, comes back to full. */
        clearTimeout(timer);
        timer = setTimeout(back, 3000);
      });
      addEventListener('pageshow', back);
    })();
  