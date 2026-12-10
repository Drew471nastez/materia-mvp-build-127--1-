/**
 * ===========================================================================
 *  THE EDITOR, HUNTED FOR BUGS ONE CASE AT A TIME (round 86)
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

const dumper = join(root, `scripts/.r86-hunt-store-${process.pid}.mjs`)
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

const CASES = {
  /**
   * R86-9. A PAGE THE MAIN MENU LINKS TO IS DELETED. The menu's link to it goes with it (as Shopify does),
   * so Publish does not put a link to a missing page in the live header. Other links stay.
   */
  async "delete-page-in-menu"(E, host) {
    const base = host.store.settings.draft_settings ?? host.store.settings.settings
    const had = base.menus?.["main-menu"]?.links ?? []
    const links = [...had.filter((l) => l.url !== "/promo-r86"), { title: "Promo r86", url: "/promo-r86" }, { title: "More r86", url: "#", links: [{ title: "Promo again", url: "/promo-r86" }, { title: "Contact r86", url: "/contact" }] }]
    host.store.settings = { settings: host.store.settings.settings, draft_settings: { ...base, menus: { ...(base.menus ?? {}), "main-menu": { title: "Main menu", links } } } }
    host.store.pages["promo-r86"] = { sections: [], draft_sections: draftOf(host.store.pages.home).filter((s) => s.group === "header" || s.group === "footer" || /header|footer/.test(s.type)) }
    await E.open()
    const drawnBefore = (await E.frameText()).includes("Promo r86")
    const deleted = (await deletePage(E, "promo-r86")) && await until(async () => !host.store.pages["promo-r86"], 5000)
    await until(async () => !JSON.stringify(host.store.settings.draft_settings?.menus ?? {}).includes("/promo-r86"), 8000)
    const menus = JSON.stringify(host.store.settings.draft_settings?.menus ?? {})
    const stillLinked = menus.includes("/promo-r86")
    const othersKept = menus.includes("Contact r86") && menus.includes("More r86")
    const said = await E.eval(() => document.body.innerText.match(/Page deleted[^\n]*/)?.[0] ?? null)
    return { ok: deleted && !stillLinked && othersKept, got: { drawnBefore, deleted, menuStillLinksIt: stillLinked, othersKept, said }, want: "the deleted page's links out of the menus, the rest kept" }
  },
  /** R86-8. Create page from a product's page: the new page is the one named and marked, not the product. */
  async "create-page-from-product"(E, host) {
    if (!(await goPage(E, "product:p-r86-1"))) return { skip: "no product row" }
    const onProduct = await E.eval(() => document.body.innerText.includes("Linen shirt r86"))
    if (!(await createPage(E, "Sizes r86"))) return { ok: false, got: "no Create page", want: "a page" }
    await sleep(800)
    await E.list()
    const label = await E.eval(() => [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().height > 0).map((b) => (b.textContent ?? "").trim()).find((t) => /^(Sizes r86|Linen shirt r86)$/.test(t)) ?? null)
    await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
    await E.page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
    await E.eval(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
    await sleep(400)
    const marked = await E.eval(() => [...document.querySelectorAll("[data-page-row]")].filter((r) => r.getAttribute("aria-current") === "page" || r.getAttribute("aria-selected") === "true" || r.getAttribute("data-active") === "true" || !!r.parentElement?.querySelector("svg.lucide-check")).map((r) => r.getAttribute("data-page-row")))
    await E.esc()
    return { ok: onProduct && label === "Sizes r86" && !marked.some((k) => /^product:/.test(k)), got: { onProduct, label, marked }, want: "the sidebar names the new page and the list marks it, not the product" }
  },
  /** R86-7. Enter pressed twice in Create page's name: one page made, one row in the page list. */
  async "create-page-double-enter"(E, host) {
    await E.chaos(`return m === "PUT" && /\\/sections$/.test(u) ? { delay: 600 } : null`)
    await E.esc()
    for (let i = 0; i < 3; i++) {
      await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
      await sleep(600)
      const pressed = await E.eval(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Create page" && x.getBoundingClientRect().height > 0); b?.click(); return !!b })
      if (pressed && await E.page.waitForSelector("input[placeholder^='e.g. FAQ']", { timeout: 2000 }).then(() => true, () => false)) break
      await E.esc()
    }
    const input = await E.page.$("input[placeholder^='e.g. FAQ']")
    if (!input) return { ok: false, got: "no dialog", want: "Create page" }
    await input.focus()
    await E.page.keyboard.type("Twice r86", { delay: 10 })
    await E.page.keyboard.press("Enter")
    await sleep(120)
    await E.page.keyboard.press("Enter")
    await sleep(3000)
    await E.chaos(null)
    await E.esc()
    const puts = host.store.saves
    await E.eval(() => { const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click() })
    await E.page.waitForSelector("[data-page-row]", { timeout: 2500 }).catch(() => {})
    await E.eval(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
    await sleep(400)
    const rows = await E.eval(() => document.querySelectorAll("[data-page-row='twice-r86']").length)
    const dupKey = E.errors.some((x) => /same key/i.test(x))
    return { ok: rows === 1 && !dupKey, got: { rows, puts, duplicateKeyWarning: dupKey }, want: "one row for the page" }
  },
  /** R86-6. A page made, edited, deleted, and made again under the same name: its first edit saves (no "another tab" line). */
  async "delete-and-remake-page"(E, host) {
    const had = Object.keys(host.store.pages)
    if (!(await createPage(E, "Temp r86"))) return { ok: false, got: "no Create page", want: "a page" }
    const key = Object.keys(host.store.pages).find((k) => !had.includes(k))
    if (!key) return { ok: false, got: { pages: Object.keys(host.store.pages) }, want: "a page made" }
    await E.openSection((await E.rows())[0])
    const m = mark()
    await E.typeSomewhere(` ${m}`)
    const first = await until(async () => has(host.store.pages[key], m), 12_000)
    await goPage(E, "home")
    const deleted = (await deletePage(E, key)) && await until(async () => !host.store.pages[key], 5000)
    if (!(await createPage(E, "Temp r86"))) return { ok: false, got: "no Create page again", want: "a page" }
    const again = !!host.store.pages[key]
    await E.openSection((await E.rows())[0])
    const m2 = mark()
    await E.typeSomewhere(` ${m2}`)
    const saved = await until(async () => has(host.store.pages[key], m2), 12_000)
    await sleep(800)
    const conflict = /another tab or device|changed somewhere else|Pick which/i.test(await E.eval(() => document.body.innerText))
    return { ok: first && deleted && again && saved && !conflict, got: { key, firstSaved: first, deleted, madeAgain: again, secondSaved: saved, conflictSaid: conflict }, want: "the remade page's first edit saved, no conflict" }
  },
  /** R86-5. THE MAIN MENU: a link added and named; saved in the theme settings, drawn in the header; Undo takes it out. */
  async "menu-add-link"(E, host) {
    await E.esc()
    for (let i = 0; i < 3; i++) {
      await E.list()
      await E.eval((i) => {
        /* The sidebar's page selector (a computer), else the page switcher (a phone). */
        const sel = [...document.querySelectorAll("button")].find((b) => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().left < 420 && /^Pages$/.test((b.textContent ?? "").trim()))
        if (sel && i === 0) { sel.click(); return }
        const s = [...document.querySelectorAll("[data-page-switcher]")].find((e) => e.getBoundingClientRect().height > 0); if (s) { s.click(); return } const t = [...document.querySelectorAll("[role=tab]")].find((e) => /Pages/.test(e.textContent ?? "")); t?.click()
      }, i)
      await sleep(600)
      const ok = await E.eval(() => { const b = [...document.querySelectorAll("[data-open-navigation]")].find((x) => x.getBoundingClientRect().height > 0); b?.click(); return !!b })
      if (ok && await E.page.waitForSelector("[data-menu-row]", { timeout: 2500 }).then(() => true, () => false)) break
      await E.esc()
    }
    const rows = await E.eval(() => [...document.querySelectorAll("[data-menu-row]")].map((e) => e.getAttribute("data-menu-row")))
    if (!rows.length) return { ok: false, got: { menus: "none", buttons: await E.eval(() => [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().left < 420).map((b) => (b.textContent ?? "").trim().slice(0, 24)).filter(Boolean).slice(0, 40)) }, want: "the menus" }
    await E.eval(() => document.querySelector("[data-menu-row]")?.click())
    await sleep(500)
    const added = await E.eval(() => { const b = document.querySelector("[data-link-add='top']"); b?.scrollIntoView({ block: "center" }); b?.click(); return !!b })
    await sleep(700)
    const m = mark()
    const field = await E.page.evaluateHandle(() => [...document.querySelectorAll("[data-link-panel] input")].find((e) => e.getBoundingClientRect().height > 0 && /link/i.test(e.value)) ?? null)
    const el = field.asElement()
    if (!el) return { ok: false, got: { rows, added, field: false }, want: "the new link's label field" }
    await el.evaluate((e) => { e.focus(); e.select() })
    await E.page.keyboard.type(`Go ${m}`, { delay: 8 })
    const saved = await until(async () => has(host.store.settings.draft_settings, m), 12_000)
    const drawn = await until(async () => (await E.frameText()).includes(m), 8000)
    await E.eval(() => document.activeElement?.blur?.())
    await undoPress(E)
    await sleep(600)
    await undoPress(E)
    await sleep(2500)
    const goneSaved = !has(host.store.settings.draft_settings, m)
    const goneDrawn = !(await E.frameText()).includes(m)
    return { ok: saved && drawn && goneSaved && goneDrawn, got: { rows, saved, drawn, goneSaved, goneDrawn }, want: "saved and in the header, gone again after Undo" }
  },
  /** R86-3. Publish pressed while a slow save is on its way: what goes live has the edit. */
  async "publish-during-slow-save"(E, host) {
    await E.openSection((await E.rows())[0])
    await E.chaos(`return m === "PUT" && /\\/sections$/.test(u) ? { delay: 4000 } : null`)
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    await sleep(2200)
    const label = await E.label()
    const pressed = await pressPublish(E)
    const live = await until(async () => host.store.status === "published", 25_000)
    const published = live && has(host.store.pages.home.sections, m)
    await E.chaos(null)
    await sleep(1500)
    const said = await E.eval(() => document.body.innerText.match(/Your website is live|Changes saved and published|Couldn't[^\n]*/i)?.[0] ?? null)
    return { ok: pressed && live && published, got: { labelAtPress: label, live, editLive: published, said }, want: "live with the edit that was saving" }
  },
  /** R86-4. An edit made while Publish is on its way: kept, saved, and the button says there is more to publish. */
  async "edit-while-publishing"(E, host) {
    await E.openSection((await E.rows())[0])
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    await until(async () => has(host.store.pages.home, m), 15_000)
    await E.chaos(`return m === "POST" && /\\/publish/.test(u) ? { delay: 3500 } : null`)
    await pressPublish(E)
    await sleep(600)
    await E.openSection((await E.rows())[0])
    const m2 = mark()
    const typed = await E.typeSomewhere(` ${m2}`)
    const live = await until(async () => host.store.status === "published", 20_000)
    await E.chaos(null)
    const draftHas = await until(async () => has(host.store.pages.home.draft_sections, m2) || has(host.store.pages.home, m2), 15_000)
    await sleep(1500)
    const liveHasFirst = has(host.store.pages.home.sections, m)
    const label = await E.label()
    const shown = (await E.frameText()).includes(m2)
    return { ok: !!typed && live && liveHasFirst && draftHas && shown && label === "Publish", got: { typed: !!typed, live, liveHasFirst, secondSaved: draftHas, secondShown: shown, label }, want: "the second edit kept and saved, and Publish offered for it" }
  },
  /**
   * R86-1. A PAGE IS MADE, THEN UNDO. The history of the page left behind must not be played onto the
   * new page (and saved there): Undo right after Create page does nothing to it.
   */
  async "create-page-undo"(E, host) {
    const homeIds = draftOf(host.store.pages.home).map((s) => s.id)
    await E.openSection((await E.rows())[0])
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    await until(async () => has(host.store.pages.home, m), 15_000)
    await sleep(800)
    const had = Object.keys(host.store.pages)
    const made = await createPage(E, "Notes r86")
    const key = Object.keys(host.store.pages).find((k) => !had.includes(k))
    if (!made || !key) return { ok: false, got: { made, pages: Object.keys(host.store.pages) }, want: "a page made" }
    const fresh = draftOf(host.store.pages[key]).map((s) => s.id)
    const undid = await undoPress(E)
    await sleep(3500)
    const after = draftOf(host.store.pages[key]).map((s) => s.id)
    const homeOnly = homeIds.filter((id) => !fresh.includes(id))
    const leaked = after.filter((id) => homeOnly.includes(id))
    const homeKept = has(host.store.pages.home, m)
    return { ok: leaked.length === 0 && after.join() === fresh.join() && homeKept, got: { key, undoEnabled: undid, freshSections: fresh.length, afterUndo: after.length, homeSectionsOnNewPage: leaked.length, homeKept }, want: "the new page keeps its own sections after Undo; Home's are not written onto it" }
  },
  /**
   * R86-2. EDIT HOME, MAKE A PAGE, GO BACK HOME: the edit is there (Home was opened before, so a copy of it
   * from that time is held for ten minutes).
   */
  async "create-page-back-home"(E, host) {
    const other = Object.keys(host.store.pages).find((k) => /^(product|collection|page)/.test(k)) ?? Object.keys(host.store.pages).find((k) => k !== "home")
    if (!(await goPage(E, other))) return { skip: `no ${other} row` }
    if (!(await goPage(E, "home"))) return { ok: false, got: "no way back home", want: "home" }
    await E.openSection((await E.rows())[0])
    const m = mark()
    if (!(await E.typeSomewhere(` ${m}`))) return { skip: "no text field" }
    const saved = await until(async () => has(host.store.pages.home, m), 15_000)
    await sleep(800)
    const made = await createPage(E, "Shipping r86")
    if (!made) return { ok: false, got: { made }, want: "a page made" }
    const back = await goPage(E, "home")
    await sleep(1500)
    const shown = (await E.frameText()).includes(m)
    /* One more letter: what is written now is what the editor holds. */
    const m2 = mark()
    await E.openSection((await E.rows())[0])
    await E.typeSomewhere(` ${m2}`)
    await until(async () => has(host.store.pages.home, m2), 10_000)
    await sleep(1500)
    const keptAfter = has(host.store.pages.home, m)
    const conflict = /another tab or device|changed somewhere else/i.test(await E.eval(() => document.body.innerText))
    return { ok: saved && back && shown && keptAfter && !conflict, got: { other, saved, back, editShown: shown, editStillSavedAfterNextEdit: keptAfter, conflictSaid: conflict }, want: "Home shows the edit made before the page was created, and the next save keeps it" }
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
