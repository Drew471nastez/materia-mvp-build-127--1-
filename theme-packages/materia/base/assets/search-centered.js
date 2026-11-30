/* Materia Themes. Search type "Centered popup" (Theme settings > Search).
   Opening, closing, Esc, backdrop click, focus and scroll lock are handled by
   BlsSearchShopify in theme.js; this file fills the panel:
   - empty field: Recently viewed (the theme's materia__recently-viewed-products
     list of product ids) and Products (the collection chosen in settings),
   - typing: predictive results from /search/suggest (debounced 200ms).
   All cards are rendered by sections/search-centered-results.liquid. */
(function () {
  if (window.__searchCentered) return;
  window.__searchCentered = true;
  var KEY = "materia__recently-viewed-products";

  function boot() {
    var root = document.querySelector("#search-form [data-search-centered]");
    if (!root) return;
    var panel = document.getElementById("search-form");
    var input = root.querySelector('input[type="search"]');
    var body = root.querySelector(".search-centered__body");
    var empty = root.querySelector("[data-sc-empty]");
    var results = root.querySelector("[data-sc-results]");
    var recent = root.querySelector("[data-sc-recent]");
    var recentGrid = root.querySelector("[data-sc-recent-grid]");
    var featuredGrid = root.querySelector("[data-sc-featured-grid]");
    var featuredBlock = root.querySelector("[data-sc-featured]");
    var section = root.dataset.section;
    var limit = parseInt(root.dataset.limit, 10) || 8;
    var cache = new Map();
    var featuredLoaded = false;
    var recentKey = null;
    var controller = null;
    var timer = 0;

    function sectionHTML(text) {
      var doc = new DOMParser().parseFromString(text, "text/html");
      var el = doc.getElementById("shopify-section-" + section);
      return el ? el.innerHTML : "";
    }
    function get(url, signal) {
      return fetch(url, signal ? { signal: signal } : undefined).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      }).then(sectionHTML);
    }
    function readRecent() {
      try {
        var list = JSON.parse(localStorage.getItem(KEY) || "[]");
        return Array.isArray(list) ? list.map(String).filter(function (x) { return /^\d+$/.test(x); }) : [];
      } catch (e) { return []; }
    }

    function loadFeatured() {
      if (featuredLoaded) return;
      featuredLoaded = true;
      var url = (root.dataset.rootUrl || "/").replace(/\/?$/, "/") + "?section_id=" + section;
      get(url).then(function (html) {
        featuredGrid.innerHTML = html;
        if (!featuredGrid.querySelector(".sc-card")) featuredBlock.hidden = true;
        if (results.hidden) refreshList();
      }).catch(function () { featuredLoaded = false; });
    }

    function loadRecent() {
      if (!recent) return;
      var ids = readRecent().slice(0, limit);
      var key = ids.join(",");
      if (key === recentKey) return;
      recentKey = key;
      if (!ids.length) { recent.hidden = true; recentGrid.innerHTML = ""; return; }
      var q = ids.map(function (id) { return "id:" + id; }).join(" OR ");
      var url = root.dataset.searchUrl + "?q=" + encodeURIComponent(q) + "&type=product&section_id=" + section;
      get(url).then(function (html) {
        if (recentKey !== key) return;
        recentGrid.innerHTML = html;
        var grid = recentGrid.querySelector(".sc-grid");
        if (grid) {
          // Search returns them by relevance: put them back in viewed order.
          ids.forEach(function (id) {
            var card = grid.querySelector('[data-product-id="' + id + '"]');
            if (card) grid.appendChild(card);
          });
        }
        recent.hidden = !recentGrid.querySelector(".sc-card");
        if (results.hidden) refreshList();
      }).catch(function () { recentKey = null; });
    }

    // Loading: a spinner in the field (root.is-loading) and the body keeps
    // its height until the new results are in, so nothing jumps meanwhile.
    function setLoading(on) {
      root.classList.toggle("is-loading", on);
      body.classList.toggle("is-loading", on);
      if (on) { if (!body.style.minHeight) body.style.minHeight = body.offsetHeight + "px"; }
      else body.style.minHeight = "";
    }
    function showEmpty() {
      if (controller) controller.abort();
      controller = null;
      setLoading(false);
      results.hidden = true;
      results.innerHTML = "";
      empty.hidden = false;
      refreshList();
    }
    function showResults(html) {
      results.innerHTML = html;
      results.hidden = false;
      empty.hidden = true;
      setLoading(false);
      refreshList();
    }

    function search() {
      var term = input.value.trim();
      if (!term) { showEmpty(); return; }
      var key = term.replace(/\s+/g, " ").toLowerCase();
      if (cache.has(key)) { if (controller) controller.abort(); showResults(cache.get(key)); return; }
      if (controller) controller.abort();
      controller = typeof AbortController === "function" ? new AbortController() : null;
      var mine = controller;
      setLoading(true);
      var url = root.dataset.suggestUrl + "?q=" + encodeURIComponent(term) +
        "&resources[type]=" + (root.dataset.searchAll === "true" ? "product,collection,article,page,query" : "product,collection,page,query") +
        "&resources[limit]=" + limit + "&resources[limit_scope]=each" +
        "&resources[options][prefix]=last&resources[options][unavailable_products]=last" +
        "&section_id=" + section;
      get(url, mine && mine.signal).then(function (html) {
        if (mine !== controller) return;
        controller = null;
        cache.set(key, html);
        if (cache.size > 30) cache.delete(cache.keys().next().value);
        if (input.value.trim().replace(/\s+/g, " ").toLowerCase() !== key) return;
        showResults(html);
      }).catch(function (e) {
        if (e && e.name === "AbortError") return;
        setLoading(false);
      });
    }

    input.addEventListener("input", function () {
      clearTimeout(timer);
      if (!input.value.trim()) { showEmpty(); return; }
      timer = setTimeout(search, 200);
    });

    // Keyboard (combobox pattern, like the popup and drawer search types): the
    // field keeps focus; the arrows move a highlight through the results
    // (aria-activedescendant on the field points at it, wrapping at both ends),
    // Enter opens the highlighted result (or submits the search when nothing is
    // highlighted), typing or new results clear it. Esc closes the panel
    // (BlsSearchShopify, theme.js). Options are numbered as they are drawn, so
    // every result has an id, product cards included.
    var listbox = body;
    var renders = 0;
    var OPTION = "a.sc-link, a.sc-card, a.sc-chip, a.sc-view-all";
    function visible(el) { return el.offsetParent !== null; }
    function options() {
      var scope = results.hidden ? empty : results;
      var list = [].slice.call(scope.querySelectorAll(OPTION)).filter(visible);
      list.forEach(function (el, i) {
        if (el.getAttribute("role") !== "option") {
          el.setAttribute("role", "option");
          el.setAttribute("aria-selected", "false");
        }
        if (!el.id) el.id = "sc-opt-" + renders + "-" + i;
      });
      return list;
    }
    function groups() {
      [].slice.call(body.querySelectorAll(".sc-list, .sc-grid, .sc-chips")).forEach(function (g) {
        if (g.getAttribute("role") === "group") return;
        g.setAttribute("role", "group");
        var block = g.closest(".sc-links__group, .sc-block");
        var h = block && block.querySelector(".sc-heading");
        if (h && h.textContent.trim()) g.setAttribute("aria-label", h.textContent.trim());
      });
    }
    function clearActive() {
      var on = body.querySelectorAll('[role="option"][aria-selected="true"]');
      for (var i = 0; i < on.length; i++) on[i].setAttribute("aria-selected", "false");
      input.removeAttribute("aria-activedescendant");
    }
    function refreshList() {
      renders++;
      clearActive();
      groups();
      var list = options();
      input.setAttribute("aria-expanded", panel.classList.contains("open") && list.length ? "true" : "false");
    }
    listbox.setAttribute("role", "listbox");
    listbox.setAttribute("aria-label", input.getAttribute("placeholder") || (window.mtUiStrings||{}).search || "Search");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", listbox.id);
    input.setAttribute("aria-expanded", "false");

    input.addEventListener("keydown", function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        var list = options();
        if (!list.length) return;
        e.preventDefault();
        var current = -1;
        for (var i = 0; i < list.length; i++) if (list[i].getAttribute("aria-selected") === "true") { current = i; break; }
        var next = current < 0 ? (e.key === "ArrowDown" ? 0 : list.length - 1)
          : (current + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
        if (current > -1) list[current].setAttribute("aria-selected", "false");
        list[next].setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", list[next].id);
        input.setAttribute("aria-expanded", "true");
        list[next].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        var picked = body.querySelector('[role="option"][aria-selected="true"]');
        if (picked && visible(picked)) {
          e.preventDefault();
          if (picked.hasAttribute("data-sc-term")) { clearActive(); picked.click(); return; }
          picked.click();
        }
      }
    });
    // A popular-search chip runs the search in place; anything else typed clears the highlight.
    input.addEventListener("input", clearActive);

    root.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-sc-term]");
      if (chip) {
        e.preventDefault();
        input.value = chip.getAttribute("data-sc-term");
        input.focus({ preventScroll: true });
        clearTimeout(timer);
        search();
        return;
      }
      if (!e.target.closest("[data-sc-clear]")) return;
      e.preventDefault();
      try { localStorage.removeItem(KEY); } catch (err) {}
      recentKey = "";
      recentGrid.innerHTML = "";
      recent.hidden = true;
      input.focus({ preventScroll: true });
    });

    function onOpen() {
      refreshList();
      loadFeatured();
      loadRecent();
      if (input.value.trim() && results.hidden) search();
    }
    new MutationObserver(function () {
      if (panel.classList.contains("open")) onOpen();
      else { clearActive(); input.setAttribute("aria-expanded", "false"); }
    }).observe(panel, { attributes: true, attributeFilter: ["class"] });
    if (panel.classList.contains("open")) onOpen();
    // Warm the empty state when the shopper heads for search (pointer over or focus on a search
    // button), so it is ready on open without fetching and parsing it during page load.
    var warmed = false;
    function warm(e) {
      if (warmed || !(e.target && e.target.closest && e.target.closest(".top-search-toggle, [data-search-open], a[href*='/search']"))) return;
      warmed = true;
      document.removeEventListener("pointerover", warm, true);
      document.removeEventListener("focusin", warm, true);
      loadFeatured();
      loadRecent();
    }
    document.addEventListener("pointerover", warm, true);
    document.addEventListener("focusin", warm, true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
