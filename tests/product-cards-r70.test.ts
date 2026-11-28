/**
 * PRODUCT CARDS, THEME SETTINGS (round 70, the owner's point 10), AND THE
 * REDLINE GARMENT THAT SNAPPED BACK.
 *
 *   schema      Theme settings > Product cards: five styles, alignment, media
 *               (aspect ratio, smooth hover, second image, video, default
 *               thumbnail), variants (options, swatches, custom colours,
 *               variant image), information (title, vendor, price, rating,
 *               inventory, countdown, badges), buttons (add to cart, select
 *               options: popup or product page, quick view, wishlist); every
 *               id the templates saved before is still there; no comparison
 *   default     each template's saved settings draw the cards as before: its
 *               own style, no new line, nothing moving under the pointer
 *   each one    drawn through answer() (Kurb Club Redline and Clothing), the
 *               setting changes the cards of the home page, the collection
 *               page and the product page's related products
 *   calm        lib/storelib-theme/compat/shop-calm.ts keeps every card still
 *               but one marked .pc-motion (Smooth hover animation)
 *   rail        sections/boutique-rail.liquid turns on one curve both ways
 *               (starts and ends at rest), the swap timed for it, a garment
 *               let go early fades its front at once; the head fix
 *               (./rail-turn-fix.ts) does the same for rails installed
 *               before, and stands aside for the new files (data-turn="2")
 *
 * Browser halves: scripts/check-product-cards-r70.ts (every setting, three
 * card sections, two templates, live and design mode) and
 * scripts/check-rail-hover-r70.ts (the garment, every frame).
 */
import { readFileSync } from "node:fs"
import { importTemplate, siteFor, type ImportedTemplate, type SampleProduct } from "../scripts/theme-templates/site"
import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"
import { answer } from "../lib/storelib-theme/compat/site"
import { SHOP_CALM_CSS } from "../lib/storelib-theme/compat/shop-calm"
import { RAIL_TURN_FIX_CSS, RAIL_TURN_FIX_HEAD } from "../lib/storelib-theme/compat/rail-turn-fix"
import { visibleFields } from "../lib/storelib-theme/visible-if"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 500)}`}`)
}

const BASE = "theme-packages/materia/base"
type Setting = { type: string; id?: string; content?: string; default?: unknown; options?: { value: string; label: string }[]; visible_if?: string; label?: string; info?: string }

function schema() {
  console.log("\nTheme settings > Product cards\n")
  const all = JSON.parse(readFileSync(`${BASE}/config/settings_schema.json`, "utf8")) as { name: string; settings?: Setting[] }[]
  const cat = all.find((c) => c.name === "Product cards")
  check("one Product cards category", !!cat && all.filter((c) => c.name === "Product cards").length === 1)
  const s = cat?.settings ?? []
  const by = new Map(s.filter((x) => x.id).map((x) => [x.id!, x]))
  const style = by.get("product_style")
  check("five card styles; the saved values standard and morden keep their place", style?.options?.map((o) => o.value).join() === "standard,morden,compact,boxed,reveal" && style?.default === "standard")
  check("left, center and right alignment (start, center, end as saved)", by.get("product_alignment")?.options?.map((o) => o.label).join() === "Left,Center,Right")
  const want = ["product_image_ratio", "card_smooth_hover", "show_secondary_image", "card_show_video", "card_default_image", "card_show_options", "show_variant", "card_custom_colors", "card_variant_image", "card_show_title", "show_vendor", "hidden_price", "show_add_cart", "card_show_quickview", "show_wishlist", "card_show_countdown", "card_show_inventory", "card_show_badges", "card_multi_variant_action"]
  check("every setting of the owner's list is in the one category", want.every((id) => by.has(id)), want.filter((id) => !by.has(id)))
  check("  defaults that draw the cards as before: smooth hover off, video on, options and inventory off, title, countdown and badges on", by.get("card_smooth_hover")?.default === false && by.get("card_show_video")?.default === true && by.get("card_show_options")?.default === false && by.get("card_show_inventory")?.default === false && by.get("card_show_title")?.default === true && by.get("card_show_countdown")?.default === true && by.get("card_show_badges")?.default === true && by.get("card_variant_image")?.default === "click")
  check("  the default thumbnail is an image picker; the custom colours a textarea", by.get("card_default_image")?.type === "image_picker" && by.get("card_custom_colors")?.type === "textarea")
  check("select options: the options popup or the product page", ["quick_view", "product_page"].every((v) => by.get("card_multi_variant_action")?.options?.some((o) => o.value === v)) && /popup/i.test(by.get("card_multi_variant_action")!.options!.find((o) => o.value === "quick_view")!.label))
  check("no product comparison on the cards", !s.some((x) => /compare/i.test(`${x.id ?? ""} ${x.label ?? ""}`)))
  /* Every id the category had before round 70 is still in it (the templates' settings_data read them). */
  const before = ["product_style", "product_alignment", "show_action_on_mobile", "product_image_ratio", "product_custom_ratio", "show_secondary_image", "card_image_slider", "card_image_slider_max", "product_hover_effect", "product_size", "product_name_text_transform", "product_truncation_title", "price_size", "hidden_price", "show_vendor", "show_short_description", "short_description_words", "show_rate", "show_variant", "show_add_cart", "card_atc_button", "card_multi_variant_action", "card_options_label", "enable_catalog_mode", "show_quantity_input", "show_wishlist", "card_show_quickview", "card_actions_layout", "card_actions_reveal", "card_actions_tooltips", "card_actions_size", "card_actions_hover_bg", "card_actions_hover_icon", "enable_custom_card_actions", "card_atc_bg", "card_atc_color", "card_atc_hover_bg", "card_atc_hover_color", "card_wish_bg", "card_wish_color", "card_wish_border", "card_wish_active_bg", "card_wish_active_color", "card_wish_active_border", "card_wish_hover_bg", "card_wish_hover_color", "card_close_bg", "card_close_color", "card_close_hover_bg", "card_close_hover_color"]
  check("every id the category had before is still there", before.every((id) => by.has(id)), before.filter((id) => !by.has(id)))
  const ids = s.filter((x) => x.id).map((x) => x.id)
  check("  no id twice", new Set(ids).size === ids.length)
  check("  the hover effect and the second image show in the panel only with smooth hover on ({{ settings.x }})", visibleFields(s as never[], { card_smooth_hover: false }).every((f: Setting) => f.id !== "show_secondary_image" && f.id !== "product_hover_effect") && visibleFields(s as never[], { card_smooth_hover: true }).some((f: Setting) => f.id === "show_secondary_image"))
  const words = s.map((x) => `${x.label ?? ""} ${x.info ?? ""} ${x.content ?? ""} ${(x.options ?? []).map((o) => o.label).join(" ")}`).join(" ")
  check("  no em dash and no AI words in the panel's copy", !/—|unlock|elevate|seamless|powerful|effortless|supercharge|transform/i.test(words))
}

const PROBE: SampleProduct[] = [
  { title: "Probe tee", price: "$40.00", compare: "$55.00", options: [{ name: "Colour", values: ["Sand", "Black"] }, { name: "Size", values: ["S", "M", "L"] }] },
  { title: "Probe print", price: "$20.00" },
]

async function pages(imported: ImportedTemplate, id: string, extra: Record<string, unknown>) {
  const values = (imported.theme.settings as { shopify?: Record<string, unknown> }).shopify ?? {}
  const sample = (SAMPLE_SHOPS[id] ?? SAMPLE_SHOPS.default).products
  const settings = { ...(imported.theme.settings as object), shopify: { ...values, ...extra } }
  const { site } = siteFor({ ...imported, theme: { ...imported.theme, settings } as never }, { name: "Shop", products: [{ ...PROBE[0], image: sample[0].image }, PROBE[1], ...sample] })
  const get = async (path: string) => String((await answer(site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })).body)
  return { home: await get("/"), list: await get("/collections/frontpage"), product: await get("/products/probe-tee") }
}
/* The grid cards (a list card, the cart's recommendations, has no stock or options line). */
const cards = (html: string) => [...html.matchAll(/<div\s+class="product-item product__item-js[^"]*"[\s\S]*?(?=<div\s+class="product-item product__item-js|<\/main>|$)/g)].map((m) => m[0]).filter((c) => /product-item__wrapper block[^"]*product-grid/.test(c))
const opening = (html: string) => [...html.matchAll(/<div\s+class="(product-item product__item-js[^"]*)"\s+data-pc-variant-image="(\w+)"/g)].map((m) => ({ cls: m[1], vimage: m[2] }))

async function drawn() {
  for (const id of ["rail", "clothing"]) {
    console.log(`\nDrawn through answer(): ${id}\n`)
    const imported = await importTemplate(`materia/${id}`)
    const saved = ((imported.theme.settings as { shopify?: Record<string, unknown> }).shopify ?? {}).product_style ?? "standard"
    const d = await pages(imported, id, {})
    const all = `${d.home}${d.list}${d.product}`
    const open = opening(all)
    check(`default: cards on the home page, the collection page and the product page (${open.length})`, opening(d.home).length > 0 && opening(d.list).length > 0 && opening(d.product).length > 0)
    check(`  every card in the template's own style (${saved})`, open.every((o) => o.cls.includes(`style-as-${saved}`)))
    check("  nothing new on them: no motion, no stock or options line, no frame, no swap, variant image on click", open.every((o) => !o.cls.includes("pc-motion") && o.vimage === "click") && !/class="pc-stock|class="pc-options|class="pc-swap/.test(all))
    check("  no second picture fetched for a card that keeps still", !/secondary-image/.test(cards(all).join("")))
    const at = async (extra: Record<string, unknown>) => { const p = await pages(imported, id, extra); return [p.home, p.list, p.product] }
    const every = (htmls: string[], f: (h: string) => boolean) => htmls.every(f)
    for (const st of ["compact", "boxed", "reveal"]) {
      const h = await at({ product_style: st })
      check(`Style ${st}: every card on the three pages`, every(h, (x) => opening(x).length > 0 && opening(x).every((o) => o.cls.includes(`style-as-${st}`))))
    }
    const reveal = await at({ product_style: "reveal", show_add_cart: true })
    check("  Reveal: the price and the add button share one cell (the collection page's cards)", /<div class="pc-swap">[\s\S]*?product-item__price[\s\S]*?pc-form--below/.test(reveal[1]))
    check("Smooth hover animation on: cards marked pc-motion, second picture drawn", every(await at({ card_smooth_hover: true, show_secondary_image: true, card_image_slider: false }), (x) => opening(x).every((o) => o.cls.includes("pc-motion")) && /secondary-image/.test(x)))
    check("Show product title off: no title on any card", every(await at({ card_show_title: false }), (x) => opening(x).length > 0 && !/class="[^"]*product-item__name/.test(cards(x).join(""))))
    check("Hide prices: no price on any card", every(await at({ hidden_price: true }), (x) => !/class="product-item__price/.test(cards(x).join(""))))
    check("Show add to cart off: no add button", every(await at({ show_add_cart: false }), (x) => !/class="[^"]*pc-atc/.test(cards(x).join(""))))
    check("Show quick view off: no quick view button on the picture", every(await at({ card_show_quickview: false }), (x) => !/<button-quickview[^>]*class="pc-action/.test(cards(x).join(""))))
    check("Show inventory: a stock line on every card", every(await at({ card_show_inventory: true }), (x) => cards(x).every((c) => /class="pc-stock/.test(c))))
    const opt = await at({ card_show_options: true })
    check("Show variant options: the probe tee's sizes as words", /<p class="pc-options" aria-label="Size"><span>S<\/span><span>M<\/span><span>L<\/span><\/p>/.test(opt[1]))
    check("Show badges off: no badges; the countdown off: no countdown", every(await at({ card_show_badges: false, card_show_countdown: false }), (x) => !/product__badges/.test(cards(x).join(""))))
    check("Variant image: none and hover reach every card", every(await at({ card_variant_image: "none" }), (x) => opening(x).every((o) => o.vimage === "none")) && every(await at({ card_variant_image: "hover" }), (x) => opening(x).every((o) => o.vimage === "hover")))
    const pp = await at({ card_multi_variant_action: "product_page", show_add_cart: true })
    check("Select options: Open the product page makes the probe tee's button a link", /<a href="\/products\/probe-tee" class="[^"]*pc-atc/.test(pp[1]))
    const asset = [...imported.media.keys()].find((n) => /\.(webp|jpg|png)$/i.test(n) && !/logo/i.test(n))!
    const thumb = await at({ card_default_image: `shopify://shop_images/${asset}` })
    check("Default thumbnail: the probe print (no picture) shows it, not the placeholder", every(thumb, (x) => !/probe-print/.test(x) || cards(x).filter((c) => /probe-print/.test(c)).every((c) => /pc-default-thumb/.test(c))))
    const colours = await at({ card_custom_colors: "Sand: #d8c3a5\nBad: red;}body{display:none" })
    check("Custom variant colours: Sand painted on its swatch class, nothing can close the rule", /<style data-card-custom-colors>\[class~="custom__color-swatches--sand"\]\{background-color:#d8c3a5 !important;/.test(colours[0]) && !/display:none/.test(colours[0].match(/<style data-card-custom-colors>[\s\S]*?<\/style>/)?.[0] ?? ""))
  }
}

function calm() {
  console.log("\nThe shop's calm rules and the head fix for installed rails\n")
  check("calm keeps every card still but one with Smooth hover animation", SHOP_CALM_CSS.includes(".product-item:not(.pc-motion) .hover-effect:is(:hover,[data-pc-press])") && !/(^|[},])\.product-item \.hover-effect:is\(:hover/.test(SHOP_CALM_CSS))
  check("  the card's buttons keep still in every case", SHOP_CALM_CSS.includes(".product-item .pc-actions .pc-action,.product-item .pc-form--media{transform:none!important"))
  check("the rail fix only touches rails drawn by the old files", RAIL_TURN_FIX_CSS.split("}").filter((r) => r.includes("brail")).every((r) => r.includes('boutique-rail:not([data-turn="2"])')))
  check("  one curve that starts at rest, for the turn, the slide, the tag and the lift", (RAIL_TURN_FIX_CSS.match(/cubic-bezier\(\.33,0,\.2,1\)/g) ?? []).length >= 3 && !/cubic-bezier\(\.22/.test(RAIL_TURN_FIX_CSS))
  check("  a garment let go early fades its front at once; the script patches the rail's hot() once", /is-brief/.test(RAIL_TURN_FIX_CSS) && /__slBrief/.test(RAIL_TURN_FIX_HEAD) && /whenDefined\("boutique-rail"\)/.test(RAIL_TURN_FIX_HEAD) && !RAIL_TURN_FIX_CSS.includes("<"))
  const theme = readFileSync("lib/storelib-theme/compat/theme.ts", "utf8")
  check("  written into every page an installed theme draws", /\$\{RAIL_TURN_FIX_HEAD\}<\/head>/.test(theme))
  const rail = readFileSync(`${BASE}/sections/boutique-rail.liquid`, "utf8")
  check("the new rail file: data-turn=\"2\", its own curve on the turn, the slide, the tag and the lift", /<boutique-rail data-turn="2"/.test(rail) && /--turn-ease: cubic-bezier\(\.33, 0, \.2, 1\)/.test(rail) && /\.brail__item \{[^}]*transition: transform var\(--turn\) var\(--turn-ease\)/.test(rail) && /\.brail__tag \{ transition: translate var\(--turn\) var\(--turn-ease\)/.test(rail) && /\.brail__pic \{ transition: translate var\(--turn\) var\(--turn-ease\)/.test(rail))
  check("  the swap where both views are turned equally far, and is-brief marked in hot()", /\.brail__front \{ --fade: calc\(var\(--turn\) \* \.16\); --fade-d: calc\(var\(--turn\) \* \.22\)/.test(rail) && /classList\.add\('is-brief'\)/.test(rail) && /li\._hotAt = performance\.now\(\)/.test(rail))
  check("  Show product title and Hide prices hold for the name under the rail and the price tag", /settings\.card_show_title == false %\} data-card-title="false"/.test(rail) && /this\.dataset\.cardTitle !== 'false'/.test(rail) && /p != blank and settings\.hidden_price != true/.test(rail))
  const css = readFileSync(`${BASE}/assets/product-card.css`, "utf8")
  check("product-card.css: smooth hover on one curve both ways, with a reduced motion path", /\.product-item\.pc-motion \.hover-effect :is\(img, \.placeholder-image, picture\) \{\s*transition: transform \.6s var\(--pc-motion-ease\)/.test(css) && /prefers-reduced-motion: reduce\) \{\s*\.product-item\.pc-motion/.test(css))
  check("  Reveal swaps by opacity only (nothing moves)", /\.pc-swap > \.pc-form--below \{ opacity: 0; visibility: hidden;/.test(css) && !/\.pc-swap[^{]*\{[^}]*translate/.test(css))
  const base = readFileSync(`${BASE}/assets/base.css`, "utf8")
  check("  and it is in the bundle (scripts/build-materia-base-css.mjs ran)", base.includes(".product-item.style-as-compact"))
}

async function main() {
  schema()
  calm()
  await drawn()
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
