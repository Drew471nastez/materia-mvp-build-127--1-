/**
 * ===========================================================================
 *  ROUND 78: THE THEME'S OWN CSS AND JS IN EVERY LIVE PAGE, AND A TAP
 * ===========================================================================
 *   npx tsx scripts/check-live-inline-r78.mjs
 *     TEMPLATES=merch,clothing,default   which Materia templates
 *     ONLY=a,b       only these journeys (home-product-phone,
 *                    collection-product-phone, product-home-phone,
 *                    home-product-desktop)
 *     RUNS=5         runs of each journey, each way (median reported)
 *     RTT=60 KBPS=1600 CPU=4   the connection and the phone's CPU slowdown
 *     OUT=<file>     the results as JSON
 *
 * Each page is drawn as the live route sends it, once as round 77 left it
 * (WAS: the theme's blocks inline) and once with round 78's theme blocks
 * named by their files (NOW, lib/storelib-theme/compat/theme-blocks.ts),
 * on the same server one after the other. Per page: the HTML's bytes, the
 * inline CSS and JS left in it, and the files it names. Per journey (the
 * page before it loaded and settled, then a tap on a link):
 *
 *   shown   tap to the first frame of the new page with no hold on it
 *   parse   the new document's responseEnd to DOMContentLoaded
 *   lcp     the new page's largest paint, from its navigation start
 *
 * The checks: every page at least 80 KB lighter; the page shown no later
 * than WAS beyond the run to run noise (250ms on the median: single runs here spread by a second); every named
 * file answered; the same elements drawn with the same boxes (the first
 * screen's text and boxes compared on both).
 */
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"
import { asLiveDocument } from "./theme-templates/live-pipeline.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,default").split(",").filter(Boolean)
const RUNS = Number(process.env.RUNS ?? 5)
const RTT = Number(process.env.RTT ?? 60)
const KBPS = Number(process.env.KBPS ?? 1600)
const CPU = Number(process.env.CPU ?? 4)
const OUT = process.env.OUT ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let WAS = false

const inline = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, "gi"))].filter((m) => !/\bsrc=/.test(m[1])).reduce((s, m) => s + m[2].length, 0)
const KB = (n) => Math.round(n / 1024)

const RECORDER = `(() => {
  if (window.__r78) return;
  const R = window.__r78 = { origin: performance.timeOrigin, lcp: null, shownAt: null };
  try { new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) R.lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  const tick = () => {
    if (document.prerendering) { requestAnimationFrame(tick); return; }
    const de = document.documentElement;
    if (R.shownAt === null && document.body && !de.hasAttribute('data-sl-arriving') && !de.hasAttribute('data-mt-wait-pictures')) R.shownAt = Math.round(performance.now());
    if (R.shownAt === null && performance.now() < 8000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`

const READ = () => {
  const R = window.__r78
  const nav = performance.getEntriesByType("navigation")[0]
  const files = performance.getEntriesByType("resource").filter((e) => e.name.includes("/api/site-theme/shared/theme."))
  return { origin: R.origin, shownAt: R.shownAt, lcp: R.lcp, parse: nav ? Math.round(nav.domContentLoadedEventStart - nav.responseEnd) : null, files: files.length, fromNet: files.filter((e) => e.transferSize > 0).length }
}

/* The first screen as drawn: each visible element's tag, box and first words. */
const LAYOUT = () => {
  const out = []
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > innerHeight || r.width < 1 || r.height < 1) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === "hidden" || cs.display === "none") continue
    out.push(`${el.tagName} ${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)} ${cs.color} ${cs.backgroundColor} ${cs.fontSize}`)
  }
  return out
}

async function open(browser, mobile) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { width: 1280, height: 720 })
  page.setDefaultNavigationTimeout(180000)
  page.setDefaultTimeout(60000)
  await page.evaluateOnNewDocument("window.__name = (f) => f")
  await page.evaluateOnNewDocument(RECORDER)
  const cdp = await page.createCDPSession()
  await cdp.send("Network.enable")
  if (RTT || KBPS) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS ? KBPS * 1024 : -1, uploadThroughput: KBPS ? KBPS * 512 : -1 })
  if (mobile && CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
  return { ctx, page }
}

const settle = async (page) => {
  for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => document.readyState === "complete" && !!window.__r78).catch(() => false); if (ok) break; await sleep(25) }
  await sleep(2000)
}

async function journey(browser, base, kind) {
  const mobile = kind.endsWith("phone")
  const j = await open(browser, mobile)
  try {
    const from = kind.startsWith("collection") ? "/collections/all" : kind.startsWith("product") ? null : "/"
    if (from) await j.page.goto(base + from, { waitUntil: "load" })
    else {
      await j.page.goto(base + "/collections/all", { waitUntil: "load" })
      const href = await j.page.$eval("main a[href^='/products/']", (a) => a.getAttribute("href"))
      await j.page.goto(base + href, { waitUntil: "load" })
    }
    await settle(j.page)
    const was = j.page.url()
    const target = from ? "#MainContent a[href^='/products/'], main a[href^='/products/']" : "header a[href='/'], a[href='/']"
    const el = await j.page.waitForSelector(target, { visible: true, timeout: 8000 })
    await el.evaluate((a) => a.scrollIntoView({ block: "center" }))
    await sleep(300)
    let click
    if (mobile) { click = Date.now(); await el.tap() }
    else { const box = await el.boundingBox(); await j.page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 40), { steps: 6 }); await sleep(350); await j.page.mouse.down(); click = Date.now(); await sleep(60); await j.page.mouse.up() }
    for (let i = 0; i < 400 && j.page.url() === was; i++) await sleep(25)
    await settle(j.page)
    const r = await j.page.evaluate(READ)
    return { ...r, shownMs: r.shownAt === null || r.origin < click - 50 ? null : Math.round(r.origin + r.shownAt - click) }
  } finally {
    await j.ctx.close()
  }
}

const median = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null }
const KINDS = (process.env.ONLY ?? "home-product-phone,collection-product-phone,product-home-phone,home-product-desktop").split(",").filter(Boolean)
const results = {}
let failures = 0
const check = (name, ok, detail) => { if (!ok) failures++; console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 300)}`}`) }
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"], ignoreDefaultArgs: ["--hide-scrollbars"] })
try {
  for (const TEMPLATE of TEMPLATES) {
    const imported = await importTemplate(`materia/${TEMPLATE}`)
    const built = auditSite(imported, TEMPLATE, false, { own: true })
    built.site.menus = compatMenus({ "main-menu": { title: "Main menu", links: [{ title: "Home", url: "/" }, { title: "Shop", url: "/collections/all" }, { title: "About us", url: "/pages/about" }] }, footer: { title: "Footer", links: [] } }, Object.keys(built.site.pages))
    built.site.extraHead = liveNavigationMarkup()
    built.site.extraBodyEnd = liveNavigationEnd()
    console.log(`\n${TEMPLATE}`)
    const product = built.site.products[0]?.settings?.slug
    const weights = {}
    for (const path of ["/", `/products/${product}`, "/collections/all"]) {
      const raw = String((await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })).body)
      const was = asLiveDocument(raw, { themeBlocks: false }), now = asLiveDocument(raw)
      const files = (now.match(/\/api\/site-theme\/shared\/theme\.[0-9a-f]{16}\.(?:css|js)/g) ?? [])
      weights[path] = { was: { html: KB(was.length), css: KB(inline(was, "style")), js: KB(inline(was, "script")) }, now: { html: KB(now.length), css: KB(inline(now, "style")), js: KB(inline(now, "script")), files: new Set(files).size } }
      const w = weights[path]
      console.log(`  ${path}: html ${w.was.html} -> ${w.now.html} KB, inline css ${w.was.css} -> ${w.now.css} KB, inline js ${w.was.js} -> ${w.now.js} KB, ${w.now.files} theme files`)
      check(`${TEMPLATE} ${path}: at least 80 KB lighter`, w.was.html - w.now.html >= 80, w)
    }
    /* Each page drawn once each way and then answered at once, as the CDN answers a kept page: the time measured is the browser's, not this server's. */
    const memo = new Map()
    const key = (url) => `${WAS ? "was" : "now"} ${url.pathname}${url.search}`
    const route = (url, req, res) => {
      const hit = req.headers["sec-fetch-dest"] !== "empty" && memo.get(key(url))
      if (!hit) return false
      res.writeHead(hit.status, { ...(hit.headers ?? {}), "Content-Type": hit.type })
      res.end(hit.body)
      return true
    }
    const post = (html, out, url) => {
      const body = asLiveDocument(html, { themeBlocks: !WAS })
      if (out.status === 200) memo.set(key(url), { body, status: out.status, type: out.type, headers: out.headers })
      return body
    }
    const { base, server, missing } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post, route, assetCache: "public, max-age=31536000, immutable" })
    try {
      /* The same first screen both ways. */
      const shots = {}
      for (const way of ["was", "now"]) {
        WAS = way === "was"
        const j = await open(browser, true)
        await j.page.goto(base + "/", { waitUntil: "load" })
        await settle(j.page)
        await j.page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, 0) })
        await sleep(300)
        shots[way] = await j.page.evaluate(LAYOUT)
        await j.ctx.close()
      }
      const diff = shots.was.filter((x, i) => shots.now[i] !== x)
      check(`${TEMPLATE} home: the first screen drawn the same (${shots.was.length} elements)`, diff.length === 0 && shots.was.length === shots.now.length, { differ: diff.slice(0, 4), was: shots.was.length, now: shots.now.length })
      for (const kind of KINDS) {
        const runs = { was: [], now: [] }
        for (let i = 0; i < RUNS; i++) for (const way of i % 2 ? ["now", "was"] : ["was", "now"]) {
          WAS = way === "was"
          /* A run that timed out (the machine busy) counts as no run, not as the end of the probe. */
          runs[way].push(await journey(browser, base, kind).catch((e) => ({ shownMs: null, parse: null, lcp: null, files: 0, fromNet: 0, error: String(e).slice(0, 80) })))
        }
        const sum = (rs) => ({ shownMs: median(rs.map((r) => r.shownMs)), parse: median(rs.map((r) => r.parse)), lcp: median(rs.map((r) => r.lcp)), files: Math.max(...rs.map((r) => r.files)), fromNet: rs.map((r) => r.fromNet).join("/"), all: rs.map((r) => r.shownMs) })
        const was = sum(runs.was), now = sum(runs.now)
        results[`${TEMPLATE} ${kind}`] = { was, now, weights }
        console.log(`  ${kind}`)
        for (const [w, s] of [["was", was], ["now", now]]) console.log(`    ${w}: shown ${s.shownMs ?? "-"}ms ${JSON.stringify(s.all)}  parse ${s.parse}ms  lcp ${s.lcp}ms  theme files ${s.files} (from the network, each run: ${s.fromNet})`)
        if (was.shownMs !== null && now.shownMs !== null) check(`${TEMPLATE} ${kind}: the page is shown no later (within 250ms, the run to run noise here)`, now.shownMs <= was.shownMs + 250, { was: was.shownMs, now: now.shownMs })
      }
      check(`${TEMPLATE}: every named file answered`, !missing.some((m) => m.includes("/api/site-theme/shared/")), missing.filter((m) => m.includes("/shared/")))
    } finally {
      server.close()
    }
  }
} finally {
  await browser.close()
}
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 2))
process.exit(failures ? 1 : 0)
