/**
 * ===========================================================================
 *  THE EDITOR, HUNTED FOR BUGS ONE CASE AT A TIME (round 85)
 * ===========================================================================
 * The owner: "find more bugs, fix more things, make sure you're 100% done".
 *
 * The real editor (scripts/render-editor-probe.tsx through editor-probe-
 * harness.mjs) against the store scripts/check-editor-stress-r82.mjs keeps
 * (pages, settings, sync-global and Publish with the routes' versions and
 * 409s), on Materia templates (one of them a new one: takeone, plainwork,
 * vslhigh, linkbio) at 1280 and 390. Unlike r82's random walk, each case
 * here is one thing a person does, with what they must see at the end.
 * PROBE_CHAOS (render-editor-probe.tsx) makes a route fail on cue.
 *
 *   node scripts/check-editor-hunt-r85.mjs
 *     TEMPLATES=takeone,vslhigh,clothing   WIDTHS=1280,390   ONLY=<regex of case names>
 *     EDITOR_BUNDLE=<file> (before and after are two bundles)   OUT=<dir> (screenshots)
 *
 * Exit 1 when a case fails.
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import sharp from "sharp"

const root = process.cwd()
const TEMPLATES = (process.env.TEMPLATES ?? "takeone,vslhigh,clothing").split(",")
const WIDTHS = (process.env.WIDTHS ?? "1280,390").split(",").map(Number)
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, "i") : null
const OUT = process.env.OUT ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
if (OUT) mkdirSync(OUT, { recursive: true })

const dumper = join(root, `scripts/.r85-hunt-store-${process.pid}.mjs`)
execFileSync(process.execPath, [join(root, "node_modules/esbuild/bin/esbuild"), join(root, "scripts/r82-stress-store.ts"), "--bundle", "--platform=node", "--format=esm", `--outfile=${dumper}`, `--alias:@=${root}`, "--log-level=error", "--packages=external"], { stdio: "inherit" })
let lib
try { lib = await import(dumper) } finally { rmSync(dumper, { force: true }) }
const { bundle, css } = await import("./editor-probe-harness.mjs")
const PNG = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer()
const UPLOAD = join(mkdtempSync(join(tmpdir(), "r85-")), "r85.png")
writeFileSync(UPLOAD, PNG)

/* ── the store (as round 82's) ────────────────────────────────────────── */
const draftOf = (row) => (row ? row.draft_sections ?? row.sections ?? [] : [])
function storeServer() {
  let theme = null
  let store = null
  const answers = new Map()
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1")
    const body = await new Promise((ok) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => ok(b)) })
    const send = (status, value, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type.replace("; raw", ""), "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" })
      res.end(type === "application/json" ? JSON.stringify(value) : value)
    }
    if (url.pathname === "/") {
      const compat = { settings: theme.settings, pages: theme.pages, sources: {}, files: {} }
      return send(200, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(compat).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";window.PROBE_STORE=location.origin;window.PROBE_API_DELAY_MS=40;window.PROBE_UPLOAD_URL=location.origin+"/up/";window.PROBE_UPLOAD_MS=150;</script><script src="/editor-probe.js"></script></body></html>`, "text/html")
    }
    if (url.pathname === "/editor-probe.js") return send(200, readFileSync(bundle), "text/javascript")
    /* An uploaded picture, where the storage stub says it landed. */
    if (url.pathname.startsWith("/up/")) return send(200, PNG, "image/png")
    if (/^\/(images|icons|fonts|flags)\/|^\/[\w.-]+\.(svg|png|webp|ico|jpg)$/.test(url.pathname) && !url.pathname.includes("..")) {
      try { return send(200, readFileSync(join(root, "public", url.pathname)), url.pathname.endsWith(".svg") ? "image/svg+xml" : "image/png") } catch { /* a 404 below */ }
    }
    if (url.pathname.startsWith("/website-builder/code/")) return send(200, "<!doctype html><title>code</title>", "text/html")
    if (url.pathname === "/r68-files") {
      if (!answers.has(url.search)) answers.set(url.search, JSON.stringify(theme.filesAnswer(url.search)))
      return send(200, answers.get(url.search), "application/json; raw")
    }
    const asset = url.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
    if (asset) {
      const name = decodeURIComponent(asset[1])
      let text = theme.assets?.[`shopify/assets/${name}`]
      if (text === undefined && !name.includes("..")) for (const dir of [`theme-packages/materia/templates/${theme.id}/assets`, "theme-packages/materia/base/assets"]) { try { text = readFileSync(join(root, dir, name)); break } catch { /* next */ } }
      if (typeof text === "string" && text.startsWith("base64:")) text = Buffer.from(text.slice(7), "base64")
      if (text === undefined) return send(404, "", "text/plain")
      if (Buffer.isBuffer(text)) return send(200, text, /\.png$/.test(name) ? "image/png" : /\.svg$/.test(name) ? "image/svg+xml" : /\.woff2$/.test(name) ? "font/woff2" : "application/octet-stream")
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
      return send(200, { page: row, sections: draftOf(row), has_draft: !!row && row.draft_sections !== null, version: lib.pageVersion(row) })
    }
    if (url.pathname === `${base}/sections` && req.method === "PUT") {
      if (!json?.page_key || !Array.isArray(json.sections)) return send(400, { error: "Invalid body" })
      const row = store.pages[json.page_key] ?? null
      if (json.base_version && json.base_version !== lib.pageVersion(row) && !lib.sameJson(draftOf(row), json.sections)) {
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
      store.syncs++
      return send(200, { ok: true, synced: versions.length, versions })
    }
    if (url.pathname === `${base}/settings` && req.method === "PUT") {
      const row = store.settings
      const draft = json?.draft_settings
      if (!draft || typeof draft !== "object") return send(400, { error: "Invalid body" })
      if (json.base_version && json.base_version !== lib.settingsVersion(row) && !lib.sameJson(row.draft_settings ?? row.settings, draft)) {
        return send(409, { error: "The theme settings changed in another tab or device.", conflict: "settings", version: lib.settingsVersion(row), settings: row.draft_settings ?? row.settings })
      }
      store.settings = { settings: row.settings, draft_settings: draft }
      return send(200, { settings: store.settings, version: lib.settingsVersion(store.settings) })
    }
    if (url.pathname === `${base}/settings` && req.method === "GET") return send(200, { settings: store.settings, version: lib.settingsVersion(store.settings) })
    if (url.pathname === `${base}/publish` && req.method === "GET") return send(200, { job: "done" })
    if (url.pathname === `${base}/publish` && req.method === "POST") {
      for (const row of Object.values(store.pages)) if (row.draft_sections) { row.sections = row.draft_sections; row.draft_sections = null }
      if (store.settings.draft_settings) store.settings = { settings: store.settings.draft_settings, draft_settings: null }
      store.status = "published"
      return send(200, { ok: true, status: "published", job: "done" })
    }
    return send(404, { error: "not in the probe store" })
  })
  return {
    server,
    get store() { return store },
    reset(t) {
      theme = t
      const pages = {}
      for (const [k, list] of Object.entries(t.pages)) pages[k] = { sections: list, draft_sections: null }
      store = { settings: { settings: t.settings, draft_settings: null }, pages, status: "draft", saves: 0, syncs: 0 }
      answers.clear()
    },
  }
}

/* ── one editor ───────────────────────────────────────────────────────── */
async function editor(browser, base, width) {
  const phone = width < 640
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width, height: phone ? 844 : 860, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ } })
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 200)))
  page.on("console", (m) => { if (m.type() === "error" && !/^Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  page.on("dialog", (d) => { E.dialogs.push(d.type()); d.accept().catch(() => {}) })
  const E = {
    page, ctx, phone, errors, dialogs: [],
    async open() {
      await page.goto(base, { waitUntil: "domcontentloaded" })
      await page.waitForFunction(() => !document.querySelector(".wb-loading-line") && !!document.querySelector("iframe[data-compat-frame='front']") && !!document.querySelector("[data-section-row]"), { timeout: 120_000, polling: 200 })
      await sleep(1200)
    },
    eval: (fn, ...a) => page.evaluate(fn, ...a),
    async esc(n = 3) { for (let i = 0; i < n; i++) { await page.keyboard.press("Escape"); await sleep(120) } },
    async back() {
      for (let i = 0; i < 3; i++) {
        const has = await page.evaluate(() => { const b = [...document.querySelectorAll("[data-panel-back] > button")].find((x) => x.getBoundingClientRect().width > 0); b?.click(); return !!b })
        if (!has) break
        await sleep(250)
      }
    },
    async tab(name) { return page.evaluate((name) => { const t = [...document.querySelectorAll("[role=tab]")].find((e) => (e.textContent ?? "").trim() === name); t?.click(); return !!t }, name) },
    async list() {
      await E.back()
      if (await page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].some((r) => r.getBoundingClientRect().height > 0))) return true
      await E.tab("Sections")
      await sleep(500)
      return page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].some((r) => r.getBoundingClientRect().height > 0))
    },
    rows: (group = "template") => page.evaluate((g) => [...document.querySelectorAll(`[data-section-group="${g}"] [data-section-row]`)].map((e) => e.getAttribute("data-section-row")).filter((id, i, a) => a.indexOf(id) === i), group),
    allRows: () => page.evaluate(() => [...document.querySelectorAll("[data-section-row]")].map((e) => e.getAttribute("data-section-row")).filter((id, i, a) => a.indexOf(id) === i)),
    async openSection(id) {
      await E.list()
      await page.evaluate((id) => { const r = document.querySelector(`[data-section-row="${CSS.escape(id)}"]`); r?.scrollIntoView({ block: "center" }); r?.click() }, id)
      await sleep(600)
    },
    /** The first text field of the open section's panel; typed into as a person types. */
    async typeFirst(text) {
      /* A field whose words the canvas shows (a heading, a line of text), so what is typed is seen; the caret at its end, as a person adds to it. */
      const shown = (await E.frameText()).replace(/\s+/g, " ")
      const h = await page.evaluateHandle((shown) => {
        const all = [...document.querySelectorAll("[data-wb-section-panel] input[type='text'], [data-wb-section-panel] textarea, [data-setting-field] input[type='text'], [data-setting-field] textarea")].filter((e) => e.getBoundingClientRect().height > 0 && !e.disabled && !e.readOnly)
        return all.find((e) => e.value.trim().length >= 4 && /[a-z]{3}/i.test(e.value) && shown.includes(e.value.trim().replace(/\s+/g, " "))) ?? null
      }, shown)
      const el = h.asElement()
      if (!el) return null
      const field = await el.evaluate((e) => e.closest("[data-setting-field]")?.getAttribute("data-setting-field") ?? e.getAttribute("aria-label") ?? e.name ?? "")
      await el.evaluate((e) => { e.scrollIntoView({ block: "center" }); e.focus(); const n = e.value.length; e.setSelectionRange?.(n, n) })
      await page.keyboard.type(text, { delay: 8 })
      return field || "?"
    },
    /** typeFirst in the open section, or else in the first of the page's sections that has such a field. */
    async typeSomewhere(text) {
      const here = await E.typeFirst(text)
      if (here) return here
      for (const id of (await E.rows()).slice(0, 8)) {
        await E.openSection(id)
        const f = await E.typeFirst(text)
        if (f) return f
      }
      return null
    },
    /** A function run in the canvas's front document (its own origin: through the protocol, not contentDocument). */
    inFrame: async (fn, ...a) => {
      const h = await page.$("iframe[data-compat-frame='front']")
      const f = h ? await h.contentFrame() : null
      return f ? f.evaluate(fn, ...a).catch(() => null) : null
    },
    canvasIds: () => E.inFrame(() => [...document.querySelectorAll(".shopify-section[data-section-id]")].map((e) => e.getAttribute("data-section-id"))).then((x) => x ?? []),
    label: () => page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => /^(Save|Saved|Saving|Publish|Publishing|Still publishing)$/.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim()))
      return b ? (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() : null
    }),
    problem: () => page.evaluate(() => document.querySelector("[data-save-problem]")?.textContent?.trim() ?? null),
    frameText: async () => {
      const h = await page.$("iframe[data-compat-frame='front']")
      const f = h ? await h.contentFrame() : null
      return f ? f.evaluate(() => document.body?.textContent ?? "").catch(() => "") : ""
    },
    chaos: (body) => page.evaluate((b) => { window.PROBE_CHAOS = b ? new Function("m", "u", b) : undefined }, body),
    async shot(name) { if (OUT) await page.screenshot({ path: join(OUT, `${name}.png`) }).catch(() => {}) },
  }
  return E
}

/* ── the cases ────────────────────────────────────────────────────────── */
const mark = () => `R85${Math.random().toString(36).slice(2, 8)}`
const has = (row, m) => JSON.stringify(row ?? null).includes(m)
const until = async (fn, ms = 15_000, step = 250) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(step) } return false }

const CASES = {
  /** SLIDERDEBUG: a slider's number box and the arrow keys, step by step (only with ONLY=sliderdebug). */
  async sliderdebug(E) {
    if (!ONLY?.test("sliderdebug")) return { skip: "ONLY=sliderdebug" }
    await E.openSection((await E.rows())[0])
    const steps = []
    const read = () => E.eval(() => { const i = document.querySelector("[data-slider-row] + div input"); return { v: i?.value, focused: document.activeElement === i, active: document.activeElement?.tagName, thumb: document.querySelector("[data-slider-row] [role=slider]")?.getAttribute("aria-valuenow") } })
    steps.push(["start", await read()])
    await E.eval(() => { const i = document.querySelector("[data-slider-row] + div input"); i?.scrollIntoView({ block: "center" }); i?.focus() })
    await sleep(150)
    steps.push(["focused", await read()])
    await E.page.keyboard.press("ArrowUp")
    await sleep(150)
    steps.push(["up", await read()])
    await E.page.keyboard.press("ArrowUp")
    await sleep(150)
    steps.push(["up2", await read()])
    await E.page.keyboard.type("7")
    await sleep(150)
    steps.push(["typed 7", await read()])
    await E.page.keyboard.press("Enter")
    await sleep(300)
    steps.push(["enter", await read()])
    await E.eval(() => document.querySelector("[data-slider-row] [role=slider]")?.focus())
    await E.page.keyboard.press("ArrowRight")
    await sleep(300)
    steps.push(["thumb right", await read()])
    return { ok: true, got: steps }
  },
  /** DUMP: what the canvas frame holds (only with ONLY=dump). */
  async dump(E) {
    if (!ONLY?.test("dump")) return { skip: "ONLY=dump" }
    const ids = await E.rows()
    const info = await E.eval(() => {
      const d = document.querySelector("iframe[data-compat-frame='front']")?.contentDocument
      if (!d) return "no doc"
      return [...d.querySelectorAll("[id^='shopify-section'], .shopify-section, [data-section-id]")].slice(0, 8).map((e) => `${e.tagName}#${e.id} .${String(e.className).slice(0, 60)} ${[...e.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `${a.name}=${a.value.slice(0, 30)}`).join(" ")}`)
    })
    if (process.env.HERO) {
      await sleep(4000)
      await E.shot("dump-hero")
      return { ok: true, got: await E.inFrame(() => { const s = document.querySelector(".shopify-section[data-section-id='hero']"); const r = s?.getBoundingClientRect(); const texts = [...(s?.querySelectorAll("h1, h2, p, a") ?? [])].slice(0, 5).map((e) => { const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return `${e.tagName} "${(e.textContent ?? "").trim().slice(0, 30)}" op=${cs.opacity} vis=${cs.visibility} color=${cs.color} y=${Math.round(b.top)} h=${Math.round(b.height)} tr=${cs.transform}` }); return { r: r && [r.top, r.height], cls: s?.className, bodyCls: document.body.className.slice(0, 120), texts, html: document.documentElement.className.slice(0, 120) } }) }
    }
    const tabs = await E.eval(() => [...document.querySelectorAll("[role=tab]")].map((e) => (e.textContent ?? "").trim()))
    const h = await E.page.$("iframe[data-compat-frame='front']")
    const f = await h.contentFrame()
    const canvas = await f.evaluate(() => [...document.querySelectorAll(".shopify-section, [data-section-id]")].slice(0, 6).map((e) => `${e.tagName}#${e.id} .${String(e.className).slice(0, 50)} ${[...e.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `${a.name}=${a.value.slice(0, 30)}`).join(" ")}`))
    await E.tab("Theme")
    await sleep(800)
    const buttons = await E.eval(() => [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().left < 400).map((b) => `${(b.getAttribute("aria-label") ?? b.textContent ?? "").trim().slice(0, 30)}${[...b.attributes].filter((a) => a.name.startsWith("data-")).map((a) => ` [${a.name}]`).join("")}`))
    return { ok: true, got: { ids, info, tabs, canvas, buttons } }
  },
  /**
   * 1. THE HEADER'S COPY TO THE OTHER PAGES FAILS. The header is edited on Home; the page saves,
   * sync-global answers 500. The editor must not say Saved while every other page still has the old
   * header (Publish would put it live there), and must write it once the route answers again.
   */
  async "header-sync-fails"(E, host) {
    const heads = [...(await E.rows("header")), ...(await E.rows("footer"))]
    if (!heads.length) return { skip: "no header group" }
    await E.chaos(`return /sections\\/sync-global/.test(u) ? { status: 500 } : null`)
    const m = mark()
    let field = null
    /* The first section of the header or footer group with words the canvas shows (an announcement bar, the header, the footer). */
    for (const id of heads) {
      await E.openSection(id)
      field = await E.typeFirst(` ${m}`)
      if (field) break
    }
    if (!field) return { skip: "no text field in the header or footer" }
    await until(async () => has(host.store.pages.home, m), 15_000)
    await sleep(2500)
    const label = await E.label()
    const problem = await E.problem()
    const others = Object.keys(host.store.pages).filter((k) => k !== "home")
    const said = label !== "Saved" || !!problem
    await E.chaos(null)
    const healed = await until(async () => others.every((k) => has(host.store.pages[k], m)), 25_000, 500)
    return {
      ok: said && healed,
      got: { field, homeSaved: has(host.store.pages.home, m), labelWhileFailing: label, problem, otherPagesHaveItAfter: healed },
      want: "not Saved while the other pages miss the header, and written to them once the route answers",
    }
  },
  /** 2. A page save that fails twice with a 500: told, then saved on its own. */
  async "page-save-500"(E, host) {
    const id = (await E.rows())[0]
    let n = 0
    await E.page.exposeFunction("__r85n", () => ++n).catch(() => {})
    await E.chaos(`if (m === "PUT" && /\\/sections$/.test(u)) { window.__r85c = (window.__r85c || 0) + 1; if (window.__r85c <= 2) return { status: 500 } } return null`)
    await E.openSection(id)
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    const told = await until(async () => !!(await E.problem()), 12_000)
    const problem = await E.problem()
    const saved = await until(async () => has(host.store.pages.home, m), 30_000, 500)
    const gone = await until(async () => !(await E.problem()) && /^(Saved|Publish)$/.test((await E.label()) ?? ""), 8000)
    await E.chaos(null)
    return { ok: told && saved && gone, got: { told, problem, saved, cleared: gone, label: await E.label() }, want: "a problem said, then saved on its own and the problem gone" }
  },
  /** 3. Offline while typing: told so; back online, saved. */
  async "offline-then-back"(E, host) {
    const id = (await E.rows())[0]
    await E.openSection(id)
    await E.page.setOfflineMode(true)
    await E.eval(() => window.dispatchEvent(new Event("offline")))
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) { await E.page.setOfflineMode(false); return { skip: "no text field" } }
    const told = await until(async () => /offline/i.test((await E.problem()) ?? ""), 12_000)
    const problem = await E.problem()
    await E.page.setOfflineMode(false)
    await E.eval(() => window.dispatchEvent(new Event("online")))
    const saved = await until(async () => has(host.store.pages.home, m), 20_000, 500)
    const cleared = await until(async () => !(await E.problem()), 6000)
    return { ok: told && saved && cleared, got: { told, problem, saved, cleared }, want: "You're offline said, saved once back" }
  },
  /** 4. Another device saved the page: the next save is not written over it, and the person is told. */
  async "conflict-409"(E, host) {
    const id = (await E.rows())[0]
    const row = host.store.pages.home
    const other = mark()
    const list = draftOf(row).map((s) => s.id === id ? { ...s, settings: { ...s.settings, __other: other } } : s)
    host.store.pages.home = { sections: row.sections, draft_sections: list }
    await E.openSection(id)
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    const told = await until(async () => /another tab or device|changed somewhere else/i.test(await E.eval(() => document.body.innerText)), 12_000)
    const kept = has(host.store.pages.home, other)
    return { ok: told && kept, got: { told, otherKept: kept }, want: "the other device's save kept, the conflict said" }
  },
  /** 5. Reload straight after typing (before autosave): the browser asks, or the edit is there after. */
  async "reload-mid-edit"(E, host) {
    const id = (await E.rows())[0]
    await E.openSection(id)
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    const dialogs = E.dialogs.length
    /* location.reload(), not the protocol's reload: that one skips the page's beforeunload, which a person's reload never does. */
    await sleep(Number(process.env.RELOAD_AFTER ?? 0))
    await E.eval(() => setTimeout(() => location.reload(), 0))
    await sleep(1500)
    const asked = E.dialogs.length > dialogs
    await E.open()
    await sleep(1500)
    const after = (await E.frameText()).includes(m)
    return { ok: asked || after, got: { asked, afterReload: after, server: has(host.store.pages.home, m), after: Number(process.env.RELOAD_AFTER ?? 0) }, want: "asked before leaving, or the edit kept" }
  },
  /** 6. Hide a section from its row: the canvas stops drawing it; undo brings it back; saved hidden. */
  async "hide-and-undo"(E, host) {
    await E.list()
    const ids = await E.rows()
    const id = ids[1] ?? ids[0]
    const before = await E.inFrame((id) => document.querySelector(`.shopify-section[data-section-id="${CSS.escape(id)}"]`)?.getBoundingClientRect().height ?? -1, id)
    const done = await E.eval((id) => { const b = document.querySelector(`[data-section-row="${CSS.escape(id)}"] [data-section-hide], [data-section-visibility="${CSS.escape(id)}"]`); b?.click(); return !!b }, id)
    if (!done) {
      const ok = await E.eval((id) => { const b = document.querySelector(`[data-section-more="${CSS.escape(id)}"]`); b?.click(); return !!b }, id)
      await sleep(300)
      const hid = ok && await E.eval(() => { const el = [...document.querySelectorAll("[data-action-item]")].find((e) => /hide/i.test(e.getAttribute("data-action-item") + " " + e.textContent)); el?.click(); return !!el })
      if (!hid) { await E.esc(); return { skip: "no hide control found" } }
    }
    await sleep(1500)
    const hidden = await E.inFrame((id) => { const el = document.querySelector(`.shopify-section[data-section-id="${CSS.escape(id)}"]`); return !el || el.getBoundingClientRect().height === 0 || getComputedStyle(el).display === "none" }, id)
    const saved = await until(async () => { const s = draftOf(host.store.pages.home).find((x) => x.id === id); return !!(s?.disabled || s?.hidden) }, 10_000)
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    await sleep(1800)
    const back = await E.inFrame((id) => document.querySelector(`.shopify-section[data-section-id="${CSS.escape(id)}"]`)?.getBoundingClientRect().height ?? -1, id)
    return { ok: before > 0 && hidden && saved && back > 0, got: { before, hidden, saved, afterUndo: back }, want: "hidden in the canvas and saved hidden; back after Undo" }
  },
  /** 7. Keyboard reorder: a focused grip and ArrowDown twice moves the row two places, keeps the focus, and the canvas and the save follow; Undo twice puts it back. */
  async "keyboard-reorder"(E, host) {
    await E.list()
    const ids = await E.rows()
    if (ids.length < 3) return { skip: "fewer than three sections" }
    const id = ids[0]
    const focused = await E.eval((id) => { const g = document.querySelector(`[data-section-row="${CSS.escape(id)}"] [aria-label^="Drag"]`); g?.focus(); return !!g && document.activeElement === g }, id)
    if (!focused) return { skip: "no grip to focus" }
    await E.page.keyboard.press("ArrowDown")
    await sleep(400)
    const keptFocus = await E.eval((id) => !!document.activeElement?.closest(`[data-section-row="${CSS.escape(id)}"]`), id)
    await E.page.keyboard.press("ArrowDown")
    await sleep(1500)
    const now = await E.rows()
    const canvas = await E.canvasIds()
    const moved = now.indexOf(id) === 2
    const canvasOrder = canvas.filter((x) => now.includes(x))
    const saved = await until(async () => draftOf(host.store.pages.home).map((s) => s.id).filter((x) => now.includes(x)).join() === now.join(), 10_000)
    await E.eval(() => { document.activeElement?.blur?.() })
    for (let i = 0; i < 2; i++) { await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click()); await sleep(400) }
    await sleep(800)
    const undone = (await E.rows()).join() === ids.join()
    return { ok: moved && keptFocus && canvasOrder.join() === now.join() && saved && undone, got: { moved, at: now.indexOf(id), keptFocus, canvasMatches: canvasOrder.join() === now.join(), saved, undone }, want: "moved two places with the focus kept, the canvas and the save in the same order, Undo twice restores" }
  },
  /** 8. Undo and redo of typed text: the field and the canvas both follow. */
  async "undo-redo-text"(E, host) {
    const id = (await E.rows())[0]
    await E.openSection(id)
    const m = mark()
    const field = await E.typeSomewhere(` ${m}`)
    if (!field) return { skip: "no text field" }
    await sleep(1500)
    const inCanvas = (await E.frameText()).includes(m)
    await E.eval(() => { document.activeElement?.blur?.() })
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    await sleep(1200)
    const fieldAfterUndo = await E.eval((m) => [...document.querySelectorAll("input, textarea")].some((e) => e.value.includes(m)), m)
    const canvasAfterUndo = (await E.frameText()).includes(m)
    await E.eval(() => document.querySelector('button[aria-label="Redo"]')?.click())
    await sleep(1200)
    const fieldAfterRedo = await E.eval((m) => [...document.querySelectorAll("input, textarea")].some((e) => e.value.includes(m)), m)
    const canvasAfterRedo = (await E.frameText()).includes(m)
    const saved = await until(async () => has(host.store.pages.home, m), 10_000)
    return { ok: inCanvas && !fieldAfterUndo && !canvasAfterUndo && fieldAfterRedo && canvasAfterRedo && saved, got: { field, inCanvas, fieldAfterUndo, canvasAfterUndo, fieldAfterRedo, canvasAfterRedo, saved }, want: "Undo takes the text out of the field and the canvas, Redo puts it back, saved" }
  },
  /** 8b. A plain text field typed in twice with a pause, then Ctrl+Z and Ctrl+Shift+Z with the caret in it. */
  async "text-ctrlz"(E, host) {
    const ids = await E.rows()
    let field = null
    const a = mark(), b = mark()
    for (const id of ids.slice(0, 4)) {
      await E.openSection(id)
      field = await E.typeFirst(` ${a}`)
      if (field) break
    }
    if (!field) return { skip: "no text field" }
    await sleep(1300)
    await E.page.keyboard.type(` ${b}`, { delay: 10 })
    await sleep(1300)
    const ctrl = async (shift) => { await E.page.keyboard.down("Control"); if (shift) await E.page.keyboard.down("Shift"); await E.page.keyboard.press("z"); if (shift) await E.page.keyboard.up("Shift"); await E.page.keyboard.up("Control"); await sleep(1200) }
    const value = () => E.eval(() => document.activeElement?.value ?? `(focus on ${document.activeElement?.tagName})`)
    await ctrl(false)
    const afterUndo = await value()
    const canvasUndo = await E.frameText()
    await ctrl(true)
    const afterRedo = await value()
    const canvasRedo = await E.frameText()
    const ok = afterUndo.includes(a) && !afterUndo.includes(b) && canvasUndo.includes(a) && !canvasUndo.includes(b) && afterRedo.includes(b) && canvasRedo.includes(b)
    void host
    return { ok, got: { field, undoField: afterUndo.slice(-24), undoCanvas: canvasUndo.includes(b) ? "has run 2" : "no run 2", redoField: afterRedo.slice(-24), redoCanvas: canvasRedo.includes(b) }, want: "Ctrl+Z takes the second run out of the field and the canvas, Ctrl+Shift+Z brings it back" }
  },
  /**
   * 14. BLOCKS IN THE SECTIONS TREE: a section's blocks shown; the first moved down one with its grip
   * and the keyboard; one removed; one added. Each is in the canvas order and the save, and Undo takes
   * each back in turn.
   */
  async "blocks-tree"(E, host) {
    await E.list()
    const sectionOf = (id) => draftOf(host.store.pages.home).find((s) => s.id === id)
    const id = await E.eval(() => {
      for (const ex of document.querySelectorAll("[data-section-expand]")) {
        const id = ex.getAttribute("data-section-expand")
        if (!ex.closest('[data-section-group="template"]')) continue
        return id
      }
      return null
    })
    const candidates = (await E.rows()).filter((x) => (sectionOf(x)?.blocks?.length ?? 0) >= 3)
    const sid = candidates[0] ?? id
    if (!sid || (sectionOf(sid)?.blocks?.length ?? 0) < 3) return { skip: "no section with three blocks" }
    await E.eval((sid) => { const ex = document.querySelector(`[data-section-expand="${CSS.escape(sid)}"]`); if (ex && ex.getAttribute("aria-expanded") !== "true") ex.click() }, sid)
    await sleep(600)
    const blockIds = () => (sectionOf(sid)?.blocks ?? []).map((b) => b.id)
    const start = blockIds()
    const treeKeys = () => E.eval((sid) => [...document.querySelectorAll(`[data-section-blocks="${CSS.escape(sid)}"] [data-tree-block], [data-section-blocks="${CSS.escape(sid)}"] [data-block-row]`)].map((e) => e.getAttribute("data-tree-block") ?? e.getAttribute("data-block-row")), sid)
    const keys0 = await treeKeys()
    if (!keys0.length) return { skip: "the tree drew no blocks" }
    const focused = await E.eval((sid) => { const g = document.querySelector(`[data-section-blocks="${CSS.escape(sid)}"] [data-block-grip]`); g?.scrollIntoView({ block: "center" }); g?.focus(); return !!g && document.activeElement === g }, sid)
    if (!focused) return { skip: "no block grip" }
    await E.page.keyboard.press("ArrowDown")
    const moved = await until(async () => { const b = blockIds(); return b[0] === start[1] && b[1] === start[0] }, 8000)
    const keys1 = await treeKeys()
    const removed = await E.eval((sid) => { const r = [...document.querySelectorAll(`[data-section-blocks="${CSS.escape(sid)}"] [data-block-remove]`)].pop(); r?.click(); return !!r }, sid)
    const afterRemove = removed && await until(async () => blockIds().length === start.length - 1, 8000)
    const added = await E.eval((sid) => { const a = [...document.querySelectorAll(`[data-section-blocks="${CSS.escape(sid)}"] [data-add-block]`)].pop(); a?.click(); return !!a }, sid)
    await sleep(500)
    if (await E.eval(() => !!document.querySelector("[data-block-picker-list] [role='option']"))) {
      await E.eval(() => { const r = [...document.querySelectorAll("[data-block-picker-list] [role='option']")].find((x) => x.getAttribute("aria-disabled") !== "true"); r?.click() })
      await sleep(400)
      await E.esc(1)
    }
    const afterAdd = added && await until(async () => blockIds().length === start.length, 8000)
    await E.eval(() => document.activeElement?.blur?.())
    const undo = async () => { await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click()); await sleep(900) }
    await undo()
    const u1 = await until(async () => blockIds().length === start.length - 1, 8000)
    await undo()
    const u2 = await until(async () => blockIds().length === start.length, 8000)
    await undo()
    const u3 = await until(async () => blockIds().join() === start.join(), 8000)
    return { ok: moved && keys1.join() !== keys0.join() && afterRemove && afterAdd && u1 && u2 && u3, got: { section: sid, blocks: start.length, moved, treeFollowed: keys1.join() !== keys0.join(), removed: afterRemove, added: afterAdd, undoAdd: u1, undoRemove: u2, undoMove: u3 }, want: "move, remove and add each saved; three Undos back to the start" }
  },
  /** 15. A theme setting changed (a switch or a slider in a group), saved, and undone. */
  async "theme-setting-undo"(E, host) {
    await E.back()
    if (!(await E.tab("Theme"))) return { skip: "no Theme tab" }
    await sleep(600)
    const groupRows = () => { const g = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "General" && b.getBoundingClientRect().width > 0); return g ? [...g.parentElement.querySelectorAll(":scope > button")] : [] }
    const names = await E.eval(`(${groupRows})().map((e) => (e.textContent ?? "").trim())`)
    const settingsNow = () => JSON.stringify(host.store.settings.draft_settings ?? host.store.settings.settings)
    for (let i = 0; i < names.length; i++) {
      if (/starter/i.test(names[i])) continue
      await E.eval(`(${groupRows})()[${i}]?.click()`)
      await sleep(600)
      const sw = await E.eval(() => { const s = [...document.querySelectorAll("[data-compat-setting] [role=switch]")].find((e) => e.getBoundingClientRect().height > 0); if (!s) return null; s.scrollIntoView({ block: "center" }); const was = s.getAttribute("aria-checked"); s.setAttribute("data-r85-switch", ""); s.click(); return { was, id: s.closest("[data-compat-setting]").getAttribute("data-compat-setting") } })
      if (!sw) { await E.eval(() => [...document.querySelectorAll("[data-panel-back] > button")].find((x) => x.getBoundingClientRect().width > 0)?.click()); await sleep(300); continue }
      const valueOf = () => { const s = JSON.parse(settingsNow()); return String(s.shopify?.[sw.id] ?? s[sw.id] ?? "(unset)") }
      const initial = valueOf()
      if (process.env.DEBUG) setTimeout(() => { const a = host.store.settings.settings ?? {}, b = host.store.settings.draft_settings ?? {}; console.log("    theme draft:", host.store.settings.draft_settings ? "written" : "never written", JSON.stringify(Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, JSON.stringify(b[k]).slice(0, 80)])).slice(0, 600)) }, 6000)
      const saved = await until(async () => valueOf() === String(sw.was !== "true"), 8000)
      const flipped = await E.eval(() => document.querySelector("[data-r85-switch]")?.getAttribute("aria-checked"))
      await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
      await sleep(1200)
      const shownUndo = await E.eval(() => document.querySelector("[data-r85-switch]")?.getAttribute("aria-checked") ?? "(gone)")
      const savedUndo = await until(async () => valueOf() === initial, 8000)
      return { ok: saved && flipped !== sw.was && shownUndo === sw.was && savedUndo, got: { group: names[i], setting: sw.id, was: sw.was, initial, nowSaved: valueOf(), saved, flipped: flipped !== sw.was, shownAfterUndo: shownUndo === sw.was, savedBack: savedUndo }, want: "the switch saved, and Undo puts the switch and the save back" }
    }
    return { skip: "no switch in any theme group" }
  },
  /** 16. A section added from Add section: in the list, the canvas and the save; Undo takes it out of all three. */
  async "add-section-undo"(E, host) {
    await E.list()
    const before = await E.allRows()
    const ok = await E.eval(() => { const el = (document.querySelector('[data-section-group="template"] [data-add-section]') ?? document.querySelector('[data-add-section]')); el?.click(); return !!el })
    if (!ok) return { skip: "no Add section" }
    if (!(await E.page.waitForFunction(() => [...document.querySelectorAll("[data-library-card]")].some((c) => c.getBoundingClientRect().height > 0), { timeout: 20_000 }).then(() => true, () => false))) return { ok: false, got: "the library never showed a card", want: "cards" }
    await sleep(400)
    /* A real press at the card's middle, as a pointer makes it. */
    const box = await E.eval(() => { const c = [...document.querySelectorAll("[data-library-card]")].filter((c) => { const r = c.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight })[1]; if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, type: c.getAttribute("data-library-card"), hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("[data-library-card]") === c } })
    if (box) await E.page.mouse.click(box.x, box.y)
    const card = box && `${box.type}${box.hit ? "" : " (covered)"}`
    await sleep(1500)
    await E.shot("add-section-after-card")
    const toasts = await E.eval(() => [...document.querySelectorAll("[data-sonner-toast], [role=status], [role=alert], [role=dialog]")].map((e) => (e.textContent ?? "").trim().slice(0, 80)).filter(Boolean))
    await E.esc()
    await E.list()
    const after = await E.allRows()
    const added = after.find((x) => !before.includes(x))
    const inCanvas = added ? await until(async () => (await E.canvasIds()).includes(added), 10_000) : false
    const saved = added ? await until(async () => draftOf(host.store.pages.home).some((s) => s.id === added), 10_000) : false
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    await sleep(1200)
    await E.list()
    const undone = (await E.allRows()).join() === before.join()
    const canvasGone = added ? await until(async () => !(await E.canvasIds()).includes(added), 8000) : false
    const saveGone = added ? await until(async () => !draftOf(host.store.pages.home).some((s) => s.id === added), 10_000) : false
    return { ok: !!added && inCanvas && saved && undone && canvasGone && saveGone, got: { card, toasts, added, inCanvas, saved, undone, canvasGone, saveGone }, want: "added to list, canvas and save; Undo takes it out of all three" }
  },
  /** 17. Publish: the store goes live, the button says so, nothing is left unsaved. */
  async "publish"(E, host) {
    const id = (await E.rows())[0]
    await E.openSection(id)
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    await E.eval(() => document.activeElement?.blur?.())
    await E.back()
    const opened = await E.eval(() => { const b = document.querySelector("[data-editor-first-publish]") ?? [...document.querySelectorAll("button")].find((x) => /^Publish$/.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim())); b?.click(); return !!b })
    if (!opened) return { ok: false, got: "no Publish button", want: "Publish" }
    await sleep(700)
    await E.eval(() => { const b = [...document.querySelectorAll("[role=dialog] button, [data-publish-panel] button")].find((x) => /^(Publish|Go live|Publish now|Publish website)/.test((x.textContent ?? "").trim()) && !x.disabled); b?.click() })
    const live = await until(async () => host.store.status === "published", 15_000)
    const published = live && JSON.stringify(host.store.pages.home.sections).includes(m)
    await sleep(1200)
    const said = await E.eval(() => document.body.innerText.match(/Your website is live|Changes saved and published|is live/i)?.[0] ?? null)
    return { ok: live && published && !!said, got: { live, editLive: published, said }, want: "live, with the edit, and said so" }
  },
  /**
   * 18. THE LINK PICKER (a computer's): an address typed and Enter; then a page picked from its list
   * with the keyboard. Each saved; Undo puts the first back in the field and the save.
   */
  async "link-picker"(E, host) {
    if (E.phone) return { skip: "the phone's picker is a sheet" }
    const sectionOf = (id) => draftOf(host.store.pages.home).find((s) => s.id === id)
    let at = null
    for (const id of (await E.rows()).slice(0, 8)) {
      await E.openSection(id)
      const field = await E.eval(() => { const i = [...document.querySelectorAll("[data-setting-field] [data-link-picker] input[role=combobox]")].find((e) => !e.closest("[data-block-row]") && e.getBoundingClientRect().height > 0); if (!i) return null; i.setAttribute("data-r85-link", ""); i.scrollIntoView({ block: "center" }); return i.closest("[data-setting-field]").getAttribute("data-setting-field") })
      if (field) { at = { id, field }; break }
    }
    if (!at) return { skip: "no link field" }
    const saved = () => String(sectionOf(at.id)?.settings?.[at.field] ?? "(unset)")
    const start = saved()
    const box = await E.eval(() => { const r = document.querySelector("[data-r85-link]").getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 } })
    await E.page.mouse.click(box.x, box.y)
    await sleep(300)
    await E.page.keyboard.down("Control"); await E.page.keyboard.press("a"); await E.page.keyboard.up("Control")
    await E.page.keyboard.type("/pages/r85-typed", { delay: 8 })
    await E.page.keyboard.press("Enter")
    const typed = await until(async () => saved() === "/pages/r85-typed", 8000)
    await sleep(700)
    await E.page.mouse.click(box.x, box.y)
    await sleep(400)
    const options = await E.eval(() => [...document.querySelectorAll("[role=listbox] [role=option]")].filter((o) => o.getBoundingClientRect().height > 0).map((o) => (o.textContent ?? "").trim().slice(0, 30)))
    await E.page.keyboard.press("ArrowDown")
    await E.page.keyboard.press("Enter")
    await sleep(500)
    const afterPick = saved()
    /* A category opens a level: its first entry picked. */
    if (afterPick === "/pages/r85-typed") { await E.page.keyboard.press("ArrowDown"); await E.page.keyboard.press("Enter") }
    const picked = await until(async () => saved() !== "/pages/r85-typed" && saved() !== start, 8000)
    const pickedValue = saved()
    await E.eval(() => document.activeElement?.blur?.())
    await sleep(600)
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    const undone = await until(async () => saved() === "/pages/r85-typed", 8000)
    await sleep(500)
    const shown = await E.eval(() => { const i = document.querySelector("[data-r85-link]"); return i ? `${i.value} | ${i.title}` : "(gone)" })
    return { ok: typed && picked && undone && /r85-typed/.test(shown), got: { ...at, start, typed, options: options.slice(0, 4), pickedValue, undone, shown }, want: "typed saved, picked saved, Undo shows and saves the typed one" }
  },
  /** 19. A picture uploaded into an image setting: saved, drawn in the canvas, shown in the picker; Undo takes it out of all three. */
  async "image-upload-undo"(E, host) {
    const sectionOf = (id) => draftOf(host.store.pages.home).find((s) => s.id === id)
    let at = null
    for (const id of (await E.rows()).slice(0, 8)) {
      await E.openSection(id)
      const field = await E.eval(() => { const i = [...document.querySelectorAll("[data-setting-field] input[type='file'][accept^='image']")].find((e) => !e.closest("[data-block-row]")); if (!i) return null; i.setAttribute("data-r85-file", ""); return i.closest("[data-setting-field]").getAttribute("data-setting-field") })
      if (field) { at = { id, field }; break }
    }
    if (!at) return { skip: "no image field" }
    const saved = () => JSON.stringify(sectionOf(at.id)?.settings?.[at.field] ?? null)
    const start = saved()
    const input = await E.page.$("[data-r85-file]")
    await input.uploadFile(UPLOAD)
    const stored = await until(async () => saved().includes("/up/"), 10_000)
    const pickerShows = await until(async () => E.eval((f) => [...document.querySelectorAll(`[data-setting-field="${f}"] img`)].some((i) => i.src.includes("/up/")), at.field), 4000)
    const canvasHas = await until(async () => !!(await E.inFrame(() => [...document.querySelectorAll("img, [style*='background']")].some((i) => (i.currentSrc || i.src || i.getAttribute("style") || "").includes("/up/")))), 8000)
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    const undone = await until(async () => saved() === start, 8000)
    await sleep(600)
    const pickerAfter = await E.eval((f) => [...document.querySelectorAll(`[data-setting-field="${f}"] img`)].some((i) => i.src.includes("/up/")), at.field)
    const canvasAfter = await E.inFrame(() => [...document.querySelectorAll("img, [style*='background']")].some((i) => (i.currentSrc || i.src || i.getAttribute("style") || "").includes("/up/")))
    return { ok: stored && pickerShows && canvasHas && undone && !pickerAfter && !canvasAfter, got: { ...at, stored, pickerShows, canvasHas, undone, pickerStill: pickerAfter, canvasStill: canvasAfter }, want: "saved, in the picker and the canvas; Undo takes it out of all three" }
  },
  /** 20. Every page template opened in turn (product, collection, blog, article, page...) and Home again: the list and the canvas are that page's. */
  async "every-page"(E, host) {
    const keys = Object.keys(host.store.pages).filter((k) => !/^(search|password|gift_card|customers)/.test(k)).slice(0, 8)
    const bad = []
    const before = E.errors.length
    const go = async (key) => {
      await E.esc()
      for (let i = 0; i < 3; i++) {
        await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
        await E.page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
        await E.eval(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
        if (await E.page.waitForSelector(`[data-page-row="${key}"]`, { timeout: 1500 }).then(() => true, () => false)) break
        await E.esc()
      }
      const ok = await E.eval((key) => { const r = document.querySelector(`[data-page-row="${key}"]`); r?.click(); return !!r }, key)
      await sleep(400)
      await E.esc()
      await E.tab("Sections")
      return ok
    }
    for (const key of [...keys.filter((k) => k !== "home"), "home"]) {
      const clicked = await go(key)
      if (!clicked) { bad.push(`${key}: not in the page list`); continue }
      const want = draftOf(host.store.pages[key]).filter((s) => !s.disabled).map((s) => s.id)
      const listed = await until(async () => { await E.list(); const all = await E.allRows(); return want.every((id) => all.includes(id)) && all.every((id) => want.includes(id) || draftOf(host.store.pages[key]).some((s) => s.id === id)) }, 12_000, 400)
      /* The overlay group (popups, a phone's bottom bar) is drawn when it is opened, not in the page. */
      const onPage = draftOf(host.store.pages[key]).filter((s) => !s.disabled && s.group !== "overlay" && !/popup|mobile_navigation/i.test(s.type + s.id)).map((s) => s.id)
      const drawn = await until(async () => { const c = await E.canvasIds(); return onPage.filter((id) => !c.includes(id)).length === 0 }, 12_000, 400)
      if (!listed || !drawn) { const c = await E.canvasIds(); bad.push(`${key}: list ${listed ? "ok" : "wrong"}, canvas ${drawn ? "ok" : `missing ${onPage.filter((id) => !c.includes(id)).slice(0, 4).join(" ")} of ${onPage.length} (drawn ${c.length})`}`) }
    }
    const errs = E.errors.slice(before).filter((x) => !/CORS|Failed to load|ERR_/.test(x))
    return { ok: !bad.length && !errs.length, got: { pages: keys, bad, errors: errs.slice(0, 3) }, want: "each page's own sections, in the list and the canvas" }
  },
  /**
   * 21. EVERY SECTION'S PANEL FITS: opened in turn (header and footer too), with its blocks shown, nothing
   * in it reaches past the sidebar's (or the sheet's) right edge, and the page itself never scrolls sideways.
   */
  async "panels-fit"(E) {
    const bad = []
    const ids = (await E.allRows()).slice(0, Number(process.env.SECTIONS ?? 30))
    for (const id of ids) {
      await E.openSection(id)
      const wide = await E.eval(() => {
        const panel = document.querySelector("[data-wb-section-panel]") ?? [...document.querySelectorAll("[data-panel-back]")].find((e) => e.getBoundingClientRect().width > 0)?.parentElement
        if (!panel) return ["(no panel)"]
        const box = panel.getBoundingClientRect()
        const out = [...panel.querySelectorAll("*")].filter((e) => {
          const r = e.getBoundingClientRect()
          if (r.width === 0 || r.height === 0 || getComputedStyle(e).position === "fixed") return false
          /* Inside something that scrolls sideways on purpose (a row of chips), it is that row's to show. */
          for (let p = e.parentElement; p && p !== panel; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return false }
          return r.right > box.right + 1 || r.left < box.left - 1
        })
        const page = document.scrollingElement.scrollWidth > innerWidth + 1 ? [`page ${document.scrollingElement.scrollWidth}px wide`] : []
        return [...page, ...out.slice(0, 2).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)} "${(e.textContent ?? "").trim().slice(0, 30)}" ${Math.round(e.getBoundingClientRect().right - box.right)}px`)]
      })
      if (wide.length) bad.push(`${id}: ${wide.join(", ")}`)
      await E.back()
    }
    return { ok: !bad.length, got: { panels: ids.length, bad: bad.slice(0, 6) }, want: "every panel inside the sidebar" }
  },
  /**
   * 22. THE HEADER GROUP IS EVERY PAGE'S: a text typed into it on Home is on the product page's
   * header when that page is opened; an Undo there takes it out there and, once saved, on Home too.
   */
  async "header-group-across-pages"(E, host) {
    const heads = await E.rows("header")
    if (!heads.length) return { skip: "no header group" }
    const m = mark()
    let at = null
    for (const id of heads) {
      await E.openSection(id)
      const field = await E.typeFirst(` ${m}`)
      if (field) { at = { id, field }; break }
    }
    if (!at) return { skip: "no text in the header group" }
    await E.eval(() => document.activeElement?.blur?.())
    const other = Object.keys(host.store.pages).find((k) => /^product/.test(k)) ?? Object.keys(host.store.pages).find((k) => k !== "home")
    await until(async () => has(host.store.pages[other], m), 15_000)
    await E.esc()
    for (let i = 0; i < 3; i++) {
      await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
      if (await E.page.waitForSelector(`[data-page-row="${other}"]`, { timeout: 2500 }).then(() => true, () => false)) break
      await E.esc()
    }
    await E.eval((k) => document.querySelector(`[data-page-row="${k}"]`)?.click(), other)
    await sleep(2500)
    await E.esc()
    await E.tab("Sections")
    const shownThere = await until(async () => (await E.frameText()).includes(m), 10_000)
    return { ok: shownThere, got: { ...at, other, savedThere: has(host.store.pages[other], m), shownThere }, want: "the header's text on the other page too" }
  },
  /** 23. Publish refused with a 500: said, nothing live, the button free; pressed again once the route answers: live. */
  async "publish-500"(E, host) {
    await E.typeSomewhere(` ${mark()}`)
    await E.eval(() => document.activeElement?.blur?.())
    await E.back()
    await E.chaos(`return m === "POST" && /\\/publish$/.test(u) ? { status: 500, body: { error: "Publishing failed on our side" } } : null`)
    const press = async () => {
      const opened = await E.eval(() => { const b = document.querySelector("[data-editor-first-publish]") ?? [...document.querySelectorAll("button")].find((x) => /^Publish$/.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim())); b?.click(); return !!b })
      await sleep(700)
      await E.eval(() => { const b = [...document.querySelectorAll("[role=dialog] button, [data-publish-panel] button")].find((x) => /^(Publish|Go live|Publish now|Publish website|Try again)/.test((x.textContent ?? "").trim()) && !x.disabled); b?.click() })
      return opened
    }
    await press()
    const said = await until(async () => /couldn.t publish|failed|try again/i.test(await E.eval(() => document.body.innerText)), 15_000)
    const words = await E.eval(() => document.body.innerText.match(/.{0,40}(couldn.t publish|Publishing failed|failed).{0,60}/i)?.[0] ?? null)
    const notLive = host.store.status !== "published"
    await E.chaos(null)
    await sleep(800)
    await E.esc()
    await press()
    const live = await until(async () => host.store.status === "published", 15_000)
    return { ok: said && notLive && live, got: { said, words, notLive, liveOnSecondPress: live }, want: "the refusal said, then live on the next press" }
  },
  /** 24. A theme setting whose save fails with a 500: the banner, then saved on its own. */
  async "theme-save-500"(E, host) {
    await E.back()
    if (!(await E.tab("Theme"))) return { skip: "no Theme tab" }
    await sleep(600)
    await E.chaos(`if (m === "PUT" && /\\/settings$/.test(u)) { window.__r85s = (window.__r85s || 0) + 1; if (window.__r85s <= 2) return { status: 500 } } return null`)
    const groupRows = () => { const g = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "General" && b.getBoundingClientRect().width > 0); return g ? [...g.parentElement.querySelectorAll(":scope > button")] : [] }
    await E.eval(`(${groupRows})().find((b) => /general/i.test(b.textContent))?.click()`)
    await sleep(600)
    const sw = await E.eval(() => { const s = [...document.querySelectorAll("[data-compat-setting] [role=switch]")].find((e) => e.getBoundingClientRect().height > 0); if (!s) return null; const was = s.getAttribute("aria-checked"); s.click(); return { id: s.closest("[data-compat-setting]").getAttribute("data-compat-setting"), now: String(was !== "true") } })
    if (!sw) return { skip: "no switch" }
    const told = await until(async () => !!(await E.problem()), 12_000)
    const valueOf = () => { const s = host.store.settings.draft_settings ?? host.store.settings.settings; return String(s.shopify?.[sw.id] ?? s[sw.id] ?? "(unset)") }
    const saved = await until(async () => valueOf() === sw.now, 30_000, 500)
    const cleared = await until(async () => !(await E.problem()), 6000)
    await E.chaos(null)
    return { ok: told && saved && cleared, got: { setting: sw.id, told, saved, cleared }, want: "said, then saved on its own" }
  },
  /** 25. A section's colour scheme picked from its list: saved and drawn; Undo puts the field's name, the save and the canvas back. */
  async "color-scheme"(E, host) {
    const sectionOf = (id) => draftOf(host.store.pages.home).find((s) => s.id === id)
    let at = null
    for (const id of (await E.rows()).slice(0, 8)) {
      await E.openSection(id)
      if (await E.eval(() => { const b = [...document.querySelectorAll("[data-scheme-field]")].find((e) => !e.closest("[data-block-row]") && e.getBoundingClientRect().height > 0); if (!b) return false; b.setAttribute("data-r85-scheme", ""); b.scrollIntoView({ block: "center" }); return true })) { at = { id, field: await E.eval(() => document.querySelector("[data-r85-scheme]").closest("[data-setting-field]")?.getAttribute("data-setting-field") ?? "color_scheme") }; break }
    }
    if (!at) return { skip: "no colour scheme field" }
    const saved = () => String(sectionOf(at.id)?.settings?.[at.field] ?? "(unset)")
    const start = saved()
    const label0 = await E.eval(() => document.querySelector("[data-r85-scheme]").getAttribute("aria-label"))
    const bg = () => E.inFrame((id) => { const s = document.querySelector(`.shopify-section[data-section-id="${CSS.escape(id)}"]`); const el = s?.querySelector(".color-scheme, [class*='color-scheme'], [class*='scheme-']") ?? s?.firstElementChild ?? s; return el ? getComputedStyle(el).backgroundColor + "|" + el.className.toString().slice(0, 60) : null }, at.id)
    const bg0 = await bg()
    await E.eval(() => document.querySelector("[data-r85-scheme]").click())
    await sleep(500)
    const picked = await E.eval(() => { const o = [...document.querySelectorAll("[role=listbox] [role=option][data-scheme]")].find((o) => o.getAttribute("aria-selected") !== "true"); o?.click(); return o?.getAttribute("data-scheme") ?? null })
    if (!picked) return { skip: "one scheme only" }
    const stored = await until(async () => saved() === picked, 8000)
    await sleep(900)
    const bg1 = await bg()
    const label1 = await E.eval(() => document.querySelector("[data-r85-scheme]")?.getAttribute("aria-label"))
    await E.esc(1)
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    const undone = await until(async () => saved() === start, 8000)
    await sleep(900)
    const label2 = await E.eval(() => document.querySelector("[data-r85-scheme]")?.getAttribute("aria-label"))
    const bg2 = await bg()
    return { ok: stored && undone && label1 !== label0 && label2 === label0 && String(bg2).split("|")[0] === String(bg0).split("|")[0], got: { ...at, picked, stored, canvasChanged: bg1 !== bg0, undone, labelBack: label2 === label0, canvasBack: String(bg2).split("|")[0] === String(bg0).split("|")[0], labels: [label0, label1, label2], bgs: [bg0, bg1, bg2] }, want: "picked: saved, named; Undo: the name, the save and the canvas back" }
  },
  /** 26. Theme > Typography: a font picked with the keyboard (open, ArrowDown twice, Enter); saved and named; Undo puts the name and the save back. */
  async "font-picker"(E, host) {
    await E.back()
    if (!(await E.tab("Theme"))) return { skip: "no Theme tab" }
    await sleep(600)
    const groupRows = () => { const g = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "General" && b.getBoundingClientRect().width > 0); return g ? [...g.parentElement.querySelectorAll(":scope > button")] : [] }
    if (!(await E.eval(`(() => { const b = (${groupRows})().find((b) => /typography|fonts?/i.test(b.textContent)); b?.click(); return !!b })()`))) return { skip: "no Typography group" }
    await sleep(700)
    const at = await E.eval(() => { const p = [...document.querySelectorAll("[data-compat-setting] [data-font-picker] [aria-haspopup=listbox]")].find((e) => e.getBoundingClientRect().height > 0); if (!p) return null; p.setAttribute("data-r85-font", ""); p.scrollIntoView({ block: "center" }); return { id: p.closest("[data-compat-setting]").getAttribute("data-compat-setting"), shown: (p.textContent ?? "").trim() } })
    if (!at) return { skip: "no font picker" }
    const valueOf = () => { const s = host.store.settings.draft_settings ?? host.store.settings.settings; return String(s.shopify?.[at.id] ?? s[at.id] ?? "(unset)") }
    const start = valueOf()
    if (E.phone) {
      /* A thumb: the field, then the second font in the list that is not chosen. */
      await E.eval(() => document.querySelector("[data-r85-font]").click())
      await sleep(800)
      await E.eval(() => [...document.querySelectorAll("[data-font-row]")].filter((e) => e.getBoundingClientRect().height > 0 && e.getAttribute("aria-selected") !== "true")[1]?.click())
    } else {
      await E.eval(() => document.querySelector("[data-r85-font]").focus())
      await E.page.keyboard.press("Enter")
      await sleep(400)
      await E.page.keyboard.press("ArrowDown")
      await E.page.keyboard.press("ArrowDown")
      await E.page.keyboard.press("Enter")
    }
    const stored = await until(async () => valueOf() !== start, 8000)
    const picked = valueOf()
    const shown1 = await E.eval(() => (document.querySelector("[data-r85-font]")?.textContent ?? "").trim())
    const focusBack = await E.eval(() => document.activeElement === document.querySelector("[data-r85-font]"))
    await E.eval(() => document.activeElement?.blur?.())
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    const undone = await until(async () => valueOf() === start, 8000)
    await sleep(500)
    const shown2 = await E.eval(() => (document.querySelector("[data-r85-font]")?.textContent ?? "").trim())
    return { ok: stored && shown1 !== at.shown && undone && shown2 === at.shown, got: { ...at, start, picked, stored, shown1, focusBack, undone, shown2 }, want: "picked by keyboard: saved and named; Undo: the name and the save back" }
  },
  /**
   * 27. Theme > Colors: a scheme's colour typed as hex in its picker; saved, the chip shows it, and
   * the canvas uses it; Undo puts the chip, the save and the canvas back.
   */
  async "theme-colour"(E, host) {
    await E.back()
    if (!(await E.tab("Theme"))) return { skip: "no Theme tab" }
    await sleep(600)
    const groupRows = () => { const g = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "General" && b.getBoundingClientRect().width > 0); return g ? [...g.parentElement.querySelectorAll(":scope > button")] : [] }
    if (!(await E.eval(`(() => { const b = (${groupRows})().find((b) => /^colou?rs$/i.test(b.textContent.trim())); b?.click(); return !!b })()`))) return { skip: "no Colors group" }
    await sleep(800)
    const chip = await E.eval(() => { const c = [...document.querySelectorAll("[data-compat-setting] button")].find((e) => e.getBoundingClientRect().height > 0 && /#[0-9A-F]{6}/i.test(e.textContent ?? "")); if (!c) return null; c.setAttribute("data-r85-chip", ""); c.scrollIntoView({ block: "center" }); return { id: c.closest("[data-compat-setting]").getAttribute("data-compat-setting"), label: (c.textContent ?? "").trim() } })
    if (!chip) return { skip: "no colour chip" }
    const settingsNow = () => JSON.stringify(host.store.settings.draft_settings ?? host.store.settings.settings)
    const start = settingsNow()
    const hex = "#1F7A4C"
    const canvasHas = async (h) => !!(await E.inFrame((h) => { const want = h.toLowerCase(); const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join(" ").toLowerCase(); return css.includes(want) || css.includes("31, 122, 76") || css.includes("31,122,76") }, h))
    const had = await canvasHas(hex)
    await E.eval(() => document.querySelector("[data-r85-chip]").click())
    await sleep(400)
    const input = (await E.page.$$("input[placeholder='#FFFFFF'], [data-compat-setting] input[type=text]")).find(Boolean) ?? null
    if (!input) return { ok: false, got: { ...chip, picker: "no hex box" }, want: "a hex box" }
    await input.evaluate((e) => { e.focus(); e.select() })
    await E.page.keyboard.type(hex, { delay: 10 })
    await E.page.keyboard.press("Enter")
    await sleep(300)
    await E.esc(1)
    const saved = await until(async () => settingsNow().toLowerCase().includes(hex.toLowerCase()), 8000)
    const drawn = await until(() => canvasHas(hex), 8000)
    const label1 = await E.eval(() => (document.querySelector("[data-r85-chip]")?.textContent ?? "").trim())
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    const undone = await until(async () => settingsNow() === start || !settingsNow().toLowerCase().includes(hex.toLowerCase()), 8000)
    await sleep(800)
    const label2 = await E.eval(() => (document.querySelector("[data-r85-chip]")?.textContent ?? "").trim())
    const gone = had || !(await canvasHas(hex))
    return { ok: saved && drawn && /1F7A4C/i.test(label1 ?? "") && undone && label2 === chip.label && gone, got: { setting: chip.id, saved, drawn, label1, undone, labelBack: label2 === chip.label, canvasBack: gone }, want: "saved, named and drawn; Undo: all three back" }
  },
  /** 9. An edit on Home, another page opened, Home again: the edit is there in the canvas. */
  async "page-switch-keeps-edit"(E, host) {
    const id = (await E.rows())[0]
    await E.openSection(id)
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    await sleep(300)
    const other = Object.keys(host.store.pages).find((k) => /^product/.test(k)) ?? Object.keys(host.store.pages).find((k) => k !== "home")
    const go = async (key) => {
      await E.esc()
      for (let i = 0; i < 3; i++) {
        await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
        await E.page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
        await E.eval(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
        if (await E.page.waitForSelector(`[data-page-row="${key}"]`, { timeout: 1500 }).then(() => true, () => false)) break
        await E.esc()
      }
      const ok = await E.eval((key) => { const r = document.querySelector(`[data-page-row="${key}"]`); r?.click(); return !!r }, key)
      await sleep(2500)
      await E.esc()
      await E.tab("Sections")
      return ok
    }
    const went = await go(other)
    await E.list()
    const otherRows = await E.rows()
    const back = await go("home")
    await sleep(1500)
    await E.list()
    const text = await E.frameText()
    const homeRows = await E.rows()
    return { ok: went && back && text.includes(m) && otherRows.join() !== homeRows.join(), got: { other, went, back, editShown: text.includes(m), saved: has(host.store.pages.home, m), otherRowsDiffer: otherRows.join() !== homeRows.join() }, want: "back on Home with the edit shown" }
  },
  /** 10. Every Theme settings group opened: none throws, none overflows the sidebar sideways. */
  async "theme-groups"(E) {
    await E.back()
    if (!(await E.tab("Theme"))) return { skip: "no Theme tab" }
    await sleep(600)
    const groupRows = () => { const g = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "General" && b.getBoundingClientRect().width > 0); return g ? [...g.parentElement.querySelectorAll(":scope > button")] : [] }
    const names = await E.eval(`(${groupRows})().map((e) => (e.textContent ?? "").trim())`)
    const bad = []
    const before = E.errors.length
    for (let i = 0; i < names.length; i++) {
      await E.eval(`(${groupRows})()[${i}]?.click()`)
      await sleep(700)
      const wide = await E.eval(() => {
        const panel = [...document.querySelectorAll("[data-panel-back]")].find((e) => e.getBoundingClientRect().width > 0)?.parentElement
        const box = (panel ?? document.body).getBoundingClientRect()
        return [...(panel ?? document.body).querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > box.right + 1 && getComputedStyle(e).position !== "fixed" }).slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)} ${Math.round(e.getBoundingClientRect().right - box.right)}px`)
      })
      if (wide.length) bad.push(`${names[i]}: ${wide.join(", ")}`)
      /* One step back, to the list of groups. */
      await E.eval(() => { const b = [...document.querySelectorAll("[data-panel-back] > button")].find((x) => x.getBoundingClientRect().width > 0); b?.click() })
      if (!(await E.eval(`(${groupRows})().length`))) { await E.tab("Theme"); await sleep(400) }
      await sleep(300)
    }
    const errs = E.errors.slice(before).filter((x) => !/CORS|Failed to load/.test(x))
    return { ok: !bad.length && !errs.length && names.length > 0, got: { groups: names.length, overflow: bad.slice(0, 4), errors: errs.slice(0, 3) }, want: "every group opens cleanly inside the sidebar" }
  },
  /**
   * 12. EVERY SIMPLE CONTROL: a switch, a choice (segments or a list), a slider's number box, in the first
   * sections of the page. Each one changed: saved; Undo: the save and the control are back where they were.
   */
  async "every-control"(E, host) {
    const ids = (await E.rows()).slice(0, Number(process.env.SECTIONS ?? 5))
    const results = []
    const sectionOf = (id) => draftOf(host.store.pages.home).find((s) => s.id === id)
    for (const id of ids) {
      await E.openSection(id)
      const fields = await E.eval(() => [...document.querySelectorAll("[data-setting-field]")].filter((f) => !f.closest("[data-block-row]") && f.getBoundingClientRect().height > 0).map((f) => {
        const kind = f.querySelector("[role=switch]") ? "switch" : f.querySelector("[role=radiogroup]") ? "radio" : f.querySelector("select") ? "select" : f.querySelector("[data-slider-row]") ? "slider" : null
        return kind ? { id: f.getAttribute("data-setting-field"), kind } : null
      }).filter(Boolean))
      for (const { id: field, kind } of fields.slice(0, 4)) {
        const sel = `[data-setting-field="${field}"]`
        const shownOf = () => E.eval((sel, kind) => {
          const f = [...document.querySelectorAll(sel)].find((x) => !x.closest("[data-block-row]"))
          if (!f) return null
          if (kind === "switch") return f.querySelector("[role=switch]").getAttribute("aria-checked")
          if (kind === "radio") return f.querySelector("[role=radio][aria-checked=true]")?.getAttribute("data-segment") ?? null
          if (kind === "select") return f.querySelector("select").value
          return f.querySelector("[data-slider-row] + div input")?.value ?? null
        }, sel, kind)
        const before = JSON.stringify(sectionOf(id)?.settings?.[field] ?? null)
        const shownBefore = await shownOf()
        if (kind === "select") {
          const h = await E.page.$(`${sel} select`)
          const next = await h.evaluate((s) => [...s.options].map((o) => o.value).find((v) => v !== s.value))
          if (next === undefined) continue
          await h.select(next)
        } else if (kind === "slider") {
          await E.eval((sel) => { const i = document.querySelector(`${sel} [data-slider-row] + div input`); i?.scrollIntoView({ block: "center" }); i?.focus() }, sel)
          await sleep(100)
          await E.page.keyboard.press("ArrowUp")
          await sleep(100)
          if ((await shownOf()) === shownBefore) await E.page.keyboard.press("ArrowDown"), await E.page.keyboard.press("ArrowDown")
          await E.eval(() => document.activeElement?.blur?.())
        } else {
          await E.eval((sel, kind) => {
            const f = document.querySelector(sel)
            const el = kind === "switch" ? f.querySelector("[role=switch]") : f.querySelector("[role=radio][aria-checked=false]")
            el?.scrollIntoView({ block: "center" })
            el?.click()
          }, sel, kind)
        }
        const saved = await until(async () => JSON.stringify(sectionOf(id)?.settings?.[field] ?? null) !== before, 8000)
        const shownAfter = await shownOf()
        await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
        const undone = await until(async () => JSON.stringify(sectionOf(id)?.settings?.[field] ?? null) === before, 8000)
        await sleep(300)
        const shownUndo = await shownOf()
        const ok = saved && undone && shownAfter !== shownBefore && String(shownUndo).replace(/[^\d.a-z-]/gi, "") === String(shownBefore).replace(/[^\d.a-z-]/gi, "")
        results.push({ section: id, field, kind, ok, ...(ok ? {} : { saved, undone, shownBefore, shownAfter, shownUndo }) })
      }
      await E.back()
    }
    const bad = results.filter((r) => !r.ok)
    return { ok: results.length > 0 && !bad.length, got: { tried: results.length, kinds: [...new Set(results.map((r) => r.kind))], bad: bad.slice(0, 6) }, want: "each control saved, and Undo puts the save and the control back" }
  },
  /**
   * 13. A RICH TEXT FIELD, TYPED IN TWICE WITH A PAUSE BETWEEN, THEN UNDO: the second run goes, from
   * the field as well as the canvas, and the next letter typed does not bring it back.
   */
  async "richtext-undo"(E, host) { return richUndo(E, host, false) },
  /** 13b. The same in a full rich text field (the one with Text style), the richtext setting type. */
  async "richtext-block-undo"(E, host) { return richUndo(E, host, true) },
}
async function richUndo(E, host, block) {
  {
    const ids = await E.rows()
    let at = null
    for (const id of ids) {
      await E.openSection(id)
      const found = await E.eval((block) => { const f = [...document.querySelectorAll("[data-setting-field] [contenteditable='true']")].find((e) => !e.closest("[data-block-row]") && !!e.closest("[data-setting-field]").querySelector('select[aria-label="Text style"]') === block && e.getBoundingClientRect().height > 0 && (e.textContent ?? "").trim().length > 3); if (!f) return null; f.setAttribute("data-r85-rich", ""); return f.closest("[data-setting-field]").getAttribute("data-setting-field") }, block)
      if (found) { at = { id, field: found }; break }
      await E.back()
    }
    if (!at) return { skip: "no rich text field on the page" }
    const caretEnd = () => E.eval(() => { const f = document.querySelector("[data-r85-rich]"); f.scrollIntoView({ block: "center" }); f.focus(); const r = document.createRange(); r.selectNodeContents(f); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
    const a = mark(), b = mark()
    await caretEnd()
    await E.page.keyboard.type(` ${a}`, { delay: 10 })
    await sleep(1300)
    await E.page.keyboard.type(` ${b}`, { delay: 10 })
    await sleep(1300)
    /* Ctrl+Z with the caret still in the field, as a person undoes while writing; UNDO=click presses the toolbar's Undo with the mouse. */
    if (process.env.UNDO === "click") await E.page.click('button[aria-label="Undo"]')
    else { await E.page.keyboard.down("Control"); await E.page.keyboard.press("z"); await E.page.keyboard.up("Control") }
    await sleep(1500)
    const field = await E.eval(() => document.querySelector("[data-r85-rich]")?.textContent ?? "")
    const canvas = await E.frameText()
    const fieldOk = field.includes(a) && !field.includes(b)
    const canvasOk = canvas.includes(a) && !canvas.includes(b)
    await caretEnd()
    await E.page.keyboard.type("Z", { delay: 10 })
    const settled = await until(async () => { const s = draftOf(host.store.pages.home).find((x) => x.id === at.id); return JSON.stringify(s?.settings ?? {}).includes(`${a}Z`) || JSON.stringify(s?.settings ?? {}).includes(`${b}Z`) }, 10_000)
    const savedJson = JSON.stringify(draftOf(host.store.pages.home).find((x) => x.id === at.id)?.settings ?? {})
    const notBack = settled && !savedJson.includes(b)
    return { ok: fieldOk && canvasOk && notBack, got: { ...at, fieldOk, canvasOk, savedAfterTyping: settled, secondRunBack: savedJson.includes(b) }, want: "Undo takes the second run out of the field and the canvas; the next letter does not bring it back" }
  }
}
Object.assign(CASES, {
  /** 11. Duplicate a section, delete the copy, Undo both: the list, the canvas and the save agree. */
  async "duplicate-delete-undo"(E, host) {
    await E.list()
    const ids = await E.rows()
    const id = ids[0]
    const menu = async (id, item) => {
      await E.eval((id) => { const b = document.querySelector(`[data-section-more="${CSS.escape(id)}"]`); b?.scrollIntoView({ block: "center" }); b?.click() }, id)
      await E.page.waitForSelector(`[data-action-item="${item}"]`, { timeout: 3000 }).catch(() => {})
      const ok = await E.eval((item) => { const el = document.querySelector(`[data-action-item="${item}"]`); el?.click(); return !!el }, item)
      await sleep(900)
      return ok
    }
    await menu(id, "duplicate")
    await E.list()
    const afterDup = await E.rows()
    const copy = afterDup.find((x) => !ids.includes(x))
    if (!copy) return { ok: false, got: { afterDup: afterDup.length, before: ids.length }, want: "a copy in the list" }
    await menu(copy, "delete")
    await E.list()
    const afterDel = await E.rows()
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    await sleep(800)
    await E.list()
    const undo1 = await E.rows()
    await E.eval(() => document.querySelector('button[aria-label="Undo"]')?.click())
    await sleep(1500)
    await E.list()
    const undo2 = await E.rows()
    const canvas = await E.canvasIds()
    const saved = await until(async () => draftOf(host.store.pages.home).map((s) => s.id).filter((x) => ids.includes(x) || x === copy).join() === ids.join(), 10_000)
    const ok = afterDel.join() === ids.join() && undo1.join() === afterDup.join() && undo2.join() === ids.join() && !canvas.includes(copy) && saved
    return { ok, got: { afterDelIsOriginal: afterDel.join() === ids.join(), undo1IsDup: undo1.join() === afterDup.join(), undo2IsOriginal: undo2.join() === ids.join(), copyInCanvas: canvas.includes(copy), saved }, want: "each Undo one step back, the canvas and the save agree" }
  },
})

/* ── all of it ────────────────────────────────────────────────────────── */
const host = storeServer()
await new Promise((ok) => host.server.listen(0, "127.0.0.1", ok))
const base = `http://127.0.0.1:${host.server.address().port}`
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
let failed = 0
try {
  for (const t of TEMPLATES) {
    const theme = { ...(await lib.load(`materia/${t}`)), id: t }
    for (const width of WIDTHS) {
      for (const [name, fn] of Object.entries(CASES)) {
        if (ONLY && !ONLY.test(name)) continue
        host.reset(theme)
        const E = await editor(browser, base, width)
        let r
        try {
          await E.open()
          r = await fn(E, host)
        } catch (e) { r = { ok: false, got: `driver: ${String(e.message).slice(0, 200)}` } }
        await E.shot(`${t}-${width}-${name}`)
        const errs = E.errors.filter((x) => !/Failed to sync header\/footer|net::ERR_INTERNET_DISCONNECTED|status of 5\d\d|status of 409/.test(x))
        if (r.skip) console.log(`  skip  ${t} ${width} ${name}: ${r.skip}`)
        else {
          if (!r.ok) failed++
          console.log(`  ${r.ok ? "ok  " : "FAIL"}  ${t} ${width} ${name}   ${JSON.stringify(r.got).slice(0, process.env.LONG ? 6000 : 400)}${r.ok ? "" : `\n          want: ${r.want}`}`)
        }
        if (errs.length) console.log(`        errors: ${errs.slice(0, 3).join(" | ")}`)
        await E.ctx.close().catch(() => {})
      }
    }
  }
} finally {
  await browser.close()
  host.server.close()
}
console.log(failed ? `\n${failed} failed` : "\nall ok")
process.exit(failed ? 1 : 0)
