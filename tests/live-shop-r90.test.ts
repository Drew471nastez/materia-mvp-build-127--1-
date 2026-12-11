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
 *
 *   node <run-some> tests/live-shop-r90.test.ts
 */
import { answer, type SiteData, type SiteRequest } from "../lib/storelib-theme/compat/site"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"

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

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
