/**
 * WHAT A CUSTOMER SPENT, LESS WHAT THEY GOT BACK.
 *
 * customers.total_spent_cents adds each payment as it came in
 * (lib/checkout/fulfil-payment) and nothing ever takes a refund off it, so a
 * customer refunded in full still read as having spent the whole amount.
 * Customers now shows the kept total less the refunds on that customer's
 * orders, or, when some order is in another currency, each paid order's
 * amount less its refund, converted (app/app/customers/page.tsx).
 *
 * A refund is counted the way Analytics counts one (lib/analytics/reports
 * lineMoney): the amount recorded, at most the payment; a refunded order
 * with no amount recorded was refunded in full.
 */

export interface SpentRow {
  buyer_email?: string | null
  status?: string | null
  amount_cents?: number | null
  refund_amount_cents?: number | null
}

const PAID = new Set(["completed", "refunded", "partially_refunded"])

const key = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase() : "")

/** What was paid and what went back on one order. */
export function orderSpent(o: SpentRow): { paid: number; refunded: number } {
  if (!PAID.has(String(o.status))) return { paid: 0, refunded: 0 }
  const paid = Math.max(0, Number(o.amount_cents) || 0)
  const recorded = Number(o.refund_amount_cents) || 0
  const refunded = recorded > 0 ? Math.min(recorded, paid) : o.status === "refunded" ? paid : 0
  return { paid, refunded }
}

/**
 * Each customer's spend, by email. `fromOrders`: added up from the orders
 * (some in another currency, converted first); otherwise the kept total less
 * the refunds.
 */
export function customerSpent(rows: SpentRow[], fromOrders: boolean): (customer: { email?: string | null; total_spent_cents?: number | null }) => number {
  const paid = new Map<string, number>()
  const refunded = new Map<string, number>()
  for (const o of rows) {
    const k = key(o.buyer_email)
    if (!k) continue
    const m = orderSpent(o)
    paid.set(k, (paid.get(k) ?? 0) + m.paid)
    refunded.set(k, (refunded.get(k) ?? 0) + m.refunded)
  }
  return (customer) => {
    const k = key(customer.email)
    const back = refunded.get(k) ?? 0
    const gross = fromOrders ? paid.get(k) ?? 0 : Math.max(0, Number(customer.total_spent_cents) || 0)
    return Math.max(0, gross - back)
  }
}

export interface CustomerOrderRow extends SpentRow {
  id: string
  created_at: string
  stripe_session_id?: string | null
  product?: { title?: string | null } | null
}

/**
 * HOW MANY ORDERS A CUSTOMER PLACED, AND THEIR LAST (round 90). Customers
 * counted every order row: a card that failed, a payment still pending, a
 * cash on delivery the buyer refused, and each line of one basket. Its Last
 * order could be a payment that never went through. Now, as Contacts and
 * Analytics count them: orders that were paid (refunded or not, PAID
 * above), one per payment (a basket's lines share their Stripe session,
 * lib/orders/order-view orderKeyOf), and the last of those.
 */
export function customerOrders<T extends CustomerOrderRow>(rows: T[]): (email: string | null | undefined) => { count: number; last: { created_at: string; title: string | null } | null } {
  const payments = new Map<string, Set<string>>()
  const last = new Map<string, T>()
  for (const o of rows) {
    const k = key(o.buyer_email)
    if (!k || !PAID.has(String(o.status))) continue
    const set = payments.get(k) ?? new Set<string>()
    set.add(o.stripe_session_id ? `s:${o.stripe_session_id}` : `o:${o.id}`)
    payments.set(k, set)
    const seen = last.get(k)
    if (!seen || o.created_at > seen.created_at || (o.created_at === seen.created_at && o.id < seen.id)) last.set(k, o)
  }
  return (email) => {
    const k = key(email)
    const o = last.get(k)
    return { count: payments.get(k)?.size ?? 0, last: o ? { created_at: o.created_at, title: o.product?.title ?? null } : null }
  }
}
