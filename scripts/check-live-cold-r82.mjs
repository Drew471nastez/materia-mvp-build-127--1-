/**
 * ===========================================================================
 *  ROUND 82: A LIVE PAGE'S FIRST VISIT ON A PHONE, OVER HTTP/2, ONE CHECKOUT AGAINST ANOTHER
 * ===========================================================================
 *   WAS_DIR=<a checkout of the commit before> ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-live-cold-r82.mjs
 *     TEMPLATES=merch,clothing   PATHS=/,product,/collections/all
 *     RUNS=3 RTT=150 KBPS=1600 CPU=4 BIG=n TASKS=1 TRACE=1   as scripts/check-live-cold-r81.mjs
 *     H2=0                   the page over HTTP/1.1, as round 81 measured it (six connections, one request each at a time)
 *     WIDTH=390              the phone's width (1280: a laptop, no touch)
 *
 * scripts/check-live-cold-r81.mjs answered over HTTP/1.1, where a page's
 * 51 blocking files queue six at a time behind a 150ms round trip each.
 * storelib.com answers over HTTP/2: every file of the page on one
 * connection at once, bound by the bytes, not the count. This probe answers
 * the same way, through a local TLS proxy (a certificate made for the run),
 * so a change that only cuts the count is measured as the website sees it.
 * Also read: the sliders of the page, where each stands and whether it was
 * built by the time the page settled (sliders: [top, built]).
 */
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { createServer } from "node:http"
import { createSecureServer } from "node:http2"
import { execFileSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { brotliCompressSync, constants as Z } from "node:zlib"

const HERE = process.cwd()
const WAS_DIR = process.env.WAS_DIR
if (!WAS_DIR) throw new Error("WAS_DIR: a checkout of the commit to compare against")
/* One checkout's engine and live steps. Its theme packages are its own (TEMPLATE_PACKAGES_ROOT is fixed from the folder it loads in). */
async function tree(dir) {
  process.chdir(dir)
  const m = (p) => import(pathToFileURL(join(dir, p)).href)
  const site = await m("scripts/theme-templates/site.ts"), fx = await m("scripts/theme-templates/fixtures.ts")
  const nav = await m("lib/website-builder/live-navigation.ts"), menus = await m("lib/storelib-theme/compat/menus.ts")
  /* The live route's steps in its order, as that checkout lists them for its probes. */
  const { asLiveDocument } = await m("scripts/theme-templates/live-pipeline.ts")
  process.chdir(HERE)
  return { ...site, ...fx, ...nav, ...menus, live: (html) => asLiveDocument(html) }
}
const TREES = { was: await tree(WAS_DIR), now: await tree(HERE) }

const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,posters").split(",")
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
  const pictures = res.filter((e) => /__media|__product/.test(e.name)).map((e) => decodeURIComponent(e.name.replace(location.origin, "")).replace(/^\/_next\/image\?url=/, "").replace(/&q=\d+$/, "") + "@" + Math.round(e.startTime))
  const pictureKB = Math.round(res.filter((e) => /__media|__product/.test(e.name)).reduce((s, e) => s + e.transferSize, 0) / 1024)
  const blocking = res.filter((e) => e.renderBlockingStatus === "blocking"); const bcss = blocking.filter((e) => /\.css/.test(e.name))
  const P = window.__p
  const sliders = [...document.querySelectorAll("slide-section")].map((el) => [Math.round(el.getBoundingClientRect().top + scrollY), !!(el.globalSlide && !el.globalSlide.destroyed)])
  return { proto: nav.nextHopProtocol, sliders, ttfb: Math.round(nav.responseStart), fcp: fcp ? Math.round(fcp.startTime) : null, lcp: P.lcp, lcpEl: P.lcpEl, dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), cls: +P.cls.toFixed(3), tbt: P.lt.reduce((s, [, d]) => s + Math.max(0, d - 50), 0), longest: Math.max(0, ...P.lt.map((x) => x[1])), blocking: blocking.length, bCss: bcss.length, bJs: blocking.length - bcss.length, bKB: Math.round(blocking.reduce((s, e) => s + e.encodedBodySize, 0) / 1024), blockingEnd: Math.round(Math.max(0, ...blocking.map((e) => e.responseEnd))), big: blocking.slice().sort((a, b) => b.decodedBodySize - a.decodedBodySize).slice(0, Number(window.__BIG ?? 0)).map((e) => e.name.replace(location.origin, "") + " " + Math.round(e.decodedBodySize / 1024) + "/" + Math.round(e.encodedBodySize / 1024)), pictures, pictureKB, requests: res.length, kb: Math.round(res.reduce((s, e) => s + e.transferSize, 0) / 1024) }
}
const median = (xs) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null }
const H2 = process.env.H2 !== "0"
const WIDTH = Number(process.env.WIDTH ?? 390)
/* A certificate for this run only, for the local HTTP/2 proxy (browsers speak HTTP/2 only over TLS). */
const TLS = (() => {
  if (!H2) return null
  const dir = mkdtempSync(join(tmpdir(), "r82-tls-"))
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-days", "2", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" })
  return { key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")), allowHTTP1: true }
})()
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage", ...(H2 ? ["--ignore-certificate-errors"] : [])] })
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
/*
  A long task's scripts (TASKS=1): the sampling profile cut into runs of
  busy samples (anything but "(idle)"), each run over 50ms listed with the
  functions that spent most of it, by script and line. "(program)" is the
  browser's own work between scripts: style, layout, parsing.
*/
function blame(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]))
  const tasks = []
  let cur = null, t = 0
  for (let i = 0; i < profile.samples.length; i++) {
    const dt = profile.timeDeltas[i] / 1000
    t += dt
    const f = byId.get(profile.samples[i])?.callFrame
    if (!f || f.functionName === "(idle)") { cur = null; continue }
    if (!cur) tasks.push(cur = { s: t, d: 0, by: new Map() })
    cur.d += dt
    const key = f.url ? f.url.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, "").slice(-44) + ":" + (f.functionName || "(anon)") + ":" + (f.lineNumber + 1) : f.functionName
    cur.by.set(key, (cur.by.get(key) ?? 0) + dt)
  }
  return tasks.filter((x) => x.d > 50).map((x) => `  task +${Math.round(x.s)} ${Math.round(x.d)}ms: ` + [...x.by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${Math.round(v)}`).join(" | "))
}
/*
  TRACE=1: the style and layout a script forced (a read of the layout after
  a change), summed by the script line that asked, and the time each script
  ran, from Chromium's own timeline of the first run.
*/
function forced(events) {
  const by = new Map(), run = new Map(), times = new Map()
  const where = (f) => f ? `${String(f.url).replace(/^https?:\/\/[^/]+/, "").slice(-44)}:${f.functionName || "(anon)"}:${f.lineNumber + 1}` : "?"
  for (const e of events) {
    if (e.ph !== "X" || !e.dur) continue
    if (e.name === "Layout" || e.name === "UpdateLayoutTree") {
      const stack = e.args?.beginData?.stackTrace
      if (!stack?.length) continue
      const k = `${e.name === "Layout" ? "layout" : "style"} ${where(stack[0])}`
      by.set(k, (by.get(k) ?? 0) + e.dur / 1000); times.set(k, (times.get(k) ?? 0) + 1)
    }
    if (e.name === "EvaluateScript" || e.name === "FunctionCall") {
      const d = e.args?.data ?? {}
      const k = `${String(d.url ?? "").replace(/^https?:\/\/[^/]+/, "").slice(-44)}${e.name === "FunctionCall" ? ":" + (d.functionName || "(anon)") + ":" + ((d.lineNumber ?? 0) + 1) : " (whole file)"}`
      run.set(k, (run.get(k) ?? 0) + e.dur / 1000)
    }
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `    ${Math.round(v)}ms${times.has(k) ? " x" + times.get(k) : ""} ${k}`)
  return ["  forced style and layout, by the line that asked:", ...top(by, 14), "  script time, by file or callback:", ...top(run, 14)]
}
for (const T of TEMPLATES) {
  const sites = {}
  for (const V of ["was", "now"]) {
    const X = TREES[V]
    if (V === "was") process.chdir(WAS_DIR)
    const imported = await X.importTemplate(`materia/${T}`)
    const built = X.auditSite(imported, T, false, { own: true })
    process.chdir(HERE)
    built.site.menus = X.compatMenus({ "main-menu": { title: "Main menu", links: [{ title: "Home", url: "/" }, { title: "Shop", url: "/collections/all" }] }, footer: { title: "Footer", links: [] } }, Object.keys(built.site.pages))
    built.site.extraHead = X.liveNavigationMarkup(); built.site.extraBodyEnd = X.liveNavigationEnd()
    const memo = new Map()
    const route = (url, req, res) => { const hit = req.headers["sec-fetch-dest"] === "document" && memo.get(url.pathname); if (!hit) return false; res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(hit); return true }
    const post = (html, out, url) => { const b = X.live(html).replaceAll("https://fonts.googleapis.com/", FONTS() + "/g/").replaceAll("https://fonts.gstatic.com", FONTS()); if (out.status === 200) memo.set(url.pathname, b); return b }
    const { base, server } = await X.serve(built, join("scripts", "theme-templates", "products", T), { post, route, assetCache: "public, max-age=31536000, immutable" })
    const front = async (req, res) => {
      const r = await fetch(base + req.url, { headers: { "sec-fetch-dest": req.headers["sec-fetch-dest"] ?? "" }, redirect: "manual" })
      const h = {}; r.headers.forEach((v, k) => { if (!/content-length|content-encoding|transfer-encoding|connection|keep-alive/.test(k)) h[k] = v })
      let body = Buffer.from(await r.arrayBuffer())
      if (/text|javascript|json|css|svg/.test(r.headers.get("content-type") ?? "") && body.length > 512) { body = brotliCompressSync(body, { params: { [Z.BROTLI_PARAM_QUALITY]: 5 } }); h["content-encoding"] = "br" }
      res.writeHead(r.status, h); res.end(body)
    }
    const proxy = (H2 ? createSecureServer(TLS, front) : createServer(front)).listen(0)
    await new Promise((r) => proxy.once("listening", r))
    sites[V] = { base, server, proxy, front: `${H2 ? "https" : "http"}://127.0.0.1:${proxy.address().port}`, product: built.site.products[0]?.settings?.slug }
  }
  try {
    for (const p0 of PATHS) {
      const pathOf = (V) => p0 === "product" ? `/products/${sites[V].product}` : p0
      for (const V of ["was", "now"]) await fetch(sites[V].base + pathOf(V), { headers: { "sec-fetch-dest": "document" } }).then((r) => r.text())
      const all = { was: [], now: [] }
      for (let i = 0; i < RUNS * 2; i++) {
        const V = i % 2 === (Math.floor(i / 2) % 2) ? "was" : "now"
        const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
        await page.setViewport(WIDTH < 800 ? { width: WIDTH, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { width: WIDTH, height: 800, deviceScaleFactor: 1 })
        await page.evaluateOnNewDocument(REC); await page.evaluateOnNewDocument(`window.__BIG=${Number(process.env.BIG ?? 0)}`)
        const cdp = await page.createCDPSession(); await cdp.send("Network.enable")
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS * 128, uploadThroughput: KBPS * 64 })
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
        const prof = process.env.TASKS && all[V].length === 0
        if (prof) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start") }
        const trace = process.env.TRACE && all[V].length === 0
        if (trace) await page.tracing.start({ categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.stack"] })
        await page.goto(sites[V].front + pathOf(V), { waitUntil: "load", timeout: 120000 }); await sleep(2500)
        const r = await page.evaluate(READ)
        if (prof) r.tasks = blame((await cdp.send("Profiler.stop")).profile)
        if (trace) r.tasks = [...(r.tasks ?? []), ...forced(JSON.parse(Buffer.from(await page.tracing.stop()).toString("utf8")).traceEvents)]
        all[V].push(r); await ctx.close()
      }
      for (const V of ["was", "now"]) {
        const runs = all[V]
        const m = {}; for (const k of ["ttfb", "fcp", "lcp", "dcl", "load", "cls", "tbt", "longest", "blocking", "bCss", "bJs", "bKB", "blockingEnd", "pictureKB", "requests", "kb"]) m[k] = median(runs.map((r) => r[k]))
        console.log(`${V} ${T} ${pathOf(V)}${H2 ? "" : " h1"}${WIDTH === 390 ? "" : " @" + WIDTH}`, JSON.stringify(m), "lcp:" + JSON.stringify(runs.map((r) => r.lcp)), "tbt:" + JSON.stringify(runs.map((r) => r.tbt)), runs[0].lcpEl, "sliders:" + JSON.stringify(runs[0].sliders), runs[0].proto)
        if (process.env.PICTURES !== "0") console.log("  pictures:", runs[0].pictures.slice(0, Number(process.env.PICTURES ?? 8)).join(" | "))
        if (process.env.BIG) console.log(runs[0].big.join("\n"))
        if (runs[0].tasks) console.log(runs[0].tasks.join("\n"))
      }
    }
  } finally { for (const V of ["was", "now"]) { sites[V].server.close(); sites[V].proxy.close() } }
}
await browser.close()
fonts.close()
