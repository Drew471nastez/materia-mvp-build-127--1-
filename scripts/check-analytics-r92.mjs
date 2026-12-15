/**
 * ===========================================================================
 *  ROUND 92, MEASURED: SMALL FUNNELS, SMALL CHANGES, SEND ANALYTICS OPENING
 * ===========================================================================
 * FUNNEL (scripts/render-analytics-r92.tsx, the real AnalyticsReports over
 * the real report rules) at 390 and 1280 wide:
 *   one visitor    each step's share sits under its own step's name (not on
 *                  the line between two), grey; no step marked as the drop;
 *                  the line under it says there are too few visitors
 *   200 visitors   the biggest drop is marked and named
 *   systems        iOS 1 against 6 the week before: -83% written in grey
 *
 * SEND ANALYTICS (scripts/render-send-analytics.tsx, the real button and
 * dialog) with /api/analytics/destinations answering after 400ms:
 *   the page loads and nobody points at the button; it is pressed later by
 *   a script (no hover, no focus first). Every frame from the press is read:
 *   how many show a grey bar where a tool's status goes, and whether any
 *   tool's line changes words after the first frame. Then closed and opened
 *   again: the same, from what the tab already knows.
 *
 *   node scripts/check-analytics-r92.mjs
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { appCss } from "./probe-css.mjs"

const root = process.cwd()
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
const css = await appCss(root)
const out = mkdtempSync(join(tmpdir(), "storelib-r92-"))
const shots = process.env.SHOTS_DIR || join(out, "shots")
mkdirSync(shots, { recursive: true })
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const { build } = await import("esbuild")
async function bundle(entry, name) {
  await build({
    entryPoints: [join(root, entry)],
    bundle: true, format: "iife", jsx: "automatic", logLevel: "error",
    outfile: join(out, name),
    define: { "process.env.NODE_ENV": '"production"' },
    banner: { js: "var process={env:{NODE_ENV:'production'}};globalThis.process=process;" },
    loader: { ".css": "empty" },
    plugins: [{ name: "alias", setup(b) { b.onResolve({ filter: /^@\// }, async (a) => b.resolve("./" + a.path.slice(2), { resolveDir: root, kind: a.kind })) } }],
    nodePaths: [join(root, "node_modules")],
  })
  const js = readFileSync(join(out, name), "utf8")
  return `<!doctype html><html class="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#f8f9fa}</style></head><body><div id="app"></div><script>localStorage.setItem("storelib_timezone","Europe/Bucharest")</script><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`
}
const reportsHtml = await bundle("scripts/render-analytics-r92.tsx", "reports.js")
const sendHtml = await bundle("scripts/render-send-analytics.tsx", "send.js")

const ORIGIN = "https://storelib.com"
const none = (p) => ({ provider: p, connected: false, label: null, hint: null, testEventCode: null, lastSentAt: null, lastEvent: null, waiting: 0, errors: [], log: [] })
const ANSWER = { ready: true, canEdit: true, destinations: [none("ga4"), none("meta"), none("posthog"), none("webhook")] }

const browser = await puppeteer.launch({ executablePath: CHROMIUM, protocolTimeout: 240000, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] })

async function page(vp, html, path, onApi) {
  const ctx = await browser.createBrowserContext()
  const p = await ctx.newPage()
  await p.emulateTimezone("Europe/Bucharest")
  await p.setViewport(vp)
  const errors = []
  p.on("pageerror", (e) => errors.push(String(e?.message || e).slice(0, 300)))
  await p.setRequestInterception(true)
  p.on("request", async (r) => {
    const u = r.url()
    if (u.startsWith(ORIGIN) && r.resourceType() === "document") return r.respond({ status: 200, contentType: "text/html", body: html })
    if (onApi && u.startsWith(ORIGIN + "/api/")) return onApi(r)
    if (u.startsWith("data:") || u.startsWith("blob:")) return r.continue()
    return r.respond({ status: 404, body: "" })
  })
  await p.goto(`${ORIGIN}${path}`, { waitUntil: "load" })
  return { p, ctx, errors }
}

const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1280, height: 900 }

/* ── the funnel and the systems card ───────────────────────────────────── */

for (const [name, vp] of [["phone 390", PHONE], ["desktop 1280", DESK]]) {
  console.log(`\nfunnel, one visitor, ${name}`)
  const { p, ctx, errors } = await page(vp, reportsHtml, "/app/analytics?visitors=1")
  await p.waitForSelector("[data-funnel]", { timeout: 20000 })
  await sleep(700)
  const one = await p.evaluate(() => {
    const card = document.querySelector("section[data-card=funnel]")
    const steps = [...card.querySelectorAll("[data-step]")].map((li) => {
      const b = li.getBoundingClientRect()
      const rate = li.querySelector("[data-step-rate]")
      const text = rate?.textContent ?? ""
      /* Where the words themselves are, not their box: a Range around the text. */
      let centre = null
      if (rate && text) {
        const range = document.createRange()
        range.selectNodeContents(rate)
        const t = range.getBoundingClientRect()
        centre = Math.round(t.left + t.width / 2)
      }
      return { key: li.dataset.step, value: li.querySelector("span")?.textContent, left: Math.round(b.left), right: Math.round(b.right), rate: text, centre, color: rate ? getComputedStyle(rate).color : null }
    })
    return { steps, drop: card.querySelector("[data-drop]")?.dataset.step ?? null, note: card.querySelector("[data-funnel-note]")?.textContent ?? "", figure: card.querySelector("[data-funnel-converted]")?.textContent }
  })
  console.log(`   ${one.steps.map((s) => `${s.key} ${s.value}${s.rate ? ` [${s.rate} at ${s.centre}, column ${s.left}..${s.right}]` : ""}`).join(" | ")}`)
  expect(one.steps.map((s) => s.value).join() === "1,0,0,0,0", "Visitors 1, then 0 at every step", one.steps.map((s) => s.value))
  const product = one.steps.find((s) => s.key === "product")
  expect(!!product && product.rate === "0%" && product.centre !== null && product.centre > product.left + 2 && product.centre < product.right - 2, "the Product step's 0% is under the Product column, not between Visitors and Product", product)
  expect(!one.steps.find((s) => s.key === "visitors")?.rate, "nothing under Visitors")
  expect(one.steps.every((s) => !s.color || s.color !== "rgb(180, 35, 24)"), "no share in red", one.steps.map((s) => s.color))
  expect(one.drop === null, "no step marked as the biggest drop", one.drop)
  expect(one.note === "Too few visitors yet to name a drop", "the line under it says so", one.note)
  const os = await p.evaluate(() => [...document.querySelectorAll("section[data-card=os] [data-row-key]")].map((r) => { const c = r.querySelector("[data-row-change]"); return { key: r.dataset.rowKey, change: c?.textContent ?? null, tone: c?.dataset.rowChange ?? null, color: c ? getComputedStyle(c).color : null, title: c?.getAttribute("title") ?? null } }))
  const ios = os.find((o) => o.key === "iOS" || o.key === "ios")
  expect(!!ios && ios.change === "−83%" && ios.tone === "small" && ios.color !== "rgb(180, 35, 24)" && ios.title === "6 before", "iOS 1 against 6 before: −83%, grey, with the count before it on hover", ios ?? os)
  await p.evaluate(() => document.querySelector("section[data-card=funnel]")?.scrollIntoView({ block: "center" }))
  await sleep(200)
  await p.screenshot({ path: join(shots, `funnel-one-${vp.width}.png`) })
  expect(errors.length === 0, "no page errors", errors)
  await ctx.close()

  console.log(`\nfunnel, 200 visitors, ${name}`)
  const busy = await page(vp, reportsHtml, "/app/analytics?visitors=200")
  await busy.p.waitForSelector("[data-funnel]", { timeout: 20000 })
  await sleep(700)
  const many = await busy.p.evaluate(() => {
    const card = document.querySelector("section[data-card=funnel]")
    const drop = card.querySelector("[data-drop]")
    const rate = drop?.querySelector("[data-step-rate]")
    return { values: [...card.querySelectorAll("[data-step]")].map((li) => li.querySelector("span")?.textContent), drop: drop?.dataset.step ?? null, red: rate ? getComputedStyle(rate).color : null, note: card.querySelector("[data-funnel-note]")?.textContent ?? "" }
  })
  console.log(`   ${many.values.join(", ")}: ${many.note}`)
  expect(many.drop === "product" && many.red === "rgb(180, 35, 24)" && /^Biggest drop: Viewed a product, 60% lost$/.test(many.note), "a real drop is marked in red and named", many)
  await busy.p.evaluate(() => document.querySelector("section[data-card=funnel]")?.scrollIntoView({ block: "center" }))
  await sleep(200)
  await busy.p.screenshot({ path: join(shots, `funnel-busy-${vp.width}.png`) })
  expect(busy.errors.length === 0, "no page errors", busy.errors)
  await busy.ctx.close()
}

/* ── Send analytics, from the press ────────────────────────────────────── */

for (const [name, vp] of [["desktop 1440", { width: 1440, height: 900 }], ["phone 390", PHONE]]) {
  console.log(`\nsend analytics, ${name}, the answer taking 400ms`)
  let asked = 0
  const { p, ctx, errors } = await page(vp, sendHtml, "/app/analytics", async (r) => {
    if (r.url().includes("/api/analytics/destinations")) {
      asked++
      await sleep(400)
      return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify(ANSWER) })
    }
    return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ ready: true, tokens: [] }) })
  })
  /* A person reads the page for a moment, then presses. No pointer comes to the button first. */
  await sleep(2600)
  const before = asked
  const frames = async () =>
    p.evaluate(async () => {
      const out = []
      const t0 = performance.now()
      ;(document.querySelector("[data-analytics-send]")).click()
      while (performance.now() - t0 < 900) {
        await new Promise((r) => requestAnimationFrame(r))
        const rows = [...document.querySelectorAll("[data-destination-row] > button")]
        if (!rows.length) { out.push({ rows: 0 }); continue }
        out.push({ rows: rows.length, pending: document.querySelectorAll("[data-status-pending]").length, lines: rows.map((b) => b.querySelector("span > span:nth-child(2)")?.textContent ?? "").join("|") })
      }
      return out
    })
  const first = await frames()
  const drawn = first.filter((f) => f.rows > 0)
  const pendingFrames = drawn.filter((f) => f.pending > 0).length
  const wordsChanged = drawn.some((f) => f.lines !== drawn[0].lines)
  console.log(`   asked before the press: ${before}; ${drawn.length} frames with the list, ${pendingFrames} with a grey bar; first frame: ${drawn[0]?.lines}`)
  expect(before >= 1, "the page asked once it was idle, before any press", before)
  expect(drawn.length > 0 && pendingFrames === 0, "first open: every tool's status on the first frame, no grey bar", { pendingFrames, frames: drawn.length })
  expect(!wordsChanged && /Not connected/.test(drawn[0]?.lines ?? ""), "no tool's words change after the first frame", drawn[0]?.lines)
  await p.screenshot({ path: join(shots, `send-open-${vp.width}.png`) })
  /* Close, open again. */
  if (vp.width > 600) await p.evaluate(() => [...document.querySelectorAll("[data-send-dialog] button")].find((b) => b.textContent?.trim() === "Done")?.click())
  else await p.keyboard.press("Escape")
  await sleep(900)
  const again = (await frames()).filter((f) => f.rows > 0)
  const againPending = again.filter((f) => f.pending > 0).length
  expect(again.length > 0 && againPending === 0 && again.every((f) => f.lines === again[0].lines), "second open: the same, from what the tab already knows", { againPending, frames: again.length })
  expect(errors.length === 0, "no page errors", errors)
  await ctx.close()
}

/* The other half, said plainly: a press before any answer has come still shows the grey bars, then the words, once. */
{
  console.log("\nsend analytics, pressed 50ms after load (before the answer can be here)")
  const { p, ctx } = await page({ width: 1440, height: 900 }, sendHtml, "/app/analytics", async (r) => {
    await sleep(400)
    return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify(ANSWER) })
  })
  await sleep(50)
  const f = await p.evaluate(async () => {
    const out = []
    const t0 = performance.now()
    ;(document.querySelector("[data-analytics-send]")).click()
    while (performance.now() - t0 < 1200) {
      await new Promise((r) => requestAnimationFrame(r))
      const rows = [...document.querySelectorAll("[data-destination-row] > button")]
      /* offsetHeight: the layout's height, not the dialog's opening zoom. */
      if (rows.length) out.push({ pending: document.querySelectorAll("[data-status-pending]").length, h: document.querySelector("[data-analytics-destinations]")?.offsetHeight ?? 0 })
    }
    return out
  })
  const heights = [...new Set(f.map((x) => x.h))]
  console.log(`   ${f.filter((x) => x.pending).length} of ${f.length} frames with grey bars; list heights seen: ${heights.join(", ")}`)
  expect(heights.length === 1, "the list does not change height when the words replace the bars", heights)
  await ctx.close()
}

await browser.close()
rmSync(join(out, "reports.js"), { force: true })
rmSync(join(out, "send.js"), { force: true })
console.log(`\nshots: ${shots}`)
console.log(broken ? `\n${broken} failed` : "\nall ok")
process.exit(broken ? 1 : 0)
