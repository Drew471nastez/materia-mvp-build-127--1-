/**
 * THE OWNER'S MATERIA EXPORT OF ROUND 79: BLOCKS, BLOCK ASSETS, TEMPLATES.
 *
 * What the export changed, against the round 75 export Storelib had ported:
 *
 *   blocks     every block file moved its markup to a new snippet of its own
 *              (snippets/pib-b-<type>) and dropped what Storelib adds around
 *              it: the product from `closest.product`, the store's first
 *              product in Add block's preview, the preview's sample, the
 *              product group and variant image settings. The markup itself
 *              (each block's branch of product-info-blocks) is the same as
 *              before for all but More colours, whose change comes through
 *              product-info-blocks. So Storelib keeps its block files and
 *              takes the owner's settings: five blocks changed defaults
 *              (Badges, Benefits stack, Buy buttons, Price, Title).
 *   new        Benefit bullets, Delivery timeline, Social proof badge, each
 *              in Storelib's block file with the export's branch and schema,
 *              and the snippets, stylesheet and script they draw with.
 *   removed    _product-details, vertical_benefits and block-verticalbenefits.css
 *              left the export; installed stores and the templates still use
 *              them, so they stay.
 *   templates  the owner took the product blocks out of the static Product
 *              details block. Storelib keeps them in it (installed stores'
 *              pages are saved that way and the editor's product details rule
 *              moves blocks into it), and takes the rest: new blocks and
 *              sections on the blocks test page, Benefit bullets in place of
 *              Vertical benefits, two more cart questions, in Storelib's words.
 *
 * tests/fixtures/materia-export-r79-blocks.json pins the export: each block's
 * schema, the new files, the new blocks' branches. Browser half: scripts/check-blocks-r79.mjs
 * (details, flat and Featured product, merch, clothing, default, 1440 and 390).
 */
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { pibBranches, branchesOf } from "../scripts/build-materia-pib-one.mjs"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`) }
}

const BASE = join(process.cwd(), "theme-packages", "materia", "base")
const read = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "materia-export-r79-blocks.json"), "utf8")) as {
  supersedes: string[]
  unchanged: string[]
  schemas: Record<string, string>
  files: Record<string, string>
  copy: Record<string, [string, string][]>
  branches: Record<string, string>
}
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
const schemaOf = (t: string) => t.slice(t.indexOf("{% schema %}"))
const markupOf = (t: string) => t.slice(0, t.indexOf("{% schema %}"))
const asExported = (rel: string, t: string) => (fixture.copy[rel] ?? []).reduce((s, [ours, theirs]) => s.replace(ours, theirs), t)
const CASE = "          {%- case pib_t -%}\n"
const NEW = ["benefit_bullets", "delivery_timeline", "proof_badge"]
type Tpl = { sections: Record<string, { type: string; blocks?: Record<string, Blk>; block_order?: string[] }>; order: string[] }
type Blk = { type: string; static?: boolean; settings?: Record<string, unknown>; blocks?: Record<string, Blk>; block_order?: string[] }
const tpl = (rel: string) => JSON.parse(read(rel)) as Tpl

console.log("\nEvery block takes the owner's settings\n")
const types = Object.keys(fixture.schemas)
check(`the fixture holds the ${types.length} blocks whose settings the owner changed or added`, types.length === 8)
const r75 = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "materia-export-r75-sections.json"), "utf8")) as { files: Record<string, string> }
check(`the other ${fixture.unchanged.length} blocks changed only where their markup lives: round 75's pin still holds them`, fixture.unchanged.length === 67 && fixture.unchanged.every((rel) => r75.files[rel] && !fixture.supersedes.includes(rel) && existsSync(join(BASE, rel))))
const missing = types.filter((rel) => !existsSync(join(BASE, rel)))
check("every one is in Storelib's copy", missing.length === 0, missing)
const off = types.filter((rel) => !missing.includes(rel) && sha(asExported(rel, schemaOf(read(rel)))) !== fixture.schemas[rel])
check("each block's settings, defaults and presets are the export's (Storelib's copy edits put back)", off.length === 0, off)
const badges = schemaOf(read("blocks/badges.liquid"))
check("  Badges sit next to the price by default", /"id": "position_next_to_price",\s*"label": "[^"]+",\s*"default": true/.test(badges))
check("  Title: no vendor, 33px on computers and 32px on phones", /"id": "show_vendor",\s*"label": "[^"]+",\s*"default": false/.test(read("blocks/title.liquid")) && /"id": "title_font_size_desktop",[\s\S]*?"default": 33/.test(read("blocks/title.liquid")) && /"id": "title_font_size_mobile",[\s\S]*?"default": 32/.test(read("blocks/title.liquid")))
check("  Price: 30px on both", /"id": "price_font_size_desktop",[\s\S]*?"default": 30/.test(read("blocks/price.liquid")) && /"id": "price_font_size_mobile",[\s\S]*?"default": 30/.test(read("blocks/price.liquid")))
check("  Buy buttons: Buy now on by default", /"id": "show_dynamic_checkout",\s*"default": true/.test(read("blocks/buy_buttons.liquid")))

console.log("\nStorelib's block files stay (the export's moved their markup out and dropped the preview)\n")
const pibOne = pibBranches(read("snippets/pib-one.liquid"))
/* The product blocks: the ones that draw a branch of pib-one (menus, pills and the like are other sections' blocks). */
const blockFiles = readdirSync(join(BASE, "blocks")).filter((f) => f.endsWith(".liquid") && !f.startsWith("_") && (read(`blocks/${f}`).includes(CASE) || NEW.includes(f.replace(/\.liquid$/, "")) || fixture.unchanged.includes(`blocks/${f}`)))
const noWrapper = blockFiles.filter((f) => { const m = markupOf(read(`blocks/${f}`)); return !m.includes("assign product = closest.product | default: product") || !m.includes("{%- if request.visual_preview_mode -%}") || !m.includes("{%- case pib_t -%}") })
check(`all ${blockFiles.length} product blocks keep the product, the Add block preview and their own branch`, noWrapper.length === 0, noWrapper)
check("  none renders the export's pib-b snippets (Storelib has none)", blockFiles.every((f) => !read(`blocks/${f}`).includes("render 'pib-b-")))
/* Image side tiles has an empty case: the section's gallery draws it. */
const strayBranch = blockFiles.filter((f) => read(`blocks/${f}`).includes(CASE)).filter((f) => {
  const t = read(`blocks/${f}`)
  const type = f.replace(/\.liquid$/, "")
  const own = branchesOf(t, t.indexOf(CASE) + CASE.length).branches.get(type)
  if (!own) return true
  const want = pibOne.get(type)?.body ?? fixture.branches[type]
  return !want || own.body.trim() !== want.trim()
})
check("each block draws pib-one's branch for its type, or the export's while pib-one has none", strayBranch.length === 0, strayBranch)

console.log("\nThe three new blocks\n")
for (const t of NEW) {
  const text = read(`blocks/${t}.liquid`)
  const schema = JSON.parse(schemaOf(text).replace("{% schema %}", "").replace("{% endschema %}", "")) as { name: string; tag: unknown; presets: { name: string; category: string }[]; settings: { id?: string; default?: unknown }[] }
  check(`${t}: offered by Add block under Product, one root element`, schema.tag === null && schema.presets?.[0]?.category === "Product" && text.includes(`data-mt-type="${t}" {{ block.shopify_attributes }}`))
  check(`  its Add block sample is its name`, text.includes(`<p class="mt-block-preview__sample">${schema.name}</p>`))
}
for (const rel of Object.keys(fixture.files)) check(`${rel} is the export's${fixture.copy[rel] ? " with Storelib's copy" : ""}`, existsSync(join(BASE, rel)) && sha(asExported(rel, read(rel))) === fixture.files[rel])
check("the three snippets load the blocks' stylesheet; Delivery timeline its script", ["benefit-bullets", "delivery-timeline", "proof-badge"].every((s) => read(`snippets/${s}.liquid`).includes("{{ 'product-extra-blocks.css' | asset_url | stylesheet_tag }}")) && read("snippets/delivery-timeline.liquid").includes("{{ 'delivery-timeline.js' | asset_url }}\" defer"))
check("Social proof badge claims no count (its default, the blocks test page)", !/25,000\+/.test(read("blocks/proof_badge.liquid") + read("templates/product.blocks-test.json")))
const css = read("assets/product-extra-blocks.css")
check("the stylesheet sizes every icon it draws", /\.bb__icon \{[^}]*width: var\(--bb-icon, 18px\); height: var\(--bb-icon, 18px\)/.test(css) && /\.pbg__icon \{[^}]*width: 1\.4em; height: 1\.4em/.test(css) && /\.dtl__icon svg \{[^}]*width: 26px; height: 26px/.test(css))
check("a pill and the timeline's columns can shrink to a phone", /\.pbg__pill \{[^}]*max-width: 100%/.test(css) && /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(css))
const copy = NEW.map((t) => schemaOf(read(`blocks/${t}.liquid`))).join("\n")
check("no AI words or em dashes in their settings", !/\b(unlock|elevate|seamless|powerful|effortless|supercharge|transform)/i.test(copy) && !copy.includes("—"))

console.log("\nWhat the owner removed stays, for the stores and templates that use it\n")
check("blocks/_product-details.liquid (every installed product page with theme blocks is saved inside it)", existsSync(join(BASE, "blocks/_product-details.liquid")) && read("sections/main-product-tb.liquid").includes("type: '_product-details'"))
check("blocks/vertical_benefits.liquid and assets/block-verticalbenefits.css (Main product's Vertical benefits)", existsSync(join(BASE, "blocks/vertical_benefits.liquid")) && existsSync(join(BASE, "assets/block-verticalbenefits.css")) && read("snippets/pib-one.liquid").includes("block-verticalbenefits.css"))

console.log("\nTemplates\n")
const PRODUCT = ["blocks-test", "bundle-focus", "gallery-grid", "minimal", "stacked-media", "sticky-info", "story"]
for (const t of PRODUCT) {
  const main = tpl(`templates/product.${t}.json`).sections.main
  const details = main.blocks?.["product-details"]
  const kids = Object.values(details?.blocks ?? {})
  const absent = kids.filter((b) => !existsSync(join(BASE, "blocks", `${b.type}.liquid`))).map((b) => b.type)
  check(`product.${t}: the blocks stay in the static Product details block, each with its block file`, main.type === "main-product-tb" && details?.static === true && kids.length > 0 && Object.keys(main.blocks ?? {}).length === 1 && absent.length === 0 && (details?.block_order ?? []).length === kids.length, absent)
}
check("product.stacked-media: Benefit bullets in place of Vertical benefits", tpl("templates/product.stacked-media.json").sections.main.blocks?.["product-details"].blocks?.vertical_benefits_1.type === "benefit_bullets")
const bt = tpl("templates/product.blocks-test.json")
const btd = bt.sections.main.blocks!["product-details"]
check("product.blocks-test: the owner's new blocks (As seen in, Badges, Benefits stack, Bundle, Social proof badge), Specs badge out", ["as_seen_in_NWkA4D", "badges_T9EC8X", "benefits_stack_mt64", "bundle_GQKP4W", "proof_badge_LDaKAP"].every((b) => btd.blocks?.[b] && btd.block_order?.includes(b)) && !btd.blocks?.specs_badge_AVmp4d)
check("  and the owner's new sections, in the owner's order", ["countdown_timer1_6mxMHR", "announcement_bar_pro_4_kbnNB6", "heroproduct1_BMd3mF", "guarantee_banner_dgzMfp"].every((s) => bt.sections[s] && existsSync(join(BASE, "sections", `${bt.sections[s].type}.liquid`))) && bt.order.indexOf("countdown_timer1_6mxMHR") === bt.order.indexOf("product_info_tabs") + 1)
check("  every section listed once in order", bt.order.length === Object.keys(bt.sections).length && bt.order.every((k) => bt.sections[k]))
const btText = JSON.stringify(bt)
check("  in Storelib's words: no invented counts, offers or promises", !/(?<![$\d,])\d[\d,]*\+[ "]|Black Friday|40% off|Hurry Up!|Trust is built|Unlocked!/.test(btText))
check("  Storelib's earlier copy edits are kept", btText.includes('"done_text":"Your gift ships with this order."') && btText.includes("Rated 5 stars by our customers"))
const cart = tpl("templates/cart.json").sections["cart-items"]
check("cart: Storelib's three answers kept, the owner's payment and discount code questions added before the payment badges", cart.blocks?.faq_BDgWbT?.settings?.question === "When will my order arrive?" && cart.block_order?.join() === "faq_BDgWbT,faq_section_YwdEFh,faq_fCF8Pm,faq_xzMcPw,faq_payments_mt72,faq_codes_mt72,payment_badges_67Mgyc")
check("  no subscriptions promised (Storelib's checkout has none)", !/[Ss]ubscri/.test(JSON.stringify(cart)))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
