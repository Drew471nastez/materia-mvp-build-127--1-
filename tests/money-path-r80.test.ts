/**
 * ===========================================================================
 *  ROUND 80: THE MONEY PATH, BUGS THAT REACHED BUYERS AND CREATORS
 * ===========================================================================
 *
 *  1. A membership sold as a one time download. priceOrder priced a
 *     membership product like any download (its price_cents is one month's
 *     price), so a request to /api/checkout/stripe-session or
 *     /api/checkout/process naming it paid one month once, and the order's
 *     library entry stood for good: for a community's monthly or yearly plan,
 *     the community for life. It is refused now; a community's one time plan
 *     (type "community") still sells.
 *
 *  2. A membership renewal whose sale never reached the seller's balance.
 *     recordPaidInvoice caught a failed ledger write like a failed email,
 *     the webhook answered 200, and every later delivery found the order and
 *     stopped. Now the event fails once the other steps ran, and the delivery
 *     that finds the order puts the sale on, once.
 */
process.env.STRIPE_SECRET_KEY ||= "sk_test_r80"
process.env.MEMBERSHIP_LINK_SECRET ||= "r80-test-secret"
import type Stripe from "stripe"
import { priceOrder } from "@/lib/checkout/pricing"
import { recordPaidInvoice } from "@/lib/memberships/sync"
import { ledgerCurrency } from "@/lib/payments/ledger-currency"
import { stripe } from "@/lib/stripe"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `   ${JSON.stringify(detail)}`}`)
  }
}

type Row = Record<string, unknown>

/** Tables of rows, answering the chained reads priceOrder makes as supabase-js does. */
function fakeDb(tables: Record<string, Row[]>) {
  return {
    rpc: async () => ({ data: null, error: { code: "PGRST202" } }),
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = []
      const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)))
      const chain = {
        select: () => chain,
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: rows(), error: null }),
        eq: (col: string, v: unknown) => {
          filters.push((r) => r[col] === v)
          return chain
        },
        in: (col: string, vs: unknown[]) => {
          filters.push((r) => vs.includes(r[col]))
          return chain
        },
        is: (col: string, v: unknown) => {
          filters.push((r) => (r[col] ?? null) === v)
          return chain
        },
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        single: async () => ({ data: rows()[0] ?? null, error: null }),
      }
      return chain
    },
  }
}

/** A database of tables in memory that answers every chained call recordPaidInvoice makes, as supabase-js does. */
function memoryDb(tables: Record<string, Row[]>, rpc: (fn: string, args: Row) => Promise<{ data: unknown; error: unknown }>) {
  let next = 1
  return {
    rpc,
    from(table: string) {
      const rows = (tables[table] ??= [])
      const filters: ((r: Row) => boolean)[] = []
      let op: { kind: "select" } | { kind: "insert"; values: Row[] } | { kind: "update"; values: Row } | { kind: "upsert"; values: Row; on: string } | { kind: "delete" } = { kind: "select" }
      const matching = () => rows.filter((r) => filters.every((f) => f(r)))
      const run = (): { data: unknown; error: unknown } => {
        if (op.kind === "insert") {
          const made: Row[] = []
          for (const v of op.values) {
            if (table === "orders" && rows.some((r) => r.receipt_token === v.receipt_token)) return { data: null, error: { code: "23505", message: "duplicate key" } }
            const row = { id: `${table}-${next++}`, ...v }
            rows.push(row)
            made.push(row)
          }
          return { data: made, error: null }
        }
        if (op.kind === "upsert") {
          const on = op.on
          const values = op.values
          const found = rows.find((r) => r[on] === values[on])
          if (found) Object.assign(found, values)
          else rows.push({ id: `${table}-${next++}`, ...values })
          return { data: null, error: null }
        }
        if (op.kind === "update") {
          for (const r of matching()) Object.assign(r, op.values)
          return { data: null, error: null }
        }
        if (op.kind === "delete") {
          for (const r of matching()) rows.splice(rows.indexOf(r), 1)
          return { data: null, error: null }
        }
        return { data: matching(), error: null }
      }
      const chain: Record<string, unknown> = {
        select: () => chain,
        insert: (values: Row | Row[]) => ((op = { kind: "insert", values: Array.isArray(values) ? values : [values] }), chain),
        update: (values: Row) => ((op = { kind: "update", values }), chain),
        upsert: (values: Row, o?: { onConflict?: string }) => ((op = { kind: "upsert", values, on: o?.onConflict ?? "id" }), chain),
        delete: () => ((op = { kind: "delete" }), chain),
        eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), chain),
        neq: (col: string, v: unknown) => (filters.push((r) => r[col] !== v), chain),
        in: (col: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[col])), chain),
        is: (col: string, v: unknown) => (filters.push((r) => (r[col] ?? null) === v), chain),
        or: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          const out = run()
          return { data: Array.isArray(out.data) ? (out.data[0] ?? null) : out.data, error: out.error }
        },
        single: async () => {
          const out = run()
          const one = Array.isArray(out.data) ? (out.data[0] ?? null) : out.data
          return { data: one, error: out.error ?? (one ? null : { code: "PGRST116", message: "no rows" }) }
        },
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
      }
      return chain
    },
  }
}

const MEMBERSHIP = "44444444-4444-4444-8444-444444444444"
const TIER_ONCE = "55555555-5555-4555-8555-555555555555"
const DOWNLOAD = "66666666-6666-4666-8666-666666666666"
const product = (over: Row): Row => ({ title: "Thing", slug: "thing", status: "published", price_cents: 1500, thumbnail_url: null, creator_id: "c1", ...over })

async function main() {
  console.log("\n1. A membership is joined, never bought once")
  const db = fakeDb({
    products: [
      /* A community's monthly plan: a membership product whose price_cents is the month (lib/memberships/creator). */
      product({ id: MEMBERSHIP, type: "membership", community_id: "cm1", price_cents: 1500 }),
      /* A community's one time plan (lib/communities/server/tiers createPaidTier). */
      product({ id: TIER_ONCE, type: "community", community_id: "cm1", price_cents: 4900 }),
      product({ id: DOWNLOAD, type: "digital", price_cents: 999 }),
    ],
    product_variants: [],
    coupons: [],
  })
  const membership = await priceOrder(db, { productId: MEMBERSHIP })
  check("the one time checkout refuses a membership product", membership.ok === false && membership.status === 400, membership.ok ? { priced: membership.totals } : membership)
  const free = await priceOrder(db, { productId: MEMBERSHIP, couponCode: "" })
  check("and so the free checkout cannot take it either (the same priceOrder)", free.ok === false)
  const once = await priceOrder(db, { productId: TIER_ONCE })
  check("a community's one time plan is still priced", once.ok === true && once.totals.totalCents === 4900, once.ok ? once.totals : once)
  const download = await priceOrder(db, { productId: DOWNLOAD })
  check("a download is still priced", download.ok === true && download.totals.totalCents === 999, download.ok ? download.totals : download)

  console.log("\n2. A renewal's sale reaches the seller's balance, once, even after a failed write")
  {
    const tables: Record<string, Row[]> = {
      memberships: [{ id: "m1", product_id: MEMBERSHIP, creator_id: "c1", buyer_id: "u1", buyer_email: "ana@example.com", buyer_name: "Ana Pop", title: "Club", stripe_subscription_id: "sub_r80", billing_interval: "month", status: "active", card_last4: "4242" }],
      membership_invoices: [],
      orders: [],
      ledger_events: [],
      creators: [{ id: "c1", user_id: "owner1", stripe_account_id: null }],
      products: [{ id: MEMBERSHIP, creator_id: "c1", title: "Club" }],
    }
    let ledgerDown = true
    let ledgerCalls = 0
    let stripeReads = 0
    const db = memoryDb(tables, async (fn, args) => {
      if (fn !== "ledger_post") return { data: null, error: null }
      ledgerCalls++
      /* The first write meets a database that does not answer in time. */
      if (ledgerDown) return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }
      const key = args.p_key as string
      if (tables.ledger_events.some((e) => e.idempotency_key === key)) return { data: { applied: false }, error: null }
      const ev = args.p_event as Row
      tables.ledger_events.push({ id: `le${tables.ledger_events.length + 1}`, idempotency_key: key, creator_id: args.p_creator, event_type: ev.event_type, order_id: ev.order_id, net_seller_cents: ev.net_seller_cents })
      return { data: { applied: true }, error: null }
    })
    const pi = { id: "pi_r80", latest_charge: { id: "ch_r80", application_fee_amount: 150, payment_method_details: { type: "card", card: { brand: "visa", last4: "4242" } } } }
    const s = stripe as unknown as Record<string, Record<string, unknown>>
    s.invoicePayments.list = async () => {
      stripeReads++
      return { data: [{ status: "paid", payment: { type: "payment_intent", payment_intent: "pi_r80" } }] }
    }
    s.paymentIntents.retrieve = async () => {
      stripeReads++
      return pi
    }
    const invoice = { id: "in_r80", amount_paid: 1500, currency: ledgerCurrency(), billing_reason: "subscription_cycle", status: "paid", status_transitions: { paid_at: 1_790_000_000 }, lines: { data: [] }, parent: { subscription_details: { subscription: "sub_r80", metadata: { kind: "membership" } } } } as unknown as Stripe.Invoice

    let firstThrew = false
    try {
      await recordPaidInvoice(db, invoice)
    } catch {
      firstThrew = true
    }
    const order = tables.orders[0]
    check("the renewal's order is written on the first delivery", tables.orders.length === 1 && order?.amount_cents === 1500)
    check("a ledger write that failed fails the event, so Stripe sends it again", firstThrew && ledgerCalls === 1)
    ledgerDown = false
    const again = await recordPaidInvoice(db, invoice).catch((e) => ({ orderId: `threw: ${e instanceof Error ? e.message : e}` }))
    const sales = () => tables.ledger_events.filter((e) => e.event_type === "sale" && e.order_id === order?.id)
    check("Stripe's next delivery finds the order and puts its sale on the seller's balance", again.orderId === order?.id && sales().length === 1, { again, events: tables.ledger_events })
    check("the sale is the renewal less Storelib's fee", sales()[0]?.net_seller_cents === 1350, sales()[0])
    check("still one order", tables.orders.length === 1)
    const readsBefore = stripeReads
    const callsBefore = ledgerCalls
    await recordPaidInvoice(db, invoice)
    check("a third delivery (invoice.payment_succeeded beside invoice.paid) changes nothing and asks Stripe nothing", sales().length === 1 && stripeReads === readsBefore && ledgerCalls === callsBefore)
  }

  console.log("\n3. The first paid invoice is the first purchase, whatever Stripe calls it")
  {
    const run = async (earlier: Row[], reason: string, amount: number) => {
      const tables: Record<string, Row[]> = {
        memberships: [{ id: "m3", product_id: MEMBERSHIP, creator_id: "c1", buyer_id: "u1", buyer_email: "ana@example.com", buyer_name: "Ana Pop", title: "Club", stripe_subscription_id: "sub_r80b", billing_interval: "month", status: "active", card_last4: "4242" }],
        membership_invoices: earlier.map((r) => ({ membership_id: "m3", status: "paid", ...r })),
        orders: [],
        ledger_events: [],
        analytics_events: [],
        creators: [{ id: "c1", user_id: "owner1", stripe_account_id: null }],
        products: [{ id: MEMBERSHIP, creator_id: "c1", title: "Club" }],
      }
      const rpcs: string[] = []
      const db = memoryDb(tables, async (fn) => {
        rpcs.push(fn)
        return { data: fn === "ledger_post" ? { applied: true } : null, error: null }
      })
      const invoice = { id: `in_${reason}`, amount_paid: amount, currency: ledgerCurrency(), billing_reason: reason, status: "paid", status_transitions: { paid_at: 1_790_000_000 }, lines: { data: [] }, parent: { subscription_details: { subscription: "sub_r80b", metadata: { kind: "membership" } } } } as unknown as Stripe.Invoice
      await recordPaidInvoice(db, invoice)
      return { sales: rpcs.filter((f) => f === "increment_product_sales").length, purchases: tables.analytics_events.filter((e) => e.event_type === "purchase").length, orders: tables.orders.length }
    }
    /* A free trial: its subscription_create invoice was paid at nothing; the first charge comes as a cycle. */
    const afterTrial = await run([{ stripe_invoice_id: "in_trial", amount_cents: 0, billing_reason: "subscription_create" }], "subscription_cycle", 1500)
    check("the first payment after a free trial counts as the purchase (one sale counted)", afterTrial.orders === 1 && afterTrial.sales === 1 && afterTrial.purchases === 1, afterTrial)
    const planChange = await run([{ stripe_invoice_id: "in_first", amount_cents: 1500, billing_reason: "subscription_create" }], "subscription_update", 9000)
    check("a plan change is a sale but not a new purchase (no sale counted)", planChange.orders === 1 && planChange.sales === 0 && planChange.purchases === 0, planChange)
    const renewal = await run([{ stripe_invoice_id: "in_first", amount_cents: 1500, billing_reason: "subscription_create" }], "subscription_cycle", 1500)
    check("a renewal is still not a purchase", renewal.orders === 1 && renewal.sales === 0)
    const joined = await run([], "subscription_create", 1500)
    check("joining and paying at once is still the purchase", joined.orders === 1 && joined.sales === 1)
    const { renderEmail } = await import("@/lib/notify/templates")
    const first = renderEmail("MEMBERSHIP_RENEWED", { membershipTitle: "Club", amountCents: 1500, currency: "usd", interval: "month", firstPayment: true }, { baseUrl: "https://storelib.com" })
    const again = renderEmail("MEMBERSHIP_RENEWED", { membershipTitle: "Club", amountCents: 1500, currency: "usd", interval: "month" }, { baseUrl: "https://storelib.com" })
    check("the first payment's receipt never says renewed", !/renew/i.test(`${first.subject} ${first.text}`) && /trial ended/i.test(first.text), first.subject)
    check("a renewal's receipt still says renewed", /renewed/i.test(again.text))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) {
    console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`)
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
