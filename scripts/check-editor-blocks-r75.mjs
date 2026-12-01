/**
 * ===========================================================================
 *  BLOCKS ADDED AND SETTINGS CHANGED IN THE REAL EDITOR, MEASURED (round 75)
 * ===========================================================================
 * The owner, on a Materia product page in the editor (Merch, imported): a
 * chevron 500px wide above the Free shipping row, a seal icon 450px under a
 * review card, the variant select and Add to cart out of their row, while
 * the section open in the panel was Coupon Promo Popup. "The blocks new that
 * I add or settings or whatever things are bugging, fully fix."
 *
 * The real editor (scripts/render-editor-probe.tsx through
 * scripts/editor-probe-harness.mjs) on a Materia template, on its product
 * page, as the owner had it:
 *
 *   1. blocks added to Main product through Add block, one after another
 *      (icon rows, a review, a badge, an accordion, whatever the picker
 *      offers that matches BLOCKS)
 *   2. the pop-up opened in the panel (Coupon Promo Popup) and each of its
 *      switches, lists and choices changed to each of its values
 *   3. the same for Main product's own settings
 *
 * After every step the canvas's front document is measured:
 *
 *   icon     an svg drawn from a viewBox of 64 or under, past 64px and past
 *            1.5 times its drawing, that no rule sizes (a lost stylesheet)
 *   css      a stylesheet the page links that no copy of applies
 *   wide     an element past the window's sides that nothing clips
 *   errors   script errors in the canvas
 *
 * INSTALLED=ea1a73306 draws the theme from the files a store installed
 * before round 74 (layout, sections, snippets, blocks, assets at that
 * commit), the copy a store keeps until it updates its theme; the web
 * layer (the bridge, the compat fixes) is this checkout's either way.
 *
 *   node scripts/check-editor-blocks-r75.mjs                 (merch, current files)
 *   INSTALLED=ea1a73306 node scripts/check-editor-blocks-r75.mjs
 *   OUT=<dir>  screenshots of the canvas after each step
 *   EXPECT=1   exits 1 on any offender
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"

const root = process.cwd()
const TEMPLATE = process.env.TEMPLATE ?? "materia/merch"
const OUT = process.env.OUT ?? ""
const INSTALLED = process.env.INSTALLED ?? ""
const BLOCKS = new RegExp(process.env.BLOCKS ?? "infotable|icon|benefit|review|testimonial|badge|trust|collapsible|accordion|faq", "i")
const MAX_BLOCKS = Number(process.env.MAX_BLOCKS ?? 6)
const POPUP = new RegExp(process.env.POPUP ?? "coupon", "i")
const MAX_SETTINGS = Number(process.env.MAX_SETTINGS ?? 40)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const dumper = join(root, `scripts/.r75-template-compat-${process.pid}.mjs`)
execFileSync(process.execPath, [join(root, "node_modules/esbuild/bin/esbuild"), join(root, "scripts/r68-template-compat.ts"), "--bundle", "--platform=node", "--format=esm", `--outfile=${dumper}`, `--alias:@=${root}`, "--log-level=error", "--packages=external"], { stdio: "inherit" })
let theme
try { theme = await (await import(dumper)).load(TEMPLATE) } finally { rmSync(dumper, { force: true }) }
const { bundle, css } = await import("./editor-probe-harness.mjs")

/* The store's installed copy: every theme file that existed at INSTALLED, as it was then. */
const oldFile = (p) => { try { return execFileSync("git", ["show", `${INSTALLED}:theme-packages/materia/base/${p}`], { maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }).toString() } catch { return null } }
const swapOld = (map) => {
  let n = 0
  for (const k of Object.keys(map)) {
    const m = /^shopify\/((?:layout|sections|snippets|blocks|assets)\/.+)$/.exec(k)
    if (!m || map[k].startsWith("base64:")) continue
    const t = oldFile(m[1])
    if (t !== null && t !== map[k]) { map[k] = t; n++ }
  }
  return n
}
let filesAnswer = theme.filesAnswer
if (INSTALLED) {
  const n = swapOld(theme.assets)
  const cache = new Map()
  filesAnswer = (q) => {
    const a = theme.filesAnswer(q)
    if (a && a.files && new URLSearchParams(q).get("compat") === "1") {
      if (!cache.has(q)) { const files = { ...a.files }; console.log(`(installed copy: ${swapOld(files)} theme files as they were, layout ${/hasAttribute\('data-sl'\)/.test(files["shopify/layout/theme.liquid"] ?? "") ? "of round 74" : "before round 74"})`); cache.set(q, { ...a, files }) }
      return cache.get(q)
    }
    return a
  }
  console.log(`(installed copy from ${INSTALLED}: ${n} asset files as they were)`)
}

const answers = new Map()
const answerFor = (q) => { if (!answers.has(q)) answers.set(q, JSON.stringify(filesAnswer(q))); return answers.get(q) }
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1")
  if (url.pathname === "/") {
    const slim = { settings: theme.settings, pages: theme.pages, sources: {}, files: {} }
    res.writeHead(200, { "Content-Type": "text/html" })
    res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app"></div><script>window.PROBE_SHORT=false;window.PROBE_COMPAT=${JSON.stringify(slim).replace(/</g, "\\u003c")};window.PROBE_COMPAT_FETCH="/r68-files";window.PROBE_API_DELAY_MS=20;window.PROBE_PAGE_DELAY_MS=100</script><script src="/editor-probe.js"></script></body></html>`)
    return
  }
  if (url.pathname === "/editor-probe.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(readFileSync(bundle)); return }
  if (url.pathname === "/r68-files") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(answerFor(url.search)); return }
  const asset = url.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
  if (asset) {
    const name = decodeURIComponent(asset[1])
    const text = theme.assets[`shopify/assets/${name}`]
    if (text === undefined) { res.writeHead(404, { "Access-Control-Allow-Origin": "*" }); res.end(); return }
    await sleep(30)
    res.writeHead(200, { "Content-Type": name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : "text/plain", "Access-Control-Allow-Origin": "*" })
    res.end(text)
    return
  }
  res.writeHead(404); res.end()
})
await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
const base = `http://127.0.0.1:${server.address().port}`

/* In the canvas's front document. */
const MEASURE = () => {
  const vw = document.documentElement.clientWidth
  const out = []
  const away = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (n.tagName === "DIALOG" && !n.open) return true; const cs = getComputedStyle(n); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return true } return false }
  const clipped = (el) => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (/(hidden|auto|scroll|clip)/.test(cs.overflowX) || cs.position === "fixed") return true } return false }
  const sizedByRule = (el) => {
    if (el.getAttribute("width") || el.getAttribute("height") || el.style.width || el.style.height) return true
    const walk = (rules) => { for (const r of rules) { if (r.cssRules && !r.selectorText) { if (walk(r.cssRules)) return true; continue } try { if (r.selectorText && (r.style.width || r.style.height) && el.matches(r.selectorText)) return true } catch {} } return false }
    for (const sh of document.styleSheets) { try { if (!sh.disabled && walk(sh.cssRules)) return true } catch {} }
    return false
  }
  const where = (el) => { const s = el.closest(".shopify-section"); const b = el.closest("[data-block-id]"); const cls = (el.getAttribute("class") || "").trim().split(/\s+/).slice(0, 2).join("."); return `${s ? s.id.replace("shopify-section-", "") : "-"}/${b ? b.getAttribute("data-block-id") : "-"} ${el.tagName.toLowerCase()}${cls ? "." + cls : ""}` }
  for (const svg of document.body.querySelectorAll("svg")) {
    if (svg.parentElement?.closest("svg") || away(svg)) continue
    const r = svg.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    const vb = svg.viewBox?.baseVal
    const vbw = vb && vb.width ? vb.width : +svg.getAttribute("width") || 0
    const vbh = vb && vb.height ? vb.height : +svg.getAttribute("height") || 0
    const side = Math.max(r.width, r.height)
    if (vbw > 0 && vbw <= 64 && vbh <= 64 && side > 64 && side > 1.5 * Math.max(vbw, vbh) && !sizedByRule(svg)) out.push({ kind: "icon", at: where(svg), size: `${Math.round(r.width)}x${Math.round(r.height)}` })
  }
  const byHref = {}
  for (const l of document.querySelectorAll('link[rel="stylesheet"][href]')) (byHref[l.href] ??= []).push(l)
  for (const [href, ls] of Object.entries(byHref)) {
    if (ls.some((l) => l.media === "print")) continue
    if (!ls.some((l) => l.sheet && !l.sheet.disabled)) out.push({ kind: "css", at: "-", size: href.split("/").pop().replace(/\?.*/, "") })
  }
  const seen = new Set()
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("svg") && el.tagName !== "svg") continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1 || r.right <= 0) continue
    if (!(r.right > vw + 2 || r.left < -2)) continue
    if ([...seen].some((p) => p.contains(el))) continue
    if (getComputedStyle(el).position === "fixed" || away(el) || clipped(el)) continue
    seen.add(el)
    out.push({ kind: "wide", at: where(el), size: `${Math.round(r.left)}..${Math.round(r.right)} of ${vw}` })
  }
  return out
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
let total = 0
const found = new Map()
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem("wb-compat:probe-install", "1") } catch { /* none */ }
    if (window.top !== window) addEventListener("error", (e) => { if (e instanceof ErrorEvent) console.log(`R75 error ${String(e.message).slice(0, 160)}`) }, true)
  })
  const errors = []
  page.on("console", (m) => { const t = m.text(); if (t.startsWith("R75 error")) errors.push(t.slice(10)) })
  await page.goto(base, { waitUntil: "domcontentloaded" })
  await page.waitForFunction(() => !document.querySelector(".wb-loading-line") && !!document.querySelector("iframe[data-compat-frame='front']"), { timeout: 180_000, polling: 200 })
  const frontFrame = async () => { const h = await page.$("iframe[data-compat-frame='front']"); return h ? h.contentFrame() : null }
  const settle = async (want) => {
    let prev = "", since = 0
    const t0 = Date.now()
    while (Date.now() - t0 < 30_000) {
      const f = await frontFrame()
      const k = f ? await f.evaluate(() => `${document.body?.className}|${document.querySelectorAll(".shopify-section").length}|${document.documentElement.innerHTML.length}`).catch(() => "") : ""
      const loader = await page.evaluate(() => !!document.querySelector(".wb-loading-line"))
      if (k && k === prev && !loader && (!want || k.split("|")[0].split(/\s+/).includes(want))) { if (!since) since = Date.now() } else since = 0
      prev = k
      if (since && Date.now() - since > 1200) return
      await sleep(200)
    }
  }
  let shot = 0
  const measure = async (name) => {
    await settle("product")
    const f = await frontFrame()
    const m = f ? await f.evaluate(MEASURE).catch((e) => [{ kind: "error", at: "-", size: String(e).slice(0, 100) }]) : [{ kind: "error", at: "-", size: "no canvas" }]
    const errs = errors.splice(0).map((e) => ({ kind: "error", at: "-", size: e }))
    const list = [...m, ...errs]
    let fresh = 0
    for (const o of list) { const k = `${o.kind} ${o.at}`; if (found.has(k)) continue; found.set(k, `${name}: ${o.size}`); fresh++; total++; console.log(`    ${o.kind.padEnd(6)} ${o.at.padEnd(70)} ${o.size}`) }
    console.log(`  ${name.padEnd(56)} ${list.length} offenders${fresh ? ` (${fresh} new)` : ""}`)
    if (OUT && (list.length || shot === 0 || /block added|opened/.test(name))) { mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: join(OUT, `${String(shot).padStart(2, "0")}-${name.replace(/\W+/g, "-").slice(0, 60)}.png`) }).catch(() => {}) }
    shot++
    return list
  }
  const back = async () => { for (let i = 0; i < 3; i++) { const has = await page.evaluate(() => { const b = [...document.querySelectorAll("[data-panel-back] > button")].find((x) => x.getBoundingClientRect().width > 0); b?.click(); return !!b }); if (!has) break; await sleep(400) } }

  /* The product page. */
  await page.click("[data-page-switcher]")
  await page.waitForSelector("[data-page-list]", { visible: true, timeout: 8000 }).catch(() => {})
  await sleep(300)
  await page.evaluate(() => { for (const t of document.querySelectorAll("[data-page-group-toggle][aria-expanded='false']")) t.click() })
  await sleep(300)
  await page.evaluate(() => document.querySelector('[data-page-row="product"]')?.click())
  await sleep(1500)
  console.log(`\n${TEMPLATE}${INSTALLED ? ` (installed at ${INSTALLED})` : ""}, product page, 1440px`)
  await measure("product page opened")

  /* 1. Blocks added to Main product. */
  const picked = []
  for (let i = 0; i < MAX_BLOCKS; i++) {
    await back()
    await page.evaluate(() => { if (document.querySelector('[data-section-blocks="main"]')) return; const el = document.querySelector('[data-section-expand="main"]'); el?.scrollIntoView({ block: "center" }); el?.click() })
    await sleep(800)
    const ok = await page.evaluate(() => { const all = [...document.querySelectorAll('[data-section-blocks="main"] [data-add-block]')].filter((e) => e.getBoundingClientRect().width > 0); const el = all[all.length - 1]; el?.scrollIntoView({ block: "center" }); el?.setAttribute("data-r75-add", ""); return !!el })
    if (!ok) { console.log("  (no Add block row on Main product)"); break }
    await page.click("[data-r75-add]")
    await page.waitForSelector("[data-block-picker-list] [role='option']", { timeout: 15_000 }).catch(() => {})
    await sleep(500)
    const choice = await page.evaluate((src, done) => {
      const re = new RegExp(src, "i")
      const rows = [...document.querySelectorAll("[data-block-picker-list] [role='option']")].filter((r) => r.getAttribute("aria-disabled") !== "true")
      const pick = rows.find((r) => re.test(`${r.getAttribute("data-block-choice")} ${r.textContent}`) && !done.includes(`${r.getAttribute("data-block-choice")}|${r.getAttribute("data-preset")}`))
      return pick ? `${pick.getAttribute("data-block-choice")}|${pick.getAttribute("data-preset")}` : null
    }, BLOCKS.source, picked)
    if (!choice) { await page.keyboard.press("Escape"); break }
    picked.push(choice)
    const [c, p] = choice.split("|")
    await page.evaluate((c, p) => { const row = [...document.querySelectorAll("[data-block-picker-list] [role='option']")].find((r) => r.getAttribute("data-block-choice") === c && r.getAttribute("data-preset") === p); row?.click(); row?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })) }, c, p)
    await sleep(1200)
    await page.keyboard.press("Escape")
    await measure(`block added: ${c}${p && p !== "null" ? ` (${p})` : ""}`)
  }

  /* 2 and 3. A section opened in the panel and each of its choices changed. */
  const settingsOf = async (rowMatch, label) => {
    await back()
    const id = await page.evaluate((src) => { const re = new RegExp(src, "i"); const r = [...document.querySelectorAll("[data-section-row]")].find((x) => re.test(`${x.getAttribute("data-section-row")} ${x.textContent}`)); if (!r) return null; r.scrollIntoView({ block: "center" }); r.click(); return r.getAttribute("data-section-row") }, rowMatch.source)
    if (!id) { console.log(`  (no ${label} in the sections list)`); return }
    await sleep(1500)
    await measure(`${label} (${id}) opened`)
    /* Every switch, list and choice in its panel, each value in turn. */
    const fields = await page.evaluate(() => [...document.querySelectorAll("[data-setting-field]")].filter((f) => f.getBoundingClientRect().width > 0 && !f.closest("[data-block-row]")).map((f) => f.getAttribute("data-setting-field")))
    let n = 0
    for (const field of fields) {
      if (n >= MAX_SETTINGS) break
      const kind = await page.evaluate((field) => {
        const f = document.querySelector(`[data-setting-field="${CSS.escape(field)}"]`)
        if (!f) return null
        if (f.querySelector("select")) return { kind: "select", values: [...f.querySelector("select").options].map((o) => o.value) }
        if (f.querySelector("[role=switch],input[type=checkbox]")) return { kind: "switch" }
        const radios = [...f.querySelectorAll("[role=radio],[role=tab],[aria-pressed]")]
        if (radios.length > 1) return { kind: "radio", values: radios.map((_, i) => i) }
        return null
      }, field)
      if (!kind) continue
      const tries = kind.kind === "switch" ? [0, 1] : kind.values
      for (const v of tries) {
        if (n >= MAX_SETTINGS) break
        n++
        await page.evaluate((field, kind, v) => {
          const f = document.querySelector(`[data-setting-field="${CSS.escape(field)}"]`)
          if (!f) return
          f.scrollIntoView({ block: "center" })
          if (kind === "select") { const s = f.querySelector("select"); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; set.call(s, v); s.dispatchEvent(new Event("change", { bubbles: true })) }
          else if (kind === "switch") f.querySelector("[role=switch],input[type=checkbox]").click()
          else [...f.querySelectorAll("[role=radio],[role=tab],[aria-pressed]")][v]?.click()
        }, field, kind.kind, v)
        await sleep(700)
        await measure(`${label}: ${field} = ${kind.kind === "switch" ? (v ? "back" : "flipped") : v}`)
      }
    }
  }
  await settingsOf(POPUP, "pop-up")
  await settingsOf(/^main\b|main product/i, "Main product")
} finally {
  await browser.close()
  server.close()
}
const by = {}
for (const k of found.keys()) { const kind = k.split(" ")[0]; by[kind] = (by[kind] ?? 0) + 1 }
console.log(`\n${TEMPLATE}${INSTALLED ? ` installed at ${INSTALLED}` : ""}: ${total} offenders ${JSON.stringify(by)}`)
if (process.env.REPORT) writeFileSync(process.env.REPORT, JSON.stringify([...found.entries()], null, 1))
process.exit(process.env.EXPECT && total ? 1 : 0)
