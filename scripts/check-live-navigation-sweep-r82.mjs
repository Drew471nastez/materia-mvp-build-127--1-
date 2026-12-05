/**
 * ===========================================================================
 *  ROUND 82: MOVING AROUND A LIVE WEBSITE, EVERY MATERIA TEMPLATE, CLICK BY CLICK
 * ===========================================================================
 *   npx tsx scripts/check-live-navigation-sweep-r82.mjs
 *     TEMPLATES=merch,clothing   only these (slugs or template names; all 37 by default)
 *     WIDTHS=390,1280            the window widths
 *     JOBS=3                     templates at once
 *     RTT=60 KBPS=1600 CPU=4     the connection and, at 390, the CPU slowdown
 *     OUT=<file>                 every step's measurements as JSON
 *     FRAMES=<dir>               the screencast of each step, for a look
 *     NAV=<file>                 live-navigation.ts from elsewhere (git show origin/main:...), for a before
 *     REDUCED=1                  the visitor asks for less motion (no view transitions)
 *
 * The owner sees flashes, reloads and lag moving around a live website. The
 * first load of a page is another probe's (check-live-cold-r80.mjs); this is
 * the moving. Each template is drawn as the live route draws it (the engine's
 * answer(), the live head and end, the release watch, the personal fill and
 * every step the route takes on a page opened as a document), with a real
 * cart behind /cart/add, and followed by real clicks and taps:
 *
 *   collection   home, the header's link to a collection (on a phone through
 *                the menu drawer)
 *   product      a product card, scrolled to first
 *   variant      another option of the product        (no new document)
 *   add          Add to cart                          (no new document)
 *   cart         the cart page, from the drawer or the header
 *   back         Back to the product                  (the page kept: bfcache)
 *   back2        Back to the collection, where it was left
 *   forward      Forward to the product
 *   page         another page (About, a blog, a page in the menu or footer)
 *
 * For every step:
 *   docs       documents the tab loaded (CDP frameNavigated, by kind): a
 *              step that should keep the page loading one, a link loading
 *              two (a reload after landing), Back loading one (no bfcache,
 *              with Chromium's reasons)
 *   paint      click to the first frame of the screencast that differs from
 *              the page left, and click to the new page shown (unheld)
 *   blank      screencast frames between the click and the settled page that
 *              are flat (one colour) while neither the page left nor the
 *              page arrived is
 *   cls        layout shift after the page was shown
 *   scroll     a new page opened away from its top, or moved after it was
 *              shown; Back to a place other than where the page was left
 *   header     the header or announcement bar changing height or place
 *              after the page was shown
 *   fouc       frames after the page was shown with a stylesheet still
 *              coming in, and with the fonts still loading
 *   twice      the same code added again as a listener on the window or the
 *              document after Back brought the page back (its start up run a
 *              second time: clicks answered twice), the same script file
 *              twice in one page (each page's own factories, which add the
 *              same code once per sheet or slider, are not counted)
 *   dead       custom elements never defined and sliders never started on
 *              the page arrived
 *
 * Prints a line per finding and the ranking by templates hit.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import sharp from "sharp"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES } from "../lib/themes/marketplace-shared.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { formFields } from "../lib/storelib-theme/compat/form-fields.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"
import { cartHintCookie, withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withEagerFirstCards } from "../lib/storelib-theme/compat/first-cards.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withSharedThemeBlocks } from "../lib/storelib-theme/compat/theme-blocks.ts"
import * as liveNavigation from "../lib/website-builder/live-navigation.ts"
import { liveReleaseScript } from "../lib/website-builder/live-release-script.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const JOBS = Number(process.env.JOBS ?? 3)
const RTT = Number(process.env.RTT ?? 60), KBPS = Number(process.env.KBPS ?? 1600), CPU = Number(process.env.CPU ?? 4)
const FRAMES = process.env.FRAMES ?? ""
/* NAV=<file>: the live head and end from another copy of live-navigation.ts (an earlier round's, for a before and after). */
const { liveNavigationEnd, liveNavigationMarkup } = process.env.NAV ? await import(process.env.NAV) : liveNavigation
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

/* What the live route does to a page opened as a document (app/api/site-theme/site/[username]/[[...path]]/route.ts), in its order. */
function asLive(html, out) {
  let h = withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  h = withEagerFirstCards(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  h = withSharedHead(h).html
  return withSharedThemeBlocks(h).html
}
const MARKER = "aaaaaaaaaaaaaaaa"
function withRelease(html) {
  const tag = `<script data-storelib-release>${liveReleaseScript("shop", MARKER, Date.now())}</script>`
  const at = html.search(/<\/body>(?![\s\S]*<\/body>)/i)
  return at < 0 ? html + tag : `${html.slice(0, at)}${tag}${html.slice(at)}`
}

/* Read inside every document from its first script. Times are the epoch's, so the click and the page compare. */
const RECORDER = `(() => {
  if (window.__r82) return;
  const R = window.__r82 = { frames: [], shifts: [], shownAt: null, restoredAt: null, restored: 0, prerendered: !!document.prerendering, dupes: [], dupesAfterRestore: 0 };
  const counted = () => { try { localStorage.setItem('r82-docs', String((+localStorage.getItem('r82-docs') || 0) + 1)); } catch (e) {} };
  if (document.prerendering) document.addEventListener('prerenderingchange', counted, { once: true }); else counted();
  const now = () => performance.timeOrigin + performance.now();
  R.loaf = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (e.blockingDuration < 30 && e.duration < 120) continue; R.loaf.push({ t: Math.round(performance.timeOrigin + e.startTime), d: Math.round(e.duration), b: Math.round(e.blockingDuration), style: Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0), s: (e.scripts || []).slice().sort((a, b) => b.duration - a.duration).slice(0, 3).map((x) => Math.round(x.duration) + 'ms ' + (x.invoker || '').slice(0, 60) + ' @' + (x.sourceURL || '').split('/').pop().slice(0, 50) + ':' + (x.sourceFunctionName || '').slice(0, 30) + (x.forcedStyleAndLayoutDuration > 5 ? ' forced ' + Math.round(x.forcedStyleAndLayoutDuration) : '')) }); } }).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.shifts.push({ t: Math.round(performance.timeOrigin + e.startTime), v: e.value, src: (e.sources || []).slice(0, 2).map((s) => { const n = s.node; return n && n.tagName ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') : '?'; }) }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  /* The same code added twice to one target for one event: a start up run a second time. */
  const seen = new WeakMap();
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    try {
      if (fn && typeof fn === 'function' && (this === window || this === document || this === document.body || this === document.documentElement)) {
        let m = seen.get(this); if (!m) { m = new Map(); seen.set(this, m); }
        const capture = typeof opts === 'boolean' ? opts : !!(opts && opts.capture);
        const k = type + '|' + capture + '|' + Function.prototype.toString.call(fn).slice(0, 400);
        const was = m.get(k);
        if (was && was !== fn && !(opts && opts.once) && !/\\bthis\\b|\\[native code\\]/.test(Function.prototype.toString.call(fn))) { R.dupes.push(type + ' ' + (this === window ? 'window' : this === document ? 'document' : 'body') + ' ' + Function.prototype.toString.call(fn).replace(/\\s+/g, ' ').slice(0, 80)); if (R.restored) R.dupesAfterRestore++; }
        m.set(k, fn);
      }
    } catch (e) {}
    return add.call(this, type, fn, opts);
  };
  /* A press the page took over: who called preventDefault on it, and where the click landed. */
  R.taken = [];
  const pd = Event.prototype.preventDefault;
  Event.prototype.preventDefault = function () {
    try { if (/^(click|touchstart|touchend|pointerdown|pointerup|mousedown|mouseup)$/.test(this.type) && R.taken.length < 12) { const t = this.target; R.taken.push({ at: Math.round(now()), type: this.type, on: t && t.localName ? t.localName + (typeof t.className === 'string' && t.className ? '.' + t.className.trim().split(/\\s+/)[0] : '') : '?', by: String(new Error().stack || '').split('\\n').slice(2, 4).map((l) => l.trim().replace(/^at /, '').replace(/https?:\\/\\/[^/]+/, '').slice(0, 90)).join(' < ') }); } } catch (e) {}
    return pd.call(this);
  };
  addEventListener('click', (e) => { if (R.taken.length < 12) R.taken.push({ at: Math.round(now()), type: 'click landed', on: (e.target && e.target.localName) + ' ' + ((e.target && e.target.closest && e.target.closest('a[href]')) ? e.target.closest('a[href]').getAttribute('href') : 'no link'), by: e.defaultPrevented ? 'prevented' : 'free' }); });
  const head = () => { const h = document.querySelector('.shopify-section-group-header-group header, header, .header-wrapper, #shopify-section-header'); const r = h && h.getBoundingClientRect(); const b = document.querySelector('.announcement-bar, [class*=announcement]'); const rb = b && b.getBoundingClientRect(); return (r ? Math.round(r.top) + ',' + Math.round(r.height) : '-') + '|' + (rb ? Math.round(rb.height) : '-'); };
  const pending = () => { let n = 0; for (const l of document.querySelectorAll('link[rel=stylesheet]')) { if (!l.sheet && (!l.media || matchMedia(l.media).matches) && !l.disabled) n++; } return n; };
  let ticks = 0;
  const tick = () => {
    if (document.prerendering) { requestAnimationFrame(tick); return; }
    const de = document.documentElement;
    const held = de.hasAttribute('data-sl-arriving') || de.hasAttribute('data-mt-wait-pictures') ? 1 : 0;
    const t = Math.round(now());
    if (R.firstFrameAt == null && document.body) R.firstFrameAt = t;
    if (R.shownAt === null && document.body && !held) R.shownAt = t;
    if (de.hasAttribute('data-sl-arriving')) R.arrivingUntil = t;
    if (de.hasAttribute('data-mt-wait-pictures')) R.picturesUntil = t;
    R.frames.push({ t, y: Math.round(scrollY), held, h: head(), css: pending(), fonts: document.fonts && document.fonts.status === 'loading' ? 1 : 0, sh: de.scrollHeight });
    if (++ticks < 360) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  addEventListener('pagereveal', (e) => { R.revealAt = Math.round(now()); R.vt = !!e.viewTransition; });
  R.ev = [];
  addEventListener('pagereveal', (e) => R.ev.push('reveal-capture vt=' + !!e.viewTransition), true);
  addEventListener('pagereveal', (e) => R.ev.push('reveal-bubble vt=' + !!e.viewTransition));
  addEventListener('pageshow', (e) => R.ev.push('pageshow ' + e.persisted));
  addEventListener('pageshow', (e) => { if (!e.persisted) return; R.restored++; R.arrivingUntil = R.picturesUntil = null; R.frames = []; R.restoredAt = Math.round(now()); ticks = 0; requestAnimationFrame(() => { R.shownAt = Math.round(now()); tick(); }); });
})();`

/* Read in the page once the step has settled. `since` is the click, epoch ms. */
function readStep(since) {
  const R = window.__r82
  const after = R.frames.filter((f) => f.t >= R.shownAt)
  const changes = (k) => { let n = 0; for (let i = 1; i < after.length; i++) if (after[i][k] !== after[i - 1][k]) n++; return n }
  const nav = performance.getEntriesByType("navigation")[0]
  const scripts = [...document.querySelectorAll("script[src]")].map((s) => s.getAttribute("src"))
  const dead = [...new Set([...document.querySelectorAll(":not(:defined)")].map((e) => e.localName).filter((n) => n.includes("-")))]
  /* On screen only: a slider further down starts as it comes near (Materia's lazy-loading-swiper-before). */
  const sliders = [...document.querySelectorAll(".swiper")].filter((s) => { const r = s.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight && r.bottom > 0 && !s.classList.contains("swiper-initialized") })
  const sliderWhat = sliders.slice(0, 3).map((s) => String(s.className).trim().split(/\s+/).slice(0, 3).join(".") + " in " + (s.closest("[id^=shopify-section]")?.id ?? "?").replace("shopify-section-", "") + (s.closest("[aria-hidden=true], [inert]") ? " hidden" : ""))
  return {
    url: location.pathname + location.search,
    type: nav && nav.type,
    notRestored: nav && nav.notRestoredReasons ? JSON.stringify(nav.notRestoredReasons.reasons ?? nav.notRestoredReasons).slice(0, 300) : null,
    prerendered: R.prerendered,
    restored: R.restored,
    shownAt: R.shownAt,
    restoredAt: R.restoredAt,
    revealAt: R.revealAt, vt: R.vt, arrivingUntil: R.arrivingUntil || null, picturesUntil: R.picturesUntil || null,
    firstFrameAt: R.restored ? R.restoredAt : R.firstFrameAt,
    responseStart: nav && !R.restored ? Math.round(performance.timeOrigin + nav.responseStart) : null,
    dcl: nav && !R.restored ? Math.round(performance.timeOrigin + nav.domContentLoadedEventEnd) : null,
    delivery: nav ? nav.deliveryType || (nav.transferSize === 0 && nav.decodedBodySize > 0 ? "cache" : "") : null,
    ev: R.ev.slice(-8),
    /* What the page asked the server for after the press: the cart, a section, the visitor's part. */
    taken: (R.taken || []).filter((x) => x.at >= since - 20),
    asked: performance.getEntriesByType("resource").filter((e) => performance.timeOrigin + e.startTime >= since && /fetch|xmlhttprequest/.test(e.initiatorType)).map((e) => { const u = new URL(e.name); return u.pathname + (u.search ? "?" + [...u.searchParams.keys()].join("&") : "") }),
    loaf: R.loaf.filter((x) => x.t >= since - 20).slice(0, 6),
    blocked: R.loaf.filter((x) => x.t >= since - 20).reduce((a, x) => a + x.b, 0),
    cls: Math.round(R.shifts.filter((s) => s.t >= since).reduce((a, s) => a + s.v, 0) * 1000) / 1000,
    shifts: R.shifts.filter((s) => s.t >= since && s.v > 0.005).slice(0, 3),
    firstY: after.length ? after[0].y : null,
    ys: [...new Set(after.map((f) => f.y))].slice(0, 6),
    y: Math.round(scrollY),
    header: changes("h"),
    headerValues: [...new Set(after.map((f) => f.h))].slice(0, 4),
    unstyled: after.filter((f) => f.css > 0).length,
    fontsLoading: after.filter((f) => f.fonts).length,
    heightJumps: after.filter((f, i) => i > 0 && Math.abs(f.sh - after[i - 1].sh) > 200).length,
    dupes: R.dupes.slice(0, 6),
    dupesAfterRestore: R.dupesAfterRestore,
    twiceScripts: scripts.filter((s, i) => scripts.indexOf(s) !== i).slice(0, 4),
    dead: dead.slice(0, 6),
    sliders: sliders.length,
    sliderWhat,
    docs: +localStorage.getItem("r82-docs") || 0,
    drawer: document.documentElement.classList.contains("open-drawer") || !!document.querySelector("cart-notification.active, cart-drawer[open], .cart-drawer.active, cart-notification[open]"),
  }
}

/* A frame as 24x24 grey: flat when every pixel is nearly the same. */
async function grey(b64) {
  const { data } = await sharp(Buffer.from(b64, "base64")).resize(24, 24, { fit: "fill" }).greyscale().raw().toBuffer({ resolveWithObject: true })
  let s = 0
  for (const v of data) s += v
  const mean = s / data.length
  let d = 0
  for (const v of data) d += (v - mean) ** 2
  return { px: data, mean, sd: Math.sqrt(d / data.length) }
}
const differ = (a, b) => { let s = 0; for (let i = 0; i < a.px.length; i++) s += Math.abs(a.px[i] - b.px[i]); return s / a.px.length }

async function openTab(browser, width) {
  const phone = width < 600
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(phone ? { width, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width, height: 800 })
  page.setDefaultNavigationTimeout(240000)
  page.setDefaultTimeout(60000)
  await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
  await page.evaluateOnNewDocument(RECORDER)
  if (process.env.REDUCED) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }])
  const cdp = await page.createCDPSession()
  await cdp.send("Page.enable")
  await cdp.send("Network.enable")
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT, downloadThroughput: KBPS * 1024, uploadThroughput: KBPS * 512 })
  if (phone && CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
  const navs = []
  cdp.on("Page.frameNavigated", (e) => { if (!e.frame.parentId) navs.push({ t: Date.now(), type: e.type, url: e.frame.url }) })
  /* Why Back or Forward loaded the page again, in Chromium's own words. */
  const bfMiss = []
  cdp.on("Page.backForwardCacheNotUsed", (e) => bfMiss.push((e.notRestoredExplanations ?? []).map((x) => `${x.type}:${x.reason}${x.context ? ` (${x.context})` : ""}`).join(", ")))
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 160)))
  const shots = []
  let last = null
  cdp.on("Page.screencastFrame", (f) => {
    const s = { t: f.metadata.timestamp * 1000, data: f.data }
    shots.push(s)
    if (shots.length > 400) shots.shift()
    last = s
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 40, maxWidth: 400, maxHeight: 900, everyNthFrame: 1 })
  return { ctx, page, cdp, navs, bfMiss, errors, shots, phone, yByUrl: {}, lastShot: () => last }
}

async function settle(page, ms = 1800) {
  for (let i = 0; i < 300; i++) { const ok = await page.evaluate(() => document.readyState === "complete" && !!window.__r82 && window.__r82.shownAt !== null).catch(() => false); if (ok) break; await sleep(50) }
  await sleep(ms)
}

/* A press as a hand makes it: a tap on a phone; on a desktop the pointer rests on it first (the prerender's moderate eagerness). Returns the press's epoch ms. */
async function press(tab, handle) {
  tab.pressed = await handle.evaluate((a) => (a.getAttribute("href") || a.localName) + " " + (a.textContent || "").trim().slice(0, 30)).catch(() => "?")
  /* A header's link: from the top of the page, where the header is (a sticky header hides as the page scrolls down). */
  const inHeader = await handle.evaluate((a) => !!a.closest("header, .shopify-section-group-header-group"))
  if (inHeader) await tab.page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }))
  else await handle.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }))
  await sleep(inHeader ? 700 : 350)
  const box = await handle.boundingBox()
  if (!box) throw new Error("not on screen")
  const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 30)
  /* What a finger there would touch: the element itself, or something over it. A popup over it is closed first, as a visitor closes it. */
  const hit = () => handle.evaluate((e, x, y) => { const h = document.elementFromPoint(x, y); return !h || e.contains(h) || h.contains(e) ? null : h.localName + (h.className && typeof h.className === "string" ? "." + h.className.trim().split(/\s+/)[0] : "") }, x, y)
  let over = await hit()
  if (over && /popup|modal|overlay|newsletter|cookie|age/i.test(over)) {
    await tab.page.evaluate((x, y) => { const h = document.elementFromPoint(x, y); const box = h && h.closest("[class*=popup], [class*=modal], [class*=newsletter], [class*=cookie], dialog, [role=dialog]") || document; const c = [...box.querySelectorAll("[class*=close], [aria-label*=lose], [data-close], button[name=close]")].find((b) => b.getClientRects().length); if (c) c.click() }, x, y)
    await tab.page.keyboard.press("Escape").catch(() => {})
    await sleep(600)
    over = await hit()
  }
  if (over) throw new Error(`covered by ${over}`)
  tab.yByUrl[tab.page.url()] = await tab.page.evaluate(() => Math.round(scrollY))
  if (tab.phone) {
    const t = Date.now()
    await tab.page.touchscreen.tap(x, y)
    return t
  }
  await tab.page.mouse.move(x, y, { steps: 5 })
  await sleep(300)
  const t = Date.now()
  await tab.page.mouse.down()
  await sleep(50)
  await tab.page.mouse.up()
  return t
}

/* The first visible element of a list of selectors. */
async function visible(page, selectors) {
  for (const s of selectors) {
    const all = await page.$$(s)
    for (const h of all) {
      const ok = await h.evaluate((e) => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width > 4 && r.height > 4 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight + 4000 && st.visibility !== "hidden" && st.display !== "none" && !e.closest("[hidden], [aria-hidden=true], template, .visually-hidden") }).catch(() => false)
      if (ok) return h
    }
  }
  return null
}

/**
 * One step: act, wait for it to settle, read it. `expect` is "doc" (one new
 * document), "keep" (no new document) or "restore" (Back or Forward, from
 * the back/forward cache). `left` is where the page Back returns to was left.
 */
async function step(tab, label, expect, act, extra = {}) {
  const { page } = tab
  const from = page.url()
  const before = tab.lastShot()
  const navsBefore = tab.navs.length
  const missBefore = tab.bfMiss.length
  const docsBefore = await page.evaluate(() => +localStorage.getItem("r82-docs") || 0).catch(() => 0)
  tab.shots.length = 0
  let t0
  try {
    t0 = await act()
  } catch (e) {
    return { label, skipped: String(e.message ?? e).slice(0, 120) }
  }
  if (expect !== "keep") for (let i = 0; i < 200 && page.url() === from; i++) await sleep(25)
  await settle(page, expect === "keep" ? 1500 : 1800)
  const r = await page.evaluate(readStep, t0).catch((e) => ({ error: String(e).slice(0, 120) }))
  /* Back and Forward: where this page was when it was left, whichever page it is. */
  if (expect === "restore") extra = { ...extra, left: tab.yByUrl[page.url()] }
  const navs = tab.navs.slice(navsBefore)
  r.label = label
  r.bfMiss = tab.bfMiss.slice(missBefore)
  r.pressed = tab.pressed
  tab.pressed = null
  r.expect = expect
  r.from = new URL(from).pathname + new URL(from).search
  r.loads = navs.filter((n) => n.type !== "BackForwardCacheRestore").length
  r.bfcache = navs.filter((n) => n.type === "BackForwardCacheRestore").length
  r.newDocs = (r.docs ?? 0) - docsBefore
  if (r.responseStart && r.responseStart >= t0 - 50) { r.toResponse = r.responseStart - t0; r.toDcl = r.dcl > 0 ? r.dcl - t0 : null; r.toFirstFrame = r.firstFrameAt - t0 }
  for (const k of ["revealAt", "arrivingUntil", "picturesUntil"]) r["to" + k[0].toUpperCase() + k.slice(1)] = r[k] && r[k] >= t0 - 50 ? r[k] - t0 : null
  r.toShown = r.restoredAt && r.restoredAt >= t0 - 50 ? r.shownAt - t0 : r.shownAt && r.shownAt >= t0 - 50 ? r.shownAt - t0 : null
  if (extra.left !== undefined) r.left = extra.left
  /* The screencast: the first frame that is not the page left, and flat frames between. */
  const shots = tab.shots.filter((s) => s.t >= t0 - 20)
  r.frames = shots.length
  if (before && shots.length) {
    const b = await grey(before.data)
    const g = []
    for (const s of shots) g.push({ t: s.t, ...(await grey(s.data)) })
    const end = g[g.length - 1]
    const firstChange = g.find((x) => differ(x, b) > 6)
    r.toChange = firstChange ? Math.round(firstChange.t - t0) : null
    r.blank = b.sd > 6 && end.sd > 6 ? g.filter((x) => x.sd < 2.5).length : 0
    r.blankAt = g.filter((x) => x.sd < 2.5).slice(0, 3).map((x) => [Math.round(x.t - t0), Math.round(x.mean)])
    if (FRAMES) {
      const dir = join(FRAMES, extra.key ?? "x", label)
      mkdirSync(dir, { recursive: true })
      shots.forEach((s, i) => writeFileSync(join(dir, `${String(i).padStart(3, "0")}-${Math.round(s.t - t0)}ms.jpg`), Buffer.from(s.data, "base64")))
    }
  }
  return r
}

/* What went wrong in a step, each with a cause to fix. */
function problems(r) {
  const out = []
  if (r.skipped || r.error) return out
  if (r.expect === "keep" && r.loads > 0) out.push(["reload where the page should stay", { loads: r.loads, url: r.url, type: r.type }])
  if (r.expect === "doc" && r.loads > 1) out.push(["a second document after landing", { loads: r.loads, type: r.type }])
  if (r.expect === "doc" && r.loads === 0 && r.url === r.from) { out.push(["the link did not go anywhere", { url: r.url, pressed: r.pressed, taken: r.taken }]); return out }
  if (r.type === "reload") out.push(["navigation type reload", { url: r.url }])
  if (r.expect === "restore" && r.loads > 0) out.push(["Back or Forward loaded the page again (no bfcache)", { reasons: r.bfMiss.length ? r.bfMiss : r.notRestored }])
  if (r.blank > 0) out.push(["blank frames", { n: r.blank, at: r.blankAt }])
  if (r.cls >= 0.05) out.push(["layout shift after the swap", { cls: r.cls, shifts: r.shifts }])
  if (r.expect === "doc" && r.firstY > 8) out.push(["a new page opened away from its top", { firstY: r.firstY, ys: r.ys }])
  if (r.expect === "doc" && r.ys.length > 1 && r.ys.some((y) => y > 8)) out.push(["the page scrolled by itself after it was shown", { ys: r.ys }])
  if (r.expect === "restore" && r.left !== undefined && Math.abs(r.y - r.left) > 40) out.push(["Back to the wrong place", { left: r.left, now: r.y }])
  if (r.header > 0 && r.expect !== "keep") out.push(["header or announcement bar moved after the swap", { values: r.headerValues }])
  if (r.unstyled > 0) out.push(["a stylesheet still coming in after the page was shown (FOUC)", { frames: r.unstyled }])
  if (r.fontsLoading > 6) out.push(["fonts still loading after the page was shown", { frames: r.fontsLoading }])
  if (r.twiceScripts.length) out.push(["a script file twice in the page", r.twiceScripts])
  if (r.sliders) out.push(["a slider never started", { n: r.sliders, what: r.sliderWhat }])
  if (r.expect !== "keep" && r.toShown !== null && r.toShown > (r.expect === "restore" ? 300 : 1500)) out.push(["slow from click to the new page", { ms: r.toShown, response: r.toResponse, dcl: r.toDcl, firstFrame: r.toFirstFrame, delivery: r.delivery }])
  if (r.blocked > 300) out.push(["main thread blocked after the step", { ms: r.blocked, loaf: r.loaf.slice(0, 3) }])
  return out
}

async function journey(browser, base, width, key, product, reset) {
  reset()
  const tab = await openTab(browser, width)
  const { page } = tab
  const steps = []
  const add = (r) => { steps.push(r); return r }
  try {
    await page.goto(base + "/", { waitUntil: "load" })
    await settle(page, 2200)
    /* collection: the header's link (a phone's through its menu drawer). */
    add(await step(tab, "collection", "doc", async () => {
      if (tab.phone) {
        const toggle = await visible(page, [".nav-toggle", "[data-action='toggle-nav']", "header button[aria-controls*=menu]", "header .menu-toggle"])
        if (toggle) {
          await press(tab, toggle)
          await sleep(700)
          const inDrawer = await visible(page, [".navigation.mobile a[href^='/collections/']", "nav-drawer a[href^='/collections/']", ".mobile-nav a[href^='/collections/']", "[class*=drawer] a[href^='/collections/']"])
          if (inDrawer) return press(tab, inDrawer)
          await page.keyboard.press("Escape")
          await sleep(400)
        }
      }
      const link = await visible(page, ["header a[href^='/collections/']", "main a[href^='/collections/']", "a[href^='/collections/']"])
      if (!link) throw new Error("no collection link")
      return press(tab, link)
    }, { key }))
    /* product: the card scrolled to, its place kept for Back. */
    add(await step(tab, "product", "doc", async () => {
      const card = (await visible(page, [`main a[href^='/products/${product}']`, "main a[href^='/products/']", "a[href^='/products/']"]))
      if (!card) throw new Error("no product card")
      await card.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }))
      await sleep(600)
      return press(tab, card)
    }, { key }))
    /* variant: another value of the first option. */
    add(await step(tab, "variant", "keep", async () => {
      const opt = await visible(page, ["main variant-radios input[type=radio]:not(:checked) + label", "main variant-selects input[type=radio]:not(:checked) + label", "main .product-form__input input[type=radio]:not(:checked) + label", "main fieldset input[type=radio]:not(:checked) + label", "main [data-option-value]:not(.active):not(.selected)", "main .swatch:not(.active) label"])
      if (opt) return press(tab, opt)
      const sel = await visible(page, ["main variant-selects select", "main select[name^='options'], main select.product-form__input", "main select[name='id']"])
      if (!sel) throw new Error("no option to choose")
      const t = Date.now()
      await sel.evaluate((s) => { const o = [...s.options].find((x) => !x.selected && !x.disabled); if (o) { s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })) } })
      return t
    }, { key }))
    /* add: Add to cart. */
    add(await step(tab, "add", "keep", async () => {
      const btn = await visible(page, ["main form[action*='/cart/add'] button[name=add]:not([disabled])", "main button[name=add]:not([disabled])", "main [type=submit][name=add]"])
      if (!btn) throw new Error("no Add to cart")
      return press(tab, btn)
    }, { key }))
    /* cart: from the drawer's own link, or the header's. */
    add(await step(tab, "cart", "doc", async () => {
      let link = await visible(page, ["cart-notification a[href='/cart']", "[class*=drawer] a[href='/cart']", "cart-drawer a[href='/cart']", "[class*=drawer] a[href$='/cart']"])
      if (!link) {
        /* A drawer with Checkout and no link to the cart page: closed with its own close, as a visitor closes it, then the header's cart. */
        const close = await visible(page, ["cart-notification [class*=close]", "[class*=minicart] [class*=close]", "[class*=drawer] [class*=close]"])
        if (close) await press(tab, close).catch(() => {})
        else await page.keyboard.press("Escape")
        for (let i = 0; i < 30 && (await page.evaluate(() => document.documentElement.classList.contains("open-drawer")).catch(() => false)); i++) await sleep(100)
        await sleep(300)
        link = await visible(page, ["header a[href='/cart']", "header a[href$='/cart']", "a[href='/cart']", "a[href$='/cart']"])
      }
      if (!link) throw new Error("no link to the cart")
      const t = await press(tab, link)
      /* The header's cart icon can open the drawer: then its own link. */
      await sleep(900)
      if (new URL(page.url()).pathname !== "/cart") {
        const inner = await visible(page, ["cart-notification a[href='/cart']", "[class*=drawer] a[href='/cart']"]).catch(() => null)
        if (inner) return press(tab, inner)
        if (await page.evaluate(() => document.documentElement.classList.contains("open-drawer")).catch(() => false)) throw new Error("the cart opens as a drawer only (Checkout, no cart page link)")
      }
      return t
    }, { key }))
    add(await step(tab, "back", "restore", async () => { tab.yByUrl[page.url()] = await page.evaluate(() => Math.round(scrollY)); const t = Date.now(); await page.goBack({ waitUntil: "load", timeout: 30000 }).catch(() => {}); return t }, { key }))
    add(await step(tab, "back2", "restore", async () => { tab.yByUrl[page.url()] = await page.evaluate(() => Math.round(scrollY)); const t = Date.now(); await page.goBack({ waitUntil: "load", timeout: 30000 }).catch(() => {}); return t }, { key }))
    add(await step(tab, "forward", "restore", async () => { tab.yByUrl[page.url()] = await page.evaluate(() => Math.round(scrollY)); const t = Date.now(); await page.goForward({ waitUntil: "load", timeout: 30000 }).catch(() => {}); return t }, { key }))
    add(await step(tab, "page", "doc", async () => {
      if (tab.phone) {
        const toggle = await visible(page, [".nav-toggle", "[data-action='toggle-nav']", "header button[aria-controls*=menu]", "header .menu-toggle"])
        if (toggle) {
          await press(tab, toggle)
          await sleep(700)
          const inDrawer = await visible(page, [".navigation.mobile a[href^='/pages/']", ".navigation.mobile a[href^='/blogs/']", "[class*=drawer] a[href^='/pages/']", "[class*=drawer] a[href^='/blogs/']"])
          if (inDrawer) return press(tab, inDrawer)
          await page.keyboard.press("Escape")
          await sleep(400)
        }
      }
      const link = await visible(page, ["header a[href^='/pages/']", "header a[href^='/blogs/']", "footer a[href^='/pages/']", "footer a[href^='/blogs/']", "a[href^='/pages/']", "a[href^='/blogs/']", "footer a[href='/search']"])
      if (!link) throw new Error("no other page linked")
      return press(tab, link)
    }, { key }))
  } catch (e) {
    steps.push({ label: "journey", error: String(e.message ?? e).slice(0, 200) })
  } finally {
    steps.errors = tab.errors.slice(0, 4)
    await tab.ctx.close().catch(() => {})
  }
  return steps
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"], ignoreDefaultArgs: ["--hide-scrollbars"] })
const results = {}
const findings = []

async function one(t) {
  const imported = await importTemplate(`materia/${t.template}`)
  const built = auditSite(imported, t.template, false, { own: true })
  const pages = Object.keys(built.site.pages)
  built.site.menus = compatMenus({
    "main-menu": { title: "Main menu", links: [
      { title: "Home", url: "/" },
      { title: "Shop", url: "/collections/all" },
      { title: "About us", url: "/pages/about" },
      { title: "More", url: "#", links: [{ title: "Contact", url: "/pages/contact" }, { title: "Blog", url: "/blogs/news" }] },
    ] },
    footer: { title: "Footer", links: [{ title: "Search", url: "/search" }, { title: "FAQ", url: "/pages/faqs" }] },
  }, pages)
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const products = built.site.products
  const product = (products.find((p) => (p.settings.variants ?? []).length > 1) ?? products[0]).settings.slug
  /* The visitor's cart, kept by this server as the live route keeps it in a cookie. */
  let cart = []
  const route = (url, req, res) => {
    if (url.pathname === "/api/public/site-release") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ marker: MARKER })); return true }
    if (req.method !== "POST" || !/^\/cart\//.test(url.pathname)) return false
    const chunks = []
    req.on("data", (c) => chunks.push(c))
    req.on("end", async () => {
      try {
        const raw = Buffer.concat(chunks)
        const type = String(req.headers["content-type"] ?? "")
        let body = null
        if (type.includes("json")) body = JSON.parse(raw.toString("utf8") || "{}")
        else if (type.includes("form")) body = formFields([...(await new Request("http://x/", { method: "POST", headers: { "content-type": type }, body: raw }).formData()).entries()])
        const ajax = req.headers["x-requested-with"] === "XMLHttpRequest" || type.includes("json") || String(req.headers.accept ?? "").includes("application/json")
        const ref = req.headers.referer ? new URL(req.headers.referer) : null
        const out = await answer(built.site, { method: "POST", path: url.pathname, query: url.searchParams, body, cart, ajax, referer: ref ? ref.pathname + ref.search : undefined })
        if (out.cart) cart = out.cart
        /* The cart's readable count beside it, as the live route writes it: what a shared page's fill asks by. */
        res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type, "Set-Cookie": ["__cart=1; Path=/", cartHintCookie(cart.reduce((n, l) => n + (Number(l.q) || 0), 0), false)] })
        res.end(out.body)
      } catch (e) {
        res.writeHead(500); res.end(String(e))
      }
    })
    return true
  }
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), { post: asLive, every: withRelease, route, cart: () => cart, assetCache: "public, max-age=31536000, immutable" })
  try {
    for (const width of WIDTHS) {
      const key = `${t.slug} ${width}`
      const steps = await journey(browser, base, width, key, product, () => { cart = [] })
      results[key] = steps
      for (const r of steps) {
        if (r.error) { findings.push({ key, step: r.label, what: "journey failed", detail: r.error }); console.log(`  FAIL  ${key} ${r.label}: ${r.error}`); continue }
        if (r.skipped) { console.log(`  skip  ${key} ${r.label}: ${r.skipped}`); continue }
        for (const [what, detail] of problems(r)) { findings.push({ key, template: t.slug, width, step: r.label, what, detail }); console.log(`  FAIL  ${key} ${r.label}: ${what}  ${JSON.stringify(detail).slice(0, 300)}`) }
      }
      const line = steps.filter((r) => !r.error && !r.skipped).map((r) => `${r.label} ${r.loads}L${r.bfcache ? "+bf" : ""} ${r.toChange ?? "-"}/${r.toShown ?? "-"}ms${r.blank ? ` blank${r.blank}` : ""}`).join(" | ")
      console.log(`${key}: ${line}`)
    }
  } finally {
    server.close()
  }
}

try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) { const t = queue.shift(); try { await one(t) } catch (e) { findings.push({ key: t.slug, what: "template failed", detail: String(e).slice(0, 300) }); console.log(`  FAIL  ${t.slug}: ${String(e).slice(0, 300)}`) } } }))
} finally {
  await browser.close()
}

/* The ranking: each problem by how many templates it hit, at which widths and steps. */
const rank = new Map()
for (const f of findings) {
  const k = `${f.what} @ ${f.step}`
  const e = rank.get(k) ?? { templates: new Set(), widths: new Set(), n: 0 }
  e.templates.add(f.template ?? f.key); e.widths.add(f.width); e.n++
  rank.set(k, e)
}
console.log("\nby templates hit:")
for (const [k, e] of [...rank].sort((a, b) => b[1].templates.size - a[1].templates.size)) console.log(`  ${String(e.templates.size).padStart(2)} templates  ${k}  (${[...e.widths].join(",")}; ${e.n} in all)`)
/* The totals the report quotes. */
const all = Object.values(results).flat().filter((r) => r && !r.error && !r.skipped)
const median = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null }
const totals = {
  steps: all.length,
  unexpectedLoads: all.filter((r) => (r.expect === "keep" && r.loads > 0) || (r.expect === "doc" && r.loads > 1) || (r.expect === "restore" && r.loads > 0)).length,
  blankFrames: all.reduce((s, r) => s + (r.blank || 0), 0),
  clickToShownMedian: { doc: median(all.filter((r) => r.expect === "doc").map((r) => r.toShown)), restore: median(all.filter((r) => r.expect === "restore").map((r) => r.toShown)) },
  clickToChangeMedian: { doc: median(all.filter((r) => r.expect === "doc").map((r) => r.toChange)), keep: median(all.filter((r) => r.expect === "keep").map((r) => r.toChange)), restore: median(all.filter((r) => r.expect === "restore").map((r) => r.toChange)) },
}
console.log("\ntotals", JSON.stringify(totals))
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ totals, findings, results }, null, 1))
console.log(`\n${TEMPLATES.length} templates, ${findings.length} findings`)
process.exit(findings.length ? 1 : 0)
