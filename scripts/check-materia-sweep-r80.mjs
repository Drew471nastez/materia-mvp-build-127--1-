/**
 * ===========================================================================
 *  ROUND 80: EVERY MATERIA TEMPLATE AFTER THE ROUND 79 EXPORT, IN CHROMIUM
 * ===========================================================================
 *   npx tsx scripts/check-materia-sweep-r80.mjs
 *     TEMPLATES=merch,clothing   only these (slugs or template names; all by default)
 *     WIDTHS=390,1280            the window widths
 *     JOBS=3                     templates drawn at once
 *     OUT=<file>                 every measurement as JSON
 *
 * Each template of lib/themes/template-preview-versions.json drawn as a live
 * website draws it (as scripts/check-materia-export-r79-global.mjs does),
 * home, a product, a collection and the cart, scrolled to the end so every
 * lazy picture loads. Read in each page:
 *
 *   errors   console errors and uncaught exceptions
 *   missing  a theme file or picture that answered 404
 *   liquid   "Liquid error" in the page
 *   wide     the page wider than the window
 *   empty    a section on the page drawn 0px tall (popups, drawers and
 *            sections hidden at this width on purpose left out)
 *   broken   a picture shown on the page that did not load
 *   faint    text drawn in nearly its background's colour (white on white),
 *            where no picture or gradient is behind it
 *   from     on the collection, the cards of products whose variants cost
 *            different amounts that do not say "From"
 *   buttons  on the product, Add to cart and Buy now look at first paint as
 *            they look once the page's scripts have run: each button's
 *            colour, background and border read with the page's script
 *            files refused (what the markup, the stylesheets and the inline
 *            head scripts draw before the deferred scripts run: the first
 *            paint) and again after load (round 80: Buy now was drawn filled, then turned
 *            into the secondary look when materia-experience.js ran). The
 *            sticky bar's buttons are read but not compared: the bar is
 *            hidden at load and moved out of <main> by its script
 *
 * Prints one line per finding and exits 1 on any.
 */
import puppeteer from "puppeteer-core"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES } from "../lib/themes/marketplace-shared.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts } from "../lib/storelib-theme/compat/script-order.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const JOBS = Number(process.env.JOBS ?? 3)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))
const asLive = (html) => calmerScripts(withLcpHint(withSizedMedia(readierFirstLoad(html).html).html).html).html

/* Runs in the page once it is scrolled through. */
function read() {
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0.05 && r.width > 0 && r.height > 0 }
  const shown = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05 || e.hasAttribute("hidden") || e.closest("dialog:not([open]), details:not([open]) > :not(summary)")) return false } return true }
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const name = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "")
  const section = (el) => el.closest('[id^="shopify-section-"]')?.id.replace("shopify-section-", "") ?? "?"
  const POPUP = /popup|drawer|modal|whatsapp|cookie|newsletter-pop|spin-wheel|quick|sticky-atc|age-ver|search|cart-notification|overlay|exit|back-to-top|toast|apps|custom-liquid|recently-viewed|recommend|predictive|compare|password|scripts|mobile-nav|bottom-nav|bar-mobile|custom-colors|colors|starfield|sky/i
  const empty = []
  for (const s of document.querySelectorAll('[id^="shopify-section-"]')) {
    if (s.getBoundingClientRect().height > 0) continue
    if (POPUP.test(s.id) || POPUP.test(s.className) || !s.children.length) continue
    if (getComputedStyle(s).display === "none") continue
    if ([...s.querySelectorAll("*")].some((e) => getComputedStyle(e).position === "fixed")) continue
    empty.push(s.id.replace("shopify-section-", ""))
  }
  const broken = []
  for (const img of document.images) {
    if (!img.getAttribute("src") && !img.currentSrc) continue
    if (!shown(img) || !visible(img)) continue
    if (img.complete && img.naturalWidth === 0) broken.push({ section: section(img), src: (img.currentSrc || img.src).slice(-80) })
  }
  const faint = []
  const seen = new Set()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent.trim()
    if (text.length < 2) continue
    const el = n.parentElement
    if (!el || seen.has(el) || el.closest("script,style,noscript,template,svg,option,select,[aria-hidden=true],.visually-hidden,.sr-only")) continue
    seen.add(el)
    if (!visible(el) || !shown(el)) continue
    const cs = getComputedStyle(el)
    const fg = rgb(cs.color)
    if (!fg || fg.a < 0.3 || cs.webkitTextFillColor === "rgba(0, 0, 0, 0)" || cs.backgroundClip === "text") continue
    let bg = null, covered = false
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e)
      if (s.backgroundImage !== "none" || s.backdropFilter !== "none" && s.backdropFilter) { covered = true; break }
      /* A picture or video positioned behind the text (a hero, a banner). */
      if (e !== el && [...e.children].some((c) => c !== el && !c.contains(el) && /^(IMG|VIDEO|PICTURE|CANVAS|IFRAME)$/.test(c.tagName) || c.querySelector?.(":scope > img, :scope > picture, :scope > video") && getComputedStyle(c).position === "absolute" && !c.contains(el))) { covered = true; break }
      const c = rgb(s.backgroundColor)
      if (c && c.a > 0.5) { bg = c; break }
    }
    if (covered) continue
    if (!bg) bg = { r: 255, g: 255, b: 255, a: 1 }
    const r = ratio(fg, bg)
    if (r < 1.35) faint.push({ node: el, section: section(el), el: name(el), text: text.slice(0, 40), color: cs.color, bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`, ratio: Math.round(r * 100) / 100 })
  }
  /* A candidate counts only when what is really painted under it (elementsFromPoint, down to the first opaque fill) is that colour: a transparent header over a hero's picture is not white on white. */
  const confirmed = []
  for (const f of faint) {
    f.node.scrollIntoView({ block: "center" })
    const b = f.node.getBoundingClientRect()
    const fg = rgb(getComputedStyle(f.node).color)
    /* Three points along the words: faint only where every one is. */
    let worst = Infinity, under = ""
    for (const x of [b.left + 2, b.left + b.width / 2, b.right - 2]) {
      const stack = document.elementsFromPoint(x, b.top + b.height / 2)
      const at = stack.indexOf(f.node)
      let over = null
      for (const e of stack.slice(at < 0 ? 0 : at)) {
        const s = getComputedStyle(e)
        if (/^(IMG|VIDEO|CANVAS|IFRAME|PICTURE)$/.test(e.tagName) || s.backgroundImage !== "none") { over = "picture"; break }
        const c = rgb(s.backgroundColor)
        if (c && c.a > 0.5) { over = c; under = name(e); break }
      }
      if (over === "picture") { worst = Infinity; break }
      worst = Math.min(worst, ratio(fg, over ?? { r: 255, g: 255, b: 255 }))
    }
    if (worst < 1.35) { delete f.node; confirmed.push({ ...f, under, ratio: Math.round(worst * 100) / 100 }) }
  }
  faint.length = 0
  faint.push(...confirmed.map(({ node, ...f }) => f))
  window.scrollTo(0, 0)
  return {
    liquid: (document.documentElement.outerHTML.match(/Liquid (syntax )?error[^<]{0,120}/g) ?? []).slice(0, 3),
    wide: document.documentElement.scrollWidth - window.innerWidth,
    empty, broken, faint: faint.slice(0, 12),
    main: Math.round(document.getElementById("MainContent")?.getBoundingClientRect().height ?? 0),
  }
}

/* The purchase buttons' look: Add to cart and Buy now in the product's form. */
const BUTTONS = '.product-detail__buy-buttons :is(button[name="add"], .shopify-payment-button__button)'
function buttonLook(sel) {
  return [...document.querySelectorAll(sel)].filter((b) => b.getBoundingClientRect().width > 0).map((b) => {
    const s = getComputedStyle(b)
    return { kind: (b.closest("sticky-add-cart") ? "sticky " : "") + (b.name === "add" ? "add" : "buy"), color: s.color, bg: s.backgroundColor, border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`, radius: s.borderTopLeftRadius }
  })
}

/* The price text of each card on the page, by its product link. */
function cardPrices() {
  const out = {}
  for (const a of document.querySelectorAll('#MainContent a[href*="/products/"]')) {
    const card = a.closest(".product-item, .card-product, product-card, .product-card, li, .grid__item")
    if (!card) continue
    const price = card.querySelector(".card-product-price, .price, [class*=price]")
    if (!price) continue
    const handle = new URL(a.href).pathname.split("/products/")[1]?.split(/[/?#]/)[0]
    if (handle && !(handle in out)) out[handle] = price.textContent.replace(/\s+/g, " ").trim().slice(0, 60)
  }
  return out
}

const findings = []
const results = {}
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
let pages = 0

async function one(t) {
  const imported = await importTemplate(`materia/${t.template}`)
  const built = auditSite(imported, t.template, false, { own: true })
  const products = built.site.products
  const varies = new Set(products.filter((p) => new Set(((p.settings.variants ?? [])).map((v) => Number(String(v.price).replace(/[^0-9.]/g, "")))).size > 1).map((p) => String(p.settings.slug)))
  const product = products.find((p) => varies.has(String(p.settings.slug))) ?? products[0]
  const served = await serve(built, join("scripts", "theme-templates", "products", t.template), { post: asLive })
  const { base, server } = served
  try {
    for (const width of WIDTHS) {
      for (const [name, path] of [["home", "/"], ["product", `/products/${product.settings.slug}`], ["collection", "/collections/all"], ["cart", "/cart"]]) {
        const page = await browser.newPage()
        await page.setViewport(width < 600 ? { width, height: 844, isMobile: true, hasTouch: true } : { width, height: 800 })
        await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
        const errors = [], missing = []
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)) })
        page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 200)))
        page.on("response", (r) => { if (r.status() === 404) missing.push(new URL(r.url()).pathname.slice(-90)) })
        try {
          await page.goto(base + path, { waitUntil: "load", timeout: 60000 })
          await sleep(800)
          await page.evaluate(async () => { const s = (ms) => new Promise((r) => setTimeout(r, ms)); for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { window.scrollTo(0, y); await s(60) } window.scrollTo(0, 0) })
          await sleep(1200)
          const r = await page.evaluate(read)
          const prices = name === "collection" ? await page.evaluate(cardPrices) : {}
          let looks = null
          if (name === "product") {
            const after = await page.evaluate(buttonLook, BUTTONS)
            const still = await browser.newPage()
            /* The first paint: inline scripts run (the head's `js` class), script files never arrive. */
            await still.setRequestInterception(true)
            still.on("request", (q) => (q.resourceType() === "script" ? q.abort() : q.continue()))
            await still.evaluateOnNewDocument("window.__name = function (f) { return f }")
            await still.setViewport(page.viewport())
            await still.goto(base + path, { waitUntil: "load", timeout: 60000 })
            const first = await still.evaluate(buttonLook, BUTTONS)
            await still.close()
            looks = { first, after }
          }
          const noFrom = Object.entries(prices).filter(([h, p]) => varies.has(h) && !/from/i.test(p))
          const key = `${t.slug} ${width} ${name}`
          results[key] = { ...r, errors, missing, prices, looks }
          const note = (what, detail) => { findings.push({ key, what, detail }); console.log(`  FAIL  ${key}: ${what}  ${JSON.stringify(detail).slice(0, 500)}`) }
          if (errors.length) note("console errors", errors.slice(0, 4))
          if (missing.length) note("404", [...new Set(missing)].slice(0, 6))
          if (r.liquid.length) note("Liquid error", r.liquid)
          if (r.wide > 0) note("sideways scroll", r.wide)
          if (r.empty.length) note("0px sections", r.empty)
          if (r.broken.length) note("pictures not loaded", r.broken.slice(0, 5))
          if (r.faint.length) note("faint text", r.faint.slice(0, 5))
          if (noFrom.length) note("varied price without From", noFrom.slice(0, 4))
          /* The sticky bar is left out: it is hidden at load, and its script moves it out of <main> before it shows (on Retro and XP the page's own button rules then no longer reach it). */
          const inPage = (list) => list.filter((b) => !b.kind.startsWith("sticky"))
          if (looks && JSON.stringify(inPage(looks.first)) !== JSON.stringify(inPage(looks.after))) note("a purchase button changes its look after load", looks)
          if (r.main < 150) note("main nearly empty", r.main)
        } catch (e) {
          findings.push({ key: `${t.slug} ${width} ${name}`, what: "did not load", detail: String(e).slice(0, 200) })
          console.log(`  FAIL  ${t.slug} ${width} ${name}: did not load ${String(e).slice(0, 200)}`)
        }
        pages++
        await page.close()
      }
    }
  } finally {
    server.close()
  }
  console.log(`done ${t.slug} (${varies.size} products with varied prices)`)
}

try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) { const t = queue.shift(); try { await one(t) } catch (e) { findings.push({ key: t.slug, what: "template failed", detail: String(e).slice(0, 300) }); console.log(`  FAIL  ${t.slug}: ${String(e).slice(0, 300)}`) } } }))
} finally {
  await browser.close()
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ findings, results }, null, 1))
console.log(`\n${TEMPLATES.length} templates, ${pages} pages, ${findings.length} findings`)
process.exit(findings.length ? 1 : 0)
