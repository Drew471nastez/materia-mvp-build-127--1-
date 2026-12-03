/**
 * ROUND 81: THREE SMALLER BUYER BUGS, THROUGH THE REAL CODE
 *
 *   SEARCH    a website's header search (app/api/website-builder/search)
 *             read the first 200 published products in no order and matched
 *             among those: in a bigger shop, a product past them was never
 *             found. It searches the whole shop now, newest first.
 *   LIBRARY   a purchase opened in the library listed every option's files
 *             to a buyer granted one option with no order, and the download
 *             door then refused the others (lib/library/product-files).
 *   PROGRESS  two first beacons for a new lesson both read "no row" and both
 *             inserted; the second hit the unique index and answered 500,
 *             "Your place was not saved" (lib/courses/progress-write).
 *
 * The search and the progress run as the journey harness runs every route
 * (the real handlers over the in-memory PostgREST, which keeps the unique
 * index); the library's files on a fake database, against the door's own
 * decision (lib/receipts/download-access resolveDownloadAccess).
 *
 *   node scripts/run-push-tests.mjs (in SUITES)
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { Journey } from "./_journey/harness"
import { fakeDb } from "./_fake-db"
import { stripComments } from "./_source"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

async function main() {
  const j = await Journey.start()
  const seller = await j.signUp("searchshop@example.com", { name: "Sam Shop" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "sam-shop" } })
  const creator = j.rows("creators")[0]
  const t0 = Date.parse("2026-01-01T00:00:00Z")
  const at = (i: number) => new Date(t0 + i * 60_000).toISOString()

  section("1. The header search finds a product anywhere in the shop")
  {
    /* 230 notebooks first, then the one linen shirt, which is the shop's OLDEST product. */
    for (let i = 0; i < 230; i++) j.db.insert("products", { creator_id: creator.id, type: "digital", title: `Notebook ${i}`, slug: `notebook-${i}`, status: "published", price_cents: 500, thumbnail_url: "https://cdn.example.com/n.jpg", created_at: at(10 + i) }, {})
    j.db.insert("products", { creator_id: creator.id, type: "digital", title: "Linen shirt", slug: "linen-shirt", status: "published", price_cents: 4800, thumbnail_url: "https://cdn.example.com/l.jpg", created_at: at(0) }, {})
    j.db.insert("products", { creator_id: creator.id, type: "digital", title: "Linen draft", slug: "linen-draft", status: "draft", price_cents: 100, created_at: at(1) }, {})
    const other = await j.signUp("othershop@example.com", { name: "Olga Other" })
    await j.call("POST /api/onboarding/finalize", { as: other, body: { role: "creator", creatorSlug: "olga-other" } })
    const otherCreator = j.rows("creators").find((c) => c.id !== creator.id)!
    j.db.insert("products", { creator_id: otherCreator.id, type: "digital", title: "Linen towel", slug: "linen-towel", status: "published", price_cents: 900, created_at: at(2) }, {})

    const found = await j.call(`GET /api/website-builder/search?creator=${creator.id}&q=linen`)
    const titles = ((found.json?.items ?? []) as { title?: string }[]).map((i) => i.title)
    check("a product past the first 200 is found", found.status === 200 && titles.includes("Linen shirt"), found.json)
    check("  only this shop's published products", titles.length === 1 && found.json?.total === 1, titles)
    const notebooks = await j.call(`GET /api/website-builder/search?creator=${creator.id}&q=notebook%2022`)
    const nb = ((notebooks.json?.items ?? []) as { title?: string }[]).map((i) => i.title)
    check("matches still need the whole words typed, newest first", notebooks.status === 200 && notebooks.json?.total === 11 && nb[0] === "Notebook 229" && nb.length === 6, { total: notebooks.json?.total, nb })
    const odd = await j.call(`GET /api/website-builder/search?creator=${creator.id}&q=${encodeURIComponent('shirt, (linen) "50%"')}`)
    check("commas, brackets, quotes and % in the words are words, never a broken query", odd.status === 200 && odd.json?.total === 0, { status: odd.status, json: odd.json })
    check("the answer is still the public one, cached for everybody alike", /public, max-age=30/.test(found.headers.get("cache-control") ?? ""))
  }

  section("2. The library lists exactly the files the door hands over")
  {
    const { libraryProductFiles } = await import("@/lib/library/product-files")
    const { resolveDownloadAccess } = await import("@/lib/receipts/download-access")
    const BUYER = "b0000000-0000-4000-8000-000000000001"
    const P = "b0000000-0000-4000-8000-0000000000a1"
    const V1 = "b0000000-0000-4000-8000-0000000000c1"
    const V2 = "b0000000-0000-4000-8000-0000000000c2"
    const A = "b0000000-0000-4000-8000-0000000000d1"
    const B = "b0000000-0000-4000-8000-0000000000d2"
    const tables = () => ({
      products: [{ id: P, creator_id: "b0000000-0000-4000-8000-0000000000e1", type: "digital", status: "published", title: "Presets" }],
      creators: [{ id: "b0000000-0000-4000-8000-0000000000e1", user_id: "b0000000-0000-4000-8000-0000000000f1" }],
      digital_assets: [
        { id: A, product_id: P, creator_id: "b0000000-0000-4000-8000-0000000000e1", file_name: "light.zip", file_path: "x/light.zip", file_size: 10, upload_status: "completed", created_at: at(0) },
        { id: B, product_id: P, creator_id: "b0000000-0000-4000-8000-0000000000e1", file_name: "dark.zip", file_path: "x/dark.zip", file_size: 10, upload_status: "completed", created_at: at(0) },
      ],
      product_variant_files: [{ variant_id: V1, digital_asset_id: A }, { variant_id: V2, digital_asset_id: B }],
      entitlements: [{ id: "b0000000-0000-4000-8000-0000000000aa", buyer_id: BUYER, product_id: P, variant_id: V1 }],
      orders: [] as Record<string, unknown>[],
    })
    const db = fakeDb(tables())
    const listed = (await libraryProductFiles(db as never, { userId: BUYER, productId: P, orders: [], isOwn: false, purchasedAt: at(5) })).map((f) => f.name)
    const door = async (assetId: string) => (await resolveDownloadAccess(fakeDb(tables()) as never, { assetId, receiptToken: null, userId: BUYER })).decision.ok
    const [doorA, doorB] = [await door(A), await door(B)]
    check("granted one option with no order: that option's file only", JSON.stringify(listed) === JSON.stringify(["light.zip"]), listed)
    check("  the same as the download door decides", doorA === true && doorB === false && listed.includes("light.zip") === doorA && listed.includes("dark.zip") === doorB, { doorA, doorB })
    const plain = fakeDb({ ...tables(), entitlements: [{ id: "x", buyer_id: BUYER, product_id: P, variant_id: null }] })
    const all = (await libraryProductFiles(plain as never, { userId: BUYER, productId: P, orders: [], isOwn: false, purchasedAt: at(5) })).map((f) => f.name)
    check("an entitlement to the whole product lists every file", all.length === 2, all)
    const bought = (await libraryProductFiles(fakeDb(tables()) as never, { userId: BUYER, productId: P, orders: [{ variant_id: V2, status: "completed", amount_cents: 900 }], isOwn: false, purchasedAt: at(5) })).map((f) => f.name)
    check("orders decide when there are any: the option bought", JSON.stringify(bought) === JSON.stringify(["dark.zip"]), bought)
    const broken = fakeDb(tables(), { failWith: { product_variant_files: { code: "XX000", message: "down" } } })
    check("a mapping that cannot be read lists nothing, as the door refuses", (await libraryProductFiles(broken as never, { userId: BUYER, productId: P, orders: [], isOwn: false, purchasedAt: at(5) })).length === 0)
    const page = stripComments(readFileSync("app/(storelib)/account/library/products/[id]/page.tsx", "utf8"))
    check("the library's product page lists its files through it", /libraryProductFiles\(admin, \{ userId: user\.id, productId: id, orders, isOwn, purchasedAt \}\)/.test(page) && !/entitlements: orders\.length === 0 \? \[\{ variant_id: null \}\]/.test(page))
  }

  section("3. Two first beacons for a lesson both keep the place")
  {
    const buyer = await j.signUp("learner@example.com", { name: "Lena Learner" })
    const [course_product] = j.db.insert("products", { creator_id: creator.id, type: "course", title: "Course", slug: "course", status: "published", price_cents: 2000, thumbnail_url: "https://cdn.example.com/c.jpg" }, {})
    const [course] = j.db.insert("courses", { product_id: course_product.id }, {})
    const [mod] = j.db.insert("course_modules", { course_id: course.id, title: "One", position: 0 }, {})
    const [lesson] = j.db.insert("course_lessons", { module_id: mod.id, title: "Hello", position: 0 }, {})
    j.db.insert("entitlements", { buyer_id: buyer.id, creator_id: creator.id, product_id: course_product.id }, {})
    const [a, b] = await Promise.all([
      j.call("POST /api/courses/progress", { as: buyer, body: { lessonId: lesson.id, opened: true } }),
      j.call("POST /api/courses/progress", { as: buyer, body: { lessonId: lesson.id, position: 3, duration: 600 } }),
    ])
    const rows = j.rows("course_progress").filter((r) => r.lesson_id === lesson.id && r.buyer_id === buyer.id)
    check("neither beacon answers 500", a.status === 200 && b.status === 200, { a: [a.status, a.json], b: [b.status, b.json] })
    check("  one row for the buyer and lesson, holding the place", rows.length === 1 && Number(rows[0].last_position_seconds) === 3, rows)
  }
}

main()
  .catch((e) => {
    failed++
    console.error(e)
  })
  .finally(() => {
    console.log(`\n${passed} passed, ${failed} failed`)
    process.exit(failed > 0 ? 1 : 0)
  })
