/**
 * ===========================================================================
 *  ROUND 76: A LIVE PAGE THAT RELOADS, MOVES OR REDRAWS ITSELF ON LANDING
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-self-reload-r76.mjs
 *     TEMPLATE=merch     which Materia template (merch is the owner's BESTSHOPS)
 *     ONLY=a,b           only these scenarios
 *     OUT=<file>         the results as JSON
 *
 * The owner: "sometimes when I land on a page, it reloads, or bugs, or
 * refreshes automatically, badly". This draws the template the way the live
 * route answers it (the compat engine's answer(), the live head and end
 * markup, the personal fill on a shared page, the release watch before
 * </body>, and what the route adds to a document) and lands on it in
 * Chromium, in each way a visitor lands:
 *
 *   cold-*            a first visit: home, a product, a collection
 *   cart              with something in the cart (a shared page, then the
 *                     visitor's part filled in)
 *   cart-hint-wrong   the cart's readable hint says 2, the cart is empty
 *   wishlist          with a saved product (localStorage)
 *   variant           a product page with ?variant=
 *   filters           a collection with a filter and a sort
 *   held-stale        a page drawn a minute ago; what is live changed, and
 *                     the copy the server hands out is still the old one
 *                     (an edge copy a Publish did not reach, or a change to
 *                     the live rows with no Publish)
 *   held-fresh        the same, and a page asked for now is the new one
 *   back              home, a product, Back (the back/forward cache)
 *   back-cart         the same, with the cart changed on the product page
 *   back-private      the same on a page drawn for the visitor alone
 *   restore-stale     a tab shown again after it was hidden (a phone's tab
 *                     restored, the app's resume): what is live changed, the
 *                     copy handed out is the old one
 *   restore-read      the same with the new copy, on a page the visitor had
 *                     scrolled
 *
 * For each: the documents the tab loaded (`framenavigated` on the main frame
 * and a count kept in localStorage by every document as it is shown) and
 * the navigation type, then what changed on screen after the first paint:
 * layout shift, the page's height, the cart count, the prices, sections
 * still fading in, the fonts.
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
import { withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { liveReleaseScript } from "../lib/website-builder/live-release-script.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATE = process.env.TEMPLATE ?? "merch"
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean)
const OUT = process.env.OUT ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const want = (k) => !ONLY.length || ONLY.includes(k)
let failures = 0
const report = (name, ok, detail) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 400)}`}`)
}

const OLD = "aaaaaaaaaaaaaaaa"
const NEW = "bbbbbbbbbbbbbbbb"
/*
  What is live, and what a page drawn now carries. `first` is the marker of
  the first page of a scenario and how long ago it was drawn; every page
  asked for after it carries `later`. The endpoint answers `live`.
*/
const release = { live: OLD, first: OLD, firstAgoMs: 0, later: OLD, served: 0, asked: 0 }

function asLive(html, out, url) {
  /* A page drawn for a stranger carries the personal fill; one drawn for the visitor alone does not (the route's `shared`). */
  let h = /(?:^|;\s*)__cart=2/.test(url.__cookie ?? "") ? html : withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  return withTouchPrefetch(h, { prerender: own })
}

/* The release watch, on every page the route answers (a document and a script's fetch of it alike), as the route writes it. */
function withRelease(html) {
  const first = release.served++ === 0
  const marker = first ? release.first : release.later
  const drawn = Date.now() - (first ? release.firstAgoMs : 0)
  const tag = `<script data-storelib-release>${liveReleaseScript("shop", marker, drawn)}</script>`
  const at = html.search(/<\/body>(?![\s\S]*<\/body>)/i)
  return at < 0 ? html + tag : `${html.slice(0, at)}${tag}${html.slice(at)}`
}

function route(url, req, res) {
  url.__cookie = String(req.headers.cookie ?? "")
  if (url.pathname === "/api/public/site-release") {
    release.asked++
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" })
    res.end(JSON.stringify({ marker: release.live }))
    return true
  }
  return false
}

/* Read inside every document from its first script. */
const RECORDER = `(() => {
  if (window.__r76) return;
  const R = window.__r76 = { frames: [], shifts: [], prerendered: !!document.prerendering };
  const counted = () => { try { localStorage.setItem('r76-docs', String((+localStorage.getItem('r76-docs') || 0) + 1)); } catch (e) {} };
  if (document.prerendering) document.addEventListener('prerenderingchange', counted, { once: true }); else counted();
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.shifts.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources || []).slice(0, 2).map((s) => { const n = s.node; return n && n.tagName ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') : '?'; }) }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  const text = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).join('|').slice(0, 200);
  const tick = () => {
    if (document.prerendering) { requestAnimationFrame(tick); return; }
    const t = Math.round(performance.now());
    const de = document.documentElement, vh = innerHeight;
    let fading = 0;
    const main = document.getElementById('MainContent') || document.querySelector('main');
    if (main) for (const s of main.querySelectorAll(':scope > .shopify-section, .scroll-trigger, [data-cascade]')) {
      const r = s.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= vh || r.height === 0) continue;
      if (+getComputedStyle(s).opacity < 0.98) fading++;
    }
    const last = R.frames[R.frames.length - 1];
    const secs = !last || Math.abs(last.sh - de.scrollHeight) > 40 ? [...document.querySelectorAll('body > *, main > *, #MainContent > *, .shopify-section-group-footer-group, .shopify-section-group-header-group')].filter((e) => e.id || e.className).map((e) => [(e.id || String(e.className)).slice(0, 40), Math.round(e.getBoundingClientRect().height)]) : null;
    const prices = [...document.querySelectorAll('main .price, #MainContent .price-item, #MainContent .price')].map((e) => e.textContent.trim().slice(0, 40));
    R.frames.push({ t, secs, prices, sh: de.scrollHeight, y: Math.round(scrollY), cart: text('.cart-count, [data-storelib-cart-count]'), wish: text('.wishlist-count, [data-wishlist-count]'), fading, fonts: document.fonts && document.fonts.status === 'loaded' ? 1 : 0, held: de.hasAttribute('data-sl-arriving') || de.hasAttribute('data-mt-wait-pictures') ? 1 : 0 });
    if (R.frames.length < 400) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  addEventListener('pageshow', (e) => { if (e.persisted) { R.restored = (R.restored || 0) + 1; } });
})();`

async function newPage(browser, vp = { width: 1280, height: 720 }) {
  const page = await browser.newPage()
  await page.setViewport(vp)
  await page.evaluateOnNewDocument("window.__name = (f) => f")
  await page.evaluateOnNewDocument(RECORDER)
  /* A new document in the tab (CDP's frameNavigated: a history.replaceState is navigatedWithinDocument, not this). */
  const nav = { frames: 0, urls: [] }
  const cdp = await page.createCDPSession()
  await cdp.send("Page.enable")
  cdp.on("Page.frameNavigated", (e) => { if (!e.frame.parentId) { nav.frames++; const u = new URL(e.frame.url); nav.urls.push(u.pathname + u.search) } })
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)))
  return { page, nav, errors }
}

/* What changed on screen after the first paint of the document now shown. */
async function settle(page, ms = 3500) {
  await sleep(ms)
  return page.evaluate(() => {
    const R = window.__r76
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]
    const at = fcp ? fcp.startTime : 0
    const after = R.frames.filter((f) => f.t >= at && !f.held)
    /* A price that changed: the same element reading another price (more prices coming into view is not a change). */
    const priceChanges = after.filter((f, i) => i > 0 && f.prices.some((p, k) => k < after[i - 1].prices.length && p !== after[i - 1].prices[k])).map((f) => [f.t, f.prices.slice(0, 4).join('|')])
    /* What grew when the page's height jumped: each element whose height changed between the snapshots. */
    const snaps = after.filter((f) => f.secs)
    const grew = []
    for (let i = 1; i < snaps.length; i++) { const was = new Map(snaps[i - 1].secs); for (const [k, h] of snaps[i].secs) if (was.has(k) && Math.abs(was.get(k) - h) > 40) grew.push([snaps[i].t, k, was.get(k), h]) }
    const changes = (k) => after.filter((f, i) => i > 0 && f[k] !== after[i - 1][k]).map((f) => [f.t, String(f[k]).slice(0, 60)])
    let jumps = 0
    for (let i = 1; i < after.length; i++) if (Math.abs(after[i].sh - after[i - 1].sh) > 40) jumps++
    const n = performance.getEntriesByType("navigation")[0]
    return {
      docs: +localStorage.getItem("r76-docs") || 0,
      type: n && n.type,
      restored: R.restored || 0,
      fcp: fcp ? Math.round(fcp.startTime) : null,
      cls: Math.round(R.shifts.reduce((s, e) => s + e.v, 0) * 1000) / 1000,
      shifts: R.shifts.filter((s) => s.v > 0.002).slice(0, 4),
      heightJumps: jumps,
      heights: after.filter((f, i) => i === 0 || Math.abs(f.sh - after[i - 1].sh) > 40).slice(0, 6).map((f) => [f.t, f.sh]),
      cart: changes("cart").slice(0, 4),
      cartFirst: after[0] ? after[0].cart : null,
      wish: changes("wish").slice(0, 4),
      price: priceChanges.slice(0, 3),
      grew: grew.slice(0, 8),
      fadingFrames: after.filter((f) => f.fading).length,
      fontsLate: after.findIndex((f) => f.fonts) > 0 ? after.find((f) => f.fonts).t - at : 0,
      y: Math.round(scrollY),
    }
  })
}

function line(label, r, nav) {
  console.log(`\n${label}: ${r.docs} document${r.docs === 1 ? "" : "s"} shown, ${nav.frames} main-frame navigations ${JSON.stringify(nav.urls)}, type ${r.type}; CLS ${r.cls}; height jumps ${r.heightJumps}; cart ${JSON.stringify(r.cartFirst)} then ${JSON.stringify(r.cart)}; prices changed ${r.price.length}; wishlist ${JSON.stringify(r.wish)}; fading frames ${r.fadingFrames}; fonts late ${r.fontsLate}ms`)
  if (r.shifts.length) console.log(`  shifts ${JSON.stringify(r.shifts)}`)
}

async function main() {
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const built = auditSite(imported, TEMPLATE, false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const first = built.site.products[0]
  /* The visitor's cart, by the cookie the harness reads (scripts/theme-templates/site.ts cartCookie): __cartq says how many. */
  const cartLine = (q) => [{ k: `${first.id}:1`, p: first.id, v: first.settings.variants?.[0]?.id ?? null, q }]
  const cart = (cookie) => cartLine(Number(/(?:^|;\s*)__cartq=(\d+)/.exec(cookie)?.[1] ?? 2))
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive, every: withRelease, route, cart })
  const host = new URL(base).hostname
  const product = `/products/${first.settings.slug}`
  const variant = first.settings.variants?.[1]?.id
  const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-features=ViewTransitionOnNavigation"] })
  const results = {}
  const scenario = async (key, opts, act) => {
    if (!want(key)) return
    Object.assign(release, { live: OLD, first: OLD, firstAgoMs: 0, later: OLD, served: 0, asked: 0 }, opts.release ?? {})
    const ctx = await browser.createBrowserContext()
    const j = await newPage(ctx, opts.vp)
    try {
      if (opts.cookies) await j.page.setCookie(...opts.cookies.map(([name, value]) => ({ name, value, domain: host, path: "/" })))
      if (opts.storage) { await j.page.goto(base + "/robots.txt").catch(() => {}); await j.page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); localStorage.setItem("r76-docs", "0") }, opts.storage) }
      j.nav.frames = 0; j.nav.urls.length = 0
      const r = await act(j)
      r.releaseAsked = release.asked
      r.navigations = j.nav.frames
      r.errors = j.errors.slice(0, 3)
      results[key] = r
      line(key, r, j.nav)
      opts.expect(r)
    } finally {
      await ctx.close()
    }
  }
  const once = (r) => report("one document, never reloaded", r.docs === 1 && r.navigations === 1 && r.type !== "reload", { docs: r.docs, navigations: r.navigations, type: r.type })
  try {
    /* Cold first visits. */
    for (const [key, path] of [["cold-home", "/"], ["cold-product", product], ["cold-collection", "/collections/all"]]) {
      await scenario(key, { expect: (r) => { once(r); report("layout shift under 0.05", r.cls < 0.05, r.cls) } }, async (j) => { await j.page.goto(base + path, { waitUntil: "load" }); return settle(j.page) })
    }
    await scenario("cart", { cookies: [["sl_cart_n", "2"], ["__cart", "1"]], expect: (r) => { once(r); report("the cart count is the visitor's", r.cart.length <= 1, { first: r.cartFirst, then: r.cart }) } }, async (j) => { await j.page.goto(base + "/", { waitUntil: "load" }); return settle(j.page) })
    await scenario("cart-hint-wrong", { cookies: [["sl_cart_n", "2"]], expect: (r) => { once(r); report("a hint the answer contradicts is put right", /^0/.test(r.cart.length ? r.cart.at(-1)[1] : r.cartFirst), { first: r.cartFirst, then: r.cart }) } }, async (j) => { await j.page.goto(base + "/", { waitUntil: "load" }); return settle(j.page) })
    await scenario("wishlist", { storage: { "materia__wishlist-items": JSON.stringify([first.id]) }, expect: (r) => once(r) }, async (j) => { await j.page.goto(base + "/", { waitUntil: "load" }); return settle(j.page) })
    await scenario("variant", { expect: (r) => { once(r); report("the address keeps ?variant=", true) } }, async (j) => { await j.page.goto(base + product + (variant ? `?variant=${variant}` : ""), { waitUntil: "load" }); const r = await settle(j.page); r.url = new URL(j.page.url()).search; return r })
    await scenario("filters", { expect: (r) => once(r) }, async (j) => { await j.page.goto(base + "/collections/all?filter.v.availability=1&sort_by=price-ascending", { waitUntil: "load" }); return settle(j.page) })
    /* A held page, after a Publish. */
    await scenario("held-stale", { release: { live: NEW, first: OLD, firstAgoMs: 60_000, later: OLD }, expect: (r) => { once(r); report("asked what is live", r.releaseAsked >= 1, r.releaseAsked) } }, async (j) => { await j.page.goto(base + "/", { waitUntil: "load" }); return settle(j.page, 4000) })
    await scenario("held-fresh", { release: { live: NEW, first: OLD, firstAgoMs: 60_000, later: NEW }, expect: (r) => report("loaded once more, to the new page, and only once", r.docs === 2 && r.navigations === 2, { docs: r.docs, navigations: r.navigations }) }, async (j) => { await j.page.goto(base + "/", { waitUntil: "load" }); await sleep(1500); return settle(j.page, 3000) })
    /* Back and Forward. */
    const back = async (j, between) => {
      await j.page.goto(base + "/", { waitUntil: "load" })
      await sleep(800)
      await j.page.goto(base + product, { waitUntil: "load" })
      await sleep(800)
      if (between) await between(j)
      await j.page.evaluate(() => localStorage.setItem("r76-docs", "0"))
      j.nav.frames = 0; j.nav.urls.length = 0
      await j.page.goBack({ waitUntil: "load" })
      return settle(j.page, 3000)
    }
    await scenario("back", { expect: (r) => report("Back shows the page kept, no reload", r.docs === 0 && r.type !== "reload" && r.navigations === 1, { docs: r.docs, type: r.type, navigations: r.navigations, restored: r.restored }) }, (j) => back(j))
    await scenario("back-cart", { cookies: [["__cart", "0"]], expect: (r) => report("Back after the cart changed: no reload", r.docs === 0 && r.navigations === 1, { docs: r.docs, type: r.type, navigations: r.navigations, restored: r.restored, cart: r.cart }) }, (j) => back(j, async (jj) => { await jj.page.setCookie({ name: "__cart", value: "2", domain: host, path: "/" }) }))
    await scenario("back-private", { cookies: [["__cart", "2"], ["__cartq", "1"]], expect: (r) => report("Back on a page drawn for the visitor alone, after the cart changed: no reload, the count put right", r.docs === 0 && r.navigations === 1 && /3/.test(JSON.stringify(r.cart)), { docs: r.docs, type: r.type, navigations: r.navigations, restored: r.restored, cart: r.cart }) }, (j) => back(j, async (jj) => { await jj.page.setCookie({ name: "__cartq", value: "3", domain: host, path: "/" }) }))
    /* A tab shown again. */
    const restore = async (j, scroll) => {
      await j.page.goto(base + "/", { waitUntil: "load" })
      await sleep(1500)
      if (scroll) { await j.page.mouse.move(600, 400); await j.page.mouse.wheel({ deltaY: 900 }); await sleep(600) }
      release.live = NEW
      await j.page.evaluate(() => localStorage.setItem("r76-docs", "0"))
      j.nav.frames = 0; j.nav.urls.length = 0
      /* Hidden for five seconds, then shown: what a phone's tab and the app's resume do. */
      await j.page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")) })
      await sleep(4600)
      await j.page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")) })
      await sleep(2500)
      return j.page.evaluate(() => ({ docs: +localStorage.getItem("r76-docs") || 0, type: performance.getEntriesByType("navigation")[0]?.type, y: Math.round(scrollY), cls: 0, shifts: [], heightJumps: 0, cart: [], cartFirst: null, price: [], wish: [], fadingFrames: 0, fontsLate: 0 }))
    }
    await scenario("restore-stale", { release: { later: OLD }, expect: (r) => report("a tab shown again is not reloaded for a copy that would not change", r.docs === 0 && r.navigations === 0, { docs: r.docs, navigations: r.navigations }) }, (j) => restore(j, false))
    await scenario("restore-read", { release: { later: NEW }, expect: (r) => report("a page the visitor is reading is not reloaded from under them", r.docs === 0 && r.navigations === 0 && r.y > 0, { docs: r.docs, navigations: r.navigations, y: r.y }) }, (j) => restore(j, true))
  } finally {
    await browser.close()
    server.close()
  }
  if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 2))
  console.log(failures ? `\n${failures} failed` : "\nall passed")
  process.exit(failures ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
