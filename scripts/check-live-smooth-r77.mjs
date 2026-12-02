/**
 * ===========================================================================
 *  ROUND 77: WHAT A LIVE PAGE ASKS FOR BEFORE ITS FIRST SCREEN IS IN
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-live-smooth-r77.mjs
 *     TEMPLATES=merch,clothing,default   which Materia templates
 *     ONLY=a,b           only these journeys (cold-home-phone,
 *                        home-product-phone, collection-product-phone,
 *                        home-product-desktop)
 *     RUNS=2             runs of each journey, each way (median reported)
 *     RTT=60 KBPS=1600   the connection (round trip ms, download KB/s)
 *     CPU=4              CPU slowdown on the phone journeys
 *     OUT=<file>         the results as JSON
 *
 * Round 75's probe (check-live-speed-r75.mjs) found every page of the
 * merch, clothing and default templates with 4 to 14 pictures below the
 * fold loading as if they were on screen. Not the markup: the cards are
 * written lazy. Materia's "pictures ahead of the scroll"
 * (snippets/speed-optimization.liquid) turned every lazy picture within a
 * screen and a half to eager as the page started (DOMContentLoaded), the
 * whole of a carousel's slides included, so on a phone's connection they
 * were downloaded beside the first screen's own pictures, and a page change
 * held the page being left (the theme's picture hold) while they came.
 * Turned eager, a picture's sizes="auto" stopped counting, and the file
 * asked for was the widest the rest of its sizes allowed.
 *
 * Round 77 starts that at the page's load and measures an "auto" picture
 * before it turns it eager, in the theme and, for a website installed
 * before, on the live page (lib/storelib-theme/compat/ahead-pictures.ts).
 * This runs each journey both ways, as it was (WAS) and as it is (NOW), on
 * the same server, one after the other:
 *
 *   shown      click to the first frame of the new page with no hold on it
 *   lcp        the new page's largest paint, from its navigation start
 *   early      pictures asked for before the page's load event, and their KB
 *   below      of those, pictures whose box was outside the window when asked
 *   oversized  pictures whose file is over twice as wide as drawn (and 400)
 *
 * Pictures outside the window are still asked for before load where the
 * browser's own lazy loading reaches them (Chromium: a screen or two
 * below), at the priority it gives them; what is gone is the theme asking
 * for all of them at the start, carousels whole. The checks: NOW asks for
 * no more KB before load than WAS, and its largest paint and its page
 * change are no later than WAS's, beyond the run to run noise (300ms and
 * 150ms on the median).
 */
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { AHEAD_PICTURES_FIX, withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,default").split(",").filter(Boolean)
const RUNS = Number(process.env.RUNS ?? 2)
const RTT = Number(process.env.RTT ?? 60)
const KBPS = Number(process.env.KBPS ?? 1600)
const CPU = Number(process.env.CPU ?? 4)
const OUT = process.env.OUT ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/*
  EVERY PAGE IS DRAWN AS AN INSTALLED COPY DRAWS IT: the theme's script put
  back as Materia shipped it before round 77 (a website keeps the theme
  files it was installed with). WAS sends it so; NOW sends it through the
  live route's fix (withAheadPicturesAtLoad), which must find it. So NOW is
  what every installed Materia website gets, and a new install has the same
  script from the theme itself.
*/
const SECTION_LOAD = "    document.addEventListener('shopify:section:load'"
function asShipped(html) {
  const [load, start] = AHEAD_PICTURES_FIX
  if (!html.includes(load.now) || !html.includes(SECTION_LOAD)) throw new Error("the theme's ahead loading is not in the page as round 77 left it")
  return html.replace(load.now, load.was).replace(SECTION_LOAD, start.was + SECTION_LOAD)
}
let WAS = false

function asLive(html) {
  html = asShipped(html)
  let h = readierFirstLoad(html).html
  if (!WAS) {
    const fixed = withAheadPicturesAtLoad(h)
    if (!fixed.fixed) throw new Error("the live route's fix did not find the shipped script")
    h = fixed.html
  }
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  return withSharedHead(h).html
}

/* Read inside every document from its first script: when each picture was asked for, and where its box was then. */
const RECORDER = `(() => {
  if (window.__r77) return;
  const R = window.__r77 = { origin: performance.timeOrigin, lcp: null, shownAt: null, asked: [], loadAt: null };
  try { new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) R.lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  addEventListener('load', () => { R.loadAt = Math.round(performance.now()); }, { once: true });
  const seen = new WeakSet();
  const note = (img) => {
    if (seen.has(img) || !img.currentSrc) return;
    seen.add(img);
    const r = img.getBoundingClientRect();
    R.asked.push({ t: Math.round(performance.now()), src: img.currentSrc, below: r.top > innerHeight || r.bottom < 0 || r.left > innerWidth || r.right < 0, drawnW: Math.round(r.width * devicePixelRatio) });
  };
  const tick = () => {
    if (document.prerendering) { requestAnimationFrame(tick); return; }
    const de = document.documentElement;
    if (R.shownAt === null && document.body && !de.hasAttribute('data-sl-arriving') && !de.hasAttribute('data-mt-wait-pictures')) R.shownAt = Math.round(performance.now());
    for (const img of document.images) if (img.currentSrc && /_next\\/image/.test(img.currentSrc)) note(img);
    if (performance.now() < 8000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`

const READ = () => {
  const R = window.__r77
  const res = performance.getEntriesByType("resource")
  const bytes = (src) => { const e = res.find((x) => x.name === src); return e ? e.transferSize || e.encodedBodySize || 0 : 0 }
  const early = R.asked.filter((a) => R.loadAt === null || a.t <= R.loadAt)
  const name = (src) => decodeURIComponent(new URL(src).searchParams.get("url") || "").split("/").pop()
  const box = (a) => { const img = [...document.images].find((i) => i.currentSrc === a.src); return img ? Math.round(img.getBoundingClientRect().width * devicePixelRatio) : a.drawnW }
  const oversized = R.asked.map((a) => ({ a, w: +new URL(a.src).searchParams.get("w"), d: box(a) })).filter((x) => x.d > 0 && x.w > Math.max(2 * x.d, 400)).map((x) => `${name(x.a.src)} ${x.w} for ${x.d}`)
  return { origin: R.origin, shownAt: R.shownAt, lcp: R.lcp, loadAt: R.loadAt, early: early.length, earlyKB: Math.round(early.reduce((s, a) => s + bytes(a.src), 0) / 1024), below: early.filter((a) => a.below).length, belowList: early.filter((a) => a.below).map((a) => name(a.src)).slice(0, 6), oversized }
}

async function open(browser, vp, mobile) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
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
  for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => document.readyState === "complete" && !!window.__r77).catch(() => false); if (ok) break; await sleep(25) }
  await sleep(2600)
}

async function clickAt(page, selector, touch) {
  const el = await page.waitForSelector(selector, { visible: true, timeout: 8000 })
  await el.evaluate((a) => a.scrollIntoView({ block: "center" }))
  await sleep(300)
  const box = await el.boundingBox()
  if (touch) { await el.tap(); return Date.now() }
  await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 40), { steps: 6 })
  await sleep(350)
  await page.mouse.down()
  const t = Date.now()
  await sleep(60)
  await page.mouse.up()
  return t
}

async function journey(browser, base, kind) {
  const mobile = kind.endsWith("phone")
  const j = await open(browser, mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { width: 1280, height: 720 }, mobile)
  try {
    if (kind.startsWith("cold")) {
      await j.page.goto(base + "/", { waitUntil: "load" })
      await settle(j.page)
      return { ...(await j.page.evaluate(READ)), shownMs: null }
    }
    await j.page.goto(base + (kind.startsWith("collection") ? "/collections/all" : "/"), { waitUntil: "load" })
    await settle(j.page)
    const was = j.page.url()
    const click = await clickAt(j.page, "#MainContent a[href^='/products/'], main a[href^='/products/']", mobile)
    for (let i = 0; i < 400 && j.page.url() === was; i++) await sleep(25)
    await settle(j.page)
    const r = await j.page.evaluate(READ)
    /* A document that started before the click is the page the click was meant to leave: no page change to time. */
    return { ...r, shownMs: r.shownAt === null || r.origin < click - 50 ? null : Math.round(r.origin + r.shownAt - click) }
  } finally {
    await j.ctx.close()
  }
}

const median = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null }

const KINDS = (process.env.ONLY ?? "cold-home-phone,home-product-phone,collection-product-phone,home-product-desktop").split(",").filter(Boolean)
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
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive, assetCache: "public, max-age=31536000, immutable" })
    try {
      for (const kind of KINDS) {
        const runs = { was: [], now: [] }
        for (let i = 0; i < RUNS; i++) for (const way of i % 2 ? ["now", "was"] : ["was", "now"]) {
          WAS = way === "was"
          runs[way].push(await journey(browser, base, kind))
        }
        const sum = (rs) => ({ shownMs: median(rs.map((r) => r.shownMs)), lcp: median(rs.map((r) => r.lcp)), load: median(rs.map((r) => r.loadAt)), early: median(rs.map((r) => r.early)), earlyKB: median(rs.map((r) => r.earlyKB)), below: Math.max(...rs.map((r) => r.below)), belowList: rs.at(-1).belowList, oversized: rs.at(-1).oversized })
        const was = sum(runs.was), now = sum(runs.now)
        results[`${TEMPLATE} ${kind}`] = { was, now }
        console.log(`\n${TEMPLATE} ${kind}`)
        for (const [w, s] of [["was", was], ["now", now]]) console.log(`  ${w}: shown ${s.shownMs ?? "-"}ms  lcp ${s.lcp}ms  load ${s.load}ms  pictures before load ${s.early} (${s.earlyKB} KB), outside the window ${s.below} ${JSON.stringify(s.belowList)}  oversized ${JSON.stringify(s.oversized)}`)
        check(`${TEMPLATE} ${kind}: the largest paint no later (within 300ms of noise)`, now.lcp <= was.lcp + 300, { was: was.lcp, now: now.lcp })
        check(`${TEMPLATE} ${kind}: no more picture KB before load than before round 77`, now.earlyKB <= was.earlyKB + 8, { was: was.earlyKB, now: now.earlyKB })
        if (was.shownMs !== null && now.shownMs !== null) check(`${TEMPLATE} ${kind}: the page is shown no later (within 150ms of noise)`, now.shownMs <= was.shownMs + 150, { was: was.shownMs, now: now.shownMs })
      }
    } finally {
      server.close()
    }
  }
} finally {
  await browser.close()
}
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 2))
process.exit(failures ? 1 : 0)
