/**
 * What scripts/check-blocks-r74.mjs and scripts/check-blocks-r75.mjs measure
 * about one section in the page (run in the page by page.evaluate): see the
 * list of kinds at the top of check-blocks-r74.mjs.
 */
/* In the page: everything measured about one section. */
export function measure(sid) {
  const sec = document.getElementById(`shopify-section-${sid}`) || document.querySelector(`[data-p2b="${sid}"]`)
  if (!sec) return { missing: true }
  const vw = document.documentElement.clientWidth
  const sr = sec.getBoundingClientRect()
  const out = []
  const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity !== 0 }
  const where = (el) => {
    const b = el.closest("[data-block-id]")
    const cls = (el.getAttribute("class") || "").trim().split(/\s+/).slice(0, 2).join(".")
    return `${b ? b.getAttribute("data-block-id").replace(/^r74_/, "").replace(/_\d+$/, "") : "-"} ${el.tagName.toLowerCase()}${cls ? "." + cls : ""}`
  }
  /* Hidden away: inside a closed popup, drawer or modal, or a template. */
  const away = (el) => { for (let n = el; n && n !== sec; n = n.parentElement) { if (n.tagName === "DIALOG" && !n.open) return true; const cs = getComputedStyle(n); if (cs.display === "none" || cs.visibility === "hidden") return true } return false }
  const clipped = (el) => { for (let n = el.parentElement; n && n !== sec.parentElement; n = n.parentElement) { const cs = getComputedStyle(n); if (/(hidden|auto|scroll|clip)/.test(cs.overflowX) || cs.position === "fixed") return true } return false }
  /* A size a stylesheet gives the svg itself (a progress ring drawn at its ring's size is meant): a blown-up icon is one no rule sizes, its stylesheet missing or never written. */
  const sizedByRule = (el) => {
    if (el.getAttribute("width") || el.getAttribute("height") || el.style.width || el.style.height) return true
    const walk = (rules) => { for (const r of rules) { if (r.cssRules && !r.selectorText) { if (walk(r.cssRules)) return true; continue } try { if (r.selectorText && (r.style.width || r.style.height) && el.matches(r.selectorText)) return true } catch {} } return false }
    for (const sh of document.styleSheets) { try { if (!sh.disabled && walk(sh.cssRules)) return true } catch {} }
    return false
  }
  /* icon / wide */
  for (const svg of sec.querySelectorAll("svg")) {
    if (svg.parentElement?.closest("svg") || away(svg) || !shown(svg)) continue
    if (/placeholder/i.test(svg.getAttribute("class") || "")) continue
    const r = svg.getBoundingClientRect()
    const vb = svg.viewBox?.baseVal
    const vbw = vb && vb.width ? vb.width : +svg.getAttribute("width") || 0
    const vbh = vb && vb.height ? vb.height : +svg.getAttribute("height") || 0
    const small = vbw > 0 && vbw <= 64 && vbh <= 64
    /* An icon drawn past 64px and past one and a half times its own drawing (a 64px 404 glyph shown at 96 is meant). */
    const side = Math.max(r.width, r.height)
    if (small && side > 64 && side > 1.5 * Math.max(vbw, vbh) && !sizedByRule(svg)) out.push({ kind: "icon", at: where(svg), size: `${Math.round(r.width)}x${Math.round(r.height)} (viewBox ${vbw}x${vbh})` })
    else if (r.width > sr.width + 2) out.push({ kind: "wide", at: where(svg), size: `${Math.round(r.width)} > ${Math.round(sr.width)}` })
  }
  for (const img of sec.querySelectorAll("img")) {
    if (away(img) || !shown(img)) continue
    const r = img.getBoundingClientRect()
    const iconish = /icon|logo-badge|payment|badge/i.test(img.getAttribute("class") || "") || /\.svg(\?|$)/i.test(img.currentSrc || img.src)
    if (iconish && img.naturalWidth && img.naturalWidth <= 64 && (r.width > 96 || r.height > 96)) out.push({ kind: "icon", at: where(img), size: `${Math.round(r.width)}x${Math.round(r.height)} (file ${img.naturalWidth}px)` })
    if (r.width > sr.width + 2 && !clipped(img)) out.push({ kind: "wide", at: where(img), size: `${Math.round(r.width)} > ${Math.round(sr.width)}` })
  }
  /* overflow: past the section's sides, or the window's, with nothing clipping it */
  const reported = new Set()
  for (const el of sec.querySelectorAll("*")) {
    if (el.closest("svg") && el.tagName !== "svg") continue
    const r = el.getBoundingClientRect()
    /* Wholly left of the window: put out of sight on purpose (a form's honeypot field at -9999px). */
    if (r.width < 1 || r.height < 1 || r.right <= 0) continue
    /* Past the window's sides (what scrolls the page sideways or is cut off); inside the window a part may reach past its section by design (a desktop's icons in the gutter). */
    const past = r.right > vw + 2 || r.left < -2
    if (!past) continue
    if ([...reported].some((p) => p.contains(el))) continue
    if (away(el) || clipped(el)) continue
    const cs = getComputedStyle(el)
    if (cs.position === "fixed") continue
    reported.add(el)
    out.push({ kind: "overflow", at: where(el), size: `${Math.round(r.left)}..${Math.round(r.right)} in ${Math.round(Math.max(0, sr.left))}..${Math.round(Math.min(vw, sr.right))}` })
  }
  /* blocks: tall, overlap, unstyled */
  /* Round 75: a product section's static Details block (the owner's _product-details) only holds the blocks Add block adds, so those are measured, not it. */
  const holder = (b) => b.classList.contains("mt-product-details") || /(^|[-_])(product[-_]?)?(details|info|information)$/i.test(b.getAttribute("data-block-id"))
  const outer = (b) => { const up = b.parentElement.closest("[data-block-id]"); return !up || (holder(up) && !up.parentElement.closest("[data-block-id]")) }
  const blocks = [...sec.querySelectorAll("[data-block-id]")].filter((b) => outer(b) && !(holder(b) && b.querySelector("[data-block-id]")))
  const boxOf = (b) => {
    const r = b.getBoundingClientRect()
    if (r.width > 0 || r.height > 0) return r
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const c of b.querySelectorAll("*")) { if (getComputedStyle(c).position === "fixed") continue; const q = c.getBoundingClientRect(); if (q.width < 1 || q.height < 1) continue; x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom) }
    return x1 > x0 ? { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 } : null
  }
  const boxes = blocks.map((b) => ({ b, r: boxOf(b) })).filter((x) => x.r && !away(x.b))
  /* Positioned out of the flow on purpose (a hotspot is placed at its x and y), or mostly a picture or video. */
  const backdrop = (b) => {
    const el = getComputedStyle(b).display === "contents" ? b.firstElementChild : b
    if (!el) return false
    if (/absolute|fixed/.test(getComputedStyle(el).position)) return true
    const r = boxOf(b)
    return [...b.querySelectorAll("img,video,picture,svg")].some((m) => { const q = m.getBoundingClientRect(); return q.width * q.height >= 0.5 * r.width * r.height })
  }
  const tallAt = vw > 700 ? 1600 : 2400
  /* A block that is mostly its picture is as tall as the picture's shape (a portrait placeholder at full width), not exploded. */
  for (const { b, r } of boxes) if (r.height > tallAt && !backdrop(b)) out.push({ kind: "tall", at: where(b), size: `${Math.round(r.height)}px` })
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], c = boxes[j]
    if (a.b.contains(c.b) || c.b.contains(a.b)) continue
    /* A background or a picture the other blocks are drawn on (a hero's media block), meant to be under them. */
    if (backdrop(a.b) || backdrop(c.b)) continue
    const w = Math.min(a.r.right, c.r.right) - Math.max(a.r.left, c.r.left), h = Math.min(a.r.bottom, c.r.bottom) - Math.max(a.r.top, c.r.top)
    if (w > 8 && h > 8 && w * h > 0.3 * Math.min(a.r.width * a.r.height, c.r.width * c.r.height)) out.push({ kind: "overlap", at: `${where(a.b)} / ${where(c.b)}`, size: `${Math.round(w)}x${Math.round(h)}` })
  }
  /* What classes the page's stylesheets name. */
  const named = new Set()
  const walk = (rules) => { for (const r of rules) { if (r.selectorText) for (const m of r.selectorText.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) named.add(m[1]); if (r.cssRules) walk(r.cssRules) } }
  for (const sh of document.styleSheets) { try { walk(sh.cssRules) } catch {} }
  for (const { b } of boxes) {
    const classes = new Set()
    const take = (el, d) => { for (const c of el.classList) classes.add(c); if (d < 3) for (const k of el.children) take(k, d + 1) }
    /* Round 75: the owner's theme blocks wrap their markup in a div.shopify-block of their own, one level more to look through. */
    take(b, b.classList.contains("shopify-block") ? -1 : 0)
    const own = [...classes].filter((c) => !/^(pib-own|shopify-|js-|is-|no-js|hidden|visually-hidden|small-hide|medium-hide|large-up-hide)/.test(c))
    if (own.length >= 2 && !own.some((c) => named.has(c))) out.push({ kind: "unstyled", at: where(b), size: own.slice(0, 4).join(" ") })
  }
  /* sticky bars in the flow */
  for (const el of sec.querySelectorAll("[class*='sticky'],[id*='sticky']")) {
    const tag = `${el.id} ${el.getAttribute("class")}`
    if (!/sticky[-_ ]?(atc|add|cart|bar|buy)|atc[-_]?sticky|sticky-add-to-cart/i.test(tag)) continue
    /* A collection's filters with a sticky toolbar (facets--sticky-bar): the toolbar inside sticks, the filters are in the page by design (round 75). */
    if (/\bfacets\b/.test(tag)) continue
    if (away(el) || !shown(el)) continue
    const cs = getComputedStyle(el)
    if (cs.position !== "fixed") out.push({ kind: "sticky", at: where(el), size: `position ${cs.position}, ${Math.round(el.getBoundingClientRect().height)}px tall in the page` })
  }
  /* outlines nobody asked for */
  const active = document.activeElement
  for (const el of sec.querySelectorAll("*")) {
    const cs = getComputedStyle(el)
    /* A focus ring left drawn: 2px or more (a 1px outline is a drawn hairline, a mat or a window frame). */
    if (cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) < 2 || el === active || away(el) || !shown(el)) continue
    if (el.matches(":focus-within") || el.closest("[data-active=\"true\"],[aria-current],[aria-selected=\"true\"],.is-active,.active")) continue
    out.push({ kind: "outline", at: where(el), size: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}` })
  }
  /* Focus put on something at load, outside a pop-up (a dialog moves focus into itself as it opens, on purpose). */
  if (active && active !== document.body && sec.contains(active) && !active.closest("dialog,[role=dialog],[aria-modal],[class*=popup],[class*=modal]")) out.push({ kind: "outline", at: where(active), size: "focused at load" })
  /* asset: a stylesheet the page links that no copy of applies (switched off before it loaded, or never loaded) */
  const byHref = {}
  for (const l of document.querySelectorAll('link[rel="stylesheet"][href]')) (byHref[l.href] ??= []).push(l)
  for (const [href, ls] of Object.entries(byHref)) {
    if (ls.some((l) => l.media === "print")) continue
    if (!ls.some((l) => l.sheet && !l.sheet.disabled)) out.push({ kind: "asset", at: "-", size: `not applied: ${href.split("/").pop().slice(0, 60)}` })
  }
  return { height: Math.round(sr.height), blocks: blocks.length, boxes: Object.fromEntries(boxes.map(({ b, r }) => [b.getAttribute("data-block-id"), [Math.round(r.width), Math.round(r.height)]])), offenders: out }
}
