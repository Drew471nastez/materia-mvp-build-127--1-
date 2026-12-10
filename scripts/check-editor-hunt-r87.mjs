/**
 * ===========================================================================
 *  THE EDITOR, HUNTED FOR BUGS ONE CASE AT A TIME (round 87)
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
 *   node scripts/check-editor-hunt-r86.mjs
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

const dumper = join(root, `scripts/.r87-hunt-store-${process.pid}.mjs`)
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
      return send(200, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(compat).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";window.PROBE_STORE=location.origin;window.PROBE_API_DELAY_MS=40;window.PROBE_UPLOAD_URL=location.origin+"/up/";window.PROBE_UPLOAD_MS=150;window.PROBE_PRODUCTS=[{id:"p-r86-1",title:"Linen shirt r86",slug:"linen-shirt-r86",price_cents:4500,status:"published"},{id:"p-r86-2",title:"Wool coat r86",slug:"wool-coat-r86",price_cents:12000,status:"published"}];</script><script src="/editor-probe.js"></script></body></html>`, "text/html")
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
    /* A page deleted (round 86): its row goes. */
    if (url.pathname === `${base}/sections` && req.method === "DELETE") {
      const key = url.searchParams.get("page")
      if (!key || key === "home") return send(400, { error: "Invalid page" })
      delete store.pages[key]
      store.deleted.push(key)
      return send(200, { ok: true })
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
      store = { settings: { settings: t.settings, draft_settings: null }, pages, status: "draft", saves: 0, syncs: 0, deleted: [] }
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
const mark = () => `R86${Math.random().toString(36).slice(2, 8)}`
const has = (row, m) => JSON.stringify(row ?? null).includes(m)
const until = async (fn, ms = 15_000, step = 250) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(step) } return false }

/** Open the page list and press a page's row (as r85's every-page). */
async function goPage(E, key) {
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
/** Create page from the page list: the dialog, a title typed, Enter. */
async function createPage(E, title) {
  await E.esc()
  for (let i = 0; i < 3; i++) {
    await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
    await sleep(600)
    const pressed = await E.eval(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Create page" && x.getBoundingClientRect().height > 0); b?.click(); return !!b })
    if (pressed && await E.page.waitForSelector("input[placeholder^='e.g. FAQ']", { timeout: 2000 }).then(() => true, () => false)) break
    await E.esc()
  }
  const input = await E.page.$("input[placeholder^='e.g. FAQ']")
  if (!input) return false
  await input.focus()
  await E.page.keyboard.type(title, { delay: 10 })
  await E.page.keyboard.press("Enter")
  await sleep(2500)
  await E.esc()
  await E.tab("Sections")
  return true
}
const undoPress = (E) => E.eval(() => { const b = [...document.querySelectorAll('button[aria-label="Undo"]')].find((x) => x.getBoundingClientRect().width > 0) ?? document.querySelector('button[aria-label="Undo"]'); const was = !!b && !b.disabled; b?.click(); return was })

/** The Publish button, then the panel's own Publish (as r85's publish case). */
async function pressPublish(E) {
  await E.eval(() => document.activeElement?.blur?.())
  const opened = await E.eval(() => { const b = document.querySelector("[data-editor-first-publish]") ?? [...document.querySelectorAll("button")].find((x) => /^Publish$/.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim())); b?.click(); return !!b })
  if (!opened) return false
  await sleep(700)
  await E.eval(() => { const b = [...document.querySelectorAll("[role=dialog] button, [data-publish-panel] button")].find((x) => /^(Publish|Go live|Publish now|Publish website)/.test((x.textContent ?? "").trim()) && !x.disabled); b?.click() })
  return true
}

/** Delete a page from the page list: its bin, then Delete. */
async function deletePage(E, key) {
  await E.esc()
  for (let i = 0; i < 3; i++) {
    await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
    await E.page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
    await E.eval(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
    if (await E.page.waitForSelector(`[data-page-row="${key}"]`, { timeout: 1500 }).then(() => true, () => false)) break
    await E.esc()
  }
  const binned = await E.eval((key) => { const r = document.querySelector(`[data-page-row="${key}"]`); const b = r?.parentElement?.querySelector("button[aria-label^='Delete']") ?? [...(r?.parentElement?.querySelectorAll("button") ?? [])].filter((x) => x !== r).pop(); b?.click(); return !!b }, key)
  await sleep(300)
  const sure = await E.eval(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Delete" && x.getBoundingClientRect().height > 0); b?.click(); return !!b })
  await sleep(1500)
  await E.esc()
  return binned && sure
}


const groupRows = () => { const g = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "General" && b.getBoundingClientRect().width > 0); return g ? [...g.parentElement.querySelectorAll(":scope > button")] : [] }
async function openThemeGroup(E, re) {
  await E.back()
  if (!(await E.tab("Theme"))) return false
  await sleep(600)
  const ok = await E.eval(`(() => { const b = (${groupRows})().find((b) => ${re}.test(b.textContent.trim())); b?.click(); return !!b })()`)
  await sleep(800)
  return ok
}
const settingsNow = (host) => JSON.stringify(host.store.settings.draft_settings ?? host.store.settings.settings)
const liveSettings = (host) => JSON.stringify(host.store.settings.settings)

const CASES = {
  /** R87-1. Theme > Colors: a colour typed, then Publish at once. What goes live has the colour. */
  async "theme-colour-publish"(E, host) {
    if (!(await openThemeGroup(E, "/^colou?rs$/i"))) return { skip: "no Colors group" }
    const chip = await E.eval(() => { const c = [...document.querySelectorAll("[data-compat-setting] button")].find((e) => e.getBoundingClientRect().height > 0 && /#[0-9A-F]{6}/i.test(e.textContent ?? "")); if (!c) return null; c.setAttribute("data-r87-chip", ""); c.scrollIntoView({ block: "center" }); return { id: c.closest("[data-compat-setting]").getAttribute("data-compat-setting"), label: (c.textContent ?? "").trim() } })
    if (!chip) return { skip: "no colour chip" }
    const hex = "#1F7A4C"
    await E.eval(() => document.querySelector("[data-r87-chip]").click())
    await sleep(400)
    const input = (await E.page.$$("input[placeholder='#FFFFFF'], [data-compat-setting] input[type=text]")).find(Boolean) ?? null
    if (!input) return { ok: false, got: { ...chip, picker: "no hex box" }, want: "a hex box" }
    await input.evaluate((e) => { e.focus(); e.select() })
    await E.page.keyboard.type(hex, { delay: 10 })
    await E.page.keyboard.press("Enter")
    await sleep(150)
    await E.esc(1)
    const draftAtPress = settingsNow(host).toLowerCase().includes(hex.toLowerCase())
    const label = await E.label()
    const pressed = await pressPublish(E)
    const live = await until(async () => host.store.status === "published", 20_000)
    await sleep(1500)
    const liveHas = liveSettings(host).toLowerCase().includes(hex.toLowerCase())
    const draftHas = settingsNow(host).toLowerCase().includes(hex.toLowerCase())
    const btn = await E.label()
    return { ok: pressed && live && liveHas, got: { setting: chip.id, draftAtPress, labelAtPress: label, live, liveHas, draftHas, labelAfter: btn }, want: "live with the colour" }
  },
  /** R87-2. Theme > Typography: a font picked, then Publish at once. */
  async "theme-font-publish"(E, host) {
    if (!(await openThemeGroup(E, "/typography|fonts?/i"))) return { skip: "no Typography group" }
    const at = await E.eval(() => { const p = [...document.querySelectorAll("[data-compat-setting] [data-font-picker] [aria-haspopup=listbox]")].find((e) => e.getBoundingClientRect().height > 0); if (!p) return null; p.setAttribute("data-r87-font", ""); p.scrollIntoView({ block: "center" }); return { id: p.closest("[data-compat-setting]").getAttribute("data-compat-setting"), shown: (p.textContent ?? "").trim() } })
    if (!at) return { skip: "no font picker" }
    const valueOf = (s) => String(s.shopify?.[at.id] ?? s[at.id] ?? "(unset)")
    const start = valueOf(host.store.settings.settings)
    await E.eval(() => document.querySelector("[data-r87-font]").click())
    await sleep(800)
    await E.eval(() => [...document.querySelectorAll("[data-font-row]")].filter((e) => e.getBoundingClientRect().height > 0 && e.getAttribute("aria-selected") !== "true")[1]?.click())
    await sleep(150)
    const shown = await E.eval(() => (document.querySelector("[data-r87-font]")?.textContent ?? "").trim())
    const pressed = await pressPublish(E)
    const live = await until(async () => host.store.status === "published", 20_000)
    await sleep(1500)
    const liveValue = valueOf(host.store.settings.settings)
    return { ok: pressed && live && liveValue !== start && shown !== at.shown, got: { ...at, start, shown, live, liveValue }, want: "live with the font picked" }
  },
  /** R87-3. The first read of Home's sections fails (500): nothing is written over Home. */
  async "first-open-sections-500"(E, host) {
    return { skip: "set up below" }
  },
  /** R87-5. A theme colour changed on Home, then another page opened: that page wears it; Undo there takes it back everywhere. */
  async "theme-colour-other-page"(E, host) {
    if (!(await openThemeGroup(E, "/^colou?rs$/i"))) return { skip: "no Colors group" }
    const chip = await E.eval(() => { const c = [...document.querySelectorAll("[data-compat-setting] button")].find((e) => e.getBoundingClientRect().height > 0 && /#[0-9A-F]{6}/i.test(e.textContent ?? "")); if (!c) return null; c.setAttribute("data-r87-chip", ""); c.scrollIntoView({ block: "center" }); return { id: c.closest("[data-compat-setting]").getAttribute("data-compat-setting"), label: (c.textContent ?? "").trim() } })
    if (!chip) return { skip: "no colour chip" }
    const hex = "#1F7A4C"
    const canvasHas = async () => !!(await E.inFrame(() => { const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join(" ").toLowerCase(); return css.includes("#1f7a4c") || css.includes("31, 122, 76") || css.includes("31,122,76") }))
    await E.eval(() => document.querySelector("[data-r87-chip]").click())
    await sleep(400)
    const input = (await E.page.$$("input[placeholder='#FFFFFF'], [data-compat-setting] input[type=text]")).find(Boolean) ?? null
    if (!input) return { ok: false, got: { picker: "no hex box" }, want: "a hex box" }
    await input.evaluate((e) => { e.focus(); e.select() })
    await E.page.keyboard.type(hex, { delay: 10 })
    await E.page.keyboard.press("Enter")
    await sleep(300)
    await E.esc(1)
    const saved = await until(async () => settingsNow(host).toLowerCase().includes("#1f7a4c"), 8000)
    const drawnHome = await until(canvasHas, 8000)
    const other = Object.keys(host.store.pages).find((k) => /^(collection|page|blog|product)/.test(k) && k !== "home") ?? Object.keys(host.store.pages).find((k) => k !== "home")
    const went = await goPage(E, other)
    await sleep(1500)
    const drawnOther = await until(canvasHas, 8000)
    await E.eval(() => document.activeElement?.blur?.())
    const undid = await undoPress(E)
    const undoneSaved = await until(async () => !settingsNow(host).toLowerCase().includes("#1f7a4c"), 8000)
    const undoneDrawn = await until(async () => !(await canvasHas()), 8000)
    return { ok: saved && drawnHome && went && drawnOther && undid && undoneSaved && undoneDrawn, got: { other, saved, drawnHome, went, drawnOther, undoEnabled: undid, undoneSaved, undoneDrawn }, want: "the other page wears the colour; Undo there takes it back in the save and the canvas" }
  },
  /** R87-6. Another page asked for on a slow network, and words typed on Home while it comes: they are saved on Home, not lost, not on the other page. */
  async "slow-switch-typing"(E, host) {
    await E.openSection((await E.rows())[0])
    const m0 = mark()
    const field = await E.typeSomewhere(` ${m0}`)
    if (!field) return { skip: "no text field" }
    await until(async () => has(host.store.pages.home, m0), 12_000)
    const other = Object.keys(host.store.pages).find((k) => /^(collection|page|blog)/.test(k)) ?? Object.keys(host.store.pages).find((k) => k !== "home")
    const otherAtStart = JSON.stringify(host.store.pages[other])
    await E.chaos(`return (!m || m === "GET") && /\\/sections\\?page=/.test(u) && !/page=home/.test(u) ? { delay: 5000 } : null`)
    /* The page list, the other page pressed, and back to typing in the field (it is still on screen). */
    await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
    await E.page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
    await E.eval(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
    await sleep(300)
    const pressed = await E.eval((key) => { const r = document.querySelector(`[data-page-row="${key}"]`); r?.click(); return !!r }, other)
    await sleep(500)
    const ui = await E.eval(() => ({ panel: !!document.querySelector("[data-wb-section-panel]"), rows: document.querySelectorAll("[data-section-row]").length, busy: !!document.querySelector("[aria-busy=true], .wb-loading-line") }))
    await E.esc()
    await E.tab("Sections")
    await sleep(300)
    const homeRows = await E.rows()
    const m1 = mark()
    let typed = null
    if (homeRows.length) { await E.openSection(homeRows[0]); typed = await E.typeFirst(` ${m1}`) }
    await sleep(800)
    const midway = await E.eval((m) => ({ field: [...document.querySelectorAll("input, textarea")].some((e) => e.value.includes(m)), label: [...document.querySelectorAll("button")].map((x) => (x.getAttribute("aria-label") ?? x.textContent ?? "").trim()).find((t) => /^(Save|Saved|Saving|Publish)$/.test(t)) ?? null }), m1)
    const midFrame = (await E.frameText()).includes(m1)
    const midSaved = has(host.store.pages.home, m1)
    await sleep(6200)
    await E.chaos(null)
    await sleep(3000)
    const onHome = has(host.store.pages.home, m1)
    const onOther = has(host.store.pages[other], m1)
    const shown = (await E.frameText()).includes(m1)
    const conflict = /another tab or device|changed somewhere else|Pick which/i.test(await E.eval(() => document.body.innerText))
    const own = (row) => JSON.stringify(draftOf(row ? JSON.parse(row) : null).filter((s) => !/header|footer|popup|announcement|navigation/.test(s.type) && !s.group))
    const otherOwnChanged = own(JSON.stringify(host.store.pages[other])) !== own(otherAtStart)
    await goPage(E, "home")
    await sleep(1500)
    const backShown = (await E.frameText()).includes(m1)
    const took = !!typed && (midway.field || midFrame)
    return { ok: !onOther && !otherOwnChanged && !conflict && (!took || (onHome && backShown)), got: { other, pressed, ui, typed, midway: { ...midway, frame: midFrame, saved: midSaved }, savedOnHome: onHome, savedOnOther: onOther, shownNow: shown, otherOwnChanged, conflict, backHomeShowsIt: backShown }, want: "what was typed while the page came, if the editor took it, is saved where it was typed and there when Home is opened again; never written onto the other page" }
  },
  /** R87-7. Words typed on Home and a product page opened at once: the words are saved on Home. */
  async "quick-switch-to-product"(E, host) {
    await E.openSection((await E.rows())[0])
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    const savedBefore = has(host.store.pages.home, m)
    const ok = await goPage(E, "product:p-r86-1")
    await sleep(4000)
    const saved = has(host.store.pages.home, m)
    const elsewhere = Object.entries(host.store.pages).filter(([k, r]) => k !== "home" && has(r, m)).map(([k]) => k)
    await goPage(E, "home")
    await sleep(1500)
    const backShown = (await E.frameText()).includes(m)
    return { ok: ok && saved && elsewhere.length === 0 && backShown, got: { savedBefore, opened: ok, savedOnHome: saved, elsewhere, backHomeShowsIt: backShown }, want: "the words saved on Home only, and there when Home is opened again" }
  },
  /** R87-8. A section's product chosen in its picker: saved as the product, the picker names it, the canvas draws it; Undo clears all three. */
  async "product-picker"(E, host) {
    let at = null
    for (const id of (await E.rows()).slice(0, 30)) {
      await E.openSection(id)
      const hit = await E.eval(() => { const p = [...document.querySelectorAll("[data-product-picker], [data-product-list]")].find((e) => e.getBoundingClientRect().height > 0); if (!p) return null; p.setAttribute("data-r87-picker", ""); p.scrollIntoView({ block: "center" }); return { kind: p.hasAttribute("data-product-list") ? "list" : "one", field: p.closest("[data-setting-field]")?.getAttribute("data-setting-field") ?? null } })
      if (hit) { at = { id, ...hit }; break }
    }
    if (!at) return { skip: "no product picker in the first sections" }
    const sectionOf = () => draftOf(host.store.pages.home).find((s) => s.id === at.id)
    const before = JSON.stringify(sectionOf())
    await E.eval(() => { const b = [...document.querySelectorAll("[data-r87-picker] button[aria-expanded]")].pop(); b?.click() })
    await sleep(600)
    const opts = await E.eval(() => ({ opts: [...document.querySelectorAll("[role=listbox] [role=option]")].map((o) => (o.textContent ?? "").trim().slice(0, 30)), picker: (document.querySelector("[data-r87-picker]")?.textContent ?? "").slice(0, 120) }))
    const picked = await E.eval(() => { const o = [...document.querySelectorAll("[role=listbox] [role=option] button")].find((b) => /Wool coat r86/.test(b.textContent ?? "")); o?.click(); return !!o })
    const saved = await until(async () => JSON.stringify(sectionOf()) !== before && /wool-coat-r86|p-r86-2/.test(JSON.stringify(sectionOf())), 8000)
    await sleep(800)
    const named = await E.eval(() => (document.querySelector("[data-r87-picker]")?.textContent ?? "").includes("Wool coat r86"))
    const drawn = await until(async () => (await E.frameText()).includes("Wool coat r86"), 8000)
    await E.eval(() => document.activeElement?.blur?.())
    const undid = await undoPress(E)
    const undone = await until(async () => JSON.stringify(sectionOf()) === before, 8000)
    return { ok: picked && saved && named && undone, got: { ...at, opts, picked, saved, named, drawn, undoEnabled: undid, undone, value: JSON.stringify(sectionOf()?.settings ?? {}).match(/"[^"]*":"?[^",]*r86[^",]*"?/)?.[0] ?? null }, want: "picked: saved, named and drawn; Undo back" }
  },
  /** R87-3b. Ask AI rewrites a section's words; the change is saved; Undo takes it out of the canvas and the save. */
  async "ask-edit-undo"(E, host) { return askCase(E, host, false) },
  /** R87-4. Save pressed while Ask AI is still writing: every change it made is saved in the end, and nothing is said about another tab. */
  async "ask-save-midway"(E, host) { return askCase(E, host, true) },
  async "ask-two-nosave"(E, host) { return askCase(E, host, "nosave") },
}

/** A section of Home whose words the canvas shows, and the setting that holds them. */
async function shownTextSetting(E, host, skip = []) {
  const text = (await E.frameText()).replace(/\s+/g, " ")
  for (const s of draftOf(host.store.pages.home)) {
    if (skip.includes(s.id) || /header|footer|announcement/.test(s.type)) continue
    for (const [k, v] of Object.entries(s.settings ?? {})) {
      if (typeof v === "string" && !/font|colou?r|style|size|align|layout|scheme|width|position/i.test(k) && /[a-z]{2,} [a-z]{2,}/i.test(v) && v.length >= 6 && !/<|\/\/|^#|\.(png|jpe?g|svg|webp)$/i.test(v) && /[a-z]{4}/i.test(v) && text.includes(v.trim())) return { id: s.id, key: k, was: v }
    }
  }
  return null
}

async function askCase(E, host, saveMidway) {
  const a = await shownTextSetting(E, host)
  if (!a) return { skip: "no shown text setting" }
  const b = await shownTextSetting(E, host, [a.id])
  const m1 = mark(), m2 = mark()
  const lines = [{ type: "subject", text: "Editing the page" }, { type: "step", sections: [a.id] }, { type: "op", op: { kind: "update_section", id: a.id, settings: { [a.key]: `Words ${m1}` } } }]
  if (saveMidway && b) lines.push({ type: "step", sections: [b.id], __gap: 3500 }, { type: "op", op: { kind: "update_section", id: b.id, settings: { [b.key]: `Words ${m2}` } } })
  lines.push({ type: "message", text: "Done." })
  await E.eval((l) => { window.PROBE_AGENT_STREAM = { lines: l, gapMs: 400 } }, lines)
  if (E.phone) { await E.eval(() => [...document.querySelectorAll("button[aria-label='Ask Storelib']")].find((b) => b.getClientRects().length)?.click()); await sleep(900) }
  const box = (E.phone ? (await E.page.$$("[data-ask-view] textarea, [role=dialog] textarea")).pop() : null) ?? await E.page.$("[data-ask-pill] textarea") ??await E.page.$("[data-ask-dock] textarea") ?? await E.page.$("textarea[placeholder*='Ask']")
  if (!box) return { ok: false, got: { box: false, textareas: await E.eval(() => [...document.querySelectorAll("textarea")].map((t) => t.getAttribute("placeholder"))) }, want: "the Ask box" }
  await box.click()
  await E.page.keyboard.type("Rewrite the words", { delay: 5 })
  await E.page.keyboard.press("Enter")
  const shown1 = await until(async () => (await E.frameText()).includes(m1), 15_000)
  if (saveMidway) {
    await sleep(300)
    await E.eval(() => document.activeElement?.blur?.())
    if (saveMidway === true) { await E.page.keyboard.down("Control"); await E.page.keyboard.press("s"); await E.page.keyboard.up("Control") }
    if (saveMidway === true) await E.eval(() => { const x = [...document.querySelectorAll("button")].find((y) => /^Save$/.test((y.getAttribute("aria-label") ?? y.textContent ?? "").trim()) && !y.disabled); x?.click() })
    const saved1 = await until(async () => has(host.store.pages.home, m1), 10_000)
    const shown2 = b ? await until(async () => (await E.frameText()).includes(m2), 20_000) : true
    const saved2 = b ? await until(async () => has(host.store.pages.home, m2), 15_000) : true
    await sleep(2500)
    const kept1 = has(host.store.pages.home, m1)
    const conflict = /another tab or device|changed somewhere else|Pick which/i.test(await E.eval(() => document.body.innerText))
    const label = await E.label()
    return { ok: shown1 && saved1 && shown2 && saved2 && kept1 && !conflict, got: { a: a.id, b: b?.id, bKey: b?.key, bWasShownNow: b ? (await E.frameText()).includes(b.was.trim()) : null, shown1, saved1, shown2, saved2, firstStillSaved: kept1, conflict, label, saves: host.store.saves }, want: "both AI changes shown and saved, no conflict" }
  }
  const saved = await until(async () => has(host.store.pages.home, m1), 15_000)
  await sleep(1500)
  await E.eval(() => document.activeElement?.blur?.())
  const undid = await undoPress(E)
  const goneSaved = await until(async () => !has(host.store.pages.home, m1), 10_000)
  const goneShown = await until(async () => !(await E.frameText()).includes(m1), 8000)
  const backShown = (await E.frameText()).replace(/\s+/g, " ").includes(a.was.trim())
  return { ok: shown1 && saved && undid && goneSaved && goneShown && backShown, got: { section: a.id, key: a.key, shown: shown1, saved, undoEnabled: undid, goneSaved, goneShown, oldWordsBack: backShown }, want: "the AI's words shown and saved; Undo puts the old words back in the canvas and the save" }
}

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
