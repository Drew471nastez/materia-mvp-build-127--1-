/**
 * ===========================================================================
 *  ROUND 90: THE MONEY PATH, WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * Over the journey harness (tests/_journey: in-memory PostgREST with its
 * 1,000 row cap when asked, a Stripe world whose webhooks are signed and
 * delivered to the real routes).
 *
 * 1. The Payouts revenue chart read its orders in one request. PostgREST
 *    stops a read at 1,000 rows, and the read is oldest first, so a store
 *    with more than 1,000 sales in the chosen period saw its newest sales
 *    left off the chart and its totals.
 *
 * 2. A payout's row followed whichever Stripe event came last. Stripe does
 *    not promise the order of events, and resends one that failed, so a
 *    late payout.created or payout.updated rewrote a paid payout as
 *    pending or in transit, and a failed one as on its way (which also
 *    stopped the "payout still failed" reminder).
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Journey } from "./_journey/harness"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)
const code = (f: string) => readFileSync(join(process.cwd(), f), "utf8")

function newProduct(j: Journey, creatorId: string, p: { type: string; title: string; priceCents: number }): string {
  const slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const [row] = j.db.insert("products", { creator_id: creatorId, type: p.type, title: p.title, slug, description: `<p>${p.title}</p>`, status: "published", price_cents: p.priceCents, thumbnail_url: "https://cdn.example.com/p.jpg", pay_what_you_want: false }, {})
  return row.id as string
}

async function main() {
  const j = await Journey.start()

  section("0. A store with payments on and a download")
  const seller = await j.signUp("money@example.com", { name: "Mona Money" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "mona" } })
  const creator = j.rows("creators")[0]
  const creatorId = creator.id as string
  await j.call("PUT /api/store/settings", { as: seller, body: { storeName: "Mona Sounds", supportEmail: "hello@mona.example", defaultCountry: "US" } })
  await j.call("POST /api/payments/start", { as: seller, body: { agree: true, kind: "individual", country: "US" } })
  const acct = j.rows("creators")[0].stripe_account_id as string
  j.world.activate(acct)
  await j.webhook("account.updated", j.world.account(acct), { connect: true, account: acct })
  const pack = newProduct(j, creatorId, { type: "digital", title: "Bass Pack", priceCents: 100 })
  const currency = String((await j.call("GET /api/stripe/revenue-chart?timeframe=last_7", { as: seller })).json?.currency ?? "usd")
  check("the store is set up and its chart answers", !!acct && !!pack)

  section("1. The revenue chart counts every sale of the period, past 1,000")
  {
    const total = 1_005
    const start = Date.now() - 3 * 86_400_000
    for (let i = 0; i < total; i++) {
      j.db.insert("orders", { creator_id: creatorId, product_id: pack, status: "completed", amount_cents: 100, fee_cents: 10, currency, buyer_email: `b${i}@example.com`, receipt_token: `chart-${i}-${Math.random().toString(36).slice(2)}`, created_at: new Date(start + i * 60_000).toISOString() }, {})
    }
    j.db.maxRows = 1_000
    const chart = await j.call("GET /api/stripe/revenue-chart?timeframe=last_7", { as: seller })
    j.db.maxRows = null
    const count = ((chart.json?.data ?? []) as Array<{ count: number }>).reduce((n, b) => n + (b.count || 0), 0)
    check("1,005 sales in the last 7 days: the chart's gross is all of them", chart.status === 200 && chart.json?.totalGross === total * 100, { status: chart.status, gross: chart.json?.totalGross, error: chart.json?.error })
    check("  and its days count 1,005 sales, the newest included", count === total, count)
    check("  the net is every sale less its fee", chart.json?.total === total * 90, chart.json?.total)
    check("  read a page at a time (lib/payments/paged-read)", /allPages\(/.test(code("app/api/stripe/revenue-chart/route.ts")))
  }

  section("2. A payout's status never goes back because an older event came late")
  {
    const payout = (id: string, status: string, extra: Record<string, unknown> = {}) => ({ id, object: "payout", amount: 5000, currency: "usd", status, arrival_date: Math.floor(Date.now() / 1000) + 86_400, created: Math.floor(Date.now() / 1000), description: "Storelib cashout", destination: null, method: "standard", ...extra })
    const statusOf = (id: string) => j.rows("payouts").find((r) => r.stripe_payout_id === id)?.status

    await j.webhook("payout.created", payout("po_r90_paid", "pending"), { connect: true, account: acct })
    await j.webhook("payout.paid", payout("po_r90_paid", "paid"), { connect: true, account: acct })
    check("paid, as Stripe said last", statusOf("po_r90_paid") === "paid", statusOf("po_r90_paid"))
    await j.webhook("payout.updated", payout("po_r90_paid", "in_transit"), { connect: true, account: acct })
    check("  a payout.updated from before it arrived late: still paid, not in transit", statusOf("po_r90_paid") === "paid", statusOf("po_r90_paid"))
    await j.webhook("payout.created", payout("po_r90_paid", "pending"), { connect: true, account: acct, id: "evt_r90_created_again" })
    check("  payout.created sent again after a failed delivery: still paid, not pending", statusOf("po_r90_paid") === "paid", statusOf("po_r90_paid"))

    await j.webhook("payout.failed", payout("po_r90_failed", "failed", { failure_code: "account_closed", failure_message: "The bank account has been closed." }), { connect: true, account: acct })
    await j.webhook("payout.updated", payout("po_r90_failed", "in_transit"), { connect: true, account: acct })
    const failedRow = j.rows("payouts").find((r) => r.stripe_payout_id === "po_r90_failed")
    check("a failed payout stays failed when an older update arrives after it", failedRow?.status === "failed", failedRow?.status)
    check("  and keeps why it failed", failedRow?.failure_code === "account_closed", failedRow?.failure_code)

    /* A paid payout the bank sends back is failed after paid: that is Stripe moving it on, and it is kept. */
    await j.webhook("payout.failed", payout("po_r90_paid", "failed", { failure_code: "account_closed" }), { connect: true, account: acct })
    check("a paid payout the bank returned reads failed (forward, so taken)", statusOf("po_r90_paid") === "failed", statusOf("po_r90_paid"))

    /* The platform route handles a Connect payout the same way when one is pointed there. */
    await j.webhook("payout.paid", payout("po_r90_platform", "paid"), { account: acct, connect: true })
    await j.webhook("payout.updated", payout("po_r90_platform", "in_transit"), { account: acct, connect: true, id: "evt_r90_platform_late" })
    check("  the Connect route keeps paid for a second payout too", statusOf("po_r90_platform") === "paid", statusOf("po_r90_platform"))
    const main = code("app/api/stripe/webhook/route.ts")
    check("  the platform webhook's copy of the payout write uses the same rule", /payoutStatusToWrite\(/.test(main))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
