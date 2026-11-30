#!/usr/bin/env node
/**
 * ===========================================================================
 *  ROUND 73: THE EXPORT'S SCRIPT-DRIVEN ADDS, IN CHROMIUM
 * ===========================================================================
 *   node scripts/check-storelib-wiring-r73.mjs [out dir]
 *
 * Clothing's home page with Bundle builder and Custom content (Product and
 * Bundle), drawn by answer() from this checkout
 * (scripts/check-storelib-wiring-r73-sites.ts), Storelib's analytics tracker
 * in the page as the live route puts it there. The cart's answers are the
 * store's own (answer() for a cart that starts empty), played in the page.
 * For each button, measured: the ids the page posts to /cart/add.js, the
 * status the store answers, the words the buyer is shown, and whether
 * Analytics got its add to cart (/api/track-event, buy_click).
 *
 * BEFORE=1 serves materia-blocks.js as round 72 shipped it (git HEAD~ of
 * this file, or the path in BEFORE_FILE) for the before numbers.
 */
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import os from "node:os"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const root = process.cwd()
const OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "wiring-r73-")))
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const work = fs.mkdtempSync(path.join(root, ".wb-probe", "wiring73-"))
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "scripts/check-storelib-wiring-r73-sites.ts"), "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${path.join(work, "sites.mjs")}`], { cwd: root })
const { startSite } = await import(path.join(work, "sites.mjs"))
const before = process.env.BEFORE === "1"
  ? (process.env.BEFORE_FILE ? fs.readFileSync(process.env.BEFORE_FILE, "utf8") : execFileSync("git", ["show", "234470dbc:theme-packages/materia/base/assets/materia-blocks.js"], { cwd: root, encoding: "utf8" }))
  : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 500)}`}`) }

const site = await startSite()
const browser = await chromium.launch()
const results = {}
try {
  for (const which of ["bundle", "product", "set"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
    /* The tracker stays quiet for a robot; this one is the visitor. */
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }))
    const errors = []
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
    const adds = []
    const events = []
    if (before) await page.route(/materia-blocks\.js/, (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: before }))
    await page.route(/\/cart\/add(\.js)?(\?|$)/, async (route) => {
      if (route.request().method() !== "POST") return route.continue()
      const body = route.request().postData() ?? ""
      let parsed = null
      try { parsed = JSON.parse(body) } catch { parsed = Object.fromEntries(new URLSearchParams(body).entries()) }
      const ans = await site.add(parsed)
      adds.push({ ids: (parsed?.items ?? []).map((x) => x.id), status: ans.status })
      await route.fulfill({ status: ans.status, contentType: ans.type || "application/json", body: ans.body })
    })
    await page.route(/\/api\/track-(event|view)/, async (route) => {
      try { events.push(JSON.parse(route.request().postData() ?? "{}")) } catch { events.push({}) }
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    })
    await page.goto(`${site.base}/`, { waitUntil: "networkidle", timeout: 60000 })
    await sleep(800)
    const button = which === "bundle"
      ? page.locator("#shopify-section-bundle mt-buy [data-buy]").first()
      : which === "product"
        ? page.locator("#shopify-section-cc mt-buy:not([data-items]) [data-buy]").first()
        : page.locator("#shopify-section-cc mt-buy[data-items] [data-buy]").first()
    const found = await button.count()
    if (found) {
      await button.scrollIntoViewIfNeeded()
      await sleep(300)
      await button.click({ timeout: 5000 }).catch(() => {})
      await sleep(1800)
    }
    const said = await page.evaluate((w) => {
      const sel = w === "bundle" ? "#shopify-section-bundle [data-buy-msg]" : w === "product" ? "#shopify-section-cc mt-buy:not([data-items]) [data-buy-msg]" : "#shopify-section-cc mt-buy[data-items] [data-buy-msg]"
      return (document.querySelector(sel)?.textContent ?? "").trim()
    }, which)
    const drawer = await page.evaluate(() => document.documentElement.classList.contains("open-minicart") || !!document.querySelector("cart-drawer[open], .drawer.active, #minicart_wrapper.active, cart-notification.active"))
    if (which === "bundle") await page.screenshot({ path: path.join(OUT, `bundle${before ? "-before" : ""}.png`), clip: await page.locator("#shopify-section-bundle").boundingBox().then((b) => b ? { x: 0, y: Math.max(0, b.y), width: 1280, height: Math.min(900, b.height) } : undefined).catch(() => undefined) }).catch(() => {})
    const clicks = events.filter((e) => e.eventType === "buy_click")
    results[which] = { found, adds, said, drawer, buyClicks: clicks.length, errors }
    console.log(`\n${which}${before ? " (before)" : ""}\n`)
    check("the button is on the page", found > 0)
    check(`it posts Storelib variant ids (${JSON.stringify(adds[0]?.ids ?? [])})`, adds.length === 1 && adds[0].ids.length > 0 && adds[0].ids.every((id) => typeof id === "string" && site.variants.flat().includes(id)), adds)
    check(`the store adds them (status ${adds[0]?.status ?? "none"})`, adds[0]?.status === 200, adds)
    check(`the buyer is told nothing went wrong (said: "${said}")`, said === "")
    check("Analytics gets one add to cart for the store", clicks.length === 1 && clicks[0].creatorId === "aaaaaaaa-0000-4000-8000-0000000000c1", events.map((e) => e.eventType ?? "view"))
    check("no script error", errors.length === 0, errors)
    await page.close()
  }
} finally {
  await browser.close()
  site.close()
  fs.rmSync(work, { recursive: true, force: true })
}
fs.writeFileSync(path.join(OUT, `results${before ? "-before" : ""}.json`), JSON.stringify(results, null, 2))
console.log(`\n${failed ? `${failed} failed` : "all passed"} (screens and numbers in ${OUT})`)
process.exit(failed ? 1 : 0)
