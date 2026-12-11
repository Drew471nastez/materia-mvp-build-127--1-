/**
 * Round 89: one measurement of a drawn page for the visual sweeps
 * (check-onepage-long-r89.mjs and the others). Run in the page with
 * page.evaluate(visualMeasure). It reads text by its glyphs (a Range over
 * each text node), not by its element's box, so a word that runs out of a
 * box the box does not grow for is seen.
 *
 *   sideways  how far the page scrolls sideways
 *   offscreen text whose glyphs reach past the screen's edge and that no box
 *             clips (the visitor sees it cut by the glass)
 *   cut       text a box with overflow hidden cuts off with no ellipsis
 *   contrast  text whose colour against the colour behind it is under
 *             WCAG's 4.5 (3 for 24px, or 18.66px bold)
 */
export function visualMeasure() {
  const W = document.documentElement.clientWidth
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : ""}`
  const hidden = (el) => {
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a)
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return true
      if (a.hasAttribute("aria-hidden") && a.getAttribute("aria-hidden") === "true" && a.getBoundingClientRect().width === 0) return true
    }
    return false
  }
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number)
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 })
  /* The colour behind an element: its own and its ancestors' fills, null when a picture or gradient is in the way. */
  const behind = (el) => {
    const layers = []
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a)
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null
      if (cs.backdropFilter && cs.backdropFilter !== "none") return null
      const c = parse(cs.backgroundColor)
      if (c && c.a > 0) {
        layers.push(c)
        if (c.a >= 1) break
      }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 }
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base)
    return base
  }
  const offscreen = []
  const cut = []
  const contrast = []
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let n
  const seenEl = new Set()
  while ((n = tw.nextNode())) {
    if (!n.textContent.trim()) continue
    const el = n.parentElement
    if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName)) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
    if (!rects.length) continue
    if (hidden(el)) continue
    const left = Math.min(...rects.map((r) => r.left))
    const right = Math.max(...rects.map((r) => r.right))
    const top = Math.min(...rects.map((r) => r.top))
    const bottom = Math.max(...rects.map((r) => r.bottom))
    /* The first box up the tree that clips it sideways, and whether it says so with an ellipsis or a clamp. */
    let clip = null
    let marked = false
    let scrolls = false
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a)
      if (cs.textOverflow === "ellipsis" || (cs.webkitLineClamp && cs.webkitLineClamp !== "none")) marked = true
      if (/(auto|scroll)/.test(cs.overflowX)) { scrolls = true; break }
      if (/(hidden|clip)/.test(cs.overflowX) || /(hidden|clip)/.test(cs.overflow)) {
        clip = a
        break
      }
      if (cs.position === "fixed") break
    }
    const text = n.textContent.trim().slice(0, 40)
    if (scrolls) continue
    if (clip) {
      const cr = clip.getBoundingClientRect()
      if (cr.width < 3 || cr.height < 3) continue
      if (!marked && (right > cr.right + 1.5 || left < cr.left - 1.5)) cut.push({ text, el: name(el), by: name(clip), over: Math.round(Math.max(right - cr.right, cr.left - left)) })
      if (cr.right > W + 1 && right > W + 1) offscreen.push({ text, el: name(el), right: Math.round(right), W })
    } else if (right > W + 1 || left < -1) {
      offscreen.push({ text, el: name(el), left: Math.round(left), right: Math.round(right), W })
    }
    if (!seenEl.has(el) && bottom - top > 0) {
      seenEl.add(el)
      const cs = getComputedStyle(el)
      const fg = parse(cs.color)
      const bg = behind(el)
      if (fg && bg && fg.a > 0.05 && cs.webkitTextFillColor !== "rgba(0, 0, 0, 0)") {
        const f = over(fg, bg)
        const L1 = lum(f)
        const L2 = lum(bg)
        const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
        const size = parseFloat(cs.fontSize)
        const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700)
        const disabled = el.closest("[disabled],[aria-disabled=true]")
        if (!disabled && ratio < (large ? 3 : 4.5)) contrast.push({ text, el: name(el), ratio: Math.round(ratio * 100) / 100, color: cs.color, bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`, size })
      }
    }
  }
  return { scrollW: document.documentElement.scrollWidth, W, sideways: document.documentElement.scrollWidth - W, offscreen, cut, contrast }
}
