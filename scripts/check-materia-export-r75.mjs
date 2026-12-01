/**
 * ===========================================================================
 *  ROUND 75: THE OWNER'S NEW MATERIA LAYOUT, OPENED IN CHROMIUM
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-materia-export-r75.mjs
 *     TEMPLATE=clothing   which Materia template
 *
 * The export split layout/theme.liquid into snippets (head-guards, head-meta,
 * head-scripts, body-end...). This draws a template as a live website draws
 * it (the compat engine's answer(), served with the route's own changes),
 * opens home, a product, a collection and the cart on a desktop and on a
 * 390px phone, and reads in each page:
 *
 *   errors     console errors and uncaught exceptions
 *   missing    the theme's own files that answered 404
 *   liquid     "Liquid error" anywhere in the page
 *   header     the header on screen at the top, with a height
 *   main       <main> with a height
 *   wide       the page wider than the window (a sideways scroll)
 *   dupes      stylesheet copies left switched on twice (one live copy each)
 *   vars       --page-width read from the variables' style block
 */
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { join } from "node:path"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATE = process.env.TEMPLATE ?? "clothing"
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const report = (name, ok, detail) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 600)}`}`)
}
const asLive = (html) => calmerScripts(withLcpHint(withSizedMedia(readierFirstLoad(html).html).html).html).html

const imported = await importTemplate(`materia/${TEMPLATE}`)
const built = auditSite(imported, TEMPLATE, false, { own: true })
const product = `/products/${built.site.products[0].settings.slug}`
const { base, server } = await serve(built, join("scripts", "theme-templates", "products", TEMPLATE), { post: asLive })
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const results = {}
try {
  for (const [label, viewport] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
    console.log(`\n${label}\n`)
    for (const [name, path] of [["home", "/"], ["product", product], ["collection", "/collections/all"], ["cart", "/cart"]]) {
      const page = await browser.newPage()
      await page.setViewport(viewport)
      /* tsx names functions with a __name helper; Storelib's own scripts written from functions (their toString) carry it here, never in the built site. */
      await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
      const errors = [], missing = []
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)) })
      page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 200)))
      page.on("response", (r) => { if (r.status() === 404 && new URL(r.url()).pathname.startsWith("/__asset/")) missing.push(new URL(r.url()).pathname) })
      await page.goto(base + path, { waitUntil: "load", timeout: 60000 })
      await sleep(1500)
      const r = await page.evaluate(() => {
        const header = document.querySelector("header.header, #materia-header, .section-header")
        const hb = header ? header.getBoundingClientRect() : null
        const main = document.getElementById("MainContent")
        const live = new Map()
        for (const l of document.querySelectorAll('link[rel="stylesheet"]')) {
          if (l.disabled || l.hasAttribute("data-sl") || l.media === "print") continue
          const k = (l.getAttribute("href") || "").replace(/^https?:/, "")
          live.set(k, (live.get(k) || 0) + 1)
        }
        return {
          liquid: /Liquid error/.test(document.documentElement.outerHTML),
          header: hb ? { top: Math.round(hb.top), height: Math.round(hb.height) } : null,
          main: main ? Math.round(main.getBoundingClientRect().height) : 0,
          wide: document.documentElement.scrollWidth - window.innerWidth,
          dupes: [...live].filter(([, n]) => n > 1).map(([k]) => k.split("/").pop()),
          vars: getComputedStyle(document.documentElement).getPropertyValue("--page-width").trim(),
          background: [...document.querySelectorAll("style[data-page-background]")].length,
        }
      })
      results[`${label} ${name}`] = { ...r, errors, missing }
      report(`${name}: no console error or exception`, errors.length === 0, errors.slice(0, 4))
      report(`${name}: the theme's files all answer`, missing.length === 0, missing.slice(0, 6))
      report(`${name}: no Liquid error, the page background set first`, !r.liquid && r.background === 1)
      report(`${name}: header at the top with a height, <main> drawn`, !!r.header && r.header.top >= 0 && r.header.top < 120 && r.header.height > 20 && r.main > 200, { header: r.header, main: r.main })
      report(`${name}: no sideways scroll`, r.wide <= 0, r.wide)
      report(`${name}: one live copy per stylesheet`, r.dupes.length === 0, r.dupes)
      report(`${name}: the theme's variables reach the page`, r.vars !== "", r.vars)
      await page.close()
    }
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failures ? `\n${failures} failed` : "\nall passed")
process.exit(failures ? 1 : 0)
