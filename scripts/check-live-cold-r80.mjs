/**
 * ===========================================================================
 *  ROUND 80: A LIVE PAGE'S FIRST VISIT ON A PHONE
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-live-cold-r80.mjs
 *     TEMPLATES=merch,clothing   PATHS=/,product,/collections/all
 *     RUNS=3                 runs each way, alternated (median reported)
 *     RTT=150 KBPS=1600 CPU=4   the connection and the phone's CPU slowdown
 *     BIG=n                  also list the n largest render blocking files
 *
 * Each page is drawn as the live route sends it (the same steps, in the same
 * order, as app/api/site-theme/site), once as WAS and once as now, on the
 * same server one after the other, and opened cold in Chromium at 390 wide:
 * every response compressed with brotli as the CDN sends it, and the font
 * library (fonts.googleapis.com and fonts.gstatic.com in the page) answered
 * from an origin of its own whose stylesheet waits two round trips more, a
 * new connection's DNS and TLS. Reported per page: "ttfb", "fcp", "lcp",
 * "cls", "tbt" (long tasks past 50ms), "blocking" (files that held the
 * first paint), their bytes compressed and not, and when the last arrived.
 *
 * WAS: round 79's picture hint (lib/storelib-theme/compat/lcp-hint.ts), which
 * took the first "<body" anywhere in the page for the body (no hint where
 * that was inside a <style> or <script>), and put its preload right after
 * <head> when the head's first charset or viewport meta was more than 400
 * characters in (before the viewport, where a phone's window is 980 wide).
 * Also reported per page: the pictures asked for ("pictures"), so a picture
 * fetched twice or a desktop picture on a phone shows.
 */
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { createServer } from "node:http"
import { readFileSync } from "node:fs"
import { brotliCompressSync, constants as Z } from "node:zlib"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { bodyTagAt, withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withSharedThemeBlocks } from "../lib/storelib-theme/compat/theme-blocks.ts"
/* WAS: the page as round 79 sent it. */
function asLiveDocument(html, o) {
  let h = readierFirstLoad(html).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  if (!(o.was && bodyTagAt(h) !== h.search(/<body\b/i))) h = withLcpHint(h).html
  if (o.was) {
    const open = h.search(/<head\b[^>]*>/i), openEnd = h.indexOf(">", open) + 1
    const firstMeta = h.slice(openEnd).search(/<meta\b[^>]*(?:charset|name=["']?viewport)[^>]*>/i)
    const hints = h.match(/<link rel="preconnect" [^>]*data-sl-lcp>|<link rel="preload" as="image" data-sl-lcp[^>]*>/g) ?? []
    if (hints.length && firstMeta >= 400) h = h.slice(0, openEnd) + hints.join("") + h.slice(openEnd).replace(/<link rel="preconnect" [^>]*data-sl-lcp>|<link rel="preload" as="image" data-sl-lcp[^>]*>/g, "")
  }
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  h = withSharedHead(h).html
  return withSharedThemeBlocks(h).html
}

const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,default").split(",")
const RUNS = Number(process.env.RUNS ?? 3)
const RTT = Number(process.env.RTT ?? 150), KBPS = Number(process.env.KBPS ?? 1600), CPU = Number(process.env.CPU ?? 4)
const PATHS = (process.env.PATHS ?? "/").split(",")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const REC = `(() => { const R = window.__p = { lcp: null, lcpEl: null, cls: 0, lt: [] };
 new PerformanceObserver((l) => { const e = l.getEntries().at(-1); R.lcp = Math.round(e.startTime); R.lcpEl = e.element ? (e.element.tagName + ' ' + (e.url||'').slice(-60)) : e.url }).observe({ type: 'largest-contentful-paint', buffered: true });
 new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.cls += e.value }).observe({ type: 'layout-shift', buffered: true });
 new PerformanceObserver((l) => { for (const e of l.getEntries()) R.lt.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true }); })()`
const READ = () => {
  const nav = performance.getEntriesByType("navigation")[0]
  const fcp = performance.getEntriesByName("first-contentful-paint")[0]
  const res = performance.getEntriesByType("resource")
  const pictures = res.filter((e) => e.initiatorType === "img" || e.initiatorType === "link" && /image|__media|__product/.test(e.name)).filter((e) => /__media|__product/.test(e.name)).map((e) => decodeURIComponent(e.name.replace(location.origin, "")).replace(/^\/_next\/image\?url=/, "").replace(/&q=\d+$/, "")); const blocking = res.filter((e) => e.renderBlockingStatus === "blocking"); const bcss = blocking.filter((e) => /\.css/.test(e.name))
  const P = window.__p
  return { ttfb: Math.round(nav.responseStart), htmlKB: Math.round(nav.transferSize / 1024), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null, lcp: P.lcp, lcpEl: P.lcpEl, cls: +P.cls.toFixed(3), tbt: P.lt.reduce((s, [, d]) => s + Math.max(0, d - 50), 0), longest: Math.max(0, ...P.lt.map((x) => x[1])), blocking: blocking.length, blockingEnd: Math.round(Math.max(0, ...blocking.map((e) => e.responseEnd))), big: blocking.slice().sort((a, b) => b.decodedBodySize - a.decodedBodySize).slice(0, Number(window.__BIG ?? 0)).map((e) => e.name.replace(location.origin, "") + " " + Math.round(e.decodedBodySize / 1024) + "/" + Math.round(e.encodedBodySize / 1024)), lastBlocking: blocking.sort((a, b) => b.responseEnd - a.responseEnd).slice(0, 3).map((e) => e.name.replace(location.origin, "").slice(-50) + "@" + Math.round(e.startTime) + "-" + Math.round(e.responseEnd)), bCss: bcss.length, bJs: blocking.length - bcss.length, bKB: Math.round(blocking.reduce((s, e) => s + e.encodedBodySize, 0) / 1024), bRawKB: Math.round(blocking.reduce((s, e) => s + e.decodedBodySize, 0) / 1024), pictures, requests: res.length, kb: Math.round(res.reduce((s, e) => s + e.transferSize, 0) / 1024) }
}
const median = (xs) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null }
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const WOFF = readFileSync("theme-packages/materia/base/assets/InstrumentSans-Regular.woff2")
const fonts = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x")
  if (u.pathname.startsWith("/g/")) {
    await sleep(2 * RTT)
    const fams = [...u.search.matchAll(/family=([^:&]+)/g)].map((m) => decodeURIComponent(m[1].replace(/\+/g, " ")))
    res.writeHead(200, { "Content-Type": "text/css", "Access-Control-Allow-Origin": "*" })
    res.end(fams.map((f) => `@font-face{font-family:"${f}";font-display:swap;src:url(http://localhost:${fonts.address().port}/f/${f.replace(/ /g, "")}.woff2) format("woff2")}`).join("\n")); return
  }
  res.writeHead(200, { "Content-Type": "font/woff2", "Access-Control-Allow-Origin": "*" }); res.end(WOFF)
}).listen(0)
const FONTS = () => `http://localhost:${fonts.address().port}`
let VARIANT = "now"
for (const T of TEMPLATES) {
  const imported = await importTemplate(`materia/${T}`)
  const built = auditSite(imported, T, false, { own: true })
  built.site.menus = compatMenus({ "main-menu": { title: "Main menu", links: [{ title: "Home", url: "/" }, { title: "Shop", url: "/collections/all" }] }, footer: { title: "Footer", links: [] } }, Object.keys(built.site.pages))
  built.site.extraHead = liveNavigationMarkup(); built.site.extraBodyEnd = liveNavigationEnd()
  const memo = new Map()
  const route = (url, req, res) => { if (/fonts\.g/.test(url.href)) return false; const hit = req.headers["sec-fetch-dest"] === "document" && memo.get(VARIANT + url.pathname); if (!hit) return false; res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(hit); return true }
  const post = (html, out, url) => { const b = asLiveDocument(html, { was: VARIANT === "was" }).replaceAll("https://fonts.googleapis.com/", FONTS() + "/g/").replaceAll("https://fonts.gstatic.com", FONTS()); if (out.status === 200) memo.set(VARIANT + url.pathname, b); return b }
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", T), { post, route, assetCache: "public, max-age=31536000, immutable" })
  const proxy = createServer(async (req, res) => {
    const r = await fetch(base + req.url, { headers: { "sec-fetch-dest": req.headers["sec-fetch-dest"] ?? "" }, redirect: "manual" })
    const h = {}; r.headers.forEach((v, k) => { if (!/content-length|content-encoding|transfer-encoding|connection/.test(k)) h[k] = v })
    let body = Buffer.from(await r.arrayBuffer())
    if (/text|javascript|json|css|svg/.test(r.headers.get("content-type") ?? "") && body.length > 512) { body = brotliCompressSync(body, { params: { [Z.BROTLI_PARAM_QUALITY]: 5 } }); h["content-encoding"] = "br" }
    res.writeHead(r.status, h); res.end(body)
  }).listen(0)
  const front = `http://127.0.0.1:${proxy.address().port}`
  try {
    const product = built.site.products[0]?.settings?.slug
    for (const p0 of PATHS) {
      const path = p0 === "product" ? `/products/${product}` : p0
      for (const V of ["was", "now"]) { VARIANT = V; await fetch(base + path).then((r) => r.text()) }
      const all = { was: [], now: [] }
      for (let i = 0; i < RUNS * 2; i++) {
        VARIANT = i % 2 === (Math.floor(i / 2) % 2) ? "was" : "now"; const runs = all[VARIANT]
        const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
        await page.evaluateOnNewDocument(REC); await page.evaluateOnNewDocument(`window.__BIG=${Number(process.env.BIG ?? 0)}`)
        const cdp = await page.createCDPSession(); await cdp.send("Network.enable")
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS * 128, uploadThroughput: KBPS * 64 })
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
        await page.goto(front + path, { waitUntil: "load", timeout: 120000 }); await sleep(2500)
        runs.push(await page.evaluate(READ)); await ctx.close()
      }
      for (const V of ["was", "now"]) { const runs = all[V]
      const m = {}; for (const k of ["ttfb", "fcp", "lcp", "dcl", "load", "cls", "tbt", "longest", "blocking", "bCss", "bJs", "bKB", "bRawKB", "blockingEnd", "requests", "kb"]) m[k] = median(runs.map((r) => r[k]))
      console.log(`${V} ${T} ${path}`, JSON.stringify(m), "fcp:" + JSON.stringify(runs.map((r) => r.fcp)), runs[0].lcpEl, JSON.stringify(runs[0].lastBlocking)); if (process.env.PICTURES !== "0") console.log("  pictures before LCP-relevant load:", runs[0].pictures.slice(0, 6).join(" | ")); if (process.env.BIG) console.log(runs[0].big.join("\n")) }
    }
  } finally { server.close(); proxy.close() }
}
await browser.close()
fonts.close()
