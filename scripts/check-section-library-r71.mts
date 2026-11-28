/**
 * ===========================================================================
 *  ROUND 71: ADD SECTION ON A TEMPLATE'S WEBSITE, IN CHROMIUM
 * ===========================================================================
 *   npx tsx scripts/check-section-library-r71.mts
 *     SHOTS=<dir>    a screenshot of each library, open on All (deviceScaleFactor 2)
 *     OUT=<file>     the counts as JSON
 *
 * The real editor (scripts/editor-probe-harness.mjs) on three Materia
 * templates converted as an install converts them, Add section opened from
 * the page, every card in the library read by its type:
 *
 *   Running coach   its template named the round 71 way (compat.template)
 *   Lifestyle label its template named by the listing it was added from
 *                   (compat.listing "streetwear"), as a site made before
 *   Sound packs     the control: its own sound pack sections ARE offered
 *
 * Fails when a sound pack, sample pack or XP section, or Discount price, is
 * offered where it does not belong, or Sound packs loses its own.
 * tests/section-library-r71.test.ts is the unit half.
 */
import { createServer } from "node:http"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { readFileSync } from "node:fs"
import puppeteer from "puppeteer-core"
import { bundle, css, CHROMIUM } from "./editor-probe-harness.mjs"
import { importTemplate } from "./theme-templates/site"

const SHOTS = process.env.SHOTS ?? join(tmpdir(), "storelib-section-library-r71")
mkdirSync(SHOTS, { recursive: true })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Case = { label: string; template: string; note: Record<string, string>; mustHave: RegExp; mustNot: RegExp }
const CASES: Case[] = [
  { label: "coach", template: "coach", note: { template: "coach" }, mustHave: /^hero-image1$/, mustNot: /^(soundpacks|samples|xpshop)-|^dynamic-pricing$/ },
  { label: "streetwear", template: "streetwear", note: { listing: "streetwear" }, mustHave: /^boutique-rail$/, mustNot: /^(soundpacks|samples|xpshop)-|^dynamic-pricing$/ },
  { label: "soundpacks", template: "soundpacks", note: { template: "soundpacks" }, mustHave: /^soundpacks-track-table$/, mustNot: /^xpshop-|^dynamic-pricing$/ },
]

async function compatFor(c: Case) {
  const t = await importTemplate(`materia/${c.template}`)
  const settings = t.theme.settings as unknown as { compat: Record<string, unknown> }
  const sources = Object.fromEntries(Object.entries(t.theme.files).filter(([p]) => p.endsWith(".storelib")))
  const files = Object.fromEntries(Object.entries(t.theme.files).filter(([p, v]) => p.startsWith("shopify/") && !v.startsWith("base64:") && !/^shopify\/locales\/(?!.*\.default(\.schema)?\.json$)/.test(p)))
  const pages = Object.fromEntries(t.theme.pages.map((p) => [p.page_key, p.sections]))
  return { compat: { settings: { ...settings, compat: { ...settings.compat, ...c.note } }, pages, sources, files }, assets: t.theme.files }
}

const js = readFileSync(bundle as string)
let current: { compat: unknown; assets: Record<string, string> } = { compat: null, assets: {} }
const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1")
  if (url.pathname === "/editor-probe.js") {
    res.writeHead(200, { "content-type": "text/javascript" })
    return res.end(js)
  }
  const asset = url.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
  if (asset) {
    const name = decodeURIComponent(asset[1])
    const text = current.assets[`shopify/assets/${name}`]
    if (text === undefined) { res.writeHead(404); return res.end() }
    const type = name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : name.endsWith(".svg") ? "image/svg+xml" : "text/plain"
    res.writeHead(200, { "content-type": type, "access-control-allow-origin": "*" })
    return res.end(text.startsWith("base64:") ? Buffer.from(text.slice(7), "base64") : text)
  }
  if (url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/html" })
    return res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(current.compat).replace(/</g, "\\u003c")};</script><script src="/editor-probe.js"></script></body></html>`)
  }
  res.writeHead(404)
  res.end()
})
await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()))
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
const browser = await puppeteer.launch({ executablePath: CHROMIUM as string, args: ["--no-sandbox", "--disable-dev-shm-usage"], protocolTimeout: 600_000 })

let failures = 0
const out: Record<string, unknown> = {}
for (const c of CASES) {
  current = await compatFor(c)
  const p = await browser.newPage()
  await p.evaluateOnNewDocument("window.__name = (f) => f")
  await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 })
  const errors: string[] = []
  p.on("pageerror", (e) => errors.push(String((e as Error)?.message ?? e).slice(0, 160)))
  await p.goto(`${origin}/`, { waitUntil: "domcontentloaded" })
  await sleep(3500)
  let opened = false
  for (let i = 0; i < 80 && !opened; i++) {
    opened = await p.evaluate(() => {
      const add = document.querySelector<HTMLElement>("[data-section-group='template'] [data-add-section]") ?? document.querySelector<HTMLElement>("[data-add-section]")
      if (add) { add.click(); return true }
      const tab = [...document.querySelectorAll<HTMLElement>("button, [role='tab']")].find((b) => (b.textContent ?? "").trim() === "Sections")
      tab?.click()
      return false
    })
    if (!opened) await sleep(250)
  }
  await p.waitForFunction(() => document.querySelectorAll("[data-section-library] [data-library-card]").length > 20, { timeout: 60_000 }).catch(() => {})
  await sleep(1500)
  const types = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-section-library] [data-library-card]")].map((e) => e.getAttribute("data-library-card") ?? ""))].sort())
  const cards = await p.evaluate(() => document.querySelectorAll("[data-section-library] [data-library-card]").length)
  await p.screenshot({ path: join(SHOTS, `library-${c.label}.png`) })
  const wrong = types.filter((t) => c.mustNot.test(t))
  const has = types.some((t) => c.mustHave.test(t))
  const own = types.filter((t) => /^(soundpacks|samples|xpshop|retro|vsl|merch|newleaf|creator|workspace|course2|space|posters|artbooks|notionpage|notionsite|renaissance|podshop|vslfunnel)-/.test(t))
  const ok = types.length > 20 && wrong.length === 0 && has
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${c.label} (${JSON.stringify(c.note)}): ${cards} cards, ${types.length} section types; not allowed here: ${wrong.length ? wrong.join(", ") : "none"}; ${c.mustHave.source} ${has ? "offered" : "MISSING"}; template sections offered: ${own.join(", ") || "none"}${errors.length ? `; page errors: ${errors.slice(0, 3).join(" | ")}` : ""}`)
  out[c.label] = { cards, types: types.length, wrong, has, templateSections: own }
  await p.close()
}
await browser.close()
server.close()
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 2))
console.log(`\nScreenshots in ${SHOTS}`)
process.exit(failures ? 1 : 0)
