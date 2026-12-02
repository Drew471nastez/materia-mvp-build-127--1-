/**
 * ===========================================================================
 *  ROUND 78: EVERY PICTURE OF EVERY TEMPLATE, MEASURED AS IT IS DRAWN
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-live-pictures-r78.mjs
 *     TEMPLATES=clothing,merch   which templates (listing slugs; default: all 37)
 *     PAGES=home,collection,product
 *     WIDTHS=390,1440
 *     JOBS=4                     templates measured at once
 *     RTT=40 KBPS=2500           the connection (round trip ms, download KB/s)
 *     OUT=<file>                 the results as JSON
 *
 * Each template is drawn as a live website draws it (the compat engine's
 * answer() and the live route's page passes, as check-live-smooth-r77.mjs
 * does), on a local port. /_next/image is answered by a resize of its own
 * here (sharp, WebP at the asked quality), so a file is as wide as the
 * optimizer would make it and its bytes are near what a visitor downloads.
 *
 * Phone: 390x844 at 3x. Desktop: 1440x900 at 1x, where an oversized file
 * shows most. For every <img> drawn (scrolled through, so lazy ones load):
 *
 *   oversize   the file is over 1.6x as wide as drawn x density, and 200px more
 *   unsized    no width/height, no aspect-ratio and not placed in a box
 *              (absolute, or object-fit in a sized frame): the page moves
 *              when it arrives
 *   nosrcset   one sized file, no srcset
 *   sizes      a srcset whose choice is over 1.6x what is drawn while a
 *              smaller candidate would do (sizes says too much), or with no
 *              candidate small enough (nosmall)
 *   eagerlow   not lazy and its top more than a screen and a half down
 *   lcp        the largest paint is a picture without fetchpriority=high, or lazy
 *   pops       drawn in the first screen, arrives after the first paint, and
 *              has no ground under it (no background, no fade)
 *
 * And per page: picture KB before load and in all, CLS, LCP.
 */
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { get } from "node:http"
import puppeteer from "puppeteer-core"
import sharp from "sharp"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES } from "../lib/themes/marketplace-shared.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const ALL = CODE_TEMPLATES.map((t) => t.slug)
const TEMPLATES = (process.env.TEMPLATES ?? ALL.join(",")).split(",").filter(Boolean)
const PAGES = (process.env.PAGES ?? "home,collection,product").split(",")
const WIDTHS = (process.env.WIDTHS ?? "390,1440").split(",").map(Number)
const JOBS = Number(process.env.JOBS ?? 4)
const RTT = Number(process.env.RTT ?? 40)
const KBPS = Number(process.env.KBPS ?? 2500)
const OUT = process.env.OUT ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function asLive(html) {
  let h = readierFirstLoad(html).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  return withSharedHead(h).html
}

/* /_next/image as the optimizer answers it: the file at the asked width (never wider than the original), WebP. */
const resized = new Map()
function fetchLocal(base, path) {
  return new Promise((resolve, reject) => {
    const go = (p, n) => get(base + p, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && n < 3) { res.resume(); return go(res.headers.location, n + 1) }
      const chunks = []
      res.on("data", (c) => chunks.push(c))
      res.on("end", () => resolve({ status: res.statusCode, type: String(res.headers["content-type"] ?? ""), body: Buffer.concat(chunks) }))
    }).on("error", reject)
    go(path, 0)
  })
}
function imageRoute(state) {
  return (url, _req, res) => {
    if (url.pathname !== "/_next/image") return false
    const to = url.searchParams.get("url") ?? ""
    const w = Number(url.searchParams.get("w")) || 640
    const q = Number(url.searchParams.get("q")) || 75
    const key = `${to}|${w}|${q}`
    ;(async () => {
      let out = resized.get(key)
      if (!out) {
        const src = await fetchLocal(state.base, to.startsWith("/") ? to : "/__nothing")
        if (src.status !== 200 || /svg|gif/.test(src.type)) out = { status: src.status, type: src.type, body: src.body }
        else {
          const img = sharp(src.body)
          const meta = await img.metadata()
          const body = await img.resize({ width: Math.min(w, meta.width ?? w), withoutEnlargement: true }).webp({ quality: q }).toBuffer()
          out = { status: 200, type: "image/webp", body }
        }
        resized.set(key, out)
      }
      res.writeHead(out.status, { "Content-Type": out.type, "Cache-Control": "public, max-age=31536000, immutable", Vary: "Accept" })
      res.end(out.body)
    })().catch((e) => { res.writeHead(500); res.end(String(e)) })
    return true
  }
}

/* Read inside every document from its first script. */
const RECORDER = `(() => {
  if (window.__r78) return;
  const R = window.__r78 = { cls: 0, clsLoad: 0, lcp: null, lcpEl: null, loadAt: null, firstPaint: null, done: {} };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { R.lcp = Math.round(e.startTime); R.lcpEl = e.element || null; } }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { R.cls += e.value; if (R.loadAt === null) R.clsLoad += e.value; } }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') R.firstPaint = e.startTime; }).observe({ type: 'paint', buffered: true }); } catch (e) {}
  addEventListener('load', () => { R.loadAt = Math.round(performance.now()); }, { once: true });
  /* When each picture finished, and what the page wrote on it before any script turned it. */
  const seen = new WeakSet();
  const watch = () => {
    for (const img of document.images) {
      if (seen.has(img)) continue;
      seen.add(img);
      img.__r78 = { loading: img.getAttribute('loading'), fetchpriority: img.getAttribute('fetchpriority'), top: null };
      const fin = () => { if (img.__r78.doneAt === undefined) img.__r78.doneAt = performance.now(); };
      if (img.complete && img.naturalWidth) fin(); else img.addEventListener('load', fin, { once: true });
    }
  };
  new MutationObserver(watch).observe(document, { childList: true, subtree: true });
  addEventListener('DOMContentLoaded', () => { watch(); for (const img of document.images) { const r = img.getBoundingClientRect(); img.__r78.top = r.width || r.height ? r.top + scrollY : null; } });
})();`

/* After the page has loaded and been scrolled through: every picture, measured. */
const READ = async () => {
  const R = window.__r78
  const dpr = devicePixelRatio, vw = innerWidth, vh = innerHeight
  const res = performance.getEntriesByType("resource")
  const isPic = (e) => e.initiatorType === "img" || /\/_next\/image|\/__media\/|\/__product\/|\.(webp|avif|jpe?g|png)(\?|$)/i.test(e.name)
  const pics = res.filter(isPic)
  const kb = (list) => Math.round(list.reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), 0) / 1024)
  const ground = (el) => {
    for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) {
      const cs = getComputedStyle(n)
      if (cs.backgroundImage !== "none") return true
      const c = cs.backgroundColor
      if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c) && i > 0) {
        /* A ground under the picture only counts when it is about the picture's box, not the page's. */
        const a = n.getBoundingClientRect(), b = el.getBoundingClientRect()
        if (a.width <= b.width * 1.5 + 4 && a.height <= b.height * 1.5 + 4) return true
      }
      if (i === 0 && c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) return true
      if (i === 0 && /opacity/.test(cs.transitionProperty) && parseFloat(cs.transitionDuration) > 0) return true
    }
    return false
  }
  const candidates = (img) => (img.getAttribute("srcset") || "").split(/,\s+(?=[^\s])/).map((p) => { const [u, d] = p.trim().split(/\s+/); return { u, w: d && d.endsWith("w") ? parseInt(d) : null } }).filter((c) => c.u && c.w)
  /* An <img>'s naturalWidth is the file's width over the density its srcset chose: the file itself is read once more, alone. */
  const trueW = new Map()
  await Promise.all([...new Set([...document.images].map((i) => i.currentSrc).filter(Boolean))].map((src) => new Promise((done) => { const i = new Image(); i.onload = () => { trueW.set(src, i.naturalWidth); done() }; i.onerror = () => done(); i.src = src })))
  const kbEarlyNow = kb(pics.filter((e) => R.loadAt === null || e.responseEnd <= R.loadAt)), kbAllNow = kb(pics), filesNow = pics.length
  const fileW = (img) => ({ w: trueW.get(img.currentSrc) || img.naturalWidth, natural: trueW.get(img.currentSrc) || img.naturalWidth })
  const out = []
  for (const img of document.images) {
    const src = img.currentSrc || img.src || ""
    if (!src || /^data:|\.svg(\?|$)|\.gif(\?|$)/i.test(src) || /\.svg|\.gif/i.test(decodeURIComponent(src))) continue
    const r = img.getBoundingClientRect()
    const cs = getComputedStyle(img)
    if (r.width < 24 || r.height < 24 || cs.display === "none" || cs.visibility === "hidden") continue
    if (!img.complete || !img.naturalWidth) continue
    const meta = img.__r78 || {}
    const need = Math.round(r.width * dpr)
    const f = fileW(img)
    const file = Math.min(f.w, f.natural || f.w)
    const name = (() => { try { const u = new URL(src, location.href); return decodeURIComponent(u.searchParams.get("url") || u.pathname).split("/").pop() } catch { return src.slice(-40) } })()
    const where = (img.closest("[id^='shopify-section-']")?.id || "").replace("shopify-section-", "").replace(/^template--[^_]+__/, "").slice(0, 40)
    const issues = []
    const ratio = file / Math.max(1, need)
    if (ratio > 1.6 && file - need > 200) issues.push("oversize")
    const placed = cs.position === "absolute" || cs.position === "fixed" || (cs.objectFit !== "fill" && cs.objectFit !== "")
    const hasDims = img.getAttribute("width") && img.getAttribute("height")
    if (!hasDims && cs.aspectRatio === "auto" && !placed) issues.push("unsized")
    const inPicture = img.parentElement && img.parentElement.tagName === "PICTURE" && img.parentElement.querySelector("source[srcset]")
    const sized = /\/_next\/image/.test(src)
    const cands = candidates(img)
    if (sized && !cands.length && !inPicture) issues.push("nosrcset")
    if (cands.length && file > need * 1.6 && file - need > 200) {
      const smaller = cands.some((c) => c.w >= need && c.w < file * 0.8)
      issues.push(smaller ? "sizes" : "nosmall")
    }
    const top = meta.top
    if (meta.loading !== "lazy" && top !== null && top !== undefined && top > vh * 1.5) issues.push("eagerlow")
    if (top !== null && top !== undefined && top < vh && meta.doneAt !== undefined && R.firstPaint !== null && meta.doneAt > R.firstPaint + 50 && !ground(img)) issues.push("pops")
    out.push({ name, where, drawn: Math.round(r.width), need, file, ratio: Math.round(ratio * 100) / 100, issues, sizes: img.getAttribute("sizes") || "" })
  }
  const lcpImg = R.lcpEl && R.lcpEl.tagName === "IMG" ? R.lcpEl : null
  const lcpMeta = lcpImg ? (lcpImg.__r78 || {}) : null
  const lcpIssue = lcpImg ? (lcpImg.getAttribute("fetchpriority") !== "high" ? "lcp-not-high" : lcpMeta.loading === "lazy" ? "lcp-lazy" : "") : ""
  return {
    lcp: R.lcp, lcpPicture: lcpImg ? (decodeURIComponent(new URL(lcpImg.currentSrc, location.href).searchParams.get("url") || lcpImg.currentSrc).split("/").pop()) : null, lcpIssue,
    cls: Math.round(R.cls * 1000) / 1000, clsLoad: Math.round(R.clsLoad * 1000) / 1000,
    kbEarly: kbEarlyNow, kbAll: kbAllNow, files: filesNow, pictures: out,
  }
}

async function measure(browser, url, width) {
  const phone = width < 600
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  try {
    await page.setViewport(phone ? { width, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { width, height: 900, deviceScaleFactor: 1 })
    page.setDefaultNavigationTimeout(120000)
    await page.evaluateOnNewDocument("window.__name = (f) => f")
    await page.evaluateOnNewDocument(RECORDER)
    const cdp = await page.createCDPSession()
    await cdp.send("Network.enable")
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true })
    if (RTT || KBPS) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS * 1024, uploadThroughput: KBPS * 512 })
    await page.goto(url, { waitUntil: "load" })
    await sleep(1500)
    /* Scrolled through, so every lazy picture is asked for and drawn. */
    const h = await page.evaluate(() => document.documentElement.scrollHeight)
    for (let y = 0; y < h; y += 500) { await page.evaluate((y) => scrollTo(0, y), y); await sleep(120) }
    await sleep(1500)
    await page.evaluate(() => scrollTo(0, 0))
    await sleep(700)
    return await page.evaluate(READ)
  } finally {
    await ctx.close()
  }
}

async function template(browser, slug) {
  const code = CODE_TEMPLATES.find((t) => t.slug === slug)?.template ?? slug
  const imported = await importTemplate(`materia/${code}`)
  const built = auditSite(imported, code, false, { own: true })
  built.site.menus = compatMenus({ "main-menu": { title: "Main menu", links: [{ title: "Home", url: "/" }, { title: "Shop", url: "/collections/all" }] }, footer: { title: "Footer", links: [] } }, Object.keys(built.site.pages))
  const state = { base: "" }
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", code), { post: asLive, route: imageRoute(state), assetCache: "public, max-age=31536000, immutable" })
  state.base = base
  const product = built.site.products[0]
  const handle = product ? String(product.settings.handle ?? product.handle ?? product.settings.url ?? "").replace(/^\/products\//, "") : ""
  const paths = { home: "/", collection: "/collections/all", product: handle ? `/products/${handle}` : null }
  const out = {}
  try {
    for (const p of PAGES) {
      if (!paths[p]) continue
      for (const w of WIDTHS) {
        try { out[`${p} ${w}`] = await measure(browser, base + paths[p], w) } catch (e) { out[`${p} ${w}`] = { error: String(e).slice(0, 200) } }
      }
    }
  } finally {
    server.close()
  }
  return out
}

const KINDS = ["oversize", "unsized", "nosrcset", "sizes", "nosmall", "eagerlow", "pops"]
function summary(pages) {
  const s = { kbAll: 0, kbEarly: 0, cls: 0, lcp: [], lcpIssues: 0, pictures: 0 }
  for (const k of KINDS) s[k] = 0
  for (const r of Object.values(pages)) {
    if (r.error) continue
    s.kbAll += r.kbAll; s.kbEarly += r.kbEarly; s.cls = Math.max(s.cls, r.cls); s.lcp.push(r.lcp); s.pictures += r.pictures.length
    if (r.lcpIssue) s.lcpIssues++
    for (const p of r.pictures) for (const i of p.issues) s[i]++
  }
  return s
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const results = {}
try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: JOBS }, async () => {
    while (queue.length) {
      const slug = queue.shift()
      try {
        results[slug] = await template(browser, slug)
      } catch (e) {
        results[slug] = { error: String(e).slice(0, 300) }
      }
      const s = results[slug].error ? null : summary(results[slug])
      console.log(s ? `${slug.padEnd(22)} ${String(s.pictures).padStart(4)} pictures  ${String(s.kbAll).padStart(6)} KB (${s.kbEarly} before load)  CLS ${s.cls}  LCP ${s.lcp.join("/")}  ${KINDS.map((k) => `${k} ${s[k]}`).join("  ")}  lcp-issues ${s.lcpIssues}` : `${slug} ${results[slug].error}`)
    }
  }))
} finally {
  await browser.close()
}
const total = { kbAll: 0, kbEarly: 0, lcpIssues: 0 }
for (const k of KINDS) total[k] = 0
for (const pages of Object.values(results)) { if (pages.error) continue; const s = summary(pages); for (const k of Object.keys(total)) total[k] += s[k] }
console.log(`\nALL  ${JSON.stringify(total)}`)
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1))
