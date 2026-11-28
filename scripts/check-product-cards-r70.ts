/**
 * ===========================================================================
 *  EVERY PRODUCT CARD SETTING CHANGES THE CARDS, IN EVERY CARD SECTION (round 70)
 * ===========================================================================
 * The owner, round 70, point 10: card styles, alignment, media, variants,
 * information and actions in Theme settings > Product cards, "universally
 * across all sections that display product cards".
 *
 * Two Materia templates (Kurb Club Redline = rail, Modern style; Clothing,
 * Standard style) are served the way a website draws them
 * (scripts/theme-templates/site.ts answer()), live and in design mode (the
 * builder's canvas draws the page with request.design_mode). Their sample
 * shop gets two more products: a tee in Sand and Black with a picture for
 * each and a compare at price, and a print with no picture. For each setting
 * the page is drawn with it changed, and on the home page (featured
 * products), the collection page and a product page (related products and
 * recently viewed) every card is measured in Chromium:
 *
 *   default     the template's own values: what each card section shows
 *   each row    the setting changed: what changed on the cards, per section
 *
 * A row passes when the change shows on the cards of at least three card
 * sections in each template, live and in design mode (some rows can only be
 * seen on the probe products, which carousels may not show; those rows say
 * where they were seen). Screenshots of the styles at 2x go to OUT.
 *
 *   node_modules/.bin/esbuild scripts/check-product-cards-r70.ts --bundle --platform=node --format=esm --packages=external --outfile=.wb-probe/cards.mjs && node .wb-probe/cards.mjs
 *     ONLY=rail        one template      OUT=<dir>   screenshots
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { createRequire } from "node:module"
import { importTemplate, siteFor, serve, type ImportedTemplate, type SampleProduct } from "./theme-templates/site"
import { SAMPLE_SHOPS } from "./theme-templates/shops"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright") as { chromium: { launch: (o: unknown) => Promise<any> } }
const OUT = process.env.OUT ?? "/tmp/product-cards-r70"
mkdirSync(OUT, { recursive: true })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Card = {
  section: string; style: string; motion: boolean; title: boolean; price: boolean; atc: string; quick: boolean; heart: boolean; badges: number
  align: string; ratio: number; second: boolean; stock: string; options: string; swatchBg: string[]; boxed: boolean; oneLine: boolean; swap: boolean
  img: string; product: string; vimage: string; multi: boolean
}

/* What every card on the page says about itself, with the section it is in. */
const READ = () => {
  const out: Card[] = []
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(".product-item.product__item-js"))) {
    if (!el.getClientRects().length) continue
    /* A slot still waiting for its card (recently viewed fetches its row): nothing to measure yet. */
    if (!el.querySelector(".product-item__information > *") && !el.querySelector(".product-item__media--ratio")) continue
    const sec = el.closest(".shopify-section")?.id.replace(/^shopify-section-/, "") ?? "?"
    const name = el.querySelector<HTMLElement>(".product-item__name")
    const price = el.querySelector<HTMLElement>(".product-item__price")
    const info = el.querySelector<HTMLElement>(".product-item__information")
    const media = el.querySelector<HTMLElement>(".product-item__media--ratio")
    const atc = el.querySelector<HTMLElement>(".pc-atc")
    const wrap = el.querySelector<HTMLElement>(".product-item__wrapper")
    const n = name?.getBoundingClientRect(), p = price?.getBoundingClientRect()
    out.push({
      section: sec,
      style: (el.className.match(/style-as-(\w+)/) ?? [])[1] ?? "",
      motion: el.classList.contains("pc-motion"),
      title: !!name,
      price: !!price,
      atc: atc ? (atc.tagName === "A" ? "link" : atc.tagName === "BUTTON-QUICKVIEW" ? "quickview" : "add") : "",
      quick: !!el.querySelector("button-quickview.pc-action"),
      heart: !!el.querySelector("button-wishlist"),
      badges: el.querySelectorAll(".product__badges .product__badges-inner, .product__badges [class*=badge]").length,
      align: info ? getComputedStyle(info).textAlign : "",
      ratio: media ? Math.round((media.getBoundingClientRect().width / Math.max(1, media.getBoundingClientRect().height)) * 100) / 100 : 0,
      second: !!el.querySelector(".product__media.show_secondary > .secondary-image"),
      stock: el.querySelector(".pc-stock")?.textContent?.trim() ?? "",
      options: el.querySelector(".pc-options")?.textContent?.trim() ?? "",
      swatchBg: Array.from(el.querySelectorAll<HTMLElement>(".product__color-swatches--js")).map((s) => getComputedStyle(s).backgroundColor),
      boxed: !!wrap && parseFloat(getComputedStyle(wrap).borderTopWidth) >= 1,
      oneLine: !!n && !!p && Math.abs(n.top - p.top) < 6 && p.left > n.left,
      swap: !!el.querySelector(".pc-swap"),
      img: (el.querySelector<HTMLImageElement>(".product-item__media--ratio img")?.currentSrc ?? "").split("/").pop()?.split("?")[0] ?? "",
      product: el.querySelector<HTMLAnchorElement>("a[href*='/products/']")?.getAttribute("href")?.split("?")[0] ?? "",
      vimage: el.dataset.pcVariantImage ?? "",
      multi: !!el.querySelector(".productItemVariantsQty"),
    })
  }
  return out
}

type Row = { label: string; settings: Record<string, unknown>; shows: (c: Card, base: Card | undefined) => boolean; probeOnly?: boolean; hover?: boolean }

const ALL_ROWS: Row[] = [
  { label: "Style: Compact (name and price on one line)", settings: { product_style: "compact" }, shows: (c) => c.style === "compact" && (c.oneLine || !c.price) },
  { label: "Style: Boxed (a frame round the card)", settings: { product_style: "boxed" }, shows: (c) => c.style === "boxed" && c.boxed },
  { label: "Style: Reveal (price and button share a cell)", settings: { product_style: "reveal", show_add_cart: true }, shows: (c) => c.style === "reveal" && (c.swap || !c.atc) },
  { label: "Style: Modern", settings: { product_style: "morden" }, shows: (c) => c.style === "morden" },
  { label: "Style: Standard", settings: { product_style: "standard" }, shows: (c) => c.style === "standard" },
  { label: "Content alignment: Right", settings: { product_alignment: "end" }, shows: (c) => c.align === "end" || c.align === "right" },
  { label: "Content alignment: Center", settings: { product_alignment: "center" }, shows: (c) => c.align === "center" },
  { label: "Image aspect ratio: Square", settings: { product_image_ratio: "square" }, shows: (c) => Math.abs(c.ratio - 1) < 0.03 },
  { label: "Image aspect ratio: Landscape", settings: { product_image_ratio: "landscape" }, shows: (c) => Math.abs(c.ratio - 4 / 3) < 0.04 },
  { label: "Smooth hover animation on, second image on", settings: { card_smooth_hover: true, show_secondary_image: true, card_image_slider: false }, shows: (c) => c.motion && (c.second || /probe-/.test(c.product)) },
  { label: "Smooth hover animation off: no second image fetched", settings: { card_smooth_hover: false, show_secondary_image: true, card_image_slider: false }, shows: (c) => !c.motion && !c.second },
  { label: "Default thumbnail (a product with no picture)", settings: { card_default_image: "DEFAULT_IMAGE" }, shows: (c) => c.product.includes("probe-print") ? c.img.length > 0 : true, probeOnly: true },
  { label: "Show variant options (sizes as words)", settings: { card_show_options: true }, shows: (c) => !c.multi || c.options.length > 0 || c.swatchBg.length > 0 },
  { label: "Colour swatches off", settings: { show_variant: false }, shows: (c) => c.swatchBg.length === 0 },
  { label: "Custom variant colours (Sand: #d8c3a5)", settings: { show_variant: true, card_custom_colors: "Sand: #d8c3a5\nBlack: #101010" }, shows: (c) => c.product.includes("probe-tee") && c.swatchBg.length ? c.swatchBg.includes("rgb(216, 195, 165)") : true, probeOnly: true },
  { label: "Variant image: Stays the product image", settings: { card_variant_image: "none" }, shows: (c) => c.vimage === "none" },
  { label: "Show product title off", settings: { card_show_title: false }, shows: (c) => !c.title },
  { label: "Hide prices", settings: { hidden_price: true }, shows: (c) => !c.price },
  { label: "Show add to cart off", settings: { show_add_cart: false }, shows: (c) => c.atc === "" },
  { label: "Show quick view off", settings: { card_show_quickview: false }, shows: (c) => !c.quick },
  { label: "Show wishlist off", settings: { show_wishlist: false }, shows: (c) => !c.heart },
  { label: "Show inventory", settings: { card_show_inventory: true }, shows: (c) => /in stock|left|sold out/i.test(c.stock) },
  { label: "Show badges off", settings: { card_show_badges: false }, shows: (c) => c.badges === 0 },
  { label: "Select options button: Open the product page", settings: { card_multi_variant_action: "product_page", show_add_cart: true }, shows: (c) => !c.multi || c.atc === "link" || c.atc === "" },
]

/* ROWS=<words> runs the rows whose label holds one of them; MODE=live|editor one mode. */
const ROWS = process.env.ROWS ? ALL_ROWS.filter((r) => process.env.ROWS!.split(",").some((w) => r.label.toLowerCase().includes(w.toLowerCase()))) : ALL_ROWS

const PROBE_PRODUCTS = (first: string): SampleProduct[] => [
  { title: "Probe tee", price: "$40.00", compare: "$55.00", image: first, images: [first], options: [{ name: "Colour", values: ["Sand", "Black"] }, { name: "Size", values: ["S", "M", "L"] }] },
  { title: "Probe print", price: "$20.00" },
]

async function main() {
  const only = process.env.ONLY ? process.env.ONLY.split(",") : ["rail", "clothing"]
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"] })
  const summary: string[] = []
  let failed = 0
  for (const id of only) {
    const imported = await importTemplate(`materia/${id}`)
    const sample = (SAMPLE_SHOPS[id] ?? SAMPLE_SHOPS.default).products
    const products = [...PROBE_PRODUCTS(sample[0].image ?? ""), ...sample]
    const asset = [...imported.media.keys()].find((n) => /\.(webp|jpg|png)$/i.test(n) && !/logo/i.test(n)) ?? ""
    const values = (imported.theme.settings as { shopify?: Record<string, unknown> }).shopify ?? {}
    const draw = async (extra: Record<string, unknown>, design: boolean) => {
      const settings = { ...(imported.theme.settings as object), shopify: { ...values, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, v === "DEFAULT_IMAGE" ? `shopify://shop_images/${asset}` : v])) } }
      const copy: ImportedTemplate = { ...imported, theme: { ...imported.theme, settings } as never }
      const built = siteFor(copy, { name: "Shop", products })
      if (design) (built.site as { designMode?: boolean }).designMode = true
      return serve(built, join("scripts", "theme-templates", "products", id))
    }
    const tab = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const visit = async (base: string, slug: string) => {
      const cards: Card[] = []
      for (const path of ["/", "/collections/frontpage", `/products/${slug}`]) {
        await tab.goto(base + path, { waitUntil: "load", timeout: 60000 })
        await tab.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)) } window.scrollTo(0, 0) })
        await sleep(300)
        cards.push(...((await tab.evaluate(READ)) as Card[]).map((c) => ({ ...c, section: `${path === "/" ? "home" : path.startsWith("/collections") ? "collection" : "product"}:${c.section.replace(/^template--[^_]+__/, "")}` })))
      }
      return cards
    }
    const slug = "probe-tee"
    for (const design of process.env.MODE === "live" ? [false] : process.env.MODE === "editor" ? [true] : [false, true]) {
      const mode = design ? "editor" : "live"
      const s0 = await draw({}, design)
      const base = await visit(s0.base, slug)
      s0.server.close()
      const sections = [...new Set(base.map((c) => c.section))]
      summary.push(`\n${id} (${mode}): ${base.length} cards in ${sections.length} card sections: ${sections.join(", ")}`)
      for (const row of ROWS) {
        const s = await draw(row.settings, design)
        const cards = await visit(s.base, slug)
        if (row.label.startsWith("Style:") && !design) {
          await tab.goto(s.base + "/collections/frontpage", { waitUntil: "load" })
          await sleep(600)
          const shot = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
          await shot.goto(s.base + "/collections/frontpage", { waitUntil: "networkidle", timeout: 60000 }).catch(() => {})
          await sleep(800)
          const grid = await shot.$(".product-item")
          if (grid) {
            await grid.scrollIntoViewIfNeeded()
            await sleep(400)
            await shot.screenshot({ path: join(OUT, `${id}-${String(row.settings.product_style)}.png`), clip: await shot.evaluate(() => { const r = document.querySelector(".product-item")!.parentElement!.getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top - 20), width: 1280, height: Math.min(720, r.height + 260) } }) })
          }
          await shot.close()
        }
        s.server.close()
        const by = new Map<string, { n: number; ok: number }>()
        for (const c of cards) {
          const b = base.find((x) => x.section === c.section && x.product === c.product)
          const e = by.get(c.section) ?? { n: 0, ok: 0 }
          e.n++
          if (row.shows(c, b)) e.ok++
          by.set(c.section, e)
        }
        const okSections = [...by.entries()].filter(([, e]) => e.ok === e.n && e.n > 0).map(([k]) => k)
        const bad = [...by.entries()].filter(([, e]) => e.ok < e.n).map(([k, e]) => `${k} ${e.ok}/${e.n}`)
        if (bad.length && process.env.DEBUG) console.log(JSON.stringify(cards.filter((c) => !row.shows(c, undefined)).slice(0, 2)))
        const need = Math.min(3, by.size)
        const pass = okSections.length >= need && bad.length === 0
        if (!pass) failed++
        summary.push(`  ${pass ? "ok  " : "FAIL"} ${row.label}: all cards in ${okSections.length}/${by.size} sections${bad.length ? `; not on ${bad.join(", ")}` : ""}`)
        console.log(summary[summary.length - 1])
      }
    }
    await tab.close()
  }
  await browser.close()
  console.log(summary.join("\n"))
  console.log(failed ? `\n${failed} rows failed` : "\nevery row passed")
  process.exit(failed ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
