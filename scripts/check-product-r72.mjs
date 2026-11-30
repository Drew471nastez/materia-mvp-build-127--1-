#!/usr/bin/env node
/**
 * ===========================================================================
 *  PRODUCT AND COMMERCE AFTER THE MATERIA 1.3.2.3 MERGE (round 72), IN CHROMIUM
 * ===========================================================================
 *   node scripts/check-product-r72.mjs [out dir]
 *
 * Clothing, Kurb Club Redline (rail) and Posters, drawn by the compat
 * engine's answer() from this checkout (scripts/check-product-r72-sites.ts),
 * live and as the builder's canvas draws them (design mode with the canvas
 * bridge). The store's cart answers are played in the page (the fixture
 * server keeps no cart), so what is measured is what the page sends and
 * what it does with the answer:
 *
 *   product    a variant picked on the product page changes the form's
 *              variant; Add to cart sends that variant to /cart/add.js and
 *              opens the cart drawer; the sticky column's file has bound
 *   quick view a card's quick view opens with the product in it
 *   featured   the home page's Featured product (Clothing) has its buy form
 *   rail       Redline: a garment opens the focus view, its Add to cart
 *              sends the chosen size; Try the look's quick add sends a piece
 *   canvas     the product page and the rail drawn again by the bridge (a
 *              setting changed): the sticky column's file runs for the new
 *              drawing, the rail's garments still open their focus view
 *
 * BEFORE=1 runs the canvas half with the bridge as it was (a script with an
 * address runs once) for the before numbers. Screenshots at deviceScaleFactor 2.
 */
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import os from "node:os"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const root = process.cwd()
const OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "product-r72-")))
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const work = fs.mkdtempSync(path.join(root, ".wb-probe", "product72-"))
const esbuild = path.join(root, "node_modules/.bin/esbuild")
let helper = path.join(root, "scripts/check-product-r72-sites.ts")
if (process.env.BEFORE === "1") {
  /* The bridge as it was: every script with an address runs once. */
  const src = fs.readFileSync(path.join(root, "lib/storelib-theme/compat/canvas-bridge.ts"), "utf8")
  const old = src.replace('var key = old.src && old.hasAttribute("data-sid") ? old.src + "#" + (++perSection) : (old.src || old.textContent);', "var key = old.src || old.textContent;")
  fs.writeFileSync(path.join(work, "bridge-before.ts"), old)
  const h = fs.readFileSync(helper, "utf8").replace('"../lib/storelib-theme/compat/canvas-bridge"', JSON.stringify(path.join(work, "bridge-before.ts")))
  helper = path.join(root, "scripts", `.check-product-r72-before-${process.pid}.ts`)
  fs.writeFileSync(helper, h)
}
try {
  execFileSync(esbuild, [helper, "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${path.join(work, "sites.mjs")}`], { cwd: root })
} finally {
  if (process.env.BEFORE === "1") fs.rmSync(helper, { force: true })
}
const { startSite } = await import(path.join(work, "sites.mjs"))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = { live: {}, canvas: {} }
let failed = 0
const check = (where, name, ok, detail) => { if (!ok) failed++; console.log(`  ${ok ? "ok  " : "FAIL"}  ${where}: ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`) }

const browser = await chromium.launch()

/* The cart's answers, played in the page: an add answers with the line, the cart with one item. */
async function playCart(page, sent, site) {
  await page.route(/\/cart\/add(\.js)?(\?|$)/, async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    const body = route.request().postData() ?? ""
    sent.push(body)
    let parsed = null
    try { parsed = JSON.parse(body) } catch {
      /* A product form posts multipart: its fields by name. */
      const fields = [...body.matchAll(/name="([^"]+)"\r?\n\r?\n([^\r\n]*)/g)]
      parsed = fields.length ? Object.fromEntries(fields.map((m) => [m[1], m[2]])) : Object.fromEntries(new URLSearchParams(body).entries())
    }
    const ans = await site.add(parsed)
    await route.fulfill({ status: ans.status, contentType: ans.type || "application/json", body: ans.body })
  })
  await page.route(/\/cart(\.js|\.json)(\?|$)/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ item_count: sent.length ? 1 : 0, items: sent.length ? [{ id: 1, quantity: 1 }] : [], total_price: sent.length ? 4000 : 0 }) }))
}

async function productPage(site, id, mode, slug) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
  const sent = []
  await playCart(page, sent, site)
  await page.goto(`${site.base}/products/${slug}`, { waitUntil: "networkidle", timeout: 60000 })
  await sleep(600)
  const r = await page.evaluate(() => {
    const sec = document.querySelector('[id^="shopify-section-"][id*="main"] .product-single, [id^="shopify-section-"] [class*="product-single"]')?.closest(".shopify-section")
      || [...document.querySelectorAll(".shopify-section")].find((s) => s.querySelector('script[src*="main-product-sticky"]'))
    const input = document.querySelector('form[action*="/cart/add"] input[name="id"]')
    return { section: sec?.id ?? null, bound: !!sec && sec.__mpStickyBound === true, ready: !!sec && sec.classList.contains("mp-sticky-ready") || !!sec?.classList.contains("mp-sticky-off"), variant: input?.value ?? null }
  })
  /* Pick another value of the first option (a pill or a dropdown). */
  const picked = await page.evaluate(() => {
    const form = document.querySelector('form[action*="/cart/add"]')
    const radio = [...document.querySelectorAll('variant-radios input[type="radio"], .product-form__input input[type="radio"], [data-option] input[type="radio"], input[type="radio"][name*="ption"]')].find((x) => !x.checked && !x.disabled && x.offsetParent !== null || !x.checked && !x.disabled)
    if (radio) { const label = document.querySelector(`label[for="${radio.id}"]`); (label || radio).click(); return "radio" }
    const sel = [...document.querySelectorAll('variant-selects select, .product-form__input select, select[name*="ption"]')].find((s) => s.options.length > 1)
    if (sel) { sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length; sel.dispatchEvent(new Event("change", { bubbles: true })); return "select" }
    return form ? "none" : "no form"
  })
  await sleep(700)
  const after = await page.evaluate(() => document.querySelector('form[action*="/cart/add"] input[name="id"]')?.value ?? null)
  const btn = page.locator('form[action*="/cart/add"] button[name="add"]:visible').first()
  let added = false
  if (await btn.count()) { await btn.click({ timeout: 5000 }).catch(() => {}); await sleep(1500); added = true }
  const drawer = await page.evaluate(() => ({ open: document.documentElement.classList.contains("open-minicart") || !!document.querySelector("cart-drawer[open], .drawer.active, #minicart_wrapper.active"), count: document.querySelector(".cart-count")?.textContent?.trim() ?? "" }))
  const shot = path.join(OUT, `${id}-${mode}-product.png`)
  if (mode === "live") {
    const p2 = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
    await p2.goto(`${site.base}/products/${slug}`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {})
    await sleep(500)
    await p2.screenshot({ path: shot.replace(".png", "-390.png") })
    await p2.close()
  }
  const res = { ...r, picked, variantAfter: after, added, sent: sent.slice(0, 2), drawer, errors }
  return { page, res }
}

for (const id of ["clothing", "rail", "posters"]) {
  for (const mode of ["live", "canvas"]) {
    if (process.env.BEFORE === "1" && mode === "live") continue
    console.log(`\n${id}, ${mode}\n`)
    const site = await startSite(id, { canvas: mode === "canvas" })
    const withOptions = site.products.find((p) => (p.options ?? []).length) ?? site.products[0]
    const { page, res } = await productPage(site, id, mode, withOptions.slug)
    out[mode][id] = { product: res }
    check(`${id} ${mode}`, "the sticky column's file has bound to the product section", res.bound, res)
    if (mode === "live") {
      check(`${id} ${mode}`, `picking a variant changes the form's variant (${res.picked})`, res.picked === "none" || (res.variantAfter && res.variantAfter !== res.variant), res)
      check(`${id} ${mode}`, "Add to cart sends the form's variant to the cart", res.sent.length > 0 && res.sent[0].includes(String(res.variantAfter)), res.sent)
      check(`${id} ${mode}`, "and the cart drawer opens", res.drawer.open, res.drawer)
    }
    check(`${id} ${mode}`, "no script error on the product page", res.errors.length === 0, res.errors)
    if (mode === "canvas" && res.section) {
      /* A setting changed: the builder sends the section's new drawing and the bridge swaps it in. */
      const pageHtml = await (await page.request.get(page.url())).text()
      const redraw = await page.evaluate(async ([sid, html]) => {
        const doc = new DOMParser().parseFromString(html, "text/html")
        const fresh = doc.getElementById(sid)
        const before = document.getElementById(sid)
        if (!fresh || !before) return { ok: false, why: "no section" }
        window.postMessage({ storelib: 1, type: "section", id: sid.replace("shopify-section-", ""), html: fresh.outerHTML }, "*")
        for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 100)); const now = document.getElementById(sid); if (now && now !== before) break }
        await new Promise((r) => setTimeout(r, 900))
        const now = document.getElementById(sid)
        return { ok: true, swapped: now !== before, bound: now.__mpStickyBound === true, ready: now.classList.contains("mp-sticky-ready") || now.classList.contains("mp-sticky-off") }
      }, [res.section, pageHtml])
      out.canvas[id].redraw = redraw
      check(`${id} canvas`, "drawn again by the bridge, the new product section is bound by its file again", redraw.swapped && redraw.bound && redraw.ready, redraw)
    }
    /* Home: quick view, featured product, the rail and Try the look. */
    await page.goto(`${site.base}/`, { waitUntil: "networkidle", timeout: 60000 })
    await sleep(800)
    const home = {}
    const qv = page.locator("button-quickview").first()
    if (mode === "live" && await qv.count()) {
      await qv.scrollIntoViewIfNeeded().catch(() => {})
      await qv.hover({ force: true }).catch(() => {})
      await qv.click({ force: true, timeout: 5000 }).catch(() => {})
      await sleep(2000)
      home.quickView = await page.evaluate(() => { const m = document.querySelector(".tingle-modal--visible"); return { open: !!m, product: !!m?.querySelector(".qv, form[action*='/cart/add']"), title: m?.querySelector("h1, h2, .qv__title")?.textContent?.trim()?.slice(0, 60) ?? "" } })
      check(`${id} ${mode}`, "a card's quick view opens with the product in it", home.quickView.open && home.quickView.product, home.quickView)
      if (home.quickView.open) await page.screenshot({ path: path.join(OUT, `${id}-quickview.png`) })
      await page.keyboard.press("Escape")
      await sleep(500)
    }
    if (id === "clothing") {
      home.featured = await page.evaluate(() => { const s = [...document.querySelectorAll(".shopify-section")].find((x) => /featured-product/.test(x.className) || x.querySelector('[class*="featured-product"]')); return { present: !!s, form: !!s?.querySelector('form[action*="/cart/add"]') } })
      check(`${id} ${mode}`, "the home page's Featured product has its buy form", home.featured.present && home.featured.form, home.featured)
    }
    if (id === "rail") {
      const sent = []
      await playCart(page, sent, site)
      if (mode === "canvas") {
        const homeHtml = await (await page.request.get(page.url())).text()
        home.railRedraw = await page.evaluate(async (html) => {
          const before = document.querySelector("boutique-rail")?.closest(".shopify-section")
          if (!before) return { ok: false }
          const doc = new DOMParser().parseFromString(html, "text/html")
          const fresh = doc.getElementById(before.id)
          if (!fresh) return { ok: false, why: "no fresh section" }
          window.postMessage({ storelib: 1, type: "section", id: before.id.replace("shopify-section-", ""), html: fresh.outerHTML }, "*")
          for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 100)); if (document.getElementById(before.id) !== before) break }
          await new Promise((r) => setTimeout(r, 900))
          return { ok: true, swapped: document.getElementById(before.id) !== before }
        }, homeHtml)
      }
      const g = page.locator("boutique-rail .brail__g:not(.brail__g--sample)").first()
      await g.scrollIntoViewIfNeeded().catch(() => {})
      await g.click({ timeout: 5000 }).catch(() => {})
      await sleep(1400)
      home.focus = await page.evaluate(() => { const f = document.querySelector(".brail__focus"); return { open: !!f && (f.open || f.hasAttribute("open")), title: f?.querySelector(".bf__title")?.textContent?.trim() ?? "" } })
      check(`${id} ${mode}`, `a garment opens the focus view${home.railRedraw ? " after the rail is drawn again" : ""}`, home.focus.open && !!home.focus.title, { focus: home.focus, redraw: home.railRedraw })
      if (home.focus.open) {
        await page.screenshot({ path: path.join(OUT, `rail-${mode}-focus.png`) })
        const pill = page.locator(".brail__focus .bf__val:not(.is-off)").first()
        if (await pill.count()) await pill.click({ timeout: 3000 }).catch(() => {})
        await page.locator(".brail__focus .bf__atc").first().click({ timeout: 5000 }).catch(() => {})
        await sleep(1500)
        /* In the canvas the builder answers the cart (canvas-cart.ts, CANVAS_REQUESTS, not in this page); tests/compat-cart-canvas.test.ts covers it. */
        if (mode === "live") check(`${id} ${mode}`, "the focus view's Add to cart sends the chosen garment", sent.length > 0, sent)
        await page.keyboard.press("Escape")
        await sleep(900)
      }
      const before = sent.length
      const ttl = page.locator(".ttl [data-add]:not([disabled])").first()
      if (await ttl.count()) {
        await ttl.scrollIntoViewIfNeeded().catch(() => {})
        await ttl.click({ timeout: 5000 }).catch(() => {})
        await sleep(900)
        const pickOpen = await page.evaluate(() => !!document.querySelector('.ttl [data-pick][aria-expanded="true"]'))
        if (pickOpen) { await page.locator(".ttl [data-opt-add]:visible").first().click({ timeout: 4000 }).catch(() => {}); await sleep(1200) }
        home.tryTheLook = { sentAfter: sent.length - before, pickOpen }
        if (mode === "live") check(`${id} ${mode}`, "Try the look: a piece's add sends it to the cart", sent.length > before, home.tryTheLook)
        else check(`${id} ${mode}`, "Try the look: a piece's options open in the canvas", home.tryTheLook.pickOpen || sent.length > before, home.tryTheLook)
        await page.screenshot({ path: path.join(OUT, `rail-${mode}-try-the-look.png`) })
      } else check(`${id} ${mode}`, "Try the look has a piece to add", false)
    }
    out[mode][id] = { ...out[mode][id], home }
    await page.close()
    site.close()
  }
}
await browser.close()
fs.rmSync(work, { recursive: true, force: true })
fs.writeFileSync(path.join(OUT, "result.json"), JSON.stringify(out, null, 2))
console.log(`\n${failed ? `${failed} failed` : "all passed"}; screenshots and result.json in ${OUT}`)
process.exit(failed ? 1 : 0)
