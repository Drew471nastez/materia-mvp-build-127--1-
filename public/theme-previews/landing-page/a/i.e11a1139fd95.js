try{(function installMenuPress(w) {
  const d = w.document;
  const flag = w;
  if (flag.__slMenuPress) return;
  flag.__slMenuPress = true;
  const ITEM = ".navigation.horizontal:not(.mobile) li.menu-parent";
  const phone = w.matchMedia("(max-width: 1024.98px)");
  const api = () => {
    try {
      return BlsMainMenuSlTheme ?? null;
    } catch {
      return null;
    }
  };
  const hasList = (li) => !!li.querySelector(".submenu, .sub-children-menu, .mega-menu-content, [class*='submenu']");
  const close = (li) => {
    const m = api();
    if (m && m.menuExit) m.menuExit(li);
    else li.classList.remove("visible");
    li.isActive = false;
    li.__slPressed = false;
  };
  const open = (li) => {
    d.querySelectorAll(`${ITEM}.visible`).forEach((other) => {
      if (other !== li) close(other);
    });
    const m = api();
    if (m && m.menuEnter) m.menuEnter(li);
    else li.classList.add("visible");
    li.isActive = true;
    li.__slPressed = true;
    const link = li.querySelector(":scope > menu-item > a");
    if (link) link.setAttribute("aria-expanded", "true");
  };
  d.addEventListener(
    "click",
    (e) => {
      if (phone.matches || flag.SlTheme && flag.SlTheme.designMode) return;
      const t = e.target;
      if (!t || !t.closest) return;
      const link = t.closest(`${ITEM} > menu-item > a`);
      const li = link ? link.closest(ITEM) : null;
      if (link && li && hasList(li)) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const href2 = (link.getAttribute("href") || "").trim();
        const nowhere = !href2 || href2 === "#" || /^javascript:/i.test(href2) || link.classList.contains("redirect-to-link");
        if (!li.classList.contains("visible")) {
          e.preventDefault();
          open(li);
          return;
        }
        if (nowhere) {
          e.preventDefault();
          if (li.__slPressed) close(li);
        }
        return;
      }
      d.querySelectorAll(`${ITEM}.visible`).forEach((o) => {
        if (o.__slPressed && !o.contains(t)) close(o);
      });
    },
    true
  );
})(window)}catch(e){}