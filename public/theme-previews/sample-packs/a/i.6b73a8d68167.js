try{(function installPopupHandoff(win) {
  const doc = win.document;
  const w = win;
  if (!doc || w.__slHandoff || !win.Element || typeof win.Element.prototype.animate !== "function") return;
  w.__slHandoff = true;
  const old = () => !!w.MateriaPopups && !((w.MateriaPopups.version ?? 1) >= 2);
  const pick2 = (e) => {
    try {
      const P2 = w.MateriaPopups;
      if (!P2 || !old() || !P2.design) return;
      const d = e.detail;
      const id = d && d.sectionId != null ? String(d.sectionId) : "";
      const cur = P2.current();
      if (!cur || !id || cur === id || !doc.querySelector('[data-popup-id="' + win.CSS.escape(id) + '"]')) return;
      P2.close(cur);
    } catch {
    }
  };
  doc.addEventListener("shopify:section:select", pick2, true);
  doc.addEventListener("shopify:block:select", pick2, true);
  const alphaIn = (c) => {
    const m = String(c || "").match(/rgba?\(([^)]+)\)/);
    if (!m) return 0;
    const n = m[1].split(/[\s,/]+/).filter(Boolean);
    const a = n.length > 3 ? parseFloat(n[3]) * (/%$/.test(n[3]) ? 0.01 : 1) : 1;
    return isFinite(a) ? Math.max(0, Math.min(1, a)) : 0;
  };
  const darkOf = (el) => {
    let clear = 1 - alphaIn(win.getComputedStyle(el).backgroundColor);
    for (const pe of ["::before", "::after"]) {
      const cs = win.getComputedStyle(el, pe);
      if (!cs || cs.content === "none" || cs.content === "normal" || cs.display === "none") continue;
      if (!(parseFloat(cs.width) >= win.innerWidth * 0.9)) continue;
      clear *= 1 - alphaIn(cs.backgroundColor) * (parseFloat(cs.opacity) || 0);
    }
    return 1 - clear;
  };
  const full = (el) => {
    if (win.getComputedStyle(el).position !== "fixed") return false;
    const r = el.getBoundingClientRect();
    return r.width >= win.innerWidth * 0.9 && r.height >= win.innerHeight * 0.85;
  };
  const drawn = (el) => {
    let o = 1;
    for (let e = el; e; e = e.parentElement) o *= parseFloat(win.getComputedStyle(e).opacity) || 0;
    return o;
  };
  const proto = win.Element.prototype;
  const animate = proto.animate;
  const patched = function(keyframes, options) {
    try {
      const k = keyframes;
      if (old() && Array.isArray(k) && k.length === 2 && k[0] && Object.keys(k[0]).length === 1 && Number(k[0].opacity) === 0 && this.closest && this.closest('[data-mp-motion="in"]') && full(this)) {
        const mine = darkOf(this);
        let carry = 0;
        const gone = [];
        for (const root of doc.querySelectorAll('[data-mp-motion="out"]')) {
          for (const el of [root, ...root.querySelectorAll("*")]) {
            if (!full(el)) continue;
            const l = drawn(el) * darkOf(el);
            if (l > 0.01) {
              carry = 1 - (1 - carry) * (1 - l);
              gone.push(el);
            }
          }
        }
        if (carry > 0 && mine > 0) {
          const rest = parseFloat(win.getComputedStyle(this).opacity);
          const to = rest > 0.05 && rest < 0.999 ? rest : Number(k[1].opacity) || 1;
          keyframes = [{ opacity: Math.min(to, carry / mine) }, { opacity: to }];
          for (const el of gone) el.setAttribute("data-sl-noshade", "");
          win.setTimeout(() => {
            for (const el of gone) el.removeAttribute("data-sl-noshade");
          }, 700);
        }
      }
    } catch {
    }
    return animate.call(this, keyframes, options);
  };
  proto.animate = patched;
})(window)}catch(e){}