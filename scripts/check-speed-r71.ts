/**
 * ===========================================================================
 *  ROUND 71: THE LIVE STOREFRONT'S SPEED, MEASURED
 * ===========================================================================
 *   npx tsx scripts/check-speed-r71.ts                    clothing, rail, creator, digital at 390 and 1440
 *   MODE=fallback npx tsx scripts/check-speed-r71.ts      the page change in a browser without view transitions
 *     TEMPLATES=clothing,rail   which templates
 *     WIDTHS=390,1440           which widths
 *     OUT=<dir>                 results.json (and frames of a page change with FRAMES=1)
 *
 * Each home page is drawn the way a creator's website draws it (the compat
 * engine's own answer(), scripts/theme-templates/site), opened in Chromium with
 * the CPU slowed four times, and read:
 *   requests, CSS and JS bytes and files, render blocking files (Chromium's own
 *   renderBlockingStatus), LCP and what it was, TBT (long tasks past 50 ms up to
 *   five seconds after load), CLS, the documents fetched ahead of a click
 *   (prefetch and prerender), and how long a click on a product takes to show
 *   the next page (click to the next page's first paint), with a frame sampled
 *   during the change to see whether the page went white.
 *
 * The local server sends every file uncompressed and the network is not
 * slowed: the byte counts are the files' own sizes, the times are the CPU's.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer, { type Browser } from "puppeteer-core"
import sharp from "sharp"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch"

/** What app/api/site-theme/site's route does to a page opened as a document, in its order. */
function asLive(html: string): string {
  let h = readierFirstLoad(html).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  return withTouchPrefetch(h, { prerender: own })
}
const log = (...a: unknown[]) => { if (process.env.VERBOSE) console.error(new Date().toISOString().slice(11, 19), ...a) }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const TEMPLATES = (process.env.TEMPLATES ?? "clothing,rail,creator,digital").split(",")
const WIDTHS = (process.env.WIDTHS ?? "390,1440").split(",").map(Number)
const OUT = process.env.OUT ?? "/tmp/speed-r71"
mkdirSync(OUT, { recursive: true })

const OBSERVE = `
  window.__name = (f) => f;
  window.__cls = 0; window.__lcp = null; window.__long = [];
  window.__shifts = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__cls += e.value; if (e.value > 0.01) window.__shifts.push([Math.round(e.startTime), +e.value.toFixed(3), (e.sources || []).map((x) => x.node ? (x.node.nodeName + '.' + String(x.node.className || '').slice(0, 30) + ' ' + ((x.node.closest && x.node.closest('[id^=shopify-section]')) || {}).id) : '?').join(' | ').slice(0, 200)]) } }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { const n = e.element; window.__lcp = { t: Math.round(e.startTime), size: e.size, what: n ? n.nodeName + (n.className ? '.' + String(n.className).split(' ')[0] : '') + (e.url ? ' ' + e.url.split('/').pop().slice(0, 50) : '') : '?', loading: n && n.getAttribute && n.getAttribute('loading'), fp: n && n.getAttribute && n.getAttribute('fetchpriority') } } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true });
  window.__loaf = {};
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) for (const s of e.scripts || []) { const k = (s.sourceURL || s.invoker || '?').split('/').pop().split('?')[0].replace(/\\.[0-9a-f]{8,}\\./, '.') + ' ' + (s.invokerType || ''); window.__loaf[k] = (window.__loaf[k] || 0) + Math.round(s.duration) } }).observe({ type: 'long-animation-frame', buffered: true }) } catch (e) {}
`

type Row = Record<string, unknown>

async function measure(browser: Browser, base: string, width: number): Promise<Row> {
  const page = await browser.newPage()
  const cdp = await page.createCDPSession()
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
  await page.evaluateOnNewDocument(OBSERVE)
  await page.setViewport({ width, height: width < 700 ? 844 : 900, deviceScaleFactor: 1, isMobile: width < 700, hasTouch: width < 700 })
  const docs: string[] = []
  page.on("request", (r) => {
    const h = r.headers()
    if (r.resourceType() === "document" || /prefetch|prerender/.test(h["sec-purpose"] ?? h.purpose ?? "")) docs.push(`${r.resourceType()} ${h["sec-purpose"] ?? ""} ${new URL(r.url()).pathname}`)
  })
  log("open", width)
  const t0 = Date.now()
  await page.goto(base + "/", { waitUntil: "load", timeout: 120000 })
  const loadMs = Date.now() - t0
  log("loaded", loadMs)
  await sleep(5000)
  /* LCP as a visitor gets it: read before the page is scrolled (a scroll by script is not input, so the browser would go on counting). */
  const atRest = await page.evaluate(`(() => { window.__clsAtRest = window.__cls; const fold = innerHeight; const imgs = [...document.querySelectorAll('img')].filter((i) => !i.closest('template,noscript')); const below = imgs.filter((i) => i.getAttribute('loading') !== 'lazy' && i.getBoundingClientRect().top > fold * 1.5 && i.currentSrc); return { lcp: window.__lcp, eagerBelow: below.length, eagerBelowBytes: below.reduce((a, i) => { const e = performance.getEntriesByName(i.currentSrc)[0]; return a + (e ? e.decodedBodySize || 0 : 0) }, 0), eagerBelowWho: [...new Set(below.map((i) => (i.closest('[id^=shopify-section]') || {}).id || '?'))].slice(0, 8) } })()`) as { lcp: unknown; eagerBelow: number; eagerBelowBytes: number; eagerBelowWho: string[] }
  /* Scroll once, slowly, the way a visitor reads the page: lazy pictures and lazy scripts arrive. */
  await page.evaluate(`(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); })()`)
  await sleep(1500)
  const r = await page.evaluate(`(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const res = performance.getEntriesByType('resource');
    const kind = (e) => /\\.css(\\?|$)/.test(e.name) || e.initiatorType === 'css' && /\\.css/.test(e.name) ? 'css' : /\\.m?js(\\?|$)/.test(e.name) ? 'js' : /\\.(webp|jpe?g|png|avif|gif|svg)(\\?|$)/.test(e.name) || e.initiatorType === 'img' ? 'img' : /\\.(woff2?|ttf|otf)(\\?|$)/.test(e.name) ? 'font' : 'other';
    const by = {};
    for (const e of res) { const k = kind(e); by[k] = by[k] || { n: 0, bytes: 0 }; by[k].n++; by[k].bytes += e.decodedBodySize || 0 }
    const urls = res.map((e) => e.name.split('?')[0]);
    const dup = urls.filter((u, i) => urls.indexOf(u) !== i);
    const blocking = res.filter((e) => e.renderBlockingStatus === 'blocking').map((e) => e.name.split('/').pop().split('?')[0]);
    const fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime;
    const load = nav.loadEventEnd;
    const tbt = window.__long.filter(([s]) => s >= (fcp || 0) && s < load + 5000).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
    const sheets = document.querySelectorAll('link[rel=stylesheet]').length, styles = document.querySelectorAll('style').length, scripts = document.querySelectorAll('script[src]').length;
    const inline = [...document.querySelectorAll('script:not([src])')].reduce((a, s) => a + s.textContent.length, 0), inlineCss = [...document.querySelectorAll('style')].reduce((a, s) => a + s.textContent.length, 0);
    const prio = [...document.querySelectorAll('img[fetchpriority=high]')].length, eagerImgs = [...document.querySelectorAll('img:not([loading=lazy])')].length;
    const prefetchLinks = [...document.querySelectorAll('link[rel=prefetch],link[rel=prerender]')].map((l) => new URL(l.href).pathname);
    const rules = [...document.querySelectorAll('script[type=speculationrules]')].map((s) => s.textContent.slice(0, 300));
    const loaf = Object.entries(window.__loaf).sort((a, b) => b[1] - a[1]).slice(0, 8);
    return { loaf, requests: res.length + 1, html: nav.decodedBodySize, by, dup: [...new Set(dup)].length, dupFiles: [...new Set(dup)].map((u) => u.split('/').pop()), blocking: blocking.length, blockingFiles: blocking, fcp: Math.round(fcp || 0), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(load), lcp: window.__lcp, tbt, cls: +window.__clsAtRest.toFixed(4), clsWithScroll: +window.__cls.toFixed(4), shifts: window.__shifts.slice(0, 6), dom: { sheets, styles, scripts, inlineJs: inline, inlineCss }, prio, eagerImgs, prefetchLinks, rules };
  })()`) as Row
  r.loadMs = loadMs
  r.lcp = atRest.lcp
  r.eagerBelow = atRest.eagerBelow
  r.eagerBelowBytes = atRest.eagerBelowBytes
  r.eagerBelowWho = atRest.eagerBelowWho
  log("read")
  r.documentsAhead = docs.slice(1)
  /* A click on a product: the time to the next page's first paint, and whether a frame between is blank. */
  const href = await page.evaluate(`(() => { const a = [...document.querySelectorAll('main a[href*="/products/"]')].find((a) => { const b = a.getBoundingClientRect(); return b.width && b.height; }); if (!a) return null; a.setAttribute('data-speed-probe', ''); a.scrollIntoView({ block: 'center' }); return a.getAttribute('href') })()`) as string | null
  if (href) {
    await sleep(1600)
    const mobile = width < 700
    /* A mouse rests on it (a desktop's hover rules), or the link sits in view (a phone's). */
    if (!mobile) await page.hover("[data-speed-probe]").catch(() => {})
    await sleep(mobile ? 1500 : 600)
    const before = docs.length
    const c0 = Date.now()
    /* Every frame the screen shows while the page changes (a screencast), each read for the spread of its brightness: a blank frame is near 0. */
    const shots: Promise<number>[] = []
    const onFrame = (f: { data: string; sessionId: number }) => {
      cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
      shots.push(sharp(Buffer.from(f.data, "base64")).stats().then((st) => Math.round(st.channels.slice(0, 3).reduce((x, c) => x + c.stdev, 0) / 3)).catch(() => -1))
    }
    cdp.on("Page.screencastFrame", onFrame)
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 40, maxWidth: 390, maxHeight: 400, everyNthFrame: 1 })
    await sleep(300)
    if (mobile) await page.tap("[data-speed-probe]").catch(() => page.click("[data-speed-probe]"))
    else await page.click("[data-speed-probe]")
    log("clicked")
    await sleep(3000)
    await cdp.send("Page.stopScreencast").catch(() => {})
    cdp.off("Page.screencastFrame", onFrame)
    const frames = await Promise.all(shots)
    await page.waitForFunction(`location.pathname.includes('/products/') && document.readyState !== 'loading'`, { timeout: 60000 }).catch(() => {})
    const nav = await page.evaluate(`(() => { const n = performance.getEntriesByType('navigation')[0] || {}; const f = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0; return { fcp: Math.round(f), activation: Math.round(n.activationStart || 0), delivery: n.deliveryType || '', transfer: n.transferSize }; })()`) as { fcp: number; activation: number; delivery: string; transfer: number }
    r.next = { href, wallMs: Date.now() - c0, ...nav, shownAfterClick: Math.max(0, nav.fcp - nav.activation), fetchedAhead: docs.slice(0, before).filter((d) => d.includes(href.split("?")[0])), frames: frames.length, blankFrames: frames.filter((v) => v >= 0 && v < 4).length, flattest: Math.min(...frames.filter((v) => v >= 0)) }
  }
  await page.close()
  return r
}

/* FALLBACK: a browser without page to page view transitions (Chromium with pagereveal taken away, as Firefox is). */
async function fallbackCheck(browser: Browser) {
  const imported = await importTemplate("materia/clothing")
  const b = auditSite(imported, "clothing", false, { own: true })
  const { base, server } = await serve(b, join("scripts", "theme-templates", "products", "clothing"), { post: asLive })
  const out: Row = {}
  for (const reduced of [false, true]) {
    const page = await browser.newPage()
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: reduced ? "reduce" : "no-preference" }])
    /* No cross-document view transitions here; every frame's opacity of the page content, from the first script on. */
    await page.evaluateOnNewDocument(`
      for (let o = window; o; o = Object.getPrototypeOf(o)) { try { if (Object.prototype.hasOwnProperty.call(o, 'onpagereveal')) delete o.onpagereveal; } catch (e) {} }
      window.__op = []; window.__t0 = performance.now();
      (function tick() { const m = document.getElementById('MainContent'); if (m) window.__op.push([Math.round(performance.now()), +getComputedStyle(m).opacity, document.documentElement.hasAttribute('data-mt-leaving') ? 'L' : document.documentElement.hasAttribute('data-mt-arriving') ? 'A' : '']); if (window.__op.length < 400) requestAnimationFrame(tick); })();
    `)
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
    await page.goto(base + "/", { waitUntil: "load", timeout: 120000 })
    await sleep(2500)
    const has = await page.evaluate(`'onpagereveal' in window`)
    await page.evaluate(`(() => { const a = [...document.querySelectorAll('main a[href*="/products/"]')].find((a) => a.getBoundingClientRect().width); a.setAttribute('data-speed-probe', ''); a.scrollIntoView({ block: 'center' }); })()`)
    await sleep(500)
    const c0 = Date.now()
    await page.click("[data-speed-probe]")
    await page.waitForFunction(`location.pathname.includes('/products/') && document.readyState !== 'loading'`, { timeout: 60000 }).catch(() => {})
    const clickToCommit = Date.now() - c0
    await sleep(800)
    const arriving = await page.evaluate(`window.__op.slice(0, 40)`) as [number, number, string][]
    const minOp = Math.min(...arriving.map((x) => x[1]))
    const settled = arriving.find((x, i) => i > 0 && x[1] === 1 && !x[2])
    out[reduced ? "reduced" : "motion"] = { pagerevealInWindow: has, arrivedWithFade: arriving.some((x) => x[2] === 'A'), clickToCommit, arrivingFrames: arriving.length, lowestOpacity: minOp, fullAtMs: settled?.[0] ?? null, first: arriving.slice(0, 6) }
    console.log(`fallback (${reduced ? "reduced motion" : "motion"}): pagereveal ${has}; the arriving page brought up from the dim ${arriving.some((x) => x[2] === 'A')}; the next page arrived ${clickToCommit}ms after the click; its content's lowest opacity ${minOp}, full at ${settled?.[0] ?? "?"}ms`)
    await page.close()
  }
  server.close()
  return out
}

void (async () => {
  const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  const all: Record<string, Row> = {}
  if (process.env.MODE === "fallback") {
    try { all.fallback = await fallbackCheck(browser) } finally { await browser.close() }
    writeFileSync(join(OUT, "results-fallback.json"), JSON.stringify(all, null, 1))
    process.exit(0)
  }
  try {
    for (const t of TEMPLATES) {
      const imported = await importTemplate(`materia/${t}`)
      const b = auditSite(imported, t, false, { own: true })
      const { base, server } = await serve(b, join("scripts", "theme-templates", "products", t), { post: asLive })
      log("serving", t, base)
      for (const w of WIDTHS) {
        /* A first open warms the engine's caches (compiled templates), so the measured open is the steady one. */
        if (w === WIDTHS[0]) { const p = await browser.newPage(); await p.goto(base + "/", { waitUntil: "load", timeout: 120000 }).catch(() => {}); await p.close() }
        const r = await measure(browser, base, w)
        all[`${t}@${w}`] = r
        const by = r.by as Record<string, { n: number; bytes: number }>
        const kb = (n?: number) => Math.round((n ?? 0) / 1024)
        const lcp = r.lcp as { t: number; what: string; loading: string; fp: string } | null
        const next = r.next as { shownAfterClick: number; activation: number; fetchedAhead: string[]; frames: number; blankFrames: number; flattest: number } | undefined
        console.log(`${t}@${w}: ${r.requests} req; css ${by.css?.n ?? 0} files ${kb(by.css?.bytes)}KB; js ${by.js?.n ?? 0} files ${kb(by.js?.bytes)}KB; img ${by.img?.n ?? 0} ${kb(by.img?.bytes)}KB; html ${kb(r.html as number)}KB; blocking ${r.blocking}; dup ${r.dup}; FCP ${r.fcp} LCP ${lcp?.t} (${lcp?.what} loading=${lcp?.loading} fp=${lcp?.fp}); TBT ${r.tbt}; CLS ${r.cls} (${r.clsWithScroll} with the scroll); eager pictures far below the fold ${r.eagerBelow} (${kb(r.eagerBelowBytes as number)}KB); ahead ${(r.documentsAhead as string[]).length}; next page shown ${next?.shownAfterClick}ms after the click (${next?.activation ? "prerendered" : next?.fetchedAhead.length ? "prefetched" : "fetched on click"}); ${next?.frames} frames, ${next?.blankFrames} blank (flattest ${next?.flattest}); loaf ${JSON.stringify(r.loaf).slice(0, 160)}`)
      }
      server.close()
    }
  } finally { await browser.close() }
  writeFileSync(join(OUT, `results-${process.env.LABEL ?? "run"}.json`), JSON.stringify(all, null, 1))
  process.exit(0)
})()
