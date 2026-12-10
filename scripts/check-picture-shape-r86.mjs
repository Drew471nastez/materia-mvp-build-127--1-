/**
 * ===========================================================================
 *  ROUND 86: A TEMPLATE'S PICTURES AT THEIR SHAPE ON AN INSTALLED WEBSITE
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-picture-shape-r86.mjs
 *     TEMPLATES=merch,clothing   only these (all by default)
 *     WIDTHS=1280,390
 *     MODE=both|live            live only: just the installed website, measured against the pictures' files
 *
 * The marketplace preview, the covers and every round's crawl draw a
 * template with each picture's real width and height read from its file
 * (scripts/theme-templates/site.ts imageSize). An installed website does
 * not: its pictures are stored by the import under the hash of their bytes
 * (lib/themes/imported-theme-store.ts) and a creator's own uploads under the
 * time (components/website-builder/editor/image-picker.tsx), neither name
 * saying a size, and the live route and the builder's canvas pass no
 * imageSize, so every picture setting was an image object 1600 by 1600.
 *
 * Here each template's home page is drawn both ways through the live
 * route's steps, every picture's file loaded, and each section's height
 * compared: a section that is taller or shorter installed than in the
 * preview drew its picture at a shape it does not have. Each <img> whose
 * width and height attributes say another shape than its file is counted
 * too (the box it holds before the file arrives).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { ASSET_MAP_PATH } from "../lib/storelib-theme/compat/install.ts"
import { themeOfInstall } from "../lib/storelib-theme/compat/page.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withEagerFirstCards } from "../lib/storelib-theme/compat/first-cards.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withSharedThemeBlocks } from "../lib/storelib-theme/compat/theme-blocks.ts"
import { withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "1280,390").split(",").map(Number).filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug)))
const PATHS = (process.env.PATHS ?? "/").split(",")
const MODE = process.env.MODE ?? "both"
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const asLive = (html, out) => {
  let h = withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withSizedMedia(h).html
  h = withEagerFirstCards(h).html
  h = withSharedHead(h).html
  return withSharedThemeBlocks(h).html
}

/* The theme as the live route makes it (lib/website-builder/compat-site.ts compatThemeFor): no imageSize. */
function installed(built) {
  const { imported } = built
  const files = imported.files
  const media = JSON.parse(files[ASSET_MAP_PATH])
  return themeOfInstall(files, imported.theme.settings, {
    assetUrl: (n) => media[n] ?? `/__asset/${encodeURIComponent(n)}`,
    assetText: (n) => files[`shopify/assets/${n}`] ?? null,
    imageUrl: (v) => (/^https?:\/\//.test(v) || v.startsWith("/") ? v : media[decodeURIComponent(v.match(/^shopify:\/\/shop_images\/([^?#]+)/)?.[1] ?? "")] ?? ""),
  })
}

const MEASURE = async () => {
  for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) }
  scrollTo(0, 0)
  for (const img of document.images) { img.loading = "eager" }
  await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000) }))))
  await new Promise((r) => setTimeout(r, 600))
  const sections = {}
  for (const s of document.querySelectorAll("[id^=shopify-section-]")) sections[s.id.replace("shopify-section-", "")] = Math.round(s.getBoundingClientRect().height)
  /* A picture whose attributes say a shape its file does not have (more than 3% off), from a picture setting (not a product's photo). */
  const wrong = []
  for (const i of document.images) {
    const w = Number(i.getAttribute("width")), h = Number(i.getAttribute("height"))
    if (!w || !h || !i.naturalWidth || !i.naturalHeight || /\/__product\//.test(i.currentSrc || i.src)) continue
    const said = w / h, real = i.naturalWidth / i.naturalHeight
    if (Math.abs(said - real) / real > 0.03) wrong.push(`${(i.closest("[id^=shopify-section-]")?.id ?? "").replace("shopify-section-", "")} ${w}x${h} file ${i.naturalWidth}x${i.naturalHeight}`)
  }
  /* A box whose shape comes from the picture (an aspect-ratio or padding set by the theme), measured against its picture. */
  const boxes = []
  for (const i of document.images) {
    if (!/__media\//.test(i.currentSrc || i.src) || !i.naturalWidth) continue
    const b = i.getBoundingClientRect()
    if (b.width < 60 || b.height < 60) continue
    const fit = getComputedStyle(i).objectFit
    if (fit !== "cover") continue
    const drawn = b.width / b.height, real = i.naturalWidth / i.naturalHeight
    boxes.push({ s: (i.closest("[id^=shopify-section-]")?.id ?? "").replace("shopify-section-", ""), drawn: Math.round(drawn * 100) / 100, real: Math.round(real * 100) / 100 })
  }
  return { sections, wrong, boxes, cls: Math.round((window.__cls || 0) * 1000) / 1000 }
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const rows = []
let hit = 0
try {
  for (const t of TEMPLATES) {
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
    const preview = auditSite(imported, t.template, false, { own: true })
    const live = auditSite(imported, t.template, false, { own: true })
    live.site.theme = installed(live)
    live.theme = live.site.theme
    const a = await serve(preview, join("scripts", "theme-templates", "products", t.template), { post: (h, out) => asLive(h, out) })
    const b = await serve(live, join("scripts", "theme-templates", "products", t.template), { post: (h, out) => asLive(h, out) })
    const tab = await browser.newPage()
    await tab.evaluateOnNewDocument("window.__cls=0;try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(!e.hadRecentInput)window.__cls+=e.value})}).observe({type:'layout-shift',buffered:true})}catch(e){}")
    let mine = 0
    try {
      for (const w of WIDTHS) {
        await tab.setViewport({ width: w, height: 900 })
        for (const path of PATHS) {
          const read = async (base) => { await tab.goto(`${base}${path}`, { waitUntil: "load", timeout: 60000 }); return tab.evaluate(MEASURE) }
          const L = await read(b.base)
          const P = MODE === "both" ? await read(a.base) : null
          if (P) for (const id of Object.keys(L.sections)) {
            const d = (L.sections[id] ?? 0) - (P.sections[id] ?? 0)
            if (Math.abs(d) > 12) { rows.push(`${t.slug}\t${w}\t${path}\t${id}\tinstalled ${L.sections[id]}px, preview ${P.sections[id]}px`); mine++ }
          }
          for (const x of L.wrong) { rows.push(`${t.slug}\t${w}\t${path}\tattrs\t${x}`); mine++ }
          rows.push(`${t.slug}\t${w}\t${path}\tlayout shift\tinstalled ${L.cls}${P ? `, preview ${P.cls}` : ""}`)
        }
      }
    } finally { await tab.close(); a.server.close(); b.server.close() }
    if (mine) hit++
    console.error(`${t.slug} ${mine}`)
  }
} finally { await browser.close() }
for (const r of rows) console.log(r)
console.log(`${rows.length} findings on ${hit} of ${TEMPLATES.length} templates`)
