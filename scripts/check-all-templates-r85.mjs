/**
 * ===========================================================================
 *  ROUND 85: EVERY TEMPLATE, EVERY KIND OF PAGE, WHAT A VISITOR SEES
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-all-templates-r85.mjs
 *     TEMPLATES=merch,clothing   only these (slugs or template names; all of
 *                                lib/themes/template-preview-versions.json by default)
 *     WIDTHS=390,1280            the window widths
 *     JOBS=1                     templates drawn at once
 *     OUT=<file>                 every finding as JSON
 *
 * Each template is drawn the way the live route answers an installed copy
 * (the compat engine's answer(), the live head and end, the release watch,
 * the personal fill, every step the route takes on a page opened as a
 * document), with a cart that really changes behind /cart/add, /cart/change
 * and /cart/update. At each width a visitor opens:
 *
 *   home        then scrolls it top to bottom and back (sticky header)
 *   collection  /collections/all
 *   product     one product of each kind the template sells
 *   cart        with what was added
 *   search      /search?q=<a word of a product's name>
 *   article     the blog's first post
 *   404         an address that is not there
 *   login       /account/login
 *
 * and on each page records: console errors and uncaught exceptions, failed
 * requests and missing files, Liquid errors in the markup, a page wider than
 * the window, layout shift after load and while scrolling, text drawn in its
 * own background's colour or at no opacity (checked again at the point with
 * what is really under it), sections with nothing in them, custom elements
 * never defined, pictures whose box depends on the file arriving (no width
 * and height), and the links of the header, the footer and the menus that
 * answer 4xx or 5xx.
 *
 * Then it presses what a visitor presses and says when nothing happened:
 * the phone menu (opens, closes), search (opens, a word, Enter, results),
 * quick view and wishlist on a card, a variant, the quantity +, Add to cart,
 * the drawer (+ changes the cart, close closes it), the cart page's +,
 * Checkout (lands on the website's own /checkout with the lines), and Back
 * and Forward from there.
 *
 * Prints one line per finding and a table: kind, templates hit, findings.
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
import { withEagerFirstCards } from "../lib/storelib-theme/compat/first-cards.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withSharedThemeBlocks } from "../lib/storelib-theme/compat/theme-blocks.ts"
import { cartHintCookie, withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
import { liveReleaseScript } from "../lib/website-builder/live-release-script.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const JOBS = Number(process.env.JOBS ?? 1)
const OUT = process.env.OUT ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))
const MARKER = "aaaaaaaaaaaaaaaa"

/* What the live route does to a page opened as a document (app/api/site-theme/site/[username]/[[...path]]/route.ts), in its order. The cart, checkout and account pages are the visitor's own (no personal fill). */
function asLive(html, out, url) {
  const own = /^\/(?:cart|checkout|account|password)(?:[/?#.]|$)/.test(url.pathname)
  let h = own ? html : withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  h = withEagerFirstCards(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const mine = !runsThirdPartyScripts(h)
  if (mine) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: mine })
  h = withSharedHead(h).html
  return withSharedThemeBlocks(h).html
}
function withRelease(html) {
  const tag = `<script data-storelib-release>${liveReleaseScript("shop", MARKER, Date.now())}</script>`
  const at = html.search(/<\/body>(?![\s\S]*<\/body>)/i)
  return at < 0 ? html + tag : `${html.slice(0, at)}${tag}${html.slice(at)}`
}

/* Read inside every document from its first script: layout shifts (after load, and while this script scrolls), and every change to the page (a press that changed nothing). */
const RECORDER = `(() => {
  if (window.__r85) return;
  const R = window.__r85 = { shifts: [], phase: 'load', mutations: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) R.shifts.push({ phase: R.phase, v: e.value, src: (e.sources || []).slice(0, 2).map((s) => { const n = s.node; return n && n.tagName ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' ' + Math.round(s.previousRect.y) + '>' + Math.round(s.currentRect.y) + 'h' + Math.round(s.currentRect.height) : '?'; }) }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  const start = () => { try { new MutationObserver((l) => { R.mutations += l.length; }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (e) {} };
  if (document.documentElement) start(); else addEventListener('DOMContentLoaded', start);
})();`

/* A page's own measurements, once it has been scrolled through. */
const READ = (defined) => {
  const R = window.__r85
  const de = document.documentElement
  const sel = (n) => n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : "")
  const where = (n) => (n.closest("[id^=shopify-section-]")?.id ?? "").replace("shopify-section-", "") || sel(n.parentElement || n)
  /* Wider than the window. */
  let wide = []
  if (de.scrollWidth > innerWidth + 1) {
    const clipped = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "hidden" || o === "clip" || o === "auto" || o === "scroll") return true } return false }
    wide = [...document.body.querySelectorAll("*")].filter((n) => { const r = n.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !clipped(n) }).slice(0, 4).map((n) => `${sel(n)} ${Math.round(n.getBoundingClientRect().right)}`)
  }
  /* Liquid errors, wherever they are in the markup. */
  const liquid = [...new Set((de.outerHTML.match(/Liquid (?:syntax )?error[^<"]{0,140}/gi) || []).map((s) => s.trim()))].slice(0, 4)
  /* Text the visitor cannot see: its colour is its background's, or it sits at no opacity. */
  const parse = (c) => {
    let m = /^rgba?\(([^)]+)\)$/.exec(c)
    if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
    m = /^color\(srgb ([^)]+)\)$/.exec(c)
    if (m) { const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1] }
    return null
  }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1] }
  const docRect = (r) => ({ l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY })
  const hits = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
  const media = []
  for (const n of document.body.querySelectorAll("*")) {
    const tag = n.localName
    const isMedia = tag === "img" || tag === "video" || tag === "canvas" || tag === "iframe" || tag === "picture" || (tag === "svg" && n.getBoundingClientRect().width > 40)
    if (!isMedia) { const cs = getComputedStyle(n); if (cs.backgroundImage === "none" && cs.maskImage === "none") continue }
    const r = n.getBoundingClientRect()
    if (r.width * r.height > 16) media.push(docRect(r))
  }
  const bgOf = (n) => {
    const layers = []
    for (let p = n; p; p = p.parentElement) { const c = parse(getComputedStyle(p).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break } }
    let bg = [255, 255, 255, 1]
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg)
    return bg
  }
  const opacityOf = (n) => { let o = 1, fixed = false; for (let p = n; p; p = p.parentElement) { const cs = getComputedStyle(p); o *= +cs.opacity; if (cs.position === "fixed") fixed = true } return { o, fixed } }
  const shownWithin = (n, r) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX !== "visible" || cs.overflowY !== "visible" || cs.clipPath !== "none") { const q = p.getBoundingClientRect(); if (!(r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1)) return false } } return true }
  const invisible = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let checked = 0
  for (let t = walker.nextNode(); t && checked < 2500; t = walker.nextNode()) {
    const text = t.nodeValue.trim()
    if (text.length < 2) continue
    const el = t.parentElement
    if (!el || el.closest("script, style, noscript, template, title, select, option, [aria-hidden=true], .visually-hidden, .sr-only, [inert], dialog:not([open]), [data-dim]")) continue
    const range = document.createRange(); range.selectNodeContents(t)
    const rects = [...range.getClientRects()].filter((r) => r.width > 2 && r.height > 4)
    if (!rects.length) continue
    const r = rects[0]
    if (r.left < 0 || r.right > innerWidth) continue
    const cs = getComputedStyle(el)
    if (cs.visibility !== "visible" || cs.textShadow !== "none" || parseFloat(cs.webkitTextStrokeWidth) > 0 || /text/.test(cs.webkitBackgroundClip || cs.backgroundClip || "")) continue
    if (!shownWithin(el, r)) continue
    checked++
    const { o, fixed } = opacityOf(el)
    const color = parse(cs.webkitTextFillColor) || parse(cs.color)
    if (!color) continue
    const alpha = color[3] * o
    if (alpha < 0.12) { if (!fixed && el.closest("main")) invisible.push({ why: "no opacity", text: text.slice(0, 40), at: where(el), o: Math.round(o * 100) / 100, y: Math.round(r.top + scrollY) }); continue }
    const d = docRect(r)
    if (media.some((m) => hits(m, d))) continue
    const bg = bgOf(el)
    const c = ratio(over([color[0], color[1], color[2], alpha], bg), bg)
    if (c < 1.5) invisible.push({ why: "same colour", text: text.slice(0, 40), at: where(el), ratio: Math.round(c * 100) / 100, color: cs.color, bg: `rgb(${bg.slice(0, 3).map(Math.round).join(",")})`, y: Math.round(r.top + scrollY), x: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2 + scrollY) })
  }
  /* Sections with nothing in them: no text, no picture, no control, yet taking room. */
  const empty = []
  for (const s of document.querySelectorAll("main .shopify-section, .shopify-section-group-footer-group > .shopify-section, .shopify-section-group-header-group > .shopify-section")) {
    const r = s.getBoundingClientRect()
    /* textContent: a section kept off screen (content-visibility) has no innerText yet. */
    if (r.height < 40 || (s.textContent || "").trim()) continue
    if (s.querySelector("img, video, iframe, canvas, svg, input, button, select, textarea, picture, model-viewer, a[href][aria-label], [role=img][aria-label]")) continue
    if ([...s.querySelectorAll("*")].slice(0, 300).some((n) => getComputedStyle(n).backgroundImage !== "none")) continue
    empty.push(`${s.id.replace("shopify-section-", "")} ${Math.round(r.height)}px`)
  }
  /* Custom elements never defined: their code never ran. */
  const dead = [...new Set([...document.querySelectorAll(":not(:defined)")].map((e) => e.localName).filter((n) => n.includes("-") && defined.includes(n)))].slice(0, 6)
  /* Every same-origin link, by where it is. */
  const links = []
  for (const a of document.querySelectorAll("a[href]")) {
    const h = a.getAttribute("href") || ""
    let u
    try { u = new URL(a.href, location.href) } catch { continue }
    if (u.origin !== location.origin || /^(mailto|tel|javascript):/i.test(h)) continue
    const place = a.closest("header, .shopify-section-group-header-group, [class*=menu-drawer], [class*=mobile-nav], nav") ? "header" : a.closest("footer, .shopify-section-group-footer-group") ? "footer" : "page"
    links.push([place, u.pathname + u.search])
  }
  const shifts = (phase) => R.shifts.filter((s) => s.phase === phase)
  const sum = (l) => Math.round(l.reduce((a, s) => a + s.v, 0) * 1000) / 1000
  return {
    path: location.pathname + location.search,
    title: document.title,
    overflow: de.scrollWidth > innerWidth + 1 ? { width: de.scrollWidth, wide } : null,
    liquid, invisible: invisible.slice(0, 8), empty, dead,
    clsLoad: sum(shifts("load")), clsLoadSrc: shifts("load").filter((s) => s.v > 0.01).slice(0, 3).map((s) => s.src.join("+")),
    clsScroll: sum(shifts("scroll")), clsScrollSrc: shifts("scroll").filter((s) => s.v > 0.01).slice(0, 3).map((s) => s.src.join("+")),
    links: [...new Map(links.map((l) => [l.join(" "), l])).values()],
    words: (document.querySelector("main")?.innerText || "").trim().length,
  }
}

/* Pictures whose box comes from the file: given a 1x1 stand in, their box changes. Each is put back. */
const UNSIZED = async () => {
  const out = []
  /* A picture drawn out of its own shape: object-fit fill (the default) and a box of another ratio. */
  const stretched = []
  for (const img of document.querySelectorAll("img")) {
    const r = img.getBoundingClientRect()
    if (r.width < 24 || r.height < 24 || !img.complete || !img.naturalWidth || img.closest("[aria-hidden=true]")) continue
    if (getComputedStyle(img).objectFit !== "fill" || /^data:|\.svg/.test(img.currentSrc || img.src)) continue
    const drawn = r.width / r.height, own = img.naturalWidth / img.naturalHeight
    if (Math.abs(drawn / own - 1) > 0.08) stretched.push(`${(img.getAttribute("src") || "").split("/").pop().slice(0, 50)} ${Math.round(r.width)}x${Math.round(r.height)} of ${img.naturalWidth}x${img.naturalHeight} (attrs ${img.getAttribute("width")}x${img.getAttribute("height")}) in ${(img.closest("[id^=shopify-section-]")?.id ?? "?").replace("shopify-section-", "")}`)
  }
  if (stretched.length) out.push("STRETCHED " + stretched.slice(0, 3).join(" | "))
  const GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
  const imgs = [...document.querySelectorAll("img")].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 20 && r.height > 20 && !(i.getAttribute("width") && i.getAttribute("height")) && !i.closest("[aria-hidden=true], dialog, [class*=drawer]") })
  for (const img of imgs.slice(0, 40)) {
    const before = img.getBoundingClientRect()
    const src = img.getAttribute("src"), srcset = img.getAttribute("srcset"), sizes = img.getAttribute("sizes")
    const sources = [...(img.parentElement?.localName === "picture" ? img.parentElement.querySelectorAll("source") : [])].map((s) => [s, s.getAttribute("srcset")])
    for (const [s] of sources) s.setAttribute("srcset", GIF)
    if (srcset !== null) img.removeAttribute("srcset")
    img.setAttribute("src", GIF)
    await new Promise((r) => (img.complete ? r() : img.addEventListener("load", r, { once: true })))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const after = img.getBoundingClientRect()
    if (Math.abs(after.height - before.height) > 4 || Math.abs(after.width - before.width) > 4) out.push(`${(src || "").split("/").pop().slice(0, 50)} ${Math.round(before.width)}x${Math.round(before.height)} -> ${Math.round(after.width)}x${Math.round(after.height)} in ${(img.closest("[id^=shopify-section-]")?.id ?? "?").replace("shopify-section-", "")}`)
    if (src !== null) img.setAttribute("src", src)
    if (srcset !== null) img.setAttribute("srcset", srcset)
    if (sizes !== null) img.setAttribute("sizes", sizes)
    for (const [s, v] of sources) s.setAttribute("srcset", v)
  }
  return out
}

/* A candidate for invisible text, looked at where it is: what is really drawn under it at that point. */
const UNDER = async (x, cy, text) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const parse = (c) => { const m = /^rgba?\(([^)]+)\)$/.exec(c); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
  let el = null
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let t = w.nextNode(); t; t = w.nextNode()) if (t.nodeValue.trim().startsWith(text) && t.parentElement) { el = t.parentElement; break }
  for (let i = 0; i < 4; i++) {
    if (el) el.scrollIntoView({ block: "center", behavior: "instant" })
    else scrollTo({ top: Math.max(0, cy - innerHeight / 2), behavior: "instant" })
    await wait(400)
  }
  const box = el ? el.getBoundingClientRect() : null
  const px = box ? box.left + box.width / 2 : x
  const py = box ? box.top + box.height / 2 : cy - scrollY
  const stack = document.elementsFromPoint(px, py)
  const color = el ? getComputedStyle(el).color : null
  for (const n of stack) {
    const cs = getComputedStyle(n)
    if (/^(img|video|canvas|iframe|picture|svg)$/.test(n.localName) || cs.backgroundImage !== "none") return { media: n.localName }
    const c = parse(cs.backgroundColor)
    if (c && c[3] > 0.5) return { bg: cs.backgroundColor, color, by: n.localName + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/)[0] : "") }
  }
  return { bg: null }
}

/* The page scrolled top to bottom and back, slowly, as a visitor reads: reveals run, pictures arrive. Returns where the page's first part sat and the header box at each stop. */
const SCROLL = async () => {
  const R = window.__r85
  R.phase = "scroll"
  const first = document.querySelector("main > *:not(script):not(style), main")
  const header = document.querySelector(".shopify-section-group-header-group, header")
  const marks = []
  const mark = () => { const r = first?.getBoundingClientRect(); const h = header?.getBoundingClientRect(); marks.push({ y: Math.round(scrollY), top: r ? Math.round(r.top + scrollY) : null, header: h ? [Math.round(h.top), Math.round(h.height)] : null }) }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  mark()
  const max = Math.min(document.documentElement.scrollHeight - innerHeight, innerHeight * 14)
  for (let y = 120; y < max; y += Math.round(innerHeight * 0.7)) { scrollTo({ top: y, behavior: "instant" }); await wait(140); mark() }
  scrollTo({ top: max, behavior: "instant" }); await wait(1200)
  scrollTo({ top: 0, behavior: "instant" }); await wait(500)
  mark()
  R.phase = "after"
  return marks
}

const DRAWER = "cart-notification#minicart_wrapper, cart-drawer, #CartDrawer, cart-notification, .cart-drawer, [id*='cart-drawer' i], [class*='cart-drawer'], [data-cart-drawer], .drawer--cart, [id*='mini-cart' i], [class*='mini-cart'], [class*='minicart']"
const DRAWER_OPEN = () => document.documentElement.classList.contains("open-drawer") || document.documentElement.classList.contains("open-minicart") || !!document.querySelector("cart-drawer[open], cart-drawer.active, cart-notification.active")

/* The contrast of two computed colours, in node. */
function contrast(a, b) {
  const parse = (c) => { const m = /^rgba?\(([^)]+)\)$/.exec(c); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
  const x = parse(a), y = parse(b)
  if (!x || !y) return null
  const lum = ([r, g, bl]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl) }
  const top = [x[0] * x[3] + y[0] * (1 - x[3]), x[1] * x[3] + y[1] * (1 - x[3]), x[2] * x[3] + y[2] * (1 - x[3])]
  const l1 = lum(top), l2 = lum(y)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

async function visible(page, selector, opts = {}) {
  /* A list is tried in its order: the first selector with a visible match wins. */
  if (Array.isArray(selector)) { for (const s of selector) { const h = await visible(page, s, opts); if (h) return h } return null }
  const all = await page.$$(selector).catch(() => [])
  for (const h of all) {
    const ok = await h.evaluate((n, near) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 2 && r.height > 2 && r.right > 0 && r.left < innerWidth && (!near || (r.bottom > 0 && r.top < innerHeight)) && cs.visibility !== "hidden" && +cs.opacity > 0.1 && cs.pointerEvents !== "none" && !n.closest("[hidden], [aria-hidden='true'], [inert]") }, !!opts.onScreen).catch(() => false)
    if (ok) return h
  }
  return null
}

/* A timed popup over the page (a newsletter, a coupon, an age check) is closed the way a visitor closes it. */
async function dismiss(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll("[id*=popup i], [class*=popup], [class*=newsletter-modal], [class*=cookie], [class*=age-verif], dialog[open], [role=dialog]")].filter((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return r.width > 150 && r.height > 100 && cs.visibility !== "hidden" && +cs.opacity > 0.5 && cs.display !== "none" && !b.closest("#minicart_wrapper, cart-drawer, [class*=menu-drawer], [class*=search]") })
    let n = 0
    for (const b of boxes) { const c = [...b.querySelectorAll("[class*=close], [aria-label*=lose], [data-close], button[name=close]")].find((e) => e.getClientRects().length); if (c) { c.click(); n++ } }
    return n
  }).catch(() => 0)
}

/* A press as a hand makes it, once the target stopped moving. Returns false when something else is on top of it. */
async function press(tab, h) {
  await h.evaluate((n) => n.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })).catch(() => {})
  let box = null
  for (let i = 0; i < 12; i++) {
    await sleep(120)
    const now = await h.boundingBox().catch(() => null)
    if (!now) break
    const still = box && Math.abs(now.x - box.x) < 0.5 && Math.abs(now.y - box.y) < 0.5
    box = now
    if (still) break
  }
  if (!box) { await h.evaluate((n) => n.click()).catch(() => {}); return true }
  const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 20)
  const top = await h.evaluate((n, x, y) => { const t = document.elementFromPoint(x, y); return !t || n.contains(t) || t.contains(n) ? null : t.localName + "." + String(t.className).trim().split(/\s+/)[0] }, x, y).catch(() => null)
  if (top) { if (await dismiss(tab.page)) await sleep(600) }
  if (tab.phone) await tab.page.touchscreen.tap(x, y)
  else await tab.page.mouse.click(x, y)
  return true
}

/* What a press changed: the page's markup, a request, the address. */
async function effect(tab, act, ms = 1200) {
  const { page } = tab
  const m0 = await page.evaluate(() => window.__r85?.mutations ?? 0).catch(() => 0)
  const r0 = tab.requests.length
  const u0 = page.url()
  await act()
  await sleep(ms)
  const m1 = await page.evaluate(() => window.__r85?.mutations ?? 0).catch(() => -1)
  return { changed: m1 !== m0 || page.url() !== u0 || tab.requests.length > r0, url: page.url(), requests: tab.requests.slice(r0), moved: page.url() !== u0 }
}

async function settle(page, ms = 1200) {
  for (let i = 0; i < 200; i++) { if (await page.evaluate(() => document.readyState === "complete" && !!window.__r85).catch(() => false)) break; await sleep(50) }
  await sleep(ms)
}

async function runWidth(browser, base, built, width, carts, posted, defined) {
  const phone = width < 700
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(phone ? { width, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width, height: 860 })
  page.setDefaultNavigationTimeout(90000)
  page.setDefaultTimeout(20000)
  await page.evaluateOnNewDocument("window.__name = (f) => f")
  await page.evaluateOnNewDocument(RECORDER)
  const sid = Math.random().toString(36).slice(2)
  const host = new URL(base).hostname
  await page.setCookie({ name: "__sid", value: sid, domain: host, path: "/" })
  const tab = { page, phone, defined, label: "home", requests: [], findings: [], notes: [], links: [] }
  const find = (kind, detail) => tab.findings.push({ width, page: tab.label, kind, detail: typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 400) })
  page.on("pageerror", (e) => find("uncaught error", String(e.message ?? e).slice(0, 220)))
  page.on("console", (m) => { if (m.type() === "error") { const t = m.text(); if (!/Failed to load resource/.test(t)) find("console error", `${t.slice(0, 200)} ${m.location()?.url ? "@" + m.location().url.replace(base, "").slice(0, 60) : ""}`) } })
  page.on("request", (r) => { if (r.url().startsWith(base) && /fetch|xhr|document/.test(r.resourceType())) tab.requests.push(`${r.method()} ${r.url().slice(base.length).slice(0, 100)}`) })
  page.on("response", (r) => {
    const s = r.status(), u = r.url()
    if (s < 400 || !u.startsWith(base) || /\/favicon\.ico$/.test(u)) return
    const path = u.slice(base.length)
    /* The 404 page is meant to answer 404. */
    if (s === 404 && tab.label === "404" && r.request().resourceType() === "document") return
    find("failed request", `${s} ${r.request().method()} ${path.slice(0, 120)}`)
  })
  page.on("requestfailed", (r) => { const f = r.failure()?.errorText ?? ""; if (!/ERR_ABORTED/.test(f) && r.url().startsWith(base)) find("failed request", `${f} ${r.url().slice(base.length, base.length + 120)}`) })

  /* Open a page, scroll it, read it. */
  const visit = async (label, path, opts = {}) => {
    tab.label = label
    let status = 0
    try {
      const res = await page.goto(base + path, { waitUntil: "load" })
      status = res?.status() ?? 0
    } catch (e) { find("page did not open", `${path} ${String(e.message ?? e).slice(0, 120)}`); return null }
    await settle(page, 1500)
    /* A page the browser had already prerendered is shown without the scripts set for each new document: the recorder goes in now (its observer is buffered, so the load's shifts still count). */
    if (!(await page.evaluate(() => !!window.__r85).catch(() => true))) { await page.evaluate(RECORDER).catch(() => {}); if (!tab.notes.includes("a page came prerendered")) tab.notes.push("a page came prerendered") }
    if (!opts.keepPopups) await dismiss(page)
    if (status >= 400 && label !== "404") find("page answers an error", `${status} ${path}`)
    if (label === "404" && status !== 404) find("404 page status", `${status} for ${path}`)
    const marks = await page.evaluate(SCROLL).catch(() => [])
    const r = await page.evaluate(READ, tab.defined).catch((e) => ({ error: String(e).slice(0, 200) }))
    if (r.error) { find("page could not be read", r.error); return null }
    /* Each candidate for invisible text, checked at its point. */
    const unseen = []
    for (const c of r.invisible) {
      if (c.why !== "same colour") {
        /* Looked at again where it is, after the time a reader gives it: a reveal still running under load is not a page that never shows it. */
        const still = await page.evaluate(async (y, text) => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms))
          const found = []
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
          for (let t = w.nextNode(); t && found.length < 4; t = w.nextNode()) if (t.nodeValue.trim().startsWith(text) && t.parentElement) found.push(t.parentElement)
          if (!found.length) { scrollTo({ top: Math.max(0, y - innerHeight / 2), behavior: "instant" }); await wait(1800); return false }
          for (const el of found) {
            for (let i = 0; i < 3; i++) { el.scrollIntoView({ block: "center", behavior: "instant" }); await wait(400) }
            await wait(1400)
            let o = 1
            for (let p = el; p; p = p.parentElement) o *= +getComputedStyle(p).opacity
            if (o < 0.12) return true
          }
          return false
        }, c.y, c.text).catch(() => true)
        if (still) unseen.push(c)
        continue
      }
      const u = await page.evaluate(UNDER, c.x, c.cy, c.text).catch(() => null)
      if (!u || u.media) continue
      /* What is really under it, where that is not what its own boxes said. */
      if (u.bg) { const real = contrast(u.color || c.color, u.bg); if (real === null || real >= 1.5) continue; c.bg = u.bg; c.ratio = Math.round(real * 100) / 100 }
      unseen.push(c)
    }
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })).catch(() => {})
    const unsized = await page.evaluate(UNSIZED).catch(() => [])
    if (r.liquid.length) find("Liquid error", r.liquid.join(" | "))
    if (r.overflow) find("wider than the window", `${r.overflow.width}px ${r.overflow.wide.join(", ")}`)
    if (r.clsLoad >= 0.05) find("layout shift after load", `${r.clsLoad} ${r.clsLoadSrc.join(" ")}`)
    if (r.clsScroll >= 0.1) find("layout shift while scrolling", `${r.clsScroll} ${r.clsScrollSrc.join(" ")}`)
    for (const c of unseen) find(c.why === "no opacity" ? "text left at no opacity" : "text in its background's colour", c)
    if (r.empty.length) find("empty section", r.empty.join(", "))
    if (r.dead.length) find("custom element never defined", r.dead.join(" "))
    const bent = unsized.filter((u) => u.startsWith("STRETCHED "))
    const waits = unsized.filter((u) => !u.startsWith("STRETCHED "))
    if (bent.length) find("picture drawn out of its shape", bent[0].slice(10))
    if (waits.length) find("picture box waits for the file", waits.slice(0, 3).join(" | ") + (waits.length > 3 ? ` (+${waits.length - 3})` : ""))
    if (r.words < 20 && label !== "cart") find("page nearly empty", `${r.words} characters in main`)
    if (label !== "404") tab.links.push(...r.links)
    /* The header's place: the page's first part must not move as the header sticks. */
    const tops = marks.filter((m) => m.top !== null).map((m) => m.top)
    if (tops.length > 2 && Math.max(...tops) - Math.min(...tops) > 2) find("page jumps as the header sticks", { tops: [...new Set(tops)].slice(0, 6), header: marks.slice(0, 4).map((m) => m.header) })
    await page.evaluate(() => { if (window.__r85) window.__r85.mutations = 0 }).catch(() => {})
    return r
  }

  const products = built.site.products
  const kinds = [...new Map(products.filter((p) => p.settings.available !== false).map((p) => [String(p.settings.kind ?? "physical"), p])).values()]
  const word = (products[0]?.settings.title ?? "shop").split(/\s+/).find((w) => w.length > 2) ?? "shop"

  try {
    /* HOME */
    await visit("home", "/")
    /* The phone's menu: opens, shows links, closes. */
    if (phone) {
      tab.label = "home: phone menu"
      const toggle = await visible(page, "header-drawer summary, .header__icon--menu, .nav-toggle, [data-action='toggle-nav'], header [aria-label*='menu' i], .shopify-section-group-header-group [aria-controls*='menu' i], .shopify-section-group-header-group button[class*='menu' i], .shopify-section-group-header-group summary[class*='menu' i], .shopify-section-group-header-group [class*='hamburger' i], .shopify-section-group-header-group [class*='burger' i], button[aria-expanded][aria-controls*='menu' i]", { onScreen: true })
      const shownLinks = () => page.evaluate(() => [...document.querySelectorAll("a[href]")].filter((a) => { const r = a.getBoundingClientRect(); const cs = getComputedStyle(a); return r.width > 4 && r.height > 4 && r.top >= 0 && r.top < innerHeight && r.left >= 0 && r.right <= innerWidth && cs.visibility === "visible" && +cs.opacity > 0.3 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("a") === a }).map((a) => a.getAttribute("href")).join("|"))
      if (!toggle) {
        const navLinks = await page.evaluate(() => document.querySelectorAll(".shopify-section-group-header-group nav a[href], header nav a[href]").length)
        if (navLinks > 2) find("phone menu: no button to open it", `${navLinks} menu links in the header`)
      } else {
        const before = await shownLinks()
        const e = await effect(tab, () => press(tab, toggle), 900)
        const after = await shownLinks()
        if (!e.changed) find("phone menu button does nothing", "")
        else if (after === before) find("phone menu opens with no new links on screen", { before: before.split("|").length })
        else {
          /* Its close: a close button inside, else the toggle again, else Escape. */
          const close = await visible(page, "[class*=menu-drawer] [class*=close], [class*=mobile-nav] [class*=close], [class*=drawer] [aria-label*='close' i], header-drawer [class*=close], nav [aria-label*='close' i]", { onScreen: true })
          if (close) await press(tab, close)
          else await page.keyboard.press("Escape")
          await sleep(900)
          let now = await shownLinks()
          if (now !== before) { const again = await visible(page, "header-drawer summary, .header__icon--menu, .nav-toggle, header [aria-label*='menu' i], .shopify-section-group-header-group [aria-controls*='menu' i]", { onScreen: true }); if (again) { await press(tab, again); await sleep(900); now = await shownLinks() } }
          if (now !== before) find("phone menu does not close", { by: close ? "its close button" : "Escape, then its button" })
          tab.notes.push("phone menu ok")
        }
      }
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }))
      await sleep(300)
    }
    /* Search: opens, takes a word, Enter, results. */
    tab.label = "home: search"
    const openSearch = await visible(page, ["details-modal.header__search summary, .header__search summary", ".shopify-section-group-header-group [aria-label='Search' i], header [aria-label='Search' i]", ".shopify-section-group-header-group [aria-label*='search' i]:not([href*='view=']), header [aria-label*='search' i]:not([href*='view='])", ".shopify-section-group-header-group a[href^='/search']:not([href*='view=']), header a[href^='/search']:not([href*='view='])", ".shopify-section-group-header-group [class*=search-toggle]"], { onScreen: true })
    let searched = false
    if (openSearch) {
      const e = await effect(tab, () => press(tab, openSearch), 900)
      if (e.moved) await settle(page, 800)
      if (!e.changed) find("search button does nothing", "")
      else {
        const input = await visible(page, ["form[action*='/search'] input[name='q']", "form[action*='/search'] input[type='search']"])
        if (!input) find("search opens with no field to type in", "")
        else {
          await input.focus().catch(() => {})
          await input.click({ clickCount: 3 }).catch(() => {})
          await input.type(word, { delay: 30 })
          await sleep(700)
          const nav = page.waitForNavigation({ waitUntil: "load", timeout: 15000 }).catch(() => null)
          await page.keyboard.press("Enter")
          await nav
          await settle(page, 1000)
          const at = new URL(page.url())
          if (at.pathname !== "/search" || at.searchParams.get("q") !== word) find("search Enter does not reach the results", { landed: at.pathname + at.search })
          else searched = true
        }
      }
    } else tab.notes.push("no search in the header")
    /* SEARCH RESULTS */
    const search = await visit("search", `/search?q=${encodeURIComponent(word)}`)
    if (search) {
      const n = await page.evaluate(() => new Set([...document.querySelectorAll("main a[href*='/products/']")].map((a) => new URL(a.href).pathname)).size)
      if (!n) find("search finds nothing for a product's own word", word)
    }
    void searched

    /* COLLECTION, with its card buttons. */
    await visit("collection", "/collections/all")
    {
      const n = await page.evaluate(() => new Set([...document.querySelectorAll("main a[href*='/products/']")].map((a) => new URL(a.href).pathname)).size)
      if (!n && products.length) find("collection shows no products", "")
      for (const [what, sel] of [["quick view", "main [class*=quick-view i]:is(button, a, [role=button]), main [class*=quickview i]:is(button, a, [role=button]), main [data-quick-view], main button[aria-label*='quick' i]"], ["wishlist", "main [class*=wishlist i]:is(button, a, [role=button]), main button[aria-label*='wishlist' i], main [data-wishlist]"], ["card add to cart", "main .card [name=add]:not([disabled]), main .product-card [name=add]:not([disabled]), main [class*=quick-add] button:not([disabled])"]]) {
        tab.label = `collection: ${what}`
        const b = await visible(page, sel)
        if (!b) continue
        await page.evaluate(() => { const R = window.__r85; R.phase = "press" })
        const e = await effect(tab, () => press(tab, b), 1500)
        if (!e.changed) find(`${what} does nothing`, await b.evaluate((n) => n.outerHTML.slice(0, 160)).catch(() => ""))
        else tab.notes.push(`${what} ok`)
        if (e.moved) { await page.goBack().catch(() => {}); await settle(page, 600) }
        await page.keyboard.press("Escape").catch(() => {})
        await sleep(500)
        if (await page.evaluate(DRAWER_OPEN)) { const c = await visible(page, "#minicart_wrapper .close-cart-button, cart-drawer [aria-label*='close' i], [class*=drawer] [class*=close]", { onScreen: true }); if (c) await press(tab, c); await sleep(600) }
      }
    }

    /* PRODUCTS, one of each kind. */
    let added = false
    for (const [i, p] of kinds.entries()) {
      const label = `product (${p.settings.kind ?? "physical"})`
      const r = await visit(label, String(p.settings.url))
      if (!r) continue
      /* A variant: another value, the page follows. */
      tab.label = `${label}: variant`
      const opt = await visible(page, "main variant-radios input[type=radio]:not(:checked):not([disabled]) + label, main variant-selects input[type=radio]:not(:checked):not([disabled]) + label, main fieldset input[type=radio]:not(:checked):not([disabled]) + label, main [data-option-value]:not(.active):not(.selected):not([disabled])")
      if (opt) {
        const e = await effect(tab, () => press(tab, opt), 1200)
        if (!e.changed) find("variant picker does nothing", await opt.evaluate((n) => n.outerHTML.slice(0, 140)))
      } else {
        const sel = await visible(page, "main variant-selects select, main select[name^='options'], main select[name='id']")
        if (sel) {
          const e = await effect(tab, () => sel.evaluate((s) => { const o = [...s.options].find((x) => !x.selected && !x.disabled); if (o) { s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })) } }), 1200)
          if (!e.changed) find("variant select does nothing", "")
        }
      }
      /* The quantity +. */
      tab.label = `${label}: quantity`
      const plus = await visible(page, "main form[action*='/cart/add'] button[name=plus], main quantity-input button[name=plus], main .product-form__quantity button[name=plus], main .quantity__button[name=plus], main product-info button[name=plus]")
      if (plus) {
        const input = await page.$("main form[action*='/cart/add'] input[name=quantity], main quantity-input input, main input[name=quantity]")
        const q0 = input ? Number(await input.evaluate((n) => n.value)) : NaN
        await press(tab, plus)
        await sleep(500)
        const q1 = input ? Number(await input.evaluate((n) => n.value)) : NaN
        if (!(q1 > q0)) find("quantity + does nothing", { before: q0, after: q1 })
        else {
          const minus = await visible(page, "main button[name=minus]")
          if (minus) { await press(tab, minus); await sleep(400); const q2 = Number(await input.evaluate((n) => n.value)); if (q2 !== q0) find("quantity - does not go back", { q0, q1, q2 }) }
        }
      }
      /* Add to cart. */
      tab.label = `${label}: add to cart`
      const add = await visible(page, ["main form[action*='/cart/add'] [name='add']:not([disabled])", "main button[name='add']:not([disabled])", "main form[action*='/cart/add'] button[type='submit']:not([disabled])"])
      if (!add) {
        if (p.settings.available !== false) find("no Add to cart on a product for sale", await page.evaluate(() => [...document.querySelectorAll("main button, main a.button, main a[class*=btn]")].map((b) => (b.textContent || "").trim().slice(0, 30)).filter(Boolean).slice(0, 5).join(" / ")))
        continue
      }
      await page.evaluate(() => { window.__r85.phase = "press" })
      const before = (carts.get(sid) ?? []).reduce((n, l) => n + (Number(l.q) || 0), 0)
      const e = await effect(tab, () => press(tab, add), 2500)
      if (e.moved) await settle(page, 800)
      const after = (carts.get(sid) ?? []).reduce((n, l) => n + (Number(l.q) || 0), 0)
      const toCheckout = e.requests.some((x) => /\/checkout|\/cart\/[^a]/.test(x)) || /\/checkout/.test(e.url)
      if (after <= before && !toCheckout) { find("Add to cart does not add", { requests: e.requests.slice(0, 4), url: e.url.replace(base, ""), text: await add.evaluate((n) => (n.textContent || "").trim().slice(0, 40)).catch(() => "?") }); continue }
      added = added || after > before
      if (toCheckout) tab.notes.push("buy goes straight to checkout")
      /* The drawer, if it opened: + changes the cart, close closes it. */
      if (!e.moved && after > before && await page.evaluate(DRAWER_OPEN)) {
        tab.label = `${label}: drawer`
        const dplus = await visible(page, ["#minicart_wrapper .minicart-body button[name=plus]:not([disabled])", "cart-drawer .cart-item button[name=plus]:not([disabled])", "[class*=drawer] .cart-item button[name=plus]:not([disabled]), [class*=minicart] .cart-item button[name=plus]:not([disabled])"], { onScreen: true })
        if (dplus && i === 0) {
          const n0 = (carts.get(sid) ?? []).reduce((n, l) => n + (Number(l.q) || 0), 0)
          await press(tab, dplus)
          await sleep(1800)
          const n1 = (carts.get(sid) ?? []).reduce((n, l) => n + (Number(l.q) || 0), 0)
          if (n1 <= n0) find("drawer quantity + does not change the cart", { n0, n1 })
          const shown = await page.evaluate(() => document.querySelector("#minicart_wrapper .cart-item input.quantity-input, cart-drawer input[name=updates\\[\\]], [class*=drawer] .cart-item input")?.value ?? null)
          if (n1 > n0 && shown !== null && Number(shown) < 2) find("drawer + changes the cart but not the number shown", { shown, n1 })
        } else if (!dplus && i === 0) tab.notes.push("drawer has no +")
        const close = await visible(page, ["#minicart_wrapper .close-cart-button", "cart-drawer [aria-label*='close' i], cart-drawer .drawer__close", "[class*=cart-drawer] [class*=close]:is(button, a, [role=button]), [class*=minicart] [class*=close]:is(button, a, [role=button])"], { onScreen: true })
        if (!close) find("drawer has no close on screen", "")
        else {
          await press(tab, close)
          /* The owner's drawer closes the recommendations beside it first (500ms), then slides (550ms). */
          for (let k = 0; k < 25 && await page.evaluate(DRAWER_OPEN); k++) await sleep(100)
          if (await page.evaluate(DRAWER_OPEN)) find("drawer close button does not close it", { pressed: await close.evaluate((n) => n.outerHTML.slice(0, 120)).catch(() => "?"), html: await page.evaluate(() => document.documentElement.className) })
        }
      } else if (!e.moved && after > before && i === 0) {
        const count = await page.evaluate(() => [...document.querySelectorAll(".cart-count-bubble, [data-cart-count], .cart-count, [data-storelib-cart-count]")].map((n) => (n.textContent || "").trim()).filter(Boolean).join("|"))
        if (!/[1-9]/.test(count)) find("added, but nothing on the page says so", { count })
      }
      if (e.moved && /\/cart(\?|$)/.test(new URL(e.url).pathname)) tab.notes.push("add goes to the cart page")
    }

    /* CART, from the address: +, Checkout, then Back and Forward. */
    if (!added && products.length && !tab.notes.includes("buy goes straight to checkout")) find("nothing could be added on any product", "")
    const cart = await visit("cart", "/cart")
    if (cart && added) {
      const lines = await page.evaluate(() => document.querySelectorAll("main .cart-item, main tr.cart-item, main [id^=CartItem], main [class*=cart-item]").length)
      if (!lines) find("cart page shows no line for a full cart", "")
      tab.label = "cart: quantity"
      /* A + turned off (a download is one copy) is not pressed: it says so itself. */
      const cplus = await visible(page, "main button[name=plus]:not([disabled])")
      if (cplus) {
        const n0 = (carts.get(sid) ?? []).reduce((n, l) => n + (Number(l.q) || 0), 0)
        await press(tab, cplus)
        await sleep(1800)
        const n1 = (carts.get(sid) ?? []).reduce((n, l) => n + (Number(l.q) || 0), 0)
        if (n1 <= n0) find("cart page + does not change the cart", { n0, n1 })
      }
      tab.label = "cart: checkout"
      const go = await visible(page, "main [name=checkout]:not([disabled]), main a[href*='/checkout'], main button[class*=checkout]")
      if (!go) find("no Checkout on the cart page", "")
      else {
        posted.length = 0
        const nav = page.waitForNavigation({ waitUntil: "load", timeout: 15000 }).catch(() => null)
        await press(tab, go)
        await nav
        await sleep(600)
        const at = new URL(page.url())
        if (at.pathname !== "/checkout" || !at.searchParams.get("items")) find("Checkout does not reach the checkout with the lines", { landed: at.pathname + at.search.slice(0, 60), posted: posted.slice(0, 3) })
        else {
          tab.label = "back from checkout"
          await page.goBack({ waitUntil: "load" }).catch(() => {})
          await settle(page, 1000)
          const back = await page.evaluate(() => ({ path: location.pathname, words: (document.querySelector("main")?.innerText || "").trim().length }))
          if (back.path !== "/cart" || back.words < 10) find("Back from checkout is not the cart", back)
          tab.label = "forward to checkout"
          await page.goForward({ waitUntil: "load" }).catch(() => {})
          await sleep(800)
          if (new URL(page.url()).pathname !== "/checkout") find("Forward does not return to checkout", page.url().replace(base, ""))
        }
      }
    }

    /* ARTICLE, 404, LOGIN */
    if (built.site.blog?.cards?.[0]) await visit("article", built.site.blog.cards[0].path)
    await visit("404", "/no-such/address")
    const login = await visit("login", "/account/login")
    if (login) {
      const form = await page.evaluate(() => !!document.querySelector("main form input[type=email], main form input[name*=email]"))
      if (!form) find("login page has no email field", "")
    }
  } catch (e) {
    find("journey stopped", String(e.stack ?? e).slice(0, 300))
  } finally {
    await ctx.close().catch(() => {})
  }
  return tab
}

/* The links of every page, asked for once each: the header's, the footer's and the menus' first. */
async function brokenLinks(base, links) {
  const seen = new Map()
  for (const [place, p] of links) if (!seen.has(p) && !/^\/(?:cdn|__|_next|api|checkout|cart\/|account\/logout)/.test(p)) seen.set(p, place)
  const bad = []
  for (const [p, place] of [...seen].slice(0, 160)) {
    const r = await fetch(base + p, { redirect: "manual", headers: { "Sec-Fetch-Dest": "document" } }).catch(() => null)
    if (!r || r.status >= 400) bad.push(`${place}: ${r ? r.status : "fail"} ${p}`)
    await r?.arrayBuffer().catch(() => {})
  }
  return bad
}

async function drawTemplate(browser, t) {
  const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
  const built = auditSite(imported, t.template, false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const carts = new Map()
  const posted = []
  /* The custom elements the theme's own code defines: one of these left undefined on a page is code that never ran. */
  const defined = [...new Set(Object.entries(imported.files).filter(([k]) => /\.(js|liquid)$/.test(k)).flatMap(([, v]) => [...String(v).matchAll(/customElements\.define\(\s*["'`]([a-z][a-z0-9]*-[a-z0-9-]*)["'`]/g)].map((m) => m[1])))]
  const sidOf = (cookie) => /(?:^|;\s*)__sid=([^;]+)/.exec(cookie)?.[1] ?? ""
  const route = (url, req, res) => {
    if (url.pathname === "/api/public/site-release") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ marker: MARKER })); return true }
    /* The website's own checkout is the app's: here it only says it was reached. */
    if (url.pathname === "/checkout" && req.method === "GET" && url.searchParams.has("items")) { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<!doctype html><title>Checkout</title><meta name=viewport content='width=device-width,initial-scale=1'><style>@view-transition{navigation:auto}</style><main><h1>Checkout</h1></main>"); return true }
    if (req.method === "GET" && /^\/(?:cart|account)(?:[/?]|$)/.test(url.pathname) && req.headers["sec-fetch-dest"] === "document") {
      ;(async () => {
        const out = await answer(built.site, { method: "GET", path: url.pathname, query: url.searchParams, body: null, cart: carts.get(sidOf(String(req.headers.cookie ?? ""))) ?? [] })
        const body = typeof out.body === "string" && /html/.test(out.type) ? asLive(withRelease(out.body), out, url) : out.body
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
        if (type.includes("json")) body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")
        else if (type.includes("form")) body = formFields([...(await new Request(url, { method: "POST", headers: { "content-type": type }, body: Buffer.concat(chunks) }).formData()).entries()])
      } catch {}
      const sid = sidOf(String(req.headers.cookie ?? ""))
      const ajax = req.headers["x-requested-with"] === "XMLHttpRequest" || type.includes("json") || String(req.headers.accept ?? "").includes("application/json")
      const ref = req.headers.referer ? new URL(req.headers.referer) : null
      const out = await answer(built.site, { method: "POST", path: url.pathname, query: url.searchParams, body, cart: carts.get(sid) ?? [], ajax, referer: ref ? ref.pathname + ref.search : undefined })
      if (out.cart) carts.set(sid, out.cart)
      posted.push({ path: url.pathname, status: out.status, to: out.headers?.Location ?? out.headers?.location ?? null })
      const n = (carts.get(sid) ?? []).reduce((a, l) => a + (Number(l.q) || 0), 0)
      res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type, "Set-Cookie": [cartHintCookie(n, false)] })
      res.end(typeof out.body === "string" ? out.body : Buffer.from(out.body))
    })().catch((e) => { res.writeHead(500); res.end(String(e)) })
    return true
  }
  const { base, server, missing } = await serve(built, join("scripts", "theme-templates", "products", t.template), { post: (h, out, url) => asLive(h, out, url), every: withRelease, route, cart: (cookie) => carts.get(sidOf(cookie)) ?? [], assetCache: "public, max-age=31536000, immutable" })
  const findings = []
  const notes = {}
  try {
    const links = []
    for (const w of WIDTHS) {
      const tab = await runWidth(browser, base, built, w, carts, posted, defined)
      findings.push(...tab.findings)
      links.push(...tab.links)
      notes[w] = [...new Set(tab.notes)]
    }
    for (const b of await brokenLinks(base, links)) findings.push({ width: "-", page: "links", kind: b.startsWith("page") ? "broken link on a page" : "broken link in header, footer or menu", detail: b })
    for (const m of [...new Set(missing)].filter((m) => !/no-such\/address|^404 \/checkout|favicon\.ico/.test(m))) findings.push({ width: "-", page: "server", kind: "server could not answer", detail: m.slice(0, 200) })
  } finally {
    server.close()
  }
  /* The same finding at both widths on the same page is one line. */
  const merged = new Map()
  for (const f of findings) { const k = `${f.page}|${f.kind}|${f.detail}`; const m = merged.get(k); if (m) m.width = `${m.width},${f.width}`; else merged.set(k, { ...f }) }
  return { findings: [...merged.values()], notes }
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const results = {}
const t0 = Date.now()
try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
    while (queue.length) {
      const t = queue.shift()
      try { results[t.slug] = await drawTemplate(browser, t) } catch (e) { results[t.slug] = { findings: [{ width: "-", page: "-", kind: "template could not be drawn", detail: String(e.stack ?? e).slice(0, 300) }], notes: {} } }
      const r = results[t.slug]
      console.log(`\n${t.slug} (${t.template}): ${r.findings.length} findings  [${Object.entries(r.notes).map(([w, n]) => `${w}: ${n.join(", ") || "-"}`).join("; ")}]`)
      for (const f of r.findings) console.log(`  @${f.width}  ${f.page.padEnd(26)} ${f.kind}: ${f.detail.slice(0, 260)}`)
    }
  }))
} finally {
  await browser.close()
}
/* The table: each kind of finding, how many templates it hits, an example. */
const byKind = new Map()
for (const [slug, r] of Object.entries(results)) for (const f of r.findings) { const e = byKind.get(f.kind) ?? { templates: new Set(), n: 0, example: "" }; e.templates.add(slug); e.n++; if (!e.example) e.example = `${slug} ${f.page}: ${f.detail.slice(0, 110)}`; byKind.set(f.kind, e) }
console.log(`\n${"kind".padEnd(44)} ${"templates".padStart(9)} ${"findings".padStart(8)}  example`)
for (const [k, e] of [...byKind].sort((a, b) => b[1].templates.size - a[1].templates.size || b[1].n - a[1].n)) console.log(`${k.padEnd(44)} ${String(e.templates.size).padStart(9)} ${String(e.n).padStart(8)}  ${e.example}`)
const total = Object.values(results).reduce((a, r) => a + r.findings.length, 0)
console.log(`\n${TEMPLATES.length} templates, ${total} findings, ${Object.values(results).filter((r) => !r.findings.length).length} clean, ${Math.round((Date.now() - t0) / 1000)}s`)
if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 1))
process.exit(total ? 1 : 0)
