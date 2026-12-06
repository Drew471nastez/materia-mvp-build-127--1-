try{(function installRailBrief(win) {
  var ce = win.customElements;
  if (!ce || typeof ce.whenDefined !== "function") return;
  ce.whenDefined("boutique-rail").then(function() {
    var C2 = ce.get("boutique-rail");
    if (!C2 || C2.prototype.__slBrief || typeof C2.prototype.hot !== "function") return;
    var hot = C2.prototype.hot;
    C2.prototype.__slBrief = true;
    C2.prototype.hot = function(li, vx) {
      if (this.getAttribute("data-turn") === "2") return hot.call(this, li, vx);
      var was = this._hot;
      var item = li;
      if (was && was !== li) {
        var turn = parseFloat(win.getComputedStyle(this).getPropertyValue("--turn")) || 550;
        if (win.performance.now() - (was._hotAt || 0) < turn * 0.42) {
          var w = was;
          w.classList.add("is-brief");
          win.clearTimeout(w._brief);
          w._brief = win.setTimeout(function() {
            w.classList.remove("is-brief");
          }, turn);
        }
      }
      if (item && item !== was) {
        win.clearTimeout(item._brief);
        item.classList.remove("is-brief");
        item._hotAt = win.performance.now();
      }
      return hot.call(this, li, vx);
    };
  }, function() {
  });
})(window)}catch(e){}