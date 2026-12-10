/**
 * ===========================================================================
 *  ROUND 87: THEMES AND LIVE SITES, WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * 1. A variant without a sale of its own was shown on sale. An imported
 *    theme's variant took the product's compare at price when it had none
 *    of its own (lib/storelib-theme/compat/objects.ts). A product's card
 *    carries its cheapest variant's compare at price, so a shirt whose Small
 *    is $20, was $30, drew Large at $25 as "$30 crossed out, Sale". Shopify
 *    answers nil for that variant, and Storelib's own product page
 *    (lib/products/product-page-model.ts priceFacts) shows no compare price.
 *
 * 2. A native product page told search engines a price and stock the page
 *    did not show. Its JSON-LD read the product row's own price and stock
 *    count (components/website-builder/theme/render-product.tsx
 *    productStructuredData), while the page draws the variant it opens on and
 *    sells only while a variant is available. A product whose options are
 *    priced on their own, or whose every option sold out, said the row's
 *    price and InStock to Google.
 *
 * 3. An imported theme's product priced by option cost $0.00. Its
 *    product.price was read from the card's price, which for options priced
 *    apart is a range ("$20.00 – $30.00", lib/pricing/list-price.ts) and
 *    parses to 0. Dawn's price snippet reads `target.price` on a card: the
 *    shop's grid said "From $0.00", and the page's JSON-LD (compat-search.ts)
 *    said 0.00. It is now its lowest variant's, as Shopify's product.price is.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { productObject } from "@/lib/storelib-theme/compat/objects"
import * as model from "@/lib/products/product-page-model"
import { toCard } from "@/lib/website-builder/shop-products"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}
const root = process.cwd()
type O = Record<string, unknown>

function variantCompare() {
  out("\n1. A variant's compare at price is its own")
  const card = {
    id: "p1",
    settings: {
      title: "Shirt", slug: "shirt", url: "/products/shirt", price: "$20.00", compare_price: "$30.00", image: "", images: [], kind: "physical", available: true,
      options: [{ name: "Size", values: ["Small", "Large"] }],
      variants: [
        { id: "vs", name: "Small", options: ["Small", null, null], price: "$20.00", compare_price: "$30.00", available: true },
        { id: "vl", name: "Large", options: ["Large", null, null], price: "$25.00", compare_price: "", available: true },
      ],
    },
  }
  const p = productObject(card as never) as O
  const vs = p.variants as O[]
  const small = vs.find((v) => v.id === "vs")!
  const large = vs.find((v) => v.id === "vl")!
  check("Small keeps its own compare at price", small.compare_at_price === 3000, small.compare_at_price)
  check("Large, with none of its own, has none (as on Shopify and Storelib's own page)", large.compare_at_price === null, large.compare_at_price)
  check("the product's compare at range is its variants'", p.compare_at_price_min === 3000 && p.compare_at_price_max === 3000 && p.compare_at_price_varies === false)
  const chosen = productObject(card as never, { selectedVariantId: "vl" }) as O
  check("Large chosen: no compare at price to strike through", (chosen.selected_or_first_available_variant as O).compare_at_price === null)

  /* A product without variants still has its own. */
  const plain = productObject({ id: "p2", settings: { title: "Guide", slug: "guide", url: "/products/guide", price: "$9.00", compare_price: "$12.00", image: "", images: [], kind: "digital", available: true, variants: [], options: [] } } as never) as O
  check("a product without variants keeps its compare at price", plain.compare_at_price === 1200 && (plain.variants as O[])[0].compare_at_price === 1200)
}

function offers() {
  out("\n2. A native product page's JSON-LD says what the page shows")
  const offerFacts = (model as Record<string, unknown>).offerFacts as ((p: unknown) => { priceCents: number; inStock: boolean }) | undefined
  check("product-page-model has offerFacts", typeof offerFacts === "function")
  if (offerFacts) {
    const base = { id: "p", title: "Shirt", slug: "shirt", type: "physical", price_cents: 1500, compare_at_cents: null, pay_what_you_want: false, pwyw_min_price_cents: null, pwyw_suggested_price_cents: null, options: [], images: [], inventory_left: null }
    const v = (id: string, price: number, available: boolean) => ({ id, name: id, options: [id, null, null], price_cents: price, compare_at_cents: null, image_url: null, available, left: null, max_quantity: 99, pay_what_you_want: false, pwyw_min_price_cents: null, pwyw_suggested_price_cents: null })
    const priced = offerFacts({ ...base, variants: [v("S", 2500, false), v("M", 2800, true), v("L", 3000, true)] })
    check("the price is the variant the page opens on (the first that sells), not the row's", priced.priceCents === 2800 && priced.inStock === true, priced)
    const gone = offerFacts({ ...base, variants: [v("S", 2500, false), v("M", 2800, false)] })
    check("every variant sold out: out of stock", gone.inStock === false, gone)
    const none = offerFacts({ ...base, variants: [] })
    check("no variants: the product's own price, in stock", none.priceCents === 1500 && none.inStock === true, none)
    const last = offerFacts({ ...base, variants: [], inventory_left: 0 })
    check("no variants and none left: out of stock", last.inStock === false, last)
    const pwyw = offerFacts({ ...base, pay_what_you_want: true, pwyw_min_price_cents: 500, variants: [] })
    check("pay what you want: its minimum", pwyw.priceCents === 500, pwyw)
  }
  const src = readFileSync(join(root, "components/website-builder/theme/render-product.tsx"), "utf8")
  const body = src.slice(src.indexOf("export async function productStructuredData"), src.indexOf("export async function renderProduct"))
  check("productStructuredData reads the page's own product facts", /\bofferFacts\b/.test(body) && !/priceCents:\s*product\.price_cents/.test(body))
}

function priceRange() {
  out("\n3. An imported theme's product priced by option has its lowest price, not 0")
  const row = { id: "11111111-1111-4111-8111-111111111111", title: "Shirt", slug: "shirt", price_cents: 2000, compare_at_cents: null, thumbnail_url: null, gallery_urls: [], type: "physical", status: "published" }
  const vs = [
    { id: "a", product_id: row.id, name: "S", price_cents: 2000, compare_at_price_cents: null, position: 0, active: true, option1: "S" },
    { id: "b", product_id: row.id, name: "L", price_cents: 3000, compare_at_price_cents: null, position: 1, active: true, option1: "L" },
  ]
  const card = toCard(row as never, vs as never, [{ product_id: row.id, name: "Size", values: ["S", "L"], position: 0 }] as never)
  check("the shop's card says a range", /20\.00.+30\.00/.test(String(card.settings.price)), card.settings.price)
  const p = productObject(card as never) as O
  check("product.price is its lowest variant's, as on Shopify", p.price === 2000, { price: p.price, min: p.price_min, max: p.price_max })
  check("price_min and price_max are its variants'", p.price_min === 2000 && p.price_max === 3000 && p.price_varies === true)
  /* A section that reads only what Dawn's price snippet reads: `target.price`, "From" when it varies. */
  const sold = { ...card, settings: { ...card.settings, variants: (card.settings.variants as O[]).map((v) => ({ ...v, available: v.id === "b" })) } }
  check("its lowest price stays its lowest, sold out or not (Shopify's price_min)", (productObject(sold as never) as O).price === 2000)
  const lone = productObject({ id: "p3", settings: { title: "Mug", slug: "mug", url: "/products/mug", price: "$1,250.00", compare_price: "", image: "", images: [], kind: "physical", available: true, variants: [], options: [] } } as never) as O
  check("a product without variants keeps its own price", lone.price === 125000, lone.price)
}

variantCompare()
offers()
priceRange()
out(`\n${passed} passed, ${failed} failed`)
if (failed) {
  out(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
process.exit(0)
