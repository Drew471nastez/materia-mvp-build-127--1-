/**
 * ===========================================================================
 *  ROUND 88: THE DRAFT EARNINGS SUMMARY, AND A PLAN PICKED AFTER A CANCEL
 * ===========================================================================
 * Over the journey harness (tests/_journey: the real route handlers, an
 * in-memory PostgREST, a Stripe world with the calls each case needs).
 *
 * 1. Payouts › tax summary (app/api/stripe/tax-summary). A refund was taken
 *    off only while the order read "refunded": an order refunded in part and
 *    then disputed reads "disputed", and its refund went out of the figures.
 *    A dispute the seller lost (the bank took the money back) was never taken
 *    off at all. Net earnings were too high by both. Now every refund on a
 *    row counts whatever its status, and a lost dispute closed in the year is
 *    taken off, converted to dollars the way the sales are.
 *
 * 2. Settings › Plan (app/api/billing/subscription/change). A creator on Pro
 *    who had cancelled (Stripe: cancel_at_period_end) and then picked Grow got
 *    a downgrade schedule made from a subscription still set to end: the
 *    cancellation was never cleared, the stored row kept saying it ends, and
 *    Stripe made the schedule from a subscription that cancels (end_behavior
 *    "cancel" on Stripe's side). The route now clears the cancellation first,
 *    on Stripe and on the stored row, so the change to Grow at the period's
 *    end is what happens, and nothing is charged today.
 *
 * Run: npx tsx tests/billing-tax-r88.test.ts
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Journey } from "./_journey/harness"
import { planConfig } from "../lib/billing/plan-config"
import { PLAN_PRICE_LOOKUP_KEYS } from "../lib/billing/stripe-prices"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 900)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)
const code = (p: string) =>
  readFileSync(join(process.cwd(), p), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")

type Obj = Record<string, any>

async function main() {
  process.env.STRIPE_GROW_MONTHLY_PRICE_ID = "price_grow_m_r88"
  process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_pro_m_r88"
  const j = await Journey.start()
  const s = j.stripe as any
  const seller = await j.signUp("tess@example.com", { name: "Tess Taxes" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "tess" } })
  const creator = j.rows("creators")[0]
  const creatorId = creator.id as string
  const [product] = j.db.insert("products", { creator_id: creatorId, type: "digital", title: "Field Guide", slug: "field-guide", description: "<p>Guide</p>", status: "published", archived: false, price_cents: 10000, pay_what_you_want: false }, {})

  section("1. The draft earnings summary: part refunds whatever the status, lost disputes taken off")
  {
    const year = new Date().getFullYear() - 1
    const at = (month: number) => new Date(Date.UTC(year, month, 10)).toISOString()
    const order = (o: Obj) => j.db.insert("orders", { creator_id: creatorId, product_id: product.id, currency: "usd", buyer_email: `b${Math.random().toString(36).slice(2)}@example.com`, receipt_token: `r88-${Math.random().toString(36).slice(2)}`, ...o }, {})[0]
    order({ status: "completed", amount_cents: 10000, fee_cents: 500, created_at: at(1) })
    /* $50, $20 refunded, then disputed: the bank took the other $30 and the seller lost. */
    const disputed = order({ status: "disputed", amount_cents: 5000, fee_cents: 250, refund_amount_cents: 2000, refunded_at: at(2), created_at: at(2) })
    /* $40, disputed and won: back to completed, nothing taken. */
    const won = order({ status: "completed", amount_cents: 4000, fee_cents: 0, created_at: at(3) })
    j.db.insert("payment_disputes", { stripe_dispute_id: "du_r88lost", creator_id: creatorId, order_id: disputed.id, amount_minor: 3000, currency: "usd", status: "lost", outcome: "lost", inquiry: false, opened_at: at(3), closed_at: at(4) }, {})
    j.db.insert("payment_disputes", { stripe_dispute_id: "du_r88won", creator_id: creatorId, order_id: won.id, amount_minor: 4000, currency: "usd", status: "won", outcome: "won", inquiry: false, opened_at: at(3), closed_at: at(4) }, {})
    /* Another store's lost dispute is not this one's. */
    j.db.insert("payment_disputes", { stripe_dispute_id: "du_r88other", creator_id: null, amount_minor: 9900, currency: "usd", status: "lost", outcome: "lost", inquiry: false, opened_at: at(3), closed_at: at(4) }, {})

    const tax = await j.call(`GET /api/stripe/tax-summary?year=${year}`, { as: seller })
    const t = tax.json ?? {}
    check("answered", tax.status === 200, { status: tax.status, error: t.error })
    check("gross is every sale: 100 + 50 + 40", t.grossEarnings === 19000, t)
    check("the $20 part refund of the disputed order is taken off", t.refunds === 2000, { refunds: t.refunds })
    check("the $30 the bank took back in the lost dispute is taken off; the won one is not", t.disputesLost === 3000, { disputesLost: t.disputesLost })
    check("net earnings: 190 - 7.50 fees - 20 refunded - 30 lost = 132.50", t.netEarnings === 13250, { net: t.netEarnings })
    const months = (t.monthlyBreakdown ?? []) as Obj[]
    check("  the months add up to the same net", months.reduce((n, m) => n + (m.netCents ?? 0), 0) === 13250, months)
    check("  the lost dispute is in the month it was lost", months.find((m) => m.month === `${year}-05`)?.disputesLostCents === 3000, months)
    const src = code("app/api/stripe/tax-summary/route.ts")
    check("lost disputes are converted to dollars as the sales are (inStoreCurrency), read for this store only", /from\("payment_disputes"\)/.test(src) && /\.eq\("creator_id", creator\.id\)/.test(src) && /\.eq\("outcome", "lost"\)/.test(src) && (src.match(/inStoreCurrency\(/g) ?? []).length >= 2)
    check("the page shows the lost disputes line", /disputesLost/.test(readFileSync(join(process.cwd(), "app/(storelib)/app/payouts/payouts-client.tsx"), "utf8")))
  }

  section("2. Pro, cancelled, then Grow picked: the cancellation is cleared before the downgrade is scheduled")
  {
    const SUB = "sub_r88cancelled"
    const periodEnd = Math.floor(Date.now() / 1000) + 20 * 86400
    const periodStart = periodEnd - 30 * 86400
    const priceOf = (id: string): Obj => {
      const plan = id.includes("pro") ? "pro" : "growth"
      const m = planConfig(plan).monthlyPriceMinor
      return { id, object: "price", active: true, livemode: false, currency: "usd", unit_amount: m.usd, currency_options: { usd: { unit_amount: m.usd }, eur: { unit_amount: m.eur }, gbp: { unit_amount: m.gbp } }, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" }, billing_scheme: "per_unit", lookup_key: PLAN_PRICE_LOOKUP_KEYS[plan].month, product: `prod_${plan}` }
    }
    const sub: Obj = {
      id: SUB,
      object: "subscription",
      status: "active",
      currency: "usd",
      cancel_at_period_end: true,
      cancel_at: periodEnd,
      schedule: null,
      metadata: { creator_id: creatorId, plan_id: "pro" },
      current_period_start: periodStart,
      current_period_end: periodEnd,
      items: { data: [{ id: "si_r88", price: priceOf("price_pro_m_r88"), current_period_start: periodStart, current_period_end: periodEnd }] },
      latest_invoice: null,
    }
    const log: { method: string; args: unknown[]; cancelAtEnd: boolean }[] = []
    const note = (method: string, args: unknown[]) => log.push({ method, args, cancelAtEnd: !!sub.cancel_at_period_end })
    s.prices.retrieve = async (id: string) => priceOf(id)
    s.prices.list = async () => ({ data: [] })
    s.subscriptions.retrieve = async (id: string, ...rest: unknown[]) => (note("subscriptions.retrieve", [id, ...rest]), { ...sub, items: { data: sub.items.data.map((i: Obj) => ({ ...i })) } })
    s.subscriptions.update = async (id: string, params: Obj) => {
      note("subscriptions.update", [id, params])
      if ("cancel_at_period_end" in params) {
        sub.cancel_at_period_end = !!params.cancel_at_period_end
        if (!params.cancel_at_period_end) sub.cancel_at = null
      }
      if (params.cancel_at === "" || params.cancel_at === null) sub.cancel_at = null
      if (params.metadata) sub.metadata = { ...sub.metadata, ...params.metadata }
      return { ...sub }
    }
    s.invoices.createPreview = async (params: Obj) => (note("invoices.createPreview", [params]), { amount_due: 0, lines: { data: [{ price: priceOf("price_grow_m_r88"), proration: false, amount: planConfig("growth").monthlyPriceMinor.usd }] } })
    let schedule = null as Obj | null
    s.subscriptionSchedules.create = async (params: Obj) => {
      note("subscriptionSchedules.create", [params])
      /* A schedule made from a subscription that is set to end ends it (end_behavior "cancel"). */
      schedule = { id: "sub_sched_r88", object: "subscription_schedule", status: "active", subscription: SUB, end_behavior: sub.cancel_at_period_end || sub.cancel_at ? "cancel" : "release", phases: [{ start_date: periodStart, end_date: periodEnd, items: [{ price: sub.items.data[0].price.id }] }] }
      sub.schedule = schedule.id
      return { ...schedule }
    }
    s.subscriptionSchedules.update = async (id: string, params: Obj) => (note("subscriptionSchedules.update", [id, params]), Object.assign(schedule ?? {}, params))
    s.subscriptionSchedules.release = async (id: string) => (note("subscriptionSchedules.release", [id]), { id, status: "released" })

    j.db.update("creators", { subscription_plan_id: "pro", subscription_status: "active", stripe_customer_id: "cus_r88" }, [{ path: "id", op: "eq", value: creatorId, not: false }])
    j.db.insert("subscriptions", { creator_id: creatorId, stripe_subscription_id: SUB, stripe_customer_id: "cus_r88", plan_id: "pro", status: "active", cancel_at_period_end: true, current_period_end: new Date(periodEnd * 1000).toISOString() }, {})

    const r = await j.call("POST /api/billing/subscription/change", { as: seller, body: { newPlanId: "growth" } })
    check("the change is answered as a downgrade at the period's end, nothing charged today", r.status === 200 && r.json?.type === "downgrade" && (r.json?.amountDueTodayCents ?? 0) === 0, { status: r.status, json: r.json })
    const made = log.findIndex((c) => c.method === "subscriptionSchedules.create")
    const cleared = log.findIndex((c) => c.method === "subscriptions.update" && (c.args[1] as Obj)?.cancel_at_period_end === false)
    check("the cancellation is cleared on Stripe before the schedule is made", cleared >= 0 && made >= 0 && cleared < made, log.map((c) => c.method + (c.method === "subscriptions.update" ? JSON.stringify(c.args[1]) : "")))
    check("  so the schedule is made from a subscription that renews, and moves to Grow, not to an end", !!schedule && log[made]?.cancelAtEnd === false && (schedule as Obj).end_behavior === "release" && !!(schedule as Obj).phases?.[1]?.items?.[0]?.price && (schedule as Obj).phases[1].items[0].price !== "price_pro_m_r88", { schedule, at: log[made] })
    const row = j.rows("subscriptions").find((x: Obj) => x.stripe_subscription_id === SUB)
    check("the stored subscription no longer says it ends, and says Grow is next", row?.cancel_at_period_end === false && row?.pending_plan_id === "growth", row)
    check("Stripe's subscription is no longer set to end", sub.cancel_at_period_end === false && !sub.cancel_at, { cancel_at_period_end: sub.cancel_at_period_end, cancel_at: sub.cancel_at })
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
