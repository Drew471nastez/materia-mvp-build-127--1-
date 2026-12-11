/**
 * ===========================================================================
 *  WHAT A REFUND TAKES OFF PAYOUTS' FIGURES, BEFORE STRIPE IS READ AGAIN
 * ===========================================================================
 * Payouts' order panel shows the refund at once, then reads Stripe's balance
 * again. It used to take the whole order amount off Pending AND Available:
 * a $60 refund of what was left of a $100 sale showed $200 gone (round 90).
 *
 * The seller gives back their share of what was refunded: the refund less
 * its part of Storelib's fee, which is not refunded (the refund route's
 * reverse_transfer takes refund x transfer / charge back from the seller).
 * It comes from where that sale's money is: Pending while the sale is still
 * settling (paid fewer than `settleDays` ago), else Available, and what one
 * figure does not hold from the other. Neither figure is taken below zero
 * on screen; Stripe's own read, which follows, is the truth.
 *
 * Null when it cannot be said without a guess: the sale in another currency
 * than the balance, or nothing refunded. The figures are then left alone
 * until the read. Pure, for the browser and the tests.
 */
export interface RefundBalanceInput {
  /** What this refund gave back, in the order's currency. */
  refundedCents: number
  orderAmountCents: number
  feeCents: number
  orderCurrency: string | null | undefined
  balanceCurrency: string | null | undefined
  /** When the sale was paid. */
  createdAt: string
  /** Days a sale waits before it is available, as Stripe says for the account; null when not known yet. */
  settleDays: number | null
  pending: number
  available: number
  now?: number
}

export function refundBalanceEffect(r: RefundBalanceInput): { pending: number; available: number } | null {
  const refunded = Math.max(0, Math.round(Number(r.refundedCents) || 0))
  const amount = Math.max(0, Math.round(Number(r.orderAmountCents) || 0))
  if (refunded <= 0 || amount <= 0) return null
  const from = (r.orderCurrency || "").toLowerCase()
  const to = (r.balanceCurrency || "").toLowerCase()
  if (!from || !to || from !== to) return null
  const fee = Math.min(amount, Math.max(0, Math.round(Number(r.feeCents) || 0)))
  const share = Math.round((Math.min(refunded, amount) * (amount - fee)) / amount)
  if (share <= 0) return { pending: 0, available: 0 }

  const paidAt = Date.parse(r.createdAt)
  const now = r.now ?? Date.now()
  /* Not known how long sales settle: held money is the likelier place for a recent sale, as the ledger takes a held sale's refund from pending first. */
  const settling = r.settleDays !== null && Number.isFinite(r.settleDays) && Number.isFinite(paidAt) ? now - paidAt < Math.max(0, r.settleDays) * 86_400_000 : true
  const pending = Math.max(0, r.pending)
  const available = Math.max(0, r.available)
  if (settling) {
    const p = Math.min(share, pending)
    return { pending: p, available: Math.min(share - p, available) }
  }
  const a = Math.min(share, available)
  return { pending: Math.min(share - a, pending), available: a }
}
