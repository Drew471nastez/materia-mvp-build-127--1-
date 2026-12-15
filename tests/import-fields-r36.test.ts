/**
 * Products › Import from a link, round 36: every field a store page gives
 * reaches the draft, in the shape the tables accept.
 *
 *   - A Shopify variant with no SKU (most stores leave it blank) is written as
 *     no SKU. It used to be written as "", which product_variants' check
 *     (sku 1 to 64 characters, physical commerce part) refuses, and a link
 *     import with any refused variant is undone whole: every such product
 *     failed with "The draft could not be saved".
 *   - Barcode, weight, shipping and tax per variant come across, a compare-at
 *     only when it is above the price (stores often send it equal, or 0).
 *   - The product's own compare-at (one variant's, or the cheapest variant's),
 *     its page's search description and a plain product's weight are written.
 *
 * Fixtures are the saved real Shopify answers in tests/fixtures/product-imports
 * and pages written in each platform's shape. The in-memory database enforces
 * the same column checks the SQL does, so a value the database would refuse
 * fails here too. Nothing leaves the machine.
 */
import { strict as assert } from "node:assert"
import { readFileSync } from "node:fs"
import { compareAbove, pageSeoDescription, parseGumroadProduct, parsePayhipProduct, parseShopifyProduct, shopifyJsonProduct, type LinkProduct } from "../lib/products/import/product-link"
import { importGumroadItem, linkProductExtras, linkVariantColumns } from "../lib/products/import/gumroad-server"
import { fakeDb } from "./_fake-db"

let checks = 0
async function check(name: string, run: () => void | Promise<void>) { await run(); checks++; console.log(`  ok  ${name}`) }
const fixture = (name: string) => readFileSync(`tests/fixtures/product-imports/${name}`, "utf8")

const SHOP = "https://linen-and-loom.example"
const HEAD = `<!doctype html><html><head><title>Linen Apron</title>
<meta name="description" content="Stonewashed linen apron, made to order in Lisbon &amp; shipped worldwide.">
<script>Shopify.currency = {"active":"EUR","rate":"1.0"};</script></head><body></body></html>`
/* /products/<handle>.js as Shopify answers it: hundredths, a blank SKU, a compare-at equal to the price, grams as weight. */
const APRON = {
  id: 8123456789012, title: "Linen Apron", handle: "linen-apron", description: "<p>Stonewashed linen.</p>", vendor: "Linen & Loom", type: "Aprons", tags: ["kitchen"],
  price: 3800, compare_at_price: 4500, images: ["//cdn.shopify.com/s/files/1/apron.jpg?v=1", "//cdn.shopify.com/s/files/1/apron-back.jpg?v=1", "//cdn.shopify.com/s/files/1/apron.jpg?v=1"],
  options: [{ name: "Colour", position: 1, values: ["Natural", "Charcoal"] }],
  variants: [
    { id: 1, title: "Natural", options: ["Natural"], sku: "", barcode: "", price: 3800, compare_at_price: 4500, weight: 320, requires_shipping: true, taxable: true, featured_image: { src: "//cdn.shopify.com/s/files/1/apron.jpg?v=1" } },
    { id: 2, title: "Charcoal", options: ["Charcoal"], sku: null, barcode: "4006381333931", price: 4200, compare_at_price: 4200, weight: 340, requires_shipping: true, taxable: false, featured_image: null },
  ],
}

/* ── the parser ─────────────────────────────────────────────────────────── */

await check("compare-at is kept only above the price", () => {
  assert.equal(compareAbove(4500, 3800), 4500)
  assert.equal(compareAbove(3800, 3800), null)
  assert.equal(compareAbove(0, 3800), null)
  assert.equal(compareAbove(null, 3800), null)
})
await check("Shopify .js: blank SKU and barcode are none, barcode, weight, shipping and tax per variant, compare-at equal to the price dropped", () => {
  const p = parseShopifyProduct(APRON, HEAD, `${SHOP}/products/linen-apron`)
  assert.equal(p.variants[0].sku, undefined); assert.equal(p.variants[0].barcode, undefined)
  assert.equal(p.variants[1].barcode, "4006381333931")
  assert.deepEqual(p.variants.map((v) => [v.weightGrams, v.requiresShipping, v.taxable, v.compareAtCents]), [[320, true, true, 4500], [340, true, false, null]])
  assert.deepEqual(p.images, ["https://cdn.shopify.com/s/files/1/apron.jpg?v=1", "https://cdn.shopify.com/s/files/1/apron-back.jpg?v=1"], "every image once, in order")
})
await check("Shopify: the product's compare-at is its cheapest variant's, its search description the page's own", () => {
  const p = parseShopifyProduct(APRON, HEAD, `${SHOP}/products/linen-apron`)
  assert.equal(p.priceCents, 3800); assert.equal(p.compareAtCents, 4500)
  assert.equal(p.seoDescription, "Stonewashed linen apron, made to order in Lisbon & shipped worldwide.")
  assert.equal(p.weightGrams, null, "a product with variants keeps weight on its variants")
})
await check("Shopify .json (units): a one variant product carries its compare-at, SKU and grams on the product", () => {
  const json = { product: { id: 7, title: "Mug", handle: "mug", body_html: "<p>Stoneware.</p>", vendor: "Kiln", product_type: "Mugs", tags: "mug, kitchen", images: [{ id: 1, src: "https://cdn.shopify.com/s/files/1/mug.jpg" }], options: [{ name: "Title", values: ["Default Title"] }], variants: [{ id: 70, title: "Default Title", option1: "Default Title", price: "24.00", compare_at_price: "30.00", sku: "MUG-1", grams: 410, requires_shipping: true, taxable: true }] } }
  const p = parseShopifyProduct(shopifyJsonProduct(json), HEAD, `${SHOP}/products/mug`)
  assert.deepEqual(p.variants, []); assert.equal(p.priceCents, 2400); assert.equal(p.compareAtCents, 3000); assert.equal(p.weightGrams, 410); assert.equal(p.type, "physical")
})
await check("Shopify, real .js (Allbirds): barcode and weight per variant, the product's compare-at", () => {
  const p = parseShopifyProduct(JSON.parse(fixture("shopify-allbirds-dasher.js.json")), fixture("shopify-allbirds-dasher-page.html"), "https://www.allbirds.com/products/womens-tree-dashers-natural-white-true-navy")
  assert.equal(p.variants[0].barcode, "196942071441"); assert.equal(p.variants[0].weightGrams, 600); assert.equal(p.variants[0].taxable, true)
  assert.equal(p.compareAtCents, 14000)
})
await check("Shopify, real /products.json (Kith): grams become the variant's weight", () => {
  const raw = JSON.parse(fixture("shopify-kith-products-page.json")).products[1]
  const p = parseShopifyProduct(shopifyJsonProduct(raw), '<script>Shopify.currency = {"active":"USD","rate":"1.0"};</script>', "https://kith.com/products/aajs3931")
  assert.equal(p.variants[0].weightGrams, 1361); assert.equal(p.compareAtCents, 13000)
})
await check("search description: meta description, then og:description, tags stripped, at most 320 characters", () => {
  assert.equal(pageSeoDescription('<meta property="og:description" content="Only og">'), "Only og")
  assert.equal(pageSeoDescription("<html></html>"), null)
  assert.equal(pageSeoDescription(`<meta name="description" content="${"a".repeat(400)}">`)?.length, 320)
})
await check("Gumroad and Payhip products say no compare-at and no weight", () => {
  const gumroad = parseGumroadProduct(fixture("gumroad-layla-page.html"), "https://heartmarksman.gumroad.com/l/Layla_by_Heartmarksman")
  assert.equal(gumroad.compareAtCents, null); assert.equal(gumroad.weightGrams, null)
  const payhip = parsePayhipProduct('<script type="application/ld+json">{"@type":"Product","name":"Planner","description":"A planner.","offers":{"@type":"Offer","price":"12.00","priceCurrency":"USD"}}</script><meta name="description" content="A planner for Notion.">', "https://payhip.com/b/AbC12")
  assert.equal(payhip.compareAtCents, null); assert.equal(payhip.seoDescription, "A planner for Notion.")
})

/* ── the columns written ────────────────────────────────────────────────── */

await check("variant columns: nothing empty or too long reaches a checked column", () => {
  const cols = linkVariantColumns({ name: "x", priceCents: 1000, payWhatYouWant: false, options: ["  ", "M".repeat(150)], sku: "   ", barcode: "B".repeat(80), weightGrams: 2_000_000, compareAtCents: 900 }, 1000, new Map())
  assert.equal(cols.option1, null); assert.equal((cols.option2 as string).length, 100); assert.equal(cols.sku, null)
  assert.equal((cols.barcode as string).length, 64); assert.equal(cols.weight_grams, null); assert.equal(cols.compare_at_price_cents, null)
  assert.ok(!("taxable" in cols) && !("requires_shipping" in cols), "unsaid is left to the table's default")
})
await check("product extras: compare-at only above the price, a weight only for a physical product", () => {
  const base = { compareAtCents: 3000, seoDescription: "  Stoneware mug.  ", weightGrams: 410, type: "physical" } as LinkProduct
  assert.deepEqual(linkProductExtras(base, 2400), { compare_at_cents: 3000, seo_description: "Stoneware mug.", weight_grams: 410 })
  assert.deepEqual(linkProductExtras({ ...base, type: "digital" }, 3000), { seo_description: "Stoneware mug." })
  assert.equal(linkProductExtras({ ...base, compareAtCents: null, seoDescription: null, type: "digital" }, 2400), null)
})

/* ── end to end, against a database with the SQL's checks ──────────────── */

const LEN = (min: number, max: number) => (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.length >= min && v.length <= max)
const CHECKS: Record<string, (v: unknown) => boolean> = { sku: LEN(1, 64), barcode: LEN(1, 64), option1: LEN(1, 100), option2: LEN(1, 100), option3: LEN(1, 100), weight_grams: (v) => v === null || v === undefined || (typeof v === "number" && v >= 0 && v <= 1_000_000) }
/* fakeDb with product_variants' CHECKs from supabase/migrations/20261022_physical_commerce.sql: a refused row fails the whole insert, as Postgres does. */
function checkedDb(tables: Record<string, Record<string, unknown>[]>) {
  const db = fakeDb(tables, { unique: { product_import_links: [["creator_id", "source", "external_id"]] } })
  const from = db.from.bind(db)
  db.from = ((table: string) => {
    const q = from(table)
    if (table !== "product_variants") return q
    const insert = q.insert.bind(q)
    q.insert = ((rows: Record<string, unknown> | Record<string, unknown>[]) => {
      const bad = (Array.isArray(rows) ? rows : [rows]).some((r) => Object.entries(CHECKS).some(([k, ok]) => !ok(r[k])))
      return bad ? { error: { code: "23514", message: "new row for relation \"product_variants\" violates check constraint" }, data: null, then: (res: (v: unknown) => unknown) => Promise.resolve({ error: { code: "23514" }, data: null }).then(res) } : insert(rows)
    }) as typeof q.insert
    return q
  }) as typeof db.from
  /* Storage that accepts every picture, as the public bucket does. */
  ;(db as unknown as { storage: unknown }).storage = { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files.storelib.test/${path}` } }), remove: async () => ({ error: null }) }) }
  return db
}
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"))
const item = (p: LinkProduct) => ({ gumroadId: p.externalId, title: p.title, descriptionHtml: p.descriptionHtml, priceCents: p.priceCents, payWhatYouWant: p.payWhatYouWant, images: p.images, variants: p.variants, tags: p.tags })
const fresh = () => ({ products: [] as Record<string, unknown>[], product_variants: [] as Record<string, unknown>[], product_options: [] as Record<string, unknown>[], product_import_links: [] as Record<string, unknown>[] })

await check("a Shopify product whose variants have no SKU imports, with every field on its variants and the product", async () => {
  const t = fresh()
  const p = parseShopifyProduct(APRON, HEAD, `${SHOP}/products/linen-apron`)
  const r = await importGumroadItem(checkedDb(t), { creatorId: "c1", userId: "u1" }, item(p), { source: "shopify", linkProduct: p, imageUrl: (u) => u, fetchImage: async () => PNG })
  assert.equal(r.status, "imported", JSON.stringify(r))
  assert.deepEqual(t.product_variants.map((v) => [v.option1, v.sku, v.barcode, v.weight_grams, v.taxable, v.requires_shipping, v.compare_at_price_cents, v.price_cents]), [["Natural", null, null, 320, true, true, 4500, 3800], ["Charcoal", null, "4006381333931", 340, false, true, null, 4200]])
  assert.ok(typeof t.product_variants[0].image_url === "string", "the variant's picture, copied")
  const row = t.products[0]
  assert.equal(row.status, "draft"); assert.equal(row.compare_at_cents, 4500); assert.equal(row.seo_description, "Stonewashed linen apron, made to order in Lisbon & shipped worldwide.")
  assert.equal((row.gallery_urls as string[]).length, 2)
})
await check("before: the same product with an empty SKU written as \"\" is refused by the variants' check", async () => {
  const t = fresh()
  const r = await checkedDb(t).from("product_variants").insert([{ product_id: "x", name: "Natural", sku: "" }])
  assert.equal((r as { error: { code: string } }).error.code, "23514")
})
await check("importing the same link again makes no second product", async () => {
  const t = fresh()
  const db = checkedDb(t)
  const p = parseShopifyProduct(APRON, HEAD, `${SHOP}/products/linen-apron`)
  const deps = { source: "shopify" as const, linkProduct: p, imageUrl: () => null, fetchImage: async () => null }
  const first = await importGumroadItem(db, { creatorId: "c1", userId: "u1" }, item(p), deps)
  const again = await importGumroadItem(db, { creatorId: "c1", userId: "u1" }, item(p), deps)
  assert.equal(first.status, "imported"); assert.equal(again.status, "exists"); assert.equal(t.products.length, 1)
})

console.log(`\n${checks} checks passed`)
