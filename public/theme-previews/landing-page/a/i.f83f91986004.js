try{(function installAnchorLanding(w) {
  const d = w.document;
  const flag = w;
  if (flag.__slAnchorLanding) return;
  flag.__slAnchorLanding = true;
  const lay = () => d.documentElement.classList.add("sl-laid-out");
  const here = (hash2) => {
    if (hash2.length < 2) return false;
    let id = hash2.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
    }
    return !!(d.getElementById(id) || d.getElementsByName(id).length);
  };
  if (w.location.hash.length > 1) lay();
  const pressed = (e) => {
    if (e.type === "keydown" && e.key !== "Enter") return;
    const t = e.target;
    const a = t && t.closest ? t.closest("a[href*='#']") : null;
    if (!a || !a.href) return;
    let u;
    try {
      u = new URL(a.href, w.location.href);
    } catch {
      return;
    }
    if (u.origin === w.location.origin && u.pathname === w.location.pathname && u.search === w.location.search && here(u.hash)) lay();
  };
  w.addEventListener("pointerdown", pressed, true);
  w.addEventListener("keydown", pressed, true);
  w.addEventListener("click", pressed, true);
  w.addEventListener("hashchange", () => {
    if (here(w.location.hash)) lay();
  });
})(window)}catch(e){}