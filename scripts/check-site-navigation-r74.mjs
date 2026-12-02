/**
 * ===========================================================================
 *  ROUND 74: MOVING BETWEEN A LIVE THEME'S PAGES, MEASURED FRAME BY FRAME
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-site-navigation-r74.mjs
 *     TEMPLATE=merch     which Materia template (merch is the owner's BESTSHOPS)
 *     OUT=<dir>          results.json, and the screencast frames of each change
 *     ONLY=a,b           only these journeys
 *
 * The owner filmed his live Materia site: a click on HOME from a product page
 * showed the page being left and the page arriving on top of each other, and
 * a click on a product card faded the product page in over a ghost of the
 * home page. This draws the template the way a creator's live website draws
 * it (the compat engine's own answer(), the live head and end markup of
 * lib/website-builder/live-navigation.ts, and what the route adds to a page
 * opened as a document: script order, prerender and touch prefetch), opens
 * it in Chromium and follows real clicks:
 *
 *   product-home     product page, HOME in the header
 *   home-product     home page scrolled to the product grid, a product card
 *   back             Back from that product page
 *   collection       a collection page, a product card
 *   dropdown         the header's dropdown: opened by hover and by click
 *   mobile           390 px: the menu drawer, a level in, a link
 *
 * For every page arriving, read inside it from its first script on:
 *   mixed      frames in which the page being left and the page arriving
 *              are both partly on screen (the cross-document view
 *              transition's old and new snapshots, by their opacity)
 *   held       how long the old page stayed on screen after the click
 *   scroll     the page's scroll at its first frame and a second later (0 for
 *              a new page; the place it was left for Back)
 *   type       the navigation's type (navigate, reload, back_forward) and how
 *              many documents the tab loaded (a reload is a second one)
 *   cls        layout shift in the first two seconds
 *   header     the header and the announcement bar on screen at the top
 *   twice      a script file that ran twice in one page, a section drawn
 *              twice (a page's start up run a second time)
 * Plus the screencast (CDP, every frame the compositor makes) for a look.
 */
import { mkdirSync, writeFileSync } from "node:fs"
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
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATE = process.env.TEMPLATE ?? "merch"
const OUT = process.env.OUT ?? ""
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const report = (name, ok, detail) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 500)}`}`)
}

/** What app/api/site-theme/site's route does to a page opened as a document, in its order. */
function asLive(html) {
  let h = readierFirstLoad(html).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  /* Round 76: Storelib's own head CSS and JS as the cached files the live route names (lib/storelib-theme/compat/shared-head.ts). */
  return withSharedHead(h).html
}

/*
  Read inside every document from its first script: the view transition's
  two snapshots frame by frame, the scroll, the header, layout shift, and
  a script file that ran twice.
*/
const RECORDER = `(() => {
  if (window.__r74) return;
  const R = window.__r74 = { start: performance.now(), frames: [], cls: 0, reveal: null, nav: null, prerendered: !!document.prerendering };
  /* A document counts when it is shown: a prerendered page is counted at its activation, not while drawn ahead. */
  const counted = () => { try { localStorage.setItem('r74-docs', String((+localStorage.getItem('r74-docs') || 0) + 1)); } catch (e) {} };
  if (document.prerendering) document.addEventListener('prerenderingchange', counted, { once: true }); else counted();
  /* A script started twice: each external script's source is counted as it runs. */
  R.runs = {};
  document.addEventListener('load', (e) => { const t = e.target; if (t && t.tagName === 'SCRIPT' && t.src) { const k = new URL(t.src).pathname; R.runs[k] = (R.runs[k] || 0) + 1; } }, true);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  const op = (p) => { try { return +getComputedStyle(document.documentElement, p).opacity; } catch (e) { return null; } };
  const header = () => {
    const h = document.querySelector('header.header, .section-header header, header');
    const bar = document.querySelector('.shopify-section-group-header-group:not(.section-header) [class*=announcement], [id*=top_bar], [id*=top-bar], .top-bar, announcement-bar');
    const r = h && h.getBoundingClientRect(), b = bar && bar.getBoundingClientRect();
    return { top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null, bar: b ? Math.round(b.bottom) : null };
  };
  let vt = null;
  addEventListener('pagereveal', (e) => {
    vt = e.viewTransition || null;
    const n = performance.getEntriesByType('navigation')[0];
    R.reveal = { at: Math.round(performance.now()), vt: !!vt, type: n && n.type, activation: navigation.activation && navigation.activation.navigationType, scrollY: Math.round(scrollY) };
    if (vt) vt.finished.then(() => { R.vtDone = Math.round(performance.now()); vt = null; }, () => { R.vtDone = Math.round(performance.now()); vt = null; });
  });
  const tick = () => {
    if (document.prerendering) { requestAnimationFrame(tick); return; }
    const t = Math.round(performance.now());
    const f = { t, y: Math.round(scrollY), h: header(), a: document.documentElement.hasAttribute('data-sl-arriving') ? 1 : 0, w: document.documentElement.hasAttribute('data-mt-wait-pictures') ? 1 : 0 };
    if (vt) { f.old = op('::view-transition-old(root)'); f.new = op('::view-transition-new(root)'); }
    R.frames.push(f);
    if (R.frames.length < 240) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  /* Back from the back/forward cache: the same document again, read afresh. */
  addEventListener('pageshow', (e) => { if (!e.persisted) return; R.frames = []; R.cls = 0; R.restored = (R.restored || 0) + 1; R.reveal = null; requestAnimationFrame(tick); });
})();`

async function journeyPage(browser, vp) {
  const page = await browser.newPage()
  await page.setViewport(vp)
  /* tsx names the functions Storelib writes into a page by their source (theme.ts heads); the bundled app does not. */
  await page.evaluateOnNewDocument("window.__name = (f) => f")
  await page.evaluateOnNewDocument(RECORDER)
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
  const cdp = await page.createCDPSession()
  const frames = []
  let recording = false
  cdp.on("Page.screencastFrame", (f) => {
    if (recording) frames.push({ t: f.metadata.timestamp * 1000, data: f.data })
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, everyNthFrame: 1 })
  return { page, errors, frames, start: () => { frames.length = 0; recording = true }, stop: () => { recording = false; return frames.splice(0) } }
}

/** Follows a click (or Back) and reads the page that arrives. */
async function follow(j, label, act, opts = {}) {
  const { page } = j
  const from = page.url()
  const docsBefore = await page.evaluate(() => +localStorage.getItem("r74-docs") || 0)
  j.start()
  const t0 = Date.now()
  await act()
  /* Polled, not waitForNavigation: a prerendered page's activation is no navigation event to it. */
  for (let i = 0; i < 300 && page.url() === from; i++) await sleep(25)
  for (let i = 0; i < 200; i++) { const ok = await page.evaluate(() => document.readyState === "complete" && !!window.__r74).catch(() => false); if (ok) break; await sleep(25) }
  await sleep(1600)
  const shots = j.stop()
  const r = await page.evaluate(() => {
    const R = window.__r74
    const frames = R.frames
    const mixed = frames.filter((f) => f.old != null && f.new != null && f.old > 0.04 && f.new > 0.04 && (f.old < 0.96 || f.new < 0.96))
    const first = frames[0]
    const last = frames[frames.length - 1]
    const ys = [...new Set(frames.map((f) => f.y))]
    return {
      url: location.pathname,
      reveal: R.reveal,
      vtFrames: frames.filter((f) => f.old != null).length,
      mixed: mixed.length,
      mixedSample: mixed.slice(0, 4).map((f) => [f.old, f.new].map((x) => Math.round(x * 100) / 100)),
      held: frames.filter((f) => f.a || f.w).length,
      firstY: first ? first.y : null,
      lastY: Math.round(scrollY),
      restored: R.restored || 0,
      scrollValues: ys.slice(0, 8),
      cls: Math.round(R.cls * 1000) / 1000,
      header: last ? last.h : null,
      twice: [
        ...Object.entries(R.runs).filter(([, n]) => n > 1).map(([k, n]) => `script ${k} ran ${n} times`),
        ...(() => { const l = [...document.querySelectorAll("[id^='shopify-section-']")].map((e) => e.id); return l.filter((x, i) => l.indexOf(x) !== i).map((x) => `section ${x} twice`) })(),
      ],
      docs: +localStorage.getItem("r74-docs") || 0,
      type: performance.getEntriesByType("navigation")[0]?.type,
      prerendered: R.prerendered,
      vtDone: R.vtDone ?? null,
    }
  })
  r.from = new URL(from).pathname
  r.ms = Date.now() - t0
  r.newDocs = r.docs - docsBefore
  /* A frame of the screencast that is neither page: read by brightness change is fragile; the in-page opacity is the measure, the frames are for a look. */
  r.screencast = shots.length
  if (OUT) {
    const dir = join(OUT, label)
    mkdirSync(dir, { recursive: true })
    shots.forEach((s, i) => writeFileSync(join(dir, `${String(i).padStart(3, "0")}-${Math.round(s.t - shots[0].t)}ms.jpg`), Buffer.from(s.data, "base64")))
  }
  console.log(`\n${label}: ${r.from} -> ${r.url} (${r.type}${r.prerendered ? ", prerendered" : ""}, ${r.newDocs} new document${r.newDocs === 1 ? "" : "s"})`)
  console.log(`  view transition ${r.reveal?.vt ? `${r.vtFrames} frames, ${r.mixed} mixed ${JSON.stringify(r.mixedSample)}` : "none"}; held ${r.held} frames; scroll first ${r.firstY} last ${r.lastY} ${JSON.stringify(r.scrollValues)}; CLS ${r.cls}; header ${JSON.stringify(r.header)}`)
  if (r.twice.length) console.log(`  twice: ${JSON.stringify(r.twice).slice(0, 400)}`)
  report(`${label}: no frame shows two pages`, r.mixed === 0, r.mixedSample)
  report(`${label}: one new document, never a reload`, r.newDocs <= 1 && r.type !== "reload", { newDocs: r.newDocs, type: r.type })
  if (opts.back) report(`${label}: Back returns to where the page was left`, Math.abs(r.lastY - opts.back) <= 4, { left: opts.back, now: r.lastY })
  else report(`${label}: the new page opens at the top and stays there`, r.firstY === 0 && r.lastY === 0, { first: r.firstY, last: r.lastY })
  report(`${label}: no script ran twice, no section drawn twice`, r.twice.length === 0, r.twice.slice(0, 3))
  report(`${label}: layout shift under 0.05`, r.cls < 0.05, r.cls)
  if (!opts.back) report(`${label}: header and announcement bar at the top`, r.header && r.header.top >= 0 && (r.header.bar === null || r.header.bar > 0), r.header)
  return r
}

const clickAt = async (page, selector) => {
  const el = await page.waitForSelector(selector, { visible: true, timeout: 8000 })
  await el.scrollIntoView?.()
  const box = await el.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 40), { steps: 6 })
  await sleep(350) /* a hand resting on the link before the click: the prerender's moderate eagerness */
  await page.mouse.down()
  await sleep(60)
  await page.mouse.up()
}

async function main() {
  /*
    INSTALLED=1: the theme's files as a store installed before round 74 has
    them (the first section picked as main's second child, the 180ms close,
    a hover that closes and opens a list already open), so what Storelib
    itself mends (navigation-fix.ts, js-fixes.ts, live-navigation.ts) is
    measured on its own.
  */
  const asInstalled = (files) => {
    const swap = (name, from, to) => {
      const key = [...files.keys()].find((k) => k.endsWith(name))
      const text = key && files.get(key).toString("utf8")
      if (!text || !text.includes(from)) throw new Error(`INSTALLED: ${name} no longer holds ${from.slice(0, 60)}`)
      files.set(key, Buffer.from(text.replace(from, to)))
    }
    /* Round 75: the export moved this rule to snippets/head-guards.liquid and starts it at the third section. */
    swap("snippets/head-guards.liquid", "main > .shopify-section ~ .shopify-section ~ .shopify-section:not(.has-overlay)", "main > .shopify-section:nth-child(n+2):not(.has-overlay)")
    swap("assets/theme.js", "    exitDelay: Math.max(exitTime, 350),", "    exitDelay: exitTime,")
    swap("assets/theme.js", "    if (distance < config.sensitivity) {\n      /* Round 74: already open (a press opened it first, or the pointer came\n         back to it): left as it is, never closed and opened again. */\n      clearTimeout(exitTimer);\n      if (targetElem.isActive) return;\n", "    if (distance < config.sensitivity) {\n      clearTimeout(exitTimer);\n")
  }
  const imported = await importTemplate(`materia/${TEMPLATE}`, process.env.INSTALLED ? asInstalled : undefined)
  const built = auditSite(imported, TEMPLATE, false, { own: true })
  /* The owner's menu: four links and a MORE with a list under it. */
  built.site.menus = compatMenus({
    "main-menu": { title: "Main menu", links: [
      { title: "Home", url: "/" },
      { title: "Shop", url: "/collections/all" },
      { title: "About us", url: "/pages/about" },
      { title: "FAQ", url: "/pages/faqs" },
      { title: "More", url: "#", links: [{ title: "Contact", url: "/pages/contact" }, { title: "Shipping", url: "/pages/shipping" }, { title: "Blog", url: "/blogs/news" }] },
    ] },
    footer: { title: "Footer", links: [{ title: "Search", url: "/search" }] },
  }, Object.keys(built.site.pages))
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive })
  const product = `/products/${built.site.products[0].settings.slug}`
  const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-features=ViewTransitionOnNavigation"] })
  const results = {}
  const want = (k) => !ONLY.length || ONLY.includes(k)
  try {
    const desk = await journeyPage(browser, { width: 1280, height: 720 })
    const p = desk.page
    await p.goto(base + product, { waitUntil: "load" })
    await sleep(1200)
    if (want("product-home")) results["product-home"] = await follow(desk, "product-home", () => clickAt(p, "header .navigation.horizontal a[href='/']"))
    else await p.goto(base + "/", { waitUntil: "load" })
    await sleep(600)
    let left = 0
    if (want("home-product") || want("back")) {
      const card = await p.$("a[href^='/products/']:not(header a)")
      await card.evaluate((a) => a.scrollIntoView({ block: "center" }))
      await sleep(700)
      left = await p.evaluate(() => Math.round(scrollY))
      const href = await card.evaluate((a) => a.getAttribute("href"))
      results["home-product"] = await follow(desk, "home-product", () => clickAt(p, `main a[href='${href}'], #MainContent a[href='${href}']`))
    }
    if (want("back")) results.back = await follow(desk, "back", () => p.goBack({ timeout: 10000 }).catch(() => {}), { back: left })
    if (want("collection")) {
      await p.goto(base + "/collections/all", { waitUntil: "load" })
      await sleep(900)
      results.collection = await follow(desk, "collection", () => clickAt(p, "#MainContent a[href^='/products/']"))
    }
    if (want("dropdown")) {
      await p.goto(base + "/", { waitUntil: "load" })
      await sleep(900)
      console.log("\ndropdown (desktop header, MORE)")
      const more = "header .navigation.horizontal li.menu-parent > menu-item > a"
      const box = await (await p.waitForSelector(more, { visible: true })).boundingBox()
      /* Hover: the pointer passes over MORE at a normal speed and stops on it. */
      await p.mouse.move(box.x - 200, box.y + box.height / 2)
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
      const openAfter = async () => { for (let t = 0; t < 1500; t += 25) { if (await p.evaluate(() => !!document.querySelector("header li.menu-parent.visible"))) return t; await sleep(25) } return null }
      const hoverOpen = await openAfter()
      report("hover opens MORE's list", hoverOpen !== null, { ms: hoverOpen })
      /* Diagonal, to the last link, leaving the item's box on the way: the list stays open. */
      const sub = await p.$$eval("header li.menu-parent .submenu a", (as) => as.map((a) => { const r = a.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, href: a.getAttribute("href") } }))
      const lastLink = sub.at(-1)
      if (lastLink) {
        /* The pointer leaves the list's box (a diagonal to its last link crosses the edge): how long the list stays open after. */
        await p.mouse.move(lastLink.x + lastLink.w + 120, box.y + box.height + 4, { steps: 2 })
        const left = Date.now()
        let closedAfter = null
        while (Date.now() - left < 1200) { if (!(await p.evaluate(() => !!document.querySelector("header li.menu-parent.visible")))) { closedAfter = Date.now() - left; break } await sleep(15) }
        report("the list waits at least 300 ms before it closes behind the pointer, and then closes", closedAfter !== null && closedAfter >= 300, { closedAfterMs: closedAfter })
        results.dropdownClose = closedAfter
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      }
      /* Click: a click on MORE opens the list (a touch screen laptop, a click before the hover settled); a second click closes it. */
      await p.mouse.move(box.x - 300, box.y + 300)
      await sleep(700)
      await p.evaluate(() => document.querySelectorAll("header li.menu-parent.visible").forEach((li) => li.classList.remove("visible")))
      const urlBefore = p.url()
      await p.evaluate((sel) => document.querySelector(sel).click(), more)
      await sleep(400)
      const clickOpen = await p.evaluate(() => !!document.querySelector("header li.menu-parent.visible"))
      report("a click on MORE opens its list and stays on the page", clickOpen && p.url() === urlBefore, { open: clickOpen, url: p.url() })
      await p.keyboard.press("Escape")
      await sleep(350)
      report("Escape closes it", await p.evaluate(() => !document.querySelector("header li.menu-parent.visible")))
      const hit = await p.$$eval("header .navigation.horizontal > ul > li > menu-item > a, header .navigation.horizontal li.level0 > menu-item > a", (as) => as.filter((a) => a.getClientRects().length && a.getBoundingClientRect().width > 0).map((a) => { const r = a.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }))
      report("every top link is at least 40 px tall", hit.length > 0 && hit.every(([, h]) => h >= 40), hit)
      results.dropdown = { hoverOpen, clickOpen, hit }
    }
    await desk.page.close()
    if (want("mobile")) {
      const mob = await journeyPage(browser, { width: 390, height: 844, isMobile: true, hasTouch: true })
      const m = mob.page
      await m.goto(base + "/", { waitUntil: "load" })
      await sleep(900)
      console.log("\nmobile 390 (the menu drawer)")
      await m.tap(".nav-toggle, [data-action='toggle-nav']").catch(async () => { await m.evaluate(() => document.querySelector(".nav-toggle, [data-action='toggle-nav']").click()) })
      await sleep(500)
      const opened = await m.evaluate(() => document.documentElement.classList.contains("nav-open"))
      report("the hamburger opens the drawer", opened)
      const parent = await m.$(".navigation.mobile menu-item:has(+ .submenu) open-children-toggle, .navigation.mobile li.menu-parent open-children-toggle")
      if (parent) {
        await parent.tap()
        await sleep(450)
        const level = await m.evaluate(() => { const i = document.querySelector(".navigation.mobile menu-item.is-open"); const back = i?.nextElementSibling?.querySelector("back-menu"); const r = back?.getBoundingClientRect(); return { open: !!i, back: !!back && !!r && r.width > 0, backH: r ? Math.round(r.height) : 0, title: back?.textContent.trim().slice(0, 40) } })
        report("a level opens, with a Back that names where it goes", level.open && level.back && level.backH >= 40, level)
        const sub = await m.$(".navigation.mobile menu-item.is-open + .submenu a[href^='/']")
        if (sub) results.mobile = await follow(mob, "mobile-link", () => sub.tap())
      } else report("MORE has a level in the drawer", false)
      await m.close()
    }
  } finally {
    await browser.close()
    server.close()
  }
  if (OUT) writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2))
  console.log(failures ? `\n${failures} failed` : "\nall passed")
  process.exit(failures ? 1 : 0)
}

void main()
