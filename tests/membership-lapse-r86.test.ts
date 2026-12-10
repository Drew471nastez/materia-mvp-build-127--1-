/**
 * ROUND 86: WHAT A MEMBERSHIP INCLUDES FOLLOWS THE MEMBERSHIP, AT THE DOOR
 *
 *   LAPSED    a membership's included products are entitlements marked with
 *             it, taken out by a sync when Stripe writes. A past due member
 *             whose seven days of grace ran out while Stripe kept retrying,
 *             or a cancelled one whose period had ended before Stripe's last
 *             event, kept downloading the files and playing the courses. The
 *             download door, the library's files and a course now ask the
 *             membership itself (lib/memberships/standing.ts).
 *   REFUNDED  a buyer who once bought a product and was refunded, and later
 *             got the same product with a membership, was refused as
 *             "refunded": orders decided alone. A membership's row that
 *             stands now opens it; a plain entitlement beside a refunded
 *             order still does not (a refund leaves that row in place).
 *
 * Through the real door (lib/receipts/download-access resolveDownloadAccess),
 * the library's own list of files (lib/library/product-files) and the course
 * rule (lib/courses/server ownsProduct), on the shared fake database.
 *
 *   node scripts/run-push-tests.mjs (in SUITES)
 */
import { fakeDb } from "./_fake-db"
import { resolveDownloadAccess } from "@/lib/receipts/download-access"
import { libraryProductFiles } from "@/lib/library/product-files"
import { ownsProduct } from "@/lib/courses/server"
import { getLibraryDownloads } from "@/lib/library/get-library-downloads"
import { ownedLines } from "@/lib/checkout/owned"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

const DAY = 86_400_000
const BUYER = "a0000000-0000-4000-8000-000000000001"
const CREATOR = "b0000000-0000-4000-8000-000000000001"
const PRODUCT = "c0000000-0000-4000-8000-000000000001"
const ASSET = "d0000000-0000-4000-8000-000000000001"
const MEMBERSHIP = "e0000000-0000-4000-8000-000000000001"
const iso = (ms: number) => new Date(ms).toISOString()

type Membership = { status: string; current_period_end?: string | null; past_due_since?: string | null }

function world(opts: { membership?: Membership | null; entitlement?: "membership" | "plain" | null; order?: string | null }) {
  const tables: Record<string, Record<string, unknown>[]> = {
    digital_assets: [{ id: ASSET, product_id: PRODUCT, file_name: "pack.zip", file_path: `${CREATOR}/pack.zip`, storage_bucket: "products", scan_status: "clean", upload_status: "completed", file_size: 1000, created_at: "2030-01-01T00:00:00Z" }],
    products: [{ id: PRODUCT, creator_id: CREATOR, type: "digital", status: "published" }],
    creators: [{ id: CREATOR, user_id: "f0000000-0000-4000-8000-000000000009" }],
    orders: opts.order ? [{ id: "90000000-0000-4000-8000-000000000001", buyer_id: BUYER, product_id: PRODUCT, variant_id: null, status: opts.order, amount_cents: 1000, refund_amount_cents: opts.order === "refunded" ? 1000 : 0, receipt_token: "tok_r86_refunded_order_0001" }] : [],
    entitlements: opts.entitlement ? [{ id: "80000000-0000-4000-8000-000000000001", buyer_id: BUYER, creator_id: CREATOR, product_id: PRODUCT, variant_id: null, membership_id: opts.entitlement === "membership" ? MEMBERSHIP : null }] : [],
    memberships: opts.membership ? [{ id: MEMBERSHIP, buyer_id: BUYER, ...opts.membership }] : [],
    product_variant_files: [],
    community_course_access: [],
  }
  return fakeDb(tables)
}

async function door(opts: Parameters<typeof world>[0]) {
  const r = await resolveDownloadAccess(world(opts) as never, { assetId: ASSET, userId: BUYER })
  return r.decision
}

async function main() {
  const now = Date.now()
  const states: [string, Membership, boolean][] = [
    ["active", { status: "active", current_period_end: iso(now + 20 * DAY) }, true],
    ["trialing", { status: "trialing", current_period_end: iso(now + 5 * DAY) }, true],
    ["past due 2 days (in its grace)", { status: "past_due", past_due_since: iso(now - 2 * DAY) }, true],
    ["past due 10 days (grace over, Stripe still retrying)", { status: "past_due", past_due_since: iso(now - 10 * DAY) }, false],
    ["cancelled, period still running", { status: "canceled", current_period_end: iso(now + 3 * DAY) }, true],
    ["cancelled, period ended (no webhook yet)", { status: "canceled", current_period_end: iso(now - 1 * DAY) }, false],
    ["expired (the sync's removal failed)", { status: "expired", current_period_end: iso(now - 30 * DAY) }, false],
  ]

  section("LAPSED: the download door asks the membership a file came with")
  for (const [label, m, opens] of states) {
    const d = await door({ membership: m, entitlement: "membership" })
    check(`${label}: ${opens ? "opens" : "refused"}`, d.ok === opens, d)
  }
  {
    const d = await door({ membership: null, entitlement: "membership" })
    check("a membership that is gone (its row deleted): refused", d.ok === false, d)
    const bought = await door({ membership: { status: "expired", current_period_end: iso(now - 30 * DAY) }, entitlement: "plain" })
    check("a product they bought themselves stays theirs whatever their membership does", bought.ok === true, bought)
  }

  section("LAPSED: the library lists only what the door hands over")
  for (const [label, m, opens] of states) {
    const files = await libraryProductFiles(world({ membership: m, entitlement: "membership" }) as never, { userId: BUYER, productId: PRODUCT, orders: [], isOwn: false, purchasedAt: "2030-01-01T00:00:00Z" })
    check(`library files, ${label}: ${opens ? "listed" : "none"}`, files.length === (opens ? 1 : 0), files)
  }

  section("LAPSED: the library's list of purchases keeps a membership's product while it stands")
  for (const [label, m, opens] of states) {
    const db = world({ membership: m, entitlement: "membership" })
    const rows = await getLibraryDownloads(BUYER, { supabase: db, admin: db })
    check(`library list, ${label}: ${opens ? "listed" : "not listed"}`, rows.some((r) => r.productId === PRODUCT) === opens, rows.map((r) => r.productId))
  }
  {
    const db = world({ membership: { status: "expired", current_period_end: iso(now - 30 * DAY) }, entitlement: "plain" })
    const rows = await getLibraryDownloads(BUYER, { supabase: db, admin: db })
    check("library list: a product bought outright stays listed whatever the membership does", rows.some((r) => r.productId === PRODUCT), rows)
  }

  section("LAPSED: checkout says \"you already own this\" only while the membership stands")
  for (const [label, m, opens] of states) {
    const owned = await ownedLines(world({ membership: m, entitlement: "membership" }) as never, { userId: BUYER }, [{ productId: PRODUCT, variantId: null, type: "digital" }])
    check(`checkout, ${label}: ${opens ? "already theirs" : "can be bought"}`, (owned.size === 1) === opens, [...owned])
  }
  {
    const owned = await ownedLines(world({ membership: { status: "expired" }, entitlement: "plain" }) as never, { userId: BUYER }, [{ productId: PRODUCT, variantId: null, type: "digital" }])
    check("checkout: a product bought outright is still theirs", owned.size === 1, [...owned])
  }

  section("LAPSED: a course a membership included plays while it stands")
  for (const [label, m, opens] of states) {
    const owns = await ownsProduct(world({ membership: m, entitlement: "membership" }) as never, BUYER, PRODUCT)
    check(`course, ${label}: ${opens ? "theirs" : "not theirs"}`, owns === opens, owns)
  }

  section("REFUNDED: a later membership's product opens beside a refunded order")
  {
    const d = await door({ membership: { status: "active", current_period_end: iso(now + 20 * DAY) }, entitlement: "membership", order: "refunded" })
    check("refunded order, then the product with an active membership: opens", d.ok === true, d)
    const lapsed = await door({ membership: { status: "past_due", past_due_since: iso(now - 10 * DAY) }, entitlement: "membership", order: "refunded" })
    check("  and once that membership lapses: refunded, as before", lapsed.ok === false && (lapsed as { reason?: string }).reason === "refunded", lapsed)
    const plain = await door({ entitlement: "plain", order: "refunded" })
    check("a refunded order beside its own library row (a refund leaves the row): still refunded", plain.ok === false && (plain as { reason?: string }).reason === "refunded", plain)
    const files = await libraryProductFiles(world({ membership: { status: "active", current_period_end: iso(now + 20 * DAY) }, entitlement: "membership" }) as never, { userId: BUYER, productId: PRODUCT, orders: [{ variant_id: null, status: "refunded", amount_cents: 1000, refund_amount_cents: 1000 }], isOwn: false, purchasedAt: "2030-01-01T00:00:00Z" })
    check("  the library lists its file too", files.length === 1, files)
  }

  console.log(`\nmembership-lapse-r86: ${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
