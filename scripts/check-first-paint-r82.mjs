/**
 * ===========================================================================
 *  ROUND 82: WHAT A LIVE PAGE CHANGES AFTER IT IS FIRST DRAWN, EVERY TEMPLATE
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-first-paint-r82.mjs
 *     TEMPLATES=merch,clothing    only these (all of template-preview-versions.json by default)
 *     PAGES=home,product,collection,cart,page   which pages
 *     WIDTHS=390,1280             the window widths
 *     RTT=150 KBPS=1600 CPU=4     the connection and the phone's CPU slowdown
 *     JOBS=2                      templates loaded at once
 *     OUT=<file>                  every record and the ranking as JSON, and one line per page to <file>l as it is read
 *     SHOTS=<dir>                 keep the four frames of each page as JPEGs
 *
 * Each page drawn as the live route sends it (scripts/theme-templates/
 * live-pipeline.ts, with the navigation head and end), answered through a
 * brotli proxy, the font library's real files (fetched once, kept in memory)
 * from an origin of their own whose stylesheet comes two round trips late,
 * opened cold on a throttled phone (390)
 * and a throttled laptop (1280), never scrolled, with something in the cart.
 *
 * Read in the page, from a script that runs before the page's own:
 *
 *   shifts   every layout shift with the elements it moved (their section,
 *            tag and class, the box before and after) and when
 *   states   the first window's elements at four moments: the first frame
 *            drawn with content ("paint"), the page read to its end but no
 *            deferred script run yet ("parsed", readyState interactive),
 *            after load ("load") and two seconds later ("settled"). An
 *            element counts when it holds text, is a picture, an SVG, a
 *            video, a control, paints a fill or a border, or is ever less
 *            than opaque or transformed. Compared "parsed" with "settled",
 *            and "paint" with "parsed": moved, resized, faded, shown or
 *            hidden, recoloured, refilled, its font or its words changed,
 *            appeared, gone, a picture's file changed.
 *   frames   the screen at first paint, DOMContentLoaded, load and settled
 *            (a screencast), each against settled in eight bands from top
 *            to bottom: the share of pixels that differ.
 *
 * A change is named by what changed, its section's type and its element,
 * and the summary counts the pages each one was seen on, most first. A move
 * is counted only on the outermost element that moved by that much (what is
 * inside moves with it), a picture arriving in a box that kept its size is
 * not a change ("picture in").
 */
import { join } from "node:path"
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { brotliCompressSync, constants as Z } from "node:zlib"
import puppeteer from "puppeteer-core"
import sharp from "sharp"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite, auditCart } from "./theme-templates/fixtures.ts"
import { asLiveDocument } from "./theme-templates/live-pipeline.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { CODE_TEMPLATES } from "../lib/themes/marketplace-shared.ts"

const RTT = Number(process.env.RTT ?? 150), KBPS = Number(process.env.KBPS ?? 1600), CPU = Number(process.env.CPU ?? 4)
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const PAGES = (process.env.PAGES ?? "home,product,collection,cart,page").split(",")
const JOBS = Number(process.env.JOBS ?? 2)
const SHOTS = process.env.SHOTS
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

/* Runs before the page's own scripts. No comments inside: it is sent as text. */
function recorder() {
  const R = (window.__fp = { shifts: [], snaps: {}, at: {} })
  const ids = new WeakMap()
  const tracked = []
  let next = 1
  const SKIP = /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|BR|SOURCE|TRACK|PATH|G|USE|DEFS|CLIPPATH|STOP|LINEARGRADIENT|RADIALGRADIENT|CIRCLE|RECT|POLYGON|LINE|POLYLINE|ELLIPSE|MASK|SYMBOL|TITLE|DESC|TSPAN|TEXT|FEGAUSSIANBLUR|FILTER|PATTERN|IMAGE|HEAD|OPTION)$/i
  const label = (el) => {
    if (!el || el.nodeType !== 1) return "?"
    const c = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter((x) => x && !/^(js|is-|active|loaded|lazyload)/.test(x)).slice(0, 2).join(".") : ""
    return el.tagName.toLowerCase() + (c ? "." + c : "")
  }
  const section = (el) => {
    const s = el && el.closest && el.closest('[id^="shopify-section-"]')
    if (!s) return el && el.closest && el.closest("header") ? "header" : "-"
    return s.id.replace("shopify-section-", "").replace(/^(template|sections)--\d+__/, "").replace(/_[A-Za-z0-9]{6}$/, "").replace(/-\d+$/, "")
  }
  const box = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue
        R.shifts.push({ t: Math.round(e.startTime), v: Math.round(e.value * 10000) / 10000, src: (e.sources || []).map((s) => { const n = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement); return { el: label(n), sec: section(n), from: box(s.previousRect), to: box(s.currentRect) } }) })
      }
    }).observe({ type: "layout-shift", buffered: true })
  } catch (x) {}
  const worth = (el, s) => {
    if (/^(IMG|SVG|VIDEO|CANVAS|IFRAME|BUTTON|INPUT|SELECT|TEXTAREA)$/i.test(el.tagName)) return true
    if (s.opacity !== "1" || s.transform !== "none" || s.visibility === "hidden") return true
    if (s.backgroundImage !== "none" || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent")) return true
    if (s.borderTopStyle !== "none" && parseFloat(s.borderTopWidth) > 0 && !/rgba\(.*, 0\)$/.test(s.borderTopColor)) return true
    if (s.position === "fixed" || s.position === "sticky") return true
    for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim()) return true
    return /^(HEADER|FOOTER|SECTION)$/.test(el.tagName) || (typeof el.id === "string" && el.id.indexOf("shopify-section-") === 0)
  }
  const stateOf = (el, s, r) => {
    let text = ""
    for (const c of el.childNodes) if (c.nodeType === 3) text += c.textContent
    text = text.replace(/\s+/g, " ").trim().slice(0, 40)
    const o = { box: box(r), op: Math.round(parseFloat(s.opacity) * 100) / 100, shown: s.display !== "none" && s.visibility !== "hidden", color: s.color, bg: s.backgroundColor, font: text ? s.fontFamily.split(",")[0].replace(/["']/g, "") + " " + s.fontSize + " " + s.fontWeight : "", text, tf: s.transform === "none" ? "" : s.transform, pos: s.position }
    if (el.tagName === "IMG") { o.src = (el.currentSrc || el.getAttribute("src") || "").replace(/^.*\//, "").replace(/[?&](w|width)=\d+.*$/, "").slice(-50); o.in = el.complete && el.naturalWidth > 0 }
    if (s.backgroundImage !== "none") o.bgi = s.backgroundImage.slice(-50)
    return o
  }
  const snap = (name) => {
    if (!document.body || R.snaps[name]) return
    const t0 = performance.now()
    const vh = innerHeight, vw = innerWidth
    const out = {}
    const memo = new Map()
    const seen = (e) => { if (!e || e === document.documentElement) return 1; if (memo.has(e)) return memo.get(e); const v = Math.round(parseFloat(getComputedStyle(e).opacity) * seen(e.parentElement) * 100) / 100; memo.set(e, v); return v }
    const all = document.body.getElementsByTagName("*")
    for (let i = 0; i < all.length; i++) {
      const el = all[i]
      if (SKIP.test(el.tagName)) continue
      const known = ids.has(el)
      const r = el.getBoundingClientRect()
      const inside = Math.min(r.bottom, vh) - Math.max(r.top, 0) >= 8 && Math.min(r.right, vw) - Math.max(r.left, 0) >= 24
      if (!known && !inside) continue
      const s = getComputedStyle(el)
      if (!known) { if (!worth(el, s)) continue; ids.set(el, next++); tracked.push(el) }
      const st = stateOf(el, s, r)
      st.inside = inside
      st.own = st.op
      if (inside) st.op = seen(el)
      out[ids.get(el)] = st
    }
    for (const el of tracked) {
      const id = ids.get(el)
      if (out[id]) continue
      out[id] = { gone: !el.isConnected }
    }
    R.meta = R.meta || {}
    for (const el of tracked) { const id = ids.get(el); if (!R.meta[id]) R.meta[id] = { el: label(el), sec: section(el) }; let p = el.parentElement; while (p && !ids.has(p)) p = p.parentElement; R.meta[id].parent = p ? ids.get(p) : 0 }
    R.snaps[name] = out
    R.at[name] = Math.round(t0)
    R.cost = (R.cost || 0) + Math.round(performance.now() - t0)
  }
  R.snap = snap
  let painted = false
  try { new PerformanceObserver((l) => { if (l.getEntries().some((e) => e.name === "first-contentful-paint")) painted = true }).observe({ type: "paint", buffered: true }) } catch (x) {}
  const firstFrame = () => {
    const b = document.body
    if (painted) return
    if (b) { delete R.snaps.paint; snap("paint") }
    requestAnimationFrame(firstFrame)
  }
  requestAnimationFrame(firstFrame)
  document.addEventListener("readystatechange", () => { if (document.readyState === "interactive") snap("parsed") })
  document.addEventListener("DOMContentLoaded", () => { R.at.dcl = Math.round(performance.now()) })
  addEventListener("load", () => { R.at.load = Math.round(performance.now()); setTimeout(() => snap("load"), 0) })
}

/* Two snapshots compared: the changes, each named. */
function compare(meta, a, b, label) {
  const out = []
  if (!a || !b) return out
  const moved = new Map()
  for (const id of Object.keys(b)) {
    const x = a[id], y = b[id], m = meta[id]
    if (!m) continue
    const name = `${m.sec} ${m.el}`
    if (!x) { if (y.inside && y.shown && y.op > 0.05) out.push({ kind: "appeared", name, id, d: y.box }); continue }
    if (x.gone || !x.box) continue
    if (y.gone || !y.box) { if (x.inside && x.shown && x.op > 0.05) out.push({ kind: "gone", name, id }); continue }
    if (!x.inside && !y.inside) continue
    const seenX = x.inside && x.shown && x.op > 0.05, seenY = y.inside && y.shown && y.op > 0.05
    if (seenX !== seenY) { out.push({ kind: seenY ? "shown" : "hidden", name, id, d: [x.op, y.op, x.shown, y.shown] }); continue }
    if (!seenY) continue
    const dx = y.box[0] - x.box[0], dy = y.box[1] - x.box[1], dw = y.box[2] - x.box[2], dh = y.box[3] - x.box[3]
    if (Math.abs(dw) >= 3 || Math.abs(dh) >= 3) out.push({ kind: "resized", name, id, d: [x.box, y.box] })
    if (Math.abs(dx) >= 3 || Math.abs(dy) >= 3) moved.set(id, [dx, dy, x.box, y.box, name])
    if (Math.abs(x.own - y.own) >= 0.1) out.push({ kind: "faded", name, id, d: [x.own, y.own, x.op, y.op] })
    if (x.tf !== y.tf && !(Math.abs(dx) >= 3 || Math.abs(dy) >= 3)) out.push({ kind: "transformed", name, id, d: [x.tf.slice(0, 40), y.tf.slice(0, 40)] })
    if (x.color !== y.color && x.text) out.push({ kind: "recoloured", name, id, d: [x.color, y.color] })
    if (x.bg !== y.bg) out.push({ kind: "refilled", name, id, d: [x.bg, y.bg] })
    if (x.font && y.font && x.font !== y.font) out.push({ kind: "font", name, id, d: [x.font, y.font] })
    if (x.text && y.text && x.text !== y.text) out.push({ kind: "words", name, id, d: [x.text, y.text] })
    if (x.src !== undefined && x.src && y.src && x.src !== y.src) out.push({ kind: "picture swapped", name, id, d: [x.src, y.src] })
    if ((x.bgi || "") !== (y.bgi || "")) out.push({ kind: "background swapped", name, id, d: [x.bgi, y.bgi] })
    if (x.pos !== y.pos) out.push({ kind: "position", name, id, d: [x.pos, y.pos] })
  }
  for (const [id, v] of moved) {
    let p = meta[id].parent, inherited = false
    while (p) { const q = moved.get(String(p)); if (q && Math.abs(q[0] - v[0]) < 3 && Math.abs(q[1] - v[1]) < 3) { inherited = true; break } p = meta[p]?.parent }
    if (!inherited) out.push({ kind: "moved", name: v[4], id, d: [v[0], v[1]] })
  }
  /* An element a script took out and put back as it was (a gallery redrawn for its variant) is one "gone" and one "appeared" of the same name: neither is a change on screen. */
  const gone = out.filter((c) => c.kind === "gone")
  const kept = out.filter((c) => { if (c.kind !== "appeared") return c.kind !== "gone" || !c.paired; const g = gone.find((x) => !x.paired && x.name === c.name); if (!g) return true; g.paired = true; return false })
  return kept.filter((c) => !c.paired).map((c) => ({ ...c, when: label }))
}

/* Screen frames compared with the settled one, eight bands. */
async function raw(buf, w, h) { return (await sharp(buf).resize(w, h, { fit: "fill" }).removeAlpha().raw().toBuffer()) }
async function bands(a, b, w, h) {
  const [x, y] = await Promise.all([raw(a, w, h), raw(b, w, h)])
  const n = 8, out = new Array(n).fill(0), per = Math.ceil(h / n)
  for (let i = 0; i < w * h; i++) {
    const k = i * 3
    if (Math.max(Math.abs(x[k] - y[k]), Math.abs(x[k + 1] - y[k + 1]), Math.abs(x[k + 2] - y[k + 2])) > 40) out[Math.floor(Math.floor(i / w) / per)]++
  }
  return out.map((c) => Math.round((c / (w * per)) * 100))
}

/* The font library's real files, from an origin of its own whose stylesheet waits two round trips more (a new connection), so a font swap is the real font's against its metric fallback. Kept in memory for the run. */
const UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
const fontCache = new Map()
const remote = (url) => { if (!fontCache.has(url)) fontCache.set(url, fetch(url, { headers: { "user-agent": UA } }).then(async (r) => ({ status: r.status, type: r.headers.get("content-type") ?? "", body: Buffer.from(await r.arrayBuffer()) }))); return fontCache.get(url) }
const fonts = createServer(async (req, res) => {
  try {
    if (req.url.startsWith("/g/")) {
      await sleep(2 * RTT)
      const r = await remote("https://fonts.googleapis.com/" + req.url.slice(3))
      res.writeHead(r.status, { "Content-Type": "text/css", "Access-Control-Allow-Origin": "*" })
      res.end(r.body.toString("utf8").replaceAll("https://fonts.gstatic.com/", FONTS() + "/f/")); return
    }
    const r = await remote("https://fonts.gstatic.com/" + req.url.slice(3))
    res.writeHead(r.status, { "Content-Type": r.type, "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=31536000" }); res.end(r.body)
  } catch { res.writeHead(502); res.end() }
}).listen(0)
const FONTS = () => `http://localhost:${fonts.address().port}`

const launch = () => puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] })
let browser = await launch()
let relaunching = null
/* A browser that went away (killed, out of memory) is started again, so one loss is not every page after it. */
const live = async () => { if (!browser.connected) { relaunching ??= launch().then((b) => { browser = b; relaunching = null }); await relaunching } return browser }
const records = []

async function load(front, path, width, tag) {
  const ctx = await (await live()).createBrowserContext()
  const page = await ctx.newPage()
  const phone = width < 600
  const vh = phone ? 844 : 800
  await page.setViewport(phone ? { width, height: vh, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width, height: vh })
  await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
  await page.evaluateOnNewDocument(`(${recorder.toString()})()`)
  const cdp = await page.createCDPSession()
  await cdp.send("Network.enable")
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS * 128, uploadThroughput: KBPS * 64 })
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
  const frames = []
  cdp.on("Page.screencastFrame", (f) => { frames.push({ ts: f.metadata.timestamp * 1000, data: f.data }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}) })
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: width, maxHeight: vh, everyNthFrame: 1 })
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 160)))
  try {
    await page.goto(front + path, { waitUntil: "load", timeout: 120000 })
    await sleep(2000)
    await page.evaluate(() => window.__fp.snap("settled"))
    await sleep(300)
    await cdp.send("Page.stopScreencast")
    const R = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0]
      const fcp = performance.getEntriesByName("first-contentful-paint")[0]
      const P = window.__fp
      return { origin: performance.timeOrigin, fcp: fcp ? Math.round(fcp.startTime) : null, dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), shifts: P.shifts, snaps: P.snaps, meta: P.meta, at: P.at, cost: P.cost }
    })
    const changes = [...compare(R.meta, R.snaps.parsed, R.snaps.settled, "after parse"), ...compare(R.meta, R.snaps.paint, R.snaps.parsed, "while parsing")]
    /* A picture that came in where its box already was is not a change; one whose box grew is (it is "resized"). */
    const pics = []
    for (const [id, y] of Object.entries(R.snaps.settled ?? {})) { const x = R.snaps.paint?.[id]; if (x && x.src !== undefined && y.inside && !x.in && y.in) pics.push(id) }
    let shots = null
    if (frames.length) {
      const pick = (t) => { const at = R.origin + t; let f = null; for (const x of frames) { if (x.ts <= at) f = x } return f ?? frames[0] }
      const firstAfter = (t) => frames.find((x) => x.ts >= R.origin + t) ?? frames[0]
      const fp = firstAfter(R.fcp ?? 0), dcl = pick(R.dcl), ld = pick(R.load), end = frames.at(-1)
      const w = width, h = vh
      shots = { paint: await bands(Buffer.from(fp.data, "base64"), Buffer.from(end.data, "base64"), w, h), dcl: await bands(Buffer.from(dcl.data, "base64"), Buffer.from(end.data, "base64"), w, h), load: await bands(Buffer.from(ld.data, "base64"), Buffer.from(end.data, "base64"), w, h), frames: frames.length }
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); for (const [k, f] of Object.entries({ "1paint": fp, "2dcl": dcl, "3load": ld, "4settled": end })) writeFileSync(join(SHOTS, `${tag.replace(/[^a-z0-9]+/gi, "_")}_${k}.jpg`), Buffer.from(f.data, "base64")) }
    }
    const cls = R.shifts.reduce((s, e) => s + e.v, 0)
    return { fcp: R.fcp, dcl: R.dcl, load: R.load, at: R.at, cost: R.cost, cls: Math.round(cls * 1000) / 1000, shifts: R.shifts, changes, pictures: pics.length, shots, errors }
  } finally { await ctx.close() }
}

async function one(t) {
  const imported = await importTemplate(`materia/${t.template}`)
  const built = auditSite(imported, t.template, false, { own: true })
  built.site.extraHead = liveNavigationMarkup(); built.site.extraBodyEnd = liveNavigationEnd()
  const cartLines = auditCart(built)
  const post = (html) => asLiveDocument(html).replaceAll("https://fonts.googleapis.com/", FONTS() + "/g/").replaceAll("https://fonts.gstatic.com/", FONTS() + "/f/")
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), { post, cart: cartLines, assetCache: "public, max-age=31536000, immutable" })
  const proxy = createServer(async (req, res) => {
    try {
      const r = await fetch(base + req.url, { headers: { "sec-fetch-dest": req.headers["sec-fetch-dest"] ?? "", cookie: req.headers.cookie ?? "", referer: req.headers.referer ?? "" }, redirect: "manual" })
      const h = {}; r.headers.forEach((v, k) => { if (!/content-length|content-encoding|transfer-encoding|connection/.test(k)) h[k] = v })
      let body = Buffer.from(await r.arrayBuffer())
      if (/text|javascript|json|css|svg/.test(r.headers.get("content-type") ?? "") && body.length > 512) { body = brotliCompressSync(body, { params: { [Z.BROTLI_PARAM_QUALITY]: 5 } }); h["content-encoding"] = "br" }
      res.writeHead(r.status, h); res.end(body)
    } catch (e) { res.writeHead(502); res.end(String(e)) }
  }).listen(0)
  const front = `http://127.0.0.1:${proxy.address().port}`
  const product = built.site.products[0]?.settings?.slug
  const paths = { home: "/?__cart=1", product: `/products/${product}?__cart=1`, collection: "/collections/all?__cart=1", cart: "/cart?__cart=1", page: built.site.blog ? `${built.site.blog.cards[0].path}?__cart=1` : "/pages/about?__cart=1" }
  try {
    for (const width of WIDTHS) for (const p of PAGES) {
      const tag = `${t.slug} ${width} ${p}`
      try {
        const r = await load(front, paths[p], width, tag)
        records.push({ tag, template: t.slug, width, page: p, ...r }); if (process.env.OUT) appendFileSync(process.env.OUT + "l", JSON.stringify(records.at(-1)) + "\n")
        const top = r.changes.filter((c) => c.when === "after parse").length
        console.log(`${tag}: cls ${r.cls} fcp ${r.fcp} dcl ${r.dcl} load ${r.load}, ${top} changes after parse, ${r.changes.length - top} while parsing, bands paint ${r.shots?.paint} load ${r.shots?.load}`)
      } catch (e) { console.log(`${tag}: failed ${String(e).slice(0, 200)}`); records.push({ tag, failed: String(e).slice(0, 200) }) }
    }
  } finally { server.close(); proxy.close() }
}

try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) { const t = queue.shift(); try { await one(t) } catch (e) { console.log(`${t.slug}: ${String(e).slice(0, 300)}`) } } }))
} finally { await browser.close(); fonts.close() }

/* The summary: each change by kind, section type and element, the pages it was seen on. */
const by = new Map()
const add = (key, tag, d) => { const v = by.get(key) ?? { pages: new Set(), eg: [] }; v.pages.add(tag); if (v.eg.length < 3) v.eg.push(`${tag} ${JSON.stringify(d).slice(0, 120)}`); by.set(key, v) }
for (const r of records) {
  if (!r.changes) continue
  for (const c of r.changes) add(`${c.when} ${c.kind} ${c.name}`, r.tag, c.d)
  for (const s of r.shifts) for (const x of s.src) add(`shift ${x.sec} ${x.el}`, r.tag, [s.t, s.v, x.from, x.to])
}
const ranked = [...by].sort((a, b) => b[1].pages.size - a[1].pages.size)
const ok = records.filter((r) => r.changes)
const sum = (f) => ok.reduce((s, r) => s + f(r), 0)
console.log(`\n${ok.length} pages. CLS total ${sum((r) => r.cls).toFixed(3)}, pages with CLS > 0.01: ${ok.filter((r) => r.cls > 0.01).length}, changes after parse ${sum((r) => r.changes.filter((c) => c.when === "after parse").length)}, while parsing ${sum((r) => r.changes.filter((c) => c.when === "while parsing").length)}, pages whose screen differs after load (any band > 5%): ${ok.filter((r) => r.shots?.load.some((b) => b > 5)).length}`)
for (const [k, v] of ranked.slice(0, Number(process.env.TOP ?? 80))) console.log(`${String(v.pages.size).padStart(4)}  ${k}\n        ${v.eg[0]}`)
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ records, ranked: ranked.map(([k, v]) => ({ key: k, pages: v.pages.size, eg: v.eg })) }, null, 1))
