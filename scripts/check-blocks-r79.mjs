/**
 * ===========================================================================
 *  ROUND 79 (e3): THE OWNER'S CHANGED AND NEW PRODUCT BLOCKS, IN CHROMIUM
 * ===========================================================================
 *   npx tsx scripts/check-blocks-r79.mjs
 *     TEMPLATES=merch,clothing,default   which Materia templates
 *     OUT=/dir                            also a screenshot of each page there
 *
 * The blocks whose settings the owner changed (Badges, Benefits stack, Buy
 * buttons, Price, Title) and the three new ones (Benefit bullets, Delivery
 * timeline, Social proof badge), each with Add block's defaults, drawn as a
 * live website draws them, three ways:
 *
 *   details   the product page's Product information on theme blocks with
 *             the blocks inside its static Product details block (how the
 *             base templates and installed stores keep them)
 *   flat      the same section with the blocks at its own level (how the
 *             owner's new templates keep them)
 *   featured  Featured product on theme blocks, on home, with the blocks
 *
 * At 1440 and 390, each page is read for: console errors and uncaught
 * exceptions, "Liquid error", the page wider than the window, and each
 * block: drawn (one element per type, taller than 0), inside the window, no
 * icon wider than 64px, and the new blocks' own parts styled (their
 * stylesheet applied). Prints one line per finding and exits 1 on any.
 */
import { createRequire } from "node:module"
import { readFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts } from "../lib/storelib-theme/compat/script-order.ts"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const TEMPLATES = (process.env.TEMPLATES ?? "merch,clothing,default").split(",")
const OUT = process.env.OUT ?? null
if (OUT) mkdirSync(OUT, { recursive: true })
const TYPES = ["title", "badges", "price", "proof_badge", "benefit_bullets", "benefits_stack", "delivery_timeline", "buy_buttons"]
const NEW = new Set(["benefit_bullets", "delivery_timeline", "proof_badge"])
const BLOCKS = join("theme-packages", "materia", "base", "blocks")
const defaults = (type) => {
  const m = readFileSync(join(BLOCKS, `${type}.liquid`), "utf8").match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/)
  const out = {}
  for (const f of JSON.parse(m[1]).settings ?? []) if (f.id && f.default !== undefined) out[f.id] = f.default
  return out
}
const blocks = () => TYPES.map((type, i) => ({ id: `r79_${type}_${i}`, type, settings: defaults(type) }))
const asLive = (html) => calmerScripts(withLcpHint(withSizedMedia(readierFirstLoad(html).html).html).html).html
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let findings = 0
const find = (where, what) => { findings++; console.log(`  FAIL  ${where}  ${what}`) }
const browser = await chromium.launch()
try {
  for (const template of TEMPLATES) {
    const imported = await importTemplate(`materia/${template}`)
    const built = auditSite(imported, template, false, { own: true })
    const original = JSON.parse(JSON.stringify(built.site.pages))
    const product = built.site.products.find((p) => (p.settings.options ?? []).length) ?? built.site.products[0]
    const productPath = `/products/${product.settings.slug}`
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", template), { post: asLive })
    const variants = {
      details: () => {
        const pages = JSON.parse(JSON.stringify(original))
        const at = pages.product.findIndex((s) => /^main-product/.test(s.type))
        pages.product[at] = { id: pages.product[at].id, type: "main-product-tb", settings: {}, blocks: [{ id: "product-details", type: "_product-details", static: true, settings: {}, blocks: blocks() }] }
        return [pages, productPath, pages.product[at].id]
      },
      flat: () => {
        const pages = JSON.parse(JSON.stringify(original))
        const at = pages.product.findIndex((s) => /^main-product/.test(s.type))
        pages.product[at] = { id: pages.product[at].id, type: "main-product-tb", settings: {}, blocks: blocks() }
        return [pages, productPath, pages.product[at].id]
      },
      featured: () => {
        const pages = JSON.parse(JSON.stringify(original))
        const header = pages.home.filter((s) => s.group === "header")
        const rest = pages.home.filter((s) => s.group !== "header")
        const section = { id: "r79_featured", type: "featured-product-tb", settings: { product: product.settings.slug }, blocks: blocks() }
        pages.home = [...header, section, ...rest]
        return [pages, "/", section.id]
      },
    }
    try {
      for (const [name, make] of Object.entries(variants)) {
        const [pages, path, sid] = make()
        built.site.pages = pages
        for (const [w, h] of [[1440, 900], [390, 844]]) {
          const where = `${template} ${name} ${w}`.padEnd(24)
          const context = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
          const page = await context.newPage()
          await page.addInitScript("window.__name = function (f) { return f }")
          const errors = []
          page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)) })
          page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 200)))
          await page.goto(base + path, { waitUntil: "load", timeout: 90000 })
          await sleep(1200)
          const r = await page.evaluate(({ sid, types, fresh }) => {
            const vw = document.documentElement.clientWidth
            const sec = document.getElementById(`shopify-section-${sid}`)
            const out = { liquid: /Liquid error/.test(document.documentElement.outerHTML), wide: document.documentElement.scrollWidth - vw, section: !!sec, blocks: {} }
            for (const t of types) {
              const els = sec ? [...sec.querySelectorAll(`[data-mt-type="${t}"]`)] : []
              const el = els[0]
              if (!el) { out.blocks[t] = null; continue }
              const kids = [...el.querySelectorAll("*")].filter((k) => getComputedStyle(k).display !== "none")
              const box = kids.reduce((b, k) => { const r = k.getBoundingClientRect(); return r.width && r.height ? { l: Math.min(b.l, r.left), r: Math.max(b.r, r.right), h: b.h + 0 } : b }, { l: Infinity, r: -Infinity, h: 0 })
              const own = el.getBoundingClientRect()
              const icons = [...el.querySelectorAll("svg")].map((s) => s.getBoundingClientRect()).filter((b) => b.width > 0).map((b) => Math.round(b.width))
              const styled = !fresh.includes(t) ? true
                : t === "benefit_bullets" ? !!el.querySelector(".bb__list") && getComputedStyle(el.querySelector(".bb__list")).display === "grid"
                : t === "proof_badge" ? !!el.querySelector(".pbg__pill") && getComputedStyle(el.querySelector(".pbg__pill")).borderRadius !== "0px"
                : !!el.querySelector(".dtl__steps") && getComputedStyle(el.querySelector(".dtl__steps")).display === "grid"
              out.blocks[t] = { count: els.length, height: Math.round(own.height), left: Math.round(box.l), right: Math.round(box.r), vw, maxIcon: icons.length ? Math.max(...icons) : 0, styled, text: el.textContent.replace(/\s+/g, " ").trim().slice(0, 60) }
            }
            return out
          }, { sid, types: TYPES, fresh: [...NEW] })
          if (OUT) await page.screenshot({ path: join(OUT, `${template}-${name}-${w}.png`), fullPage: false, clip: undefined }).catch(() => {})
          if (OUT) { const el = await page.$(`#shopify-section-${sid}`); if (el) await el.screenshot({ path: join(OUT, `${template}-${name}-${w}-section.png`) }).catch(() => {}) }
          await context.close()
          let bad = 0
          const fail = (what) => { bad++; find(where, what) }
          for (const e of errors) fail(`console: ${e}`)
          if (r.liquid) fail("Liquid error on the page")
          if (r.wide > 1) fail(`page ${r.wide}px wider than the window`)
          if (!r.section) fail("section not drawn")
          for (const t of TYPES) {
            const b = r.blocks[t]
            if (!b) { fail(`${t}: not drawn`); continue }
            if (b.count !== 1) fail(`${t}: drawn ${b.count} times`)
            /* Badges draws nothing for a product with no sale or badge to show (clothing's and default's first product). */
            if (b.height <= 0 && (t !== "badges" || b.text)) fail(`${t}: 0px tall${b.text ? ` with "${b.text}"` : ""}`)
            if (b.left < -1 || b.right > b.vw + 1) fail(`${t}: ${b.left}..${b.right} outside 0..${b.vw}`)
            if (b.maxIcon > 64) fail(`${t}: an icon ${b.maxIcon}px wide`)
            if (!b.styled) fail(`${t}: its stylesheet did not apply`)
          }
          if (!bad) console.log(`  ok    ${where}  ${TYPES.map((t) => `${t} ${r.blocks[t]?.height}`).join(", ")}`)
          if (process.env.DEBUG) for (const t of NEW) console.log(`        ${t}: ${JSON.stringify(r.blocks[t])}`)
        }
      }
    } finally {
      server.close()
    }
  }
} finally {
  await browser.close()
}
console.log(`\nround 79 blocks: ${findings} findings`)
if (findings) process.exit(1)
