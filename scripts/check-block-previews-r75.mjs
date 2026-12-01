/**
 * ===========================================================================
 *  ADD BLOCK'S PREVIEWS, MEASURED BLOCK BY BLOCK (round 75)
 * ===========================================================================
 * The owner: "why do some block previews have so much width, unusual width,
 * bad, not representing the real preview. Fully fix across all templates,
 * all themes and all things." Delivery & warranty pills were a 28px strip
 * with 6px text in a big empty card; Sale countdown an orange bar with 5px
 * text.
 *
 * The real editor (scripts/render-editor-probe.tsx through
 * scripts/editor-probe-harness.mjs) on a real Materia template, as
 * scripts/check-editor-page-switch-r74.mjs opens it. For each page, every
 * section with an Add block row is opened, and the pointer rests on every
 * row of its picker in turn. For each block shown:
 *
 *   native   the width the block is laid out at (the crop window, unscaled)
 *   scale    the scale the crop is drawn at
 *   text     the smallest text on screen, px (its font size times the
 *            scale), for text of three letters or more
 *   empty    how much of the white card is not the block, 0 to 1
 *
 * THE BAR: text at least 10px on screen, or at 80% of its size or more where
 * the theme itself draws it under 10px (a countdown's 9.8px labels), and the
 * card at most 60% empty, for
 * every block that draws something (an icon or "Nothing to show yet" is not
 * a drawing and is listed apart).
 *
 * MEASURED at 1440 by 900 (canvas 1134 wide, Materia's info column 396),
 * before this round's fix, then after, blocks that draw something:
 *
 *   clothing  271 drawn   smallest text median 9 -> 13px, p10 4.3 -> 5.2
 *                         card empty median 0.75 -> 0.22, p90 0.92 -> 0.40
 *                         scale median 0.73 -> 1; missing the bar 252 -> 68
 *   fitness   160 drawn   text p10 4.7 -> 10.3; empty median 0.80 -> 0.27;
 *                         missing the bar 142 -> 21
 *   ebooks    167 drawn   text p10 4.7 -> 5.5; empty median 0.77 -> 0.27;
 *                         missing the bar 149 -> 26
 *
 * What is left is genuinely wide: a header's mega menu panels and menu
 * blocks (1134, the page's width; Materia also offers them in its
 * slideshow and banner sections), a testimonial slider whose track runs
 * past its column (712 to 889), a home section's full width rows (736 to
 * 1067); or genuinely tiny: a 51px country picker.
 *
 *   node scripts/check-block-previews-r75.mjs
 *   TEMPLATE=materia/fitness PAGES=product node scripts/check-block-previews-r75.mjs
 *   SHOTS=<dir> NAMES=pills,countdown   (screenshots of the cards whose choice matches)
 *   JSON=<file>                         (every row, for a before and after)
 *   EXPECT=1                            (fails when a block misses the bar)
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"

const root = process.cwd()
const TEMPLATE = process.env.TEMPLATE ?? "materia/clothing"
const PAGES = (process.env.PAGES ?? "product,home,collection").split(",")
const ONLY_SECTIONS = process.env.SECTIONS ? new Set(process.env.SECTIONS.split(",")) : null
const SHOTS = process.env.SHOTS ?? ""
const NAMES = (process.env.NAMES ?? "").split(",").filter(Boolean)
const WIDTH = Number(process.env.W ?? 1440)
const HEIGHT = Number(process.env.H ?? 900)
const BAR = { text: 10, scale: 0.8, empty: 0.6 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const dumper = join(root, "scripts/.r75-template-compat.mjs")
execFileSync(process.execPath, [join(root, "node_modules/esbuild/bin/esbuild"), join(root, "scripts/r68-template-compat.ts"), "--bundle", "--platform=node", "--format=esm", `--outfile=${dumper}`, `--alias:@=${root}`, "--log-level=error", "--packages=external"], { stdio: "inherit" })
let theme
try { theme = await (await import(dumper)).load(TEMPLATE) } finally { rmSync(dumper, { force: true }) }
const { bundle, css } = await import("./editor-probe-harness.mjs")

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1")
  if (url.pathname === "/") {
    const slim = { settings: theme.settings, pages: theme.pages, sources: {}, files: {} }
    res.writeHead(200, { "Content-Type": "text/html" })
    res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(slim).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";window.PROBE_API_DELAY_MS=0;window.PROBE_KEEP_SAVES=true</script><script src="/editor-probe.js"></script></body></html>`)
    return
  }
  if (url.pathname === "/editor-probe.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" })
    res.end(readFileSync(bundle))
    return
  }
  if (url.pathname === "/r68-files") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(theme.filesAnswer(url.search)))
    return
  }
  const asset = url.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
  if (asset) {
    const text = theme.assets[`shopify/assets/${decodeURIComponent(asset[1])}`]
    if (text === undefined) { res.writeHead(404, { "Access-Control-Allow-Origin": "*" }); res.end(); return }
    const name = asset[1]
    res.writeHead(200, { "Content-Type": name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : "text/plain", "Access-Control-Allow-Origin": "*" })
    res.end(text)
    return
  }
  res.writeHead(404)
  res.end()
})
await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
const base = `http://127.0.0.1:${server.address().port}`

/* Runs in the editor's window: what the preview card shows now. */
const MEASURE = () => {
  const pane = document.querySelector("[data-block-preview]")
  if (!pane) return null
  const frame = pane.querySelector("iframe[data-bp-frame]")
  const stage = frame ?? pane.querySelector("[data-bp-stage]")
  if (!stage) return null
  const doc = frame ? frame.contentDocument : document
  const view = doc.defaultView
  const scale = Number(stage.getAttribute("data-bp-scale") || 0)
  const win = (stage.getAttribute("data-bp-window") || "0 0 0 0").split(" ").map(Number)
  const target = doc.querySelector('[data-block-id="block-picker-preview"]')
  const pr = pane.getBoundingClientRect()
  const clip = pane.querySelector("[data-bp-clip]").getBoundingClientRect()
  const icon = !!pane.querySelector("[data-preview-icon]")
  const nothing = !!pane.querySelector("[data-preview-empty]")
  const sizes = []
  if (target) {
    const walker = doc.createTreeWalker(target, NodeFilter.SHOW_TEXT)
    const range = doc.createRange()
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? "").trim()
      if (text.replace(/[^\p{L}\p{N}]/gu, "").length < 3) continue
      const el = n.parentElement
      /* Words drawn inside an icon (a card brand's name in its logo) are artwork, not text to read. */
      if (el.closest("svg")) continue
      const cs = view.getComputedStyle(el)
      if (cs.visibility === "hidden" || cs.display === "none") continue
      range.selectNodeContents(n)
      const r = range.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      /* Inside the crop (on screen) only. */
      const fr = frame ? frame.getBoundingClientRect() : null
      const sx = fr ? fr.left + r.left * scale : r.left, sy = fr ? fr.top + r.top * scale : r.top
      const sw = fr ? r.width * scale : r.width, sh = fr ? r.height * scale : r.height
      if (sx + sw <= clip.left || sx >= clip.right || sy + sh <= clip.top || sy >= clip.bottom) continue
      let op = 1
      for (let e = el; e && e !== target.parentElement; e = e.parentElement) op *= Number(view.getComputedStyle(e).opacity)
      if (op < 0.05) continue
      sizes.push(parseFloat(cs.fontSize) * scale)
    }
  }
  sizes.sort((a, b) => a - b)
  const area = Math.max(1, pr.width * pr.height)
  return {
    showing: stage.getAttribute("data-bp-showing"),
    scale,
    native: Math.round(win[2]),
    nativeH: Math.round(win[3]),
    stageW: Math.round(frame ? frame.offsetWidth : stage.offsetWidth),
    card: `${Math.round(pr.width)}x${Math.round(pr.height)}`,
    shown: `${Math.round(clip.width)}x${Math.round(clip.height)}`,
    empty: icon || nothing ? null : Math.round((1 - (clip.width * clip.height) / area) * 100) / 100,
    text: sizes.length ? Math.round(sizes[0] * 10) / 10 : null,
    icon,
    nothing,
  }
}

const rows = []
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
try {
  const page = await browser.newPage()
  await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 })
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ } })
  page.on("pageerror", (e) => { if (process.env.DEBUG) console.log("  editor error:", String(e.message).slice(0, 200)) })
  await page.goto(base, { waitUntil: "domcontentloaded" })
  await page.waitForFunction(() => !document.querySelector(".wb-loading-line") && !!document.querySelector("iframe[data-compat-frame='front']"), { timeout: 180_000, polling: 200 })
  await sleep(800)
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })

  let onPage = ""
  for (const key of PAGES) {
    if (key !== onPage) {
      onPage = key
      await page.click("[data-page-switcher]")
      await sleep(300)
      await page.evaluate(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
      await sleep(200)
      if (process.env.DEBUG) console.log(`  page rows: ${await page.$$eval("[data-page-row]", (x) => x.map((e) => e.getAttribute("data-page-row")).join(","))}`)
      await page.evaluate((key) => document.querySelector(`[data-page-row="${key}"]`)?.click(), key)
      await page.waitForFunction(() => !document.querySelector(".wb-loading-line"), { timeout: 60_000, polling: 200 })
      await sleep(1500)
      const named = await page.$eval("[data-page-switcher]", (e) => (e.textContent ?? "").trim()).catch(() => "?")
      console.log(`  (page ${key}: the bar says ${named})`)
    }
    /* The rest of the theme's sections (their schemas, so their blocks) arrive after the page is up. */
    await sleep(Number(process.env.SETTLE_MS ?? 6000))
    const sectionIds = await page.$$eval("[data-section-expand]", (x) => x.map((e) => e.getAttribute("data-section-expand")))
    for (const id of sectionIds) {
      if (ONLY_SECTIONS && !ONLY_SECTIONS.has(id)) continue
      await page.evaluate((id) => { if (document.querySelector(`[data-section-blocks="${id}"]`)) return; const el = document.querySelector(`[data-section-expand="${id}"]`); el?.scrollIntoView({ block: "center" }); el?.click() }, id)
      await page.waitForFunction((id) => [...document.querySelectorAll(`[data-section-blocks="${id}"] [data-add-block]`)].some((e) => e.getBoundingClientRect().width > 0), { timeout: 4000, polling: 100 }, id).catch(() => {})
      await sleep(300)
      const has = await page.evaluate((id) => {
        for (const e of document.querySelectorAll("[data-r75-add]")) e.removeAttribute("data-r75-add")
        const all = [...document.querySelectorAll(`[data-section-blocks="${id}"] [data-add-block]`)].filter((e) => e.getBoundingClientRect().width > 0)
        /* The section's own level (depth 0), not a nested block's. */
        const el = all.find((e) => e.getAttribute("data-tree-add-block") === "0") ?? all[all.length - 1]
        el?.scrollIntoView({ block: "center" })
        el?.setAttribute("data-r75-add", "")
        return !!el
      }, id)
      if (process.env.DEBUG) console.log(`  ${key}/${id}: add row ${has}`, await page.evaluate((id) => [...document.querySelectorAll(`[data-section-blocks="${id}"] [data-add-block]`)].map((e) => e.getAttribute("data-tree-add-block") + ":" + Math.round(e.getBoundingClientRect().width)).join(","), id))
      if (process.env.DEBUG) await page.screenshot({ path: join(process.env.DEBUG, `side-${id}.png`) })
      if (!has) continue
      await sleep(200)
      await page.click("[data-r75-add]")
      const up = await page.waitForSelector("[data-block-picker-list] [role='option']", { timeout: 15_000 }).catch(() => null)
      if (!up) { console.log(`  ${key}/${id}: no picker`); continue }
      /* The list is filled in over a few frames: read once it has stopped growing. */
      for (let n = -1, i = 0; i < 30; i++) {
        const now = await page.$$eval("[data-block-picker-list] [role='option']", (x) => x.length)
        if (now === n) break
        n = now
        await sleep(300)
      }
      if (process.env.DEBUG) await page.screenshot({ path: join(process.env.DEBUG, `picker-${id}.png`) })
      /* Let the opening settle: a row hovered in its first moments can be drawn over by the opening's own first preview. */
      await sleep(1200)
      const choices = await page.$$eval("[data-block-picker-list] [role='option']", (x) => x.map((r) => [r.getAttribute("data-block-choice"), r.getAttribute("data-preset") ?? "", (r.textContent ?? "").trim().slice(0, 40)]))
      for (const [type, preset, label] of choices) {
        const sel = `[data-block-picker-list] [role='option'][data-block-choice="${type}"]${preset ? `[data-preset="${preset.replace(/"/g, '\\"')}"]` : ""}`
        const row = await page.$(sel)
        if (!row) { if (process.env.DEBUG) console.log(`  no row ${sel}`); continue }
        await row.evaluate((r) => r.scrollIntoView({ block: "nearest" }))
        await row.hover()
        const want = `${type}:${preset}`
        await page.waitForFunction((want) => {
          const pane = document.querySelector("[data-block-preview]")
          const s = pane?.querySelector("[data-bp-showing]")
          return pane?.getAttribute("data-showing") === want && (!s || s.getAttribute("data-bp-showing") === want || !!pane.querySelector("[data-preview-icon]"))
        }, { timeout: 5000, polling: 50 }, want).catch(() => {})
        await sleep(250)
        const m = await page.evaluate(MEASURE)
        if (!m) { if (process.env.DEBUG) console.log(`  no preview for ${want}`); continue }
        const row2 = { page: key, section: id, type, preset, label, ...m }
        rows.push(row2)
        console.log(`  ${key}/${id} ${label.padEnd(30)} native ${String(m.native).padStart(5)} stage ${String(m.stageW).padStart(5)} scale ${m.scale.toFixed(2)} text ${m.text ?? "-"} empty ${m.empty ?? (m.icon ? "icon" : "nothing")} card ${m.card} shown ${m.shown}`)
        if (SHOTS && NAMES.some((n) => new RegExp(n, "i").test(`${type} ${preset} ${label}`))) {
          /* The page's own shot, clipped: an element's shot scrolls it into view, and a scroll puts the picker away. */
          const clip = await page.evaluate(() => { const r = document.querySelector("[data-block-picker-canvas]")?.getBoundingClientRect(); return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null })
          if (clip) await page.screenshot({ clip, captureBeyondViewport: false, path: join(SHOTS, `${(process.env.TAG ?? "shot")}-${id.replace(/[^\w-]/g, "_")}-${type.replace(/[^\w-]/g, "_")}${preset ? "-" + preset.replace(/[^\w-]/g, "_") : ""}.png`) })
        }
      }
      /* Put away, and seen gone, before the next section's opens. */
      await page.focus("[data-block-picker-search]").catch(() => {})
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => ![...document.querySelectorAll("[data-block-picker-list]")].some((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== "hidden"), { timeout: 3000, polling: 100 }).catch(() => console.log("  (picker still up)"))
      await sleep(300)
    }
  }
} finally {
  await browser.close()
  server.close()
}

const drawn = rows.filter((r) => r.empty !== null)
const small = (r) => r.text !== null && r.text < BAR.text
const miss = drawn.filter((r) => (small(r) && r.scale < BAR.scale) || r.empty > BAR.empty)
const ownSize = drawn.filter((r) => small(r) && r.scale >= BAR.scale)
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null }
const texts = drawn.map((r) => r.text).filter((x) => x !== null)
const empties = drawn.map((r) => r.empty)
console.log(`\n${TEMPLATE}: ${rows.length} previews, ${drawn.length} drawn, ${rows.length - drawn.length} icon or nothing`)
console.log(`  smallest text on screen: min ${q(texts, 0)} p10 ${q(texts, 0.1)} median ${q(texts, 0.5)}`)
console.log(`  card empty:              median ${q(empties, 0.5)} p90 ${q(empties, 0.9)} max ${q(empties, 1)}`)
console.log(`  scale:                   min ${q(drawn.map((r) => r.scale), 0)} median ${q(drawn.map((r) => r.scale), 0.5)}`)
console.log(`  text under ${BAR.text}px on screen: ${drawn.filter(small).length}, of which drawn at ${BAR.scale * 100}% of their size or more (the theme's own small text): ${ownSize.length}`)
console.log(`  missing the bar (text >= ${BAR.text}px or at ${BAR.scale * 100}% of its size, empty <= ${BAR.empty * 100}%): ${miss.length}`)
for (const r of miss.sort((a, b) => (a.text ?? 99) - (b.text ?? 99)).slice(0, 30)) console.log(`    ${r.page}/${r.section} ${r.label}: text ${r.text} empty ${r.empty} native ${r.native} scale ${r.scale.toFixed(2)}`)
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(rows, null, 1))
if (process.env.EXPECT === "1" && miss.length) process.exit(1)
