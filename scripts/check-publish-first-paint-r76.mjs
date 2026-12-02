/**
 * ===========================================================================
 *  ROUND 76: THE FIRST PAINT OF THE HOME PAGE RIGHT AFTER A PUBLISH
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-publish-first-paint-r76.mjs
 *     TEMPLATE=clothing      which Materia template
 *     SERVER=2970,60         the server's time to its first byte, one run each
 *                            (from tests/publish-first-visit-r76.test.ts: the
 *                            first home after a Publish before and after r76)
 *     RTT=60 KBPS=1600       the connection
 *
 * The page is the template drawn by the compat engine with what the live
 * route adds to a document (as scripts/check-live-speed-r75.mjs draws it),
 * served locally; the server's time is held on the document request before
 * it goes out, so first paint is that wait plus everything the browser does
 * after it. Two visitors for each: a first visit (nothing cached) and the
 * owner coming back after Publish (the theme's files already in the
 * browser's cache, as they are: a Publish keeps an unchanged file's address).
 *
 * Also read: whether the first load holds the page for its pictures (the
 * attributes the theme's and Storelib's holds set on <html>), and what
 * blocks the first paint.
 */
import puppeteer from "puppeteer-core"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"

const TEMPLATE = process.env.TEMPLATE ?? "clothing"
const SERVER = (process.env.SERVER ?? "2970,60").split(",").map(Number)
const RTT = Number(process.env.RTT ?? 60)
const KBPS = Number(process.env.KBPS ?? 1600)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function asLive(html) {
  let h = readierFirstLoad(html).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  return withTouchPrefetch(h, { prerender: own })
}

const HOLDS = `(() => { const R = window.__p = { holds: [] }; const de = document.documentElement; const look = () => { const h = [...de.attributes].map((a) => a.name).filter((n) => /wait|arriving|hold/.test(n)).join(","); const last = R.holds.at(-1); if (!last || last[1] !== h) R.holds.push([Math.round(performance.now()), h]); if (performance.now() < 6000) requestAnimationFrame(look) }; requestAnimationFrame(look); new MutationObserver(look).observe(de, { attributes: true }); try { new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) R.lcp = Math.round(e.startTime) }).observe({ type: "largest-contentful-paint", buffered: true }) } catch {} })()`

const imported = await importTemplate(`materia/${TEMPLATE}`)
const built = auditSite(imported, TEMPLATE, false, { own: true })
built.site.extraHead = liveNavigationMarkup()
built.site.extraBodyEnd = liveNavigationEnd()
const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive, assetCache: "public, max-age=31536000, immutable" })
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const rows = []
try {
  for (const serverMs of SERVER) {
    for (const [label, vp, mobile] of [["desktop", { width: 1280, height: 720 }, false], ["phone", { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }, true]]) {
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      await page.setViewport(vp)
      await page.evaluateOnNewDocument(HOLDS)
      const cdp = await page.createCDPSession()
      await cdp.send("Network.enable")
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS * 1024, uploadThroughput: 800 * 1024 })
      if (mobile) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
      let delay = 0
      await page.setRequestInterception(true)
      page.on("request", (r) => {
        if (r.resourceType() === "document" && delay) setTimeout(() => r.continue(), delay)
        else r.continue()
      })
      for (const visit of ["first visit", "owner back after Publish"]) {
        delay = serverMs
        await page.goto(`${base}/?v=${visit.length}`, { waitUntil: "load", timeout: 120000 })
        await sleep(2500)
        const r = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0]
          const fcp = performance.getEntriesByName("first-contentful-paint")[0]
          const fcpAt = fcp ? fcp.startTime : 1e9
          const blocking = performance.getEntriesByType("resource").filter((e) => e.renderBlockingStatus === "blocking" && e.startTime < fcpAt)
          return { ttfb: Math.round(nav.responseStart), html: Math.round(nav.responseEnd), kb: Math.round(nav.encodedBodySize / 1024), fcp: fcp ? Math.round(fcp.startTime) : null, lcp: window.__p.lcp ?? null, holds: window.__p.holds.filter((h) => h[1]).length, blocking: blocking.length, blockingFromWire: blocking.filter((e) => e.transferSize > 0).length }
        })
        rows.push({ serverMs, label, visit, ...r })
        console.log(`server ${String(serverMs).padStart(5)} ms  ${label.padEnd(7)} ${visit.padEnd(25)} ttfb ${r.ttfb}  html done ${r.html} (${r.kb} KB)  first paint ${r.fcp}  lcp ${r.lcp}  holds on <html> ${r.holds}  blocking before paint ${r.blocking} (${r.blockingFromWire} from the wire)`)
      }
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  server.close()
}
/* The first load is never held for its pictures: the holds belong to a page change (r74, r75). */
const held = rows.filter((r) => r.holds > 0)
console.log(held.length ? `FAIL  a first load held on <html>: ${JSON.stringify(held)}` : "ok    no first load is held for its pictures")
process.exit(held.length ? 1 : 0)
