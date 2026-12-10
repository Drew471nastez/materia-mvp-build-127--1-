/**
 * ===========================================================================
 *  ROUND 86: A PRODUCT CHOSEN IN A SECTION, IN A SHOP OF 150
 * ===========================================================================
 * The catalogue a section and a picker resolve against is the shop's newest
 * MAX_CATALOG_PRODUCTS (100). A featured product set to the shop's 120th
 * newest product was not in it: the editor named it "no longer published"
 * and its search could not find it, and the site drew the shop's first
 * product in its place. Now the products a page names that the catalogue
 * does not hold are read by themselves (pickedCards), a picker's search asks
 * the whole shop (searchCatalogCards), and both stay this creator's
 * published products. The catalogue's cap is unchanged.
 *
 * Also: a YouTube or Vimeo link pasted without https:// is taken.
 */
import "./_usd"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { MAX_CATALOG_PRODUCTS, catalogCards, pickedCards, searchCatalogCards } from "@/lib/website-builder/shop-products"
import { productRefsOf, refsMissingFrom, withPickedCards } from "@/lib/website-builder/picked-products"
import { typedValue, type Resources } from "@/lib/storelib-theme/compat/objects"
import { parseVideoUrl } from "@/lib/storelib-theme/values"
import { resolveOne } from "@/lib/storelib-theme/resolve"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
/* 150 of this creator's published products, product 1 the newest; and others' and drafts that must never come back. */
const ROWS = [
  ...Array.from({ length: 150 }, (_, i) => ({ id: uuid(i + 1), creator_id: "me", status: "published", title: `Product ${i + 1}`, slug: `product-${i + 1}`, price_cents: 1000 + i, created_at: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString() })),
  { id: uuid(900), creator_id: "someone-else", status: "published", title: "Product 900", slug: "product-120", price_cents: 1, created_at: "2026-01-01T00:00:00Z" },
  { id: uuid(901), creator_id: "me", status: "draft", title: "Product 901 draft", slug: "product-901", price_cents: 1, created_at: "2026-01-01T00:00:00Z" },
]

/** A database that answers the products table by the filters it is given (eq, in, ilike, order, limit); every other table, nothing. */
function fakeDb() {
  const asked: { table: string; filters: string[] }[] = []
  const db = {
    from(table: string) {
      return {
        select() {
          let rows = table === "products" ? [...ROWS] as Record<string, unknown>[] : []
          const q = { table, filters: [] as string[] }
          asked.push(q)
          const chain: Record<string, unknown> = {}
          const done = () => Promise.resolve({ data: rows, error: null })
          chain.eq = (c: string, v: unknown) => { q.filters.push(`${c}=${v}`); rows = rows.filter((r) => r[c] === v); return chain }
          chain.in = (c: string, v: unknown[]) => { q.filters.push(`${c} in`); rows = rows.filter((r) => v.includes(r[c])); return chain }
          chain.ilike = (c: string, p: string) => { q.filters.push(`${c} ilike`); const w = p.replace(/^%|%$/g, "").toLowerCase(); rows = rows.filter((r) => String(r[c]).toLowerCase().includes(w)); return chain }
          chain.order = (c: string, o: { ascending: boolean }) => { rows = [...rows].sort((a, b) => (String(a[c]) < String(b[c]) ? 1 : -1) * (o.ascending ? -1 : 1)); return chain }
          chain.limit = (n: number) => { rows = rows.slice(0, n); return chain }
          chain.neq = () => chain
          chain.is = () => chain
          chain.maybeSingle = () => Promise.resolve({ data: null, error: null })
          chain.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => done().then(ok, bad)
          return chain
        },
      }
    },
  }
  return { db: db as never, asked }
}

function resources(catalog: Resources["catalog"]): Resources {
  return { products: (catalog ?? []).slice(0, 24), catalog, collections: [], menus: {}, schemes: {}, imageUrl: (v) => v, currentPath: "/" }
}
const titleOf = (o: unknown) => String((o as { title?: unknown } | null)?.title ?? "")

async function main() {
  out("\n1. A shop of 150, a featured product set to the 120th")
  const { db, asked } = fakeDb()
  const catalog = await catalogCards(db, "me")
  check(`the catalogue is still the newest ${MAX_CATALOG_PRODUCTS}`, catalog.length === MAX_CATALOG_PRODUCTS && catalog[0].id === uuid(1), catalog.length)
  check("and does not hold the 120th", !catalog.some((c) => c.id === uuid(120)))

  const section = [{ id: "featured", type: "featured-product", settings: { product: "product-120", heading: "Our pick" }, blocks: [] }]
  const list = [{ id: "rail", type: "rail", settings: { wear_with: [uuid(130), uuid(3)] } }]
  const before = typedValue("product", "product-120", resources(catalog))
  check("before: the site drew another product in its place (the shop's first)", titleOf(before) === "Product 1", titleOf(before))

  const refs = productRefsOf(section, list, { menus: {}, gift_wrap: "/products/product-140" })
  check("the page's refs: the handle under a product key, the ids of a list, an address in the settings", refs.slugs.includes("product-120") && refs.slugs.includes("product-140") && refs.ids.includes(uuid(130)) && refs.ids.includes(uuid(3)), refs)
  check("a section's own words are not a ref", !refs.slugs.includes("Our pick") && !refs.slugs.includes("featured"))
  const missing = refsMissingFrom(refs, catalog)
  check("only the ones the catalogue does not hold are asked for", !missing.ids.includes(uuid(3)) && missing.ids.includes(uuid(130)) && missing.slugs.includes("product-120"), missing)

  asked.length = 0
  const picked = await pickedCards(db, "me", missing)
  check("read: exactly those, this creator's", picked.map((c) => c.id).sort().join() === [uuid(120), uuid(130), uuid(140)].sort().join(), picked.map((c) => c.id))
  /* The two reads that choose the rows (by id, by address); what follows reads more of those same rows by their ids. */
  const reads = asked.filter((q) => q.table === "products").slice(0, 2)
  check("every read is this creator's published products", reads.length > 0 && reads.every((q) => q.filters.includes("creator_id=me") && q.filters.includes("status=published")), reads)
  check("another creator's product with the same address is never one", !picked.some((c) => c.id === uuid(900)))

  const after = resources(withPickedCards(catalog, picked))
  check("after: the featured product is the 120th", titleOf(typedValue("product", "product-120", after)) === "Product 120")
  check("  and by its address and its id too", titleOf(typedValue("product", "/products/product-120", after)) === "Product 120" && titleOf(typedValue("product", uuid(120), after)) === "Product 120")
  const rail = typedValue("product_list", [uuid(130), uuid(3)], after) as unknown[]
  check("a product list draws the 130th and the 3rd, in order", rail.map(titleOf).join() === "Product 130,Product 3", rail.map(titleOf))
  check("the catalogue passed on is never cut back", withPickedCards(catalog, picked).length === MAX_CATALOG_PRODUCTS + 3 && withPickedCards(catalog, []) === catalog)

  out("\n2. A draft or another creator's product is never read")
  const others = await pickedCards(db, "me", { ids: [uuid(900), uuid(901)], slugs: ["product-901"] })
  check("none of them", others.length === 0, others.map((c) => c.id))
  check("no creator is nobody", (await pickedCards(db, "", { ids: [uuid(1)], slugs: [] })).length === 0)
  check("a value that is no id is not sent as one", (await pickedCards(db, "me", { ids: ["1; drop table"], slugs: [] })).length === 0)

  out("\n3. A picker's search asks the whole shop")
  const found = await searchCatalogCards(db, "me", "Product 120")
  check("the 120th is found by its name", found.some((c) => c.id === uuid(120)), found.map((c) => c.id))
  check("one letter asks nothing", (await searchCatalogCards(db, "me", "P")).length === 0)
  check("this creator's published only", found.every((c) => c.id !== uuid(900) && c.id !== uuid(901)))

  out("\n4. The editor and the live site use them")
  const root = process.cwd()
  const site = readFileSync(join(root, "lib/website-builder/compat-site.ts"), "utf8")
  check("the live site reads the refs a page names that the catalogue lacks", /refsMissingFrom\(productRefsOf\(pageRows\.data, settings\), \[\.\.\.products, \.\.\.catalogRead\]\)/.test(site))
  check("  held under the shop's tag, keyed by the refs", site.includes('heldUnless(["compat-picked", creator.creatorId, refsKey(missingRefs)], [creatorShopTag(creator.creatorId)], SHOP_HOLD_S, readPicked'))
  check("  with descriptions, questions and offers as the catalogue's; a failed read is not held", /const readPicked = \(\) => pickedCards\(admin as never, creator\.creatorId, missingRefs, true\)\.then\(enrichCards\)/.test(site))
  check("  only when the catalogue is full: a smaller shop is all in it and costs no read", /const catalogFull = catalogRead\.length >= MAX_CATALOG_PRODUCTS/.test(site) && /const missingRefs = catalogFull \?/.test(site))
  const failing = { from: () => { throw new Error("down") } } as never
  check("  strict: a failed read throws, so no cache keeps it", await pickedCards(failing, "me", { ids: [uuid(1)], slugs: [] }, true).then(() => false, () => true))
  check("  not strict: a failed read is no products", (await pickedCards(failing, "me", { ids: [uuid(1)], slugs: [] })).length === 0)
  const route = readFileSync(join(root, "app/api/website-builder/products/route.ts"), "utf8")
  check("the products route answers picked and q, as the signed-in store", /pickedCards\(admin, creator\.id,/.test(route) && /searchCatalogCards\(admin, creator\.id,/.test(route) && /Cache-Control": "private, no-store"/.test(route))
  const editor = readFileSync(join(root, "app/(storelib)/website-builder/editor/[installId]/page.tsx"), "utf8")
  check("the editor asks for what its sections name and the catalogue lacks", /refsMissingFrom\(productRefsOf\(sections, settingsDraft\), catalogCardsForCanvas\)/.test(editor) && /products\?cards=1&picked=/.test(editor))
  check("  and its pickers search the shop when the catalogue is full", /\.\.\.\(catalogFull \? \{ searchProducts \} : \{\}\)/.test(editor))
  const picker = readFileSync(join(root, "components/website-builder/editor/controls/product-list-control.tsx"), "utf8")
  check("  both product pickers", (picker.match(/useShopSearch\(env\?\.searchProducts, q\)/g) ?? []).length === 2)

  out("\n5. A video link pasted without https://")
  check("youtube.com/watch", parseVideoUrl("youtube.com/watch?v=dQw4w9WgXcQ")?.url === "https://youtube.com/watch?v=dQw4w9WgXcQ")
  check("www.youtube.com, youtu.be, vimeo.com", parseVideoUrl("www.youtube.com/watch?v=dQw4w9WgXcQ")?.id === "dQw4w9WgXcQ" && parseVideoUrl("youtu.be/dQw4w9WgXcQ")?.host === "youtube" && parseVideoUrl("vimeo.com/76979871")?.id === "76979871")
  check("not anything else", parseVideoUrl("example.com/youtube.com/watch?v=dQw4w9WgXcQ") === null && parseVideoUrl("javascript:alert(1)") === null)
  const drawn = resolveOne({ type: "video_url", id: "v" } as never, "youtu.be/dQw4w9WgXcQ")
  check("a section is given it with https://", drawn === "https://youtu.be/dQw4w9WgXcQ", drawn)
  const compat = typedValue("video_url", "youtu.be/dQw4w9WgXcQ", resources([])) as { url?: string; id?: string } | null
  check("an imported theme too", compat?.url === "https://youtu.be/dQw4w9WgXcQ" && compat?.id === "dQw4w9WgXcQ", compat)

  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}
main()
