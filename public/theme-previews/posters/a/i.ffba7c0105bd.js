
    (function () {
      var root = document.documentElement, shows = 0;
      addEventListener('pagereveal', function (e) {
        var t = e.viewTransition, first = !shows++;
        if (!t || !first) return;
        root.setAttribute('data-mt-wait-pictures', '');
        var done = false;
        function go() { if (done) return; done = true; root.removeAttribute('data-mt-wait-pictures'); }
        setTimeout(go, 900);
        t.finished.then(go, go);
        ['pointerdown', 'keydown'].forEach(function (n) { document.addEventListener(n, go, { once: true, capture: true }); });
        function wait() {
          if (done) return;
          if (!window.IntersectionObserver) return go();
          var list = document.images, coming = [];
          for (var i = 0; i < list.length && coming.length < 40; i++) {
            if (!(list[i].complete && list[i].naturalWidth > 0)) coming.push(list[i]);
          }
          if (!coming.length) return go();
          var left = 0;
          function one() { if (--left <= 0) requestAnimationFrame(go); }
          var seen = new IntersectionObserver(function (entries) {
            seen.disconnect();
            entries.forEach(function (en) {
              var img = en.target;
              if (!en.isIntersecting || (img.complete && img.naturalWidth > 0)) return;
              left++;
              img.addEventListener('load', one, { once: true });
              img.addEventListener('error', one, { once: true });
            });
            if (!left) go();
          });
          coming.forEach(function (img) { seen.observe(img); });
          setTimeout(go, 450);
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(wait, 0); }, { once: true });
        else wait();
      });
    })();
  