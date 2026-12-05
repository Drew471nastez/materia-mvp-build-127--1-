/**
 * ===========================================================================
 *  THE EDITOR, USED FAST AND OFTEN, AND EVERYTHING THAT WENT WRONG (round 82)
 * ===========================================================================
 * The owner: "make the overall website builder more stable".
 *
 * The real editor (scripts/render-editor-probe.tsx through editor-probe-
 * harness.mjs) on Materia templates and on a native Storelib theme, at 1280
 * and 390, against a store this script keeps itself (PROBE_STORE): the
 * install, every page's draft, the theme settings, sync-global and Publish
 * answered with the routes' own versions and 409s (lib/website-builder/
 * draft-version.ts), so a save survives a reload and two tabs share a draft.
 *
 * What a creator does, quickly and over and over: switch pages; add, remove,
 * duplicate and move sections; add and remove blocks; type into a text
 * setting and change a colour; upload a picture; undo and redo in bursts;
 * phone and desktop preview; open Add section and Add block and close them;
 * Save; Publish; reload; a second tab saving the same page.
 *
 * Recorded, each against the action it happened in:
 *   errors     uncaught errors in the editor, its error boundary, console errors
 *   requests   answers of 400 and over (a 409 in the two tab step is expected and kept apart)
 *   flashes    screencast frames of the canvas that are one flat colour while an action runs
 *   lost       the page after a reload differs from what was saved, or the server's draft
 *              differs from what the editor showed once it said Saved
 *   undo       an undo or redo that does not bring back the list it should
 *   long       main thread tasks over 200 ms
 *   memory     JS heap after a forced collection, at the start and after every action
 *   stuck      a spinner, or Saving / Publishing, still on screen 12 s after an action
 *
 *   node scripts/check-editor-stress-r82.mjs
 *     TEMPLATES=merch,clothing,posters,default,space,native   WIDTHS=1280,390
 *     ACTIONS=200   SEED=1   OUT=<dir> (screenshots, report.json)   EXPECT=1 (exit 1 on any problem)
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import sharp from "sharp"

const root = process.cwd()
const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,posters,default,space,native").split(",")
const WIDTHS = (process.env.WIDTHS ?? "1280,390").split(",").map(Number)
const ACTIONS = Number(process.env.ACTIONS ?? 200)
const OUT = process.env.OUT ?? ""
const SEED = Number(process.env.SEED ?? 1)
const STEPS = process.env.STEPS ? process.env.STEPS.split(",") : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
if (OUT) mkdirSync(OUT, { recursive: true })

const dumper = join(root, `scripts/.r82-stress-store-${process.pid}.mjs`)
execFileSync(process.execPath, [join(root, "node_modules/esbuild/bin/esbuild"), join(root, "scripts/r82-stress-store.ts"), "--bundle", "--platform=node", "--format=esm", `--outfile=${dumper}`, `--alias:@=${root}`, "--log-level=error", "--packages=external"], { stdio: "inherit" })
let lib
try { lib = await import(dumper) } finally { rmSync(dumper, { force: true }) }
const { bundle, css } = await import("./editor-probe-harness.mjs")
const PNG = readFileSync(join(root, "public", (await import("node:fs")).readdirSync(join(root, "public")).find((f) => f.endsWith(".png")) ?? "favicon.ico"))

/* ── the store ────────────────────────────────────────────────────────── */
function newStore(theme) {
  const pages = {}
  for (const [k, list] of Object.entries(theme.pages)) pages[k] = { sections: list, draft_sections: null }
  return { settings: { settings: theme.settings, draft_settings: null }, pages, status: "draft", saves: 0, conflicts: 0 }
}
const draftOf = (row) => (row ? row.draft_sections ?? row.sections ?? [] : [])

function storeServer(themeFor) {
  /** One store per run; replaced between runs (`reset`). */
  let theme = null
  const hooks = { onRead: null }
  let store = null
  const failed = []
  const answers = new Map()
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1")
    const body = await new Promise((ok) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => ok(b)) })
    const send = (status, value, type = "application/json") => {
      if (status >= 400 && !url.pathname.startsWith("/up/")) failed.push({ status, what: `${req.method} ${url.pathname}${url.search.slice(0, 40)}`, at: Date.now() })
      res.writeHead(status, { "Content-Type": type.replace("; raw", ""), "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" })
      res.end(type === "application/json" ? JSON.stringify(value) : value)
    }
    if (url.pathname === "/") {
      const compat = theme.native ? null : { settings: theme.settings, pages: theme.pages, sources: {}, files: {} }
      return send(200, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;${compat ? `window.PROBE_COMPAT=${JSON.stringify(compat).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";` : ""}${process.env.NOSTORE ? "" : "window.PROBE_STORE=location.origin;"}window.PROBE_API_DELAY_MS=40;window.PROBE_UPLOAD_URL=location.origin+"/up/";window.PROBE_UPLOAD_MS=150</script><script src="/editor-probe.js"></script></body></html>`, "text/html")
    }
    if (url.pathname === "/editor-probe.js") return send(200, readFileSync(bundle), "text/javascript")
    if (url.pathname.startsWith("/up/")) return send(200, PNG, "image/png")
    /* The app's own public files (a placeholder picture, the logo), as the site serves them. */
    if (/^\/(images|icons|fonts|flags)\/|^\/[\w.-]+\.(svg|png|webp|ico|jpg)$/.test(url.pathname) && !url.pathname.includes("..")) {
      try { return send(200, readFileSync(join(root, "public", url.pathname)), url.pathname.endsWith(".svg") ? "image/svg+xml" : url.pathname.endsWith(".webp") ? "image/webp" : "image/png") } catch { /* not there: a 404 below */ }
    }
    /* The code editor's own page, which the editor frames: an app route the probe does not serve. */
    if (url.pathname.startsWith("/website-builder/code/")) return send(200, "<!doctype html><title>code</title>", "text/html")
    if (url.pathname === "/r68-files") {
      if (!answers.has(url.search)) answers.set(url.search, JSON.stringify(theme.filesAnswer(url.search)))
      await sleep(80)
      return send(200, answers.get(url.search), "application/json; raw")
    }
    const asset = url.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
    if (asset) {
      const name = decodeURIComponent(asset[1])
      let text = theme.assets?.[`shopify/assets/${name}`]
      /* A picture the theme ships (kept in storage, not among its text files): from the package on disk. */
      if (text === undefined && !name.includes("..")) for (const dir of [`theme-packages/materia/templates/${theme.id}/assets`, "theme-packages/materia/base/assets"]) { try { text = readFileSync(join(root, dir, name)); break } catch { /* next */ } }
      if (typeof text === "string" && text.startsWith("base64:")) text = Buffer.from(text.slice(7), "base64")
      if (text === undefined) return send(404, "", "text/plain")
      if (Buffer.isBuffer(text)) return send(200, text, /\.png$/.test(name) ? "image/png" : /\.svg$/.test(name) ? "image/svg+xml" : /\.jpe?g$/.test(name) ? "image/jpeg" : /\.woff2$/.test(name) ? "font/woff2" : "application/octet-stream")
      return send(200, text, name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : "text/plain")
    }
    const base = "/api/website-builder/themes/probe-install"
    const json = body ? (() => { try { return JSON.parse(body) } catch { return null } })() : null
    await sleep(30)
    if (url.pathname === base && req.method === "GET") {
      const now = new Date().toISOString()
      const install = {
        id: "probe-install", creator_id: "probe-creator", theme_id: "default", name: "Probe store", status: store.status, is_custom: false, parent_install_id: null, sort_order: 0,
        created_at: now, updated_at: now, published_at: store.status === "published" ? now : null,
        settings: { id: "s1", install_id: "probe-install", settings: store.settings.settings, draft_settings: store.settings.draft_settings, created_at: now, updated_at: now },
        pages: Object.keys(store.pages).map((key, i) => ({ id: `p${i + 1}`, install_id: "probe-install", page_key: key, sections: [], created_at: now, updated_at: now })),
      }
      return send(200, { install, username: "probe", settingsVersion: lib.settingsVersion(store.settings) })
    }
    if (url.pathname === `${base}/sections` && req.method === "GET") {
      const key = url.searchParams.get("page") ?? "home"
      const row = store.pages[key] ?? null
      const answer = { page: row, sections: draftOf(row), has_draft: !!row && row.draft_sections !== null, version: lib.pageVersion(row) }
      /* RACE: a read the race step waits on, told when its answer has gone. */
      const told = hooks.onRead
      hooks.onRead = null
      send(200, answer)
      told?.(key)
      return

    }
    if (url.pathname === `${base}/sections` && req.method === "PUT") {
      if (!json?.page_key || !Array.isArray(json.sections)) return send(400, { error: "Invalid body" })
      const row = store.pages[json.page_key] ?? null
      if (json.base_version && json.base_version !== lib.pageVersion(row) && !lib.sameJson(draftOf(row), json.sections)) {
        store.conflicts++
        return send(409, { error: "This page changed in another tab or device.", conflict: "page", page_key: json.page_key, version: lib.pageVersion(row), sections: draftOf(row) })
      }
      const next = { sections: row?.sections ?? [], draft_sections: json.sections }
      store.pages[json.page_key] = next
      store.saves++
      return send(200, { page: next, version: lib.pageVersion(next) })
    }
    if (url.pathname === `${base}/sections/sync-global` && req.method === "PUT") {
      const versions = []
      const groupOf = (s) => s.group ?? (s.type === "header" ? "header" : s.type === "footer" ? "footer" : null)
      for (const [key, row] of Object.entries(store.pages)) {
        if (key === json?.current_page) continue
        const list = draftOf(row)
        const kept = list.filter((s) => !groupOf(s))
        const next = [...(json.header_group ?? list.filter((s) => groupOf(s) === "header")), ...kept, ...(json.footer_group ?? list.filter((s) => groupOf(s) === "footer")), ...(json.overlay_group ?? list.filter((s) => groupOf(s) === "overlay"))]
        if (lib.sameJson(next, list)) continue
        const from = lib.pageVersion(row)
        store.pages[key] = { sections: row.sections, draft_sections: next }
        versions.push({ page_key: key, from, to: lib.pageVersion(store.pages[key]) })
      }
      return send(200, { ok: true, synced: versions.length, versions })
    }
    if (url.pathname === `${base}/settings` && req.method === "PUT") {
      const row = store.settings
      const draft = json?.draft_settings
      if (!draft || typeof draft !== "object") return send(400, { error: "Invalid body" })
      if (json.base_version && json.base_version !== lib.settingsVersion(row) && !lib.sameJson(row.draft_settings ?? row.settings, draft)) {
        store.conflicts++
        return send(409, { error: "The theme settings changed in another tab or device.", conflict: "settings", version: lib.settingsVersion(row), settings: row.draft_settings ?? row.settings })
      }
      store.settings = { settings: row.settings, draft_settings: draft }
      return send(200, { settings: store.settings, version: lib.settingsVersion(store.settings) })
    }
    if (url.pathname === `${base}/settings` && req.method === "GET") return send(200, { settings: store.settings, version: lib.settingsVersion(store.settings) })
    if (url.pathname === `${base}/publish` && req.method === "GET") return send(200, { job: "done" })
    if (url.pathname === `${base}/publish` && req.method === "POST") {
      const e = json?.expect
      if (e?.settings && e.settings !== lib.settingsVersion(store.settings)) return send(409, { error: "The theme settings changed in another tab or device. Choose which to keep, then publish." })
      for (const [k, v] of Object.entries(e?.pages ?? {})) if (v !== lib.pageVersion(store.pages[k] ?? null)) return send(409, { error: "This page changed in another tab or device. Choose which to keep, then publish." })
      for (const row of Object.values(store.pages)) if (row.draft_sections) { row.sections = row.draft_sections; row.draft_sections = null }
      if (store.settings.draft_settings) store.settings = { settings: store.settings.draft_settings, draft_settings: null }
      store.status = "published"
      return send(200, { ok: true, status: "published", job: "done" })
    }
    return send(404, { error: "not in the probe store" })
  })
  return {
    server,
    failed,
    get store() { return store },
    hooks,
    reset(t) { theme = t; store = newStore(t); failed.length = 0; answers.clear() },
  }
}

/* ── what the page keeps about itself ─────────────────────────────────── */
const INSTRUMENT = () => {
  /* WATCH_SCRIPT=<part of an address>: in the canvas frames, each script with that address put in the page, and from where. */
  if (window.top !== window) {
    const want = window.__r82watch
    if (!want) return
    const say = (how, n) => { if (n && n.nodeType === 1 && n.tagName === "SCRIPT" && (n.getAttribute("src") ?? "").includes(want)) console.log(`R82SCRIPT ${how} ${location.href.slice(0, 30)} ${document.body?.className ?? ""} ${n.src.slice(-80)} ${new Error().stack.split("\n").slice(2, 7).join(" <- ").replace(/https?:[^ )]*\//g, "")}`) }
    for (const k of ["appendChild", "insertBefore", "replaceChild"]) { const f = Node.prototype[k]; Node.prototype[k] = function (n) { say(k, n); return f.apply(this, arguments) } }
    for (const k of ["replaceWith", "after", "before", "append", "prepend"]) { const f = Element.prototype[k]; Element.prototype[k] = function (...ns) { for (const n of ns) say(k, n); return f.apply(this, ns) } }
    document.addEventListener("DOMContentLoaded", () => { for (const n of document.querySelectorAll("script[src]")) say("parsed", n) })
    return
  }
  const w = window
  w.__r82 = { action: "open", long: [], errors: [] }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration > 200) w.__r82.long.push({ action: w.__r82.action, ms: Math.round(e.duration), at: Math.round(e.startTime) })
    }).observe({ type: "longtask", buffered: true })
  } catch { /* none */ }
  addEventListener("error", (e) => w.__r82.errors.push({ action: w.__r82.action, what: `uncaught: ${String(e.message ?? e.error).slice(0, 200)}` }))
  addEventListener("unhandledrejection", (e) => w.__r82.errors.push({ action: w.__r82.action, what: `unhandled rejection: ${String(e.reason?.stack ?? e.reason).slice(0, 300)}` }))
}

/* ── one run: a template at one width ─────────────────────────────────── */
async function run(browser, host, base, template, width) {
  const phone = width < 640
  const height = phone ? 844 : 860
  const R = { template, width, actions: 0, byKind: {}, problems: [], heap: [], longest: [] }
  const problem = (kind, action, what) => { R.problems.push({ kind, action, what: String(what).slice(0, 300) }); if (process.env.DEBUG) console.log(`      ${kind} [${action}] ${String(what).slice(0, 200)}`) }
  let rnd = SEED * 9301 + width + template.length * 49297
  const random = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280)
  const pick = (xs) => xs[Math.floor(random() * xs.length)]

  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
  const native = template === "native"
  if (!native) await page.evaluateOnNewDocument(() => { try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ } })
  if (process.env.WATCH_SCRIPT) await page.evaluateOnNewDocument((w) => { window.__r82watch = w }, process.env.WATCH_SCRIPT)
  await page.evaluateOnNewDocument(INSTRUMENT)
  const cdp = await page.createCDPSession()
  await cdp.send("Runtime.enable")
  await cdp.send("HeapProfiler.enable")
  let action = "open"
  let expect409 = false
  /* Console errors from the editor and its canvas frames. */
  page.on("console", (m) => {
    if (m.text().startsWith("R82SCRIPT")) { console.log(`      [${action}] ${m.text().slice(0, 600)}`); return }
    if (m.type() !== "error") return
    const t = m.text()
    /* The browser's own line for an answer we already count as a request. */
    if (/^Failed to load resource/.test(t)) return
    if (expect409 && /409/.test(t)) return
    problem("console", action, t)
  })
  page.on("pageerror", (e) => problem("error", action, e.stack ?? e.message))
  page.on("response", (r) => {
    const s = r.status()
    if (s < 400) return
    if (s === 409 && expect409) return
    const u = r.url().replace(base, "")
    if (/favicon/.test(u)) return
    problem("request", action, `${s} ${r.request().method()} ${u.slice(0, 120)}`)
  })
  page.on("requestfailed", (r) => {
    const u = r.url().replace(base, "")
    if (/net::ERR_ABORTED/.test(r.failure()?.errorText ?? "")) return
    /* Another host (a map or a video a section embeds): this machine has no way out, which says nothing of the editor. */
    if (!r.url().startsWith(base) && !r.url().startsWith("data:")) return
    problem("request", action, `failed ${r.failure()?.errorText} ${u.slice(0, 120)}`)
  })

  /* The film: every composited frame while an action runs, the canvas's box measured for flat ones. */
  let filming = false
  let film = []
  cdp.on("Page.screencastFrame", (f) => {
    if (filming && film.length < 240) film.push(f.data)
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send("Page.enable")
  const scale = phone ? 1 : 0.5
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 50, everyNthFrame: 1, maxWidth: Math.round(width * scale), maxHeight: Math.round(height * scale) })

  const canvasBox = () => page.evaluate(() => {
    const el = document.querySelector("[data-compat-canvas]") ?? document.querySelector("[data-section]")?.closest("[data-wb-canvas-scroll], main, [class*='overflow-auto']")
    if (!el) return null
    const r = el.getBoundingClientRect()
    const x = Math.max(0, r.left), y = Math.max(0, r.top), right = Math.min(innerWidth, r.right), bottom = Math.min(innerHeight, r.bottom)
    if (right - x < 80 || bottom - y < 80) return null
    /* Only while nothing covers it: a sheet or the library over the canvas is not the canvas going blank. */
    const hit = document.elementFromPoint((x + right) / 2, (y + bottom) / 2)
    const covered = !hit || !(el.contains(hit) || hit.tagName === "IFRAME")
    return covered ? null : { x, y, w: right - x, h: bottom - y }
  }).catch(() => null)

  const openEditor = async () => {
    await page.goto(base, { waitUntil: "domcontentloaded" })
    await page.waitForFunction((native) => !document.querySelector(".wb-loading-line") && (native ? !!document.querySelector("[data-section-row]") : !!document.querySelector("iframe[data-compat-frame='front']")), { timeout: 120_000, polling: 200 }, native)
    await sleep(1500)
  }
  const rows = () => page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].map((e) => e.getAttribute("data-section-row")))
  /** What the person sees of the page: the list and every text in the canvas (the frame's body, or the native canvas). */
  /*
    The canvas at rest before it is read: no page behind it or leaving, and
    the front document loaded whole. A 2.7 MB page read while it was still
    parsing has its last sections missing, which read as a lost edit
    (finding 6 of round 82, once in four 200-action runs on a shared machine).
  */
  const canvasSettled = async (ms = 15_000) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      const busy = await page.evaluate(() => !!document.querySelector("iframe[data-compat-frame='behind'], iframe[data-compat-frame='leaving']")).catch(() => true)
      const h = await page.$("iframe[data-compat-frame='front']")
      const f = h ? await h.contentFrame() : null
      const done = f ? await f.evaluate(() => document.readyState === "complete").catch(() => false) : !h
      if (!busy && done) {
        const waited = ms - (until - Date.now())
        if (waited > 250) { R.unsettledReads = (R.unsettledReads ?? 0) + 1; if (process.env.DEBUG) console.log(`      (${action}: the canvas came to rest ${waited} ms after it was first read)`) }
        return true
      }
      await sleep(200)
    }
    return false
  }
  const state = async () => {
    await openList()
    if (!(await canvasSettled())) problem("stuck", action, "the canvas never came to rest (a page behind or still loading after 15 s)")
    const list = await rows()
    let text = ""
    const h = await page.$("iframe[data-compat-frame='front']")
    const f = h ? await h.contentFrame() : null
    /* textContent, not innerText: a section the canvas rests far off screen (canvas-bridge data-sl-far) is still the page. */
    if (f) text = await f.evaluate(() => document.body?.textContent ?? "").catch(() => "")
    else text = await page.evaluate(() => [...document.querySelectorAll("[data-section]")].map((s) => s.textContent).join("\n"))
    const body = await templateRows()
    return { list, body, marks: (text.match(/R82-[a-z0-9]+/g) ?? []).sort() }
  }
  const closeAll = async () => {
    for (let i = 0; i < 3; i++) { await page.keyboard.press("Escape"); await sleep(120) }
  }
  const back = async () => {
    for (let i = 0; i < 3; i++) {
      const has = await page.evaluate(() => { const b = [...document.querySelectorAll("[data-panel-back] > button")].find((x) => x.getBoundingClientRect().width > 0); b?.click(); return !!b })
      if (!has) break
      await sleep(250)
    }
  }
  /** On a phone the sections list is in the sheet: opened when it is not. */
  const openList = async () => {
    await back()
    if (await page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].some((r) => r.getBoundingClientRect().height > 0))) return true
    await page.evaluate(() => { const t = [...document.querySelectorAll("[role=tab]")].find((e) => (e.textContent ?? "").trim() === "Sections"); t?.click() })
    await sleep(500)
    return page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].some((r) => r.getBoundingClientRect().height > 0))
  }
  const templateRows = () => page.evaluate(() => [...document.querySelectorAll('[data-section-group="template"] [data-section-row]')].map((e) => e.getAttribute("data-section-row")).filter((id, i, a) => a.indexOf(id) === i))
  const menu = async (id, item) => {
    const ok = await page.evaluate((id) => { const b = document.querySelector(`[data-section-more="${CSS.escape(id)}"]`); b?.scrollIntoView({ block: "center" }); b?.click(); return !!b }, id)
    if (!ok) return false
    await page.waitForSelector(`[data-action-item="${item}"]`, { timeout: 3000 }).catch(() => {})
    const done = await page.evaluate((item) => { const el = [...document.querySelectorAll(`[data-action-item="${item}"]`)].find((e) => !e.hasAttribute("data-disabled") && e.getAttribute("aria-disabled") !== "true"); el?.click(); return !!el }, item)
    if (!done) await closeAll()
    return done
  }
  const saveLabel = () => page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => /^(Save|Saved|Saving|Publish|Publishing|Still publishing)$/.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim()))
    return b ? (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() : null
  })

  const tab = (name) => page.evaluate((name) => { const t = [...document.querySelectorAll("[role=tab]")].find((e) => (e.textContent ?? "").trim() === name); t?.click(); return !!t }, name)
  /** Typed as a person types, into a field focused from the page (on a phone it can sit below the sheet's fold). */
  const typeInto = async (handle, text) => {
    await handle.evaluate((el) => { el.scrollIntoView({ block: "center" }); el.focus(); el.select?.() })
    await page.keyboard.type(text, { delay: 6 })
  }
  const blockCount = () => page.evaluate(() => document.querySelectorAll("[data-block-row], [data-tree-block]").length)
  /** The page list opened (the menu over the canvas on a computer, the Pages tab on a phone); the page it marks as open. */
  const openPages = async (want) => {
    await closeAll()
    for (let i = 0; i < 3; i++) {
      const how = await page.evaluate(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return "menu" } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click(); return t ? "tab" : null })
      if (!how) return null
      await page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
      await page.evaluate(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
      if (await page.waitForSelector(`[data-page-row="${want}"]`, { timeout: 1500 }).then(() => true, () => false)) break
      await closeAll()
    }
    return page.evaluate(() => document.querySelector("[data-page-row][aria-current='page']")?.getAttribute("data-page-row") ?? null)
  }
  /** A page opened from the list, and checked open: the list marks it, and the sections list has drawn it. */
  const goTo = async (key) => {
    const was = await openPages(key)
    if (was === key) { await closeAll(); await tab("Sections"); currentPage = key; return true }
    const ok = await page.evaluate((key) => { const r = document.querySelector(`[data-page-row="${key}"]`); r?.click(); return !!r }, key)
    await sleep(300)
    await closeAll()
    let now = was
    for (let i = 0; i < 20 && ok; i++) {
      await sleep(400)
      now = await openPages(key)
      await closeAll()
      if (now === key) break
    }
    await tab("Sections")
    if (now) currentPage = now
    return ok && now === key
  }
  /* ── the actions ────────────────────────────────────────────────────── */
  const pages = process.env.PAGES ? process.env.PAGES.split(",") : Object.keys(host.store.pages).filter((k) => !/^(search|cart|password|404|gift_card|customers)/.test(k)).slice(0, 4)
  let currentPage = "home"
  /** Each text typed: the page, the section and the field it went into. */
  const typed = new Map()
  const A = {
    async switchPage() {
      const key = pick(pages.filter((k) => k !== currentPage)) ?? "home"
      if (process.env.DEBUG) console.log(`    ${action}: to ${key} from ${currentPage}`)
      return goTo(key)
    },
    async addSection() {
      if (!(await openList())) return false
      const ok = await page.evaluate(() => { const all = [...document.querySelectorAll('[data-section-group="template"] [data-add-section], [data-add-section]')]; const el = all[0]; el?.click(); return !!el })
      if (!ok) return false
      if (!(await page.waitForFunction(() => document.querySelectorAll("[data-library-card]").length > 0, { timeout: 15_000 }).then(() => true, () => false))) { await closeAll(); return false }
      await sleep(300)
      const card = await page.evaluate((n) => { const cards = [...document.querySelectorAll("[data-section-library] [data-library-card], [data-library-card]")].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0); const c = cards[Math.floor(n * Math.min(cards.length, 12))]; c?.click(); return c?.getAttribute("data-library-card") ?? null }, random())
      await sleep(300)
      await closeAll()
      return !!card
    },
    async openAddSectionAndClose() {
      if (!(await openList())) return false
      const ok = await page.evaluate(() => { const el = document.querySelector("[data-add-section]"); el?.click(); return !!el })
      await page.waitForFunction(() => document.querySelectorAll("[data-library-card]").length > 0, { timeout: 15_000 }).catch(() => {})
      await sleep(250)
      await closeAll()
      return ok
    },
    async removeSection() {
      if (!(await openList())) return false
      const ids = await templateRows()
      if (ids.length < 3) return false
      return menu(pick(ids.slice(1, -1)), "delete")
    },
    async duplicateSection() {
      if (!(await openList())) return false
      const ids = await templateRows()
      return ids.length ? menu(pick(ids), "duplicate") : false
    },
    async moveSection() {
      if (!(await openList())) return false
      const ids = await templateRows()
      if (ids.length < 2) return false
      return menu(pick(ids), random() < 0.5 ? "move-up" : "move-down")
    },
    async addBlock() {
      if (!(await openList())) return false
      const id = await page.evaluate((n) => {
        const ex = [...document.querySelectorAll("[data-section-expand]")]
        const el = ex[Math.floor(n * ex.length)]
        if (!el) return null
        const id = el.getAttribute("data-section-expand")
        if (!document.querySelector(`[data-section-blocks="${CSS.escape(id)}"]`)) el.click()
        return id
      }, random())
      if (!id) return false
      await sleep(400)
      const ok = await page.evaluate((id) => { const all = [...document.querySelectorAll(`[data-section-blocks="${CSS.escape(id)}"] [data-add-block]`)]; const el = all[all.length - 1]; el?.click(); return !!el }, id)
      if (!ok) return false
      /* One kind of block only: the row adds it at once, no picker. */
      if (!(await page.waitForSelector("[data-block-picker-list] [role='option']", { timeout: 4000 }).then(() => true, () => false))) { await closeAll(); return true }
      const picked = await page.evaluate((n) => {
        const rows = [...document.querySelectorAll("[data-block-picker-list] [role='option']")].filter((r) => r.getAttribute("aria-disabled") !== "true")
        const row = rows[Math.floor(n * rows.length)]
        row?.click()
        row?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
        return !!row
      }, random())
      await sleep(250)
      await closeAll()
      return picked
    },
    async openAddBlockAndClose() {
      if (!(await openList())) return false
      const ok = await page.evaluate(() => { const ex = document.querySelector("[data-section-expand]"); if (!ex) return false; const id = ex.getAttribute("data-section-expand"); if (!document.querySelector(`[data-section-blocks="${CSS.escape(id)}"]`)) ex.click(); return true })
      await sleep(300)
      const opened = await page.evaluate(() => { const el = document.querySelector("[data-add-block]"); el?.click(); return !!el })
      await sleep(400)
      await closeAll()
      return ok && opened
    },
    async removeBlock() {
      if (!(await openList())) return false
      await page.evaluate((n) => { const ex = [...document.querySelectorAll("[data-section-expand]")]; const el = ex[Math.floor(n * ex.length)]; const id = el?.getAttribute("data-section-expand"); if (el && !document.querySelector(`[data-section-blocks="${CSS.escape(id)}"]`)) el.click() }, random())
      await sleep(400)
      return page.evaluate((n) => { const all = [...document.querySelectorAll("[data-block-remove]")]; const el = all[Math.floor(n * all.length)]; el?.click(); return !!el }, random())
    },
    async editText() {
      if (!(await openList())) return false
      const ids = await templateRows()
      if (!ids.length) return false
      const id = pick(ids)
      await page.evaluate((id) => { const r = document.querySelector(`[data-section-row="${CSS.escape(id)}"]`); r?.scrollIntoView({ block: "center" }); r?.click() }, id)
      await sleep(500)
      const field = await page.evaluateHandle(() => [...document.querySelectorAll("[data-wb-section-panel] input[type='text'], [data-wb-section-panel] textarea, [data-setting-field] input[type='text'], [data-setting-field] textarea")].find((e) => e.getBoundingClientRect().height > 0 && !e.disabled && !e.readOnly) ?? null)
      if (!field.asElement()) { await back(); return false }
      const mark = `R82-${Math.random().toString(36).slice(2, 8)}`
      typed.set(mark, `${currentPage}/${id}/${await field.asElement().evaluate((e) => e.closest("[data-setting-field]")?.getAttribute("data-setting-field") ?? e.getAttribute("aria-label") ?? e.name ?? e.tagName)}`)
      await typeInto(field.asElement(), `Edit ${mark}`)
      await sleep(200)
      await back()
      return true
    },
    async editColour() {
      /* A colour of the theme (Theme, a colour group): the settings' own save, beside the page's. */
      await back()
      if (!(await tab("Theme"))) return false
      await sleep(400)
      const group = await page.evaluate(() => { const g = [...document.querySelectorAll("[data-theme-group-row]")].find((e) => /colou?r/i.test(e.textContent ?? "")); g?.click(); return !!g })
      if (!group) { await tab("Sections"); return false }
      await sleep(400)
      let done = false
      for (let i = 0; i < 2; i++) {
        const chip = await page.evaluate((n) => { const all = [...document.querySelectorAll("[data-color-field], button[aria-label=\"Pick color\"]")].filter((e) => e.getBoundingClientRect().height > 0); const c = all[Math.floor(n * Math.min(all.length, 6))]; c?.scrollIntoView({ block: "center" }); c?.click(); return !!c }, random())
        if (!chip) break
        await sleep(250)
        const hex = await page.evaluateHandle(() => [...document.querySelectorAll("input")].find((i) => i.getBoundingClientRect().height > 0 && (i.placeholder === "#FFFFFF" || /hex/i.test(i.getAttribute("aria-label") ?? ""))) ?? null)
        if (hex.asElement()) {
          await typeInto(hex.asElement(), Math.floor(random() * 0xffffff).toString(16).padStart(6, "0"))
          await page.keyboard.press("Enter")
          done = true
        }
        await page.keyboard.press("Escape")
        await sleep(150)
      }
      await back()
      await tab("Sections")
      return done
    },
    async uploadImage() {
      if (!(await openList())) return false
      const ids = await templateRows()
      for (const id of [...ids].sort(() => random() - 0.5).slice(0, 6)) {
        await page.evaluate((id) => { const r = document.querySelector(`[data-section-row="${CSS.escape(id)}"]`); r?.scrollIntoView({ block: "center" }); r?.click() }, id)
        await sleep(400)
        const input = await page.$("input[type='file'][accept^='image']")
        if (!input) { await back(); continue }
        const file = join(host.tmp, "r82.png")
        await input.uploadFile(file)
        await sleep(900)
        await back()
        return true
      }
      return false
    },
    async undoBurst() {
      const n = 2 + Math.floor(random() * 5)
      for (let i = 0; i < n; i++) { await page.evaluate(() => document.querySelector('button[aria-label="Undo"]')?.click()); await sleep(40) }
      for (let i = 0; i < n; i++) { await page.evaluate(() => document.querySelector('button[aria-label="Redo"]')?.click()); await sleep(40) }
      return true
    },
    async device() {
      if (phone) return false
      for (let i = 0; i < 2; i++) { await page.evaluate(() => document.querySelector("[data-wb-device-switch]")?.click()); await sleep(350) }
      return true
    },
    async save() {
      return page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Save" && !x.disabled); b?.click(); return !!b })
    },
  }
  const WEIGHTS = { switchPage: 2, addSection: 2, openAddSectionAndClose: 1, removeSection: 2, duplicateSection: 2, moveSection: 3, addBlock: 2, openAddBlockAndClose: 1, removeBlock: 1, editText: 4, editColour: 2, uploadImage: 1, undoBurst: 3, device: 1, save: 1 }
  const bag = Object.entries(WEIGHTS).flatMap(([k, n]) => Array(n).fill(k)).filter((k) => !STEPS || STEPS.includes(k))

  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage").catch(() => {})
    const h = await cdp.send("Runtime.getHeapUsage").catch(() => null)
    return h ? Math.round(h.usedSize / 1e5) / 10 : null
  }

  /** A heap snapshot of the editor's renderer, written to OUT (HEAPSNAP=25,200). */
  const snapshot = async (name) => {
    await cdp.send("HeapProfiler.collectGarbage").catch(() => {})
    const { createWriteStream } = await import("node:fs")
    const w = createWriteStream(join(OUT, name))
    const onChunk = (e) => w.write(e.chunk)
    cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk)
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false, captureNumericValue: false })
    cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk)
    await new Promise((r) => w.end(r))
  }

  /** One action, watched: flat frames of the canvas while it runs, and what is left spinning after it. */
  const act = async (name, fn) => {
    action = `${name}#${R.actions}`
    await page.evaluate((a) => { window.__r82.action = a }, action).catch(() => {})
    const box = await canvasBox()
    film = []
    filming = true
    const t0 = Date.now()
    let ok = false
    try { ok = await fn() } catch (e) { problem("driver", action, e.message) }
    await sleep(700)
    filming = false
    const frames = film
    film = []
    R.actions++
    if (process.env.DEBUG) console.log(`    ${action} ${ok ? "done" : "not done"}`)
    R.byKind[name] = (R.byKind[name] ?? 0) + (ok ? 1 : 0)
    /* Flat frames: only while the canvas was uncovered before and after (a sheet over it is not a flash). */
    const after = await canvasBox()
    if (box && after && frames.length) {
      let flat = 0
      let firstFlat = null
      for (const data of frames) {
        const img = sharp(Buffer.from(data, "base64"))
        const meta = await img.metadata()
        const k = meta.width / width
        const left = Math.round(box.x * k) + 2, top = Math.round(box.y * k) + 2
        const w = Math.min(Math.round(box.w * k) - 4, meta.width - left), h = Math.min(Math.round(box.h * k) - 4, meta.height - top)
        if (w < 20 || h < 20) continue
        const st = await img.extract({ left, top, width: w, height: h }).stats()
        const spread = st.channels.slice(0, 3).reduce((s, c) => s + c.stdev, 0) / 3
        if (spread < 2.5) { flat++; firstFlat ??= data }
      }
      if (flat) {
        problem("flash", action, `${flat} of ${frames.length} frames of the canvas flat`)
        if (OUT && firstFlat) writeFileSync(join(OUT, `${template}-${width}-flash-${R.actions}.jpg`), Buffer.from(firstFlat, "base64"))
      }
    }
    void t0
    return ok
  }

  const stuck = async (label) => {
    /* Settled: a spinner or Saving still up 12 s after the action is stuck. */
    for (let i = 0; i < 24; i++) {
      const s = await page.evaluate(() => ({ spin: [...document.querySelectorAll(".animate-spin")].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== "hidden").length, label: null })).catch(() => ({ spin: 0 }))
      const l = await saveLabel()
      if (!s.spin && !/Saving|Publishing/.test(l ?? "")) return
      await sleep(500)
    }
    const l = await saveLabel()
    problem("stuck", label, `${l ?? ""} ${await page.evaluate(() => [...document.querySelectorAll(".animate-spin")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.closest("button,[role=status],div")?.textContent ?? "").trim().slice(0, 40)).join(" | "))}`)
  }

  /** Saved, then read back: the server's draft is what the editor showed, and a reload shows it again. */
  const waitSaved = async () => {
    for (let i = 0; i < 60; i++) {
      const l = await saveLabel()
      const pendingSave = await page.evaluate(() => !!document.querySelector("[data-save-problem]"))
      if (/^(Saved|Publish)$/.test(l ?? "") && !pendingSave) return true
      if (l === "Save") await A.save()
      await sleep(500)
    }
    return false
  }
  const serverList = (key) => draftOf(host.store.pages[key]).map((s) => s.id)

  /*
    RACE=1: the two tab race alone, timed. B saves; A hears it and reads the page again; the moment that read's
    answer has gone, plus RACE_DELAYS ms, A's Duplicate is pressed (its menu already open). Every round both tabs
    start fresh. B's section must still be on the server after A saves, or A must say another tab changed the page.
  */
  if (process.env.RACE) {
    expect409 = true
    const delays = (process.env.RACE_DELAYS ?? "0,20,60,120,250").split(",").map(Number)
    const rounds = Number(process.env.RACE_ROUNDS ?? 2)
    const pageB = await ctx.newPage()
    await pageB.setViewport({ width, height, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
    if (!native) await pageB.evaluateOnNewDocument(() => { try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ } })
    for (const p of [page, pageB]) p.on("dialog", (d) => d.accept().catch(() => {}))
    if (process.env.RACE_CPU) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.RACE_CPU) })
    for (const p of [page, pageB]) { const c = await p.createCDPSession(); await c.send("Emulation.setFocusEmulationEnabled", { enabled: true }); await c.send("Page.setWebLifecycleState", { state: "active" }).catch(() => {}) }
    const ready = (p) => p.waitForFunction(() => !!document.querySelector('[data-section-group="template"] [data-section-row]') && !document.querySelector(".wb-loading-line"), { timeout: 120_000 })
    const dupIn = async (p, open) => {
      const ids = await p.evaluate(() => [...document.querySelectorAll('[data-section-group="template"] [data-section-row]')].map((e) => e.getAttribute("data-section-row")))
      await p.evaluate((id) => document.querySelector(`[data-section-more="${CSS.escape(id)}"]`)?.click(), ids[1] ?? ids[0])
      if (!(await p.waitForSelector('[data-action-item="duplicate"]', { timeout: 3000 }).then(() => true, () => false))) {
        /* Clicked before the row could take it: once more. */
        await sleep(800)
        await p.evaluate((id) => document.querySelector(`[data-section-more="${CSS.escape(id)}"]`)?.click(), ids[1] ?? ids[0])
        await p.waitForSelector('[data-action-item="duplicate"]', { timeout: 5000 }).catch(async () => { if (OUT) await p.screenshot({ path: join(OUT, "race-menu.png") }); throw new Error(`no menu for ${ids[1] ?? ids[0]} of ${ids.length}`) })
      }
      if (open) return
      await p.evaluate(() => document.querySelector('[data-action-item="duplicate"]')?.click())
    }
    let lost = 0, told = 0, kept = 0
    for (let round = 0; round < rounds; round++) for (const d of delays) {
      /* Side by side, both drawn: each opened in front, and told it has the focus (two windows, not a tab behind another). */
      await pageB.bringToFront()
      await pageB.goto(base, { waitUntil: "domcontentloaded" })
      await ready(pageB)
      await page.bringToFront()
      await page.goto(base, { waitUntil: "domcontentloaded" })
      await ready(page)
      await sleep(2500)
      const before = serverList("home")
      /* B in front, A behind it (a tab, or a window under another): A hears B's save while it is not drawn. */
      const read = new Promise((ok) => { host.hooks.onRead = ok })
      await pageB.bringToFront()
      await dupIn(pageB, false)
      for (let i = 0; i < 40 && JSON.stringify(serverList("home")) === JSON.stringify(before); i++) {
        await pageB.evaluate(() => [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Save" && !x.disabled)?.click())
        await sleep(150)
      }
      const afterB = serverList("home")
      const bNew = afterB.filter((id) => !before.includes(id))
      const heard = await Promise.race([read.then(() => true), sleep(8000).then(() => false)])
      await sleep(800)
      /* Back to A, and straight to work: its menu, then Duplicate, `d` ms after it is in front. */
      await page.bringToFront()
      await dupIn(page, true)
      if (d) await sleep(d)
      await page.evaluate(() => document.querySelector('[data-action-item="duplicate"]')?.click())
      /* A saves on its own (autosave), or is stopped by the conflict line. */
      let said = false
      for (let i = 0; i < 40; i++) {
        await sleep(250)
        said = await page.evaluate(() => /another tab or device/i.test(document.body.innerText))
        const now = serverList("home")
        if (said || (now.length > afterB.length)) break
        await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Save" && !x.disabled)?.click())
      }
      await sleep(600)
      const afterA = serverList("home")
      const bKept = bNew.every((id) => afterA.includes(id))
      const aSaved = afterA.length > afterB.length
      if (!bKept && !said) { lost++; problem("lost", `race+${d}ms`, `A wrote over B's save without a word (A's read ${heard ? "heard" : "never came"})`) }
      else if (said) told++
      else kept++
      if (process.env.DEBUG) console.log(`    race +${d}ms: B kept ${bKept}, A saved ${aSaved}, A said ${said}, read ${heard}`, said ? await page.evaluate(() => { const m = document.body.innerText.match(/.{0,80}another tab or device.{0,80}/i); return m?.[0] }) : "", JSON.stringify(host.failed.slice(-3)))
    }
    console.log(`  race: ${lost} lost without a word, ${told} told, ${kept} kept both`)
    R.race = { lost, told, kept }
    await ctx.close().catch(() => {})
    return R
  }
  /** PROFILE=1: a CPU profile of the editor's renderer around the open and the publish, written to OUT. */
  const profiling = async (name, fn) => {
    if (!process.env.PROFILE || !OUT) return fn()
    await cdp.send("Profiler.enable").catch(() => {})
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 }).catch(() => {})
    await cdp.send("Profiler.start")
    /* A mark both clocks see: a function of its own name busy for 8 ms, and the page's time when it started. */
    const sync = await page.evaluate(() => { const r82SyncMark = () => { const t0 = performance.now(); while (performance.now() - t0 < 8); return t0 }; return r82SyncMark() }).catch(() => null)
    try { return await fn() } finally {
      await sleep(3000)
      const sync2 = await page.evaluate(() => { const r82SyncMark = () => { const t0 = performance.now(); while (performance.now() - t0 < 8); return t0 }; return r82SyncMark() }).catch(() => null)
      const long = await page.evaluate(() => window.__r82?.long ?? []).catch(() => [])
      const { profile } = await cdp.send("Profiler.stop")
      profile.r82 = { sync: [sync, sync2], long }
      const { writeFileSync } = await import("node:fs")
      writeFileSync(join(OUT, `${template}-${width}-${name}.cpuprofile`), JSON.stringify(profile))
    }
  }
  try {
    action = "open"
    await profiling("open", openEditor)
    if (OUT) await page.screenshot({ path: join(OUT, `${template}-${width}-open.png`) })
    if (process.env.DUMP) {
      await sleep(8000)
      if (OUT) await page.screenshot({ path: join(OUT, `${template}-${width}-open10.png`) })
      const fh = await page.$("iframe[data-compat-frame='front']")
      const ff = fh ? await fh.contentFrame() : null
      console.log("frame:", ff ? JSON.stringify(await ff.evaluate(() => ({ n: document.querySelectorAll(".shopify-section").length, text: document.body?.innerText.length, h: document.documentElement.scrollHeight, bodyCls: document.body?.className, op: getComputedStyle(document.body).opacity, vis: getComputedStyle(document.body).visibility, html: document.documentElement.outerHTML.length, links: [...document.querySelectorAll("link[rel=stylesheet]")].filter((l) => !l.sheet).length, attr: [...document.documentElement.attributes].map((a) => a.name + "=" + a.value.slice(0, 40)).join(" ") }))) : "none")
      console.log("canvas:", JSON.stringify(await page.evaluate(() => { const c = document.querySelector("[data-compat-canvas]"); const r = c?.getBoundingClientRect(); const fr = [...document.querySelectorAll("iframe[data-compat-frame]")].map((f) => { const b = f.getBoundingClientRect(); const cs = getComputedStyle(f); return { k: f.getAttribute("data-compat-frame"), x: b.left, y: b.top, w: b.width, h: b.height, op: cs.opacity, vis: cs.visibility, body: (() => { try { return f.contentDocument?.body?.innerText.length } catch { return "x" } })() } }); const hit = document.elementFromPoint(195, 300); return { r, fr, hit: hit?.tagName + "." + String(hit?.className).slice(0, 60) } })))
    }
    if (process.env.DUMP === "theme") { await tab("Theme"); await sleep(600); await page.evaluate(() => { const g = [...document.querySelectorAll("[data-theme-group-row]")].find((e) => /colou?r/i.test(e.textContent ?? "")); g?.click() }); await sleep(800) }
    if (process.env.DUMP) console.log(await page.evaluate(() => [...document.querySelectorAll("button,[role=button],[role=tab]")].filter((b) => b.getBoundingClientRect().height > 0).map((b) => `${b.getAttribute("aria-label") ?? (b.textContent ?? "").trim().slice(0, 24)}${[...b.attributes].filter((a) => a.name.startsWith("data-")).map((a) => ` [${a.name}]`).join("")}`).join("\n")))
    R.heap.push(await heap())
    const history = []
    for (let n = 0; n < ACTIONS; n++) {
      const name = pick(bag)
      const before = name === "undoBurst" ? await state() : null
      const ok = await act(name, A[name])
      if (name === "undoBurst" && ok) {
        await sleep(600)
        const now = await state()
        if (JSON.stringify(now) !== JSON.stringify(before)) problem("undo", action, `undo then redo of the same count changed the page: list ${before.list.length} -> ${now.list.length}${JSON.stringify(now.list) !== JSON.stringify(before.list) ? " (order or sections)" : ""}${JSON.stringify(now.marks) !== JSON.stringify(before.marks) ? `, texts ${before.marks.length} -> ${now.marks.length}` : ""}`)
        if (JSON.stringify(now) !== JSON.stringify(before) && process.env.DEBUG) console.log("    undo detail:", JSON.stringify({ gone: before.marks.filter((m) => !now.marks.includes(m)).map((m) => [m, typed.get(m)]), came: now.marks.filter((m) => !before.marks.includes(m)).map((m) => [m, typed.get(m)]), listGone: before.list.filter((x) => !now.list.includes(x)), listNew: now.list.filter((x) => !before.list.includes(x)) }))
      }
      if (["addSection", "removeSection", "duplicateSection", "moveSection"].includes(name) && ok) history.push(name)
      await stuck(action)
      if (n % 25 === 24) R.heap.push(await heap())
      if (OUT && (process.env.HEAPSNAP ?? "").split(",").map(Number).includes(n + 1)) await snapshot(`${template}-${width}-heap-${n + 1}.heapsnapshot`)
      /* Every 40 actions: saved, read back, reloaded. */
      /* RELOAD_EVERY=0: never in between (a heap over the whole run, one page held open). */
      const every = Number(process.env.RELOAD_EVERY ?? 40)
      if ((every && n % every === every - 1) || n === ACTIONS - 1) {
        action = `reload#${n}`
        /* The editor opens on home after a reload (the probe's address carries no page): read home. */
        if (!(await goTo("home"))) problem("stuck", action, `the page list never marked Home open (it marks ${currentPage})`)
        await sleep(1200)
        await sleep(800)
        const saved = await waitSaved()
        if (!saved) problem("stuck", action, `never Saved: ${await saveLabel()}`)
        await sleep(400)
        const shown = await state()
        const server = draftOf(host.store.pages[currentPage]).filter((x) => !x.group && !["header", "footer"].includes(x.type)).map((x) => x.id)
        if (saved && JSON.stringify(shown.body) !== JSON.stringify(server)) {
          problem("lost", action, `the server's ${currentPage} draft is not what the editor showed once Saved: shown ${shown.body.length}, saved ${server.length}; only shown ${shown.body.filter((x) => !server.includes(x)).slice(0, 4).join(",")}; only saved ${server.filter((x) => !shown.body.includes(x)).slice(0, 4).join(",")}${shown.body.length === server.length ? " (order)" : ""}`)
        }
        await openEditor()
        await sleep(1200)
        const again = await state()
        if (JSON.stringify(again.list) !== JSON.stringify(shown.list)) problem("lost", action, `after the reload the list differs: ${shown.list.length} -> ${again.list.length}; gone ${shown.list.filter((x) => !again.list.includes(x)).slice(0, 4).join(",")}; new ${again.list.filter((x) => !shown.list.includes(x)).slice(0, 4).join(",")}`)
        const lostMarks = shown.marks.filter((m) => !again.marks.includes(m))
        if (lostMarks.length) {
          /* Where the server has it, if anywhere: another page, the settings, or nowhere. */
          const where = lostMarks.map((m) => `${m} in ${[...Object.entries(host.store.pages).filter(([, row]) => JSON.stringify(row).includes(m)).map(([k]) => k), ...(JSON.stringify(host.store.settings).includes(m) ? ["settings"] : [])].join("+") || "nothing saved"} (typed in ${typed.get(m) ?? "?"})`)
          problem("lost", action, `texts typed and saved gone after the reload: ${where.slice(0, 4).join(", ")}`)
          if (process.env.DEBUG) {
            for (const m of lostMarks) {
              const rows = draftOf(host.store.pages[currentPage])
              const hit = rows.filter((x) => JSON.stringify(x).includes(m)).map((x) => ({ id: x.id, type: x.type, group: x.group, disabled: x.disabled ?? x.settings?.disabled, at: rows.indexOf(x), inList: again.list.includes(x.id), json: JSON.stringify(x).slice(0, 600) }))
              const h = await page.$("iframe[data-compat-frame='front']")
              const f = h ? await h.contentFrame() : null
              const ids = hit.map((x) => x.id)
              const canvas = f ? await f.evaluate((ids, m) => ({ ids: ids.map((id) => { const el = document.getElementById(`shopify-section-${id}`) ?? document.querySelector(`[data-section-id="${id}"]`); return { id, there: !!el, text: el ? (el.textContent ?? "").replace(/\s+/g, " ").slice(0, 200) : null } }), has: (document.body?.textContent ?? "").includes(m) }), ids, m).catch((e) => String(e)) : "no frame"
              await sleep(6000)
              const later = f ? await f.evaluate((m) => (document.body?.textContent ?? "").includes(m), m).catch(() => "x") : "no frame"
              console.log("    lost detail:", m, JSON.stringify({ hit, canvas, after6s: later }))
            }
          }
        }
      }
    }
    R.heap.push(await heap())

    /* Publish, from the panel. */
    action = "publish"
    await profiling("publish", () => act("publish", async () => {
      await waitSaved()
      const opened = await page.evaluate(() => { const b = document.querySelector("[data-editor-first-publish]") ?? [...document.querySelectorAll("button")].find((x) => /^Publish$/.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim())); b?.click(); return !!b })
      if (!opened) return false
      await sleep(600)
      return page.evaluate(() => { const b = [...document.querySelectorAll("[role=dialog] button, [data-publish-panel] button")].find((x) => /^(Publish|Go live|Publish now|Publish website)/.test((x.textContent ?? "").trim()) && !x.disabled); b?.click(); return !!b })
    }))
    await stuck("publish")
    await sleep(1500)
    if (host.store.status !== "published") problem("lost", "publish", "Publish pressed and the store is not live")

    /* Two tabs on the same page: B saves, A edits and saves; A must be told, not write over B. */
    action = "two-tabs"
    currentPage = "home"
    expect409 = true
    await page.evaluate(() => { window.__r82.action = "two-tabs" })
    const pageB = await ctx.newPage()
    await pageB.setViewport({ width, height, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
    pageB.on("pageerror", (e) => problem("error", "two-tabs (tab B)", e.stack ?? e.message))
    if (!native) await pageB.evaluateOnNewDocument(() => { try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ } })
    await pageB.goto(base, { waitUntil: "domcontentloaded" })
    await pageB.waitForFunction(() => !!document.querySelector("[data-section-row]"), { timeout: 120_000 })
    await sleep(2500)
    const beforeB = serverList(currentPage)
    const swap = async (p) => {
      const ids = await p.evaluate(() => [...document.querySelectorAll('[data-section-group="template"] [data-section-row]')].map((e) => e.getAttribute("data-section-row")))
      const id = ids[1] ?? ids[0]
      if (!id) return false
      await p.evaluate((id) => document.querySelector(`[data-section-more="${CSS.escape(id)}"]`)?.click(), id)
      await p.waitForSelector('[data-action-item="duplicate"]', { timeout: 3000 }).catch(() => {})
      return p.evaluate(() => { const el = document.querySelector('[data-action-item="duplicate"]'); el?.click(); return !!el })
    }
    if (await swap(pageB)) {
      for (let i = 0; i < 40 && JSON.stringify(serverList(currentPage)) === JSON.stringify(beforeB); i++) {
        await pageB.evaluate(() => [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Save" && !x.disabled)?.click())
        await sleep(400)
      }
      const afterB = serverList(currentPage)
      await sleep(1500)
      /* A, which loaded before B saved, now edits the same page. */
      await page.bringToFront()
      if (process.env.DEBUG) console.log("      A before its edit:", JSON.stringify({ rows: await templateRows(), label: await saveLabel(), conflict: await page.evaluate(() => document.querySelector("[data-sync-conflict], [role=alert]")?.textContent?.slice(0, 120) ?? null) }))
      await swap(page)
      await sleep(4000)
      const afterA = serverList(currentPage)
      const bKept = afterB.filter((id) => !beforeB.includes(id)).every((id) => afterA.includes(id))
      const told = await page.evaluate(() => /another tab|another device|changed in another/i.test(document.body.innerText))
      if (process.env.DEBUG) console.log("      two tabs:", JSON.stringify({ afterB: afterB.slice(2, 6), afterA: afterA.slice(2, 6), told, conflicts: host.store.conflicts, failed: host.failed.slice(-5) }))
      if (!bKept && !told) problem("lost", "two-tabs", "tab A wrote over tab B's save without a word")
      if (!bKept && told) problem("lost", "two-tabs", "tab A wrote over tab B's save (and said so)")
    }
    await pageB.close()
    expect409 = false

    /* The page's own errors and long tasks. */
    const kept = await page.evaluate(() => ({ long: window.__r82.long, errors: window.__r82.errors, boundary: window.probeBoundary ?? [] })).catch(() => ({ long: [], errors: [], boundary: [] }))
    for (const l of kept.long) problem("long", l.action, `${l.ms} ms`)
    for (const e of kept.errors) problem("error", e.action, e.what)
    for (const b of kept.boundary) problem("error", "boundary", `error screen: ${b}`)
    R.store = { saves: host.store.saves, conflicts: host.store.conflicts }
    if (OUT) await page.screenshot({ path: join(OUT, `${template}-${width}-end.png`) })
  } catch (e) {
    problem("driver", action, e.stack ?? e.message)
    if (OUT) await page.screenshot({ path: join(OUT, `${template}-${width}-driver.png`) }).catch(() => {})
  } finally {
    await cdp.send("Page.stopScreencast").catch(() => {})
    await ctx.close().catch(() => {})
  }
  return R
}

/* ── all of it ────────────────────────────────────────────────────────── */
const host = storeServer()
await new Promise((ok) => host.server.listen(0, "127.0.0.1", ok))
const base = `http://127.0.0.1:${host.server.address().port}`
host.tmp = (await import("node:fs")).mkdtempSync(join((await import("node:os")).tmpdir(), "r82-"))
writeFileSync(join(host.tmp, "r82.png"), await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer())
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-precise-memory-info"] })
const results = []
try {
  for (const t of TEMPLATES) {
    const theme = t === "native" ? { native: true, settings: {}, pages: lib.nativePages(), assets: {}, filesAnswer: () => ({ files: {} }) } : { ...(await lib.load(`materia/${t}`)), id: t }
    for (const width of WIDTHS) {
      host.reset(theme)
      const t0 = Date.now()
      const r = await run(browser, host, base, t, width)
      r.ms = Date.now() - t0
      results.push(r)
      const by = {}
      for (const p of r.problems) by[p.kind] = (by[p.kind] ?? 0) + 1
      const heapLine = r.heap.filter((x) => x !== null).join(" -> ")
      if (r.unsettledReads) console.log(`      reads that waited for the canvas to come to rest: ${r.unsettledReads}`)
      console.log(`${t.padEnd(9)} ${String(width).padStart(4)}  ${r.actions} actions in ${Math.round(r.ms / 1000)}s  ${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(", ") || "no problems"}  heap MB ${heapLine}`)
      console.log(`      done: ${Object.entries(r.byKind).map(([k, n]) => `${k} ${n}`).join(", ")}`)
      if (OUT) writeFileSync(join(OUT, "report.json"), JSON.stringify(results, null, 1))
      if (process.env.VERBOSE) for (const p of r.problems.slice(0, 40)) console.log(`      ${p.kind.padEnd(8)} ${p.action.padEnd(24)} ${p.what.slice(0, 160)}`)
    }
  }
} finally {
  await browser.close()
  host.server.close()
}

/* Ranked: the same problem (kind and its first words) across every run. */
const groups = new Map()
for (const r of results) for (const p of r.problems) {
  const key = `${p.kind}: ${p.what.replace(/R82-[a-z0-9]+/g, "R82-*").replace(/\d+/g, "N").slice(0, 110)}`
  const g = groups.get(key) ?? { n: 0, runs: new Set(), actions: new Set() }
  g.n++
  g.runs.add(`${r.template}@${r.width}`)
  g.actions.add(p.action.replace(/#\d+/, ""))
  groups.set(key, g)
}
console.log("\nRanked by how often:")
for (const [k, g] of [...groups].sort((a, b) => b[1].n - a[1].n).slice(0, 40)) console.log(`  ${String(g.n).padStart(4)}  ${k}  [${[...g.actions].slice(0, 4).join(",")}] (${[...g.runs].slice(0, 4).join(" ")}${g.runs.size > 4 ? ` +${g.runs.size - 4}` : ""})`)
const total = results.reduce((s, r) => s + r.problems.length, 0)
console.log(`\nR82 in all: ${total} problems over ${results.reduce((s, r) => s + r.actions, 0)} actions`)
if (OUT) writeFileSync(join(OUT, "report.json"), JSON.stringify(results, null, 1))
process.exit(process.env.EXPECT && total ? 1 : 0)
