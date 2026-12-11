/**
 * ===========================================================================
 *  ROUND 90: A LIVE WEBSITE'S SHOP, AS A VISITOR USES IT
 * ===========================================================================
 * Found by driving the Materia merch template, drawn by the engine a live
 * website answers with (lib/storelib-theme/compat/site.ts), in headless
 * Chromium at 390 and 1280 (scripts/check-live-shop-r90.mjs), and pinned
 * here through the engine itself, with no browser.
 *
 * 1. The language and country selectors sent every visitor to the home page.
 *    Shopify's {% form 'localization' %} carries the page it is on as
 *    return_to; ours did not, and Materia's switchers (like Dawn's) never
 *    write one, so choosing Francais or Germany (EUR) on a product page
 *    landed on /fr or / instead of that product.
 * 2. Price, low to high put a product whose options cost different amounts
 *    first, as if free: its card's price is "$10.00 – $20.00", read as one
 *    number that is not a number (0).
 * 3. Page 2 of a collection with two values of one filter ticked (Size S
 *    and M) kept only the last: the page's query was read one value a key,
 *    so the list and its count changed under the visitor.
 * 4. A visitor shown prices in a market's currency (Markets and languages)
 *    filtered by price in the store's: the cards say yen, the From and To
 *    boxes are read as yen, but each product's own price in minor units
 *    (price_cents) stayed in dollars. ¥1,000 to ¥100,000 left none of a
 *    shop whose cheapest is ¥4,218, and the slider ended at the dollar max.
 * 5. The brand and the tags a creator gives a product in Products reached
 *    the filters only: the theme's product.vendor was always "" and
 *    product.tags always empty (Show vendor drew nothing, Tags said N/A),
 *    and the search box found a product by its title, category and words
 *    only, so "Northwind" (its brand), "organic" (a tag) or "XL" (one of
 *    its sizes, which Materia's own search asks for: variants.title)
 *    found nothing.
 * 6. With the brand now on product.vendor, a theme's {{ product.vendor |
 *    link_to_vendor }} (and link_to_type) led to /collections/vendors?q=...
 *    which answered 404, and a search for vendor:"X" or tag:x found nothing.
 * 7. Date, new to old kept whatever order the list came in and old to new
 *    reversed it: right for All products (read newest first), wrong for a
 *    collection in the creator's own order. product.created_at was null.
 *
 *   node <run-some> tests/live-sites-r90.test.ts
 */
import { answer, type SiteData, type SiteRequest } from "../lib/storelib-theme/compat/site"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { compatPrices } from "../lib/markets/compat-prices"
import { productObject } from "../lib/storelib-theme/compat/objects"
import { pricingFor } from "../lib/markets/pricing"
import { toCard, PRODUCT_COLUMN_SETS } from "../lib/website-builder/shop-products"
import { applyCatalogQuery, parseCatalogQuery } from "../lib/products/catalog-filters"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 900)}` : ""}`)
  }
}

const request = (path: string, init: Partial<SiteRequest> = {}): SiteRequest => {
  const u = new URL(path, "http://x")
  return { method: "GET", path: u.pathname, query: u.searchParams, body: null, cart: [], ...init }
}
const get = async (site: SiteData, path: string) => String((await answer(site, request(path))).body)
const amp = (s: string) => s.replace(/&amp;/g, "&")

type Card = SiteData["products"][number]
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T

async function main() {
  const imported = await importTemplate("materia/merch")
  const built = auditSite(imported, "merch", false, { own: false })
  const site = built.site
  const first = site.products[0]
  const slug = String(first.settings.slug)

  console.log("\n1. the language and country selectors keep the visitor on their page\n")
  {
    const html = await get(site, `/products/${slug}`)
    const forms = [...html.matchAll(/<form\b[^>]*action="\/localization"[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[1])
    check("the product page has the theme's localization forms", forms.length > 0, forms.length)
    const back = forms.map((f) => /name="return_to" value="([^"]*)"/.exec(f)?.[1] ?? null)
    check("  each says the page it is on as return_to, as Shopify's form does", forms.length > 0 && back.every((b) => b === `/products/${slug}`), back)
    const collection = await get(site, "/collections/all?filter.v.option.size=S")
    const there = [...collection.matchAll(/<form\b[^>]*action="\/localization"[^>]*>([\s\S]*?)<\/form>/g)].map((m) => amp(/name="return_to" value="([^"]*)"/.exec(m[1])?.[1] ?? ""))
    check("  on a filtered collection, with its filters", there.length > 0 && there.every((b) => b === "/collections/all?filter.v.option.size=S"), there)

    const post = (body: Record<string, unknown>, referer?: string) => answer(site, request("/localization", { method: "POST", body, referer }))
    const fr = await post({ form_type: "localization", language_code: "fr", storelib_country: "US", return_to: `/products/${slug}` })
    check("choosing Francais on a product page opens that product in French", fr.headers?.Location === `/fr/products/${slug}`, fr.headers)
    /* A page drawn before the field was there (a copy a cache still holds) posts none: the page it was posted from is where the visitor was. */
    const old = await post({ form_type: "localization", language_code: "fr", storelib_country: "US" }, `/products/${slug}?variant=x`)
    check("  a form with no return_to goes back to the page it was posted from", old.headers?.Location === `/fr/products/${slug}?variant=x`, old.headers)
    const country = await post({ form_type: "localization", country_code: "DE", storelib_country: "US" }, "/cart")
    check("  choosing Germany on the cart stays on the cart", country.headers?.Location === "/cart" && (country.cookies ?? []).some((c) => /DE/.test(c)), { headers: country.headers, cookies: country.cookies })
    const away = await post({ form_type: "localization", language_code: "fr" }, undefined)
    check("  with neither, the home page in French, as before", away.headers?.Location === "/fr", away.headers)
  }

  console.log("\n2. Price, low to high reads a product whose options cost different amounts by its lowest\n")
  {
    const s: SiteData = { ...site, products: [], collections: [] }
    const make = (i: number, title: string, price: string, variants: { price: string; cents: number }[] = []): Card => {
      const p = clone(first)
      p.id = `00000000-0000-4000-8000-${String(800000 + i).padStart(12, "0")}`
      Object.assign(p.settings, { title, slug: `r90-${i}`, url: `/products/r90-${i}`, price, compare_price: "", options: variants.length ? [{ name: "Size", values: variants.map((_, k) => `S${k}`) }] : [] })
      p.settings.variants = variants.map((v, k) => ({ id: `00000000-0000-4000-8000-${String(810000 + i * 10 + k).padStart(12, "0")}`, name: `S${k}`, options: [`S${k}`], price: v.price, price_cents: v.cents, compare_price: "", available: true, image: "" }))
      return p
    }
    s.products = [make(1, "Ranged tee", "$30.00 – $50.00", [{ price: "$30.00", cents: 3000 }, { price: "$50.00", cents: 5000 }]), make(2, "Cheap cap", "$5.00"), make(3, "Mid mug", "$20.00"), make(4, "Dear coat", "$90.00")]
    const order = async (sort: string) => {
      const html = await get(s, `/collections/all?sort_by=${sort}`)
      return [...html.matchAll(/(Ranged tee|Cheap cap|Mid mug|Dear coat)/g)].map((m) => m[1]).filter((t, i, all) => all.indexOf(t) === i)
    }
    const up = await order("price-ascending")
    check("low to high: $5, $20, from $30, $90", up.join(",") === "Cheap cap,Mid mug,Ranged tee,Dear coat", up)
    const down = await order("price-descending")
    check("high to low: $90, from $30, $20, $5", down.join(",") === "Dear coat,Ranged tee,Mid mug,Cheap cap", down)
  }

  console.log("\n3. the next page of a collection keeps every value of a filter\n")
  {
    const s: SiteData = { ...site, collections: [] }
    s.products = Array.from({ length: 60 }, (_, i) => {
      const p = clone(first)
      p.id = `00000000-0000-4000-8000-${String(900000 + i).padStart(12, "0")}`
      const size = ["S", "M", "L"][i % 3]
      Object.assign(p.settings, { title: `Tee ${i}`, slug: `tee-${i}`, url: `/products/tee-${i}`, options: [{ name: "Size", values: [size] }] })
      p.settings.variants = [{ id: `00000000-0000-4000-8000-${String(950000 + i).padStart(12, "0")}`, name: size, options: [size], price: "$20.00", compare_price: "", available: true, image: "" }]
      return p
    })
    const html = await get(s, "/collections/all?filter.v.option.size=S&filter.v.option.size=M")
    const pages = [...html.matchAll(/href="([^"]*[?&]page=2[^"]*)"/g)].map((m) => amp(m[1]))
    check("the collection has a link to page 2", pages.length > 0, pages.length)
    const both = pages.filter((h) => /filter\.v\.option\.size=S/.test(h) && /filter\.v\.option\.size=M/.test(h))
    check("  every link to page 2 keeps both sizes", pages.length > 0 && both.length === pages.length, pages.slice(0, 3))
    const two = await get(s, pages[0] ?? "/collections/all?page=2")
    const count = (h: string) => /(\d+) products?/.exec(h.replace(/<[^>]+>/g, " "))?.[1] ?? null
    check("  and page 2 counts the same 40 products page 1 did", count(two) === "40" && count(html) === "40", { one: count(html), two: count(two) })
  }

  console.log("\n4. a price filter in a market's currency reads the prices in that currency\n")
  {
    const now = Date.parse("2026-10-11T12:00:00Z")
    const fx = { asOf: "2026-10-09", rates: { USD: 1.1, JPY: 160 } }
    const pricing = pricingFor({ id: "jp", name: "Japan", currency: "JPY", rounding: "none", adjustBps: 0 }, "USD", fx, now)!
    const withCents = site.products.map((c) => ({ ...c, settings: { ...c.settings, price_cents: Math.round(Number(String(c.settings.price).replace(/[^0-9.]/g, "")) * 100), variants: ((c.settings.variants as Record<string, unknown>[] | undefined) ?? []).map((v) => ({ ...v, price_cents: Math.round(Number(String(v.price).replace(/[^0-9.]/g, "")) * 100) })) } }))
    const inYen = withCents.map((c) => ({ ...c, settings: compatPrices(c.settings, pricing, "en", c.id) }))
    const s: SiteData = { ...site, products: inYen as Card[], collections: [], shop: { ...site.shop, currency: "JPY", moneyFormat: "¥{{amount_no_decimals}}" } }
    const count = (h: string) => /(\d+) products?/.exec(h.replace(/<[^>]+>/g, " "))?.[1] ?? null
    const all = count(await get(s, "/collections/all"))
    const cheapest = Math.min(...inYen.map((c) => Math.round(Number(c.settings.price))))
    check("the shop's cards are in yen, the cheapest above ¥1,000", cheapest > 1000, { cheapest })
    const wide = count(await get(s, "/collections/all?filter.v.price.gte=1000&filter.v.price.lte=100000"))
    check("  ¥1,000 to ¥100,000 keeps every product", wide !== null && wide === all, { all, wide })
    const under = count(await get(s, "/collections/all?filter.v.price.lte=1000"))
    check("  up to ¥1,000 keeps none", under === "0" || under === null, { under })
    const conv = (c: Card) => (c.settings as Record<string, unknown>).price_cents
    check("  each card's price_cents is the yen price the card says, in hundredths", inYen.every((c, i) => conv(c) === Math.round(Number(c.settings.price) * 100) && conv(withCents[i] as Card) !== conv(c)), inYen.slice(0, 2).map((c) => [c.settings.price, conv(c)]))
  }

  console.log("\n5. a product's brand, tags and options, in the theme and in search\n")
  {
    const p = clone(first)
    Object.assign(p.settings, { title: "Plain hoodie", slug: "plain-hoodie", url: "/products/plain-hoodie", vendor: "Northwind", tags: ["organic", "winter"], options: [{ name: "Size", values: ["S", "XL"] }] })
    p.settings.variants = ["S", "XL"].map((x, k) => ({ id: `00000000-0000-4000-8000-${String(990000 + k).padStart(12, "0")}`, name: x, options: [x], price: "$50.00", compare_price: "", available: true, image: "" }))
    const o = productObject(p)
    check("product.vendor is its brand", o.vendor === "Northwind", o.vendor)
    check("  product.tags are its tags", JSON.stringify(o.tags) === JSON.stringify(["organic", "winter"]), o.tags)
    const other = clone(first)
    Object.assign(other.settings, { title: "Linen shirt", slug: "linen-shirt", url: "/products/linen-shirt", vendor: "", tags: [], options: [{ name: "Size", values: ["S", "M"] }] })
    other.settings.variants = ["S", "M"].map((x, k) => ({ id: `00000000-0000-4000-8000-${String(991000 + k).padStart(12, "0")}`, name: x, options: [x], price: "$40.00", compare_price: "", available: true, image: "" }))
    other.id = "00000000-0000-4000-8000-000000991999"
    const s: SiteData = { ...site, products: [p, other], collections: [] }
    const found = async (q: string) => {
      const r = await answer(s, request(`/search/suggest.json?q=${encodeURIComponent(q)}&resources[limit]=10`))
      return ((JSON.parse(String(r.body)).resources.results.products ?? []) as { title: string }[]).map((x) => x.title)
    }
    for (const [q, want] of [["northwind", "Plain hoodie"], ["organic hoodie", "Plain hoodie"], ["xl", "Plain hoodie"], ["linen", "Linen shirt"]] as const) {
      const got = await found(q)
      check(`  "${q}" finds ${want} and only it`, got.length === 1 && got[0] === want, got)
    }
    const page = await get(s, "/search?q=northwind")
    const said = /(\d+) results? found/.exec(page.replace(/<[^>]+>/g, " "))?.[1] ?? null
    check("  the search page finds it by its brand too", said === "1" && /Plain hoodie/i.test(page), said)
  }

  console.log("\n6. a brand or a type a theme links to opens its products\n")
  {
    const p = clone(first)
    Object.assign(p.settings, { title: "Plain hoodie", slug: "plain-hoodie", url: "/products/plain-hoodie", vendor: "Northwind", category: "Hoodies", tags: ["organic"] })
    const other = clone(first)
    other.id = "00000000-0000-4000-8000-000000992999"
    Object.assign(other.settings, { title: "Linen shirt", slug: "linen-shirt", url: "/products/linen-shirt", vendor: "Southwind", category: "Shirts", tags: [] })
    const s: SiteData = { ...site, products: [p, other], collections: [] }
    /* What a theme's {{ product.vendor | link_to_vendor }} and {{ product.type | link_to_type }} write (./filters.ts). */
    const vendor = await answer(s, request("/collections/vendors?q=Northwind"))
    const vendorHtml = String(vendor.body ?? "")
    check("/collections/vendors?q=Northwind opens a page, not a 404", vendor.status === 200, vendor.status)
    /* The collection's own count: a section below it (Materia's "you may also like") draws other products. */
    const said = (h: string) => /(\d+) products?/.exec(h.replace(/<[^>]+>/g, " "))?.[1] ?? null
    check("  with the Northwind product alone", /Plain hoodie/.test(vendorHtml) && said(vendorHtml) === "1", said(vendorHtml))
    const type = await answer(s, request("/collections/types?q=hoodies"))
    const typeHtml = String(type.body ?? "")
    check("/collections/types?q=hoodies lists the hoodie only", type.status === 200 && /Plain hoodie/.test(typeHtml) && said(typeHtml) === "1", { status: type.status, said: said(typeHtml) })
    const found = async (q: string) => {
      const r = await answer(s, request(`/search/suggest.json?q=${encodeURIComponent(q)}&resources[limit]=10`))
      return ((JSON.parse(String(r.body)).resources.results.products ?? []) as { title: string }[]).map((x) => x.title)
    }
    const byVendor = await found('vendor:"Northwind"')
    check("  a search for vendor:\"Northwind\" finds it", byVendor.length === 1 && byVendor[0] === "Plain hoodie", byVendor)
    const byTag = await found("tag:organic")
    check("  and tag:organic", byTag.length === 1 && byTag[0] === "Plain hoodie", byTag)
  }

  console.log("\n7. Date, new to old and old to new sort by when each product was made\n")
  {
    /* Every read of the shop's products asks for created_at, the column it is already ordered by. */
    check("each products read asks for created_at", PRODUCT_COLUMN_SETS.every((cols) => /\bcreated_at\b/.test(cols)), PRODUCT_COLUMN_SETS.filter((cols) => !/\bcreated_at\b/.test(cols)).length)
    const row = { id: "00000000-0000-4000-8000-000000993001", title: "Old tee", slug: "old-tee", price_cents: 2000, compare_at_cents: null, thumbnail_url: null, status: "published", created_at: "2026-01-05T10:00:00Z" }
    const card = toCard(row as never)
    check("  a card keeps when its product was made", (card.settings as Record<string, unknown>).created_at === "2026-01-05T10:00:00Z", (card.settings as Record<string, unknown>).created_at)
    const o = productObject(card as never)
    check("  product.created_at and product.published_at say it", o.created_at === "2026-01-05T10:00:00Z" && o.published_at === "2026-01-05T10:00:00Z", { c: o.created_at, p: o.published_at })

    /* A collection in the creator's own order: middle, newest, oldest. */
    const make = (i: number, title: string, at: string): Card => {
      const p = clone(first)
      p.id = `00000000-0000-4000-8000-${String(994000 + i).padStart(12, "0")}`
      Object.assign(p.settings, { title, slug: `d-${i}`, url: `/products/d-${i}`, created_at: at })
      return p
    }
    const mid = make(1, "March mug", "2026-03-01T00:00:00Z")
    const fresh = make(2, "June cap", "2026-06-01T00:00:00Z")
    const old = make(3, "January tee", "2026-01-01T00:00:00Z")
    const s: SiteData = { ...site, products: [fresh, mid, old], collections: [{ id: "c-r90", title: "Picks", handle: "picks", url: "/collections/picks", products: [mid, fresh, old], products_count: 3 }] }
    const order = async (sort: string) => {
      const html = await get(s, `/collections/picks?sort_by=${sort}`)
      const at = html.indexOf('id="shopify-section-main-collection-product"')
      return [...html.slice(at).matchAll(/(March mug|June cap|January tee)/g)].map((m) => m[1]).filter((t, i, all) => all.indexOf(t) === i)
    }
    const down = await order("created-descending")
    check("Date, new to old: June, March, January", down.join(",") === "June cap,March mug,January tee", down)
    const up = await order("created-ascending")
    check("Date, old to new: January, March, June", up.join(",") === "January tee,March mug,June cap", up)
    const asIs = await order("manual")
    check("  Featured keeps the creator's order", asIs.join(",") === "March mug,June cap,January tee", asIs)

    /* Storelib's own templates: Newest on a list in the creator's order. */
    const newest = applyCatalogQuery([mid, fresh, old] as never[], parseCatalogQuery(new URLSearchParams("sort=newest") as never)).map((c) => (c as Card).settings.title)
    check("a Storelib template's Newest: June, March, January", newest.join(",") === "June cap,March mug,January tee", newest)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
