/**
 * ===========================================================================
 *  ROUND 73: HOW FAST A TEMPLATE'S PREVIEW OPENS, ON A REAL CONNECTION
 * ===========================================================================
 * The owner: "the previews of the websites load too slow, appear too slow in
 * the modal". This measures it, every template, in headless Chromium:
 *
 *   THE HOST       the real Website page (scripts/render-theme-popup-probe.tsx,
 *                  ?covers=real) on https://storelib.com, the templates' files
 *                  on https://www.storelib.com as production frames them
 *                  (templatePreviewFrame), over HTTP/2, brotli for text, the
 *                  headers next.config.mjs gives each path (read from it, so a
 *                  change there is measured), /_next/image answered by sharp
 *                  the way the optimizer would, ETag and 304
 *   THE LINE       every preview, cover and picture byte goes through one
 *                  shared line of PROFILE's bandwidth, each request a round
 *                  trip late and each new connection two more
 *                    10mbps  10 Mbps,  40ms round trip
 *                    4g       4 Mbps, 100ms round trip
 *   ONE OPEN       a visitor with an empty cache: the pointer rests on the
 *                  card 250ms (a person aiming), then presses. In the page:
 *                    picture   ms to the first picture in the window
 *                              (data-preview-blur="shown")
 *                    live      ms to the live website on show
 *                              (data-preview-live="ready")
 *                    bytes     what went down the line from the press to live
 *                    jank      the longest gap between two of the page's
 *                              frames while it opened
 *   AGAIN          a second template in the same tab, and a phone (390 by
 *                  844, a tap)
 *   SWITCH         Phone, then Desktop: the longest frame gap, and how long
 *                  until the website is back on show
 *   EVERY TEMPLATE its home page on its own at 1280 and 390 wide: no file
 *                  missing, no script error, not blank
 *
 *   node scripts/check-preview-modal-r73.mjs                 every template, both profiles
 *   node scripts/check-preview-modal-r73.mjs clothing merch  those only
 *   PROFILE=4g node scripts/check-preview-modal-r73.mjs       one profile
 *   SAVE_BEFORE=1 ...   writes the numbers to scripts/check-preview-modal-r73.before.json
 *
 * With a before file the report puts each number beside the one it had.
 */
import { createRequire } from "node:module"
import http2 from "node:http2"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { brotliCompressSync, constants as Z } from "node:zlib"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { extname, join, normalize } from "node:path"
import { appCss, interFaces } from "./probe-css.mjs"
import { codeTemplates } from "./template-preview-versions.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const sharp = require("sharp")
const { getPathMatch } = require("next/dist/shared/lib/router/utils/path-match")

const root = process.cwd()
const pub = join(root, "public")
const MAIN = "storelib.com"
const BEFORE_FILE = join(root, "scripts/check-preview-modal-r73.before.json")
const PROFILES = { "10mbps": { mbps: 10, rtt: 40 }, "4g": { mbps: 4, rtt: 100 } }
const chosenProfiles = process.env.PROFILE ? process.env.PROFILE.split(",") : Object.keys(PROFILES)
const HOVER_MS = 250
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const TMP = mkdtempSync(join(tmpdir(), "storelib-r73-"))

/* ── The templates ───────────────────────────────────────────────────── */
const ALL = codeTemplates(root)
const asked = process.argv.slice(2).filter((a) => !a.startsWith("-"))
const SLUGS = asked.length ? ALL.filter((t) => asked.includes(t.slug)) : ALL

/* ── Headers, as next.config.mjs gives them ──────────────────────────── */
const config = (await import(join(root, "next.config.mjs"))).default
const rules = (await config.headers()).map((r) => ({ ...r, match: getPathMatch(r.source, { strict: true, removeUnnamedParams: true }) }))
function headersFor(pathname, host, search) {
  const out = {}
  for (const r of rules) {
    if (!r.match(pathname)) continue
    const ok = (r.has ?? []).every((h) => (h.type === "host" ? new RegExp(`^${h.value}$`).test(host) : h.type === "query" ? new URLSearchParams(search).has(h.key) && (h.value === undefined || new RegExp(`^${h.value}$`).test(new URLSearchParams(search).get(h.key))) : false))
    const miss = (r.missing ?? []).some((h) => (h.type === "host" ? new RegExp(`^${h.value}$`).test(host) : h.type === "query" ? new URLSearchParams(search).has(h.key) : false))
    if (!ok || miss) continue
    for (const h of r.headers) out[h.key.toLowerCase()] = h.value
  }
  /* What Vercel sends for a file in public/ that nothing gave a lifetime. */
  if (!out["cache-control"]) out["cache-control"] = "public, max-age=0, must-revalidate"
  return out
}

/* ── The probe page ──────────────────────────────────────────────────── */
async function buildProbe() {
  const css = (await appCss(root, join(root, "app/globals.css"))) + "\n" + interFaces(root)
  const stubs = join(TMP, "stubs")
  mkdirSync(stubs, { recursive: true })
  writeFileSync(join(stubs, "link.jsx"), `import React from "react"\nexport default function Link({ href, children, prefetch, replace, scroll, ...rest }) { return React.createElement("a", { href: String(href), ...rest }, children) }\nexport const useLinkStatus = () => ({ pending: false })\n`)
  writeFileSync(join(stubs, "navigation.js"), `export const usePathname = () => window.location.pathname\nexport const useRouter = () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} })\nexport const useSearchParams = () => new URLSearchParams(window.location.search)\n`)
  writeFileSync(join(stubs, "toast.js"), `export const useToast = () => ({ toast(t) { (window.__toasts = window.__toasts || []).push(t.title) } })\n`)
  writeFileSync(join(stubs, "navbar.js"), `export const startNavigationLoading = () => {}\nexport const NavigationLoadingBar = () => null\n`)
  const out = join(TMP, "live.js")
  execFileSync(join(root, "node_modules/.bin/esbuild"), [join(root, "scripts/render-theme-popup-probe.tsx"), "--bundle", "--format=iife", "--platform=browser", "--jsx=automatic", "--log-level=error", "--minify", `--outfile=${out}`,
    '--banner:js=var process=globalThis.process||{env:{NODE_ENV:"production"},browser:true,versions:{},platform:"browser",cwd:function(){return "/"},nextTick:function(f){setTimeout(f,0)}};globalThis.process=process;',
    '--define:process.env.NODE_ENV="production"', "--loader:.css=empty", "--loader:.svg=dataurl", "--loader:.png=dataurl",
    `--alias:next/link=${join(stubs, "link.jsx")}`, `--alias:next/navigation=${join(stubs, "navigation.js")}`, `--alias:@/hooks/use-toast=${join(stubs, "toast.js")}`, `--alias:@/components/app/navigation-loading-bar=${join(stubs, "navbar.js")}`, `--alias:@=${root}`], { stdio: ["ignore", "ignore", "inherit"], cwd: root, env: { ...process.env, NODE_PATH: join(root, "node_modules") } })
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}</style><style>*{box-sizing:border-box}html,body{height:100%;margin:0;overflow:hidden}body{background:#f8f9fa;font-family:Inter,system-ui,sans-serif}#root{height:100dvh}</style>`
  return { js: readFileSync(out), html: `<!doctype html><html><head>${head}</head><body><div id="root"></div><script src="/live.js"></script></body></html>` }
}

/* ── The server: HTTP/2, one throttled line ──────────────────────────── */
function certificate() {
  const key = join(TMP, "key.pem")
  const crt = join(TMP, "crt.pem")
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", key, "-out", crt, "-days", "2", "-subj", `/CN=${MAIN}`, "-addext", `subjectAltName=DNS:${MAIN},DNS:www.${MAIN}`], { stdio: "ignore" })
  const der = execFileSync("sh", ["-c", `openssl x509 -in ${crt} -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64`]).toString().trim()
  return { key: readFileSync(key), cert: readFileSync(crt), spki: der }
}
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".avif": "image/avif", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".mp4": "video/mp4" }
const TEXT = /^(text\/|application\/json|image\/svg)/
const brCache = new Map()
const imgCache = new Map()
const line = { bps: Infinity, rtt: 0, freeAt: 0 }
const log = []
let inflight = 0
async function send(stream, status, headers, body, throttled, entry) {
  inflight++
  try {
    if (throttled) {
      const s = stream.session
      if (s && !s.__ready) s.__ready = performance.now() + 2 * line.rtt
      const wait = Math.max(0, (s?.__ready ?? 0) - performance.now()) + line.rtt
      await sleep(wait)
    }
    if (stream.destroyed) return
    stream.respond({ ":status": status, ...headers })
    if (!body || !body.length) return stream.end()
    const CHUNK = 8192
    for (let i = 0; i < body.length; i += CHUNK) {
      const piece = body.subarray(i, i + CHUNK)
      if (throttled && Number.isFinite(line.bps)) {
        const now = performance.now()
        const start = Math.max(now, line.freeAt)
        line.freeAt = start + (piece.length * 8 * 1000) / line.bps
        if (line.freeAt - now > 1) await sleep(line.freeAt - now)
      }
      if (stream.destroyed) return
      stream.write(piece)
      entry.bytes += piece.length
    }
    stream.end()
  } finally {
    inflight--
    entry.done = Date.now()
  }
}
async function optimized(url, accept) {
  const src = url.searchParams.get("url") ?? ""
  const w = Number(url.searchParams.get("w"))
  const q = Number(url.searchParams.get("q") ?? 75)
  const file = normalize(join(pub, decodeURIComponent(src.split("?")[0])))
  if (!file.startsWith(pub) || !existsSync(file)) return null
  const avif = /image\/avif/.test(accept ?? "")
  const key = `${file}|${w}|${q}|${avif}`
  if (!imgCache.has(key)) {
    const cached = join(root, "node_modules/.cache/r73-optimizer", createHash("sha1").update(key + statSync(file).mtimeMs).digest("hex") + (avif ? ".avif" : ".webp"))
    if (existsSync(cached)) imgCache.set(key, readFileSync(cached))
    else {
      const img = sharp(file).resize({ width: w, withoutEnlargement: true })
      const buf = avif ? await img.avif({ quality: Math.round(q * 0.62), effort: 2 }).toBuffer() : await img.webp({ quality: q }).toBuffer()
      mkdirSync(join(cached, ".."), { recursive: true })
      writeFileSync(cached, buf)
      imgCache.set(key, buf)
    }
  }
  return { body: imgCache.get(key), type: avif ? "image/avif" : "image/webp" }
}
async function startServer(probe) {
  const { key, cert, spki } = certificate()
  const server = http2.createSecureServer({ key, cert, allowHTTP1: false, settings: { maxConcurrentStreams: 256 } })
  if (process.env.R73_DEBUG) {
    server.on("tlsClientError", (e) => console.log("tls", e.message))
    server.on("sessionError", (e) => console.log("session", e.message))
    server.on("secureConnection", (s) => console.log("tls ok", s.alpnProtocol))
  }
  server.on("sessionError", () => {})
  server.on("stream", async (stream, h) => {
    /* A page closed while a file was on its way. */
    stream.on("error", () => {})
    const host = String(h[":authority"] ?? "").replace(/:\d+$/, "")
    const url = new URL(h[":path"], `https://${host}`)
    const entry = { t: Date.now(), host, path: url.pathname + url.search, status: 0, bytes: 0, done: 0, type: "" }
    log.push(entry)
    const respond = (status, headers, body, throttled = true) => {
      entry.status = status
      entry.type = headers["content-type"] ?? ""
      return send(stream, status, headers, body, throttled, entry).catch(() => {})
    }
    if (url.pathname === "/live.js") return respond(200, { "content-type": "text/javascript" }, probe.js, false)
    if (url.pathname === "/app/website-builder") return respond(200, { "content-type": "text/html; charset=utf-8" }, Buffer.from(probe.html), false)
    if (url.pathname.startsWith("/api/")) return respond(404, { "content-type": "application/json" }, Buffer.from("{}"), false)
    if (url.pathname === "/_next/image") {
      const img = await optimized(url, h.accept)
      if (!img) return respond(404, {}, null)
      const etag = `"${createHash("sha1").update(img.body).digest("hex").slice(0, 16)}"`
      const hd = { "content-type": img.type, "cache-control": "public, max-age=31536000, must-revalidate", vary: "Accept", etag }
      if (h["if-none-match"] === etag) return respond(304, hd, null)
      return respond(200, hd, img.body)
    }
    const file = normalize(join(pub, decodeURIComponent(url.pathname)))
    if (!file.startsWith(pub) || !existsSync(file) || statSync(file).isDirectory()) return respond(404, { "access-control-allow-origin": "*" }, null)
    const type = TYPES[extname(file)] ?? "application/octet-stream"
    const hd = { ...headersFor(url.pathname, host, url.search), "content-type": type }
    /* Where the frame's policy names storelib.com, it is this server's port. */
    if (hd["content-security-policy"]) hd["content-security-policy"] = hd["content-security-policy"].replace(/https:\/\/((?:www\.)?storelib\.com)/g, `https://$1:${server.address().port}`)
    const raw = readFileSync(file)
    const etag = `"${createHash("sha1").update(raw).digest("hex").slice(0, 16)}"`
    hd.etag = etag
    if (h["if-none-match"] === etag) return respond(304, hd, null)
    let body = raw
    if (TEXT.test(type) && /\bbr\b/.test(h["accept-encoding"] ?? "")) {
      if (!brCache.has(file)) brCache.set(file, brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 9 } }))
      body = brCache.get(file)
      hd["content-encoding"] = "br"
    }
    return respond(200, hd, body)
  })
  await new Promise((r) => server.listen(0, "127.0.0.1", r))
  return { server, spki, port: server.address().port }
}

/* ── The browser ─────────────────────────────────────────────────────── */
function probeScript() {
  if (window.top !== window) {
    /* In a website's frame: when its first screen is complete, the shim's own test (build-template-previews.ts whenDrawn), and what it waited on. */
    const f = (window.__f = { dcl: 0, ok: 0, blockers: [] })
    document.addEventListener("DOMContentLoaded", () => {
      f.dcl = performance.now()
      const tick = () => {
        const vh = innerHeight
        const vw = innerWidth
        const waits = []
        for (const g of document.images) {
          const r = g.getBoundingClientRect()
          if (r.width < 2 || r.height < 2 || r.top >= vh || r.bottom <= 0 || r.left >= vw || r.right <= 0) continue
          if (!g.complete) waits.push(`${(g.currentSrc || g.src || "").split("/").pop()} ${g.loading}`)
        }
        if (document.fonts?.status === "loading") waits.push("fonts")
        if (!waits.length) return void (f.ok = performance.now())
        f.blockers = waits
        if (performance.now() - f.dcl < 6000) setTimeout(tick, 50)
      }
      tick()
    })
    return
  }
  const m = (window.__m = { press: 0, picture: 0, live: 0, frames: [] })
  addEventListener("pointerdown", (e) => {
    if (!e.target.closest?.("[data-template-preview]")) return
    m.press = performance.now()
    m.picture = 0
    m.live = 0
  }, true)
  const loop = (t) => {
    m.frames.push(t)
    if (m.frames.length > 6000) m.frames.splice(0, 3000)
    if (m.press && !m.picture && document.querySelector("[data-preview-blur='shown'],[data-preview-picture='shown']")) m.picture = performance.now()
    if (m.press && !m.live && document.querySelector("[data-preview-live='ready']")) m.live = performance.now()
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
const gapsBetween = (frames, from, to) => {
  const fs = frames.filter((t) => t >= from && t <= to)
  let max = 0
  for (let i = 1; i < fs.length; i++) max = Math.max(max, fs[i] - fs[i - 1])
  return Math.round(max)
}
async function quiet(ms = 600, limit = 60_000) {
  const end = Date.now() + limit
  let still = 0
  while (Date.now() < end) {
    if (inflight === 0) still += 50
    else still = 0
    if (still >= ms) return
    await sleep(50)
  }
}

async function openPage(browser, origin, { phone = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(probeScript)
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
  await page.goto(`${origin}/app/website-builder?covers=real`, { waitUntil: "load", timeout: 120_000 })
  await page.waitForSelector("[data-wb-page]")
  await quiet()
  return { ctx, page, errors }
}
async function cardFor(page, slug) {
  let sel = `[data-theme-grid] [data-template-card='${slug}'] [data-template-preview]`
  if (!(await page.$(sel))) {
    await page.click("[data-theme-marketplace-open='heading']")
    await page.waitForSelector("[data-themes-grid]")
    await sleep(700)
    sel = `[data-themes-grid] [data-template-card='${slug}'] [data-template-preview]`
  }
  await page.$eval(sel, (el) => el.scrollIntoView({ block: "center" }))
  await sleep(300)
  return sel
}
/** One open of a template's preview: press to picture, press to live, bytes, the longest frame gap. */
async function measureOpen(page, slug, { tap = false, rest = HOVER_MS } = {}) {
  const sel = await cardFor(page, slug)
  await quiet(400)
  const box = await (await page.$(sel)).boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  if (!tap) {
    await page.mouse.move(x, y, { steps: 3 })
    await sleep(rest)
  }
  const at = log.length
  const t0 = Date.now()
  if (tap) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  let timedOut = false
  await page.waitForFunction(() => window.__m.live > 0, null, { timeout: 60_000, polling: 50 }).catch(() => (timedOut = true))
  const m = await page.evaluate(() => ({ press: window.__m.press, picture: window.__m.picture, live: window.__m.live }))
  const liveMs = m.live ? Math.round(m.live - m.press) : null
  const until = t0 + (liveMs ?? 60_000)
  const window_ = log.slice(at).filter((e) => e.t <= until)
  await sleep(500)
  const frames = await page.evaluate(() => window.__m.frames)
  const entries = log.slice(at)
  if (process.env.R73_WATERFALL) {
    const f = page.frames().find((x) => x.url().includes("/theme-previews/") && x.parentFrame() === page.mainFrame())
    const nav = f ? await f.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { f: window.__f, origin: performance.timeOrigin, resp: n.responseEnd, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null } }).catch((e) => String(e)) : null
    const top = await page.evaluate(() => performance.timeOrigin + window.__m.press)
    if (nav && typeof nav === "object") console.log(`      frame (ms after the press): response ${Math.round(nav.origin + nav.resp - top)}, first paint ${nav.fcp === null ? "-" : Math.round(nav.origin + nav.fcp - top)}, DOMContentLoaded ${Math.round(nav.origin + nav.dcl - top)}, load ${Math.round(nav.origin + nav.load - top)}, first screen complete ${nav.f?.ok ? Math.round(nav.origin + nav.f.ok - top) : "never"} ${nav.f?.ok ? "" : JSON.stringify(nav.f?.blockers)}`)
  }
  if (process.env.R73_WATERFALL) for (const e of entries.filter((x) => x.t <= until + 500)) console.log(`      ${String(e.t - t0).padStart(5)} ${String((e.done || Date.now()) - t0).padStart(5)} ${String(e.status).padStart(3)} ${kb(e.bytes).padStart(7)} ${e.host.startsWith("www") ? "www " : ""}${e.path.slice(0, 110)}`)
  const doc = entries.find((e) => e.path.startsWith(`/theme-previews/${slug}/index.html`) && e.host.startsWith("www"))
  const result = {
    /* When the website's own page was asked for (none: it came from the browser's cache). */
    frameAt: doc ? doc.t - t0 : null,
    picture: m.picture ? Math.round(m.picture - m.press) : null,
    live: liveMs,
    bytes: window_.reduce((n, e) => n + e.bytes, 0),
    requests: window_.length,
    jank: gapsBetween(frames, m.press, (m.live || m.press + 3000) + 300),
    timedOut,
    missing: entries.filter((e) => e.status >= 400).map((e) => e.path),
  }
  return result
}
async function closePreview(page) {
  await page.keyboard.press("Escape")
  await page.waitForFunction(() => !document.querySelector("[data-theme-preview][data-state='open']"), null, { timeout: 5000 }).catch(() => {})
  await sleep(400)
}
async function measureSwitch(page) {
  const out = {}
  for (const d of ["phone", "desktop"]) {
    const btn = await page.$(`[data-preview-device='${d}']`)
    if (!btn) return null
    const t = await page.evaluate(() => performance.now())
    await btn.click()
    /* Back on show: the frame's own fades are over. */
    const back = await page.waitForFunction(() => {
      const f = document.querySelector("[data-preview-page='front']")
      return f && f.getAnimations().length === 0 && document.querySelector("[data-theme-preview]")?.getAttribute("data-device") ? performance.now() : 0
    }, null, { timeout: 10_000, polling: "raf" }).then((h) => h.jsonValue()).catch(() => 0)
    await sleep(400)
    const frames = await page.evaluate(() => window.__m.frames)
    out[d] = { back: back ? Math.round(back - t) : null, jank: gapsBetween(frames, t, t + 800) }
  }
  return out
}
async function measureScroll(page) {
  const stage = await (await page.$("[data-preview-stage]")).boundingBox()
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2)
  const t = await page.evaluate(() => performance.now())
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 240)
    await sleep(40)
  }
  await sleep(300)
  const frames = await page.evaluate(() => window.__m.frames)
  return { jank: gapsBetween(frames, t, t + 1200) }
}

/* ── Every template's home page, on its own ──────────────────────────── */
async function checkEvery(browser, origin) {
  const www = origin.replace("://", "://www.")
  const out = []
  for (const t of ALL) {
    for (const [device, viewport] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]]) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: device === "phone", hasTouch: device === "phone" })
      const page = await ctx.newPage()
      const errors = []
      const missing = []
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)))
      page.on("response", (r) => {
        if (r.status() >= 400) missing.push(new URL(r.url()).pathname)
      })
      await page.goto(`${www}/theme-previews/${t.slug}/index.html`, { waitUntil: "load", timeout: 60_000 }).catch((e) => errors.push(String(e).slice(0, 160)))
      await sleep(900)
      const png = await page.screenshot({ type: "png" })
      const stats = await sharp(png).stats()
      const spread = stats.channels.slice(0, 3).reduce((n, c) => n + c.stdev, 0) / 3
      const text = await page.evaluate(() => document.body?.innerText.trim().length ?? 0)
      out.push({ slug: t.slug, device, errors, missing, blank: spread < 4 || text < 40, spread: Math.round(spread) })
      await ctx.close()
    }
  }
  return out
}

/* ── Static numbers ──────────────────────────────────────────────────── */
function staticNumbers() {
  const size = (p) => (existsSync(p) ? statSync(p).size : 0)
  const home = ALL.map((t) => {
    const f = join(pub, "theme-previews", t.slug, "index.html")
    const raw = existsSync(f) ? readFileSync(f) : Buffer.alloc(0)
    return { slug: t.slug, raw: raw.length, br: raw.length ? brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 9 } }).length : 0 }
  })
  const du = Number(execFileSync("du", ["-sb", join(pub, "theme-previews")]).toString().split(/\s/)[0])
  const record = existsSync(join(root, "lib/themes/template-preview-versions.json")) ? JSON.parse(readFileSync(join(root, "lib/themes/template-preview-versions.json"), "utf8")) : null
  const sample = ["/theme-previews/clothing/index.html", ...(record ? [`/theme-previews/clothing/index.html?v=${record.clothing.site}`] : []), "/theme-previews/_base/a/x.css", "/themes/materia/clothing.webp", "/themes/materia/seo/clothing/x-card-480.webp", ...(record ? [`/themes/materia/seo/clothing/x-card-480.webp?v=${record.clothing.pictures}`] : [])]
  return { folder: du, home, headers: Object.fromEntries(sample.map((p) => [p, headersFor(p.split("?")[0], `www.${MAIN}`, p.split("?")[1] ?? "")["cache-control"]])), size }
}

/* ── Run ─────────────────────────────────────────────────────────────── */
const median = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b)
  return v.length ? v[Math.floor(v.length / 2)] : null
}
const p90 = (xs) => {
  const v = xs.filter((x) => x !== null).sort((a, b) => a - b)
  return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * 0.9))] : null
}
const kb = (n) => (n === null ? "-" : `${Math.round(n / 1024)} KB`)

const probe = await buildProbe()
const { server, spki, port } = await startServer(probe)
const origin = `https://${MAIN}:${port}`
const browser = await chromium.launch({ headless: true, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy/i.test(k))), args: ["--no-sandbox", "--no-proxy-server", "--disable-gpu", "--hide-scrollbars", `--host-resolver-rules=MAP ${MAIN} 127.0.0.1, MAP www.${MAIN} 127.0.0.1`, `--ignore-certificate-errors-spki-list=${spki}`] })
const report = { at: new Date().toISOString(), static: null, profiles: {}, every: null }
try {
  const s = staticNumbers()
  report.static = { folderMB: +(s.folder / 1048576).toFixed(1), homeBrKB: { median: Math.round(median(s.home.map((h) => h.br)) / 1024), max: Math.round(Math.max(...s.home.map((h) => h.br)) / 1024) }, homeRawKB: { median: Math.round(median(s.home.map((h) => h.raw)) / 1024), max: Math.round(Math.max(...s.home.map((h) => h.raw)) / 1024) }, cacheControl: s.headers }
  for (const name of chosenProfiles) {
    const prof = PROFILES[name]
    line.bps = prof.mbps * 1e6
    line.rtt = prof.rtt
    const rows = []
    console.log(`\n${name}: ${prof.mbps} Mbps, ${prof.rtt}ms round trip. An empty cache, a 250ms rest on the card, then the press.\n`)
    console.log("  template                 picture    live     bytes   reqs  jank")
    for (const t of SLUGS) {
      const { ctx, page, errors } = await openPage(browser, origin)
      const r = await measureOpen(page, t.slug)
      if (t === SLUGS[0]) {
        r.switch = await measureSwitch(page)
        r.scroll = await measureScroll(page)
        await closePreview(page)
        /* A second template in the same tab. */
        const other = SLUGS.find((x) => x !== t) ?? ALL.find((x) => x.slug !== t.slug)
        r.second = { slug: other.slug, ...(await measureOpen(page, other.slug)) }
      }
      r.errors = errors
      rows.push({ slug: t.slug, ...r })
      console.log(`  ${t.slug.padEnd(22)} ${String(r.picture ?? "-").padStart(7)}ms ${String(r.live ?? "-").padStart(6)}ms ${kb(r.bytes).padStart(9)} ${String(r.requests).padStart(5)} ${String(r.jank).padStart(5)}ms${r.timedOut ? "  TIMED OUT" : ""}${r.missing.length ? `  missing: ${r.missing.slice(0, 3).join(", ")}` : ""}`)
      await ctx.close()
      line.freeAt = 0
    }
    /* A phone: a tap on the card. */
    const phoneRows = []
    for (const t of SLUGS.slice(0, 3)) {
      const { ctx, page } = await openPage(browser, origin, { phone: true })
      phoneRows.push({ slug: t.slug, ...(await measureOpen(page, t.slug, { tap: true })) })
      await ctx.close()
    }
    const first = rows[0]
    report.profiles[name] = {
      rows,
      phone: phoneRows,
      summary: {
        picture: { median: median(rows.map((r) => r.picture)), p90: p90(rows.map((r) => r.picture)) },
        live: { median: median(rows.map((r) => r.live)), p90: p90(rows.map((r) => r.live)) },
        bytes: { median: median(rows.map((r) => r.bytes)) },
        jank: { median: median(rows.map((r) => r.jank)), max: Math.max(...rows.map((r) => r.jank)) },
        second: first.second ? { slug: first.second.slug, picture: first.second.picture, live: first.second.live, bytes: first.second.bytes } : null,
        phone: { picture: median(phoneRows.map((r) => r.picture)), live: median(phoneRows.map((r) => r.live)) },
        switch: first.switch,
        scroll: first.scroll,
      },
    }
    const sm = report.profiles[name].summary
    console.log(`\n  median: the picture after ${sm.picture.median}ms (90th ${sm.picture.p90}), live after ${sm.live.median}ms (90th ${sm.live.p90}), ${kb(sm.bytes.median)} to live, longest frame gap ${sm.jank.median}ms (worst ${sm.jank.max})`)
    if (sm.second) console.log(`  a second template (${sm.second.slug}) in the same tab: picture ${sm.second.picture}ms, live ${sm.second.live}ms, ${kb(sm.second.bytes)}`)
    console.log(`  on a phone, a tap: picture ${sm.phone.picture}ms, live ${sm.phone.live}ms`)
    if (sm.switch) console.log(`  Phone: back on show ${sm.switch.phone.back}ms, longest gap ${sm.switch.phone.jank}ms; Desktop: ${sm.switch.desktop.back}ms, ${sm.switch.desktop.jank}ms`)
    console.log(`  scrolling the website: longest gap ${sm.scroll.jank}ms`)
  }
  if (!asked.length || process.env.EVERY === "1") {
    line.bps = Infinity
    line.rtt = 0
    console.log("\nEvery template's home page on its own, 1280 and 390 wide")
    report.every = await checkEvery(browser, origin)
    const bad = report.every.filter((e) => e.errors.length || e.missing.length || e.blank)
    for (const b of bad) console.log(`  ${b.slug} ${b.device}: ${b.blank ? `BLANK (spread ${b.spread}) ` : ""}${b.missing.length ? `missing ${b.missing.slice(0, 4).join(", ")} ` : ""}${b.errors.length ? `errors ${b.errors.slice(0, 2).join(" | ")}` : ""}`)
    console.log(`  ${report.every.length - bad.length} of ${report.every.length} draw with nothing missing and no script error`)
  }
} finally {
  await browser.close()
  server.close()
  rmSync(TMP, { recursive: true, force: true })
}

/* ── Before and after ────────────────────────────────────────────────── */
console.log(`\nStatic: public/theme-previews ${report.static.folderMB} MB; a home page ${report.static.homeRawKB.median} KB (${report.static.homeBrKB.median} KB brotli), the largest ${report.static.homeRawKB.max} KB (${report.static.homeBrKB.max} KB)`)
for (const [p, v] of Object.entries(report.static.cacheControl)) console.log(`  ${p.padEnd(44)} ${v}`)
if (process.env.SAVE_BEFORE === "1") {
  writeFileSync(BEFORE_FILE, JSON.stringify(report, null, 1) + "\n")
  console.log(`\nwrote ${BEFORE_FILE}`)
} else if (existsSync(BEFORE_FILE)) {
  const before = JSON.parse(readFileSync(BEFORE_FILE, "utf8"))
  console.log("\nBefore and after (median over the templates measured)")
  for (const name of Object.keys(report.profiles)) {
    const a = report.profiles[name].summary
    const b = before.profiles[name]?.summary
    if (!b) continue
    const row = (label, x, y, unit = "ms") => console.log(`  ${name.padEnd(7)} ${label.padEnd(30)} ${String(y ?? "-").padStart(8)}${unit} -> ${String(x ?? "-").padStart(8)}${unit}`)
    row("first picture", a.picture.median, b.picture.median)
    row("first picture, 90th", a.picture.p90, b.picture.p90)
    row("live website", a.live.median, b.live.median)
    row("live website, 90th", a.live.p90, b.live.p90)
    row("bytes to live", Math.round(a.bytes.median / 1024), Math.round(b.bytes.median / 1024), " KB")
    row("longest frame gap", a.jank.median, b.jank.median)
    if (a.second && b.second) row(`second template live`, a.second.live, b.second.live)
    row("phone tap, picture", a.phone.picture, b.phone.picture)
    row("phone tap, live", a.phone.live, b.phone.live)
  }
  console.log(`  folder ${before.static.folderMB} MB -> ${report.static.folderMB} MB`)
}
writeFileSync(join(process.env.R73_OUT ?? tmpdir(), "check-preview-modal-r73.json"), JSON.stringify(report, null, 1))
