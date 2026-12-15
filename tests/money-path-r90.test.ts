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
 *
 * 3. A dispute event that came after the dispute was decided acted as if
 *    the case were still open. Stripe resends an event whose delivery
 *    failed for up to three days, and does not promise their order: a
 *    charge.dispute.created (or .updated) that arrived after the bank had
 *    decided for the seller took the seller's share back, held it on their
 *    balance, marked the sale disputed and took the product out of the
 *    buyer's library, and nothing ever gave any of it back.
 *
 * 4. A membership's first payment paid Storelib's fee on the tax. Stripe
 *    takes a subscription's application_fee_percent of the invoice's total,
 *    tax included, and the checkout worked the percent out on the price
 *    alone: with the creator's 20% VAT added on top, the first $20 payment
 *    paid the fee on $24. Renewals were already set to the exact fee.
 *    A community plan change set its percent the same way (follow up).
 *
 * 5. Payouts' order panel, after a refund, took the whole order amount off
 *    both Pending and Available until the balances were read again: a
 *    $100 sale refunded for what was left of it ($60) showed $100 gone from
 *    each figure, $200 in all, though $55.20 of the seller's share went.
 *    It now takes the seller's share of what was refunded, from where that
 *    sale's money is: Pending while it is still settling, else Available.
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Journey } from "./_journey/harness"
import { instantOrderBody } from "../lib/onepage/product-block"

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

  section("3. A dispute already won: a late created or updated event takes nothing back")
  {
    const buyer = await j.signUp("dora-r90@example.com", { name: "Dora Buyer" })
    const p = newProduct(j, creatorId, { type: "digital", title: "Synth Kit", priceCents: 2500 })
    const started = await j.call("POST /api/checkout/stripe-session", { as: buyer, body: instantOrderBody({ productId: p, email: "dora-r90@example.com", name: "Dora Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.90" } })
    const piId = started.json?.paymentIntentId as string | undefined
    check("the sale is made", !!piId, started.json)
    if (piId) {
      const paid = j.world.payIntent(piId)
      await j.webhook("payment_intent.succeeded", j.world.intents.get(piId)!)
      const order = () => j.rows("orders").find((o) => o.stripe_payment_intent_id === piId)
      const owns = () => j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === p)
      check("  a completed order in the buyer's library", order()?.status === "completed" && owns(), order()?.status)
      const dispute = j.world.dispute(paid.charge!.id)
      const opened = { ...dispute }
      const transfer = j.world.transfers.get(paid.charge!.transfer as string)!
      /* The bank decides for the seller before the created event got through (its first delivery failed). */
      dispute.status = "won"
      const closed = await j.webhook("charge.dispute.closed", { ...dispute })
      const late = await j.webhook("charge.dispute.created", opened, { id: "evt_r90_dispute_created_late" })
      const updated = await j.webhook("charge.dispute.updated", { ...opened, status: "under_review" }, { id: "evt_r90_dispute_updated_late" })
      check("  every event answered", closed.status === 200 && late.status === 200 && updated.status === 200, [closed.status, late.status, updated.status])
      check("  the seller's share is not taken back", (transfer.amount_reversed ?? 0) === 0, transfer.amount_reversed)
      const held = j.rows("ledger_events").filter((e) => e.stripe_dispute_id === dispute.id && e.event_type === "dispute_created")
      check("  nothing held on the seller's balance", held.length === 0, held.map((e) => e.amount_cents))
      check("  the order is still a sale", order()?.status === "completed", order()?.status)
      check("  and still in the buyer's library", owns())
      const record = j.rows("payment_disputes").find((d) => d.stripe_dispute_id === dispute.id)
      check("  the dispute's record says won, not open again", record?.status === "won", record?.status)

      /* Lost before the late event: the money stays with the buyer, so taking the share back is right. */
      const buyer2 = await j.signUp("lars-r90@example.com", { name: "Lars Buyer" })
      const q = newProduct(j, creatorId, { type: "digital", title: "Pad Kit", priceCents: 2400 })
      const started2 = await j.call("POST /api/checkout/stripe-session", { as: buyer2, body: instantOrderBody({ productId: q, email: "lars-r90@example.com", name: "Lars Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.91" } })
      const pi2 = started2.json?.paymentIntentId as string
      const paid2 = j.world.payIntent(pi2)
      await j.webhook("payment_intent.succeeded", j.world.intents.get(pi2)!)
      const d2 = j.world.dispute(paid2.charge!.id)
      const opened2 = { ...d2 }
      d2.status = "lost"
      await j.webhook("charge.dispute.closed", { ...d2 })
      await j.webhook("charge.dispute.created", opened2, { id: "evt_r90_dispute2_created_late" })
      const t2 = j.world.transfers.get(paid2.charge!.transfer as string)!
      check("a dispute already lost: the late created event still takes the seller's share back", (t2.amount_reversed ?? 0) > 0 && j.rows("orders").find((o) => o.stripe_payment_intent_id === pi2)?.status === "disputed", { reversed: t2.amount_reversed })

      /* The ordinary order still works: opened, then won. */
      const buyer3 = await j.signUp("mia-r90@example.com", { name: "Mia Buyer" })
      const r3 = newProduct(j, creatorId, { type: "digital", title: "Lead Kit", priceCents: 2300 })
      const started3 = await j.call("POST /api/checkout/stripe-session", { as: buyer3, body: instantOrderBody({ productId: r3, email: "mia-r90@example.com", name: "Mia Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.92" } })
      const pi3 = started3.json?.paymentIntentId as string
      const paid3 = j.world.payIntent(pi3)
      await j.webhook("payment_intent.succeeded", j.world.intents.get(pi3)!)
      const d3 = j.world.dispute(paid3.charge!.id)
      await j.webhook("charge.dispute.created", { ...d3 })
      const t3 = j.world.transfers.get(paid3.charge!.transfer as string)!
      const takenOpen = t3.amount_reversed
      check("an open dispute in order still takes the share back and closes the library", takenOpen > 0 && j.rows("orders").find((o) => o.stripe_payment_intent_id === pi3)?.status === "disputed", takenOpen)
      d3.status = "won"
      await j.webhook("charge.dispute.closed", { ...d3 })
      check("  and gives it back when won", j.rows("orders").find((o) => o.stripe_payment_intent_id === pi3)?.status === "completed" && j.rows("ledger_events").some((e) => e.stripe_dispute_id === d3.id && e.event_type === "dispute_closed"))
    }
  }

  section("4. A membership's first payment: the fee on the price, never on the tax added to it")
  {
    const { createAdminClient } = await import("../lib/supabase/admin")
    const { membershipTaxForSubscription } = await import("../lib/tax/membership")
    const { membershipFee } = await import("../lib/memberships/billing")
    const { feeFromPercent } = await import("../lib/memberships/state")
    const admin = createAdminClient()
    const club = newProduct(j, creatorId, { type: "membership", title: "Sample Club", priceCents: 2000 })
    j.db.insert("commerce_settings", { creator_id: creatorId, tax_mode: "manual", prices_include_tax: false, tax_on_shipping: false, tax_digital: true }, {})
    j.db.insert("commerce_tax_rates", { creator_id: creatorId, country: "DE", region: null, name: "VAT", rate_bps: 2000 }, {})
    const s = j.stripe as any
    const before = s.taxRates?.create
    s.taxRates.create = async (params: any) => ({ id: "txr_r90", object: "tax_rate", ...params })
    const taxing = await membershipTaxForSubscription(admin, { creatorId, productId: club, amountCents: 2000, currency: "usd", country: "DE", ip: null, customerId: "cus_r90" })
    s.taxRates.create = before
    const added = Number((taxing as { addedTaxCents?: number }).addedTaxCents ?? 0)
    check("the creator's 20% VAT is put on the subscription", taxing.source === "creator" && (taxing.taxRateIds ?? []).length === 1, taxing)
    check("  and says what it adds on top of $20: $4.00", added === 400, taxing)

    /* What the checkout now sends, and what Stripe then takes of the $24 invoice. */
    const onPrice = await membershipFee(admin, creatorId, 2000, "USD", 2400)
    const percent = (await membershipFee(admin, creatorId, 2000, "USD", added > 0 ? 2000 + added : undefined)).percent
    const taken = feeFromPercent(2400, percent)
    check("Stripe's percent of the $24 invoice is the fee on the $20 price (to the cent)", Math.abs(taken - onPrice.cents) <= 1, { taken, fee: onPrice.cents, percent })
    const route = code("app/api/memberships/checkout/route.ts")
    check("  the checkout works the percent out on the price plus the tax added", /membershipFee\(admin, creator\.id, price\.amountCents, [^\n]*taxing\.addedTaxCents/.test(route) && route.indexOf("membershipTaxForSubscription(admin") < route.indexOf("const fee = await membershipFee("))

    /* A community plan change sets the percent the same way (lib/communities/server/plan-change.ts, round 90 follow up). */
    const { defaultPlanChangeDeps } = await import("../lib/communities/server/plan-change")
    const changePercent = await defaultPlanChangeDeps(admin as never, creatorId).feePercent!(2000, "usd", 400)
    const changeTaken = feeFromPercent(2400, changePercent ?? 0)
    check("a plan change's percent, taken of the $24 invoice, is the fee on the $20 price", Math.abs(changeTaken - onPrice.cents) <= 1, { changeTaken, fee: onPrice.cents, changePercent })

    /* Prices including tax: nothing is added, so the percent is on the price as before. */
    j.db.rows("commerce_settings").forEach((r) => { if (r.creator_id === creatorId) r.prices_include_tax = true })
    s.taxRates.create = async (params: any) => ({ id: "txr_r90_in", object: "tax_rate", ...params })
    const inside = await membershipTaxForSubscription(admin, { creatorId, productId: club, amountCents: 2000, currency: "usd", country: "DE", ip: null, customerId: "cus_r90" })
    s.taxRates.create = before
    check("  a tax inside the price adds nothing", (inside as { addedTaxCents?: number }).addedTaxCents === 0, inside)
  }

  section("5. Payouts' order panel: a refund takes the seller's share of it, from where the sale's money is")
  {
    type Effect = { pending: number; available: number }
    let refundBalanceEffect = null as ((r: Record<string, unknown>) => Effect | null) | null
    try {
      refundBalanceEffect = (await import("../lib/payments/refund-balance")).refundBalanceEffect as unknown as typeof refundBalanceEffect
    } catch {
      refundBalanceEffect = null
    }
    const now = Date.parse("2026-12-11T12:00:00Z")
    const order = { refundedCents: 6000, orderAmountCents: 10000, feeCents: 800, orderCurrency: "usd", balanceCurrency: "usd", settleDays: 7, now }
    const settling = refundBalanceEffect?.({ ...order, createdAt: "2026-12-09T12:00:00Z", pending: 9200, available: 5000 }) ?? null
    check("a $60 refund of a $100 sale with an $8 fee, still settling: $55.20 off Pending, nothing off Available", settling?.pending === 5520 && settling?.available === 0, settling)
    const settled = refundBalanceEffect?.({ ...order, createdAt: "2026-11-01T12:00:00Z", pending: 9200, available: 8000 }) ?? null
    check("  the same refund of a sale that has settled: $55.20 off Available, nothing off Pending", settled?.pending === 0 && settled?.available === 5520, settled)
    const short = refundBalanceEffect?.({ ...order, createdAt: "2026-11-01T12:00:00Z", pending: 9200, available: 2000 }) ?? null
    check("  more than Available holds: the rest from Pending, never below zero on screen", short?.available === 2000 && short?.pending === 3520, short)
    const other = refundBalanceEffect ? refundBalanceEffect({ ...order, orderCurrency: "eur", createdAt: "2026-12-09T12:00:00Z", pending: 9200, available: 5000 }) : undefined
    check("  a sale in another currency than the balance: no guess, the balances are read again instead", other === null, other)
    const page = code("app/(storelib)/app/payouts/payouts-client.tsx")
    check("the panel no longer takes the whole order amount off both figures", !/onRefundSuccess\?\.\(order\.amount_cents\)/.test(page) && /refundBalanceEffect\(/.test(page))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
