/**
 * ===========================================================================
 *  ROUND 75: A LIVE THEME'S PAGES ON A REAL CONNECTION, FRAME BY FRAME
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-live-speed-r75.mjs
 *     TEMPLATE=merch     which Materia template (merch is the owner's BESTSHOPS)
 *     OUT=<dir>          results.json and the screencast frames of each change
 *     ONLY=a,b           only these journeys / cold pages
 *     RTT=60 KBPS=1600   the connection (round trip ms, download KB/s); 0 for none
 *     CPU=4              CPU slowdown on the phone journeys
 *     WITHOUT=r75        the page as it was before round 75 (see asLive)
 *     WHY=1, WATERFALL=1 the first frames' layout, the arriving page's requests
 *     WITHOUT=r76        Storelib's head inline in every page again, as before
 *                        round 76 (lib/storelib-theme/compat/shared-head.ts)
 *     TRACE=1            a Chrome trace of each page change: style recalc,
 *                        HTML parse, stylesheet parse, script compile and run
 *                        (round 76); SELECTORS=1 adds the costliest selectors
 *
 * The owner: "sometimes in between page transitions or page loads, it flashes
 * and glitches and stutters the scrolling bar... images take too much to
 * load, or they load abruptly and bad". Round 74's probe
 * (check-site-navigation-r74.mjs) follows the same clicks on a local
 * connection with nothing in the way, where every picture is there before the
 * page is. This one draws the template the same way (the compat engine's
 * answer(), what the live route adds to a document) and puts a phone's
 * connection between Chromium and it, then reads every frame of each page:
 *
 *   height     document.scrollHeight each frame; a jump is a change of more
 *              than 40px after the page is shown, a collapse is a frame
 *              whose page is no taller than the window followed by a taller
 *              one (the scrollbar's thumb leaping)
 *   gutter     the scrollbar's width each frame (innerWidth - clientWidth);
 *              a toggle is the page jumping sideways by that much
 *   blank      frames after the page is shown in which over 40% of the
 *              window under the header is sections at opacity under 0.1
 *              (an entrance not yet played, a picture box still empty)
 *   fading     frames in which a section or picture on screen is still
 *              coming in (opacity under 0.98)
 *   shown      click to the first frame of the new page on screen (no hold)
 *   cls / lcp  layout shift with its sources; the largest paint, its file
 *   pictures   for each <img>: sized (width and height, or a box), lazy below
 *              the fold, priority on the LCP, the width asked of the image
 *              CDN against the width drawn, and whether it went through it
 *   bytes      picture bytes the page asked for (local: the fixture's files,
 *              which the live image CDN would resize)
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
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
import { SELECTOR_BUCKETS } from "../lib/storelib-theme/compat/selector-buckets.ts"
import { ADD_TO_CART_BUTTONS, BUSY_BUTTON_CSS, BUSY_MARKS } from "../lib/storelib-theme/compat/busy-buttons.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATE = process.env.TEMPLATE ?? "merch"
const OUT = process.env.OUT ?? ""
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean)
const RTT = Number(process.env.RTT ?? 60)
const KBPS = Number(process.env.KBPS ?? 1600)
const CPU = Number(process.env.CPU ?? 4)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const want = (k) => !ONLY.length || ONLY.includes(k)

/*
  WITHOUT=r75: the page as it was before round 75, from the same code, so
  before and after are one run apart: the theme's picture hold left to run
  its course (the head script's round 75 part skipped) and no scrollbar
  room kept.
*/
const WITHOUT = process.env.WITHOUT === "r75"
/* WITHOUT=r76: Storelib's own head CSS and JS inline in every page, as before round 76 (r75 implies it). */
const WITHOUT_R76 = WITHOUT || process.env.WITHOUT === "r76"
const TRACE = !!process.env.TRACE
/*
  Before round 76's selectors too: the theme's selectors as written
  (selector-buckets.ts off), the busy buttons' rule as it was (ending in
  :is(svg,img,i,.icon)) and the bare ::view-transition rule.
*/
if (WITHOUT_R76) SELECTOR_BUCKETS.on = false
const OLD_BUSY_CSS = (() => {
  const SPIN = '[class*="spin" i],[class*="loader" i],[class*="loading" i],[class*="progress" i]', ICON = "svg,img,i,.icon"
  const rule = (bs) => `${bs.map((b) => `${b} :is(${ICON}):not(:is(${SPIN}),${b} :is(${SPIN}) :is(${ICON}))`).join(",")}{visibility:hidden!important}`
  return rule(ADD_TO_CART_BUTTONS.flatMap((b) => BUSY_MARKS.map((m) => `${b}${m}`))) + rule(BUSY_MARKS.map((m) => `form[action*="/cart/add"]${m} :is(button,[type="submit"])`))
})()
const SELECTORS = !!process.env.SELECTORS
function asLive(html) {
  if (WITHOUT) html = html.replace('var look=function(){try{if(!root.hasAttribute(W))return;', 'var look=function(){try{return;').replace('html:not(.open-popup):not(.open-drawer):not(.nav-open){overflow-y:scroll}', '')
  if (process.env.DEBUGHOLD) html = html.replace('var look=function(){', 'var look=function(){var R=window.__r75;if(R)(R.look=R.look||[]).push([Math.round(performance.now()),root.hasAttribute(W)?1:0,d.getElementById("sl-page-end")?1:0,wait?wait.length:-1]);')
  let h = readierFirstLoad(html).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  if (WITHOUT_R76) return h.replace(BUSY_BUTTON_CSS, OLD_BUSY_CSS).replace("html::view-transition{pointer-events:none}", "::view-transition{pointer-events:none}")
  return withSharedHead(h).html
}

/* Read inside every document from its first script. */
const RECORDER = `(() => {
  if (window.__r75) return;
  const R = window.__r75 = { origin: performance.timeOrigin, frames: [], shifts: [], lcp: null, shownAt: null, prerendered: !!document.prerendering };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.shifts.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources || []).slice(0, 3).map((s) => { const n = s.node; if (!n || !n.tagName) return '?'; return n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' ' + Math.round(s.previousRect.height) + '->' + Math.round(s.currentRect.height) + 'h ' + Math.round(s.previousRect.y) + '->' + Math.round(s.currentRect.y) + 'y'; }) }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) R.lcp = { t: Math.round(e.startTime), url: e.url ? e.url.replace(location.origin, '') : '', tag: e.element ? e.element.tagName.toLowerCase() : null, size: e.size }; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  const held = () => (document.documentElement.hasAttribute('data-sl-arriving') ? 1 : 0) + (document.documentElement.hasAttribute('data-mt-wait-pictures') ? 2 : 0);
  addEventListener('pagereveal', (e) => { R.vt = !!e.viewTransition; R.revealAt = Math.round(performance.now()); if (e.viewTransition) e.viewTransition.finished.then(() => { R.vtDone = Math.round(performance.now()); }, () => { R.vtDone = Math.round(performance.now()); }); });
  /* When the page has started. */
  document.addEventListener('DOMContentLoaded', () => { R.dcl = Math.round(performance.now()); });
  const tick = () => {
    if (document.prerendering) { requestAnimationFrame(tick); return; }
    const t = Math.round(performance.now());
    const de = document.documentElement, vh = innerHeight, vw = innerWidth;
    const f = { t, sh: de.scrollHeight, g: vw - de.clientWidth, y: Math.round(scrollY), held: held(), sg: getComputedStyle(de).scrollbarGutter + ' ' + getComputedStyle(de).overflowY + ' ' + de.className.slice(0, 60) + ' ' + document.querySelectorAll('style[data-storelib-navigation]').length };
    if (!f.held && R.shownAt === null && document.body) R.shownAt = t;
    /* What is on screen and still coming in. */
    const head = document.querySelector('.shopify-section-group-header-group:last-of-type, header');
    const top = head ? Math.max(0, Math.min(vh, head.getBoundingClientRect().bottom)) : 0;
    let fading = 0, blankArea = 0, waiting = 0, imgFading = 0;
    const main = document.getElementById('MainContent') || document.querySelector('main');
    if (main) for (const s of main.querySelectorAll(':scope > .shopify-section, .scroll-trigger')) {
      const r = s.getBoundingClientRect();
      if (r.bottom <= top || r.top >= vh || r.height === 0) continue;
      const o = +getComputedStyle(s).opacity;
      if (o < 0.98) fading++;
      if (o < 0.1 && s.parentElement === main) blankArea += (Math.min(vh, r.bottom) - Math.max(top, r.top)) * Math.min(vw, r.width);
    }
    for (const img of document.images) {
      const r = img.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= vh || r.width < 24 || r.height < 24) continue;
      if (!img.complete || !img.naturalWidth) { waiting++; continue; }
      if (+getComputedStyle(img).opacity < 0.98) imgFading++;
    }
    /* A page not yet read to its end (no #sl-page-end) shows what it has so far: the header over an empty window. */
    f.partial = document.getElementById('sl-page-end') ? 0 : 1;
    f.fading = fading; f.blank = f.partial && (!main || main.getBoundingClientRect().bottom < vh) || blankArea > 0.4 * vw * Math.max(1, vh - top) ? 1 : 0; f.wait = waiting; f.imgFading = imgFading;
    if (R.frames.length < 3 && document.body) { const b = getComputedStyle(document.body), h = getComputedStyle(de), m = main && main.getBoundingClientRect(); f.why = { html: de.className.slice(0, 120), body: document.body.className.slice(0, 120), bo: b.overflow + '/' + b.height + '/' + b.position, ho: h.overflow + '/' + h.height, main: m ? Math.round(m.height) : null, sections: main ? [...main.children].slice(0, 8).map((s) => Math.round(s.getBoundingClientRect().height) + ':' + getComputedStyle(s).contentVisibility + ':' + getComputedStyle(s).display) : null } }
    f.fonts = document.fonts ? (document.fonts.status === 'loaded' ? 1 : 0) : 1;
    R.frames.push(f);
    if (t < 4000 || R.frames.length < 60) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`

/* Everything read once the page has settled: the pictures, their bytes, the cold timings. */
const AUDIT = () => {
  const R = window.__r75
  const vh = innerHeight, dpr = devicePixelRatio
  const lcpUrl = R.lcp && R.lcp.url
  const imgs = [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.width >= 24 && r.height >= 24 && getComputedStyle(i).visibility !== 'hidden' })
  const pics = imgs.map((i) => {
    const r = i.getBoundingClientRect()
    const src = i.currentSrc || i.src
    const u = new URL(src, location.href)
    const viaCdn = u.pathname === '/_next/image'
    /* Only a picture that has come: before, a lazy picture's currentSrc is its src, whatever the srcset would pick. */
    const askedW = viaCdn && i.complete && i.naturalWidth > 0 ? +u.searchParams.get('w') : null
    const box = i.parentElement ? getComputedStyle(i.parentElement) : null
    const sized = (i.hasAttribute('width') && i.hasAttribute('height')) || getComputedStyle(i).aspectRatio !== 'auto' || (box && (box.aspectRatio !== 'auto' || /absolute|fixed/.test(getComputedStyle(i).position)))
    const above = r.top + scrollY < vh
    return { src: (viaCdn ? decodeURIComponent(u.searchParams.get('url') || '') : u.pathname).slice(-60), viaCdn, askedW, drawnW: Math.round(r.width * dpr), sized: !!sized, loading: i.loading, priority: i.fetchPriority, above, lcp: !!lcpUrl && (src.endsWith(lcpUrl) || lcpUrl.endsWith(u.pathname + u.search)) }
  })
  const res = performance.getEntriesByType('resource')
  const picBytes = res.filter((e) => e.initiatorType === 'img' || e.initiatorType === 'css' && /\.(webp|jpe?g|png|avif|gif)/i.test(e.name) || /_next\/image/.test(e.name)).reduce((s, e) => s + (e.transferSize || e.encodedBodySize || 0), 0)
  const nav = performance.getEntriesByType('navigation')[0]
  const fcp = performance.getEntriesByName('first-contentful-paint')[0]
  return { pics, picBytes, ttfb: nav ? Math.round(nav.responseStart - nav.startTime) : null, fcp: fcp ? Math.round(fcp.startTime) : null, dcl: nav ? Math.round(nav.domContentLoadedEventEnd) : null }
}

function summarize(R, audit, clickEpoch) {
  const frames = R.frames
  /* A first visit counts from its first paint (before it, the browser shows nothing of it); a page change from the first frame not held. */
  const shownIdx = frames.findIndex((f) => !f.held && (clickEpoch != null || f.t >= (audit.fcp ?? 0)))
  const after = shownIdx < 0 ? [] : frames.slice(shownIdx)
  let jumps = 0, collapse = 0, toggles = 0, bigJump = 0
  for (let i = 1; i < after.length; i++) {
    const d = Math.abs(after[i].sh - after[i - 1].sh)
    if (d > 40) { jumps++; bigJump = Math.max(bigJump, d) }
    if (after[i].g !== after[i - 1].g) toggles++
  }
  const vh = 720
  const low = after.findIndex((f) => f.sh <= vh + 1)
  if (low >= 0 && after.slice(low).some((f) => f.sh > vh * 1.5)) collapse = 1
  const cls = R.shifts.reduce((s, e) => s + e.v, 0)
  const pics = audit.pics
  return {
    shownMs: shownIdx < 0 || clickEpoch == null ? null : Math.round(R.origin + frames[shownIdx].t - clickEpoch),
    navStartMs: clickEpoch == null ? null : Math.round(R.origin - clickEpoch),
    heldMs: R.revealAt != null && shownIdx >= 0 ? frames[shownIdx].t - R.revealAt : null,
    /* The theme's picture hold alone, once Storelib's own hold (r74, HOLD_MS) has let go. */
    themeHoldMs: (() => { const i = frames.findIndex((f) => f.held === 2); return i >= 0 && shownIdx > i ? frames[shownIdx].t - frames[i].t : 0 })(),
    prerendered: R.prerendered,
    timeline: { reveal: R.revealAt ?? null, dcl: R.dcl ?? null, firstFrame: frames[0] ? frames[0].t : null, shown: shownIdx >= 0 ? frames[shownIdx].t : null, vtDone: R.vtDone ?? null, look: (R.look || []).slice(0, 6).concat((R.look || []).slice(-3)), holds: frames.filter((f, i) => i === 0 || f.held !== frames[i - 1].held).slice(0, 8).map((f) => [f.t, ["none", "storelib", "theme", "both"][f.held]]) },
    heightJumps: jumps, biggestJumpPx: bigJump, collapse, gutterToggles: toggles, gutters: [...new Set(frames.map((f) => f.g))], gutterSteps: frames.filter((f, i) => (i > 0 && f.g !== frames[i - 1].g) || (process.env.WHY && i < 2)).map((f, i) => [f.t, f.g, f.sh, f.held, f.sg, frames[frames.indexOf(f) - 1]?.sg]),
    heights: after.filter((f, i) => i === 0 || f.sh !== after[i - 1].sh).slice(0, 12).map((f) => [f.t, f.sh]),
    why: frames.filter((f) => f.why).map((f) => [f.t, f.held, f.sh, f.why]),
    blankFrames: after.filter((f) => f.blank).length,
    partialFrames: after.filter((f) => f.partial).length,
    fadingFrames: after.filter((f) => f.fading || f.imgFading).length,
    waitingFrames: after.filter((f) => f.wait).length,
    framesRead: after.length,
    cls: Math.round(cls * 1000) / 1000,
    shifts: R.shifts.filter((s) => s.v > 0.002).slice(0, 5),
    lcp: R.lcp,
    ttfb: audit.ttfb, fcp: audit.fcp,
    pictureKB: Math.round(audit.picBytes / 1024),
    pictures: pics.length,
    unsized: pics.filter((p) => !p.sized).map((p) => p.src),
    eagerBelowFold: pics.filter((p) => !p.above && p.loading !== 'lazy').map((p) => p.src),
    lazyAboveFold: pics.filter((p) => p.above && p.loading === 'lazy').map((p) => p.src),
    notViaCdn: pics.filter((p) => !p.viaCdn && !/\.svg/i.test(p.src)).map((p) => p.src),
    oversized: pics.filter((p) => p.askedW && p.askedW > Math.max(2 * p.drawnW, 400)).map((p) => `${p.src} asked ${p.askedW} drawn ${p.drawnW}`),
    lcpPriority: pics.filter((p) => p.lcp).map((p) => `${p.loading || 'auto'}/${p.priority}`),
  }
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
  const shots = []
  let recording = false
  cdp.on("Page.screencastFrame", (f) => {
    if (recording) shots.push({ t: f.metadata.timestamp * 1000, data: f.data })
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
  })
  if (OUT) await cdp.send("Page.startScreencast", { format: "jpeg", quality: 50, everyNthFrame: 1 })
  return { ctx, page, start: () => { shots.length = 0; recording = true }, stop: () => { recording = false; return shots.splice(0) } }
}

const settle = async (page) => {
  for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => document.readyState === "complete" && !!window.__r75).catch(() => false); if (ok) break; await sleep(25) }
  await sleep(2600)
}

function save(label, shots) {
  if (!OUT || !shots.length) return
  const dir = join(OUT, label)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  shots.forEach((s, i) => writeFileSync(join(dir, `${String(i).padStart(3, "0")}-${Math.round(s.t - shots[0].t)}ms.jpg`), Buffer.from(s.data, "base64")))
}

/*
  ROUND 76: WHAT A PAGE CHANGE COSTS THE BROWSER, from a Chrome trace taken
  from the click to the page settled: style recalculation (UpdateLayoutTree,
  its longest pass), the HTML read (ParseHTML), stylesheets parsed
  (ParseAuthorStyleSheet), scripts compiled and run, layout. With
  SELECTORS=1, Chromium's own selector statistics, summed over the passes:
  the selectors that took longest, and how many elements each was tried on.
*/
function traceCost(trace) {
  const ev = trace.traceEvents || trace
  const sum = (names) => { let t = 0, n = 0, max = 0; for (const e of ev) if (e.ph === "X" && names.includes(e.name)) { t += e.dur || 0; n++; max = Math.max(max, e.dur || 0) } return { ms: Math.round(t / 1000), n, maxMs: Math.round(max / 1000) } }
  const out = {
    style: sum(["UpdateLayoutTree"]),
    layout: sum(["Layout"]),
    parseHtml: sum(["ParseHTML"]),
    parseCss: sum(["ParseAuthorStyleSheet"]),
    compile: sum(["v8.compile", "V8.CompileCode", "v8.compileModule", "V8.CompileLazy"]),
    script: sum(["EvaluateScript", "v8.evaluateModule", "FunctionCall"]),
  }
  /* The longest style passes: when (ms after the first traced event), how long, over how many elements. */
  const t0 = Math.min(...ev.filter((e) => e.ts > 0).map((e) => e.ts))
  out.longestStyle = ev.filter((e) => e.ph === "X" && e.name === "UpdateLayoutTree").sort((a, b) => b.dur - a.dur).slice(0, 6).map((e) => [Math.round((e.ts - t0) / 1000), Math.round(e.dur / 1000), e.args?.elementCount ?? e.args?.data?.elementCount ?? null])
  out.stylePasses = { over16ms: ev.filter((e) => e.ph === "X" && e.name === "UpdateLayoutTree" && e.dur > 16000).length }
  if (SELECTORS) {
    const by = new Map()
    for (const e of ev) {
      const list = e.name === "SelectorStats" ? e.args?.selector_stats?.selector_timings : null
      if (!list) continue
      for (const s of list) {
        const k = s.selector
        const o = by.get(k) || { us: 0, tries: 0, matches: 0, sheet: s.style_sheet_id }
        o.us += s["elapsed (us)"] ?? s.elapsed ?? 0; o.tries += s.match_attempts ?? 0; o.matches += s.match_count ?? 0
        by.set(k, o)
      }
    }
    const all = [...by.entries()]
    out.selectors = { count: all.length, totalMs: Math.round(all.reduce((t, [, o]) => t + o.us, 0) / 1000), top: all.sort((a, b) => b[1].us - a[1].us).slice(0, 15).map(([k, o]) => [Math.round(o.us / 1000), o.tries, o.matches, k.slice(0, 140)]) }
    if (process.env.SELECTORS_OUT) writeFileSync(process.env.SELECTORS_OUT, JSON.stringify(all.map(([k, o]) => [k, o])))
  }
  return out
}

/* Round 76: the page's own weight as the browser got it: the HTML, and the CSS and JS written into it. */
const WEIGHT = () => {
  const nav = performance.getEntriesByType("navigation")[0]
  let css = 0, js = 0, styles = 0, scripts = 0
  for (const s of document.querySelectorAll("style")) { css += s.textContent.length; styles++ }
  for (const s of document.querySelectorAll("script:not([src])")) { if (s.type === "speculationrules") continue; js += s.textContent.length; scripts++ }
  const shared = performance.getEntriesByType("resource").filter((e) => e.name.includes("/api/site-theme/shared/")).map((e) => [e.name.split("/").pop(), e.transferSize])
  return { htmlKB: nav ? Math.round(nav.decodedBodySize / 1024) : null, inlineCssKB: Math.round(css / 1024), inlineJsKB: Math.round(js / 1024), styles, scripts, shared, delivery: nav ? nav.deliveryType || "network" : null, rules: [...document.querySelectorAll("script[type=speculationrules]")].map((s) => s.textContent.slice(0, 60)) }
}

function line(label, s) {
  console.log(`\n${label}`)
  if (s.weight) console.log(`  weight: HTML ${s.weight.htmlKB} KB, inline CSS ${s.weight.inlineCssKB} KB in ${s.weight.styles}, inline JS ${s.weight.inlineJsKB} KB in ${s.weight.scripts}; shared files ${JSON.stringify(s.weight.shared)}; delivered by ${s.weight.delivery}, speculation rules ${s.weight.rules.length}`)
  if (s.trace) console.log(`  trace: style ${s.trace.style.ms}ms in ${s.trace.style.n} (longest ${s.trace.style.maxMs}), layout ${s.trace.layout.ms}ms, parse HTML ${s.trace.parseHtml.ms}ms, parse CSS ${s.trace.parseCss.ms}ms (${s.trace.parseCss.n}), compile ${s.trace.compile.ms}ms, script ${s.trace.script.ms}ms; passes over 16ms ${s.trace.stylePasses.over16ms}, longest [at, ms, elements] ${JSON.stringify(s.trace.longestStyle)}`)
  if (s.trace?.selectors) { console.log(`  selectors: ${s.trace.selectors.count} tried, ${s.trace.selectors.totalMs}ms in all; costliest [ms, tries, matches, selector]:`); for (const t of s.trace.selectors.top) console.log(`    ${JSON.stringify(t)}`) }
  console.log(`  shown ${s.shownMs ?? "-"}ms (navigation starts ${s.navStartMs ?? "-"}ms, held ${s.heldMs ?? "-"}ms${s.prerendered ? ", prerendered" : ""})  ttfb ${s.ttfb}ms fcp ${s.fcp}ms lcp ${s.lcp ? `${s.lcp.t}ms ${s.lcp.tag} ${String(s.lcp.url).slice(-50)}` : "-"}  CLS ${s.cls}`)
  if (s.navStartMs != null) console.log(`  timeline ${JSON.stringify(s.timeline)}`)
  if (s.heightJumps) console.log(`  heights [t, scrollHeight] ${JSON.stringify(s.heights)}`)
  if (s.gutterToggles || process.env.WHY) console.log(`  scrollbar steps [t, width, scrollHeight, held] ${JSON.stringify(s.gutterSteps)} (first paint ${s.fcp}ms)`)
  if (process.env.WHY && s.why) console.log(`  first frames ${JSON.stringify(s.why)}`)
  console.log(`  frames ${s.framesRead}: blank ${s.blankFrames}, half read ${s.partialFrames}, coming in ${s.fadingFrames}, pictures pending ${s.waitingFrames}; height jumps ${s.heightJumps} (max ${s.biggestJumpPx}px), collapse ${s.collapse}, scrollbar toggles ${s.gutterToggles} (widths ${JSON.stringify(s.gutters)})`)
  console.log(`  pictures ${s.pictures}, ${s.pictureKB} KB; unsized ${s.unsized.length}, lazy above fold ${s.lazyAboveFold.length}, eager below fold ${s.eagerBelowFold.length}, not via image CDN ${s.notViaCdn.length}, oversized ${s.oversized.length}, LCP img ${JSON.stringify(s.lcpPriority)}`)
  for (const k of ["unsized", "lazyAboveFold", "eagerBelowFold", "notViaCdn", "oversized"]) if (s[k].length) console.log(`    ${k}: ${JSON.stringify(s[k].slice(0, 4))}`)
  if (s.shifts.length) console.log(`    shifts: ${JSON.stringify(s.shifts).slice(0, 600)}`)
}

const clickAt = async (page, selector, touch) => {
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

async function follow(j, label, act) {
  const { page } = j
  const from = page.url()
  j.start()
  if (TRACE) await page.tracing.start({ categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "v8", ...(SELECTORS ? ["disabled-by-default-blink.debug"] : [])] })
  const click = await act()
  for (let i = 0; i < 400 && page.url() === from; i++) await sleep(25)
  await settle(page)
  const trace = TRACE ? traceCost(JSON.parse(Buffer.from(await page.tracing.stop()).toString("utf8"))) : null
  const shots = j.stop()
  const R = await page.evaluate(() => window.__r75)
  const audit = await page.evaluate(AUDIT)
  const s = summarize(R, audit, click)
  s.weight = await page.evaluate(WEIGHT)
  if (trace) s.trace = trace
  /* WATERFALL=1: what the arriving page asked for before it started, and from where (cache or the wire). */
  if (process.env.WATERFALL) console.log(JSON.stringify(await page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.startTime < (window.__r75.dcl || 1e9)).map((e) => [Math.round(e.startTime), Math.round(e.responseEnd), e.transferSize, e.initiatorType, e.renderBlockingStatus, e.name.replace(location.origin, "").slice(0, 70)]))).replace(/\],\[/g, "]\n["))
  s.from = new URL(from).pathname
  s.to = new URL(page.url()).pathname
  save(label, shots)
  line(`${label}: ${s.from} -> ${s.to}`, s)
  return s
}

async function cold(browser, label, url, vp, mobile) {
  const j = await open(browser, vp, mobile)
  j.start()
  await j.page.goto(url, { waitUntil: "load", timeout: 180000 })
  await settle(j.page)
  const shots = j.stop()
  const R = await j.page.evaluate(() => window.__r75)
  const audit = await j.page.evaluate(AUDIT)
  const s = summarize(R, audit, null)
  s.weight = await j.page.evaluate(WEIGHT)
  s.to = new URL(url).pathname
  save(label, shots)
  line(`cold ${label}: ${s.to}`, s)
  await j.ctx.close()
  return s
}

async function main() {
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const built = auditSite(imported, TEMPLATE, false, { own: true })
  built.site.menus = compatMenus({
    "main-menu": { title: "Main menu", links: [
      { title: "Home", url: "/" },
      { title: "Shop", url: "/collections/all" },
      { title: "About us", url: "/pages/about" },
      { title: "FAQ", url: "/pages/faqs" },
      { title: "More", url: "#", links: [{ title: "Contact", url: "/pages/contact" }] },
    ] },
    footer: { title: "Footer", links: [] },
  }, Object.keys(built.site.pages))
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive, assetCache: "public, max-age=31536000, immutable" })
  const product = `/products/${built.site.products[0].settings.slug}`
  const results = { conditions: { RTT, KBPS, CPU, template: TEMPLATE, without: WITHOUT }, cold: {}, nav: {} }
  /*
    THE DRAW: what the theme engine takes to draw each kind of page on this
    machine, the part of a CDN miss that is not the database (the live hold
    and CDN keep a stranger's page, shared, for five minutes; an address
    with ?page=, a sort, a filter or a variant is its own held copy; search
    and the cart are drawn every time). First draw and the median of five.
  */
  if (want("draw")) {
    const variant = built.site.products[0].settings.variants?.[0]?.id
    const kinds = [["home", "/"], ["collection", "/collections/all"], ["collection ?page=2", "/collections/all?page=2"], ["collection sorted", "/collections/all?sort_by=price-ascending"], ["collection filtered", "/collections/all?filter.v.availability=1"], ["product", product], ["product ?variant=", variant ? `${product}?variant=${variant}` : product], ["page", "/pages/about"], ["search", "/search?q=hoodie"], ["cart", "/cart"]]
    console.log("\ndraw (theme engine, ms): first, median of 5")
    results.draw = {}
    for (const [k, path] of kinds) {
      const times = []
      let status = 0
      for (let i = 0; i < 6; i++) {
        const t0 = performance.now()
        const r = await fetch(base + path, { headers: { "sec-fetch-dest": "document" } })
        await r.text()
        status = r.status
        times.push(Math.round(performance.now() - t0))
      }
      const rest = times.slice(1).sort((a, b) => a - b)
      results.draw[k] = { status, first: times[0], median: rest[2] }
      console.log(`  ${k.padEnd(22)} ${status}  ${times[0]}  ${rest[2]}`)
    }
  }
  /* Scrollbars drawn, as on a desktop: headless Chromium hides them by default, and a scrollbar that comes and goes is one of the things measured. */
  const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"], ignoreDefaultArgs: ["--hide-scrollbars"] })
  const DESK = { width: 1280, height: 720 }
  const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }
  try {
    /*
      RECALC=1 (round 76): the style pass a page needs before it can be drawn,
      alone. Each page loaded and settled, then its whole document's style
      worked out again from nothing (the body taken out of the layout and put
      back, read with getComputedStyle, no layout), 15 times; the median and least,
      on a desktop and on a phone at CPU times slower.
    */
    if (process.env.RECALC) {
      results.recalc = {}
      for (const [vp, mobile, tag] of [[DESK, false, "desktop"], [PHONE, true, "phone"]]) {
        const j = await open(browser, vp, mobile)
        for (const [k, path] of [["home", "/"], ["collection", "/collections/all"], ["product", product], ["page", "/pages/about"]]) {
          await j.page.goto(base + path, { waitUntil: "load" })
          await settle(j.page)
          const r = await j.page.evaluate(() => {
            const times = []
            const last = document.body.lastElementChild || document.body
            for (let i = 0; i < 15; i++) {
              document.body.style.display = "none"
              void getComputedStyle(last).color
              document.body.style.display = ""
              const t0 = performance.now()
              void getComputedStyle(last).color
              times.push(performance.now() - t0)
            }
            times.sort((a, b) => a - b)
            return { ms: Math.round(times[7] * 10) / 10, min: Math.round(times[0] * 10) / 10, elements: document.getElementsByTagName("*").length, sheets: document.styleSheets.length }
          })
          results.recalc[`${k} ${tag}`] = r
          console.log(`recalc ${k} ${tag}: median ${r.ms}ms, least ${r.min}ms, for ${r.elements} elements, ${r.sheets} sheets`)
        }
        await j.ctx.close()
      }
    }
    for (const [k, path] of [["home", "/"], ["collection", "/collections/all"], ["product", product], ["page", "/pages/about"]]) {
      if (want(`cold-${k}`)) results.cold[`${k} desktop`] = await cold(browser, `cold-${k}-desktop`, base + path, DESK, false)
      if (want(`cold-${k}`)) results.cold[`${k} phone`] = await cold(browser, `cold-${k}-phone`, base + path, PHONE, true)
    }
    for (const [vp, mobile, tag] of [[DESK, false, "desktop"], [PHONE, true, "phone"]]) {
      if (!["home-product", "product-home", "collection-product", "home-page"].some(want)) break
      const j = await open(browser, vp, mobile)
      const p = j.page
      await p.goto(base + "/", { waitUntil: "load" })
      await settle(p)
      if (want("home-product")) {
        results.nav[`home-product ${tag}`] = await follow(j, `home-product-${tag}`, () => clickAt(p, "main a[href^='/products/'], #MainContent a[href^='/products/']", mobile))
      } else await p.goto(base + product, { waitUntil: "load" })
      if (want("product-home") && !mobile) results.nav[`product-home ${tag}`] = await follow(j, `product-home-${tag}`, () => clickAt(p, "header .navigation.horizontal a[href='/']", mobile))
      if (want("collection-product")) {
        await p.goto(base + "/collections/all", { waitUntil: "load" })
        await settle(p)
        results.nav[`collection-product ${tag}`] = await follow(j, `collection-product-${tag}`, () => clickAt(p, "#MainContent a[href^='/products/']", mobile))
      }
      if (want("home-page") && !mobile) {
        await p.goto(base + "/", { waitUntil: "load" })
        await settle(p)
        results.nav[`home-page ${tag}`] = await follow(j, `home-page-${tag}`, () => clickAt(p, "header .navigation.horizontal a[href='/pages/about']", mobile))
      }
      await j.ctx.close()
    }
  } finally {
    await browser.close()
    server.close()
  }
  if (OUT) writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2))
  return results
}

const results = await main()
const all = [...Object.values(results.cold), ...Object.values(results.nav)]
const sum = (k) => all.reduce((s, r) => s + (r[k] || 0), 0)
console.log(`\nTOTAL  blank ${sum("blankFrames")}  height jumps ${sum("heightJumps")}  collapses ${sum("collapse")}  scrollbar toggles ${sum("gutterToggles")}  CLS max ${Math.max(0, ...all.map((r) => r.cls))}  oversized ${all.reduce((n, r) => n + r.oversized.length, 0)}  eager below fold ${all.reduce((n, r) => n + r.eagerBelowFold.length, 0)}  picture KB ${sum("pictureKB")}`)
/* What round 75 holds to (not with WITHOUT=r75, which shows the page before it). */
let failures = 0
if (!WITHOUT) {
  const check = (name, ok, detail) => { if (!ok) failures++; console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`) }
  for (const [k, r] of Object.entries(results.nav)) {
    check(`${k}: no blank frame once the page is shown`, r.blankFrames === 0, r.blankFrames)
    check(`${k}: the scrollbar never comes and goes`, r.gutterToggles === 0, r.gutters)
    check(`${k}: layout shift under 0.05`, r.cls < 0.05, r.cls)
    check(`${k}: the theme's picture hold alone lasts no more than its 900ms (and a frame)`, r.themeHoldMs <= 950, r.timeline)
  }
  for (const [k, r] of Object.entries(results.cold)) check(`first visit, ${k}: the scrollbar never comes and goes`, r.gutterToggles === 0, r.gutters)
}
process.exit(failures ? 1 : 0)
