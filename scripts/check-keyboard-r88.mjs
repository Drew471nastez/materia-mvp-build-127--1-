/**
 * ===========================================================================
 *  ROUND 88: AN IMPORTED TEMPLATE BY KEYBOARD ALONE
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-keyboard-r88.mjs
 *     TEMPLATES=clothing,merch   only these (all of lib/themes/template-preview-versions.json by default)
 *     WIDTHS=390,1280
 *
 * Each template is served the way scripts/check-all-templates-r85.mjs serves
 * it (the compat engine's answer(), a cart behind /cart/add). On the home page
 * a keyboard user opens the cart, the phone menu and search with Enter, and
 * this records, for each:
 *
 *   opened   focus went into what opened (not left on the button or the page)
 *   trapped  for twenty Tabs focus never reaches the page behind it (main, footer)
 *   escape   Escape closed it
 *   back     focus is back on the button that opened it
 *
 * and on the collection page the same for quick view on the first card.
 * Prints one line per template, width and control.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { formFields } from "../lib/storelib-theme/compat/form-fields.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number).filter(Boolean)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

const CONTROLS = {
  cart: ["header a[href$='/cart']", ".shopify-section-group-header-group a[href$='/cart']", "#cart-icon-bubble", "[aria-controls*='cart' i]"],
  menu: ["header-drawer summary", ".header__icon--menu", ".nav-toggle", "header [aria-label*='menu' i]", ".shopify-section-group-header-group [aria-controls*='menu' i]", ".shopify-section-group-header-group button[class*='menu' i]", ".shopify-section-group-header-group [class*='hamburger' i]"],
  search: ["details-modal.header__search summary", ".shopify-section-group-header-group [aria-label='Search' i]", "header [aria-label='Search' i]", ".shopify-section-group-header-group [aria-label*='search' i]:not([href*='view='])", ".shopify-section-group-header-group a[href^='/search']"],
  "quick view": ["main [class*=quick-view i]:is(button, a, [role=button])", "main [class*=quickview i]:is(button, a, [role=button])", "main [data-quick-view]", "main button[aria-label*='quick' i]"],
}

async function visible(page, list) {
  for (const s of list) {
    for (const h of await page.$$(s).catch(() => [])) {
      const ok = await h.evaluate((n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 2 && r.height > 2 && cs.visibility !== "hidden" && +cs.opacity > 0.1 && !n.closest("[hidden], [aria-hidden='true'], [inert]") }).catch(() => false)
      if (ok) return h
    }
  }
  return null
}

/* Where focus is, and the open surface it is in. */
const WHERE = () => {
  const a = document.activeElement
  const d = (n) => (n ? n.localName + (n.id ? "#" + n.id : "") + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : "") : "none")
  return { el: d(a), body: !a || a === document.body || a === document.documentElement }
}

async function probe(page, name, handle) {
  await handle.evaluate((n) => { n.scrollIntoView({ block: "center" }); n.setAttribute("data-r88-trigger", ""); n.focus() })
  await sleep(150)
  const focused = await page.evaluate(() => document.activeElement?.hasAttribute("data-r88-trigger") ?? false)
  if (!focused) return { name, note: "button takes no focus" }
  await page.keyboard.press("Enter")
  await sleep(1200)
  const after = await page.evaluate(() => {
    const a = document.activeElement
    const t = document.querySelector("[data-r88-trigger]")
    const SURF = "dialog, [role=dialog], [aria-modal=true], cart-notification, cart-drawer, menu-drawer, details[open] > :not(summary), [class*=drawer], [class*=modal], [class*=quick-view i], [class*=quickview i], [class*=search-bar], [class*=predictive], [class*=nav-open], [popover]"
    const surf = a && a !== document.body ? a.closest(SURF) : null
    if (surf) surf.setAttribute("data-r88-surface", "")
    return { onTrigger: a === t, body: !a || a === document.body, inSurface: !!surf, surface: surf ? surf.localName + (surf.id ? "#" + surf.id : "") + "." + String(surf.className).trim().split(/\s+/)[0] : null, url: location.pathname }
  })
  if (after.url !== new URL(page.url()).pathname) return { name, note: "navigated" }
  const opened = !after.onTrigger && !after.body && after.inSurface
  let trapped = null
  let trail = []
  if (opened) {
    let out = 0
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab")
      await sleep(40)
      const inside = await page.evaluate(() => { const a = document.activeElement; const s = document.querySelector("[data-r88-surface]"); const behind = !a || a === document.body || (!s?.contains(a) && !!a.closest("main, footer, .shopify-section-group-footer-group, [id*=footer]")); const r = a?.getBoundingClientRect(); return { ok: !behind, at: a ? a.localName + "." + String(a.className).trim().split(/\s+/)[0] + " " + (a.closest("[id^=shopify-section-]")?.id ?? "") + (r ? " y" + Math.round(r.top) : "") : "none" } })
      if (!inside.ok) { out++; if (out <= 3) trail.push(inside.at) }
    }
    trapped = out === 0
  }
  const where1 = await page.evaluate(WHERE)
  await page.keyboard.press("Escape")
  await sleep(1200)
  const end = await page.evaluate(() => {
    const s = document.querySelector("[data-r88-surface]")
    const shown = (n) => { if (!n) return false; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return r.width > 2 && r.height > 2 && cs.visibility !== "hidden" && +cs.opacity > 0.1 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && !n.closest("[inert], [aria-hidden=true]") }
    const t = document.querySelector("[data-r88-trigger]")
    return { stillShown: shown(s), back: document.activeElement === t, at: document.activeElement ? document.activeElement.localName + "." + String(document.activeElement.className).trim().split(/\s+/)[0] : "none" }
  })
  await page.evaluate(() => { document.querySelectorAll("[data-r88-trigger], [data-r88-surface]").forEach((n) => { n.removeAttribute("data-r88-trigger"); n.removeAttribute("data-r88-surface") }) })
  return { name, opened, focusAfterEnter: after.onTrigger ? "on button" : after.body ? "page" : after.surface ?? "outside a surface", trapped, tabEnd: where1.el, trail, escape: opened ? !end.stillShown : null, back: end.back, focusAfterEscape: end.at }
}

async function drawTemplate(browser, t) {
  const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
  const built = auditSite(imported, t.template, false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const carts = new Map()
  const sidOf = (cookie) => /(?:^|;\s*)__sid=([^;]+)/.exec(cookie)?.[1] ?? ""
  const route = (url, req, res) => {
    if (url.pathname === "/api/public/site-release") { res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); return true }
    if (req.method === "GET" && /^\/cart(?:[/?]|$)/.test(url.pathname) && req.headers["sec-fetch-dest"] === "document") {
      ;(async () => {
        const out = await answer(built.site, { method: "GET", path: url.pathname, query: url.searchParams, body: null, cart: carts.get(sidOf(String(req.headers.cookie ?? ""))) ?? [] })
        res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type })
        res.end(out.body)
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
      const out = await answer(built.site, { method: "POST", path: url.pathname, query: url.searchParams, body, cart: carts.get(sid) ?? [], ajax })
      if (out.cart) carts.set(sid, out.cart)
      res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type })
      res.end(typeof out.body === "string" ? out.body : Buffer.from(out.body))
    })().catch((e) => { res.writeHead(500); res.end(String(e)) })
    return true
  }
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), { route, cart: (cookie) => carts.get(sidOf(cookie)) ?? [] })
  const rows = []
  try {
    for (const width of WIDTHS) {
      const phone = width < 700
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      await page.setViewport(phone ? { width, height: 844, isMobile: true, hasTouch: true } : { width, height: 860 })
      await page.evaluateOnNewDocument("window.__name = (f) => f")
      page.setDefaultNavigationTimeout(90000)
      await page.setCookie({ name: "__sid", value: Math.random().toString(36).slice(2), domain: new URL(base).hostname, path: "/" })
      await page.goto(base + "/", { waitUntil: "load" })
      await sleep(1500)
      for (const name of ["cart", "menu", "search"]) {
        if (name === "menu" && !phone) continue
        const h = await visible(page, CONTROLS[name])
        rows.push({ width, ...(h ? await probe(page, name, h).catch((e) => ({ name, note: String(e).slice(0, 120) })) : { name, note: "no button found" }) })
        await page.goto(base + "/", { waitUntil: "load" })
        await sleep(1200)
      }
      await page.goto(base + "/collections/all", { waitUntil: "load" })
      await sleep(1500)
      const q = await visible(page, CONTROLS["quick view"])
      rows.push({ width, ...(q ? await probe(page, "quick view", q).catch((e) => ({ name: "quick view", note: String(e).slice(0, 120) })) : { name: "quick view", note: "no button found" }) })
      await ctx.close()
    }
  } finally {
    server.close()
  }
  return rows
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
try {
  for (const t of TEMPLATES) {
    let rows
    try { rows = await drawTemplate(browser, t) } catch (e) { console.log(`${t.slug}: could not be drawn ${String(e).slice(0, 200)}`); continue }
    for (const r of rows) console.log(`${t.slug.padEnd(18)} @${String(r.width).padEnd(5)} ${r.name.padEnd(11)} ${r.note ? r.note : `opened=${r.opened} (${r.focusAfterEnter}) trapped=${r.trapped}${r.trail?.length ? " out:" + r.trail.join(" / ") : ""} escape=${r.escape} back=${r.back} (${r.focusAfterEscape})`}`)
  }
} finally {
  await browser.close()
}
