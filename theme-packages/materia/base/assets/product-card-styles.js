/* Materia Themes. Card videos (Theme settings > Product cards > Play the product video on the card):
   a card's video plays only while the card is on screen and stops when it leaves; visitors who ask
   for reduced motion or data saving keep the cover picture. Runs once however many cards link it. */
(function () {
  if (window.MateriaCardVideo) return;
  var SELECTOR = '.product-item video.lazy-video-item, .product-item video.first-image';
  var calm = function () {
    var c = navigator.connection || {};
    return (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || c.saveData === true;
  };
  var hold = function (video) {
    // Cover picture only: nothing is fetched and nothing moves.
    video.removeAttribute('autoplay'); video.autoplay = false; video.preload = 'none';
    video.setAttribute('data-pc-video', 'idle');
    try { video.pause(); } catch (e) {}
  };
  var play = function (video) {
    if (!video.getAttribute('src') && video.dataset.src) { video.src = video.dataset.src; }
    video.muted = true;
    var p = video.play(); if (p && p.catch) p.catch(function () {});
    video.setAttribute('data-pc-video', 'playing');
  };
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var video = entry.target;
      if (calm()) return hold(video);
      if (entry.isIntersecting) play(video);
      else { try { video.pause(); } catch (e) {} video.setAttribute('data-pc-video', 'idle'); }
    });
  }, { rootMargin: '100px 0px', threshold: 0.15 }) : null;
  var seen = new WeakSet();
  var watch = function (root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll(SELECTOR);
    for (var i = 0; i < list.length; i++) {
      var video = list[i]; if (seen.has(video)) continue; seen.add(video);
      if (calm() || !io) { if (calm()) hold(video); continue; }
      // The observer decides when it starts, so a page of cards does not start every video at once.
      video.removeAttribute('autoplay'); video.autoplay = false;
      io.observe(video);
    }
  };
  window.MateriaCardVideo = { watch: watch };
  var start = function () {
    watch(document);
    if ('MutationObserver' in window) {
      var frame = 0, added = [];
      new MutationObserver(function (records) {
        for (var r = 0; r < records.length; r++) for (var n = 0; n < records[r].addedNodes.length; n++) {
          var node = records[r].addedNodes[n]; if (node.nodeType === 1 && (node.tagName === 'VIDEO' || node.getElementsByTagName('video').length)) added.push(node);
        }
        if (added.length && !frame) frame = requestAnimationFrame(function () { frame = 0; var l = added; added = []; l.forEach(function (n) { watch(n.tagName === 'VIDEO' ? n.parentNode : n); }); });
      }).observe(document.body, { childList: true, subtree: true });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
