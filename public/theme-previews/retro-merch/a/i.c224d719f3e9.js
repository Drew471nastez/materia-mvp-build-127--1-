try{(function installShopRows(doc, win) {
  var w = win;
  if (w.__slShopRows) return;
  w.__slShopRows = true;
  var RV = '[data-r7k-root="recently-viewed"],[data-section-type="recently-viewed"]:not(.shopify-section),recently-viewed-products,.recently-viewed';
  var REL = 'product-recommendations,[data-section-type="related-products"],.sec__related-product,[data-section-type*="recommendation"]';
  var LOADING = '[class*="skeleton"],.r7rv__ghost,[aria-busy="true"]';
  var root = doc.documentElement;
  var held = true;
  var pathHandle = function(href2) {
    if (!href2) return "";
    try {
      var m = new URL(href2, doc.baseURI).pathname.match(/\/products\/([^/?#]+)/);
      return m ? decodeURIComponent(m[1]).toLowerCase() : "";
    } catch {
      return "";
    }
  };
  var current = pathHandle(doc.location ? doc.location.href : "");
  try {
    var css = doc.createElement("style");
    css.setAttribute("data-sl-shop-rows", "");
    css.textContent = "html.sl-rows-hold :is(" + RV + "){display:none!important}html.sl-rows-hold .shopify-section:has(>:is(" + RV + ")){display:none!important}";
    (doc.head || root).appendChild(css);
    root.classList.add("sl-rows-hold");
  } catch {
    return;
  }
  var relatedSettled = function() {
    var rel = doc.querySelectorAll(REL);
    for (var i = 0; i < rel.length; i++) {
      var r = rel[i];
      if (r.closest(RV)) continue;
      var box = r.getBoundingClientRect();
      var gone = box.width === 0 && box.height === 0;
      if (!gone && r.querySelector(LOADING) && !r.querySelector('a[href*="/products/"]')) return false;
    }
    return true;
  };
  var shownElsewhere = function() {
    var out = {};
    if (current) out[current] = true;
    var rel = doc.querySelectorAll(REL);
    for (var i = 0; i < rel.length; i++) {
      if (rel[i].closest(RV)) continue;
      var box = rel[i].getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      var links = rel[i].querySelectorAll('a[href*="/products/"]');
      for (var j = 0; j < links.length; j++) {
        var h = pathHandle(links[j].getAttribute("href"));
        if (h) out[h] = true;
      }
    }
    return out;
  };
  var cardOf = function(link, track) {
    var at = link;
    while (at && at.parentElement !== track) at = at.parentElement;
    return at;
  };
  var tidy = function() {
    if (held) return;
    var skip = shownElsewhere();
    var rows = doc.querySelectorAll(RV);
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var links = row.querySelectorAll('a[href*="/products/"]');
      for (var j = 0; j < links.length; j++) {
        var h = pathHandle(links[j].getAttribute("href"));
        if (!h || !skip[h]) continue;
        var track = links[j].closest("ul,ol,[data-r7k-track],.swiper-wrapper,[class*=grid],[class*=track]") || links[j].parentElement;
        var card3 = track ? cardOf(links[j], track) : null;
        if (card3 && card3.parentNode) card3.parentNode.removeChild(card3);
      }
      var busy = row.querySelector(LOADING);
      var left = row.querySelector('a[href*="/products/"]');
      var section = row.closest(".shopify-section");
      if (!left && !busy) {
        if (!row.hidden) row.hidden = true;
        if (section && section.style.display !== "none") {
          section.style.display = "none";
          section.setAttribute("data-sl-rows-hid", "");
        }
      } else if (left && section && section.hasAttribute("data-sl-rows-hid")) {
        section.removeAttribute("data-sl-rows-hid");
        section.style.display = "";
      }
    }
  };
  var release = function() {
    if (!held) return;
    held = false;
    tidy();
    root.classList.remove("sl-rows-hold");
  };
  var check = function() {
    if (held && relatedSettled()) release();
    else tidy();
  };
  var watch = function() {
    if (!doc.querySelector(RV)) {
      release();
      return;
    }
    check();
    if (typeof MutationObserver === "function") {
      var queued = false;
      new MutationObserver(function() {
        if (queued) return;
        queued = true;
        (win.requestAnimationFrame || win.setTimeout)(function() {
          queued = false;
          check();
        });
      }).observe(doc.body || root, { childList: true, subtree: true });
    }
    win.setTimeout(release, 4e3);
  };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", watch);
  else watch();
})(document,window)}catch(e){}