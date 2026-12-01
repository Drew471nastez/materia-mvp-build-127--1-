/**
 * ===========================================================================
 *  ROUND 75: A MATERIA COLLECTION PAGE'S COLUMNS, FILTERS AND SELECTORS
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-collection-r75.mjs
 *     TEMPLATE=merch     which Materia template (merch is the owner's BESTSHOPS)
 *     OUT=<dir>          results.json and screenshots
 *     ONLY=a,b           only these journeys (cols, facets, stack)
 *     INSTALLED=1        the store's own copy as the owner installed it
 *                        (the package's own fixes taken out again), so the
 *                        web layer's fixes are measured alone
 *     BEFORE=1           INSTALLED, and none of this round's web layer fixes
 *                        either (the page address in content_for_header stays)
 *     CANVAS=1           drawn as the editor's canvas draws it (design mode,
 *                        the canvas head), opened on its own; filters skipped
 *                        (the builder answers the canvas's requests)
 *     CPU=4 LATENCY=300  a slower phone and network
 *     SIZES=phone HANDLES=products   a part only, to repeat it
 *     FRAMES=1           with OUT: the screencast frames of a change that went blank
 *
 * The owner, on his live BESTSHOPS collection page: the column buttons left
 * the grid empty white ("flashing or glitching or stuttering bad"), and the
 * header's country selector opened under the collection's Type / Vendor /
 * Tags buttons. This draws the merch template the way the live website does
 * (the engine's answer(), the live head and end markup, the route's document
 * passes), opens a collection of 2 products and one of 24 at 1440 and 390
 * px, and measures:
 *
 *   cols     every column button pressed in turn (a real click or tap). Each
 *            animation frame from the press until 1.4s after: how many cards
 *            are drawn on screen (a card counts when it and every ancestor
 *            are visible, at opacity above 0.05, and inside the viewport;
 *            while a view transition runs, its snapshot's opacity is what
 *            is seen), and THE GLASS: every frame the compositor made (CDP
 *            screencast), with the share of the grid's box that is not
 *            background; a frame under a quarter of what it was before the
 *            press is blank. Scroll moved, layout shift, a document loaded
 *            again, and whether the choice is kept after a reload.
 *   facets   a filter, Clear, the sort, the list view, the grid again and
 *            page 2: the address changes, the document is not loaded again,
 *            blank frames as above, the list is drawn.
 *   stack    the header's country / currency and language dropdowns, its
 *            MORE list, the search popup and the cart drawer, opened with the
 *            page scrolled so the collection's filter row (the product's
 *            sticky bar, the home page's slider) is under the header: 60
 *            points over each open panel, each checked with elementFromPoint,
 *            must hit the panel. The wishlist is a page of its own.
 *
 * MEASURED (round 75, merch, Chromium 1440x900 and 390x844):
 *
 *   stack    BEFORE: over the open country list 12 of 60 points hit the
 *            collection's filter panel (z-index 30 against the sticky
 *            header's 11), the language list 18 of 60, the MORE list 6 of
 *            60; the same in the canvas. After: 0 everywhere, live and
 *            canvas, web layer alone (INSTALLED) and theme files. Product
 *            and home pages, phone drawers, search, cart: 0 before and after.
 *   list     Before this round the list button drew the grid again (no
 *            "pageurl" for the theme to read view=list from). With it, but
 *            the stage's pictures lazy (BEFORE): 3 to 7 blank frames per
 *            switch, 12 on a slowed phone. After: list drawn, 0 blank.
 *            Layout shift on a slowed phone 0.11 / 0.27 both: the list
 *            arrives more than 500ms after the press.
 *   cols     Blank frames after a column press (the pictures drawn blank at
 *            the new size inside the view transition): 9, 4, 3 and 2 frames
 *            (up to 350ms) on a phone, 2 to 1 column, CPU=4 LATENCY=300,
 *            under load from other work on the machine; 0 in later runs of
 *            the same (it depends on the machine's load). With the columns
 *            moved by hand (FLIP): 0 in every run, live and canvas, both
 *            sizes, both collections. Reloads 0, scroll 0, layout shift 0,
 *            the columns kept after a reload: before and after.
 *   facets   filter, Clear, sort, page 2: the address changes, no reload,
 *            no blank frame: before and after.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import sharp from "sharp"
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
import { CANVAS_HEAD } from "../lib/storelib-theme/compat/canvas-bridge.ts"
import { THEME_JS_FIXES } from "../lib/storelib-theme/compat/js-fixes.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATE = process.env.TEMPLATE ?? "merch"
const OUT = process.env.OUT ?? ""
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const report = (name, ok, detail) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 600)}`}`)
}

/** What app/api/site-theme/site's route does to a page opened as a document, in its order. */
function asLive(html) {
  let h = readierFirstLoad(html).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  return withTouchPrefetch(h, { prerender: own })
}

/*
  Read inside the page: every frame, the cards drawn on screen. A card is
  drawn when its box is in the viewport, it and its ancestors are visible
  at opacity above 0.05 (the product of every ancestor's), and its picture
  has loaded or it has none. While a view transition runs, the DOM is not
  what is seen: the snapshot of the card's name (or the root's) is.
*/
const PROBE = `(() => {
  if (window.__r75) return;
  const R = window.__r75 = { cls: 0, docs: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  const pseudoOpacity = (name, which) => { try { return +getComputedStyle(document.documentElement, '::view-transition-' + which + '(' + name + ')').opacity; } catch (e) { return 1; } };
  const shownOpacity = (el) => {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || s.contentVisibility === 'hidden') return 0;
      o *= +s.opacity;
      if (o < 0.05) return o;
    }
    return o;
  };
  R.cards = () => {
    const grid = document.querySelector('#product-grid');
    const all = grid ? [...grid.children].filter((c) => c.matches('.grid__item, li, .product-item, [class*=product]')) : [];
    const vt = document.documentElement.classList.contains('facets-vt') || !!R.vt;
    let drawn = 0, pics = 0;
    const tops = new Set();
    for (const c of all) {
      const r = c.getBoundingClientRect();
      if (!(r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight)) continue;
      let o = shownOpacity(c);
      const name = c.style.viewTransitionName;
      if (vt && name) o = Math.max(pseudoOpacity(name, 'new'), pseudoOpacity(name, 'old'));
      else if (vt) o = o * pseudoOpacity('root', 'new');
      if (o > 0.05) {
        drawn++;
        tops.add(Math.round(r.top));
        const img = c.querySelector('img');
        if (!img || (img.complete && img.naturalWidth > 0 && shownOpacity(img) > 0.05)) pics++;
      }
    }
    const first = all[0] && all[0].getBoundingClientRect();
    return { total: all.length, drawn, pics, rows: tops.size, width: first ? Math.round(first.width) : 0, vt };
  };
  const sv = document.startViewTransition && document.startViewTransition.bind(document);
  if (sv) document.startViewTransition = (cb) => { const t = sv(cb); R.vt = t; R.vts = (R.vts || 0) + 1; t.finished.finally(() => { if (R.vt === t) R.vt = null; }); return t; };
  R.film = (ms) => new Promise((done) => {
    const frames = [], t0 = performance.now(), y0 = scrollY;
    const tick = () => {
      const c = R.cards();
      frames.push({ t: Math.round(performance.now() - t0), y: Math.round(scrollY - y0), ...c });
      if (performance.now() - t0 < ms) requestAnimationFrame(tick); else done(frames);
    };
    requestAnimationFrame(tick);
  });
})();`

/** The frames of one change, summed up. */
function summary(frames, before) {
  const want = Math.min(before.drawn || 1, 1)
  const blank = frames.filter((f) => f.total > 0 && f.drawn < want).length
  const dips = frames.filter((f) => f.drawn < before.drawn && f.width === before.width).length
  const end = frames[frames.length - 1]
  const settledAt = frames.findIndex((f, i) => frames.slice(i).every((g) => g.width === end.width && g.drawn === end.drawn && !g.vt))
  return {
    frames: frames.length,
    blank,
    dips,
    lowest: Math.min(...frames.map((f) => f.drawn)),
    settleMs: settledAt < 0 ? null : frames[settledAt].t,
    scroll: Math.max(...frames.map((f) => Math.abs(f.y))),
    end: { total: end.total, drawn: end.drawn, pics: end.pics, width: end.width },
  }
}

async function open(browser, vp, url) {
  const page = await browser.newPage()
  await page.setViewport(vp)
  await page.evaluateOnNewDocument(PROBE)
  /* NOVT=1: a browser without view transitions (the theme's own fallback). REDUCED=1: a visitor who asks for less motion. */
  if (process.env.NOVT) await page.evaluateOnNewDocument(() => { delete Document.prototype.startViewTransition })
  if (process.env.SYNCIMG) await page.evaluateOnNewDocument(() => document.addEventListener("DOMContentLoaded", () => document.querySelectorAll("img").forEach((i) => { i.decoding = "sync" })))
  if (process.env.REDUCED) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }])
  /* The template's timed promotion popups (overlay group) stay shut: they would take the presses. */
  await page.evaluateOnNewDocument(() => {
    const css = '[id^="shopify-section"][id*="popup" i],[id^="shopify-section"][id*="promobanner" i]{display:none!important}'
    const put = () => { const s = document.createElement("style"); s.textContent = css; (document.head || document.documentElement).appendChild(s) }
    if (document.documentElement) put(); else document.addEventListener("DOMContentLoaded", put)
  })
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("r75-docs", String((+localStorage.getItem("r75-docs") || 0) + 1)) } catch {} })
  /* A slower computer and network (CPU=4, LATENCY=300): what a phone on the owner's store has. */
  if (process.env.CPU || process.env.LATENCY) {
    const cdp = await page.createCDPSession()
    if (process.env.CPU) await cdp.send("Emulation.setCPUThrottlingRate", { rate: +process.env.CPU })
    if (process.env.LATENCY) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: +process.env.LATENCY, downloadThroughput: 1.5e6, uploadThroughput: 5e5 })
  }
  await page.goto(url, { waitUntil: "load" })
  await sleep(900)
  await dismiss(page)
  return page
}

/* A newsletter or promotion popup that opens by itself is closed, as a visitor would. */
async function dismiss(page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("body *")) {
      const s = getComputedStyle(el)
      if (s.position !== "fixed" || +s.zIndex < 50 || el.getBoundingClientRect().width < 200 || !/popup|modal|newsletter/i.test(el.className + el.id)) continue
      const close = el.querySelector("[aria-label*=lose i], .close, [data-close], button[class*=close]")
      if (close) close.click()
      else el.style.display = "none"
    }
  })
  await sleep(500)
}

/*
  THE GLASS, NOT THE DOM: every frame the compositor makes (CDP screencast)
  while a change runs, and in each the share of the grid's box that is not
  the page's background. A blank frame is one with under a quarter of the
  ink the grid had before the press.
*/
async function filmGlass(page, act, ms, box) {
  const cdp = await page.createCDPSession()
  const shots = []
  cdp.on("Page.screencastFrame", (f) => {
    shots.push({ at: f.metadata.timestamp * 1000, data: f.data })
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
  })
  const scale = await page.evaluate(() => devicePixelRatio)
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, everyNthFrame: 1 })
  await sleep(250)
  const t0 = await page.evaluate(() => performance.timeOrigin + performance.now())
  await act()
  await sleep(ms)
  await cdp.send("Page.stopScreencast")
  await cdp.detach().catch(() => {})
  const inks = []
  for (const s of shots) {
    const img = sharp(Buffer.from(s.data, "base64"))
    const meta = await img.metadata()
    const k = meta.width / (box.vw * 1)
    const left = Math.max(0, Math.round(box.x * k)), top = Math.max(0, Math.round(box.y * k))
    const width = Math.min(meta.width - left, Math.round(box.w * k)), height = Math.min(meta.height - top, Math.round(box.h * k))
    if (width < 4 || height < 4) continue
    const { data, info } = await img.extract({ left, top, width, height }).greyscale().raw().toBuffer({ resolveWithObject: true })
    let ink = 0
    for (let i = 0; i < data.length; i++) if (data[i] < 235) ink++
    inks.push({ t: Math.round(s.at - t0), ink: Math.round((ink / (info.width * info.height)) * 1000) / 1000, data: s.data })
  }
  void scale
  return inks
}

const docs = (page) => page.evaluate(() => +localStorage.getItem("r75-docs") || 0)

/** Scroll the grid's top under the toolbar, as a visitor reading the cards does. */
async function toGrid(page) {
  await page.evaluate(() => {
    const g = document.querySelector("#product-grid")
    if (g) window.scrollTo({ top: Math.max(0, g.getBoundingClientRect().top + scrollY - 260), behavior: "instant" })
  })
  await sleep(500)
}

async function columns(browser, base, handle, vp, tag, shots) {
  const page = await open(browser, vp, `${base}/collections/${handle}`)
  const out = { buttons: [], switches: [] }
  try {
    const buttons = await page.$$eval("[data-facets-cols], [data-facets-list], grid-mode, view-mode", (els) =>
      els.filter((b) => b.getClientRects().length && getComputedStyle(b).display !== "none" && b.getBoundingClientRect().width > 0).map((b) => ({ kind: b.getAttribute("data-facets-cols") || (b.hasAttribute("data-facets-list") ? "list" : b.tagName.toLowerCase()), cols: b.getAttribute("data-cols") || b.getAttribute("data-grid-mode") || b.getAttribute("data-view") || "" })),
    )
    out.buttons = buttons
    await toGrid(page)
    if (shots) await page.screenshot({ path: join(OUT, `${tag}-start.png`) })
    const order = [...buttons.filter((b) => b.kind !== "list"), ...buttons.filter((b) => b.kind === "list"), ...buttons.filter((b) => b.kind !== "list").slice(0, 1)]
    const docs0 = await docs(page)
    for (const b of order) {
      const sel = b.kind === "list" ? "[data-facets-list]" : `[data-facets-cols="${b.kind}"][data-cols="${b.cols}"]`
      const before = await page.evaluate(() => window.__r75.cards())
      const cls0 = await page.evaluate(() => window.__r75.cls)
      const box = await page.evaluate(() => { const g = document.querySelector("#product-grid").getBoundingClientRect(); const top = Math.max(0, g.top), bottom = Math.min(innerHeight, g.bottom); return { x: g.left, y: top, w: g.width, h: Math.max(0, bottom - top), vw: innerWidth } })
      const at = await page.evaluate((s) => { const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, sel)
      /* PREDECODE=1 (an experiment): the grid's pictures decoded whole before the press. */
      if (process.env.PREDECODE) await page.evaluate(() => Promise.all([...document.querySelectorAll("#product-grid img")].map((i) => i.decode().catch(() => {}))))
      let film
      const glass = await filmGlass(page, async () => {
        film = page.evaluate(() => window.__r75.film(1400))
        if (vp.hasTouch) await page.touchscreen.tap(at.x, at.y)
        else await page.mouse.click(at.x, at.y)
      }, 1400, box)
      const frames = await film
      const s = summary(frames, before)
      /* The frames of a change that went blank, kept to look at (FRAMES=1). */
      if (OUT && process.env.FRAMES) {
        const low = glass.filter((g) => g.t > 0 && g.ink < (glass.find((x) => x.t >= -200)?.ink ?? 0) * 0.25)
        if (low.length) for (const g of glass.filter((x) => x.t > -100).slice(0, 14)) writeFileSync(join(OUT, `${tag}-${b.kind}${b.cols}-t${String(g.t).padStart(5, '0')}.jpg`), Buffer.from(g.data, 'base64'))
      }
      glass.forEach((g) => delete g.data)
      const ink0 = glass.find((g) => g.t >= -200)?.ink ?? 0
      const after = glass.filter((g) => g.t > 0)
      s.glass = { frames: after.length, before: ink0, lowest: after.length ? Math.min(...after.map((g) => g.ink)) : null, blank: after.filter((g) => g.ink < ink0 * 0.25).length, end: after.length ? after[after.length - 1].ink : null }
      if (s.glass.blank) s.glass.series = after.map((g) => `${g.t}:${g.ink}`).join(" ")
      const cls = (await page.evaluate(() => window.__r75.cls)) - cls0
      const pressed = await page.$eval(sel, (el) => el.getAttribute("aria-pressed")).catch(() => null)
      out.switches.push({ to: `${b.kind}:${b.cols}`, before: { drawn: before.drawn, width: before.width }, ...s, cls: Math.round(cls * 1000) / 1000, pressed })
      if (shots) await page.screenshot({ path: join(OUT, `${tag}-${b.kind}-${b.cols || "list"}.png`) })
      await sleep(250)
    }
    out.reloads = (await docs(page)) - docs0
    /* The choice survives a reload, drawn from the first frame. */
    const last = order.filter((b) => b.kind !== "list").slice(-2)[0]
    if (last) {
      await page.evaluate((s) => { const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); el && el.click() }, `[data-facets-cols="${last.kind}"][data-cols="${last.cols}"]`)
      await sleep(900)
      const wanted = await page.evaluate(() => window.__r75.cards().width)
      await page.reload({ waitUntil: "load" })
      await sleep(600)
      out.kept = { wanted, after: await page.evaluate(() => window.__r75.cards().width) }
    }
  } finally {
    await page.close()
  }
  return out
}

async function facets(browser, base, handle, vp, tag, shots) {
  const page = await open(browser, vp, `${base}/collections/${handle}`)
  const out = []
  try {
    await toGrid(page)
    const docs0 = await docs(page)
    const step = async (name, act) => {
      const before = await page.evaluate(() => window.__r75.cards())
      const url0 = page.url()
      const film = page.evaluate(() => window.__r75.film(1600))
      const did = await act()
      const frames = await film.catch(() => [])
      await sleep(300)
      const s = frames.length ? summary(frames, before) : null
      out.push({ step: name, did, url: page.url().replace(base, ""), urlChanged: page.url() !== url0, ...s })
      if (shots) await page.screenshot({ path: join(OUT, `${tag}-${name}.png`) })
    }
    /* A press as a visitor makes it: a tap on a phone, a click on a computer, at the element's middle. */
    const press = async (sel, test = "true") => {
      const at = await page.evaluate((sel, test) => {
        const ok = new Function("el", "return " + test)
        const el = [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(e).visibility !== "hidden" && ok(e) })
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: (el.dataset.facetsSort || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40) }
      }, sel, test)
      if (!at) return null
      if (vp.hasTouch) await page.touchscreen.tap(at.x, at.y)
      else await page.mouse.click(at.x, at.y)
      return at.text
    }
    const phone = vp.width < 1025
    /* The first value of the first filter: in the drawer on a phone, a dropdown on a computer. */
    await step("filter", async () => {
      if (phone) await press("[data-facets-open]")
      else await press("details[data-facets-group] > summary")
      await sleep(600)
      return press("a[data-facets-link][role=checkbox]", "el.getAttribute('aria-disabled') !== 'true'")
    })
    await step("clear", () => press(".facets-panel__clear, .facets-pill--clear, .facets-pill"))
    if (phone) { await page.keyboard.press("Escape"); await sleep(600) }
    await step("sort", async () => {
      if (!(await press("[data-facets-sort-trigger]"))) return null
      await sleep(600)
      return press("a[data-facets-sort]", "el.getAttribute('aria-current') !== 'true'")
    })
    await step("list", () => press("[data-facets-list]"))
    out.push({ step: "list-drawn", ...(await page.evaluate(() => { const g = document.querySelector("#product-grid"); return { list: !!g && !g.classList.contains("facets-grid"), pressed: document.querySelector("[data-facets-list]")?.getAttribute("aria-pressed") } })) })
    await step("grid", () => press("[data-facets-cols]", "true"))
    await step("page2", async () => {
      await page.evaluate(() => document.querySelector(".pagination")?.scrollIntoView({ block: "center" }))
      await sleep(400)
      return press(".pagination a[href]", "/page=2/.test(el.href)")
    })
    out.push({ reloads: (await docs(page)) - docs0 })
  } finally {
    await page.close()
  }
  return out
}

/*
  AN OPEN PANEL IS ON TOP. Points over an open panel (a grid of 6 x 10,
  within the viewport), each checked with elementFromPoint: the topmost
  element there must be the panel's own. `over` names what was hit instead.
  Plus the stacking contexts from the panel up to <html> (`chain`) and from
  what covered it, which is where a trap shows.
*/
const HIT = `(panel) => {
  if (!panel || panel === 'navigated') return { points: 0, misses: 0, panel: panel || 'none', at: location.pathname };
  const r = panel.getBoundingClientRect();
  const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom), left = Math.max(0, r.left), right = Math.min(innerWidth, r.right);
  if (bottom - top < 10 || right - left < 10) return { points: 0, misses: 0, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
  const chainOf = (el) => {
    const out = [];
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      const ctx = (s.position !== 'static' && s.zIndex !== 'auto') || s.position === 'fixed' || s.position === 'sticky' || +s.opacity < 1 || s.transform !== 'none' || s.filter !== 'none' || s.isolation === 'isolate' || /paint|strict|content/.test(s.contain) || s.backdropFilter !== 'none' || s.contentVisibility === 'auto' || n.matches(':popover-open, dialog[open]');
      if (ctx) out.push(n.tagName.toLowerCase() + (n.id ? '#' + n.id.slice(0, 40) : '') + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + '[' + s.position + ' z' + s.zIndex + (s.contentVisibility === 'auto' ? ' cv' : '') + (s.transform !== 'none' ? ' tf' : '') + (n.matches(':popover-open, dialog[open]') ? ' top-layer' : '') + ']');
    }
    return out;
  };
  let points = 0, misses = 0; const over = {}; let coverer = null;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 10; j++) {
    const x = left + (right - left) * (i + 0.5) / 6, y = top + (bottom - top) * (j + 0.5) / 10;
    points++;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !panel.contains(hit)) {
      misses++;
      const k = hit ? hit.tagName.toLowerCase() + (typeof hit.className === 'string' && hit.className.trim() ? '.' + hit.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') : 'none';
      over[k] = (over[k] || 0) + 1;
      if (!coverer && hit) coverer = hit;
    }
  }
  return { points, misses, over, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], chain: chainOf(panel), coveredBy: coverer ? chainOf(coverer) : [] };
}`

/* What each trigger is, found in the header as the theme draws it. */
const TRIGGERS = `(kind) => {
  const vis = (e) => { if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && r.top < innerHeight && r.bottom > 0; };
  /* The sticky header first (the one still on screen once the page is scrolled), then the rest of the header group. */
  const head = [...document.querySelectorAll('.section-header, header, .header, .shopify-section-group-header-group')];
  const inHead = (sel) => head.flatMap((h) => [...h.querySelectorAll(sel)]).find(vis);
  if (kind === 'country') return inHead('localization-form button[aria-controls*=country]');
  if (kind === 'language') { const all = head.flatMap((h) => [...h.querySelectorAll('localization-form button[aria-controls]')]).filter(vis); const c = all.find((b) => { const l = document.getElementById(b.getAttribute('aria-controls')); return l && !l.querySelector('[data-country-options]') && !/country/i.test(l.id); }); return c || null; }
  if (kind === 'menu') return inHead('.navigation.horizontal li.menu-parent > menu-item > a');
  if (kind === 'search') return inHead('.top-search-toggle, [data-search-popup], .search-popup-js, button[aria-label*=earch i], a[aria-label*=earch i]');
  if (kind === 'cart') return inHead('a[href$="/cart"], a[href*="/cart?"], [data-cart-drawer], .cart-drawer-js, button[aria-label*=art i]');
  if (kind === 'wishlist') return inHead('a[href*="wishlist"], [data-wishlist], a[aria-label*=ishlist i]');
  return null;
}`

/* The panel a trigger opened: what it controls, else the largest element that was not on screen before and is now. */
async function openPanel(page, kind) {
  /* On a phone the country and language are in the menu drawer: it is opened first. */
  if ((kind === "country" || kind === "language") && (await page.evaluate(() => innerWidth < 1025))) {
    const t = await page.evaluate(() => { const b = [...document.querySelectorAll(".nav-toggle")].find((e) => e.getClientRects().length); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
    if (t) { await page.mouse.click(t.x, t.y); await sleep(700) }
  }
  const ok = await page.evaluate((code, k) => {
    const el = eval(code)(k)
    if (!el) return null
    window.__r75before = new Set([...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width * r.height > 4000 && getComputedStyle(e).visibility !== "hidden" && +getComputedStyle(e).opacity > 0.3 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth }))
    window.__r75trigger = el
    el.scrollIntoView({ block: "nearest" })
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30) }
  }, TRIGGERS, kind)
  if (!ok) return null
  /* The header's list opens on hover, as a visitor's pointer opens it; everything else on a press. */
  if (kind === "menu") { await page.mouse.move(ok.x - 30, ok.y); await page.mouse.move(ok.x, ok.y, { steps: 4 }); await sleep(1300) }
  else { await page.mouse.click(ok.x, ok.y); await sleep(900) }
  return ok
}

const FIND_PANEL = `(() => {
  if (!window.__r75before) return 'navigated';
  const t = window.__r75trigger;
  const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width * r.height > 4000 && s.visibility !== 'hidden' && +s.opacity > 0.3 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const id = t && t.getAttribute('aria-controls');
  const own = id && document.getElementById(id);
  if (own && shown(own)) return own;
  const li = t && t.closest('li.menu-parent');
  if (li) { const sub = li.querySelector('.submenu, .sub-children-menu, .mega-menu-content, [class*=submenu]'); if (sub && shown(sub)) return sub; }
  const fresh = [...document.querySelectorAll('body *')].filter((e) => shown(e) && !window.__r75before.has(e) && !e.contains(t) && !e.closest('main'));
  /* A drawer or a popup is fixed: the fixed one that appeared, when there is one. */
  const fixed = fresh.filter((e) => getComputedStyle(e).position === 'fixed' && e.querySelector('a, button, input, li'));
  if (fixed.length) { fixed.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return ra.width * ra.height - rb.width * rb.height; }); const inner = fixed.find((e) => e.getBoundingClientRect().width < innerWidth * 0.98); return inner || fixed[0]; }
  const tops = fresh.filter((e) => !fresh.includes(e.parentElement));
  /* A shade over the page is not the panel: the largest that holds text or controls. */
  tops.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return rb.width * rb.height - ra.width * ra.height; });
  return tops.find((e) => e.querySelector('a, button, input, li') && e.getBoundingClientRect().width < innerWidth * 0.98) || tops[0] || null;
})()`

async function stacking(browser, base, page0, vp, tag, shots) {
  const out = {}
  for (const kind of ["country", "language", "menu", "search", "cart", "wishlist"]) {
    const page = await open(browser, vp, `${base}${page0}`)
    try {
      await page.evaluate(() => {
        /* The page's busiest part right under the header: the collection's filter row, the product's form (its sticky bar shows), the home page's first slider. */
        const form = document.querySelector("main product-form, main .product-form")
        if (form) { window.__r75y = form.getBoundingClientRect().bottom + scrollY + 300; window.scrollTo({ top: window.__r75y + 200, behavior: "instant" }); return }
        const row = document.querySelector("main .facets__layout, main .facets, main [class*=slider], main [class*=swiper], main .shopify-section:nth-child(2)")
        window.scrollTo({ top: 1, behavior: "instant" })
        const header = document.querySelector(".section-header") || document.querySelector("header")
        if (row) window.scrollTo({ top: Math.max(0, row.getBoundingClientRect().top + scrollY - 100), behavior: "instant" })
        void header
      })
      await sleep(500)
      /* The header shows again when the page is scrolled back up a little (Materia: Sticky header on scroll up). */
      await page.evaluate(() => { if (window.__r75y) window.scrollTo({ top: window.__r75y, behavior: "instant" }); else window.scrollBy({ top: -40, behavior: "instant" }) })
      await sleep(600)
      if (kind === "menu" && vp.width < 1025) { out[kind] = null; continue }
      const trig = await openPanel(page, kind)
      if (!trig) { out[kind] = null; continue }
      const r = await page.evaluate(`(${HIT})(${FIND_PANEL})`)
      out[kind] = { trigger: trig.text, ...r }
      if (shots) await page.screenshot({ path: join(OUT, `${tag}-${kind}.png`) })
    } finally {
      await page.close()
    }
  }
  return out
}

async function main() {
  if (OUT) mkdirSync(OUT, { recursive: true })
  /* INSTALLED=1: the theme files as a store installed them before round 75, so only the web layer's fixes are at work. */
  const asInstalled = (files) => {
    const swap = (name, from, to) => {
      const key = [...files.keys()].find((k) => k.endsWith(name))
      const text = key && files.get(key).toString("utf8")
      if (!text || !text.includes(from)) throw new Error(`INSTALLED: ${name} no longer holds ${from.slice(0, 60)}`)
      files.set(key, Buffer.from(text.replace(from, to)))
    }
    swap("assets/collection.js", "      if (whole && typeof document.startViewTransition === 'function') {", "      if (typeof document.startViewTransition === 'function') {")
    swap("assets/collection.js", "          stage.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; if (img.dataset.src && !img.getAttribute('src')) img.src = img.dataset.src; });", "          stage.querySelectorAll('img[data-src]').forEach((img) => { if (!img.getAttribute('src')) img.src = img.dataset.src; });")
    swap("assets/collection-page.css", "facets-root { display: block; isolation: isolate; }", "facets-root { display: block; }")
  }
  /* BEFORE=1: as the store had it before round 75 (its own theme files, none of this round's web layer fixes but the page address). */
  if (process.env.BEFORE) for (let i = THEME_JS_FIXES.length - 1; i >= 0; i--) if (THEME_JS_FIXES[i].file === "collection.js") THEME_JS_FIXES.splice(i, 1)
  const unfixed = (h) => (process.env.BEFORE ? h.replace(/<style data-sl-collection-stack>[^<]*<\/style>/, "") : h)
  const imported = await importTemplate(`materia/${TEMPLATE}`, process.env.INSTALLED || process.env.BEFORE ? asInstalled : undefined)
  const built = auditSite(imported, TEMPLATE, false)
  const products = built.site.products
  /* 24 products: the first ones again under new names, slugs and ids. */
  const many = []
  for (let i = 0; i < 24; i++) {
    const p = products[i % products.length]
    many.push(i < products.length ? p : { ...p, id: `${p.id}-r75-${i}`, settings: { ...p.settings, title: `${p.settings.title} ${i + 1}`, slug: `${p.settings.slug}-r75-${i}`, handle: `${p.settings.slug}-r75-${i}` } })
  }
  built.site.products = many
  const col = (id, title, list) => ({ id, title, handle: id, description: "", image: String(list[0]?.settings.image ?? ""), url: `/collections/${id}`, products: list, products_count: list.length })
  built.site.collections = [col("products", "Products", many.slice(0, 2)), col("many", "Many", many), ...built.site.collections]
  /* The owner's menu: a MORE with a list under it, for the header's dropdown. */
  built.site.menus = compatMenus({
    "main-menu": { title: "Main menu", links: [
      { title: "Home", url: "/" },
      { title: "Shop", url: "/collections/all" },
      { title: "More", url: "#", links: [{ title: "Contact", url: "/pages/contact" }, { title: "Shipping", url: "/pages/shipping" }, { title: "Blog", url: "/blogs/news" }] },
    ] },
    footer: { title: "Footer", links: [{ title: "Search", url: "/search" }] },
  }, Object.keys(built.site.pages))
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  /*
    CANVAS=1: the page as the editor's canvas draws it (site.designMode, the
    theme told it is not in its editor, the canvas head with its storage),
    opened on its own rather than in the editor's sandboxed frame: none of
    the live route's passes and no page change transition.
  */
  if (process.env.CANVAS) {
    built.site.designMode = true
    built.site.themeDesignMode = false
    built.site.extraHead = CANVAS_HEAD
    built.site.extraBodyEnd = ""
  }
  const { base, server, missing } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: process.env.CANVAS ? unfixed : (h) => asLive(unfixed(h)) })
  const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-features=ViewTransitionOnNavigation"] })
  const results = {}
  const want = (k) => !ONLY.length || ONLY.includes(k)
  const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }
  try {
    /* SIZES=phone, HANDLES=products: a part only, to repeat it. */
    for (const [size, vp] of Object.entries(sizes).filter(([k]) => !process.env.SIZES || process.env.SIZES.split(",").includes(k))) {
      for (const handle of ["products", "many"].filter((h) => !process.env.HANDLES || process.env.HANDLES.split(",").includes(h))) {
        if (want("cols")) {
          const r = (results[`cols-${size}-${handle}`] = await columns(browser, base, handle, vp, `cols-${size}-${handle}`, !!OUT))
          console.log(`cols ${size} ${handle}: buttons ${r.buttons.map((b) => `${b.kind}:${b.cols}`).join(" ")}  reloads ${r.reloads}  kept ${JSON.stringify(r.kept)}`)
          for (const s of r.switches) report(`  ${size} ${handle} -> ${s.to}`, s.blank === 0 && s.glass.blank === 0 && s.dips === 0 && s.scroll <= 2 && (s.to.startsWith("list") || s.cls < 0.01) && s.end.drawn > 0, s)
          report(`  ${size} ${handle}: no reload`, r.reloads === 0)
          if (r.kept) report(`  ${size} ${handle}: columns kept after a reload`, r.kept.wanted === r.kept.after, r.kept)
        }
        /* In the canvas the theme's requests are answered by the builder (canvas-bridge CANVAS_REQUESTS), which a page opened on its own has not: filters are checked on the live page only. */
        if (want("facets") && handle === "many" && !process.env.CANVAS) {
          const r = (results[`facets-${size}`] = await facets(browser, base, handle, vp, `facets-${size}`, !!OUT))
          for (const s of r) {
            if ("reloads" in s) report(`  facets ${size}: no reload`, s.reloads === 0, s)
            else if (s.step === "list-drawn") report(`  facets ${size}: the list view is drawn`, s.list && s.pressed === "true", s)
            /* Page 2 is pressed at the foot of the grid and the page goes back up to the results: no blank criterion while it scrolls; the cards must be there at the end. A column press keeps the address (it is remembered, not in the address). */
            else if (s.step === "page2") report(`  facets ${size} ${s.step}`, s.did === null || (s.urlChanged && s.end && s.end.drawn > 0), s)
            else if (s.step === "grid") report(`  facets ${size} ${s.step}`, s.did === null || (!/view=list/.test(s.url) && s.blank === 0 && s.end.drawn > 0), s)
            else report(`  facets ${size} ${s.step}`, s.did === null || (s.urlChanged && s.blank === 0 && s.scroll !== undefined), s)
          }
        }
      }
      if (want("stack")) {
        for (const p of ["/collections/many", `/products/${many[0].settings.slug}`, "/"]) {
          const r = (results[`stack-${size}-${p}`] = await stacking(browser, base, p, vp, `stack-${size}-${p.replace(/\W+/g, "_")}`, !!OUT))
          for (const [kind, v] of Object.entries(r)) {
            if (!v) { console.log(`  --    ${size} ${p} ${kind}: no trigger`); continue }
            if (v.panel === "navigated" || (kind === "wishlist" && v.panel === "none")) { console.log(`  --    ${size} ${p} ${kind}: a page of its own (${v.at})`); continue }
            report(`  ${size} ${p} ${kind} on top`, v.points > 0 && v.misses === 0, v)
          }
        }
      }
    }
  } finally {
    await browser.close()
    server.close()
  }
  if (missing.length) console.log("missing:", [...new Set(missing)].slice(0, 10).join(" "))
  if (OUT) writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 1))
  console.log(failures ? `${failures} failed` : "all ok")
  process.exit(failures ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
