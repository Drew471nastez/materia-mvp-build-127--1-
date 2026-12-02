/**
 * ===========================================================================
 *  ROUND 79 (e1): THE OWNER'S NEW MATERIA EXPORT, OPENED IN CHROMIUM
 * ===========================================================================
 *   npx tsx scripts/check-materia-export-r79.mjs
 *     TEMPLATES=merch,clothing,default   which Materia templates
 *     OUT=/path/file.json                 also write every measurement there
 *     BEFORE=/path/file.json              compare with an earlier OUT (the theme before the merge)
 *
 * Draws each template as a live website draws it (the compat engine's
 * answer(), with the route's own changes), opens home, a product, a
 * collection and the cart at 1280 and at 390, and reads in each page:
 *
 *   errors     console errors and uncaught exceptions
 *   missing    the theme's own files that answered 404
 *   liquid     "Liquid error" anywhere in the page
 *   header     the header's top and height
 *   main       <main>'s height, and the page's full height
 *   wide       the page wider than the window (a sideways scroll)
 *   dupes      stylesheet copies switched on twice
 *   sheets     placeholders.css and compact-select.css linked
 *
 * With BEFORE, each page's header height may not move and its height may move
 * by no more than 4%: the merge changes details, not the layout.
 */
import puppeteer from "puppeteer-core"
import { readFileSync, writeFileSync } from "node:fs"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { join } from "node:path"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,default").split(",")
const BEFORE = process.env.BEFORE ? JSON.parse(readFileSync(process.env.BEFORE, "utf8")) : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const report = (name, ok, detail) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 600)}`}`)
}
const asLive = (html) => calmerScripts(withLcpHint(withSizedMedia(readierFirstLoad(html).html).html).html).html
const results = {}
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
try {
  for (const template of TEMPLATES) {
    const imported = await importTemplate(`materia/${template}`)
    const built = auditSite(imported, template, false, { own: true })
    const product = `/products/${built.site.products[0].settings.slug}`
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", template), { post: asLive })
    try {
      for (const [label, viewport] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
        console.log(`\n${template}, ${label}\n`)
        for (const [name, path] of [["home", "/"], ["product", product], ["collection", "/collections/all"], ["cart", "/cart"]]) {
          const page = await browser.newPage()
          await page.setViewport(viewport)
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
            const hrefs = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute("href") || "")
            return {
              liquid: /Liquid error/.test(document.documentElement.outerHTML),
              header: hb ? { top: Math.round(hb.top), height: Math.round(hb.height) } : null,
              main: main ? Math.round(main.getBoundingClientRect().height) : 0,
              height: document.documentElement.scrollHeight,
              wide: document.documentElement.scrollWidth - window.innerWidth,
              dupes: [...live].filter(([, n]) => n > 1).map(([k]) => k.split("/").pop()),
              sheets: ["placeholders.css", "compact-select.css"].filter((s) => hrefs.some((h) => h.includes(s))).length,
            }
          })
          const key = `${template} ${label} ${name}`
          results[key] = { ...r, errors, missing }
          report(`${name}: no console error or exception`, errors.length === 0, errors.slice(0, 4))
          report(`${name}: the theme's files all answer`, missing.length === 0, missing.slice(0, 6))
          report(`${name}: no Liquid error`, !r.liquid)
          report(`${name}: header at the top with a height, <main> drawn`, !!r.header && r.header.top >= 0 && r.header.top < 120 && r.header.height > 20 && r.main > 200, { header: r.header, main: r.main })
          report(`${name}: no sideways scroll`, r.wide <= 0, r.wide)
          report(`${name}: one live copy per stylesheet`, r.dupes.length === 0, r.dupes)
          if (BEFORE?.[key]) {
            const b = BEFORE[key]
            report(`${name}: the header's height as before`, b.header?.height === r.header?.height, { before: b.header, now: r.header })
            report(`${name}: the page's height within 4% of before`, Math.abs(r.height - b.height) <= b.height * 0.04, { before: b.height, now: r.height })
            report(`${name}: no console error that was not there before`, errors.every((e) => b.errors.includes(e)), errors.filter((e) => !b.errors.includes(e)))
          }
          await page.close()
        }
      }
    } finally {
      server.close()
    }
  }
} finally {
  await browser.close()
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(results, null, 1))
console.log(failures ? `\n${failures} failed` : "\nall passed")
process.exit(failures ? 1 : 0)
