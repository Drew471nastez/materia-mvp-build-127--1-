/**
 * ===========================================================================
 *  ROUND 70: THE THEME SETTINGS THIS ROUND ADDED, MEASURED IN CHROMIUM
 * ===========================================================================
 *   npx tsx scripts/check-theme-settings-r70.ts
 *     TEMPLATE=clothing     the Materia template whose saved settings to start from
 *     SAME=creator,rail     templates whose pages must draw the same as before (r70-base)
 *     OLD=<dir>             a folder holding materia/base as r70-base has it and
 *                           materia/templates (git archive r70-base theme-packages/materia/base)
 *     ONLY_SAME=1           only the comparison with r70-base
 *     OUT=<file>            the numbers as JSON
 *
 * Each setting is changed on its own, the page is drawn by the compat engine
 * (the same draw a live site and the editor canvas get), opened in Chromium,
 * and what it controls is read back: a computed style, an element, a cookie.
 * "live" is a visitor's page; "canvas" is the same page drawn for the
 * builder (design mode). Then SAME: every listed template's home, collection,
 * product, cart (with two lines), register and contact page drawn with the
 * theme of r70-base and with this branch, with every setting as the template
 * saved it: the HTML must be the same apart from the asset fingerprints and
 * Storelib's own head script, and the pixels of a full page shot the same.
 */
import { join } from "node:path"
import { existsSync, writeFileSync } from "node:fs"
import JSZip from "jszip"
import sharp from "sharp"
import puppeteer, { type Browser, type Page } from "puppeteer-core"
import { importTemplate, serve, MEDIA_PREFIX, type ImportedTemplate } from "./theme-templates/site"
import { auditSite, auditCart } from "./theme-templates/fixtures"
import { answer } from "../lib/storelib-theme/compat/site"
import { composeTemplateFiles } from "../lib/themes/template-packages"
import { convertShopifyTheme } from "../lib/storelib-theme/shopify/convert"
import { ASSET_MAP_PATH } from "../lib/storelib-theme/compat/install"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const TEMPLATE = process.env.TEMPLATE ?? "clothing"
const SAME = (process.env.SAME ?? "creator,clothing,rail,newleaf,authorbook").split(",").filter(Boolean)
const OLD = process.env.OLD ?? ""
/* CHECKS=terms,loader: only the checks whose name holds one of these words. */
const CHECKS = process.env.CHECKS ? process.env.CHECKS.split(",") : null
const wanted = (name: string) => !CHECKS || CHECKS.some((w) => name.includes(w))
type V = Record<string, unknown>
type Row = { setting: string; where: string; before: unknown; after: unknown; ok: boolean; note?: string }
const rows: Row[] = []
function record(setting: string, where: string, before: unknown, after: unknown, ok: boolean, note?: string) {
  rows.push({ setting, where, before, after, ok, note })
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${setting.padEnd(34)} ${where.padEnd(7)} ${JSON.stringify(before)} -> ${JSON.stringify(after)}${note ? `  (${note})` : ""}`)
}

async function importFrom(root: string, id: string): Promise<ImportedTemplate> {
  const composed = composeTemplateFiles(id, root)
  const zip = new JSZip()
  for (const [rel, bytes] of composed) zip.file(rel, bytes)
  const r = await convertShopifyTheme(zip, { fallbackName: id })
  if (r.ok === false) throw new Error(`${id}: ${(r as { error: string }).error}`)
  const media = new Map(r.theme.binaries.map((b) => [b.name, b.bytes]))
  const addresses = Object.fromEntries([...media.keys()].map((n) => [n, `${MEDIA_PREFIX}${encodeURIComponent(n)}`]))
  return { id, theme: r.theme, report: r.report, files: { ...r.theme.files, [ASSET_MAP_PATH]: JSON.stringify(addresses) }, media, zipBytes: 0, fileCount: composed.size }
}

const valuesOf = (imp: ImportedTemplate) => (imp.theme.settings as { shopify: V }).shopify

/** A site from the template with `change` over its saved settings (a function for the colour schemes). */
function siteWith(imp: ImportedTemplate, template: string, change: V | ((v: V) => V), opts: { design?: boolean; extraHome?: V[] } = {}) {
  const saved = valuesOf(imp)
  const next = typeof change === "function" ? change(structuredClone(saved)) : { ...saved, ...change }
  ;(imp.theme.settings as { shopify: V }).shopify = next
  const built = auditSite(imp, template, false)
  ;(imp.theme.settings as { shopify: V }).shopify = saved
  if (opts.design) built.site.designMode = true
  if (opts.extraHome) {
    const pages = built.site.pages as unknown as Record<string, V[]>
    pages.home = [...pages.home.slice(0, 2), ...opts.extraHome, ...pages.home.slice(2)]
  }
  return built
}

async function open(browser: Browser, url: string, width = 1280, opts: { reduced?: boolean; zone?: string; delayPath?: RegExp; still?: boolean } = {}): Promise<Page> {
  /* Each page in a browser of its own: nothing one page stored (recently viewed, a cookie choice) reaches the next. */
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  const close = page.close.bind(page)
  page.close = async (o) => { await close(o); await context.close() }
  await page.setViewport({ width, height: width < 700 ? 844 : 900, deviceScaleFactor: 1, isMobile: width < 700, hasTouch: width < 700 })
  await page.evaluateOnNewDocument("window.__name = (f) => f")
  /* For a photograph: one clock for every page (countdowns, "today"), and no random order. */
  if (opts.still) await page.evaluateOnNewDocument(`(()=>{const T=1795000000000;const D=Date;class F extends D{constructor(...a){super(...(a.length?a:[T]))}static now(){return T}};window.Date=F;let s=1;Math.random=()=>{s=(s*16807)%2147483647;return s/2147483647}})()`)
  if (opts.reduced) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }])
  if (opts.zone) await page.emulateTimezone(opts.zone)
  if (opts.delayPath) {
    await page.setRequestInterception(true)
    page.on("request", (req) => {
      /* Every request for it, the browser's own prefetch on hover included: the page is slow, however it is asked for. */
      if (req.url() !== url && opts.delayPath!.test(new URL(req.url()).pathname)) { setTimeout(() => void req.continue().catch(() => {}), 2500); return }
      void req.continue().catch(() => {})
    })
  }
  await page.goto(url, { waitUntil: "networkidle0", timeout: 90000 }).catch(() => {})
  await sleep(500)
  return page
}

type Opts = { design?: boolean; width?: number; reduced?: boolean; zone?: string; extraHome?: V[] }
async function measure<T>(browser: Browser, imp: ImportedTemplate, template: string, change: V | ((v: V) => V), path: string, read: (page: Page) => Promise<T>, o: Opts = {}): Promise<T> {
  const built = siteWith(imp, template, change, o)
  const cart = path.startsWith("/cart") ? auditCart(built) : undefined
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", template), { cart })
  try {
    const first = String(built.site.products[0]?.settings.slug ?? "")
    const page = await open(browser, base + path.replace("{product}", first).replace(/^\/cart$/, "/cart?__cart=1"), o.width ?? 1280, o)
    const out = await read(page)
    await page.close()
    return out
  } finally {
    server.close()
  }
}

const scheme1 = (patch: V) => (v: V) => {
  const schemes = v.color_schemes as Record<string, { settings: V }>
  const first = Object.keys(schemes)[0]
  schemes[first] = { ...schemes[first], settings: { ...schemes[first].settings, ...patch } }
  return v
}

async function settingsChecks(browser: Browser) {
  const imp = await importTemplate(`materia/${TEMPLATE}`)
  console.log(`\n${TEMPLATE}: each setting, live and canvas`)
  const style = (sel: string, prop: string) => (page: Page) => page.evaluate((s, p) => { const el = document.querySelector(s); return el ? getComputedStyle(el).getPropertyValue(p) : null }, sel, prop)
  const rootVar = (name: string) => (page: Page) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name)
  /* The mobile navigation bar is on in Fitness only (every other template switched it off). */
  const fitness = await importTemplate("materia/fitness")
  const pair = async (setting: string, path: string, change: V | ((v: V) => V), read: (page: Page) => Promise<unknown>, want: (before: unknown, after: unknown) => boolean, o: Opts & { template?: string } = {}) => {
    if (!wanted(setting)) return
    const t = o.template ?? TEMPLATE
    const from = t === "fitness" ? fitness : imp
    for (const design of [false, true]) {
      const before = await measure(browser, from, t, {}, path, read, { ...o, design })
      const after = await measure(browser, from, t, change, path, read, { ...o, design })
      record(setting, design ? "canvas" : "live", before, after, want(before, after))
    }
  }
  const changed = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b) && b !== null

  /* Layout and spacing > Space between sections */
  const gap = (page: Page) => page.evaluate(() => {
    const l = [...document.querySelectorAll<HTMLElement>("#MainContent > .shopify-section")].filter((s) => s.offsetHeight > 0)
    return l.slice(1, 4).map((s) => getComputedStyle(s).marginTop)
  })
  await pair("section_gap_desktop = 48", "/", { section_gap_desktop: 48 }, gap, (a, b) => (b as string[]).length > 0 && (b as string[]).every((m) => m === "48px") && changed(a, b))
  await pair("section_gap_mobile = 24", "/", { section_gap_mobile: 24 }, gap, (_a, b) => (b as string[]).length > 0 && (b as string[]).every((m) => m === "24px"), { width: 390 })

  /* Typography */
  await pair("heading_scale_mobile = 80", "/", { heading_scale_mobile: 80 }, rootVar("--heading-font-scale"), (a, b) => Math.abs(Number(b) - Number(a) * 0.8) < 0.01, { width: 390 })
  await pair("body_letter_spacing = 5", "/", { body_letter_spacing: 5 }, style("body", "letter-spacing"), (_a, b) => b === "0.5px")
  await pair("typo_nav_custom, size 19", "/", { typo_nav_custom: true, typo_nav_size: 19, typo_nav_transform: "uppercase", typo_nav_letter_spacing: 10 }, (page) => page.evaluate(() => { const a = document.querySelector(".header__menu .level0 > menu-item > a, .navigation .level0 > menu-item > a"); if (!a) return null; const c = getComputedStyle(a); return [c.fontSize, c.textTransform, c.letterSpacing] }), (_a, b) => JSON.stringify(b) === JSON.stringify(["19px", "uppercase", "1px"]))
  await pair("typo_card_title_custom", "/collections/all", { typo_card_title_custom: true, typo_card_title_font: "heading_font", typo_card_title_weight: "700", typo_card_title_letter_spacing: 5, typo_card_title_line_height: 150 }, (page) => page.evaluate(() => { const a = document.querySelector(".product-item__name"); if (!a) return null; const c = getComputedStyle(a); const h = getComputedStyle(document.querySelector("h1, h2, h3") ?? document.body).fontFamily; return [c.fontWeight, c.letterSpacing, Math.round(parseFloat(c.lineHeight) / parseFloat(c.fontSize) * 100), c.fontFamily === h] }), (_a, b) => JSON.stringify(b) === JSON.stringify(["700", "0.5px", 150, true]))

  /* Colour schemes: the first scheme is the page's (:root). */
  await pair("scheme link_color", "/", scheme1({ link_color: "#123456" }), rootVar("--color-link"), (_a, b) => b === "#123456")
  await pair("scheme input_background", "/", scheme1({ input_background: "#fafad2" }), rootVar("--input-bg"), (_a, b) => b === "#fafad2")
  await pair("scheme cart/wishlist count", "/", scheme1({ cart_count_background: "#ff3366", wishlist_count_background: "#3366ff" }), (page) => page.evaluate(() => { const c = getComputedStyle(document.documentElement); return [c.getPropertyValue("--count-bubble-bg").trim(), c.getPropertyValue("--count-bubble-wishlist-bg").trim()] }), (_a, b) => JSON.stringify(b) === JSON.stringify(["#ff3366", "#3366ff"]))
  await pair("scheme success / error", "/", scheme1({ success_color: "#008800", error_color: "#aa0000" }), (page) => page.evaluate(() => { const d = document.createElement("div"); d.className = "success"; const e = document.createElement("div"); e.className = "errors"; document.body.append(d, e); const out = [getComputedStyle(d).color, getComputedStyle(e).color]; d.remove(); e.remove(); return out }), (_a, b) => JSON.stringify(b) === JSON.stringify(["rgb(0, 136, 0)", "rgb(170, 0, 0)"]))
  await pair("scheme sale_badge_background", "/collections/all", scheme1({ sale_badge_background: "#ffcc00" }), rootVar("--bages-sale-bg-color"), (_a, b) => b === "#ffcc00")
  await pair("scheme sale_price_color", "/collections/all", scheme1({ sale_price_color: "#cc0066" }), style(".card-product-price .price--special", "color"), (_a, b) => b === "rgb(204, 0, 102)")
  await pair("scheme notification colours", "/", scheme1({ notification_background: "#222244", notification_text: "#eeeeff" }), (page) => page.evaluate(() => { const c = getComputedStyle(document.documentElement); return [c.getPropertyValue("--notification-bg").trim(), c.getPropertyValue("--notification-text").trim()] }), (_a, b) => JSON.stringify(b) === JSON.stringify(["#222244", "#eeeeff"]))

  /* Advanced > Custom CSS, and a closing tag in it cannot end the style element. */
  await pair("custom_css", "/", { custom_css: "body { outline: 3px solid rgb(1, 2, 3); } </style><b id=zz-esc>x</b>" }, (page) => page.evaluate(() => [getComputedStyle(document.body).outlineColor, document.querySelectorAll("#zz-esc").length]), (_a, b) => JSON.stringify(b) === JSON.stringify(["rgb(1, 2, 3)", 0]))

  /* Integrations > Wishlist off */
  await pair("wishlist_provider = none", "/collections/all", { wishlist_provider: "none" }, (page) => page.evaluate(() => [...document.querySelectorAll("button-wishlist, .product-item__button-wishlist, .header__wishlist")].filter((e) => (e as HTMLElement).getClientRects().length > 0).length), (a, b) => Number(a) > 0 && b === 0)

  /* GDPR > terms on the product page: Buy it now waits for the box. */
  /* GDPR > terms on the product page: while the box is not ticked, Buy it now sends nothing (no add, no checkout); ticked, it does. */
  if (wanted("terms_on_product")) for (const design of [false]) {
    const built = siteWith(imp, TEMPLATE, { terms_on_product: true }, { design })
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE))
    const page = await open(browser, base + `/products/${built.site.products[0]?.settings.slug}`)
    const sent: string[] = []
    page.on("request", (r) => { const u = new URL(r.url()); if (/^\/(cart\/add|checkout|cart$)/.test(u.pathname) || r.method() === "POST") sent.push(`${r.method()} ${u.pathname}`) })
    const state = await page.evaluate(() => {
      const box = document.querySelector<HTMLInputElement>("input[data-terms-box]")
      const area = box && document.getElementById(box.getAttribute("aria-controls") || "")
      return area ? { held: area.getAttribute("aria-disabled"), pointer: getComputedStyle(area.querySelector("button") ?? area).pointerEvents } : null
    })
    await page.evaluate(() => document.querySelector<HTMLElement>("[data-requires-terms='product'] button")?.click())
    await sleep(900)
    const whileHeld = sent.length
    await page.evaluate(() => document.querySelector<HTMLInputElement>("input[data-terms-box]")?.click())
    await sleep(100)
    const opened = await page.evaluate(() => document.querySelector("[data-requires-terms='product']")?.getAttribute("aria-disabled"))
    await page.evaluate(() => document.querySelector<HTMLElement>("[data-requires-terms='product'] button")?.click()).catch(() => {})
    await sleep(1200)
    record("terms_on_product", "live", { ...state, whileHeld },  { opened, sent: sent.slice(whileHeld) }, state?.held === "true" && state.pointer === "none" && whileHeld === 0 && opened === "false" && sent.length > whileHeld, "held: nothing sent; ticked: Buy it now goes")
    await page.close().catch(() => {})
    server.close()
  }
  await pair("terms_on_register", "/account/register", { terms_on_register: true }, (page) => page.evaluate(() => { const box = document.querySelector<HTMLInputElement>("#sl-acc-terms, form input[type=checkbox][required].cart-terms__input"); return box ? { required: box.required, named: box.name || null, valid: box.form?.checkValidity() ?? null } : null }), (_a, b) => !!b && (b as V).required === true && (b as V).named === null && (b as V).valid === false)

  /* Mobile navigation */
  await pair("mobile_nav_hide_on_product", "/products/{product}", { mobile_nav_hide_on_product: true }, (page) => page.evaluate(() => document.querySelectorAll("mobile-navigation-bar").length), (a, b) => Number(a) > 0 && b === 0, { width: 390, template: "fitness" })
  const scrollHide = (page: Page) => page.evaluate(async () => {
    const bar = document.querySelector("mobile-navigation-bar")
    if (!bar) return null
    const t = () => { const tr = getComputedStyle(bar).transform; return tr === "none" ? 0 : new DOMMatrix(tr).m42 }
    scrollTo(0, 0); await new Promise((r) => setTimeout(r, 300))
    for (let y = 100; y <= 900; y += 100) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) }
    await new Promise((r) => setTimeout(r, 450))
    const down = Math.round(t())
    for (let y = 800; y >= 500; y -= 100) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) }
    await new Promise((r) => setTimeout(r, 450))
    return [down, Math.round(t())]
  })
  await pair("mobile_nav_hide_on_scroll", "/", { mobile_nav_hide_on_scroll: true }, scrollHide, (_a, b) => Array.isArray(b) && b[0] > 20 && b[1] === 0, { width: 390, template: "fitness" })

  /* Animations > Play animations while editing */
  const motion = (page: Page) => page.evaluate(async () => {
    const seen: string[] = []
    document.addEventListener("animationstart", (e) => { if (/^reveal/i.test((e as AnimationEvent).animationName)) seen.push((e as AnimationEvent).animationName) }, true)
    for (let y = 0; y <= 2400; y += 300) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)) }
    return { off: document.documentElement.classList.contains("mt-motion-off"), reveals: seen.length }
  })
  if (wanted("animations_in_editor")) {
    const on = { scroll_animation: "fade_up" }
    const off = { scroll_animation: "fade_up", animations_in_editor: false }
    const l0 = await measure(browser, imp, TEMPLATE, on, "/", motion)
    const l1 = await measure(browser, imp, TEMPLATE, off, "/", motion)
    const c0 = await measure(browser, imp, TEMPLATE, on, "/", motion, { design: true })
    const c1 = await measure(browser, imp, TEMPLATE, off, "/", motion, { design: true })
    record("animations_in_editor = false", "live", l0, l1, !l1.off && l1.reveals > 0, "the live store is not affected")
    record("animations_in_editor = false", "canvas", c0, c1, c0.reveals > 0 && c1.off === true && c1.reveals === 0)
  }
  /* Animations > Fade in from the left / right */
  const side = (page: Page) => page.evaluate(async () => {
    const seen: number[] = []
    document.addEventListener("animationstart", (e) => {
      if ((e as AnimationEvent).animationName !== "revealPartSide") return
      const tr = getComputedStyle(e.target as Element).transform
      seen.push(tr === "none" ? 0 : Math.round(new DOMMatrix(tr).m41))
    }, true)
    for (let y = 0; y <= 2400; y += 300) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 160)) }
    return seen.length ? [seen.length, Math.min(...seen), Math.max(...seen)] : [0]
  })
  for (const [name, sign] of [["fade_left", -1], ["fade_right", 1]] as const) {
    if (!wanted(name)) continue
    const live = await measure(browser, imp, TEMPLATE, { scroll_animation: name }, "/", side)
    const far = Math.abs(live[1]) > Math.abs(live[2] ?? 0) ? live[1] : live[2]
    record(`scroll_animation = ${name}`, "live", "-", live, live[0] > 0 && Math.sign(far ?? 0) === sign && Math.abs(live[1]) <= 12 && Math.abs(live[2] ?? 0) <= 12, "parts start at most 12px from that side")
    const reduced = await measure(browser, imp, TEMPLATE, { scroll_animation: name }, "/", side, { reduced: true })
    record(`scroll_animation = ${name}, reduced`, "live", "-", reduced, reduced[0] === 0, "reduced motion: nothing moves")
  }
  /* Animations > Loading indicator: only while a slow page is on its way. */
  if (wanted("page_loader")) {
    const built = siteWith(imp, TEMPLATE, { page_loader_enable: true, loading_size: 48, loading_color: "#ff0066" })
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE))
    const page = await open(browser, base + "/", 1280, { delayPath: /^\/pages\/zz-slow/ })
    const before = await page.evaluate(() => { const el = document.querySelector<HTMLElement>("[data-page-loader]"); return el ? { hidden: el.hidden } : null })
    /* A link pressed without a hover first (a hover lets the browser fetch the page ahead, and then it
       arrives at once and nothing needs showing). While the old page waits for the new one the
       browser takes no questions, so the old page says what it showed on its console. */
    const said: string[] = []
    page.on("console", (m) => { if (m.text().startsWith("zz-loader ")) said.push(m.text().slice(10)) })
    await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("[data-page-loader]")!
      const ring = el.querySelector(".mt-page-loader__ring")
      let t0 = 0
      new MutationObserver(() => {
        if (!el.hasAttribute("data-on")) return
        const note = () => { console.log("zz-loader " + JSON.stringify({ at: Math.round(performance.now() - t0), size: ring ? getComputedStyle(ring).width : null, color: ring ? getComputedStyle(ring).borderTopColor : null, opacity: getComputedStyle(el).opacity })) }
        note()
        setTimeout(note, 300)
      }).observe(el, { attributes: true })
      const a = document.createElement("a"); a.href = "/pages/zz-slow"; a.textContent = "go"; document.body.append(a)
      setTimeout(() => { t0 = performance.now(); a.click() }, 0)
    })
    await page.waitForNavigation({ timeout: 15000 }).catch(() => {})
    await sleep(300)
    const shown = (() => { try { return JSON.parse(said[said.length - 1] ?? "") as { at: number; size: string; color: string; opacity: string } } catch { return null } })()
    const first = (() => { try { return JSON.parse(said[0] ?? "") as { at: number } } catch { return null } })()
    const early = first ? first.at < 340 : null
    record("page_loader_enable", "live", { before }, shown, !!before && before.hidden === true && early === false && !!shown && shown.size === "48px" && shown.color === "rgb(255, 0, 102)", "hidden on arrival; shown 350ms into a slow page change, in its size and colour")
    await page.close()
    server.close()
    const canvas = await measure(browser, imp, TEMPLATE, { page_loader_enable: true }, "/", (p) => p.evaluate(() => document.querySelectorAll("[data-page-loader]").length), { design: true })
    record("page_loader_enable", "canvas", "-", canvas, canvas === 0, "never in the editor")
  }

  /* Integrations > Google Maps API key, with a map section that has an address. */
  if (wanted("google_maps")) {
    const mapType = Object.keys(imp.files).map((f) => f.match(/sections\/([^/]*google-map)\.(?:liquid|storelib)$/)?.[1]).find(Boolean)
    if (mapType) {
      const extra = [{ id: "zz-map", type: mapType, settings: { map_address: "10 Downing Street, London" } }]
      const src = (p: Page) => p.evaluate(() => document.querySelector<HTMLIFrameElement>("[data-ct-map] iframe")?.getAttribute("src") ?? null)
      const plain = await measure(browser, imp, TEMPLATE, {}, "/", src, { extraHome: extra })
      const keyed = await measure(browser, imp, TEMPLATE, { google_maps_api_key: "AIzaTESTKEY" }, "/", src, { extraHome: extra })
      record("google_maps_api_key", "live", plain, keyed, /maps\.google\.com\/maps\?q=10(%20|\+)Downing/.test(String(plain)) && /embed\/v1\/place\?key=AIzaTESTKEY&(amp;)?q=10/.test(String(keyed)))
    } else record("google_maps_api_key", "live", null, null, false, "no map section in the theme")
  }

  /* GDPR > cookie banner: the Customer Privacy API, the cookie and the region. */
  if (wanted("cookie")) {
    const read = async (page: Page, click: boolean) => page.evaluate(async (c) => {
      await new Promise((r) => setTimeout(r, 1500))
      const el = document.querySelector("cookie-consent")
      const panel = el?.querySelector<HTMLElement>("[data-consent-panel]")
      const shown = !!panel && panel.getClientRects().length > 0 && getComputedStyle(panel).visibility !== "hidden" && Number(getComputedStyle(panel).opacity) > 0.5
      const api = (window as unknown as { Shopify?: { customerPrivacy?: { shouldShowBanner(): boolean; analyticsProcessingAllowed(): boolean } } }).Shopify?.customerPrivacy
      const should = api ? api.shouldShowBanner() : null
      if (c) { el?.querySelector<HTMLElement>('[data-consent="accept"]')?.click(); await new Promise((r) => setTimeout(r, 600)) }
      return { shown, api: !!api, should, cookie: decodeURIComponent((document.cookie.match(/storelib_consent=([^;]+)/) || [])[1] ?? ""), analytics: api ? api.analyticsProcessingAllowed() : null }
    }, click)
    const built = siteWith(imp, TEMPLATE, { enable_cookies: true, cookie_only_where_required: true, cookie_delay: 0 })
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE))
    const eu = await open(browser, base + "/", 1280, { zone: "Europe/Paris" })
    const euRes = await read(eu, true)
    record("cookie banner, Paris", "live", "-", euRes, euRes.api && euRes.shown && euRes.should === true && /^2\.p1\.a1\.m1\.\d+$/.test(euRes.cookie) && euRes.analytics === true, "shown; Accept writes storelib_consent")
    await eu.close()
    const us = await open(browser, base + "/", 1280, { zone: "America/New_York" })
    const usRes = await read(us, false)
    record("cookie banner, New York", "live", "-", usRes, usRes.api && !usRes.shown && usRes.should === false, "Only where the law requires it: not asked")
    await us.close()
    server.close()
  }
}

/** HTML without what changes from build to build: asset fingerprints and Storelib's own head script. */
function normal(html: string): string {
  return html
    .replace(/<script data-storelib-head>[\s\S]*?<\/script>/g, "")
    .replace(/(\/__asset\/[^"'?\s)]+)\?[^"'\s)]*/g, "$1")
    .replace(/\b(nonce|data-render-id)="[^"]*"/g, "")
    /* A section that writes the colour schemes out as data lists the sixteen new colours too (empty): data, not drawing. */
    .replace(/&quot;(link_color|input_background|input_text|input_border|cart_count_background|cart_count_text|wishlist_count_background|wishlist_count_text|notification_background|notification_text|success_color|warning_color|error_color|sale_badge_background|sale_badge_text|sale_price_color)&quot;:\{[^{}]*\},?/g, "")
    .replace(/"(link_color|input_background|input_text|input_border|cart_count_background|cart_count_text|wishlist_count_background|wishlist_count_text|notification_background|notification_text|success_color|warning_color|error_color|sale_badge_background|sale_badge_text|sale_price_color)":\{[^{}]*\},?/g, "")
}

async function sameChecks(browser: Browser) {
  if (!OLD || !existsSync(join(OLD, "materia", "base"))) { console.log("\nSAME skipped: OLD is not a folder with materia/base"); return }
  console.log(`\nthe same as r70-base, with each template's saved settings`)
  for (const template of SAME) {
    const now = await importTemplate(`materia/${template}`)
    const before = await importFrom(OLD, `materia/${template}`)
    const a = auditSite(before, template, false)
    const b = auditSite(now, template, false)
    const first = String(b.site.products[0]?.settings.slug ?? "")
    const paths = ["/", "/collections/all", `/products/${first}`, "/cart", "/account/register", "/pages/contact"]
    const diffs: string[] = []
    for (const path of paths) {
      const cart = path === "/cart" ? auditCart(b) : []
      const [x, y] = await Promise.all([a, b].map((s) => answer(s.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: cart as never })))
      const nx = normal(String(x.body)), ny = normal(String(y.body))
      if (nx !== ny) {
        let i = 0
        while (i < nx.length && nx[i] === ny[i]) i++
        diffs.push(`${path} @${i}: ${JSON.stringify(nx.slice(Math.max(0, i - 80), i + 120))} | ${JSON.stringify(ny.slice(Math.max(0, i - 80), i + 120))}`)
      }
    }
    record(`html same: ${template}`, "live", paths.length, paths.length - diffs.length, diffs.length === 0, diffs.slice(0, 2).join("\n        "))
    /* Pixels: the home and a product page, full height, reduced motion so nothing is mid reveal. */
    for (const path of ["/", `/products/${first}`]) {
      const shots: Buffer[] = []
      /* The old page twice, then the new: the first two say how much a page differs from itself (a clock, a marquee). */
      for (const s of [a, a, b, b]) {
        const { base, server } = await serve(s, join("scripts", "theme-templates", "products", template), { eager: true })
        const page = await open(browser, base + path, 1280, { reduced: true, still: true })
        await sleep(600)
        shots.push(Buffer.from(await page.screenshot({ fullPage: true })))
        await page.close()
        server.close()
      }
      const [ra, ra2, rb, rb2] = await Promise.all(shots.map((buf) => sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })))
      const count = (p: typeof ra, q: typeof ra) => {
        if (p.info.width !== q.info.width || p.info.height !== q.info.height) return -1
        let n = 0
        for (let i = 0; i < p.data.length; i += 4) if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]) > 24) n++
        return n
      }
      /* Each side photographed twice; the closest old and new pair is compared, the old pair says how much a page differs from itself. */
      const noise = Math.max(count(ra, ra2), count(rb, rb2))
      const pairs = [count(ra, rb), count(ra, rb2), count(ra2, rb), count(ra2, rb2)].filter((n) => n >= 0)
      const differ = pairs.length ? Math.min(...pairs) : -1
      const total = ra.info.width * ra.info.height
      record(`pixels same: ${template} ${path === "/" ? "home" : "product"}`, "live", `${ra.info.width}x${ra.info.height}, old vs old ${noise} px`, `${rb.info.width}x${rb.info.height}, old vs new ${differ} px`, differ >= 0 && differ <= Math.max(0, noise) * 1.5 + total * 0.0005)
    }
  }
}

void (async () => {
  const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  try {
    if (process.env.ONLY_SAME !== "1") await settingsChecks(browser)
    await sameChecks(browser)
  } finally {
    await browser.close()
  }
  const bad = rows.filter((r) => !r.ok)
  console.log(`\n${rows.length} checks, ${bad.length} failed`)
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(rows, null, 1))
  process.exit(bad.length ? 1 : 0)
})()
