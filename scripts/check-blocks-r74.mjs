#!/usr/bin/env node
/**
 * ===========================================================================
 *  EVERY BLOCK, ADDED AS ADD BLOCK ADDS IT, DRAWN AND MEASURED (round 74)
 * ===========================================================================
 *   node scripts/check-blocks-r74.mjs [--template clothing] [--sections a,b]
 *        [--all] [--alone] [--canvas] [--out DIR] [--shots]
 *
 * The owner added blocks to Main product and the page came apart: a size
 * guide's ruler drawn 100px, a rating with a focus ring, a bag icon and a
 * chevron hundreds of pixels wide, the buy row out of its grid, a sticky
 * Add to cart bar drawn in the page. So for each section that takes blocks
 * (scripts/check-blocks-r74-sites.ts puts it where the store's pages have
 * it, or alone on home), every block type its schema offers is added with
 * the defaults the editor's Add block gives it, all together, and with
 * --alone one at a time, and the page is measured in Chromium at 1440 and
 * 390:
 *
 *   icon      an <svg> drawn from a small viewBox (an icon's, 64 or under)
 *             whose box is past 64px and past 1.5 times its drawing, or an
 *             icon picture past 96px
 *   wide      a picture or an svg wider than the section
 *   overflow  an element past the window's sides that nothing clips
 *   tall      a block taller than 1600px (at 1440) or 2400px (at 390) that
 *             is not mostly its picture
 *   sticky    a sticky Add to cart bar drawn in the page's flow
 *   overlap   two blocks drawn over each other (not a positioned one, nor
 *             a background the others sit on)
 *   outline   a ring of 2px or more on something nobody has focused, or
 *             focus put on something at load outside a pop-up
 *   unstyled  a block whose classes no stylesheet on the page names
 *   asset     a stylesheet or script the page asked for that did not load,
 *             or a linked stylesheet no copy of applies
 *   error     a script error, or the section not drawn
 *
 * --canvas draws the page as the builder's canvas does and adds the blocks
 * the way the editor does: the section first drawn with its preset (and
 * again with no blocks), then drawn again with them and swapped in by the
 * canvas bridge, so a block's stylesheet and script have to arrive with
 * the swap. Each block's box is compared with the same section opened with
 * its blocks from the start:
 *
 *   differs   a block more than 24px (and 10%) wider or taller added live
 *             than drawn with the page
 *
 * --native sweeps Storelib's own templates (lib/storelib-ai/templates) the
 * same way, as their pages are drawn. BEFORE=1 runs with the canvas bridge
 * and Materia's layout as round 73 left them, for the before numbers.
 *
 * Prints one line per offender and the count; exits 1 when there are any.
 */
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const args = process.argv.slice(2)
const value = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const template = value("--template", "clothing")
const OUT = value("--out", null)
const canvas = args.includes("--canvas")
const native = args.includes("--native")
const root = process.cwd()
fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const bundle = path.join(root, ".wb-probe", `blocks-r74-${process.pid}.mjs`)
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "scripts/check-blocks-r74-sites.ts"), "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${bundle}`], { cwd: root })
const { startSweep, nativePages } = await import(bundle)
fs.rmSync(bundle, { force: true })
if (OUT) fs.mkdirSync(OUT, { recursive: true })

const PRIORITY = ["main-product", "featured-product", "main-product-tb", "featured-product2", "product-info-box", "product-information-tab", "theme-header", "theme-footer", "main-collection-product", "main-collection-heading", "main-cart-items", "heroproduct1", "hero-product2", "hero-product3", "hero-product4", "cart-drawer-live"]
const site = native ? null : await startSweep(template, { canvas })
const withBlocks = native ? [] : site.types.filter((t) => site.blockTypesOf(t).length)
const sections = native ? [] : value("--sections", null)?.split(",") ?? (args.includes("--all") ? withBlocks : PRIORITY.filter((t) => withBlocks.includes(t)))
const WIDTHS = (value("--widths", "1440,390")).split(",").map(Number)

const browser = await chromium.launch()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const STILL = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}.scroll-trigger,[data-aos],motion-element,[data-motion],.reveal,.animate{opacity:1!important;transform:none!important;visibility:visible!important}"

/* In the page: everything measured about one section. */
function measure(sid) {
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

const results = []
async function open(width, url, sid, label, swapTo, html) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
  const errors = []
  const failedAssets = []
  page.on("pageerror", (e) => errors.push(String(e.message || e).split("\n")[0].slice(0, 160)))
  page.on("response", (r) => { const u = r.url(); if (r.status() >= 400 && /\.(css|js)(\?|$)/.test(u)) failedAssets.push(`${r.status()} ${u.split("/").pop().slice(0, 80)}`) })
  page.on("requestfailed", (r) => { const u = r.url(); if (/\.(css|js)(\?|$)/.test(u)) failedAssets.push(`failed ${u.split("/").pop().slice(0, 80)}`) })
  if (html) {
    /* Storelib's own templates: the page as drawn, its sample pictures answered with a plain one. */
    await page.route(/media\.example\.test/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#56606a"/></svg>' }))
    await page.setContent(html, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => errors.push(`load: ${String(e).slice(0, 100)}`))
  } else await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => errors.push(`load: ${String(e).slice(0, 100)}`))
  if (swapTo) {
    /* The editor adds the blocks: the section drawn again, sent to the canvas bridge, swapped in. */
    const r = await page.evaluate(async ([sid, html]) => {
      const doc = new DOMParser().parseFromString(html, "text/html")
      const fresh = doc.getElementById(`shopify-section-${sid}`)
      const before = document.getElementById(`shopify-section-${sid}`)
      if (!fresh || !before) return { ok: false }
      window.postMessage({ storelib: 1, type: "section", id: sid, html: fresh.outerHTML }, "*")
      for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 100)); if (document.getElementById(`shopify-section-${sid}`) !== before) break }
      return { ok: true, swapped: document.getElementById(`shopify-section-${sid}`) !== before }
    }, [sid, swapTo])
    if (!r.swapped) errors.push("canvas: the section was not swapped")
    await page.waitForLoadState("networkidle").catch(() => {})
    await sleep(800)
  }
  await page.addStyleTag({ content: STILL }).catch(() => {})
  await sleep(400)
  const m = await page.evaluate(measure, sid).catch((e) => ({ missing: true, err: String(e).slice(0, 200) }))
  if (m.missing) errors.push(`section not drawn ${m.err ?? ""}`)
  const offenders = [...(m.offenders ?? []), ...errors.map((e) => ({ kind: "error", at: "-", size: e })), ...[...new Set(failedAssets)].map((a) => ({ kind: "asset", at: "-", size: a }))]
  return { page, m: { ...m, offenders } }
}

let total = 0
const seen = new Set()
const report = (section, mode, width, offenders) => {
  for (const o of offenders) {
    const key = `${section} ${mode.startsWith("alone") ? "alone" : mode} ${width} ${o.kind} ${o.at}`
    if (seen.has(key)) continue
    seen.add(key)
    total++
    results.push({ section, mode, width, ...o })
    console.log(`  ${section.padEnd(24)} ${mode.padEnd(9)} ${String(width).padEnd(5)} ${o.kind.padEnd(9)} ${o.at.padEnd(52)} ${o.size}`)
  }
}

for (const type of sections) {
  const types = site.blockTypesOf(type)
  /* [mode, blocks, canvas: what the section had before the blocks were added (null: its preset's)] */
  const cases = canvas ? [["together", types, null], ["together", types, []]] : [["together", types]]
  if (args.includes("--alone")) for (const t of types) cases.push(["alone", [t], null])
  for (const [mode, list, from] of cases) {
    const section = site.sectionWithBlocks(type, list)
    let url = site.base + site.place(section)
    const sid = section.id
    let swapTo = null
    if (canvas) {
      /* The page as it was before the blocks were added, then the section with them, drawn by the engine and swapped in by the bridge. */
      swapTo = await (await fetch(url)).text()
      url = site.base + site.place(site.sectionWithBlocks(type, from))
    }
    for (const width of WIDTHS) {
      /* Canvas: the same section opened with its blocks from the start, to compare each block's box with the one added live. */
      let fresh = null
      if (canvas) {
        site.place(site.sectionWithBlocks(type, list))
        const f = await open(width, url.replace(/[?#].*$/, ""), sid, "fresh", null)
        fresh = f.m.boxes ?? {}
        await f.page.close()
        site.place(site.sectionWithBlocks(type, from))
      }
      const { page, m } = await open(width, url, sid, `${type} ${mode}`, swapTo)
      if (fresh) for (const [id, [w, h]] of Object.entries(m.boxes ?? {})) {
        const f = fresh[id]
        if (!f) continue
        const dw = Math.abs(w - f[0]), dh = Math.abs(h - f[1])
        if ((dw > 24 && dw > 0.1 * f[0]) || (dh > 24 && dh > 0.1 * f[1])) m.offenders.push({ kind: "differs", at: `${id.replace(/^r74_/, "").replace(/_\d+$/, "")} -`, size: `added live ${w}x${h}, drawn with the page ${f[0]}x${f[1]}` })
      }
      const label = mode === "alone" ? `alone:${list[0]}` : canvas ? `add:${from ? "empty" : "preset"}` : mode
      report(type, label.slice(0, 40), width, m.offenders.map((o) => (mode === "alone" && o.at.startsWith("-") ? { ...o, at: `${list[0]} ${o.at.slice(2)}` } : o)))
      if (OUT && mode === "together" && args.includes("--shots")) await page.screenshot({ path: path.join(OUT, `${template}-${type}-${width}${canvas ? `-canvas-${from ? "empty" : "preset"}` : ""}.png`), fullPage: true }).catch(() => {})
      await page.close()
    }
    if (canvas) site.reset()
  }
}
if (native) {
  const list = nativePages(value("--templates", null)?.split(","))
  for (const n of list) for (const width of WIDTHS) {
    const { page, m } = await open(width, null, n.sid, n.type, null, n.html)
    report(`${n.template}/${n.type.replace(/^ai_[a-z0-9]+_/, "")}`, n.mode, width, m.offenders)
    await page.close()
  }
  sections.push(...list.map((n) => n.type))
}
await browser.close()
site?.close()
if (OUT) fs.writeFileSync(path.join(OUT, `offenders-${native ? "storelib" : template}${canvas ? "-canvas" : ""}.json`), JSON.stringify(results, null, 1))
const by = {}
for (const r of results) by[r.kind] = (by[r.kind] ?? 0) + 1
console.log(`\n${native ? "Storelib templates" : template}${canvas ? " (canvas)" : ""}: ${sections.length} sections, ${total} offenders ${JSON.stringify(by)}`)
process.exit(total ? 1 : 0)
