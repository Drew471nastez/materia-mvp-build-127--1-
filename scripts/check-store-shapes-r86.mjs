/**
 * ===========================================================================
 *  ROUND 86: REAL STORE SHAPES ON EVERY TEMPLATE, MEASURED IN CHROMIUM
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-store-shapes-r86.mjs
 *     TEMPLATES=merch,clothing   only these (all by default)
 *     SHAPES=none,many,variants  store shapes (scripts/check-store-data-r86.mjs shaped())
 *     WIDTHS=390
 *
 * The pages drawn as the live route draws them, for a store with no
 * products, with 200 products whose titles are long, and with a product of
 * 120 variants, and measured once scrolled through: a page wider than the
 * window (and what pushes it), a section that takes room on screen with
 * nothing in it (no words, no picture, no control), and a card or title
 * whose words run out of their box.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { shaped } from "./check-store-data-r86.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "390").split(",").map(Number).filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug)))
const SHAPES = (process.env.SHAPES ?? "none,many,variants").split(",")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const READ = () => {
  const sel = (n) => n.tagName.toLowerCase() + (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : "")
  const where = (n) => (n.closest("[id^=shopify-section-]")?.id ?? "").replace("shopify-section-", "")
  const out = []
  const de = document.documentElement
  if (de.scrollWidth > innerWidth + 1) {
    const clipped = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true } return false }
    const wide = [...document.body.querySelectorAll("*")].filter((n) => { const r = n.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !clipped(n) }).slice(0, 3)
    out.push(["wider than the window", `${de.scrollWidth}px: ${wide.map((n) => `${where(n)} ${sel(n)}`).join(", ")}`])
  }
  for (const s of document.querySelectorAll("[id^=shopify-section-]")) {
    const r = s.getBoundingClientRect()
    if (r.height < 120 || getComputedStyle(s).display === "none") continue
    const text = (s.innerText || "").trim()
    const media = [...s.querySelectorAll("img,svg,video,iframe,picture,canvas,input,button,select,textarea")].some((n) => { const b = n.getBoundingClientRect(); return b.width > 8 && b.height > 8 })
    if (!text && !media) out.push(["empty section", `${s.id.replace("shopify-section-", "")} ${Math.round(r.height)}px`])
  }
  /* Words that run out of their box sideways, in a title or a price. */
  for (const n of document.querySelectorAll("h1,h2,h3,h4,[class*=title],[class*=price]")) {
    const b = n.getBoundingClientRect()
    if (!b.width || n.scrollWidth <= n.clientWidth + 2) continue
    const c = getComputedStyle(n)
    if (c.overflowX !== "visible" || c.textOverflow === "ellipsis" || c.whiteSpace === "nowrap") continue
    const p = n.parentElement?.getBoundingClientRect()
    if (p && b.right <= p.right + 1) continue
    out.push(["words out of their box", `${where(n)} ${sel(n)} ${n.scrollWidth}>${n.clientWidth}`])
    if (out.length > 12) break
  }
  return out
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const rows = []
try {
  for (const t of TEMPLATES) {
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
    for (const shape of SHAPES) {
      const built = auditSite(imported, t.template, false, { own: false })
      shaped(built, shape)
      const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template))
      const tab = await browser.newPage()
      try {
        for (const w of WIDTHS) {
          await tab.setViewport({ width: w, height: 844 })
          const paths = ["/", "/collections/all"]
          if (built.site.products[0]) paths.push(String(built.site.products[0].settings.url))
          for (const path of paths) {
            try {
              await tab.goto(`${base}${path}`, { waitUntil: "load", timeout: 60000 })
              await tab.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) } scrollTo(0, 0) })
              await sleep(500)
              for (const [kind, detail] of await tab.evaluate(READ)) rows.push({ t: t.slug, shape, w, path: path.replace(/\/products\/.*/, "/products/x"), kind, detail })
            } catch (e) { rows.push({ t: t.slug, shape, w, path, kind: "failed", detail: String(e).slice(0, 120) }) }
          }
        }
      } finally { await tab.close(); server.close() }
    }
    console.error(`${t.slug} done`)
  }
} finally { await browser.close() }
for (const r of rows) console.log(`${r.t}\t${r.shape}\t${r.w}\t${r.path}\t${r.kind}\t${r.detail}`)
console.log(`${rows.length} findings`)
