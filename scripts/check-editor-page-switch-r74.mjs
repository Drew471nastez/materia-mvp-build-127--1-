/**
 * ===========================================================================
 *  SWITCHING PAGES AND EDITING IN THE CANVAS, FILMED (round 74)
 * ===========================================================================
 * The owner: "when I switch between different pages in the themes ...
 * website builder editor ... it's just flashing and glitching, and bugging
 * with other sections ... or sometimes rare page reloads, glitches randomly,
 * fully fix". And: "when I add certain blocks ... it bugs the whole theme".
 *
 * The real editor (scripts/render-editor-probe.tsx through
 * scripts/editor-probe-harness.mjs) on the real Materia clothing template,
 * as scripts/check-editor-open-r68.mjs opens it, each page's read answered
 * PAGE_MS late. Then, filmed with the browser's own screencast (every frame
 * it composites) and watched from inside every canvas frame:
 *
 *   switch     Home, Product, Collection, Home, picked in the page menu, the
 *              canvas scrolled down first each time
 *   select     three sections picked in the sections list
 *   block      a block added to Main product
 *   section    a section added to the page
 *   undo/redo  the section taken back and put back
 *
 * Counted, per step and in all:
 *
 *   blank      frames whose canvas is one flat colour (nothing painted)
 *   mixed      frames of the canvas card that show two pages at once (a page
 *              in front partly see through over another) or a document whose
 *              sections belong to another page than its template
 *   loads      documents loaded into canvas frames (each srcdoc or src the
 *              frame was given and loaded); `srcdoc` attributes written
 *   scroll     a new page that did not open at its top; a page that moved
 *              after it was shown with nobody scrolling it
 *   errors     script errors in the canvas frames
 *   twice      a script file run twice in one document, and a section
 *              started (shopify:section:load) without the old one let go
 *   css        a stylesheet a section's markup names that the document has
 *              not loaded, once the step has settled
 *   reloads    navigations of the editor's own window (a whole reload)
 *
 * MEASURED (round 74, before the fixes in this round, then after):
 *
 *   MBPS=3 CPU=2       a block added to Main product: 5 of its stylesheets
 *                      never loaded and 146 of its 218 elements were styled
 *                      otherwise than a fresh drawing, until a reload; after:
 *                      0 and 0. The rest of the theme arriving, nothing
 *                      pressed: a second document loaded over the page on
 *                      screen (1 frame added); after: none. Blank frames 0,
 *                      documents holding two pages 0, editor reloads 0, new
 *                      pages at their top: before and after.
 *   EARLY=1 QUICK=1    Product picked as the canvas came up: the sections
 *   MBPS=3 CPU=4       list named Product beside Home on the canvas for 14
 *                      samples (700 ms; 3.4 s from listed 7.5 s to seen
 *                      10.9 s); after: 1 sample (listed 9.6 s, seen 9.8 s).
 *
 *   node scripts/check-editor-page-switch-r74.mjs           (CPU=2, PAGE_MS=400)
 *   OUT=<dir> node scripts/check-editor-page-switch-r74.mjs  (frames as PNG)
 *   EXPECT=1  fails on any blank, mixed, error, twice, css or reload
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import sharp from "sharp"

const root = process.cwd()
const CPU = Number(process.env.CPU ?? 2)
const PAGE_MS = Number(process.env.PAGE_MS ?? 400)
const TEMPLATE = process.env.TEMPLATE ?? "materia/clothing"
const OUT = process.env.OUT ?? ""
/* The theme's file reads at this many MB/s (0: at once). EARLY=1: the first page is picked as soon as the canvas shows, while the rest of the theme is still coming. */
const MBPS = Number(process.env.MBPS ?? 0)
const EARLY = process.env.EARLY === "1"
const reads = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const dumper = join(root, "scripts/.r74-template-compat.mjs")
execFileSync(process.execPath, [join(root, "node_modules/esbuild/bin/esbuild"), join(root, "scripts/r68-template-compat.ts"), "--bundle", "--platform=node", "--format=esm", `--outfile=${dumper}`, `--alias:@=${root}`, "--log-level=error", "--packages=external"], { stdio: "inherit" })
let theme
try { theme = await (await import(dumper)).load(TEMPLATE) } finally { rmSync(dumper, { force: true }) }
const { bundle, css } = await import("./editor-probe-harness.mjs")
const { filesAnswer } = theme

/* The section types only one page has: a frame holding one of another page's is two pages in one document. */
const typesOf = Object.fromEntries(Object.entries(theme.pages).map(([k, list]) => [k, new Set(list.map((s) => s.type))]))
const ownTypes = {}
for (const k of ["home", "product", "collection"]) {
  ownTypes[k] = [...typesOf[k]].filter((t) => Object.entries(typesOf).every(([o, set]) => o === k || !set.has(t)))
}
/* The section ids only one of the three pages has, for the sections list. */
const idsOf = Object.fromEntries(Object.entries(theme.pages).map(([k, list]) => [k, new Set(list.map((s) => s.id))]))
const ownIds = {}
for (const k of ["home", "product", "collection"]) ownIds[k] = [...idsOf[k]].filter((id) => Object.entries(idsOf).every(([o, set]) => o === k || !set.has(id)))
const PAGE_TYPE = { index: "home", product: "product", collection: "collection" }

const answers = new Map()
const answerFor = (query) => {
  if (!answers.has(query)) answers.set(query, JSON.stringify(filesAnswer(query)))
  return answers.get(query)
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1")
  if (url.pathname === "/") {
    const slim = { settings: theme.settings, pages: theme.pages, sources: {}, files: {} }
    res.writeHead(200, { "Content-Type": "text/html" })
    res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(slim).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";window.PROBE_API_DELAY_MS=60;window.PROBE_PAGE_DELAY_MS=${PAGE_MS};window.PROBE_KEEP_SAVES=true</script><script src="/editor-probe.js"></script></body></html>`)
    return
  }
  if (url.pathname === "/editor-probe.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" })
    res.end(readFileSync(bundle))
    return
  }
  if (url.pathname === "/r68-files") {
    const body = answerFor(url.search)
    /* A round trip, then the answer at MBPS (the database's bytes, as check-editor-open-r68.mjs waits). */
    await sleep(120 + (MBPS ? (body.length / (MBPS * 1e6)) * 1000 : 0))
    reads.push({ query: url.search.slice(0, 60), at: Date.now() })
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(body)
    return
  }
  const asset = url.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
  if (asset) {
    const text = theme.assets[`shopify/assets/${decodeURIComponent(asset[1])}`]
    if (text === undefined) { res.writeHead(404, { "Access-Control-Allow-Origin": "*" }); res.end(); return }
    const name = asset[1]
    await sleep(40)
    res.writeHead(200, { "Content-Type": name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : "text/plain", "Access-Control-Allow-Origin": "*" })
    res.end(text)
    return
  }
  res.writeHead(404)
  res.end()
})
await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
const base = `http://127.0.0.1:${server.address().port}`

/*
  WATCHED FROM INSIDE. Runs in the editor's window and in every canvas frame (a new document script reaches
  sandboxed srcdoc frames too). The editor's window keeps the canvas's frames' attributes and styles every 50 ms;
  a canvas frame says what it holds whenever it changes, and its errors, scripts and section starts, on the console.
*/
const INSTRUMENT = () => {
  const say = (kind, data) => console.log(`R74 ${kind} ${JSON.stringify(data)}`)
  if (window.top === window) {
    const w = window
    w.__r74 = { samples: [], srcdoc: 0, inserted: 0, removed: 0 }
    const watch = () => {
      new MutationObserver((list) => {
        for (const m of list) {
          if (m.type === "attributes" && m.target.tagName === "IFRAME" && m.target.hasAttribute("data-compat-frame") && (m.attributeName === "srcdoc" || m.attributeName === "src")) w.__r74.srcdoc++
          for (const n of m.addedNodes) if (n.nodeType === 1 && ((n.tagName === "IFRAME" && n.hasAttribute("data-compat-frame")) || n.querySelector?.("iframe[data-compat-frame]"))) w.__r74.inserted++
          for (const n of m.removedNodes) if (n.nodeType === 1 && ((n.tagName === "IFRAME" && n.hasAttribute("data-compat-frame")) || n.querySelector?.("iframe[data-compat-frame]"))) w.__r74.removed++
        }
      }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["srcdoc", "src"] })
    }
    if (document.documentElement) watch()
    else document.addEventListener("DOMContentLoaded", watch)
    const pageOf = (f) => {
      const html = f.getAttribute("srcdoc") ?? ""
      const m = /<body[^>]*\sclass="([^"]*)"/.exec(html)
      return m ? (m[1].split(/\s+/).find((c) => c === "index" || c === "product" || c === "collection" || c === "page") ?? "?") : null
    }
    setInterval(() => {
      const card = document.querySelector("[data-compat-canvas]")
      if (!card) return
      const frames = [...card.querySelectorAll("iframe[data-compat-frame]")].map((f) => {
        const cs = getComputedStyle(f)
        let op = 1
        for (let el = f; el && el !== card.parentElement; el = el.parentElement) op *= Number(getComputedStyle(el).opacity)
        const r = f.getBoundingClientRect()
        return { role: f.getAttribute("data-compat-frame"), page: pageOf(f), op: Math.round(op * 100) / 100, vis: cs.visibility, z: cs.zIndex, w: Math.round(r.width), x: Math.round(r.left) }
      })
      const loader = !!document.querySelector(".wb-loading-line")
      /* The sections list beside it, and the page the bar names. */
      const rows = [...document.querySelectorAll("[data-section-row]")].map((r) => r.getAttribute("data-section-row"))
      const named = (document.querySelector("[data-page-switcher]")?.textContent ?? "").trim()
      w.__r74.samples.push({ t: Date.now(), frames, loader, rows, named })
    }, 50)
    return
  }
  /* A canvas frame. */
  const id = Math.random().toString(36).slice(2, 8)
  addEventListener("error", (e) => {
    /* A picture or a file that did not load is not a script error: kept apart. */
    if (!(e instanceof ErrorEvent)) { const t = e.target; say("failed", { id, what: `${t?.tagName ?? "?"} ${String(t?.src ?? t?.href ?? "").split("/").pop()?.slice(0, 80)}` }); return }
    say("error", { id, msg: String(e.message || e.error || "error").slice(0, 200), file: String(e.filename ?? "").split("/").pop()?.slice(0, 60), line: e.lineno })
  }, true)
  addEventListener("unhandledrejection", (e) => say("error", { id, msg: `unhandled: ${String(e.reason?.message ?? e.reason).slice(0, 200)}` }))
  const ran = new Map()
  /* A file the page names twice runs twice on the website too (Materia's popups each name materia-popups.js, which looks after itself): what counts is a script run again once the page is up, by the canvas. */
  let up = false
  addEventListener("load", () => { setTimeout(() => { up = true }, 0) })
  document.addEventListener("load", (e) => {
    const s = e.target
    if (s && s.tagName === "SCRIPT" && s.src && !up) { ran.set(s.src.replace(/[?#].*$/, ""), 1); return }
    /* A section's own file with its data-sid runs for each drawing of it by design (canvas-bridge.ts, ROUND 72), after the old drawing was let go (shopify:section:unload, counted below). */
    if (s && s.tagName === "SCRIPT" && s.src && s.hasAttribute("data-sid")) return
    if (s && s.tagName === "SCRIPT" && s.src) {
      const k = s.src.replace(/[?#].*$/, "")
      ran.set(k, (ran.get(k) ?? 0) + 1)
      if (ran.get(k) > 1) say("twice", { id, src: k.split("/").pop() })
    }
  }, true)
  const live = new Map()
  document.addEventListener("shopify:section:unload", (e) => { const sid = e.detail?.sectionId; if (sid) live.set(sid, (live.get(sid) ?? 1) - 1) }, true)
  document.addEventListener("shopify:section:load", (e) => {
    const sid = e.detail?.sectionId
    if (!sid) return
    const n = (live.get(sid) ?? 0) + 1
    live.set(sid, n)
    if (n > 1) say("doubleload", { id, sid })
  }, true)
  /* DEBUG=1: who turns main-product.css's links off, and each such link followed (how the round 74 cause was found). */
  if (window.__r74debug) try {
    const d = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, "disabled")
    Object.defineProperty(HTMLLinkElement.prototype, "disabled", { configurable: true, get() { return d.get.call(this) }, set(v) { if (/main-product/.test(this.getAttribute("href") ?? "")) say("link", { id, what: `disabled = ${v} from ${new Error().stack.split("\n").slice(2, 6).join(" <- ").replace(/https?:[^ )]*\//g, "")}` }); d.set.call(this, v) } })
    const sa = Element.prototype.setAttribute
    Element.prototype.setAttribute = function (n, v) { if (n === "disabled" && this.tagName === "LINK") say("link", { id, what: `setAttribute disabled from ${new Error().stack.split("\n").slice(2, 6).join(" <- ").replace(/https?:[^ )]*\//g, "")}` }); return sa.call(this, n, v) }
    const ta = Element.prototype.toggleAttribute
    Element.prototype.toggleAttribute = function (n, f) { if (n === "disabled" && this.tagName === "LINK") say("link", { id, what: `toggleAttribute disabled from ${new Error().stack.split("\n").slice(2, 6).join(" <- ").replace(/https?:[^ )]*\//g, "")}` }); return ta.call(this, n, f) }
  } catch { /* none */ }
  if (window.__r74debug) {
    const watchLinks = () => new MutationObserver((list) => {
      for (const m of list) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1 || n.tagName !== "LINK" || !/main-product\.css/.test(n.getAttribute("href") ?? "")) continue
          let ev = "none"
          n.addEventListener("load", () => { ev = `load (sheet then ${!!n.sheet}, ${n.getAttribute("rel")}, ${n.media})` })
          new MutationObserver((ms) => { for (const x of ms) say("link", { id, what: `attr ${x.attributeName} -> ${n.getAttribute(x.attributeName)}` }) }).observe(n, { attributes: true })
          n.addEventListener("error", () => { ev = "error" })
          const t0 = Date.now()
          say("link", { id, what: "added", sl: n.hasAttribute("data-sl"), parent: n.parentNode?.nodeName })
          setTimeout(() => say("link", { id, what: `after 2s: sheet ${!!n.sheet}, event ${ev}, connected ${n.isConnected}, rel ${n.getAttribute("rel")}, ${n.outerHTML.slice(0, 160)}` }), 2000)
          void t0
        }
        for (const n of m.removedNodes) if (n.nodeType === 1 && n.tagName === "LINK" && /main-product\.css/.test(n.getAttribute("href") ?? "")) say("link", { id, what: "removed", sl: n.hasAttribute("data-sl"), from: m.target.nodeName })
      }
    }).observe(document, { childList: true, subtree: true })
    watchLinks()
  }
  let last = ""
  let lastScroll = -1
  const look = () => {
    const b = document.body
    if (!b) return
    const page = ["index", "product", "collection", "page"].find((c) => b.classList.contains(c)) ?? "?"
    const types = [...new Set([...document.querySelectorAll(".shopify-section[data-section-type]")].map((s) => s.getAttribute("data-section-type")))].sort().join(",")
    const key = `${page}|${types}`
    const y = Math.round(scrollY)
    if (key !== last || Math.abs(y - lastScroll) > 2) {
      last = key
      lastScroll = y
      say("doc", { id, t: Date.now(), page, types, y })
    }
  }
  setInterval(look, 50)
  addEventListener("load", () => {
    look()
    /* Every stylesheet the page names, and whether it holds rules: one named and not loaded is a section without its look. */
    const missing = () => [...document.querySelectorAll('link[rel="stylesheet"][href]')].filter((l) => { try { return !l.sheet && !l.disabled } catch { return false } }).map((l) => `${l.getAttribute("href").split("/").pop().replace(/\?.*/, "")}${l.media && l.media !== "all" ? ` media=${l.media}` : ""} in ${l.parentElement?.tagName ?? "?"}${l.closest(".shopify-section") ? ` #${l.closest(".shopify-section").id}` : ""}`)
    window.__r74missing = missing
    say("loaded", { id, t: Date.now() })
  })
}

/* What a section looks like: each element's tag, its classes that are not states, and the styles a stylesheet sets. */
const LOOK = (ids) => {
  const props = ["display", "position", "color", "background-color", "font-size", "font-weight", "padding-top", "padding-left", "margin-top", "border-top-width", "grid-template-columns", "flex-direction", "text-align", "gap"]
  const out = {}
  for (const id of ids) {
    /* "type:x": the section of that type (one added: its id is the editor's, made again for a fresh drawing). */
    const sec = id.startsWith("type:") ? document.querySelector(`.shopify-section[data-section-type="${id.slice(5)}"]`) : document.getElementById(`shopify-section-${id}`)
    if (!sec) { out[id] = null; continue }
    out[id] = [sec, ...sec.querySelectorAll("*")].slice(0, 600).filter((el) => !/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(el.tagName)).map((el) => {
      const cs = getComputedStyle(el)
      return `${el.tagName}.${typeof el.className === "string" ? el.className.split(/\s+/).filter((c) => !/active|loaded|is-|show|open|init|animat|reveal|aos|visible|armed|offscreen|in-view/i.test(c)).sort().join(".") : ""}|${props.map((p) => cs.getPropertyValue(p)).join(";")}`
    })
  }
  return out
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const report = { steps: [] }
let broken = 0
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  const cdp = await page.createCDPSession()
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ } })
  if (process.env.DEBUG) await page.evaluateOnNewDocument(() => { window.__r74debug = true })
  await page.evaluateOnNewDocument(INSTRUMENT)

  /* What the canvas frames say. */
  const events = []
  page.on("console", (m) => {
    const text = m.text()
    if (process.env.DEBUG && text.startsWith("R74DBG")) console.log("        " + text.slice(0, 600))
    if (!text.startsWith("R74 ")) return
    const sp = text.indexOf(" ", 4)
    try { events.push({ kind: text.slice(4, sp), at: Date.now(), ...JSON.parse(text.slice(sp + 1)) }) } catch { /* cut */ }
  })
  const mainErrors = []
  page.on("pageerror", (e) => { mainErrors.push(String(e.message ?? e).slice(0, 200)); if (process.env.DEBUG) console.log("        editor error stack:", String(e.stack ?? "").split("\n").slice(0, 8).join(" | ")) })
  /* The canvas's own exceptions, with their place (an error event in a frame says only "Script error." for a script from another origin). */
  cdp.on("Runtime.exceptionThrown", (e) => { if (process.env.DEBUG) { const d = e.exceptionDetails; console.log("        exception:", d.exception?.description?.split("\n").slice(0, 4).join(" | ") ?? d.text, d.url?.split("/").pop(), d.lineNumber) } })
  await cdp.send("Runtime.enable")
  if (process.env.NETLOG) {
    await cdp.send("Network.enable")
    const urls = new Map()
    cdp.on("Network.requestWillBeSent", (e) => { if (/main-product\.css/.test(e.request.url)) { urls.set(e.requestId, e.request.url); console.log("        net ask", e.requestId, e.request.url.slice(-50), e.initiator?.type, e.frameId?.slice(0, 6)) } })
    cdp.on("Network.responseReceived", (e) => { if (urls.has(e.requestId)) console.log("        net answer", e.requestId, e.response.status, e.response.mimeType) })
    cdp.on("Network.loadingFailed", (e) => { if (urls.has(e.requestId)) console.log("        net failed", e.requestId, e.errorText, e.blockedReason ?? "", e.corsErrorStatus ? JSON.stringify(e.corsErrorStatus) : "") })
    cdp.on("Network.loadingFinished", (e) => { if (urls.has(e.requestId)) console.log("        net done", e.requestId) })
  }
  /* A new document in the editor's own window (Page.frameNavigated; a history entry pushed is navigatedWithinDocument, not this). */
  let navigations = 0
  cdp.on("Page.frameNavigated", (e) => { if (!e.frame.parentId) navigations++ })
  await cdp.send("Page.enable")
  let frameLoads = 0
  /* The canvas's own frames, not the frames a theme's section has inside its page (a video, a map). */
  /*
    A document loaded into one of the canvas's frames (Page.frameNavigated: a new document; a theme's own
    history.replaceState is navigatedWithinDocument and not counted). The canvas's frames are srcdoc frames of the
    editor's window; a frame a section has inside its page (a video, a map) is not one of them.
  */
  cdp.on("Page.frameNavigated", (e) => {
    if (e.frame.parentId && e.frame.parentId === page.mainFrame()._id && e.frame.url === "about:srcdoc") {
      frameLoads++
      if (process.env.DEBUG) console.log("        canvas frame loaded")
    }
  })

  await page.goto(base, { waitUntil: "domcontentloaded" })
  const openNavigations = navigations
  /* Open: the canvas shown, then the rest of the open settled. */
  await page.waitForFunction(() => !document.querySelector(".wb-loading-line") && !!document.querySelector("iframe[data-compat-frame='front']"), { timeout: 180_000, polling: 200 })
  await sleep(300)

  /* THE FILM: the canvas card's box, every composited frame. */
  const box = await page.evaluate(() => { const r = document.querySelector("[data-compat-canvas]").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })
  let film = []
  cdp.on("Page.screencastFrame", (f) => {
    /* Half size JPEG, at most 600 a step: a step that never settles must not take the probe's memory with it. */
    if (film.length < 600) film.push({ t: f.metadata.timestamp * 1000, data: f.data })
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, everyNthFrame: 1, maxWidth: 720, maxHeight: 450 })

  const frontFrame = async () => {
    const h = await page.$("iframe[data-compat-frame='front']")
    return h ? h.contentFrame() : null
  }
  const scrollCanvas = async (y) => {
    const f = await frontFrame()
    await f?.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y).catch(() => {})
  }
  let clickedAt = 0
  const pickPage = async (key) => {
    /* The menu from the last pick closed first, then opened. */
    await page.waitForFunction(() => !document.querySelector("[data-page-list]"), { timeout: 3000 }).catch(() => {})
    for (let i = 0; i < 3; i++) {
      await page.click("[data-page-switcher]")
      if (await page.waitForSelector("[data-page-list]", { visible: true, timeout: 4000 }).then(() => true, () => false)) break
    }
    await sleep(300)
    /* Its group opened first, as a person would. */
    await page.evaluate(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
    await sleep(300)
    if (!(await page.$(`[data-page-row="${key}"]`))) {
      /* The menu was still closing from the last pick: opened again. */
      await page.keyboard.press("Escape")
      await sleep(400)
      await page.click("[data-page-switcher]")
      await sleep(500)
      await page.evaluate(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
      await page.waitForSelector(`[data-page-row="${key}"]`, { timeout: 10_000 })
    }
    await page.evaluate((key) => document.querySelector(`[data-page-row="${key}"]`)?.scrollIntoView({ block: "center" }), key)
    await sleep(150)
    clickedAt = Date.now()
    await page.click(`[data-page-row="${key}"]`)
  }
  /* Settled: the front frame holds `want`'s page type, nothing behind it, and nothing changed for a second. */
  const settle = async (want, ms = 1500) => {
    const start = Date.now()
    let stableSince = 0
    let prev = ""
    while (Date.now() - start < 45_000) {
      const s = await page.evaluate(() => {
        const fr = [...document.querySelectorAll("[data-compat-canvas] iframe[data-compat-frame]")].map((f) => f.getAttribute("data-compat-frame")).join(",")
        return { fr, loader: !!document.querySelector(".wb-loading-line") }
      })
      const f = await frontFrame()
      const doc = f ? await f.evaluate(() => ({ cls: document.body?.className ?? "", n: document.querySelectorAll(".shopify-section").length })).catch(() => null) : null
      const ok = doc && (!want || doc.cls.split(/\s+/).includes(want)) && !s.loader
      const key = `${s.fr}|${doc?.n}|${doc?.cls}`
      if (ok && key === prev) { if (!stableSince) stableSince = Date.now() } else stableSince = 0
      prev = key
      if (stableSince && Date.now() - stableSince >= ms) return true
      await sleep(150)
    }
    console.log(`        (not settled: ${prev})`)
    return false
  }

  const step = async (name, act, want) => {
    const t0 = Date.now()
    const ev0 = events.length
    const s0 = await page.evaluate(() => ({ samples: window.__r74.samples.length, srcdoc: window.__r74.srcdoc, inserted: window.__r74.inserted }))
    const nav0 = navigations
    const loads0 = frameLoads
    const err0 = mainErrors.length
    film = []
    await act()
    const settled = await settle(want)
    const t1 = Date.now()
    const frames = film
    const win = await page.evaluate((n) => ({ samples: window.__r74.samples.slice(n), srcdoc: window.__r74.srcdoc, inserted: window.__r74.inserted }), s0.samples)
    const ev = events.slice(ev0)
    /* Pixels: a frame of the card that is one flat colour is blank. */
    let blank = 0
    const shots = []
    for (const [i, f] of frames.entries()) {
      const img = sharp(Buffer.from(f.data, "base64")).extract({ left: Math.round(box.x / 2) + 2, top: Math.round(box.y / 2) + 2, width: Math.round(box.w / 2) - 4, height: Math.round(box.h / 2) - 4 })
      const st = await img.clone().stats()
      const spread = st.channels.slice(0, 3).reduce((s, c) => s + c.stdev, 0) / 3
      /* JPEG noise on a flat sheet stays under 3. */
      if (spread < 3) blank++
      if (OUT) shots.push({ i, img, spread })
    }
    if (OUT) {
      mkdirSync(OUT, { recursive: true })
      for (const s of shots) await s.img.png().toFile(join(OUT, `${name}-${String(s.i).padStart(3, "0")}${s.spread < 3 ? "-blank" : ""}.png`))
    }
    film = []
    /* Two pages at once on the card: a frame of another page under one not fully opaque, both seen. */
    let mixedCard = 0
    for (const s of win.samples) {
      const seen = s.frames.filter((f) => f.op > 0.02 && f.vis !== "hidden" && f.w > 0 && f.x > -5000)
      const pages = new Set(seen.map((f) => f.page))
      if (pages.size > 1 && seen.some((f) => f.op < 0.98)) { mixedCard++; if (process.env.DEBUG) console.log("        mixed sample", JSON.stringify(s)) }
    }
    /* When the page asked for was the one seen (the top opaque frame), and when the list named it. */
    const wantPage = PAGE_TYPE[want === "index" ? "index" : want]
    const seenAt = win.samples.find((s) => { const f = s.frames.filter((x) => x.op > 0.98 && x.vis !== "hidden" && x.x > -5000 && x.w > 0).sort((a, b) => Number(b.z) - Number(a.z))[0]; return f && PAGE_TYPE[f.page] === wantPage })?.t
    const listAt = win.samples.find((s) => ownIds[wantPage]?.some((id) => s.rows.includes(id)))?.t
    /* The sections list naming another page's sections than the page in front on the canvas (each page's own section ids). */
    let listOff = 0
    for (const s of win.samples) {
      const front = s.frames.filter((f) => f.op > 0.98 && f.vis !== "hidden" && f.x > -5000 && f.w > 0).sort((a, b) => Number(b.z) - Number(a.z))[0]
      const shown = front ? PAGE_TYPE[front.page] : null
      if (!shown || !s.rows.length) continue
      if (Object.entries(ownIds).some(([k, ids]) => k !== shown && ids.some((id) => s.rows.includes(id)))) { listOff++; if (process.env.DEBUG) console.log(`        list off: canvas ${shown}, list ${s.rows.filter((r) => !/popup|top_bar|header|footer|mobile|order_notif|custom-colors/.test(r)).join(",")}, bar "${s.named}", frames ${s.frames.map((f) => `${f.role}:${f.page}:${f.op}`).join(" ")}`) }
    }
    /* A document holding another page's own sections. */
    const docs = ev.filter((e) => e.kind === "doc")
    let mixedDoc = 0
    for (const d of docs) {
      const mine = PAGE_TYPE[d.page]
      if (!mine) continue
      const types = d.types.split(",")
      if (Object.entries(ownTypes).some(([k, own]) => k !== mine && own.some((t) => types.includes(t)))) mixedDoc++
    }
    /* Scroll: where the front document was once the step settled; a move after its last change of content that nobody made. */
    const f = await frontFrame()
    const endY = f ? await f.evaluate(() => Math.round(scrollY)).catch(() => null) : null
    const missing = f ? await f.evaluate(() => (window.__r74missing ? window.__r74missing() : [])).catch(() => []) : []
    if (process.env.DEBUG && missing.length && f) console.log("        missing outer:", JSON.stringify(await f.evaluate(() => new Promise((done) => {
      const l = [...document.querySelectorAll('link[rel="stylesheet"][href]')].find((x) => !x.sheet)
      const info = { outer: l.outerHTML.slice(0, 200), idx: [...document.head.children].indexOf(l), of: document.head.children.length, onload: typeof l.onload }
      const c = l.cloneNode(true)
      c.onload = () => done({ ...info, clone: "loads " + !!c.sheet })
      c.onerror = () => done({ ...info, clone: "error" })
      l.after(c)
      setTimeout(() => done({ ...info, clone: "no answer" }), 4000)
    }))))
    if (process.env.DEBUG && missing.length && f) console.log("        missing detail:", JSON.stringify(await f.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"][href]')].filter((l) => !l.sheet).slice(0, 3).map((l) => ({ attr: l.getAttribute("href"), href: l.href, sl: l.hasAttribute("data-sl"), res: performance.getEntriesByName(l.href).map((e) => e.responseStatus ?? e.duration), inSheets: [...document.styleSheets].filter((x) => x.href === l.href).length, connected: l.isConnected, parent: l.parentNode?.nodeName, rel: l.rel, type: l.type, media: l.media, disabled: l.disabled })))), JSON.stringify(await f.evaluate(() => new Promise((done) => { const href = [...document.querySelectorAll('link[rel="stylesheet"][href]')].find((l) => !l.sheet)?.href; if (!href) return done("none"); const t = document.createElement("link"); t.rel = "stylesheet"; t.href = href; t.onload = () => done(`loads: sheet ${!!t.sheet}`); t.onerror = () => done("error"); document.head.appendChild(t); setTimeout(() => done("no answer in 4s"), 4000) }))))
    const r = {
      name,
      ms: t1 - t0,
      settled,
      frames: frames.length,
      blank,
      mixedCard,
      mixedDoc,
      listOff,
      seenMs: seenAt && clickedAt >= t0 ? seenAt - clickedAt : null,
      listMs: listAt && clickedAt >= t0 ? listAt - clickedAt : null,
      loads: frameLoads - loads0,
      srcdoc: win.srcdoc - s0.srcdoc,
      inserted: win.inserted - s0.inserted,
      endY,
      failed: ev.filter((e) => e.kind === "failed").map((e) => e.what),
      errors: ev.filter((e) => e.kind === "error").map((e) => `${e.msg} (${e.file}:${e.line})`).concat(mainErrors.slice(err0).map((m) => `editor: ${m}`)),
      twice: ev.filter((e) => e.kind === "twice").map((e) => e.src),
      doubleload: ev.filter((e) => e.kind === "doubleload").map((e) => e.sid),
      missingCss: missing,
      reloads: navigations - nav0,
    }
    report.steps.push(r)
    console.log(`  ${name.padEnd(22)} ${String(r.ms).padStart(5)} ms${settled ? "" : " (never settled)"}  seen ${r.seenMs ?? "-"} ms, listed ${r.listMs ?? "-"} ms, frames ${r.frames}, blank ${r.blank}, crossfade ${r.mixedCard}, mixed ${r.mixedDoc}, list off ${r.listOff}, frame loads ${r.loads} (srcdoc set ${r.srcdoc}, frames added ${r.inserted}), scroll ${r.endY}, errors ${r.errors.length}, twice ${r.twice.length + r.doubleload.length}, css missing ${r.missingCss.length}, reloads ${r.reloads}`)
    for (const e of r.errors.slice(0, 5)) console.log(`        error: ${e}`)
    if (r.failed.length) console.log(`        not loaded: ${[...new Set(r.failed)].slice(0, 6).join(", ")}`)
    if (process.env.DEBUG) for (const e of ev.filter((x) => x.kind === "link")) console.log(`        link ${e.id} ${e.what} ${e.sl ?? ""} ${e.parent ?? e.from ?? ""}`)
    for (const e of r.twice.slice(0, 5)) console.log(`        script run twice: ${e}`)
    for (const e of r.doubleload.slice(0, 5)) console.log(`        section started twice: ${e}`)
    if (r.missingCss.length) console.log(`        css not loaded: ${r.missingCss.slice(0, 6).join(", ")}`)
    return r
  }

  console.log(`\nMateria ${TEMPLATE} at 1440px, CPU slowed ${CPU}x, a page's read ${PAGE_MS} ms, theme reads ${MBPS ? `at ${MBPS} MB/s` : "at once"}${EARLY ? ", the first page picked as the canvas shows" : ""} (editor window navigations at open: ${openNavigations})`)
  /*
    Nothing pressed: the open's last reads come in (the rest of the theme's sections) while the home page is on
    screen. Nothing on it changed, so it should not be loaded again.
  */
  if (!EARLY) {
    await step("the rest of the theme comes in", async () => {
      const t = Date.now()
      while (!reads.some((r) => r.query.includes("rest=")) && Date.now() - t < 60_000) await sleep(200)
      await sleep(1500)
    }, "index")
  }
  const QUICK = process.env.QUICK === "1"
  for (const [key, cls] of QUICK ? [["product", "product"]] : [["product", "product"], ["collection", "collection"], ["home", "index"]]) {
    if (!(EARLY && key === "product")) {
      await scrollCanvas(1400)
      await sleep(600)
    }
    await step(`switch to ${key}`, () => pickPage(key), cls)
  }
  /* And again: kept pages come back from memory. */
  if (!QUICK) {
    await scrollCanvas(1400)
    await sleep(600)
    await step("switch to product again", () => pickPage("product"), "product")
  }

  /* Back to the sections list from a section's settings. */
  const snap = async (name) => { if (OUT) { mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: join(OUT, `editor-${name}.png`) }) } }
  const back = async () => {
    for (let i = 0; i < 3; i++) {
      const has = await page.evaluate(() => { const b = [...document.querySelectorAll("[data-panel-back] > button")].find((x) => x.getBoundingClientRect().width > 0); b?.click(); return !!b })
      if (!has) break
      await sleep(500)
    }
  }
  /* Select three sections in the list. */
  const rows = await page.$$eval("[data-section-row]", (els) => els.map((e) => e.getAttribute("data-section-row")).filter(Boolean))
  for (const id of QUICK ? [] : rows.filter((x) => /main|related|image_text/.test(x)).slice(0, 3)) {
    await step(`select ${id}`, async () => { await page.evaluate((id) => { const el = document.querySelector(`[data-section-row="${id}"]`); el?.scrollIntoView({ block: "center" }); el?.click() }, id) }, "product")
    await snap(`selected-${id}`)
    await back()
    await snap(`back-${id}`)
  }

  /* What sections look like as the edits left them, by id. */
  const inPlace = {}
  /* A block added to Main product. */
  /* Its blocks opened under it in the list, and their Add block row. */
  await back()
  await page.evaluate(() => { if (document.querySelector('[data-section-blocks="main"]')) return; const el = document.querySelector('[data-section-expand="main"]'); el?.scrollIntoView({ block: "center" }); el?.click() })
  await sleep(1200)
  const addAt = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-section-blocks="main"] [data-add-block]')].filter((e) => e.getBoundingClientRect().width > 0)
    const el = all[all.length - 1]
    el?.scrollIntoView({ block: "center" })
    el?.setAttribute("data-r74-add", "")
    return all.length
  })
  if (process.env.DEBUG) console.log(`        add block rows: ${addAt}, blocks open: ${await page.$$eval("[data-section-blocks]", (x) => x.map((e) => e.getAttribute("data-section-blocks") + ":" + e.querySelectorAll("[data-add-block]").length).join(","))}, expanders: ${await page.$$eval("[data-section-expand]", (x) => x.map((e) => e.getAttribute("data-section-expand")).join(","))}`)
  if (addAt) {
    await sleep(300)
    await page.click("[data-r74-add]")
    await page.waitForSelector("[data-block-picker-list] [role='option']", { timeout: 15_000 }).catch(() => {})
    await sleep(800)
    const choice = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("[data-block-picker-list] [role='option']")].filter((r) => r.getAttribute("aria-disabled") !== "true")
      const pick = rows.find((r) => /countdown|badge|table|pair|payment/i.test(r.getAttribute("data-block-choice") ?? "")) ?? rows[0]
      return pick ? `${pick.getAttribute("data-block-choice")}|${pick.getAttribute("data-preset")}` : null
    })
    console.log(`  (block chosen: ${choice})`)
    if (choice) {
      const [c, p] = choice.split("|")
      await step(`add block ${c}`, async () => {
        await page.evaluate((c, p) => {
          const row = [...document.querySelectorAll("[data-block-picker-list] [role='option']")].find((r) => r.getAttribute("data-block-choice") === c && r.getAttribute("data-preset") === p)
          row?.click()
          /* A row is chosen by a click; a desktop picker adds on a second click or Enter. */
          row?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
        }, c, p)
      }, "product")
      /* Main product as the block left it, changed in place: compared with a fresh drawing at the end. */
      const f = await frontFrame()
      if (f) inPlace.main = (await f.evaluate(LOOK, ["main"]).catch(() => ({}))).main
    }
  } else console.log("  (Main product has no Add block row here)")
  await page.keyboard.press("Escape")
  await sleep(400)

  /* A section added at the end of the template, from the library. */
  await back()
  const addSection = await page.evaluate(() => {
    /* In the page's own sections (the template), not the header's: those are every page's, saved by another route. */
    const all = [...document.querySelectorAll('[data-section-group="template"] [data-add-section]')].filter((e) => e.getBoundingClientRect().width > 0)
    const el = all[0]
    el?.scrollIntoView({ block: "center" })
    el?.setAttribute("data-r74-add-section", "")
    return !!el
  })
  let added = null
  if (addSection) {
    await sleep(300)
    await page.click("[data-r74-add-section]")
    await page.waitForFunction(() => document.querySelectorAll("[data-library-card]").length >= 10, { timeout: 30_000 }).catch(() => {})
    await sleep(1200)
    const card = await page.evaluate((want) => {
      const cards = [...document.querySelectorAll("[data-section-library] [data-library-card]")].filter((c) => !c.hidden)
      const pick = cards.find((c) => new RegExp(want, "i").test(c.getAttribute("data-library-card") ?? "")) ?? cards[0]
      pick?.scrollIntoView({ block: "center" })
      pick?.setAttribute("data-r74-card", "")
      return pick ? pick.getAttribute("data-library-card") : null
    }, process.env.SECTION ?? "before-after|benefits-showcase|countdown")
    console.log(`  (section chosen: ${card})`)
    if (card) {
      await sleep(300)
      const idsIn = async () => { const f = await frontFrame(); return f ? f.evaluate(() => [...document.querySelectorAll(".shopify-section[id]")].map((x) => x.id.replace("shopify-section-", ""))).catch(() => []) : [] }
      const idsBefore = await idsIn()
      await step(`add section ${card}`, async () => { await page.click("[data-r74-card]") }, "product")
      added = (await idsIn()).find((r) => !idsBefore.includes(r)) ?? null
      await page.keyboard.press("Escape")
      await sleep(300)
      await back()
      /* Taken back, and put back. */
      await step("undo", async () => { await page.click('button[aria-label="Undo"]') }, "product")
      await step("redo", async () => { await page.click('button[aria-label="Redo"]') }, "product")
      /* The section as the add, the undo and the redo left it. */
      const f = await frontFrame()
      if (f && added) inPlace[`type:${card}`] = (await f.evaluate(LOOK, [`type:${card}`]).catch(() => ({})))[`type:${card}`]
    }
  } else console.log("  (no Add section row here)")

  /* Pages picked one after another, each before the last has come in. */
  await page.keyboard.press("Escape")
  await scrollCanvas(900)
  await sleep(400)
  await step("collection, home, product in a row", async () => { await pickPage("collection"); await pickPage("home"); await pickPage("product") }, "product")

  /*
    THE SAME PAGE, DRAWN FRESH. What a section added or changed in place looks like, against the same page drawn
    whole when the editor is opened again on it: a stylesheet or a script the new markup needed and the change did
    not bring shows here as elements styled differently.
  */
  const watchIds = Object.keys(inPlace)
  /* The saves made, and the editor opened again on the product page. */
  await sleep(3000)
  if (process.env.DEBUG) console.log("        saved before reopening:", await page.evaluate(() => { try { const k = JSON.parse(sessionStorage.getItem("probe-saves") ?? "{}"); return Object.entries(k).map(([p, l]) => `${p}: ${l.map((x) => x.type).filter((t) => !/popup|top-bar|header|footer|mobile/.test(t)).join(",")}`).join(" | ") } catch (e) { return String(e) } }))
  await page.evaluate(() => { const u = new URL(location.href); u.searchParams.set("page", "product"); location.href = u.href })
  await page.waitForFunction(() => !document.querySelector(".wb-loading-line") && !!document.querySelector("iframe[data-compat-frame='front']"), { timeout: 180_000, polling: 200 }).catch(() => {})
  await settle("product")
  await sleep(2500)
  const f2 = await frontFrame()
  const fresh = f2 ? await f2.evaluate(LOOK, watchIds).catch(() => ({})) : {}
  if (process.env.DEBUG && f2) console.log("        fresh drawing holds:", await f2.evaluate(() => [...document.querySelectorAll(".shopify-section[data-section-type]")].map((x) => x.getAttribute("data-section-type")).filter((t) => !/popup|top-bar|header|footer|mobile/.test(t)).join(",")), "| editor list:", await page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].map((r) => r.getAttribute("data-section-row")).join(",")))
  report.look = {}
  for (const id of watchIds) {
    const a = inPlace[id]
    const b = fresh[id]
    if (!a || !b) { report.look[id] = { inPlace: !!a, fresh: !!b }; console.log(`  ${id}: in place ${a ? a.length : "missing"}, fresh ${b ? b.length : "missing"}`); continue }
    const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map())
    const ca = count(a)
    const cb = count(b)
    let differ = 0
    const examples = []
    for (const [k, n] of cb) { const d = n - (ca.get(k) ?? 0); if (d > 0) { differ += d; if (examples.length < 4) examples.push(k.slice(0, 160)) } }
    report.look[id] = { elements: b.length, differ, examples }
    console.log(`  ${id}: ${b.length} elements fresh, ${differ} styled otherwise in place${examples.length ? `\n        ${examples.join("\n        ")}` : ""}`)
  }
  report.reopenNavigations = 1

  report.navigations = navigations - openNavigations - 1
  report.mainErrors = mainErrors
  await cdp.send("Page.stopScreencast").catch(() => {})
  const sum = (k) => report.steps.reduce((s, r) => s + (Array.isArray(r[k]) ? r[k].length : r[k] ?? 0), 0)
  const unstyled = Object.values(report.look ?? {}).reduce((s2, l) => s2 + (l.differ ?? 0), 0)
  console.log(`\nR74 in all: blank ${sum("blank")}, mixed ${sum("mixedDoc") + sum("listOff")} (crossfades after the new page loaded ${sum("mixedCard")}), frame loads ${sum("loads")}, errors ${sum("errors")}, twice ${sum("twice") + sum("doubleload")}, css missing ${sum("missingCss")}, styled otherwise than a fresh draw ${unstyled}, editor reloads ${report.navigations}, new pages not at the top ${report.steps.filter((r) => r.name.startsWith("switch") && r.endY > 4).length}`)
  if (process.env.REPORT) writeFileSync(process.env.REPORT, JSON.stringify(report, null, 1))
  if (process.env.EXPECT) {
    const bad = sum("blank") + sum("listOff") + sum("mixedDoc") + sum("errors") + sum("twice") + sum("doubleload") + sum("missingCss") + report.navigations
    if (bad) broken++
    console.log(`  ${bad ? "FAIL" : "ok  "}  nothing blank, mixed, erroring, run twice, unstyled or reloaded`)
  }
} finally {
  await browser.close()
  server.close()
}
process.exit(broken ? 1 : 0)
