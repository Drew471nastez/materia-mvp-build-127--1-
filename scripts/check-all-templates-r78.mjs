/**
 * ===========================================================================
 *  ROUND 78: EVERY TEMPLATE, BROWSED THE WAY A VISITOR BROWSES IT
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-all-templates-r78.mjs
 *     TEMPLATES=merch,clothing   only these (slugs or template names; all 37 by default)
 *     WIDTHS=390,1440            the window widths
 *     JOBS=4                     templates drawn at once
 *     OUT=<file>                 the results as JSON
 *
 * The owner: every live website, every template, must navigate fast,
 * smooth, clean and stable: no reloads, no stutters, no flashes, no
 * glitches. Each template of lib/themes/template-preview-versions.json is
 * drawn the way the live route answers an installed copy (the compat
 * engine's answer(), the live head and end markup, the release watch, the
 * personal fill on a stranger's page and every step the route takes on a
 * page opened as a document), with a cart that really changes (a POST to
 * /cart/add is read and kept, as the cart cookie keeps it). In headless
 * Chromium, at each width, a visitor:
 *
 *   home        opens the home page
 *   collection  follows the header's menu to a collection (the menu drawer
 *               on a phone), else a collection link on the page
 *   product     a product on it
 *   add         Add to cart: expected without a new document (a drawer, a
 *               notice); a theme set to go to the cart page is said so
 *   drawer      the cart drawer open: nothing drawn over it; then closed
 *   back, fwd   Back and Forward: expected from the back/forward cache
 *   search      the header's search, a word typed, Enter
 *
 * Recorded: console errors and uncaught exceptions, failed requests (4xx,
 * 5xx), documents the tab loaded that no step asked for (a self reload, a
 * reload type), layout shift per page, long tasks over 200ms, a page wider
 * than the window, something drawn over the sticky header or the open
 * drawer, a first frame with the browser's own styles (an unstyled flash),
 * and the links of every page visited that answer 404.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { formFields } from "../lib/storelib-theme/compat/form-fields.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { liveReleaseScript } from "../lib/website-builder/live-release-script.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390,1440").split(",").map(Number).filter(Boolean)
const JOBS = Number(process.env.JOBS ?? 4)
const OUT = process.env.OUT ?? ""
const LONG_TASK_MS = 200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

const MARKER = "aaaaaaaaaaaaaaaa"

/* What the live route does to a page opened as a document (app/api/site-theme/site/[username]/[[...path]]/route.ts), in its order. */
function asLive(html, out, visitors) {
  /* A stranger's page carries the personal fill; the cart, checkout and account pages are drawn for the visitor alone (the route's `shared`). */
  let h = visitors ? html : withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  return withSharedHead(h).html
}
/* The release watch, on every page the route answers. */
function withRelease(html) {
  const tag = `<script data-storelib-release>${liveReleaseScript("shop", MARKER, Date.now())}</script>`
  const at = html.search(/<\/body>(?![\s\S]*<\/body>)/i)
  return at < 0 ? html + tag : `${html.slice(0, at)}${tag}${html.slice(at)}`
}

/* Read inside every document from its first script. */
const RECORDER = `(() => {
  if (window.__r78) return;
  const R = window.__r78 = { shifts: [], long: [], fouc: null, restored: 0 };
  /* Each document counts itself once it is shown (a prerendered one when it is swapped in): the tab's own record of what it loaded. */
  const shown = () => { try { const l = JSON.parse(localStorage.getItem('r78-docs') || '[]'); const n = performance.getEntriesByType('navigation')[0]; l.push(location.pathname + location.search + (n && n.type !== 'navigate' ? ' (' + n.type + ')' : '')); localStorage.setItem('r78-docs', JSON.stringify(l)); } catch (e) {} };
  if (document.prerendering) document.addEventListener('prerenderingchange', shown, { once: true }); else shown();
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput && !R.frozen) R.shifts.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources || []).slice(0, 2).map((s) => { const n = s.node; return n && n.tagName ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') : '?'; }) }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > ${LONG_TASK_MS}) R.long.push({ t: Math.round(e.startTime), d: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  addEventListener('pageshow', (e) => { if (e.persisted) R.restored++; });
  const first = () => {
    if (document.prerendering) { requestAnimationFrame(first); return; }
    const b = document.body;
    if (!b || !b.children.length) { requestAnimationFrame(first); return; }
    const cs = getComputedStyle(b);
    const held = document.documentElement.hasAttribute('data-sl-arriving') || document.documentElement.hasAttribute('data-mt-wait-pictures') || +getComputedStyle(document.documentElement).opacity === 0 || +cs.opacity === 0 || cs.visibility === 'hidden';
    if (held) { requestAnimationFrame(first); return; }
    R.fouc = cs.marginTop === '8px' && cs.marginLeft === '8px' ? 'body has the browser margin' : /^["']?times/i.test(cs.fontFamily) ? 'body in the browser font' : '';
  };
  requestAnimationFrame(first);
})();`

/* A page's own measurements, read once its steps are done. */
const READ = () => {
  const R = window.__r78
  const de = document.documentElement
  const sel = (n) => n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : "")
  let wide = []
  if (de.scrollWidth > innerWidth + 1) {
    const clipped = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "hidden" || o === "clip" || o === "auto" || o === "scroll") return true } return false }
    wide = [...document.body.querySelectorAll("*")].filter((n) => { const r = n.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !clipped(n) }).slice(0, 4).map((n) => `${sel(n)} ${Math.round(n.getBoundingClientRect().right)}`)
  }
  const links = [...document.querySelectorAll("a[href]")].map((a) => { try { const u = new URL(a.href, location.href); return u.origin === location.origin ? u.pathname : null } catch { return null } }).filter(Boolean)
  const n = performance.getEntriesByType("navigation")[0]
  return { path: location.pathname + location.search, type: n && n.type, restored: R.restored, cls: Math.round(R.shifts.reduce((s, e) => s + e.v, 0) * 1000) / 1000, shifts: R.shifts.filter((s) => s.v > 0.01).slice(0, 3), long: R.long.slice(0, 4), fouc: R.fouc, overflow: de.scrollWidth > innerWidth + 1 ? { width: de.scrollWidth, wide } : null, links: [...new Set(links)] }
}

/* Something drawn over an element: points inside it whose topmost element is outside it. */
const COVERED = (el, inset, own) => {
  const sel = (n) => n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : "")
  const r = el.getBoundingClientRect()
  const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight), left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth)
  if (bottom - top < 8 || right - left < 8) return []
  const out = []
  for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const fy of inset ? [0.15, 0.5, 0.85] : [0.5]) {
    const x = left + (right - left) * fx, y = top + (bottom - top) * fy
    const hit = document.elementFromPoint(x, y)
    if (!hit || el.contains(hit) || hit.contains(el) || (own && hit.closest(own))) continue
    /* The header's own group, an announcement bar above it. */
    if (hit.closest(".shopify-section-group-header-group, header, sticky-header, [data-storelib-header]")) continue
    out.push(sel(hit))
  }
  return [...new Set(out)]
}

const DRAWER = "cart-drawer, #CartDrawer, cart-notification, #cart-notification, .cart-drawer, [id*='cart-drawer' i], [id*='CartDrawer'], [class*='cart-drawer'], [data-cart-drawer], .drawer--cart, .cart-popup, [id*='cart-popup' i], [id*='mini-cart' i], [class*='mini-cart'], [class*='minicart']"
/* The open cart drawer's panel: the largest visible fixed box inside one of DRAWER. */
const OPEN_DRAWER = (DRAWER) => {
  const shown = (n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 150 && r.height > 120 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && cs.visibility !== "hidden" && +cs.opacity > 0.5 }
  let best = null, area = 0
  for (const root of document.querySelectorAll(DRAWER)) for (const n of [root, ...root.querySelectorAll("*")]) {
    if (!shown(n)) continue
    const cs = getComputedStyle(n)
    if (cs.position !== "fixed" && cs.position !== "absolute" && n !== root) continue
    const r = n.getBoundingClientRect()
    /* The panel, not the page-wide shade behind it. */
    if (r.width >= innerWidth - 2 && r.height >= innerHeight - 2 && innerWidth > 600) continue
    const a = r.width * r.height
    if (a > area) { area = a; best = n }
  }
  if (!best) return null
  best.setAttribute("data-r78-drawer", "")
  return true
}

async function visible(page, selector) {
  const all = await page.$$(selector)
  for (const h of all) {
    const ok = await h.evaluate((n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 2 && r.height > 2 && r.right > 0 && r.left < innerWidth && cs.visibility !== "hidden" && +cs.opacity > 0.1 && !n.closest("[hidden], [aria-hidden='true']") }).catch(() => false)
    if (ok) return h
  }
  return null
}

async function click(page, h, touch) {
  /* The jump to the control is this script's, not a visitor's scroll: what moves after it is not the page's shift. */
  await page.evaluate(() => { if (window.__r78) window.__r78.frozen = true }).catch(() => {})
  await h.evaluate((n) => n.scrollIntoView({ block: "center", inline: "nearest" }))
  await sleep(250)
  const box = await h.boundingBox()
  if (!box) { await h.evaluate((n) => n.click()); return }
  const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 20)
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

async function runOne(browser, base, built, width) {
  const mobile = width < 700
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(mobile ? { width, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width, height: 900 })
  page.setDefaultNavigationTimeout(60000)
  page.setDefaultTimeout(20000)
  await page.evaluateOnNewDocument("window.__name = (f) => f")
  await page.evaluateOnNewDocument(RECORDER)
  const sid = Math.random().toString(36).slice(2)
  const host = new URL(base).hostname
  await page.setCookie({ name: "__sid", value: sid, domain: host, path: "/" }, { name: "__cart", value: "1", domain: host, path: "/" })
  const cdp = await page.createCDPSession()
  await cdp.send("Page.enable")
  const R = { steps: [], errors: [], failed: [], docs: [], selfReload: [], bfcacheMiss: [], covered: [], pages: [], notes: [] }
  let expected = 0
  /* The documents the tab showed, as they counted themselves (RECORDER), read after every step. */
  const sync = async () => { const l = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem("r78-docs") || "[]") } catch { return null } }).catch(() => null); if (Array.isArray(l) && l.length >= R.docs.length) R.docs.splice(0, R.docs.length, ...l) }
  const poll = async (n, ms) => { for (let i = 0; i < ms / 100; i++) { await sync(); if (R.docs.length > n) return; await sleep(100) } }
  cdp.on("Page.backForwardCacheNotUsed", (e) => R.bfcacheMiss.push((e.notRestoredExplanations ?? []).map((x) => x.reason).join(",")))
  page.on("pageerror", (e) => R.errors.push(`uncaught: ${String(e.message ?? e).slice(0, 200)}`))
  page.on("console", (m) => { if (m.type() === "error") { const t = m.text(); if (!/Failed to load resource/.test(t)) R.errors.push(`console: ${t.slice(0, 200)}`) } })
  page.on("response", (r) => { const s = r.status(); if (s >= 400 && r.url().startsWith(base)) R.failed.push(`${s} ${r.request().method()} ${r.url().slice(base.length, base.length + 120)}`) })
  page.on("requestfailed", (r) => { const f = r.failure()?.errorText ?? ""; if (!/ERR_ABORTED/.test(f) && r.url().startsWith(base)) R.failed.push(`${f} ${r.url().slice(base.length, base.length + 120)}`) })

  const settle = async () => {
    for (let i = 0; i < 200; i++) { if (await page.evaluate(() => document.readyState === "complete" && !!window.__r78).catch(() => false)) break; await sleep(50) }
    await sleep(1200)
  }
  /* Nobody touched the page: it must not load another document. */
  const watch = async (label) => {
    await sync()
    const n = R.docs.length
    await sleep(1300)
    await sync()
    if (R.docs.length > n) R.selfReload.push(`${label}: ${R.docs.slice(n).join(" ")}`)
  }
  const readPage = async (label) => {
    const r = await page.evaluate(READ).catch((e) => ({ error: String(e).slice(0, 120) }))
    if (r.type === "reload") R.selfReload.push(`${label}: a reload`)
    R.pages.push({ step: label, ...r })
    return r
  }
  /* A step that is a page change: one document more, the one asked for. */
  const go = async (label, act) => {
    await sync()
    const n = R.docs.length
    expected++
    await act()
    await poll(n, 20000)
    await settle()
    await sync()
    if (R.docs.length === n) R.notes.push(`${label}: no new document`)
    if (process.env.DEBUG) console.log(label, "url", page.url(), R.docs.slice(n), await page.evaluate(() => [document.title, location.href, !!window.__r78]).catch((e) => String(e)))
    if (R.docs.length > n + 1) R.selfReload.push(`${label}: ${R.docs.length - n} documents ${R.docs.slice(n).join(" ")}`)
    await watch(label)
    return readPage(label)
  }

  try {
    /* Home. */
    await go("home", () => page.goto(base + "/", { waitUntil: "load" }))
    /* The sticky header, scrolled: nothing over it. */
    await page.evaluate(() => scrollTo(0, 900)); await sleep(700)
    const hdr = await page.evaluate((COVERED) => {
      const f = new Function(`return (${COVERED})`)()
      const g = document.querySelector(".shopify-section-group-header-group .shopify-section:has(header), sticky-header, header")
      if (!g) return null
      const r = g.getBoundingClientRect()
      if (r.bottom <= 4 || r.top >= innerHeight) return null
      return f(g, false)
    }, COVERED.toString())
    if (hdr?.length) R.covered.push(`over the header: ${hdr.join(" ")}`)
    await page.evaluate(() => scrollTo(0, 0)); await sleep(300)

    /* A header link to a place on this page lands there (round 78). */
    if (!mobile) {
      const anchor = await visible(page, ".shopify-section-group-header-group a[href^='/#'], .shopify-section-group-header-group a[href^='#'], header a[href^='/#'], header a[href^='#']")
      const id = anchor ? await anchor.evaluate((a) => { const h = new URL(a.href).hash.slice(1); return h && document.getElementById(decodeURIComponent(h)) ? decodeURIComponent(h) : null }) : null
      if (anchor && id) {
        await page.evaluate(() => { if (window.__r78) window.__r78.frozen = true })
        const box = await anchor.boundingBox()
        if (box) {
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
          await sleep(2800)
          const top = await page.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), id)
          R.steps.push(`anchor #${id} at ${top}px`)
          if (top < -20 || top > 240) R.covered.push(`the header link to #${id} landed ${top}px from the top`)
          await page.evaluate(() => scrollTo(0, 0)); await sleep(400)
        }
      }
    }

    /* The header's menu to a collection. */
    const inHeader = ".shopify-section-group-header-group a[href*='/collections/'], header a[href*='/collections/']"
    const leaf = (sel) => sel.split(", ").map((y) => `${y}:not(:has(open-children-toggle, [aria-expanded]))`).join(", ")
    /* On a desktop a top link with a list under it opens the list when pressed (lib/storelib-theme/compat/navigation-fix.ts 2): a link that goes, then. */
    let link = await visible(page, mobile ? leaf(inHeader) : inHeader.split(", ").map((x) => `${x}:not(.menu-parent > menu-item > a)`).join(", "))
    if (!link && mobile) {
      const toggle = await visible(page, "header-drawer summary, .header__icon--menu, header [aria-label*='menu' i], .shopify-section-group-header-group [aria-controls*='menu' i], .shopify-section-group-header-group button[class*='menu' i], .shopify-section-group-header-group summary[class*='menu' i]")
      const inMenu = leaf([inHeader, "menu-drawer a[href*='/collections/']", ".menu-drawer a[href*='/collections/']", "[id*='menu-drawer' i] a[href*='/collections/']"].join(", "))
      if (toggle) {
        await click(page, toggle, mobile); await sleep(700)
        link = await visible(page, inMenu)
        /* A menu item with a submenu: its own arrow, then a link in the submenu. */
        const sub = link ? null : await visible(page, "open-children-toggle, menu-drawer [aria-expanded='false'], .menu-drawer [aria-expanded='false']")
        if (sub) { await click(page, sub, mobile); await sleep(700); link = await visible(page, inMenu) }
        if (!link) { await page.keyboard.press("Escape"); await sleep(300); const again = await visible(page, "header-drawer summary, .header__icon--menu, header [aria-label*='menu' i], .shopify-section-group-header-group [aria-controls*='menu' i]"); if (again && await page.evaluate(() => document.documentElement.classList.contains("open-drawer") || !!document.querySelector("header-drawer details[open]"))) await click(page, again, mobile); await sleep(500) }
      }
      if (!link) R.notes.push("phone menu: no collection link")
    }
    let via = "header"
    if (!link) { link = await visible(page, "main a[href*='/collections/'], #MainContent a[href*='/collections/']"); via = "page" }
    if (process.env.DEBUG && link) console.log("link", await link.evaluate((n) => n.outerHTML.slice(0, 200) + " " + JSON.stringify(n.getBoundingClientRect())))
    if (link) await go(`collection (${via})`, () => click(page, link, mobile))
    else { R.notes.push("no collection link anywhere"); await go("collection (address)", () => page.goto(base + "/collections/all", { waitUntil: "load" })) }

    /* A product. */
    let prod = await visible(page, "main a[href*='/products/'], #MainContent a[href*='/products/']")
    if (prod) await go("product", () => click(page, prod, mobile))
    else { R.notes.push("no product link on the collection"); await go("product (address)", () => page.goto(base + built.site.products[0].settings.url, { waitUntil: "load" })) }

    /* Add to cart. */
    const add = await visible(page, "main form[action*='/cart/add'] button[type='submit']:not([disabled]), main form[action*='/cart/add'] [name='add']:not([disabled]), main button[name='add']:not([disabled]), #MainContent form[action*='/cart/add'] button:not([disabled])")
    let drawerOpen = false
    if (!add) R.notes.push("no Add to cart button")
    else {
      await sync(); const n = R.docs.length
      await click(page, add, mobile)
      await sleep(2200)
      await sync(); if (R.docs.length > n) {
        await settle()
        R.notes.push(`add to cart opened ${R.docs.slice(n).join(" ")}`)
        expected++
        await readPage("cart page")
      } else {
        drawerOpen = !!(await page.evaluate(OPEN_DRAWER, DRAWER))
        if (!drawerOpen) {
          const icon = await visible(page, "#cart-icon-bubble, .shopify-section-group-header-group a[href='/cart'], header a[href='/cart'], .shopify-section-group-header-group [aria-label*='cart' i], header [aria-label*='cart' i]")
          if (icon) {
            await sync(); const m = R.docs.length
            await click(page, icon, mobile); await sleep(1500)
            await sync(); if (R.docs.length > m) { expected++; await settle(); R.notes.push("the cart icon opens the cart page"); await readPage("cart page") }
            else drawerOpen = !!(await page.evaluate(OPEN_DRAWER, DRAWER))
          }
          await sync(); if (!drawerOpen && R.docs.length === n) R.notes.push("added, no drawer seen")
        }
        if (drawerOpen) {
          await sleep(500)
          const over = await page.evaluate((COVERED, DRAWER) => { const f = new Function(`return (${COVERED})`)(); const d = document.querySelector("[data-r78-drawer]"); return d ? f(d, true, DRAWER) : [] }, COVERED.toString(), DRAWER)
          if (over.length) R.covered.push(`over the cart drawer: ${over.join(" ")}`)
          const count = await page.evaluate(() => [...document.querySelectorAll(".cart-count-bubble, [data-cart-count], .cart-count, [data-storelib-cart-count]")].map((e) => e.textContent.trim()).filter(Boolean).join("|"))
          R.steps.push(`drawer open, count ${count || "-"}`)
          await page.keyboard.press("Escape"); await sleep(600)
          if (await page.evaluate(() => { const d = document.querySelector("[data-r78-drawer]"); if (!d) return false; const r = d.getBoundingClientRect(); if (!(r.width > 0 && r.left < innerWidth - 4 && r.right > 4)) return false; const hit = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 2), innerWidth - 2), Math.min(Math.max(r.top + r.height / 2, 2), innerHeight - 2)); return !!hit && d.contains(hit) })) {
            const close = await visible(page, "[data-r78-drawer] [aria-label*='close' i], [data-r78-drawer] .drawer__close, [data-r78-drawer] button[name='close']")
            if (close) { await click(page, close, mobile); await sleep(600) } else R.notes.push("the drawer does not close with Escape")
          }
          await watch("drawer")
        }
      }
    }
    await readPage("product, after cart")

    /* Back, then Forward. */
    const back = async (label, fn) => {
      await sync(); const n = R.docs.length, misses = R.bfcacheMiss.length
      expected++
      await fn().catch(() => {})
      await settle()
      const r = await readPage(label)
      await sync(); if (R.docs.length > n + 1) R.selfReload.push(`${label}: ${R.docs.length - n} documents`)
      if (R.bfcacheMiss.length > misses) R.notes.push(`${label}: not from the back/forward cache (${R.bfcacheMiss.slice(misses).join(";")})`)
      await watch(label)
      return r
    }
    await back("back", () => page.goBack({ waitUntil: "load" }))
    await back("forward", () => page.goForward({ waitUntil: "load" }))

    /* Search from the header. */
    const word = (built.site.products[0]?.settings.title ?? "shop").split(/\s+/)[0]
    const open = await visible(page, "details-modal.header__search summary, .header__search summary, .shopify-section-group-header-group [aria-label*='search' i], header [aria-label*='search' i], .shopify-section-group-header-group a[href^='/search'], header a[href^='/search']")
    let searched = false
    if (open) {
      await sync(); const n = R.docs.length
      await click(page, open, mobile); await sleep(700)
      await sync(); if (R.docs.length > n) { expected++; await settle() }
      const input = await visible(page, "input[type='search'], input[name='q']")
      if (input) {
        await input.click().catch(() => {})
        await input.type(word, { delay: 40 }); await sleep(900)
        await go("search", () => page.keyboard.press("Enter"))
        searched = true
      }
    }
    if (!searched) { R.notes.push("no search in the header"); await go("search (address)", () => page.goto(base + `/search?q=${encodeURIComponent(word)}`, { waitUntil: "load" })) }
  } catch (e) {
    R.notes.push(`stopped: ${String(e.message ?? e).slice(0, 200)}`)
  } finally {
    await sync()
    await ctx.close()
  }
  R.expected = expected
  return R
}

/* The links of every page visited, asked for once each. */
async function brokenLinks(base, pages) {
  const all = [...new Set(pages.flatMap((p) => p.links ?? []))].filter((p) => !/^\/(?:cdn|__|_next|api|checkout|cart\/|account)/.test(p)).slice(0, 120)
  const bad = []
  for (const p of all) {
    const r = await fetch(base + p, { redirect: "manual", headers: { "Sec-Fetch-Dest": "document" } }).catch(() => null)
    if (!r || r.status >= 400) bad.push(`${r ? r.status : "fail"} ${p}`)
    await r?.arrayBuffer().catch(() => {})
  }
  return bad
}

/* What a visitor can put in an address, written back by a page: never as markup. */
const PAYLOAD = `"'><img src=x onerror=r78(1)>`
async function reflected(base, built) {
  const slug = built.site.products[0]?.settings.slug ?? "x"
  const q = encodeURIComponent(PAYLOAD)
  const paths = [`/search?q=${q}`, `/search?q=${q}&type=product`, `/collections/all?sort_by=${q}`, `/collections/all?filter.v.price.gte=${q}`, `/collections/all?page=${q}`, `/products/${slug}?variant=${q}`, `/pages/contact?contact_posted=true&form_type=${q}`, `/blogs/news?q=${q}`, `/blogs/news/tagged/${q}`, `/collections/all/${q}`]
  const bad = []
  for (const p of paths) {
    const r = await fetch(base + p, { headers: { "Sec-Fetch-Dest": "document" } }).catch(() => null)
    const text = r ? await r.text() : ""
    if (/<img src=x onerror=r78/i.test(text)) bad.push(p.split("?")[0] + (p.includes("?") ? "?" + p.split("?")[1].split("=")[0] : ""))
  }
  return bad
}

function problems(R) {
  const p = []
  const errors = [...new Set(R.errors)]
  if (errors.length) p.push(`errors(${errors.length}): ${errors.slice(0, 3).join(" | ")}`)
  const failed = [...new Set(R.failed)]
  if (failed.length) p.push(`failed(${failed.length}): ${failed.slice(0, 4).join(" | ")}`)
  if (R.selfReload.length) p.push(`reloads: ${R.selfReload.join(" | ")}`)
  const cls = R.pages.filter((x) => x.cls > 0.05)
  if (cls.length) p.push(`cls: ${cls.map((x) => `${x.step} ${x.cls} ${JSON.stringify(x.shifts.map((s) => s.src.join("+")))}`).join(" | ")}`)
  const long = R.pages.filter((x) => x.long?.length)
  if (long.length) p.push(`long: ${long.map((x) => `${x.step} ${x.long.map((l) => l.d).join(",")}ms`).join(" | ")}`)
  const wide = R.pages.filter((x) => x.overflow)
  if (wide.length) p.push(`overflow: ${wide.map((x) => `${x.step} ${x.overflow.width} ${x.overflow.wide.join(",")}`).join(" | ")}`)
  if (R.covered.length) p.push(`drawn over or misplaced: ${R.covered.join(" | ")}`)
  const fouc = R.pages.filter((x) => x.fouc)
  if (fouc.length) p.push(`fouc: ${fouc.map((x) => `${x.step} ${x.fouc}`).join(" | ")}`)
  if (R.broken?.length) p.push(`404 links: ${R.broken.join(" ")}`)
  if (R.xss?.length) p.push(`XSS: written as markup at ${R.xss.join(" ")}`)
  return p
}

const carts = new Map()
async function drawTemplate(browser, t) {
  const id = `${CODE_THEME_PACKAGE}/${t.template}`
  const imported = await importTemplate(id)
  const built = auditSite(imported, t.template, false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const sidOf = (cookie) => /(?:^|;\s*)__sid=([^;]+)/.exec(cookie)?.[1] ?? ""
  /* A cart that changes: the cookie names the visitor, the server keeps their lines. */
  const route = (url, req, res) => {
    if (url.pathname === "/api/public/site-release") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ marker: MARKER })); return true }
    /* The cart page as a document: the visitor's own, never a stranger's copy (PRIVATE_PATH in compat/site.ts). */
    if (req.method === "GET" && url.pathname === "/cart" && req.headers["sec-fetch-dest"] === "document") {
      ;(async () => {
        const out = await answer(built.site, { method: "GET", path: url.pathname, query: url.searchParams, body: null, cart: carts.get(sidOf(String(req.headers.cookie ?? ""))) ?? [] })
        const body = typeof out.body === "string" && /html/.test(out.type) ? asLive(withRelease(out.body), out, true) : out.body
        res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type })
        res.end(body)
      })().catch((e) => { res.writeHead(500); res.end(String(e)) })
      return true
    }
    if (req.method !== "POST") return false
    ;(async () => {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const type = String(req.headers["content-type"] ?? "")
      let body = null
      try {
        if (type.includes("json")) body = JSON.parse(Buffer.concat(chunks).toString("utf8"))
        else if (type.includes("form")) body = formFields([...(await new Request(url, { method: "POST", headers: { "content-type": type }, body: Buffer.concat(chunks) }).formData()).entries()])
      } catch {}
      const sid = sidOf(String(req.headers.cookie ?? ""))
      const ajax = req.headers["x-requested-with"] === "XMLHttpRequest" || type.includes("json") || String(req.headers.accept ?? "").includes("application/json")
      const out = await answer(built.site, { method: "POST", path: url.pathname, query: url.searchParams, body, cart: carts.get(sid) ?? [], ajax, referer: req.headers.referer ? new URL(req.headers.referer).pathname : undefined })
      if (out.cart) carts.set(sid, out.cart)
      res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type })
      res.end(typeof out.body === "string" ? out.body : Buffer.from(out.body))
    })().catch((e) => { res.writeHead(500); res.end(String(e)) })
    return true
  }
  const { base, server, missing } = await serve(built, join("scripts", "theme-templates", "products", t.template), { post: asLive, every: withRelease, route, cart: (cookie) => carts.get(sidOf(cookie)) ?? [], assetCache: "public, max-age=31536000, immutable" })
  const out = {}
  try {
    for (const w of WIDTHS) {
      const R = await runOne(browser, base, built, w)
      if (w === Math.max(...WIDTHS)) { R.broken = await brokenLinks(base, R.pages); R.xss = await reflected(base, built) }
      R.problems = problems(R)
      out[w] = R
      console.log(`\n${t.slug} (${t.template}) @${w}: ${R.docs.length} documents for ${R.expected} page changes; ${R.notes.join("; ") || "-"}`)
      for (const p of R.problems) console.log(`  ${p.slice(0, 600)}`)
      if (!R.problems.length) console.log("  clean")
    }
    out.serverMissing = [...new Set(missing)].slice(0, 10)
  } finally {
    server.close()
  }
  return out
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const results = {}
try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
    while (queue.length) {
      const t = queue.shift()
      try { results[t.slug] = await drawTemplate(browser, t) } catch (e) { results[t.slug] = { error: String(e.stack ?? e).slice(0, 400) }; console.log(`\n${t.slug}: ${String(e).slice(0, 300)}`) }
    }
  }))
} finally {
  await browser.close()
}
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 2))
const dirty = Object.entries(results).filter(([, r]) => r.error || WIDTHS.some((w) => r[w]?.problems?.length))
console.log(`\n${TEMPLATES.length - dirty.length} of ${TEMPLATES.length} templates clean`)
process.exit(dirty.length ? 1 : 0)
