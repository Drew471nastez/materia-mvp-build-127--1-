/* google-map: moved from sections/google-map.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
  (function () {
    var el = document.querySelector('#shopify-section-' + __sid + ' [data-gmx-map]');
    if (!el || el._gmx) return; el._gmx = true;
    // Two quiet palettes; "standard" never reaches this script.
    var STYLES = {
      silver: [
        { elementType: 'geometry', stylers: [{ color: '#f2f2f0' }] }, { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
        { elementType: 'labels.text.fill', stylers: [{ color: '#5f6062' }] }, { elementType: 'labels.text.stroke', stylers: [{ color: '#f7f7f5' }] },
        { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] }, { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#e3e3e0' }] },
        { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfd6da' }] }, { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#e9e9e6' }] },
        { featureType: 'transit', stylers: [{ visibility: 'off' }] }
      ],
      dark: [
        { elementType: 'geometry', stylers: [{ color: '#1c1e21' }] }, { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
        { elementType: 'labels.text.fill', stylers: [{ color: '#8d9197' }] }, { elementType: 'labels.text.stroke', stylers: [{ color: '#1c1e21' }] },
        { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b2e33' }] }, { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3e45' }] },
        { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f1114' }] }, { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#22252a' }] },
        { featureType: 'transit', stylers: [{ visibility: 'off' }] }
      ]
    };
    var fallback = function () {
      var f = document.createElement('iframe'); f.className = 'gmx__frame'; f.loading = 'lazy'; f.title = el.dataset.address; f.setAttribute('allowfullscreen', '');
      f.src = 'https://www.google.com/maps?q=' + encodeURIComponent(el.dataset.address) + '&z=' + el.dataset.zoom + '&output=embed'; el.replaceWith(f);
    };
    var draw = function () {
      try {
        new google.maps.Geocoder().geocode({ address: el.dataset.address }, function (res, status) {
          if (status !== 'OK' || !res || !res[0]) return fallback();
          var at = res[0].geometry.location;
          var map = new google.maps.Map(el, { center: at, zoom: Number(el.dataset.zoom) || 14, styles: STYLES[el.dataset.style] || null, disableDefaultUI: true, zoomControl: true, clickableIcons: false });
          new google.maps.Marker({ map: map, position: at, title: el.dataset.address });
        });
      } catch (e) { fallback(); }
    };
    var load = function () {
      if (window.google && google.maps && google.maps.Map) return draw();
      window.__mtMapQueue = window.__mtMapQueue || [];
      window.__mtMapQueue.push(draw);
      if (window.__mtMapLoading) return; window.__mtMapLoading = true;
      window.__mtMapReady = function () { (window.__mtMapQueue || []).splice(0).forEach(function (fn) { fn(); }); };
      window.gm_authFailure = function () { document.querySelectorAll('[data-gmx-map]').forEach(function (n) { n.dispatchEvent(new Event('gmx:fail')); }); };
      var sc = document.createElement('script'); sc.async = true; sc.onerror = fallback;
      sc.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(el.dataset.key) + '&callback=__mtMapReady&loading=async';
      document.head.appendChild(sc);
    };
    el.addEventListener('gmx:fail', fallback);
    // The map script is only asked for once the map is near the screen.
    if (!('IntersectionObserver' in window)) return load();
    var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); load(); } }, { rootMargin: '300px 0px' });
    io.observe(el);
  })();
})();
