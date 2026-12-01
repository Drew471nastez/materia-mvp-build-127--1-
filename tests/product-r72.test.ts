/**
 * PRODUCT AND COMMERCE SECTIONS AFTER THE OWNER'S MATERIA 1.3.2.3 EXPORT (round 72, u3).
 *
 * The owner's export and Storelib both changed the product page, the cards,
 * the cart, Boutique Rail and Try the look. These pins hold what each side
 * brought, so a later export merged the same way keeps both:
 *
 *   sticky     the info column's script moved to assets/main-product-sticky.js
 *              (the owner's speed change) and still never sits lower than
 *              where its column starts (Storelib, round 28)
 *   canvas     a script with an address that carries its section's id
 *              (data-sid, how the export's per section files read their
 *              values) runs again each time the builder draws the section
 *   schema     every setting Storelib added stays in its own block after the
 *              owner reordered the blocks (Button shape on the variant picker,
 *              not on the visitors counter), and the theme blocks of
 *              main-product-tb carry them too
 *   pib-one    the theme blocks' one-block snippet is generated from our
 *              product-info-blocks (scripts/build-materia-pib-one.mjs), so the
 *              price floor, the description drawn once and the vertical
 *              benefits icon set reach main-product-tb
 *   size guide existing Size chart blocks draw as before: Source defaults to
 *              Page and no invented size table is shown on a real product
 *   cards      Card design and the second picture's effect (owner) with the
 *              five styles, smooth hover and Show inventory (round 70)
 *   storelib   the Storelib fixes the export did not have stay: bundles and
 *              upsells made in Storelib under the buttons (round 58), one
 *              picture galleries (rounds 20 to 24), the free shipping bar on
 *              transform, recommendations drawn with the page, no fake rating
 *              default, no "Shopify admin" in the product sections' help text
 *   rail       Boutique Rail keeps Storelib's motion and takes the owner's
 *              background colours, Show background image, entrance animation
 *              and first section heading; drawn on Kurb Club Redline
 *   look       Try the look reads the owner's setting names (image,
 *              product_1..4) as well as Storelib's (model_image, piece_1..4)
 *
 * Browser half: scripts/check-product-r72.mjs (product page, quick view,
 * cart drawer, rail, Try the look, live and in the canvas).
 */
import { readFileSync, existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { importTemplate, siteFor } from "../scripts/theme-templates/site"
import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"
import { answer } from "../lib/storelib-theme/compat/site"
import { buildPibOne, pibBranches, inlineBranch } from "../scripts/build-materia-pib-one.mjs"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 500)}`}`)
}

const BASE = "theme-packages/materia/base"
const read = (p: string) => readFileSync(join(BASE, p), "utf8")
type Setting = { type?: string; id?: string; default?: unknown; info?: string; content?: string; label?: string; options?: { value: string }[] }
type Schema = { settings?: Setting[]; blocks?: { type: string; settings?: Setting[] }[]; presets?: unknown[] }
const schemaOf = (src: string): Schema => JSON.parse(src.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema/)![1])
const blockOf = (s: Schema, type: string) => s.blocks?.find((b) => b.type === type)
const ids = (list?: Setting[]) => (list ?? []).map((x) => x.id).filter(Boolean) as string[]

function sticky() {
  console.log("\nMain product: the sticky info column\n")
  const main = read("sections/main-product.liquid")
  const js = read("assets/main-product-sticky.js")
  check("the section loads the sticky script as a file, with its id and setting", /<script src="\{\{ 'main-product-sticky\.js' \| asset_url \}\}" defer="defer" data-sid="\{\{ section\.id \}\}" data-sticky=/.test(main))
  check("  no inline copy of it is left in the section", !main.includes("root.__mpStickyBound"))
  check("a sticky column's top is capped at where it starts on the page (round 28)", /var home = starts\.get\(el\);\s*if \(home != null && top > home\) top = home;/.test(js))
  check("  where it starts is read once per refresh, never per frame", /function refresh\(\) \{\s*if \(!stickyOn\) return;\s*tag\(\);\s*measureStarts\(\);/.test(js) && !/function loop\(\)[^}]*measureStarts/.test(js))
  check("  and the owner's clean up on section unload is kept", js.includes("document.addEventListener('shopify:section:unload', onUnload);"))
}

function canvas() {
  console.log("\nThe builder canvas runs a section's own file again\n")
  const bridge = readFileSync("lib/storelib-theme/compat/canvas-bridge.ts", "utf8")
  check("a script with an address and data-sid gets a key of its own each drawing", /var key = old\.src && old\.hasAttribute\("data-sid"\) \? old\.src \+ "#" \+ \(\+\+perSection\) : \(old\.src \|\| old\.textContent\);/.test(bridge))
  check("  every other script keeps the run once rule", /var rerun = !!again && !old\.src && JS_TYPE\.test\(type\) && \/\\\\S\/\.test\(key\) && ran\.has\(key\);\s*if \(ran\.has\(key\) && !rerun\) return;/.test(bridge))
  const fx = read("assets/featured-product-fx.js")
  check("the files that need it guard themselves on the section's element", /root\.__fpBundleFx/.test(fx) && /root\.__mpStickyBound/.test(read("assets/main-product-sticky.js")))
}

function schemas() {
  console.log("\nSettings Storelib added stay in their own blocks\n")
  for (const file of ["sections/main-product.liquid", "sections/featured-product.liquid"]) {
    const s = schemaOf(read(file))
    check(`${file}: Button shape is on the variant picker`, ids(blockOf(s, "variant_picker")?.settings).includes("picker_button_shape"))
    check("  and not on the visitors counter", !ids(blockOf(s, "visitors_counter")?.settings).includes("picker_button_shape"))
    const sg = blockOf(s, "size_guide")?.settings ?? []
    const src = sg.find((x) => x.id === "chart_source")
    check("  Size chart Source still defaults to Page, so a saved block without it draws as before", src?.default === "page" && /Storelib/.test(src?.info ?? ""))
    const rows = sg.find((x) => x.id === "table_data")
    check("  no sample size table is filled in for a real product", rows !== undefined && rows.default === undefined)
    const sold = blockOf(s, "sold_counter")?.settings ?? []
    check("  Sold counter counts paid orders in a window (round 71) and says so", ids(sold).includes("sold_window") && sold.some((x) => /paid orders/.test(x.content ?? "")))
  }
  const blocks = (t: string) => schemaOf(read(`blocks/${t}.liquid`))
  check("theme block variant_picker has Button shape", ids(blocks("variant_picker").settings).includes("picker_button_shape"))
  check("theme block size_guide has Space above and below", ["spacing_top", "spacing_bottom"].every((i) => ids(blocks("size_guide").settings).includes(i)))
  check("theme block sold_counter keeps the window and the days unit", ["sold_window", "days_label"].every((i) => ids(blocks("sold_counter").settings).includes(i)))
  /* Every theme block made from a Main product block has every setting that block has. */
  const main = schemaOf(read("sections/main-product.liquid"))
  const missing: string[] = []
  for (const b of main.blocks ?? []) {
    const file = join(BASE, "blocks", `${b.type}.liquid`)
    if (!existsSync(file)) continue
    const have = new Set(ids(schemaOf(readFileSync(file, "utf8")).settings))
    for (const id of ids(b.settings)) if (!have.has(id)) missing.push(`${b.type}.${id}`)
  }
  check(`every Main product block setting is on its theme block too (${missing.length} missing)`, missing.length === 0, missing)
}

function pibOne() {
  console.log("\nTheme blocks draw what the product page draws\n")
  const pib = read("snippets/product-info-blocks.liquid")
  const one = read("snippets/pib-one.liquid")
  check("snippets/pib-one.liquid is generated from our product-info-blocks", buildPibOne(pib) === one)
  check("  so it has the price floor (round 28)", one.includes("assign pf_floor_m = pf_title_m | times: 0.55 | round | at_least: 18"))
  check("  the owner's bigger prices and titles in Featured product", one.includes("assign price_fs_d = 30") && /price_font_size_mobile \| default: price_fs_m \}\}px, var\(--mp-price-floor-m, 0px\)\) !important/.test(one))
  check("  and the vertical benefits icon set with its styles first (round 58)", one.includes("The styles come FIRST (round 58)") && one.includes("Theme editor only: with all three items empty, sample benefits stand in."))
  /* Round 75: the owner's export inlines each block's pib-one branch in blocks/<type>.liquid; ours is put back there by the same script. */
  const branches = pibBranches(one)
  const off = readdirSync(join(BASE, "blocks")).filter((f) => f.endsWith(".liquid")).filter((f) => { const t = read(`blocks/${f}`); return inlineBranch(t, f.replace(/\.liquid$/, ""), branches) !== t })
  check(`  and every theme block that inlines its branch carries ours (${off.length} not)`, off.length === 0, off)
  check("product-info-blocks switches on block.type; pib-one on pib_type", /\{%- case block\.type -%\}/.test(pib) && /\{%- case pib_t -%\}/.test(one) && !/\bblock\.type\b/.test(one.split("{%- enddoc -%}")[1].replace("pib_type | default: block.type", "")))
}

function storelibFixes() {
  console.log("\nStorelib fixes the export did not have\n")
  const buy = read("snippets/buy-buttons.liquid")
  check("Storelib bundles and upsells under the buttons without a block (round 58)", buy.includes("Round 58: a bundle or an upsell made in Storelib's Upsells and bundles") && buy.includes("kind: 'upsell_pro'"))
  check("  and the owner's quantity block found on theme blocks too", buy.includes("qb.settings.tier_source != nil"))
  const gal = read("snippets/media-gallery.liquid")
  check("one picture fills the phone and has no thumbnails, arrows or 1/1 (rounds 20 to 24)", gal.includes("assign mg_per_view = '1'") && gal.includes("{%- if type == 'quickview' or images.size < 2 -%}") && gal.includes("{%- if images.size > 1 -%}") && !gal.includes("--col-number: 1.2;"))
  check("  and the owner's side tiles found on theme blocks", gal.includes("mst_candidate.type == '@theme'"))
  const drawer = read("assets/cart-drawer.css")
  check("the drawer's free shipping bar grows on transform, not width", /transform: scaleX\(0\);/.test(drawer) && !/transition: width 1s linear/.test(drawer))
  check("  the drawer slides without transition: all", !/cubic-bezier\(0\.25, 0\.46, 0\.4, 1\), all 0\.5s/.test(drawer))
  check("  and the owner's tools row, fields and chips are in", drawer.includes("cart tools row: always in reach") && drawer.includes(".cart-rec__chips"))
  const rel = read("sections/related-products.liquid")
  check("recommendations drawn with the page (recommendations.prerendered_products)", rel.includes("assign auto_cards = recommendations.prerendered_products") && rel.includes("{%- if use_drawn -%}"))
  check("  with the owner's collection source", rel.includes("assign rp_list = s.collection.products"))
  check("  an empty Collection (Storelib reads it as all products) keeps the recommendations", rel.includes("s.collection.handle != 'all'"))
  const cartItems = read("sections/main-cart-items.liquid")
  check("cart page terms: the shared text (round 70) and the owner's hint", (cartItems.match(/render 'terms-text'/g) ?? []).length === 2 && cartItems.includes("assign terms_hint = 'general.cart.terms_required' | t"))
  const rating = schemaOf(cartItems).blocks?.flatMap((b) => b.settings ?? []).find((x) => x.id === "rating_value" || (x.info ?? "").includes("half stars"))
  check("  no made up star rating as a default", !rating || rating.default === 0)
  const card = read("assets/product-card.css")
  check("product cards: the heart comes in with the hover (r25), phones fill the quick view picture (r68)", card.includes("The heart comes in with the hover too (r25)") && card.includes(".qv__slide img, .qv--fit-cover .qv__slide img { object-fit: cover; }"))
  check("  In stock and Sold out keep the quiet colour", card.includes(".product-item .pc-stock:is(.pc-stock--in, .pc-stock--out)"))
  const copy = ["sections/main-product.liquid", "sections/featured-product.liquid", "sections/featured-product2.liquid", "snippets/product-info-blocks.liquid", "snippets/pib-one.liquid", "snippets/product-offers.liquid", "sections/bundle-builder.liquid", "blocks/bundle.liquid", "blocks/quantity_offer.liquid"].filter((f) => /Shopify admin/.test(read(f)))
  check("no help text sends a Storelib merchant to Shopify admin", copy.length === 0, copy)
  const bb = read("snippets/buy-buttons.liquid")
  check("  the buy buttons' notes say the platform, not Shopify", !/Shopify's/.test(bb))
}

async function drawn() {
  console.log("\nDrawn through answer()\n")
  const get = async (built: ReturnType<typeof siteFor>, path: string) => String((await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })).body)
  for (const id of ["clothing", "rail", "posters"]) {
    const imported = await importTemplate(`materia/${id}`)
    const sample = (SAMPLE_SHOPS[id] ?? SAMPLE_SHOPS.default).products
    const built = siteFor(imported, { name: "Shop", products: sample })
    const home = await get(built, "/")
    const slug = sample[0].title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    const product = await get(built, `/products/${slug}`)
    check(`${id}: the product page draws with the sticky file and the buy form`, product.includes("main-product-sticky.js") && /<product-form|product-form__buttons/.test(product))
    check(`${id}:   no Liquid error on the home page or the product page`, !/Liquid error|liquid error/i.test(home + product), (home + product).match(/.{80}Liquid error.{120}/i)?.[0])
    const cards = [...home.matchAll(/<div\s+class="(product-item product__item-js[^"]*)"/g)].map((m) => m[1])
    check(`${id}:   cards in Classic design keep no design class`, cards.length > 0 && cards.every((c) => !/pc-design--|pc-second--/.test(c)))
  }
  /* Card design and the second picture's effect (the owner's Theme settings > Product cards). */
  const imported = await importTemplate("materia/clothing")
  const values = (imported.theme.settings as { shopify?: Record<string, unknown> }).shopify ?? {}
  const withSettings = (extra: Record<string, unknown>) => siteFor({ ...imported, theme: { ...imported.theme, settings: { ...(imported.theme.settings as object), shopify: { ...values, ...extra } } } as never }, { name: "Shop", products: SAMPLE_SHOPS.clothing?.products ?? SAMPLE_SHOPS.default.products })
  const minimal = await get(withSettings({ card_design: "minimal", secondary_image_effect: "slide", show_secondary_image: true }), "/")
  check("Card design Minimal and Slide reach every card, with their stylesheet", /class="product-item product__item-js[^"]*pc-design--minimal[^"]*pc-second--slide/.test(minimal) && minimal.includes("product-card-styles.css"))
  const inv = await get(withSettings({ card_show_inventory: true }), "/collections/frontpage")
  check("Show inventory: a stock line on every grid card, In stock where nothing is low", /class="pc-stock pc-stock--in"/.test(inv) && !/class="pc-stock pc-stock--low"/.test(inv))

  /* Kurb Club Redline: the rail as saved, then the owner's background settings. */
  const railOf = async (patch?: (st: Record<string, unknown>, sec: Record<string, unknown>) => void) => {
    const t = await importTemplate("materia/rail", patch ? (files) => {
      for (const [name, buf] of files) {
        if (!/templates\/index\.json$/.test(name)) continue
        const json = JSON.parse(buf.toString("utf8").replace(/\/\*[\s\S]*?\*\//g, "")) as { sections: Record<string, { type: string; settings: Record<string, unknown>; blocks?: Record<string, { type: string; settings: Record<string, unknown> }> }> }
        for (const sec of Object.values(json.sections)) if (sec.type === "boutique-rail" || sec.type === "try-the-look") patch(sec.settings, sec as never)
        files.set(name, Buffer.from(JSON.stringify(json)))
      }
    } : undefined)
    return get(siteFor(t, { name: "Shop", products: SAMPLE_SHOPS.rail?.products ?? SAMPLE_SHOPS.default.products }), "/")
  }
  const rail = await railOf()
  const railTag = rail.match(/<boutique-rail[^>]*>/)?.[0] ?? ""
  check("Redline: the rail draws as saved (plain background, no picture layer, Storelib's turn)", /data-style="plain"/.test(railTag) && /data-turn="2"/.test(railTag) && !/class="brail__bg/.test(rail))
  check("  its first garments load at once when it is near the top", /class="brail__side"[^>]*loading="eager"|loading="eager"[^>]*class="brail__side|brail__side brail__photo"[^>]*loading="eager"/.test(rail))
  const tinted = await railOf((st) => { st.style = "custom"; st.background_color = "#123456" })
  check("  Custom colour paints the rail", /data-style="custom"/.test(tinted) && tinted.includes(".brail[data-style='custom'] { background: #123456; }"))
  const anim = await railOf((st) => { st.section_animation = "fade_up" })
  check("  Entrance animation leaves its mark for the theme", anim.includes('data-section-anim="fade_up"'))
  /* Try the look with the owner's setting names. */
  const look = await railOf((st, sec) => {
    if ((sec as { type: string }).type !== "try-the-look") return
    for (const b of Object.values((sec as { blocks?: Record<string, { settings: Record<string, unknown> }> }).blocks ?? {})) {
      const s = b.settings
      if (s.piece_1 && !s.product_1) { s.product_1 = s.piece_1; delete s.piece_1 }
    }
  })
  check("Try the look: a look saved with product_1 (the owner's name) still shows that piece", /class="ttl/.test(look) && (look.match(/data-pin="1"/g) ?? []).length >= (rail.match(/data-pin="1"/g) ?? []).length)
}

sticky()
canvas()
schemas()
pibOne()
storelibFixes()
await drawn()
console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
