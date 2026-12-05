/**
 * ===========================================================================
 *  ROUND 83: THE SECTIONS THE OWNER'S EXPORT CHANGED, DRAWN IN CHROMIUM
 * ===========================================================================
 *   npx tsx scripts/check-export-sections-r83.mjs
 *     TEMPLATE=default       the template the sections are placed in
 *     WIDTHS=390,1280        the window widths
 *     SECTIONS=a,b           only these (every section of the round 83 fixture by default)
 *     BEFORE=origin/main     the commit the "before" drawing takes the theme files from ("" for none)
 *     SHOTS=<dir>            keep a picture of the buying sections (product page, featured
 *                            product, quick view, bundle builder) at each width; ALLSHOTS=1
 *                            for every section
 *     OUT=<file>             every measurement as JSON
 *     WITH=<dir>             theme files laid over this checkout's for the drawing (the other
 *                            half of the port, before the two are merged)
 *
 * Every section file of tests/fixtures/materia-export-r83-sections.json drawn
 * by the compat engine as a live website draws it, twice:
 *
 *   defaults  as Add section places it (its first preset)
 *   filled    the same with every empty picture, product and collection setting
 *             given one of the shop's, and one block of each kind it declares
 *
 *   stored    Main product only: the template's own product page, as a store has it
 *
 * where a store's page has it (product, 404, the overlays) or on home. The
 * quick view is opened from a product card. Read in each:
 *
 *   liquid   "Liquid error" in the section
 *   errors   console errors and uncaught exceptions
 *   missing  a theme file that answered 404
 *   wide     the page wider than the window, and the widest thing in the section
 *   shift    layout shifts after the load event with nothing touched, and the
 *            ones that moved something of this section (a finding); the page's
 *            whole score and what each larger shift moved are printed beside it
 *   empty    the section drawn 0px tall, or with no words and no picture
 *            (popups left out: closed is how they start)
 *   faint    words drawn in nearly the colour painted under them
 *
 * A finding counts when this checkout has it and BEFORE did not. Prints each,
 * then the numbers of both, and exits 1 on a new finding.
 */
import puppeteer from "puppeteer-core"
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { homeWith, sectionAsAdded } from "./theme-templates/sections.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts } from "../lib/storelib-theme/compat/script-order.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATE = process.env.TEMPLATE ?? "default"
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const BEFORE = process.env.BEFORE ?? "origin/main"
const SHOTS = process.env.SHOTS
const WITH = process.env.WITH
const BASE = join("theme-packages", "materia", "base")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fixture = JSON.parse(readFileSync(join("tests", "fixtures", "materia-export-r83-sections.json"), "utf8"))
const changed = Object.keys(fixture.files)
const ALL = changed.filter((p) => p.startsWith("sections/") && p.endsWith(".liquid")).map((p) => p.slice(9, -7)).sort()
const SECTIONS = (process.env.SECTIONS ?? "").split(",").filter(Boolean)
const types = SECTIONS.length ? SECTIONS : ALL
const BUYING = new Set(["main-product", "featured-product", "product-quickview", "bundle-builder"])
const POPUP = new Set(["exit-offer-popup", "whatsapp-chat", "product-quickview"])
const asLive = (html) => calmerScripts(withLcpHint(withSizedMedia(readierFirstLoad(html).html).html).html).html

function putBack(files) {
  for (const rel of changed) {
    try { files.set(rel, execFileSync("git", ["show", `${BEFORE}:${BASE}/${rel}`], { maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] })) } catch { files.delete(rel) }
  }
}

function layOver(files) {
  for (const dir of ["snippets", "assets", "sections", "blocks"]) {
    let names = []
    try { names = readdirSync(join(WITH, dir)) } catch {}
    for (const name of names) files.set(`${dir}/${name}`, readFileSync(join(WITH, dir, name)))
  }
}

const rawSchema = (type) => { try { return JSON.parse(readFileSync(join(BASE, "sections", `${type}.liquid`), "utf8").split("{% schema %}")[1].split("{% endschema %}")[0]) } catch { return {} } }

/* The section with every empty picture, product and collection setting given one of the shop's, and one block of each kind. */
function fill(section, type, shop) {
  const schema = rawSchema(type)
  let n = 0
  const give = (settings, fields) => {
    for (const f of fields ?? []) {
      if (!f.id || (settings[f.id] !== undefined && settings[f.id] !== "" && settings[f.id] !== null)) continue
      if (f.type === "image_picker") settings[f.id] = shop.pictures[n++ % shop.pictures.length]
      else if (f.type === "product") settings[f.id] = shop.products[n++ % shop.products.length]
      else if (f.type === "product_list") settings[f.id] = shop.products.slice(0, 4)
      else if (f.type === "collection") settings[f.id] = shop.collection
      else if (f.type === "collection_list") settings[f.id] = [shop.collection]
    }
  }
  give(section.settings, schema.settings)
  section.blocks = section.blocks ?? []
  const room = () => !schema.max_blocks || section.blocks.length < schema.max_blocks
  for (const b of schema.blocks ?? []) {
    if (b.type.startsWith("@")) continue
    if (!section.blocks.some((x) => x.type === b.type) && room()) section.blocks.push({ id: `r83_${b.type}`, type: b.type, settings: {} })
  }
  for (const b of section.blocks) give(b.settings, (schema.blocks ?? []).find((x) => x.type === b.type)?.settings)
  return section
}

async function startSite(before) {
  const imported = await importTemplate(`materia/${TEMPLATE}`, before ? putBack : WITH ? layOver : undefined)
  const built = auditSite(imported, TEMPLATE, false, { own: true })
  const served = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive })
  const original = JSON.parse(JSON.stringify(built.site.pages))
  const product = built.site.products.find((p) => (p.settings.options ?? []).length) ?? built.site.products[0]
  const shop = {
    pictures: [...imported.media.keys()].filter((k) => /\.(webp|jpe?g|png)$/i.test(k) && !/logo|icon|favicon/i.test(k)).slice(0, 8).map((k) => `shopify://shop_images/${k}`),
    products: built.site.products.map((p) => String(p.settings.slug)),
    collection: "frontpage",
  }
  if (!shop.pictures.length) shop.pictures = built.site.products.flatMap((p) => p.settings.images ?? []).slice(0, 8)
  const productPath = `/products/${product.settings.slug}`
  const place = (type, state) => {
    const filled = state === "filled"
    if (imported.files[`sections/${type}.storelib`] === undefined) return null
    built.site.pages = JSON.parse(JSON.stringify(original))
    const pages = built.site.pages
    if (state === "stored") { const s = pages.product?.find((x) => /^main-product/.test(x.type)); return s ? { path: productPath, id: s.id } : null }
    if (type === "product-quickview") return { path: "/collections/all", id: "product-quickview", quick: true }
    const section = sectionAsAdded(imported, type, "r83_section").section
    if (filled) fill(section, type, shop)
    for (const [key, path] of [["product", productPath], ["404", "/a-page-that-is-not-there"]]) {
      const list = pages[key]
      const at = list?.findIndex((s) => s.type === type && s.group !== "overlay") ?? -1
      if (!list || at < 0) continue
      section.id = list[at].id
      if (list[at].group) section.group = list[at].group
      list[at] = section
      return { path, id: section.id }
    }
    if (type === "main-product" && pages.product) {
      const at = pages.product.findIndex((s) => /^main-product/.test(s.type))
      if (at >= 0) { section.id = pages.product[at].id; pages.product[at] = section; return { path: productPath, id: section.id } }
    }
    pages.home = homeWith(built, [section]).filter((s) => s === section || !(s.type === section.type && s.group === "overlay"))
    return { path: "/", id: section.id }
  }
  return { base: served.base, place, close: () => served.server.close() }
}

/* Runs before the page's own scripts. No comments inside: it is sent as text. */
function recorder() {
  window.__r83 = { shifts: [] }
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue
        window.__r83.shifts.push({ t: e.startTime, v: e.value, nodes: (e.sources || []).map((s) => (s.node && s.node.nodeType === 1 ? s.node : s.node && s.node.parentElement)).filter(Boolean) })
      }
    }).observe({ type: "layout-shift", buffered: true })
  } catch (x) {}
}

/* Runs in the page. No comments inside. */
function read(sid, popup) {
  const sec = document.getElementById("shopify-section-" + sid) || document.querySelector(".tingle-modal--visible") || document.querySelector('[id*="' + sid + '"]')
  const nav = performance.getEntriesByType("navigation")[0]
  const loaded = nav ? nav.loadEventEnd : 0
  const late = window.__r83.shifts.filter((s) => s.t > loaded)
  const mine = late.filter((s) => sec && s.nodes.some((n) => sec.contains(n) || n.contains(sec)))
  const label = (el) => el.tagName.toLowerCase() + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "")
  const out = {
    drawn: !!sec,
    liquid: ((sec ? sec.outerHTML : document.documentElement.outerHTML).match(/Liquid (syntax )?error[^<]{0,120}/g) || []).slice(0, 3),
    wide: document.documentElement.scrollWidth - window.innerWidth,
    cls: Math.round(window.__r83.shifts.reduce((a, s) => a + s.v, 0) * 10000) / 10000,
    lateShift: Math.round(late.reduce((a, s) => a + s.v, 0) * 10000) / 10000,
    ownShift: Math.round(mine.reduce((a, s) => a + s.v, 0) * 10000) / 10000,
    ownShiftAt: mine.slice(0, 3).map((s) => s.nodes.slice(0, 2).map(label).join(" ")),
    shiftAt: window.__r83.shifts.filter((s) => s.v > 0.005).slice(0, 4).map((s) => Math.round(s.v * 10000) / 10000 + " at " + Math.round(s.t) + "ms " + (sec && s.nodes.some((n) => sec.contains(n)) ? "in the section: " : "outside it: ") + s.nodes.slice(0, 2).map(label).join(" ")),
    height: 0, words: 0, pictures: 0, past: [], faint: [],
  }
  if (!sec) return out
  const vw = document.documentElement.clientWidth
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0.05 && r.width > 0 && r.height > 0 }
  const shown = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05 || e.hasAttribute("hidden")) return false } return true }
  const clipped = (el) => { for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) { const cs = getComputedStyle(n); if (/(hidden|auto|scroll|clip)/.test(cs.overflowX) || cs.position === "fixed") return true } return false }
  out.height = Math.round(sec.getBoundingClientRect().height)
  for (const el of sec.querySelectorAll("*")) {
    if (el.closest("svg") && el.tagName !== "svg") continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1 || r.right <= 0) continue
    if (!(r.right > vw + 2 || r.left < -2) || !shown(el) || clipped(el)) continue
    if (out.past.length < 3) out.past.push(label(el) + " " + Math.round(r.left) + ".." + Math.round(r.right))
  }
  out.pictures = [...sec.querySelectorAll("img, svg, video, picture")].filter((e) => visible(e) && shown(e)).length
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT)
  const seen = new Set()
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent.trim()
    if (text.length < 2) continue
    const el = n.parentElement
    if (!el || seen.has(el) || el.closest("script,style,noscript,template,svg,option,select,[aria-hidden=true],.visually-hidden,.sr-only")) continue
    seen.add(el)
    if (!visible(el) || !shown(el)) continue
    out.words += text.length
    const cs = getComputedStyle(el)
    const fg = rgb(cs.color)
    if (!fg || fg.a < 0.3 || cs.webkitTextFillColor === "rgba(0, 0, 0, 0)" || cs.backgroundClip === "text") continue
    el.scrollIntoView({ block: "center" })
    const b = el.getBoundingClientRect()
    let worst = Infinity
    for (const x of [b.left + 2, b.left + b.width / 2, b.right - 2]) {
      const stack = document.elementsFromPoint(x, b.top + b.height / 2)
      const at = stack.indexOf(el)
      if (at < 0) { worst = Infinity; break }
      let over = null
      for (const e of stack.slice(at)) {
        const s = getComputedStyle(e)
        if (/^(IMG|VIDEO|CANVAS|IFRAME|PICTURE)$/.test(e.tagName) || s.backgroundImage !== "none") { over = "picture"; break }
        const c = rgb(s.backgroundColor)
        if (c && c.a > 0.5) { over = c; break }
      }
      if (over === "picture") { worst = Infinity; break }
      worst = Math.min(worst, ratio(fg, over || { r: 255, g: 255, b: 255 }))
    }
    if (worst < 1.35 && out.faint.length < 4) out.faint.push(label(el) + " '" + text.slice(0, 30) + "' " + cs.color + " " + Math.round(worst * 100) / 100)
  }
  window.scrollTo(0, 0)
  if (popup) out.height = out.height || 1
  return out
}

/* The quick view's state once open: one value pressed in each group, and what the button says. */
function quickState() {
  const m = document.querySelector(".tingle-modal--visible")
  if (!m) return null
  const groups = [...m.querySelectorAll("fieldset")].map((g) => g.querySelectorAll('[aria-pressed="true"]').length)
  const add = m.querySelector('button[name="add"], [data-qv-add], .qv__add')
  return { groups, button: add ? add.textContent.replace(/\s+/g, " ").trim() : null, disabled: add ? add.disabled : null }
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

async function sweep(mode) {
  const site = await startSite(mode === "before")
  const res = {}
  try {
    for (const type of types) {
      for (const state of type === "product-quickview" ? ["defaults"] : type === "main-product" ? ["defaults", "filled", "stored"] : ["defaults", "filled"]) {
        const at = site.place(type, state)
        if (!at) { res[`${type} ${state}`] = null; continue }
        for (const width of WIDTHS) {
          const key = `${type} ${state} ${width}`
          const page = await browser.newPage()
          await page.setViewport(width < 600 ? { width, height: 844, isMobile: true, hasTouch: true } : { width, height: 800 })
          await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
          await page.evaluateOnNewDocument(recorder)
          const errors = [], missing = []
          page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource: the server responded with a status of 404/.test(m.text())) errors.push(m.text().slice(0, 200)) })
          page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 200)))
          /* The 404 page answers 404 itself, and no template ships a favicon file. */
          page.on("response", (r) => { const p = new URL(r.url()).pathname; if (r.status() === 404 && p !== at.path && p !== "/favicon.ico") missing.push(p.slice(-90)) })
          try {
            await page.goto(site.base + at.path, { waitUntil: "load", timeout: 60000 })
            await sleep(1800)
            let quick = null
            if (at.quick) {
              const opened = await page.evaluate(() => { const b = document.querySelector("button-quickview"); if (!b) return false; b.click(); return true })
              if (opened) await page.waitForSelector(".tingle-modal--visible .qv, .tingle-modal--visible .product-quickview__content", { timeout: 8000 }).catch(() => {})
              await sleep(900)
              quick = await page.evaluate(quickState)
            }
            const r = await page.evaluate(read, at.id, POPUP.has(type))
            if (SHOTS && mode === "after" && (BUYING.has(type) || process.env.ALLSHOTS)) {
              if (!at.quick) await page.evaluate((sid) => document.getElementById("shopify-section-" + sid)?.scrollIntoView({ block: "start" }), at.id)
              await sleep(300)
              await page.screenshot({ path: join(SHOTS, `${type}-${state}-${width}.png`) })
            }
            res[key] = { ...r, errors, missing: [...new Set(missing)], quick }
          } catch (e) {
            res[key] = { failed: String(e).slice(0, 200), errors, missing }
          }
          await page.close()
        }
      }
    }
  } finally {
    site.close()
  }
  return res
}

/* What is wrong with one drawing, each as a short key (compared before and after) and its detail. */
function wrongs(type, r) {
  if (!r) return []
  if (r.failed) return [["did not load", r.failed]]
  const out = []
  if (!r.drawn) out.push(["not drawn", ""])
  for (const l of r.liquid) out.push(["liquid", l])
  for (const e of r.errors) out.push([`error ${e.replace(/\d{4,}/g, "#").slice(0, 80)}`, e])
  for (const m of r.missing) out.push([`404 ${m}`, m])
  if (r.wide > 1) out.push(["wide", `${r.wide}px wider than the window ${r.past.join(", ")}`])
  else if (r.past.length) out.push(["past the window", r.past.join(", ")])
  if (r.ownShift > 0.001) out.push(["shift after load", `${r.ownShift} ${r.ownShiftAt.join("; ")}`])
  if (r.drawn && !POPUP.has(type) && r.height < 8) out.push(["0px tall", ""])
  else if (r.drawn && !POPUP.has(type) && r.words === 0 && r.pictures === 0) out.push(["nothing in it", `${r.height}px tall, no words, no picture`])
  for (const f of r.faint) out.push([`faint ${f.split(" '")[0]}`, f])
  if (r.quick && (r.quick.groups.some((n) => n !== 1) || /unavailable/i.test(r.quick.button ?? ""))) out.push(["quick view opens without a choice", JSON.stringify(r.quick)])
  if (type === "product-quickview" && !r.quick) out.push(["quick view did not open", ""])
  return out
}

let fresh = 0
const totals = { before: 0, after: 0, drawn: 0 }
let before = {}, after = {}
try {
  if (BEFORE) { process.stderr.write(`before (${BEFORE})\n`); before = await sweep("before") }
  process.stderr.write("after\n")
  after = await sweep("after")
} finally {
  await browser.close()
}
for (const [key, r] of Object.entries(after)) {
  const type = key.split(" ")[0]
  if (r) totals.drawn++
  const a = wrongs(type, r), b = wrongs(type, before[key])
  totals.after += a.length
  totals.before += b.length
  const had = new Set(b.map(([k]) => k))
  for (const [k, detail] of a) {
    const isNew = !BEFORE || !had.has(k)
    if (isNew) fresh++
    console.log(`  ${isNew ? "FAIL" : "old "}  ${key.padEnd(44)} ${k.split(" ")[0].padEnd(8)} ${String(detail || k).slice(0, 260)}`)
  }
}
for (const [key, r] of Object.entries(after)) if (r && !r.failed) console.log(`  read  ${key.padEnd(44)} ${String(r.height).padStart(5)}px  words ${String(r.words).padStart(5)}  pictures ${String(r.pictures).padStart(3)}  cls ${r.cls}  after load ${r.lateShift}  own ${r.ownShift}${r.shiftAt.length ? "  [" + r.shiftAt.join("; ") + "]" : ""}${r.quick ? "  quick " + JSON.stringify(r.quick) : ""}`)
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ before, after }, null, 1))
console.log(`\n${types.length} sections, ${totals.drawn} drawings at ${WIDTHS.join(" and ")}: ${totals.after} findings in this checkout, ${BEFORE ? `${totals.before} in ${BEFORE}` : "no before"}, ${fresh} new`)
process.exit(fresh ? 1 : 0)
