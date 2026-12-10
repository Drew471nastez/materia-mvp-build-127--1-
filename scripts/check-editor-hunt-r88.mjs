/**
 * ===========================================================================
 *  THE EDITOR, HUNTED FOR BUGS ONE CASE AT A TIME (round 88)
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

const dumper = join(root, `scripts/.r88-hunt-store-${process.pid}.mjs`)
execFileSync(process.execPath, [join(root, "node_modules/esbuild/bin/esbuild"), join(root, "scripts/r82-stress-store.ts"), "--bundle", "--platform=node", "--format=esm", `--outfile=${dumper}`, `--alias:@=${root}`, "--log-level=error", "--packages=external"], { stdio: "inherit" })
let lib
try { lib = await import(dumper) } finally { rmSync(dumper, { force: true }) }
const { bundle, css } = await import("./editor-probe-harness.mjs")
const PNG = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer()
const UPLOAD = join(mkdtempSync(join(tmpdir(), "r85-")), "r85.png")
writeFileSync(UPLOAD, PNG)

/* ── the store (as round 82's) ────────────────────────────────────────── */
/* The shop's collections, as /api/website-builder/collections answers them: one with a handle a Materia template names. */
const OUTERWEAR_ID = "5d1f6a2e-8c3b-4f7a-9e21-0b4c6d8e9f10"
const COLLECTIONS = {
  choices: [{ id: OUTERWEAR_ID, title: "Outerwear r88", image: "", published: true, products_count: 2 }],
  cards: { [OUTERWEAR_ID]: { id: OUTERWEAR_ID, title: "Outerwear r88", handle: "outerwear", description: "", image: "", url: "/collections/outerwear", products_count: 2, products: [] } },
}
/* PROBE_CARDS=1: the shop's product cards, so the pickers and the canvas have products (a shop with none draws nothing for a missing collection). */
const CARDS_JS = process.env.PROBE_CARDS ? `window.PROBE_CARDS=${JSON.stringify(["Linen shirt r88", "Wool coat r88"].map((title, i) => ({ id: `00000000-0000-4000-8000-0000000000a${i + 1}`, type: "product", settings: { title, price: `$${40 + i * 80}.00`, compare_price: "", currency: "USD", free: false, pay_what_you_want: false, image: "", images: [], url: `/products/r88-${i}`, slug: `r88-${i}`, kind: "physical", available: true, tag: "", checkout_url: "", variants: [] } })))};` : ""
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
      return send(200, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(compat).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";window.PROBE_STORE=location.origin;window.PROBE_API_DELAY_MS=40;window.PROBE_UPLOAD_URL=location.origin+"/up/";window.PROBE_UPLOAD_MS=150;window.PROBE_PRODUCTS=[{id:"p-r86-1",title:"Linen shirt r86",slug:"linen-shirt-r86",price_cents:4500,status:"published"},{id:"p-r86-2",title:"Wool coat r86",slug:"wool-coat-r86",price_cents:12000,status:"published"}];${CARDS_JS}</script><script src="/editor-probe.js"></script></body></html>`, "text/html")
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
      return send(200, { install, username: "probe", settingsVersion: lib.settingsVersion(store.settings), collections: COLLECTIONS })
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
  /**
   * R88-1. Create page while the page left is still saving: words typed on
   * Home after the save began, then Create page. They are saved on Home.
   * The first save of Home is held for 5 s; the new page's own write is quick.
   */
  async "create-page-during-save"(E, host) {
    await E.openSection((await E.rows())[0])
    await E.chaos(`if (m === "PUT" && /\\/sections$/.test(u) && !window.__r88held) { window.__r88held = 1; return { delay: 5000 } } return null`)
    const m1 = mark()
    if (!(await E.typeSomewhere(` ${m1}`))) return { skip: "no text field" }
    /* The autosave begins, and is held. */
    const began = await until(() => E.eval(() => !!window.__r88held), 6000, 100)
    await sleep(300)
    const m2 = mark()
    const typed2 = await E.typeFirst(` ${m2}`)
    await sleep(150)
    const label = await E.label()
    const made = await createPage(E, `Late ${mark()}`)
    const newKey = Object.keys(host.store.pages).find((k) => /^late/.test(k)) ?? null
    await sleep(9000)
    await E.chaos(null)
    const m1Saved = has(host.store.pages.home, m1)
    const m2Saved = has(host.store.pages.home, m2)
    const onNew = newKey ? has(host.store.pages[newKey], m2) : false
    await goPage(E, "home")
    await sleep(1500)
    const backShown = (await E.frameText()).includes(m2)
    return { ok: began && !!typed2 && made && m1Saved && m2Saved && !onNew, got: { began, typed2, labelAtCreate: label, made, newKey, m1Saved, m2Saved, onNew, backHomeShowsIt: backShown }, want: "both edits saved on Home, none on the new page" }
  },
  /**
   * R88-3. On a page that is not Home, words typed in a Header group
   * section, then Publish at once: every page goes live wearing them.
   */
  async "header-other-page-publish"(E, host) {
    const other = Object.keys(host.store.pages).find((k) => /^(page|collection|blog)/.test(k)) ?? Object.keys(host.store.pages).find((k) => k !== "home")
    if (!(await goPage(E, other))) return { skip: "could not open another page" }
    await E.list()
    let field = null
    const m = mark()
    for (const g of ["header", "footer"]) {
      for (const id of (await E.rows(g)).slice(0, 4)) {
        await E.openSection(id)
        field = await E.typeFirst(` ${m}`)
        if (field) { field = `${g}:${id}:${field}`; break }
      }
      if (field) break
    }
    if (!field) return { skip: "no text field in the header or footer groups" }
    await sleep(100)
    const pressed = await pressPublish(E)
    const live = await until(async () => host.store.status === "published", 20_000)
    await sleep(6000)
    const liveOn = Object.entries(host.store.pages).filter(([, r]) => JSON.stringify(r.sections ?? []).includes(m)).map(([k]) => k)
    const draftOn = Object.entries(host.store.pages).filter(([, r]) => r.draft_sections && JSON.stringify(r.draft_sections).includes(m)).map(([k]) => k)
    const pages = Object.keys(host.store.pages)
    return { ok: pressed && live && liveOn.includes(other) && liveOn.includes("home"), got: { other, field, pressed, live, liveOn: liveOn.length === pages.length ? "every page" : liveOn, draftOnly: draftOn, pages: pages.length }, want: "live on this page and on Home (and every page)" }
  },
  /**
   * R88-4. A video: a file link pasted in a video picker, or a YouTube link
   * in a video link box. Saved, drawn in the canvas, and Undo takes it out.
   */
  async "video-link"(E, host) {
    let at = null
    for (const s of draftOf(host.store.pages.home).slice(0, 30)) {
      if (/header|footer/.test(s.type)) continue
      await E.openSection(s.id)
      at = await E.eval(() => {
        const picker = [...document.querySelectorAll("[data-video-picker] input[type=url]")].find((e) => e.getBoundingClientRect().height > 0)
        const link = [...document.querySelectorAll("input[type=url]")].find((e) => e.getBoundingClientRect().height > 0 && /youtube|vimeo/i.test(e.getAttribute("placeholder") ?? ""))
        const box = picker ?? link
        if (!box) return null
        box.setAttribute("data-r88-video", "")
        box.scrollIntoView({ block: "center" })
        return { kind: picker ? "file" : "link", field: box.closest("[data-setting-field]")?.getAttribute("data-setting-field") ?? null, was: box.value }
      })
      if (at) { at.section = s.id; break }
    }
    if (!at) return { skip: "no video setting in the first sections" }
    const url = at.kind === "file" ? "https://cdn.example.com/r88/clip.mp4" : "https://www.youtube.com/watch?v=r88abcdefgh"
    const sectionOf = () => JSON.stringify(draftOf(host.store.pages.home).find((s) => s.id === at.section) ?? null)
    const before = sectionOf()
    const box = await E.page.$("[data-r88-video]")
    await box.evaluate((e) => { e.focus(); e.select?.() })
    await E.page.keyboard.type(url, { delay: 3 })
    const saved = await until(async () => sectionOf().includes(at.kind === "file" ? "r88/clip.mp4" : "r88abcdefgh"), 10_000)
    const drawn = await until(async () => !!(await E.inFrame((k) => [...document.querySelectorAll("video, video source, iframe, [data-src], [data-video-id], [data-youtube-id]")].some((e) => (e.outerHTML ?? "").includes(k)), at.kind === "file" ? "r88/clip.mp4" : "r88abcdefgh")), 8000)
    const html = drawn ? null : await E.inFrame((sid) => (document.querySelector(`[data-section-id="${sid}"]`)?.innerHTML ?? "").slice(0, 300), at.section)
    await E.eval(() => document.activeElement?.blur?.())
    const undid = await undoPress(E)
    const undone = await until(async () => sectionOf() === before, 8000)
    return { ok: saved && drawn && undone, got: { ...at, saved, drawn, html, undoEnabled: undid, undone }, want: "saved, drawn and undone" }
  },
  /**
   * R88-5. A footer whose menus the template names ("footer-help") on a
   * store that has other menus: what the menu picker says, beside what the
   * canvas draws in that footer.
   */
  async "menu-picker-handle"(E, host) {
    const seen = []
    for (const id of (await E.rows("footer")).slice(0, 4)) {
      await E.openSection(id)
      const said = await E.eval(() => [...document.querySelectorAll("[data-menu-picker]")].filter((e) => e.getBoundingClientRect().height > 0).map((e) => ({ value: e.querySelector("select")?.value ?? null, text: (e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 140) })))
      if (said.length) seen.push({ section: id, said })
    }
    const footer = ((await E.inFrame(() => [...document.querySelectorAll("footer, [id*=footer]")].map((e) => e.innerText).join(" | "))) ?? "").replace(/\s+/g, " ").slice(0, 400)
    if (!seen.length) return { skip: "no menu picker in the footer" }
    const wrong = seen.flatMap((s) => s.said).filter((x) => /shows none/.test(x.text))
    return { ok: wrong.length === 0, got: { seen, footer }, want: "a picker never says the section shows no menu while the canvas draws one" }
  },
  /**
   * R88-2. A section whose collection the template names by its handle
   * ("all", "outerwear"), as a Shopify theme stores one: its picker names
   * the collection the page draws, never "A collection that is gone".
   */
  async "collection-picker-handle"(E, host) {
    const seen = []
    for (const s of draftOf(host.store.pages.home)) {
      const v = Object.entries(s.settings ?? {}).find(([k, x]) => /collection/i.test(k) && typeof x === "string" && x && !/^[0-9a-f-]{36}$/i.test(x))
      if (!v) continue
      await E.openSection(s.id)
      const said = await E.eval(() => [...document.querySelectorAll("[data-collection-picker]")].filter((e) => e.getBoundingClientRect().height > 0).map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)))
      seen.push({ section: s.id, value: v[1], picker: said })
      if (seen.length >= 3) break
    }
    if (!seen.length) return { skip: "no section names a collection by handle" }
    /* A handle this shop has no collection for ("accessories" here) is drawn as the shop's products under its name, and the picker says so. */
    /* Without PROBE_CARDS the shop has no products, nothing is drawn for such a handle, and "gone" is right for it. */
    const known = new Set(["all", ...Object.values(COLLECTIONS.cards).map((c) => c.handle)])
    const gone = seen.filter((x) => (process.env.PROBE_CARDS || known.has(String(x.value).toLowerCase())) && x.picker.some((t) => /gone/i.test(t)))
    return { ok: gone.length === 0, got: seen, want: "each picker names the collection: all products for \"all\", the shop's collection for its handle" }
  },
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
