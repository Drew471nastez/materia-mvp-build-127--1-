/**
 * ===========================================================================
 *  ROUND 81: A MEMBERSHIP SALE'S EMAILS AND PUSH, ONCE, EVEN AFTER A CRASH
 * ===========================================================================
 * recordPaidInvoice wrote the order, then sent the seller's sale email, the
 * push and the member's receipt. A delivery that died in between (a timeout,
 * a deploy) left an order, and every redelivery found it and returned: the
 * seller never heard of the sale and the member never got a receipt. Now the
 * sends are steps in the follow-up journal (lib/checkout/followups.ts, kind
 * "membership", ref the invoice id), so a redelivery or the ten minute sweep
 * sends what is missing and never sends anything twice.
 *
 * A crash is a delivery whose ledger write never answers: the promise is
 * left behind, exactly as a function killed mid-step leaves its work.
 */
process.env.STRIPE_SECRET_KEY ||= "sk_test_r81"
process.env.MEMBERSHIP_LINK_SECRET ||= "r81-test-secret"
import { readFileSync } from "node:fs"
import type Stripe from "stripe"
import { IN_FLIGHT_MS, unfinishedFollowups } from "@/lib/checkout/followups"
import { recordPaidInvoice, resumeMembershipSale, type MembershipSaleDeps } from "@/lib/memberships/sync"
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

/* The clock every journal call reads (Date.now is read when each is called). */
let clock = Date.parse("2026-12-01T10:00:00Z")
Date.now = () => clock

/** Tables in memory answering the chained calls recordPaidInvoice and the journal make, as supabase-js and Postgres do (order_followups keyed by order and step). */
function memoryDb(tables: Record<string, Row[]>, rpc: (fn: string, args: Row) => Promise<{ data: unknown; error: unknown }>, o: { noJournal?: boolean } = {}) {
  let next = 1
  const keyOf = (table: string, r: Row) => (table === "order_followups" ? `${r.order_id}|${r.step}` : table === "orders" ? String(r.receipt_token) : null)
  return {
    rpc,
    from(table: string) {
      if (table === "order_followups" && o.noJournal) {
        const missing = { data: null, error: { code: "42P01", message: 'relation "order_followups" does not exist' } }
        const chain: Record<string, unknown> = {}
        for (const k of ["select", "insert", "update", "upsert", "delete", "eq", "neq", "lt", "gte", "order", "limit", "in"]) chain[k] = () => chain
        chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(missing).then(resolve)
        chain.maybeSingle = async () => missing
        chain.single = async () => missing
        return chain
      }
      const rows = (tables[table] ??= [])
      const filters: ((r: Row) => boolean)[] = []
      let op: { kind: "select" } | { kind: "insert"; values: Row[] } | { kind: "update"; values: Row } | { kind: "upsert"; values: Row; on: string } | { kind: "delete" } = { kind: "select" }
      let selected = false
      const matching = () => rows.filter((r) => filters.every((f) => f(r)))
      const run = (): { data: unknown; error: unknown } => {
        if (op.kind === "insert") {
          const made: Row[] = []
          for (const v of op.values) {
            const k = keyOf(table, v)
            if (k && rows.some((r) => keyOf(table, r) === k)) return { data: null, error: { code: "23505", message: "duplicate key" } }
            const row = { id: `${table}-${next++}`, ...v }
            rows.push(row)
            made.push(row)
          }
          return { data: made, error: null }
        }
        if (op.kind === "upsert") {
          const cols = op.on.split(",")
          const values = op.values
          const found = rows.find((r) => cols.every((c) => r[c] === values[c]))
          if (found) Object.assign(found, values)
          else rows.push({ id: `${table}-${next++}`, ...values })
          return { data: null, error: null }
        }
        if (op.kind === "update") {
          const hit = matching()
          for (const r of hit) Object.assign(r, op.values)
          return { data: selected ? hit : null, error: null }
        }
        if (op.kind === "delete") {
          for (const r of matching()) rows.splice(rows.indexOf(r), 1)
          return { data: null, error: null }
        }
        return { data: matching().map((r) => ({ ...r })), error: null }
      }
      const chain: Record<string, unknown> = {
        select: () => ((selected = true), chain),
        insert: (values: Row | Row[]) => ((op = { kind: "insert", values: Array.isArray(values) ? values : [values] }), chain),
        update: (values: Row) => ((op = { kind: "update", values }), chain),
        upsert: (values: Row, u?: { onConflict?: string }) => ((op = { kind: "upsert", values, on: u?.onConflict ?? "id" }), chain),
        delete: () => ((op = { kind: "delete" }), chain),
        eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), chain),
        neq: (col: string, v: unknown) => (filters.push((r) => r[col] !== v), chain),
        lt: (col: string, v: unknown) => (filters.push((r) => (r[col] as never) < (v as never)), chain),
        gte: (col: string, v: unknown) => (filters.push((r) => (r[col] as never) >= (v as never)), chain),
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

const PRODUCT = "77777777-7777-4777-8777-777777777777"

/* Stripe, as far as this path asks it. */
const s = stripe as unknown as Record<string, Record<string, unknown>>
s.invoicePayments.list = async () => ({ data: [{ status: "paid", payment: { type: "payment_intent", payment_intent: "pi_r81" } }] })
s.paymentIntents.retrieve = async () => ({ id: "pi_r81", latest_charge: { id: "ch_r81", application_fee_amount: 150, payment_method_details: { type: "card", card: { brand: "visa", last4: "4242" } } } })
let invoiceReads = 0
const invoices = new Map<string, Stripe.Invoice>()
s.invoices.retrieve = async (id: unknown) => {
  invoiceReads++
  return invoices.get(String(id))
}

function world(o: { earlier?: Row[]; noJournal?: boolean } = {}) {
  const tables: Record<string, Row[]> = {
    memberships: [{ id: "m1", product_id: PRODUCT, creator_id: "c1", buyer_id: "u1", buyer_email: "ana@example.com", buyer_name: "Ana Pop", title: "Club", stripe_subscription_id: "sub_r81", billing_interval: "month", status: "active", card_last4: "4242" }],
    membership_invoices: (o.earlier ?? []).map((r) => ({ membership_id: "m1", status: "paid", ...r })),
    orders: [],
    ledger_events: [],
    order_followups: [],
    customers: [],
    analytics_events: [],
    creators: [{ id: "c1", user_id: "owner1", stripe_account_id: null }],
    products: [{ id: PRODUCT, creator_id: "c1", title: "Club" }],
  }
  const state = { hangLedger: false, hung: false, salesCounted: 0 }
  const db = memoryDb(
    tables,
    async (fn, args) => {
      if (fn === "increment_product_sales") {
        state.salesCounted++
        return { data: null, error: null }
      }
      if (fn !== "ledger_post") return { data: null, error: null }
      /* The crash: the delivery's ledger write never answers, so nothing after it runs. */
      if (state.hangLedger) return (state.hung = true), new Promise(() => {})
      const key = args.p_key as string
      if (tables.ledger_events.some((e) => e.idempotency_key === key)) return { data: { applied: false }, error: null }
      const ev = args.p_event as Row
      tables.ledger_events.push({ id: `le${tables.ledger_events.length + 1}`, idempotency_key: key, event_type: ev.event_type, order_id: ev.order_id })
      return { data: { applied: true }, error: null }
    },
    { noJournal: o.noJournal },
  )
  const sent = { sellerEmails: 0, pushes: 0, receipts: [] as Row[], saleEvents: [] as Row[] }
  let emailUp = true
  const deps: MembershipSaleDeps = {
    async sellerEmail() {
      if (!emailUp) return { success: false, error: "Mailgun said 503" }
      sent.sellerEmails++
      return { success: true }
    },
    async saleEvents(_db, n) {
      sent.saleEvents.push(n as unknown as Row)
    },
    async push() {
      sent.pushes++
      return "sent"
    },
    async receipt(_db, _row, key, extra) {
      sent.receipts.push({ key, ...extra })
      return { ok: true }
    },
  }
  return { tables, db, state, sent, deps, setEmail: (up: boolean) => (emailUp = up) }
}

function invoiceOf(id: string, reason: string, amount = 1500): Stripe.Invoice {
  const inv = { id, amount_paid: amount, currency: ledgerCurrency(), billing_reason: reason, status: "paid", status_transitions: { paid_at: Math.floor(clock / 1000) }, lines: { data: [] }, parent: { subscription_details: { subscription: "sub_r81", metadata: { kind: "membership" } } } } as unknown as Stripe.Invoice
  invoices.set(id, inv)
  return inv
}

const settle = async (until: () => boolean = () => false) => {
  for (let i = 0; i < 2000 && !until(); i++) await new Promise((r) => setTimeout(r, 1))
}

async function main() {
  console.log("\n1. A renewal whose delivery died after its order: Stripe's redelivery sends the email, the push and the receipt, once")
  {
    const w = world({ earlier: [{ stripe_invoice_id: "in_first", amount_cents: 1500, billing_reason: "subscription_create", paid_at: "2026-11-01T10:00:00Z", order_id: "o-old" }] })
    const invoice = invoiceOf("in_r81_renew", "subscription_cycle")
    w.state.hangLedger = true
    void recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    await settle(() => w.state.hung)
    const order = w.tables.orders[0]
    check("the order was written before the crash", w.tables.orders.length === 1)
    check("  and nothing was sent", w.sent.sellerEmails === 0 && w.sent.pushes === 0 && w.sent.receipts.length === 0, w.sent)
    check("  and the journal says it began, as a membership keyed by its invoice", w.tables.order_followups.some((r) => r.order_id === order?.id && r.step === "begun" && r.kind === "membership" && r.ref === "in_r81_renew"))
    w.state.hangLedger = false

    /* invoice.payment_succeeded beside invoice.paid, while the first is (as far as anyone knows) still running. */
    await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    check("a delivery inside the first run's window leaves its sends alone", w.sent.sellerEmails === 0 && w.sent.pushes === 0, w.sent)
    check("  but puts the sale on the balance (round 80)", w.tables.ledger_events.filter((e) => e.event_type === "sale").length === 1)

    clock += IN_FLIGHT_MS + 60_000
    const again = await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    check("Stripe's redelivery finds the order", again.orderId === order?.id && w.tables.orders.length === 1)
    check("  and sends the seller's sale email", w.sent.sellerEmails === 1, w.sent)
    check("  and the renewal push", w.sent.pushes === 1, w.sent)
    check("  and the member's receipt, keyed by the invoice", w.sent.receipts.length === 1 && w.sent.receipts[0].key === "membership:m1:renewed:in_r81_renew" && w.sent.receipts[0].firstPayment === undefined, w.sent.receipts)
    check("  and the bell's sale line, not a purchase", w.sent.saleEvents.length === 1 && w.sent.saleEvents[0].purchase === null)
    check("  and the customer's totals once", w.tables.customers.length === 1 && w.tables.customers[0].order_count === 1, w.tables.customers)
    check("  and counts no sale (a renewal is not a purchase)", w.state.salesCounted === 0)
    check("  and the journal is complete", w.tables.order_followups.some((r) => r.order_id === order?.id && r.step === "complete" && r.state === "done"))

    clock += IN_FLIGHT_MS + 60_000
    await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    await resumeMembershipSale(w.db, { invoiceId: invoice.id, orderId: String(order?.id), deps: w.deps })
    check("another delivery and a sweep send nothing twice", w.sent.sellerEmails === 1 && w.sent.pushes === 1 && w.sent.receipts.length === 1 && w.sent.saleEvents.length === 1, w.sent)
    check("  and the sweep has nothing left to find", (await unfinishedFollowups(w.db, 10)).length === 0)
  }

  console.log("\n2. A first payment whose delivery died, finished by the ten minute sweep from the rows alone")
  {
    const w = world()
    const invoice = invoiceOf("in_r81_first", "subscription_create")
    w.state.hangLedger = true
    void recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    await settle(() => w.state.hung)
    const order = w.tables.orders[0]
    w.state.hangLedger = false
    check("inside the window the sweep does not list it", (await unfinishedFollowups(w.db, 10)).length === 0)
    clock += IN_FLIGHT_MS + 60_000
    const due = await unfinishedFollowups(w.db, 10)
    check("after it, the sweep lists it as a membership, by its invoice", due.length === 1 && due[0].kind === "membership" && due[0].ref === "in_r81_first" && due[0].orderId === order?.id, due)
    const reads = invoiceReads
    /* What lib/checkout/followups-sweep.ts does for this kind: only the ref and the order. */
    const r = await resumeMembershipSale(w.db, { invoiceId: due[0].ref, orderId: due[0].orderId, deps: w.deps })
    check("the sweep finishes it", r.ok === true, r)
    check("  the seller's sale email, once", w.sent.sellerEmails === 1)
    check("  the purchase on the bell (its push goes with order.created), and no renewal push", w.sent.saleEvents.length === 1 && (w.sent.saleEvents[0].purchase as Row | null)?.orderId === order?.id && w.sent.pushes === 0, w.sent)
    check("  the sale counted once, as a purchase", w.state.salesCounted === 1 && w.tables.analytics_events.length === 1)
    check("  no renewal receipt for a first payment that is not a cycle", w.sent.receipts.length === 0)
    check("  the amount from the order row", (w.sent.saleEvents[0].lines as Row[])[0]?.amountCents === 1500)
    check("  Stripe asked only for the invoice the tax step needs", invoiceReads === reads + 1)
    clock += IN_FLIGHT_MS + 60_000
    await resumeMembershipSale(w.db, { invoiceId: invoice.id, orderId: String(order?.id), deps: w.deps })
    await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    check("a later sweep and Stripe's redelivery change nothing", w.sent.sellerEmails === 1 && w.state.salesCounted === 1 && w.sent.saleEvents.length === 1 && w.tables.customers[0]?.order_count === 1, { sent: w.sent, counted: w.state.salesCounted })
    const sweep = readFileSync("lib/checkout/followups-sweep.ts", "utf8")
    check("the sweep sends the membership kind to resumeMembershipSale with the ref and the order", /d\.kind === "membership"[\s\S]{0,400}resumeMembershipSale\(db as never, \{ invoiceId: d\.ref, orderId: d\.orderId/.test(sweep))
  }

  console.log("\n3. The first payment after a trial: a cycle, its receipt says first payment, finished after a crash")
  {
    const w = world({ earlier: [{ stripe_invoice_id: "in_trial", amount_cents: 0, billing_reason: "subscription_create", paid_at: "2026-11-20T10:00:00Z" }] })
    const invoice = invoiceOf("in_r81_trial", "subscription_cycle")
    w.state.hangLedger = true
    void recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    await settle(() => w.state.hung)
    w.state.hangLedger = false
    /* A later renewal paid before the sweep came by must not turn this into a renewal. */
    w.tables.membership_invoices.push({ stripe_invoice_id: "in_later", membership_id: "m1", status: "paid", amount_cents: 1500, paid_at: new Date(clock + 3_600_000).toISOString() })
    clock += IN_FLIGHT_MS + 60_000
    const order = w.tables.orders[0]
    await resumeMembershipSale(w.db, { invoiceId: invoice.id, orderId: String(order?.id), deps: w.deps })
    check("the receipt goes once and says first payment", w.sent.receipts.length === 1 && w.sent.receipts[0].firstPayment === true, w.sent.receipts)
    check("  the purchase is counted, no renewal push", w.state.salesCounted === 1 && w.sent.pushes === 0)
  }

  console.log("\n4. An email the service refused is sent by the next try, and nothing else goes twice")
  {
    const w = world({ earlier: [{ stripe_invoice_id: "in_first", amount_cents: 1500, billing_reason: "subscription_create", paid_at: "2026-11-01T10:00:00Z" }] })
    const invoice = invoiceOf("in_r81_mail", "subscription_cycle")
    w.setEmail(false)
    await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    check("the first delivery sends the push and the receipt, not the email", w.sent.sellerEmails === 0 && w.sent.pushes === 1 && w.sent.receipts.length === 1)
    check("  and the journal is not complete", !w.tables.order_followups.some((r) => r.step === "complete"))
    w.setEmail(true)
    clock += IN_FLIGHT_MS + 60_000
    const due = await unfinishedFollowups(w.db, 10)
    await resumeMembershipSale(w.db, { invoiceId: due[0]?.ref ?? "", orderId: due[0]?.orderId ?? "", deps: w.deps })
    check("the sweep sends the email", w.sent.sellerEmails === 1)
    check("  and not the push or the receipt again", w.sent.pushes === 1 && w.sent.receipts.length === 1)
  }

  console.log("\n5. A step claimed by a delivery that died in it is never run again")
  {
    const w = world({ earlier: [{ stripe_invoice_id: "in_first", amount_cents: 1500, billing_reason: "subscription_create", paid_at: "2026-11-01T10:00:00Z" }] })
    const invoice = invoiceOf("in_r81_claim", "subscription_cycle")
    let hang = true
    const deps: MembershipSaleDeps = {
      ...w.deps,
      async sellerEmail(db, p) {
        if (hang) return new Promise(() => {})
        return w.deps.sellerEmail(db, p)
      },
    }
    void recordPaidInvoice(w.db, invoice, { saleDeps: deps })
    await settle(() => w.tables.order_followups.some((r) => r.step === "sale email" && r.state === "claimed"))
    check("the dead delivery claimed the email step", w.tables.order_followups.some((r) => r.step === "sale email" && r.state === "claimed"))
    hang = false
    clock += IN_FLIGHT_MS + 60_000
    await recordPaidInvoice(w.db, invoice, { saleDeps: deps })
    check("the email the dead delivery may have sent is not sent again", w.sent.sellerEmails === 0)
    check("  the push and receipt after it are sent", w.sent.pushes === 1 && w.sent.receipts.length === 1)
  }

  console.log("\n6. Before the journal's table exists, the first delivery sends everything, as before")
  {
    const w = world({ noJournal: true, earlier: [{ stripe_invoice_id: "in_first", amount_cents: 1500, billing_reason: "subscription_create", paid_at: "2026-11-01T10:00:00Z" }] })
    const invoice = invoiceOf("in_r81_old", "subscription_cycle")
    await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    check("email, push and receipt each once", w.sent.sellerEmails === 1 && w.sent.pushes === 1 && w.sent.receipts.length === 1, w.sent)
    clock += IN_FLIGHT_MS + 60_000
    await recordPaidInvoice(w.db, invoice, { saleDeps: w.deps })
    check("  and a redelivery sends nothing", w.sent.sellerEmails === 1 && w.sent.pushes === 1 && w.sent.receipts.length === 1, w.sent)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) {
    console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`)
    process.exit(1)
  }
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
