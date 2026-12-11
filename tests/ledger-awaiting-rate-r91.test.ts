/**
 * ===========================================================================
 *  A SALE, REFUND OR DISPUTE WITHOUT AN EXCHANGE RATE NEVER MIXES CURRENCIES
 * ===========================================================================
 * Round 91, owner's decision. The seller's balance is kept in one currency
 * (lib/payments/ledger-currency, dollars here). A store selling in lei is
 * charged in lei and each amount is converted at the day's ECB rate before
 * it moves the balance. With no fresh rate, toLedger kept the lei, and the
 * sale, its refund and a dispute moved the dollar balance by those numbers:
 * 100 lei became $100.
 *
 * Now such an amount is recorded but held off the balance, and the daily
 * jobs (exchange rates, hold release) convert and post it once a rate is
 * there, exactly once (lib/payments/awaiting-rate). What this pins, end to
 * end through checkout, the webhook and the cron:
 *
 *   1. a lei sale with no rate: nothing on the balance, held and labelled
 *   2. its part refund with no rate: nothing off the balance, held, and the
 *      order still marked refunded
 *   3. a dispute of another lei sale: nothing taken off, held
 *   4. a rate arrives: the job posts each one converted, the sale before its
 *      refund, and the balance is exactly the converted figures
 *   5. the job again, and every webhook delivered again: nothing changes
 *   6. a won dispute whose opening was held waits behind it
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

function newProduct(j: Journey, creatorId: string, p: { title: string; priceCents: number }): string {
  const slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const [row] = j.db.insert("products", { creator_id: creatorId, type: "digital", title: p.title, slug, description: `<p>${p.title}</p>`, status: "published", price_cents: p.priceCents, thumbnail_url: "https://cdn.example.com/p.jpg", pay_what_you_want: false }, {})
  return row.id as string
}

/* 1 EUR = 5 RON = 1.10 USD: 1 RON = $0.22. */
const RON_PER_EUR = 5
const USD_PER_EUR = 1.1
const usd = (ron: number) => Math.round((ron / RON_PER_EUR) * USD_PER_EUR)

async function main() {
  const j = await Journey.start()
  /* The ECB itself is never reached here: no rate until the suite writes one. */
  j.net.routes.push({ match: (u) => u.host === "www.ecb.europa.eu", answer: () => new Response("unavailable", { status: 503 }) })

  section("0. A store selling in lei, paid out in dollars")
  const seller = await j.signUp("lia-r91@example.com", { name: "Lia Lei" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "lia-r91" } })
  const creatorId = j.rows("creators")[0].id as string
  await j.call("PUT /api/store/settings", { as: seller, body: { storeName: "Lia Lei", supportEmail: "hello@lia.example", defaultCountry: "RO" } })
  await j.call("POST /api/payments/start", { as: seller, body: { agree: true, kind: "individual", country: "US" } })
  const acct = j.rows("creators")[0].stripe_account_id as string
  j.world.activate(acct)
  await j.webhook("account.updated", j.world.account(acct), { connect: true, account: acct })
  const sells = await j.call("PUT /api/store/currency", { as: seller, body: { country: "RO", currency: "RON", key: "lia-r91-currency" } })
  check("the store sells in RON", sells.status === 200 && sells.json?.currency === "RON", { status: sells.status, body: sells.json })
  const pack = newProduct(j, creatorId, { title: "Lei Pack", priceCents: 10_000 })
  const kit = newProduct(j, creatorId, { title: "Lei Kit", priceCents: 5_000 })
  const balance = () => j.rows("seller_ledger").find((l) => l.creator_id === creatorId) ?? { pending_amount: 0, available_amount: 0, negative_balance: 0, lifetime_earnings: 0, lifetime_fees: 0, lifetime_refunds: 0 }
  const events = () => j.rows("ledger_events").filter((e) => e.creator_id === creatorId)
  const auth = { authorization: `Bearer ${process.env.CRON_SECRET}` }

  async function buy(email: string, productId: string) {
    const buyer = await j.signUp(email, { name: "Ana Buyer" })
    const started = await j.call("POST /api/checkout/stripe-session", { as: buyer, body: instantOrderBody({ productId, email, name: "Ana Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.91" } })
    const piId = started.json?.paymentIntentId as string
    const paid = j.world.payIntent(piId)
    const done = await j.webhook("payment_intent.succeeded", j.world.intents.get(piId)!)
    return { piId, paid, done, order: () => j.rows("orders").find((o) => o.stripe_payment_intent_id === piId) }
  }

  section("1. A sale in lei with no exchange rate")
  const one = await buy("ana-r91@example.com", pack)
  check("charged 100 lei in ron", one.paid.charge?.currency === "ron" && one.paid.charge?.amount === 10_000, one.paid.charge && [one.paid.charge.currency, one.paid.charge.amount])
  check("  the order is a sale", one.done.status === 200 && one.order()?.status === "completed", { status: one.done.status, order: one.order()?.status })
  const b1 = balance()
  check("  nothing in lei is added to the dollar balance", (b1.pending_amount || 0) === 0 && (b1.available_amount || 0) === 0 && (b1.lifetime_earnings || 0) === 0, b1)
  const heldSale = events().find((e) => e.event_type === "sale" && e.order_id === one.order()?.id)
  check("  the sale is recorded, held for a rate, in lei, moving nothing", !!heldSale && heldSale.currency === "ron" && String(heldSale.idempotency_key).startsWith("awaiting-rate:") && (heldSale.pending_delta || 0) === 0 && !heldSale.hold_until, heldSale && { key: heldSale.idempotency_key, cur: heldSale.currency, pd: heldSale.pending_delta, hold: heldSale.hold_until })
  check("  and its line says so", /waiting for an exchange rate/.test(String(heldSale?.description ?? "")), heldSale?.description)
  const fee = Number(one.paid.intent.application_fee_amount) || 0
  const net1 = 10_000 - fee

  section("2. A part refund of it, still with no rate")
  j.world.refund({ payment_intent: one.piId, amount: 4_000, reverse_transfer: true })
  const refunded = await j.webhook("charge.refunded", j.world.charges.get(one.paid.charge!.id)!)
  const b2 = balance()
  check("the refund is answered", refunded.status === 200, refunded.json)
  check("  nothing in lei is taken off the dollar balance", (b2.pending_amount || 0) === 0 && (b2.available_amount || 0) === 0 && (b2.negative_balance || 0) === 0 && (b2.lifetime_refunds || 0) === 0, b2)
  const heldRefund = events().find((e) => e.event_type === "refund")
  check("  the refund is recorded, held for a rate", !!heldRefund && heldRefund.currency === "ron" && String(heldRefund.idempotency_key).startsWith("awaiting-rate:refund:"), heldRefund && { key: heldRefund.idempotency_key, cur: heldRefund.currency })
  check("  and the order says refunded", one.order()?.status === "refunded", one.order()?.status)

  section("3. A dispute of another lei sale, with no rate")
  const two = await buy("bo-r91@example.com", kit)
  const dispute = j.world.dispute(two.paid.charge!.id)
  const opened = await j.webhook("charge.dispute.created", { ...dispute })
  const b3 = balance()
  check("the dispute is answered", opened.status === 200, opened.json)
  check("  nothing in lei is taken off the dollar balance", (b3.pending_amount || 0) === 0 && (b3.available_amount || 0) === 0 && (b3.negative_balance || 0) === 0, b3)
  const heldDispute = events().find((e) => e.event_type === "dispute_created")
  check("  the dispute is recorded, held for a rate", !!heldDispute && heldDispute.currency === "ron" && String(heldDispute.idempotency_key).startsWith("awaiting-rate:dispute:"), heldDispute && { key: heldDispute.idempotency_key, cur: heldDispute.currency })

  section("4. A rate arrives: the daily job posts each one, converted, once")
  /* Before the rate: the job leaves everything held. */
  const early = await j.call("GET /api/cron/release-holds", { headers: auth })
  check("the hold release runs with no rate and posts nothing", early.status === 200 && (balance().pending_amount || 0) === 0 && events().filter((e) => String(e.idempotency_key).startsWith("awaiting-rate:")).length === 4, { status: early.status, held: events().filter((e) => String(e.idempotency_key).startsWith("awaiting-rate:")).length })
  const today = new Date().toISOString().slice(0, 10)
  j.db.insert("fx_rates", { as_of: today, base: "EUR", rates: { RON: RON_PER_EUR, USD: USD_PER_EUR, GBP: 0.85, PLN: 4.3, BRL: 6 }, source: "ecb", fetched_at: new Date().toISOString() }, {})
  const ran = await j.call("GET /api/cron/release-holds", { headers: auth })
  check("the hold release answers", ran.status === 200, ran.json)
  const fee2 = Number(two.paid.intent.application_fee_amount) || 0
  const saleNet = usd(10_000) - usd(fee)
  const saleNet2 = usd(5_000) - usd(fee2)
  const b4 = balance()
  const refundRow = events().find((e) => e.event_type === "refund" && String(e.idempotency_key).startsWith("refund:"))
  const disputeRow = events().find((e) => e.event_type === "dispute_created" && String(e.idempotency_key).startsWith("dispute:"))
  const refundNet = Number(refundRow?.net_seller_cents) || 0
  const disputeTaken = Number(disputeRow?.amount_cents) || 0
  check("every held line is posted and none is left held", events().filter((e) => String(e.idempotency_key).startsWith("awaiting-rate:")).length === 0, events().map((e) => e.idempotency_key))
  check("  the sale is on in dollars: 100 lei is $22.00, its net converted", events().some((e) => e.event_type === "sale" && e.idempotency_key === `sale:${one.order()?.id}` && e.currency === "usd" && e.amount_cents === usd(10_000) && e.net_seller_cents === saleNet), events().filter((e) => e.event_type === "sale").map((e) => [e.idempotency_key, e.currency, e.amount_cents, e.net_seller_cents]))
  check("  the refund is in dollars: 40 lei is $8.80", !!refundRow && refundRow.currency === "usd" && refundRow.amount_cents === usd(4_000), refundRow && [refundRow.currency, refundRow.amount_cents, refundRow.net_seller_cents])
  check("  the dispute is in dollars", !!disputeRow && disputeRow.currency === "usd" && disputeTaken > 0 && disputeTaken <= usd(5_000), disputeRow && [disputeRow.currency, disputeRow.amount_cents])
  const owed = saleNet + saleNet2 - refundNet - disputeTaken
  const onBalance = (b4.pending_amount || 0) + (b4.available_amount || 0) - (b4.negative_balance || 0)
  check("  the balance is exactly the converted sales less the converted refund and dispute", onBalance === owed, { onBalance, owed, b4, saleNet, saleNet2, refundNet, disputeTaken })
  check("  lifetime earnings are dollars, never lei", b4.lifetime_earnings === usd(10_000) + usd(5_000) && b4.lifetime_refunds === usd(4_000), { earn: b4.lifetime_earnings, ref: b4.lifetime_refunds })
  check("  the lines say what they were converted from", /added as \$22\.00/.test(String(events().find((e) => e.idempotency_key === `sale:${one.order()?.id}`)?.description ?? "")), events().find((e) => e.idempotency_key === `sale:${one.order()?.id}`)?.description)

  section("5. Once: the job again, and every event delivered again")
  const snapshot = JSON.stringify(balance())
  const count = events().length
  await j.call("GET /api/cron/release-holds", { headers: auth })
  await j.webhook("payment_intent.succeeded", j.world.intents.get(one.piId)!, { id: "evt_r91_sale_again" })
  await j.webhook("charge.refunded", j.world.charges.get(one.paid.charge!.id)!, { id: "evt_r91_refund_again" })
  await j.webhook("charge.dispute.created", { ...dispute }, { id: "evt_r91_dispute_again" })
  check("the balance has not moved", JSON.stringify(balance()) === snapshot, { before: snapshot, after: balance() })
  check("  and no line was added", events().length === count, { before: count, after: events().length })
  /* The rate is gone again: a delivery now must not hold a second copy of what is posted. */
  j.db.tables.fx_rates.length = 0
  await j.webhook("payment_intent.succeeded", j.world.intents.get(one.piId)!, { id: "evt_r91_sale_again_norate" })
  await j.webhook("charge.refunded", j.world.charges.get(one.paid.charge!.id)!, { id: "evt_r91_refund_again_norate" })
  check("  delivered again with no rate: nothing held twice, nothing moved", events().length === count && JSON.stringify(balance()) === snapshot, { count: events().length, b: balance() })

  section("6. A won dispute whose opening is still held waits behind it")
  {
    const three = await buy("cy-r91@example.com", kit)
    const d = j.world.dispute(three.paid.charge!.id)
    await j.webhook("charge.dispute.created", { ...d })
    d.status = "won"
    await j.webhook("charge.dispute.closed", { ...d })
    const held = events().filter((e) => String(e.idempotency_key).startsWith("awaiting-rate:") && e.stripe_dispute_id === d.id)
    const before = JSON.stringify(balance())
    check("both the opening and the win are held, nothing moved", held.length === 2 && JSON.stringify(balance()) === before, held.map((e) => e.idempotency_key))
    j.db.insert("fx_rates", { as_of: today, base: "EUR", rates: { RON: RON_PER_EUR, USD: USD_PER_EUR, GBP: 0.85, PLN: 4.3, BRL: 6 }, source: "ecb", fetched_at: new Date().toISOString() }, {})
    const was = (b: Record<string, number>) => (b.pending_amount || 0) + (b.available_amount || 0) - (b.negative_balance || 0)
    const start = was(JSON.parse(before))
    await j.call("GET /api/cron/fx-rates", { headers: auth })
    const after = balance()
    const net3 = usd(5_000) - usd(Number(three.paid.intent.application_fee_amount) || 0)
    check("  the exchange rate job posts them: the sale on, taken back, given back", events().filter((e) => String(e.idempotency_key).startsWith("awaiting-rate:")).length === 0 && was(after) === start + net3, { start, now: was(after), net3, left: events().filter((e) => String(e.idempotency_key).startsWith("awaiting-rate:")).map((e) => e.idempotency_key) })
  }

  section("6b. With a rate: a lei sale refunded in two parts is refunded in full")
  {
    if (j.db.tables.fx_rates.length === 0) j.db.insert("fx_rates", { as_of: today, base: "EUR", rates: { RON: RON_PER_EUR, USD: USD_PER_EUR, GBP: 0.85, PLN: 4.3, BRL: 6 }, source: "ecb", fetched_at: new Date().toISOString() }, {})
    const four = await buy("di-r91@example.com", pack)
    const buyerId = four.order()?.buyer_id
    const owns = () => j.rows("entitlements").some((e) => e.buyer_id === buyerId && e.product_id === pack)
    check("a 100 lei sale, in the buyer's library", four.order()?.status === "completed" && owns(), four.order()?.status)
    j.world.refund({ payment_intent: four.piId, amount: 6_000, reverse_transfer: true })
    await j.webhook("charge.refunded", j.world.charges.get(four.paid.charge!.id)!)
    check("  60 lei refunded: still in the library", owns() && four.order()?.refund_amount_cents === 6_000, four.order()?.refund_amount_cents)
    j.world.refund({ payment_intent: four.piId, amount: 4_000, reverse_transfer: true })
    await j.webhook("charge.refunded", j.world.charges.get(four.paid.charge!.id)!)
    check("  then the other 40 lei: the order reads 100 lei refunded, not 13.20 + 40", four.order()?.refund_amount_cents === 10_000, four.order()?.refund_amount_cents)
    check("  and the product leaves the library, as a full refund does", !owns())
  }

  section("7. Payouts lists a tip held for a rate as not converted yet, never as missing")
  {
    const { payoutTips } = await import("@/lib/onepage/tips-ledger")
    const { createAdminClient } = await import("@/lib/supabase/admin")
    j.db.tables.fx_rates.length = 0
    const { postInWallet } = await import("@/lib/payments/awaiting-rate")
    const db = createAdminClient()
    const meta = { kind: "tip", checkout_session_id: "cs_r91_tip", charged_cents: 2_000, charged_currency: "ron", tipper_name: "Sam" }
    const held = await postInWallet(db, { creatorId, key: "tip:cs_r91_tip", op: "sale", amountCents: 1_900, event: { event_type: "sale", amount_cents: 2_000, net_seller_cents: 1_900, fee_cents: 100, currency: "ron", hold_until: new Date().toISOString(), description: "Tip from Sam: 20.00 lei (net 19.00 lei)", metadata: meta, add_lifetime_earnings: 2_000, add_lifetime_fees: 100 } })
    const tips = await payoutTips(db, creatorId)
    const tip = tips.find((t) => t.name === "Sam")
    check("a tip in lei with no rate is held, not posted", held.awaiting === true && !events().some((e) => e.idempotency_key === "tip:cs_r91_tip"), held)
    check("  Payouts lists it, its 19 lei kept in lei, marked not converted yet", !!tip && tip.awaitingRate === true && tip.netCents === 1_900 && tip.walletCurrency === "ron" && tip.amountCents === 2_000, tip)
    const client = code("app/(storelib)/app/payouts/payouts-client.tsx")
    check("  the list says Not converted yet for it", /t\.awaitingRate && t\.status === "paid" \? <StatusBadge tone="attention">\{tt\("Not converted yet"\)\}/.test(client))
  }

  section("8. Wiring")
  check("recordSale, refunds and disputes hold a change without a rate", /postInWallet\(/.test(code("lib/checkout/fulfil-payment.ts")) && /postInWallet\(/.test(code("lib/stripe/refund-sync.ts")) && (code("app/api/stripe/webhook/route.ts").match(/postInWallet\(/g) ?? []).length >= 3)
  check("  tips too", (code("lib/onepage/tips-ledger.ts").match(/postInWallet\(/g) ?? []).length >= 2)
  check("  the hold release and the exchange rate job post them", /postAwaitingRates\(/.test(code("app/api/cron/release-holds/route.ts")) && /postAwaitingRates\(/.test(code("app/api/cron/fx-rates/route.ts")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
