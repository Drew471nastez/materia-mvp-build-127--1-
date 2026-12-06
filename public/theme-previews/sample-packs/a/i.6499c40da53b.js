
      (function () {
        var S = [
          "/theme-previews/_base/a/hero-pro-scrolling.4409d972da7a.js",
          "/theme-previews/_base/a/hero-product-two.fb9f9087e55b.js",
          "/theme-previews/_base/a/hero-product-one.eeb25630e984.js",
          "/theme-previews/_base/a/hero-product-three.16e520389171.js",
          "/theme-previews/_base/a/marketing-sections.678610ef4695.js",
          "/theme-previews/_base/a/before-after-controls.62e4d27f2262.js",
          "/theme-previews/_base/a/media-live-before-after.db4842e0ff40.js",
          "/theme-previews/_base/a/media-live-galleries-a.fb88886b4db3.js",
          "/theme-previews/_base/a/media-live-galleries-b.ba8d4e1a1dec.js",
          "/theme-previews/_base/a/media-live-image-video.a52844285b33.js",
          "/theme-previews/_base/a/media-live-benefits.b7ee8a1a93a5.js",
          "/theme-previews/_base/a/media-live-stats-reels.5de1aea3752a.js",
          "/theme-previews/_base/a/live-products-a.01bcc92cb2fb.js",
          "/theme-previews/_base/a/live-products-b.d8f9a0d11541.js",
          "/theme-previews/_base/a/live-products-c.969c5dfbfaa9.js",
          "/theme-previews/_base/a/live-products-d.77ea23610472.js",
          "/theme-previews/_base/a/live-features-a.c9ff0bba8e4d.js",
          "/theme-previews/_base/a/live-features-b.b8505ebaa7ac.js",
          "/theme-previews/_base/a/live-features-c.701ebc01b8c1.js",
          "/theme-previews/_base/a/live-features-d.688aa94a1ba9.js",
          "/theme-previews/_base/a/live-collections.00d67c30b45d.js",
          "/theme-previews/_base/a/live-testimonials.ad504c1168fb.js",
          "/theme-previews/_base/a/live-faq.74e59297e09e.js",
          "/theme-previews/_base/a/live-logos.2fb9c8f59566.js",
          "/theme-previews/_base/a/live-countdown.0c00e6f7a83c.js",
          "/theme-previews/_base/a/live-announcements.1eb34a8a9c73.js",
          "/theme-previews/_base/a/live-social-dividers.bc4397843a77.js",
          "/theme-previews/_base/a/live-popups-code.c8ed9dd98810.js",
          "/theme-previews/_base/a/live-page-popups.1af13eb56c2f.js",
          "/theme-previews/_base/a/live-product-extras.eb1ef454913f.js",
          "/theme-previews/_base/a/live-header.8b5f80959f1d.js",
          "/theme-previews/_base/a/live-blog-slideshow.1df6bb4c43cb.js",
          "/theme-previews/_base/a/live-cart-search.99d3179c4dd2.js",
          "/theme-previews/_base/a/hero-benefits.58362642f16b.js",
          "/theme-previews/_base/a/scroll-text-reveal.5b1d17f86c7a.js",
          "/theme-previews/_base/a/text-section-controls.6ef4f089bfae.js",
          "/theme-previews/_base/a/live-text.9138a1dee9b2.js",
          "/theme-previews/_base/a/testimonial-quote.537cc94ecc89.js",
          "/theme-previews/_base/a/announcement-pro-4.55984d7c5cfc.js",
          "/theme-previews/_base/a/announcement-three-colors.dc351a0da9b4.js",
          "/theme-previews/_base/a/live-r7-collections.493dbbec3a93.js",
          "/theme-previews/_base/a/live-r7-faq.22c61453f6c9.js",
          "/theme-previews/_base/a/live-r7-text.e581a8267cbb.js",
          "/theme-previews/_base/a/live-r7-media.d4a8c52bad0e.js",
          "/theme-previews/_base/a/live-r7-features.a9729fa12112.js",
          "/theme-previews/_base/a/live-r7-products.8d1276e7c5ba.js",
          "/theme-previews/_base/a/live-r7-testimonials.d281fc630732.js",
          "/theme-previews/_base/a/live-r7-hero.3c8f20db4bb8.js",
          "/theme-previews/_base/a/live-r7-trust.aca1214e1b93.js",
          "/theme-previews/_base/a/live-r7-connect.e9b5b4145e05.js",
          "/theme-previews/_base/a/live-r7-promo.a2c4979889b7.js",
          "/theme-previews/_base/a/live-r7-stories.b6e1e4713069.js",
          "/theme-previews/_base/a/live-r7-extras.36b293e5c86a.js"
        ];
        var editor = false || !!(window.SlTheme && window.SlTheme.designMode);
        if (!editor) return;
        var ready = null, finished = false;
        function loadAll() {
          if (ready) return ready;
          ready = Promise.all(S.map(function (src) {
            return new Promise(function (done) {
              var el = document.createElement('script');
              el.src = src; el.async = false;
              el.onload = el.onerror = done;
              document.head.appendChild(el);
            });
          })).then(function () { finished = true; });
          return ready;
        }
        var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 600); };
        if (document.readyState === 'complete') idle(loadAll, { timeout: 1500 });
        else window.addEventListener('load', function () { idle(loadAll, { timeout: 1500 }); }, { once: true });
        document.addEventListener('shopify:section:load', function (e) {
          if (finished) return;
          var section = e.target;
          loadAll().then(function () {
            if (section && section.isConnected) section.dispatchEvent(new CustomEvent('storelib:section-load', { bubbles: true, detail: e.detail }));
          });
        });
      })();
    