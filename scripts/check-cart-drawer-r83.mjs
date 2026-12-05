/**
 * ===========================================================================
 *  ROUND 83: THE CART DRAWER OF THE OWNER'S NEW EXPORT, DRIVEN BY HAND
 * ===========================================================================
 *   npx tsx scripts/check-cart-drawer-r83.mjs
 *     TEMPLATES=merch,clothing   the Materia templates (these two by default)
 *     WIDTHS=390,1280            the window widths
 *     SHOTS=<dir>                where the screenshots go (none by default)
 *
 * The owner's export of round 83 reworked the cart drawer (cart-drawer.css,
 * minicart.css, cart-components.js, cart-drawer.js, the minicart and cart
 * snippets, typed-amount for the amounts a merchant types) and the way an
 * open drawer holds the page (scroll-hold.js: the page keeps its scrollbar).
 * This draws a template as the live route draws it, with a real cart behind
 * /cart/add, /cart/change and /cart/update, and uses the drawer as a visitor
 * does, at a phone's width and a desktop's:
 *
 *   add        Add to cart on a product page opens the drawer, with the line
 *   still      nothing of the page moves as it opens (the header, the title
 *              and the picture keep their place and width; the page keeps
 *              its width, so no scrollbar came or went)
 *   held       the page behind does not scroll while the drawer is open
 *   plus       + makes it two: the line, the count and the subtotal follow
 *   bar        the free shipping bar moves with the subtotal
 *   minus      - makes it one again, and the bar goes back
 *   addon      a product under "You may also like" is added from the drawer
 *   remove     a line's remove takes it out, the subtotal follows
 *   fits       the drawer is whole on screen (no part off the window, its
 *              checkout button reachable), and screenshots are taken
 *   close      its close button closes it and lets the page scroll again
 *   checkout   Checkout goes on to the website's own checkout (/checkout)
 *   clean      no console error, no page error, no file missing, anywhere
 *
 * Then the home, a product and the cart page of each template are opened
 * with something in the cart: no console error, no missing asset or snippet,
 * no Liquid error.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditCart, auditSite } from "./theme-templates/fixtures.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { formFields } from "../lib/storelib-theme/compat/form-fields.ts"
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
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing").split(",").filter(Boolean)
const SHOTS = process.env.SHOTS ?? ""
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let passed = 0
let failed = 0
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 700)}`}`) }
}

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

/* The drawer as the page has it now. */
function readDrawer() {
  const root = document.querySelector("cart-notification#minicart_wrapper")
  const panel = root && root.querySelector(".minicart__wrapper")
  const r = panel ? panel.getBoundingClientRect() : null
  const money = (t) => { const m = String(t || "").replace(/[^0-9.,]/g, "").replace(/,(?=\d{3}\b)/g, ""); return m ? Math.round(parseFloat(m) * 100) : null }
  const lines = root ? [...root.querySelectorAll(".minicart-body .items > .cart-item")].map((li) => ({ id: li.id.replace("minicart__product-", ""), q: Number(li.querySelector("input.quantity-input")?.value ?? NaN), name: (li.querySelector(".minicart__product-name")?.textContent || "").trim().slice(0, 40) })) : []
  const bar = root && root.querySelector("free-ship-progress-bar")
  const fill = bar && [...bar.querySelectorAll(".fsb__fill, .percent_shipping_bar")].find((e) => e.getBoundingClientRect().height > 0)
  const track = fill && fill.parentElement
  const checkout = root && root.querySelector("[name=checkout]")
  const cr = checkout ? checkout.getBoundingClientRect() : null
  const st = panel ? getComputedStyle(panel) : null
  return {
    open: document.documentElement.classList.contains("open-drawer") || document.documentElement.classList.contains("open-minicart"),
    held: document.documentElement.classList.contains("mt-held"),
    onScreen: !!r && r.width > 100 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && st.visibility !== "hidden" && Number(st.opacity) > 0.9,
    rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
    lines,
    count: Number((root && root.querySelector(".cart-count-drawer")?.textContent || "").replace(/\D/g, "")),
    headerCount: [...document.querySelectorAll("header .cart-count:not(.cart-count-drawer)")].map((e) => (e.textContent || "").trim())[0] ?? null,
    subtotal: money(root && root.querySelector("[data-cart-subtotal-price]")?.textContent),
    bar: bar ? { fill: Number(getComputedStyle(bar).getPropertyValue("--fs-progress")) || 0, drawn: fill && track ? Math.round((fill.getBoundingClientRect().width / Math.max(1, track.getBoundingClientRect().width)) * 1000) / 1000 : null, text: (bar.textContent || "").replace(/\s+/g, " ").trim().slice(0, 90) } : null,
    checkout: cr ? { visible: cr.height > 20 && cr.top >= 0 && cr.bottom <= innerHeight + 1, rect: [Math.round(cr.left), Math.round(cr.top), Math.round(cr.width), Math.round(cr.height)] } : null,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    recs: root ? root.querySelectorAll(".cart-rec__track > *").length : 0,
  }
}

/* Where the page's own parts are: the header, the product's title and its first picture, and the page's width. */
function readPage() {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.top * 10) / 10, Math.round(r.width * 10) / 10] }
  return {
    width: document.documentElement.clientWidth,
    y: Math.round(scrollY),
    header: box(document.querySelector("header.header, header")),
    title: box(document.querySelector("main h1")),
    picture: box(document.querySelector("main .product__media img, main media-gallery img, main img")),
    main: box(document.querySelector("main")),
  }
}

async function waitFor(page, fn, ms = 8000, arg) {
  const until = Date.now() + ms
  let last
  while (Date.now() < until) {
    last = await page.evaluate(fn, arg).catch(() => null)
    if (last) return last
    await sleep(100)
  }
  return null
}

/* A template's timed popup (a newsletter, a coupon) over the page is closed the way a visitor closes it: by its own close. */
async function dismiss(page, x = 60, y = 400) {
  const closed = await page.evaluate((x, y) => {
    const h = document.elementFromPoint(x, y)
    const box = h && h.closest("[id*=popup], [class*=popup], [class*=newsletter], [class*=cookie], dialog")
    if (!box || box.closest("#minicart_wrapper")) return null
    const section = box.closest(".shopify-section") || box
    const c = [...section.querySelectorAll("[class*=close], [aria-label*=lose], [data-close]")].find((e) => e.getClientRects().length)
    if (c) c.click()
    return (section.id || String(box.className)).slice(0, 60) + (c ? "" : " (no close found)")
  }, x, y).catch(() => null)
  if (closed) { await page.keyboard.press("Escape").catch(() => {}); await sleep(700) }
  return closed
}

/* A press where the element is once it has stopped moving (a header sliding back, a drawer still opening). */
async function click(tab, handle) {
  await handle.evaluate((e) => e.scrollIntoView({ block: "nearest", behavior: "instant" }))
  let box = null
  for (let i = 0; i < 20; i++) {
    await sleep(150)
    const now = await handle.boundingBox()
    if (!now) throw new Error("not on screen")
    const still = box && Math.abs(now.x - box.x) < 0.5 && Math.abs(now.y - box.y) < 0.5
    box = now
    if (!still) continue
    if (await handle.evaluate((e, x, y) => { const h = document.elementFromPoint(x, y); return !!h && (e.contains(h) || h.contains(e)) }, now.x + now.width / 2, now.y + now.height / 2)) break
    const popup = await dismiss(tab.page, now.x + now.width / 2, now.y + now.height / 2)
    if (popup && !tab.popups.includes(popup)) tab.popups.push(popup)
  }
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  if (tab.phone) await tab.page.touchscreen.tap(x, y)
  else await tab.page.mouse.click(x, y)
}

async function openTab(browser, width) {
  const phone = width < 600
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(phone ? { width, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width, height: 800 })
  page.setDefaultNavigationTimeout(120000)
  await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
  const errors = []
  const lost = []
  page.on("pageerror", (e) => errors.push(`page error: ${String(e.message ?? e).slice(0, 200)}`))
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 200)} ${m.location()?.url ?? ""}`.trim()) })
  page.on("response", (r) => { if (r.status() >= 400) lost.push(`${r.status()} ${new URL(r.url()).pathname}`) })
  page.on("requestfailed", (r) => { const why = r.failure()?.errorText ?? ""; if (!/ERR_ABORTED/.test(why)) lost.push(`${why} ${new URL(r.url()).pathname}`) })
  return { ctx, page, phone, errors, lost, popups: [] }
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"], ignoreDefaultArgs: ["--hide-scrollbars"] })
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

async function one(template) {
  /* Free shipping from an amount two of the product reach and one does not, typed the way a merchant types it ("1,000" is a thousand: typed-amount). */
  const imported = await importTemplate(`materia/${template}`, (files) => {
    const key = [...files.keys()].find((k) => /config\/settings_data\.json$/.test(k))
    const data = JSON.parse(files.get(key).toString("utf8").replace(/^\s*\/\*[\s\S]*?\*\//, ""))
    const cur = typeof data.current === "string" ? data.presets[data.current] : data.current
    Object.assign(cur, { action_after_add_cart: "open_drawer", show_on_minicart_cart_page: true, free_shipping_minimum: "$1,000", free_shipping_placement: "both", cart_drawer_show_quantity: true, product_recommendations_type: "auto", minicart_type: "show_inside" })
    files.set(key, Buffer.from(JSON.stringify(data)))
  })
  const built = auditSite(imported, template, false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const products = built.site.products
  const first = products.find((p) => p.settings.available !== false) ?? products[0]
  const slug = first.settings.slug
  let cart = []
  const posts = []
  const route = (url, req, res) => {
    if (url.pathname === "/api/public/site-release") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end("{}"); return true }
    if (req.method !== "POST" || !/^\/cart(\/|$)/.test(url.pathname)) return false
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
        posts.push({ path: url.pathname, status: out.status, to: out.headers?.Location ?? out.headers?.location ?? null })
        res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type, "Set-Cookie": ["__cart=1; Path=/", cartHintCookie(cart.reduce((n, l) => n + (Number(l.q) || 0), 0), false)] })
        res.end(out.body)
      } catch (e) {
        res.writeHead(500); res.end(String(e))
      }
    })
    return true
  }
  const { base, server, missing } = await serve(built, join("scripts", "theme-templates", "products", template), { post: asLive, route, cart: () => cart })
  try {
    for (const width of WIDTHS) {
      const at = `${template} ${width}`
      console.log(`\n${at}: the drawer\n`)
      cart = []
      posts.length = 0
      missing.length = 0
      const tab = await openTab(browser, width)
      const { page } = tab
      try {
        await page.goto(`${base}/products/${slug}`, { waitUntil: "load" })
        await sleep(2500)
        const price = await page.evaluate(() => { const m = (document.querySelector("main .price, main [class*=price]")?.textContent || "").replace(/[^0-9.,]/g, " ").trim().split(/\s+/)[0]; return m ? Math.round(parseFloat(m.replace(/,/g, "")) * 100) : null })

        /* add */
        const add = await page.$("main form[action*='/cart/add'] button[name=add]:not([disabled]), main button[name=add]:not([disabled])")
        if (!add) { check(`${at}: the product page has an Add to cart`, false); continue }
        await add.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }))
        await sleep(900)
        const before = await page.evaluate(readPage)
        await click(tab, add)
        let d = await waitFor(page, () => { const r = document.querySelector("cart-notification#minicart_wrapper"); return document.documentElement.classList.contains("open-drawer") && r && r.querySelectorAll(".minicart-body .items > .cart-item").length > 0 })
        await sleep(900)
        d = await page.evaluate(readDrawer)
        check(`${at}: Add to cart opens the drawer with the line`, !!d.open && d.lines.length === 1 && d.lines[0].q === 1 && d.count === 1, d)
        check(`${at}:   the drawer is whole on screen, its Checkout in reach`, d.onScreen && !!d.checkout?.visible && !d.overflowX, { rect: d.rect, checkout: d.checkout, overflowX: d.overflowX })
        const unit = d.subtotal
        check(`${at}:   the subtotal is the line's price`, unit > 0 && (price === null || unit === price || unit < price * 3), { unit, price })

        /* still */
        const after = await page.evaluate(readPage)
        const same = (a, b) => !a || !b || a.every((v, i) => Math.abs(v - b[i]) < 0.6)
        check(`${at}:   nothing of the page moved as it opened (width ${before.width}px kept, header, title and picture in place)`, after.width === before.width && after.y === before.y && same(before.header, after.header) && same(before.title, after.title) && same(before.picture, after.picture) && same(before.main, after.main), { before, after })

        /* held */
        const y0 = after.y
        if (tab.phone) { await page.touchscreen.touchStart(40, 500); await page.touchscreen.touchMove(40, 300); await page.touchscreen.touchEnd() } else { await page.mouse.move(60, 400); await page.mouse.wheel({ deltaY: 400 }) }
        await sleep(400)
        const y1 = await page.evaluate(() => Math.round(scrollY))
        check(`${at}:   the page behind stays where it is while the drawer is open`, y1 === y0 && d.held, { y0, y1, held: d.held })

        /* bar */
        check(`${at}:   the free shipping bar is there, part way`, !!d.bar && d.bar.fill > 0 && d.bar.fill < 1, d.bar)
        const bar1 = d.bar?.fill ?? 0

        /* plus */
        const plus = await page.$("cart-notification#minicart_wrapper .minicart-body .items > .cart-item button[name=plus]")
        await click(tab, plus)
        await waitFor(page, () => document.querySelector("cart-notification#minicart_wrapper .minicart-body .items > .cart-item input.quantity-input")?.value === "2" && !document.querySelector("cart-notification#minicart_wrapper .loading, cart-notification#minicart_wrapper .cart-item.loading"))
        await sleep(900)
        d = await page.evaluate(readDrawer)
        check(`${at}: + makes it two, the count and the subtotal follow`, d.lines[0]?.q === 2 && d.count === 2 && d.subtotal === unit * 2, { lines: d.lines, count: d.count, subtotal: d.subtotal, unit })
        check(`${at}:   the free shipping bar moved on`, !!d.bar && d.bar.fill > bar1 + 0.01, { was: bar1, now: d.bar })
        check(`${at}:   the header's count says 2`, d.headerCount === null || /2/.test(d.headerCount), d.headerCount)
        const bar2 = d.bar?.fill ?? 0

        /* minus */
        const minus = await page.$("cart-notification#minicart_wrapper .minicart-body .items > .cart-item button[name=minus]")
        await click(tab, minus)
        await waitFor(page, () => document.querySelector("cart-notification#minicart_wrapper .minicart-body .items > .cart-item input.quantity-input")?.value === "1")
        await sleep(900)
        d = await page.evaluate(readDrawer)
        check(`${at}: - makes it one again, the subtotal and the bar go back`, d.lines[0]?.q === 1 && d.count === 1 && d.subtotal === unit && !!d.bar && d.bar.fill < bar2 - 0.01, { lines: d.lines, subtotal: d.subtotal, bar: d.bar })

        /* addon */
        await waitFor(page, () => document.querySelectorAll("cart-notification#minicart_wrapper .cart-rec__track > *").length > 0, 6000)
        const rec = await page.$("cart-notification#minicart_wrapper .cart-rec__track .cart-rec__add:not([disabled])")
        if (!rec) check(`${at}: a product under "You may also like" can be added`, false, { recs: d.recs })
        else {
          const recName = await rec.evaluate((b) => (b.closest(".cart-rec__track > *")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60))
          await click(tab, rec)
          await waitFor(page, () => document.querySelectorAll("cart-notification#minicart_wrapper .minicart-body .items > .cart-item").length === 2)
          await sleep(1200)
          d = await page.evaluate(readDrawer)
          check(`${at}: a product under "You may also like" is added from the drawer`, d.lines.length === 2 && d.count === 2 && d.subtotal > unit && d.open, { rec: recName, lines: d.lines, count: d.count, subtotal: d.subtotal })
        }
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `${template}-${width}-drawer.png`) })
        const two = d.subtotal

        /* remove */
        const remove = await page.$("cart-notification#minicart_wrapper .minicart-body .items > .cart-item mini-cart-remove-button a")
        const lines0 = d.lines.length
        await click(tab, remove)
        await waitFor(page, (n) => document.querySelectorAll("cart-notification#minicart_wrapper .minicart-body .items > .cart-item").length === n - 1, 8000, lines0)
        await sleep(900)
        d = await page.evaluate(readDrawer)
        check(`${at}: remove takes the line out, the subtotal follows`, d.lines.length === lines0 - 1 && (lines0 === 1 || (d.subtotal < two && d.subtotal > 0)), { lines: d.lines, subtotal: d.subtotal, was: two })

        /* close */
        const close = await page.$("cart-notification#minicart_wrapper .close-cart-button")
        await click(tab, close)
        await waitFor(page, () => !document.documentElement.classList.contains("open-drawer"))
        await sleep(700)
        d = await page.evaluate(readDrawer)
        const closed = await page.evaluate(readPage)
        check(`${at}: the close button closes it, and the page is as it was`, !d.open && !d.held && !d.onScreen && closed.width === before.width && same(before.header, closed.header) && same(before.title, closed.title), { open: d.open, held: d.held, rect: d.rect, closed, before })
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }))
        await sleep(500)
        await dismiss(page)
        if (tab.phone) { await page.touchscreen.touchStart(40, 600); await page.touchscreen.touchMove(40, 450); await page.touchscreen.touchMove(40, 300); await page.touchscreen.touchEnd() } else { await page.mouse.move(60, 400); await page.mouse.wheel({ deltaY: 300 }) }
        await sleep(600)
        check(`${at}:   and scrolls again`, (await page.evaluate(() => scrollY)) > 50, await page.evaluate(() => { const h = document.elementFromPoint(60, 400); const c = h && getComputedStyle(h); return { y: scrollY, html: document.documentElement.className, body: document.body.className, over: h ? h.localName + "." + String(h.className).slice(0, 80) + " in " + (h.closest("[id]")?.id ?? "") + " " + c.position + " " + c.pointerEvents : null, max: document.documentElement.scrollHeight - innerHeight, overflow: getComputedStyle(document.documentElement).overflowY + "/" + getComputedStyle(document.body).overflowY } }))
        /* Back to the top, once a phone's fling has run out, with the header back in its place. */
        for (let i = 0; i < 12; i++) { await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await sleep(400); if (await page.evaluate(() => scrollY === 0 && (document.getElementById("cart-icon-bubble")?.getBoundingClientRect().top ?? 0) >= 0)) break }
        await sleep(600)

        /* checkout: open it again from the header, then Checkout. */
        if (d.lines.length === 0) { const again = await page.$("main button[name=add]:not([disabled])"); await click(tab, again) }
        else {
          const icons = await page.$$("#cart-icon-bubble, .minicart__action, header a[href$='/cart']")
          for (const icon of icons) { const box = await icon.boundingBox(); if (box && box.width > 8 && box.height > 8 && box.y >= 0 && box.y < (tab.phone ? 844 : 800)) { await click(tab, icon); break } }
        }
        const reopened = await waitFor(page, () => document.documentElement.classList.contains("open-drawer"), 6000)
        check(`${at}: the header's cart opens the drawer again`, !!reopened, { url: page.url().replace(base, ""), icons: await page.evaluate(() => [...document.querySelectorAll("a[href$='/cart'], .minicart__action")].map((e) => { const r = e.getBoundingClientRect(); return (e.id || e.className).toString().slice(0, 40) + " " + Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height) + " in " + (e.closest("header, [class*=mobile-nav], [class*=navigation-bar]")?.localName ?? "?") })) })
        await sleep(700)
        const btn = await page.$("cart-notification#minicart_wrapper [name=checkout]")
        if (reopened && btn) {
          posts.length = 0
          const gone = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => null)
          await click(tab, btn)
          await gone
          /* The drawer's form posts /cart with `checkout`; the website answers with its own checkout and the lines (the checkout itself is the app's, not this server's). */
          const hop = posts.find((p) => p.path === "/cart")
          const to = hop?.to ? new URL(hop.to, base) : null
          check(`${at}: Checkout goes on to the website's own checkout, with the lines`, !!to && to.origin === base && to.pathname === "/checkout" && to.searchParams.has("items") && hop.status === 303, { posts, landed: page.url().replace(base, "") })
        } else check(`${at}: Checkout is in the drawer`, false, { reopened, btn: !!btn })
        /* The checkout itself is the app's, not this server's: its 404 here is not the theme's. */
        const lost = [...new Set([...tab.lost, ...missing])].filter((l) => !/\/checkout/.test(l))
        const errors = tab.errors.filter((e) => !/\/checkout|status of 404 \(Not Found\).*checkout/.test(e))
        check(`${at}: no console error, no page error`, errors.length === 0, errors.slice(0, 5))
        check(`${at}: no file missing`, lost.length === 0, lost.slice(0, 8))
      } catch (e) {
        check(`${at}: the journey ran`, false, String(e.stack ?? e).slice(0, 400))
      } finally {
        await tab.ctx.close().catch(() => {})
      }
    }

    /* The home, a product and the cart page with something in the cart. */
    console.log(`\n${template}: pages\n`)
    cart = auditCart(built)
    for (const width of WIDTHS) {
      const tab = await openTab(browser, width)
      await tab.page.setCookie({ name: "__cart", value: "2", url: base })
      try {
        for (const [name, path] of [["home", "/"], ["a product", `/products/${slug}`], ["the cart page", "/cart"]]) {
          tab.errors.length = 0; tab.lost.length = 0; missing.length = 0
          await tab.page.goto(base + path, { waitUntil: "load" })
          await sleep(1800)
          const seen = await tab.page.evaluate(() => ({ liquid: (document.documentElement.outerHTML.match(/Liquid error[^<]{0,120}|Template error[^>]{0,120}/) || [null])[0], main: !!document.querySelector("main#MainContent"), overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, lines: document.querySelectorAll("main .cart-item, main tr.cart-item, main [id^=CartItem]").length, undefinedEls: [...new Set([...document.querySelectorAll(":not(:defined)")].map((e) => e.localName))].slice(0, 6) }))
          const lost = [...new Set([...tab.lost, ...missing])]
          check(`${template} ${width}, ${name}: no console error, nothing missing, no Liquid error`, tab.errors.length === 0 && lost.length === 0 && !seen.liquid && seen.main, { errors: tab.errors.slice(0, 4), lost: lost.slice(0, 6), seen })
          check(`${template} ${width}, ${name}: no sideways scroll`, !seen.overflowX)
          if (path === "/cart") {
            check(`${template} ${width}, the cart page shows the cart`, cart.length > 0 && seen.lines > 0, { cart: cart.length, seen })
            if (SHOTS) await tab.page.screenshot({ path: join(SHOTS, `${template}-${width}-cart-page.png`) })
          }
        }
      } catch (e) {
        check(`${template} ${width}: the pages opened`, false, String(e.stack ?? e).slice(0, 300))
      } finally {
        await tab.ctx.close().catch(() => {})
      }
    }
  } finally {
    server.close()
  }
}

try {
  for (const t of TEMPLATES) await one(t)
} finally {
  await browser.close()
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
