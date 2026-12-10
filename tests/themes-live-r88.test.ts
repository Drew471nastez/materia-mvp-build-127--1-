/**
 * ===========================================================================
 *  ROUND 88: THEMES AND LIVE SITES, WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * 1. A pay what you want line said its minimum in the cart and checkout
 *    charged the amount the buyer named. The saved cart is priced again on
 *    the next page (round 87, lib/website-builder/cart.ts repricedLines),
 *    which set the line's price to the product's minimum and kept the named
 *    amount beside it. The drawer, the cart page and the subtotal read the
 *    price; checkout reads the named amount (checkoutItems). A buyer who
 *    named $20 on a $5 minimum saw $5 in the cart and paid $20.
 *
 * 2. The shop's and a collection's Category, Brand and Tags filters did
 *    nothing on their own. The proxy sends an address that asks the
 *    catalogue for something to the page drawn per request
 *    (lib/website-builder/held-list.ts); `category`, `vendor` and `tag` were
 *    not among the keys it knows, so /products?tag=linen got the held page,
 *    drawn with no filter: every product, nothing ticked.
 *
 * 3. Search on a Storelib theme website found a product only by the exact
 *    phrase. productMatchesQuery (lib/website-builder/shop-page.ts) looked
 *    for "red dress" as one piece of text, so a product called "Dress, red"
 *    was not found, on /search and in the header's search. The shop's own
 *    filter box, an imported theme's search and the search of pages and
 *    posts all match every word.
 */
import { repricedLines, cartSubtotalCents, checkoutItems, type CartLine } from "@/lib/website-builder/cart"
import { heldListPath } from "@/lib/website-builder/held-list"
import { parseCatalogQuery, serializeCatalogQuery } from "@/lib/products/catalog-filters"
import { productMatchesQuery } from "@/lib/website-builder/shop-page"
import { readFileSync } from "node:fs"
import { siteRouteInLanguage } from "@/lib/markets/site-name"
import { join } from "node:path"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}

function payWhatYouWant() {
  out("\n1. A pay what you want line says the amount checkout charges")
  /* As the product page adds it (lib/products/product-page-model cartLineFor): the named amount is its price. */
  const line: CartLine = { productId: "11111111-1111-4111-8111-111111111111", variantId: null, title: "Zine", variantName: null, priceCents: 2000, customPriceCents: 2000, thumbnailUrl: null, slug: "zine", digital: false, physical: true, quantity: 2, currency: "USD" }
  /* The next page prices the saved cart again; the product's minimum is $5. */
  const again = repricedLines([line], [{ productId: line.productId, variantId: null, priceCents: 500 }], "USD")
  const charged = checkoutItems(again)[0]?.customPriceCents
  check("checkout still charges the named $20", charged === 2000, again[0])
  check("the line's price is the named $20, not the $5 minimum", again[0]?.priceCents === 2000, again[0])
  check("the subtotal is what checkout charges", cartSubtotalCents(again) === 4000, cartSubtotalCents(again))
  /* A minimum raised over the named amount: the line is the minimum, as before. */
  const raised = repricedLines([line], [{ productId: line.productId, variantId: null, priceCents: 2500 }], "USD")
  check("a minimum raised above it: the minimum, and no named amount", raised[0]?.priceCents === 2500 && raised[0]?.customPriceCents === undefined, raised[0])
  /* A line without a named amount follows the price. */
  const plain = repricedLines([{ ...line, customPriceCents: undefined, priceCents: 900 }], [{ productId: line.productId, variantId: null, priceCents: 1100 }], "USD")
  check("a line without a named amount takes the new price", plain[0]?.priceCents === 1100)
}

function filters() {
  out("\n2. Category, Brand and Tags filters reach the page drawn per request")
  const q = (s: string) => new URLSearchParams(s)
  for (const key of ["category", "vendor", "tag"]) {
    const asked = serializeCatalogQuery(parseCatalogQuery(q(`${key}=Linen`)))
    check(`the filter panel writes ${key} into the address`, asked === `${key}=Linen`, asked)
    check(`/products?${key}=… goes to the twin drawn per request`, heldListPath("/w/luca/products", q(asked)) === "/w/luca/products/~list", heldListPath("/w/luca/products", q(asked)))
    check(`a collection's ?${key}=… too`, heldListPath("/w/luca/collections/summer", q(asked)) === "/w/luca/collections/summer/~list")
  }
  check("a campaign tag still keeps the held page", heldListPath("/w/luca/products", q("utm_source=ig")) === "/w/luca/products")
}

function search() {
  out("\n3. Search matches every word, not the exact phrase")
  const card = { id: "a", settings: { title: "Dress, red", description: "Linen, cut long.", category: "Clothing" } }
  const row = { id: "b", title: "Wool hat", description: "Warm for winter", category: "Accessories" }
  check("\"red dress\" finds \"Dress, red\"", productMatchesQuery(card, "red dress"))
  check("words across the title and the description", productMatchesQuery(card, "linen dress"))
  check("a database row the same (the header's search)", productMatchesQuery(row, "winter hat"))
  check("a word it does not have: not found", !productMatchesQuery(card, "red shoes"))
  check("the exact phrase still found", productMatchesQuery(row, "wool hat"))
  check("extra spaces are not words", productMatchesQuery(row, "  wool   hat "))
  check("special characters are plain text", !productMatchesQuery(row, "(.*)") && productMatchesQuery({ settings: { title: "C++ (2nd ed.)" } }, "c++ (2nd"))
  /* The header's search asks the database first: by each word, or "red dress" never reaches the rule above. */
  const route = readFileSync(join(process.cwd(), "app/api/website-builder/search/route.ts"), "utf8")
  check("the header's search asks the database word by word", /for \(const like of likes\) asking = asking\.or\(`title\.ilike\.\$\{like\}/.test(route) && /split\(\/\\s\+\/\)/.test(route))
}

function words() {
  out("\n4. The site's own words in the page's language")
  const hooks = readFileSync(join(process.cwd(), "components/website-builder/sections/site-chrome-hooks.tsx"), "utf8")
  const catalog = readFileSync(join(process.cwd(), "lib/markets/ui-words.ts"), "utf8")
  check("Shop words has Free", /^\s*free: "Free",$/m.test(catalog))
  check("the cart panel's free line says the word in the page's language, not English", !/: "Free"\)/.test(hooks) && /uiWord\(storefront\.words, "free"\)/.test(hooks) && /: freeWord\)\)/.test(hooks))
  const page = readFileSync(join(process.cwd(), "app/(site)/w/[username]/search/page.tsx"), "utf8")
  check("the search page's empty words are the shop's words", !/Nothing matched/.test(page) && /uiWord\(localizer\?\.words, "no_results_for"\)/.test(page))
}

function blogInLanguage() {
  out("\n5. A blog and its posts in the website's other languages")
  const P = ["fr"]
  const at = (path: string, market: string | null = null) => siteRouteInLanguage("andrew", path, P, market) as { kind: string; path?: string; to?: string } | null
  check("/fr/blogs/news/first-post is the post in French", at("/fr/blogs/news/first-post")?.path === "/w/andrew~fr/blogs/news/first-post", at("/fr/blogs/news/first-post"))
  check("/fr/blogs/news is the blog in French", at("/fr/blogs/news")?.path === "/w/andrew~fr/blogs/news", at("/fr/blogs/news"))
  check("its pages, categories and tags too", at("/fr/blogs/news/page/2")?.path === "/w/andrew~fr/blogs/news/page/2" && at("/fr/blogs/news/tagged/linen/page/2")?.path === "/w/andrew~fr/blogs/news/tagged/linen/page/2" && at("/fr/blogs/news/category/how-to")?.path === "/w/andrew~fr/blogs/news/category/how-to")
  check("/fr/blogs (every blog) as before", at("/fr/blogs")?.path === "/w/andrew~fr/blogs")
  check("a visitor in a market reads a post in its currency", at("/blogs/news/first-post", "eu")?.path === "/w/andrew~m-eu/blogs/news/first-post", at("/blogs/news/first-post", "eu"))
  check("checkout and an order's page still sent on", at("/fr/checkout")?.kind === "redirect" && at("/fr/account/orders")?.kind === "redirect")
}

function main() {
  payWhatYouWant()
  filters()
  search()
  words()
  blogInLanguage()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
