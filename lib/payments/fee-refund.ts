/**
 * ===========================================================================
 *  WHAT HAPPENS TO THE FEE WHEN A SALE IS REFUNDED (wave 19)
 * ===========================================================================
 * The application fee on a wave-19 sale has two parts (the payment's
 * `fee_split` metadata, lib/billing/fee-calculator):
 *
 *   STORELIB'S FEE      refunded to the seller in proportion to what was
 *                       refunded: a full refund gives all of it back, a 30%
 *                       refund 30% (rounded down per refund, and the running
 *                       total is worked out on the cumulative refunded amount,
 *                       so partial refunds that add up to the whole give back
 *                       exactly the whole fee, never a cent more).
 *   PROCESSING (STRIPE) kept. Stripe does not return its processing fee on a
 *                       refund (docs.stripe.com/refunds: "Stripe fees ... are
 *                       not returned"), and it was Stripe's cost, not
 *                       Storelib's income, so there is nothing to give back.
 *
 * Mechanism (ready, NOT WIRED YET): the refund itself is made as before
 * (reverse_transfer, the application fee not refunded by the refund), and the
 * Storelib part would then be returned with an application fee refund
 * (stripe.applicationFees.createRefund) of exactly that amount, once per
 * Stripe refund: keyed by the refund id, and looked up among the fee's
 * refunds first so a webhook delivered days later cannot return it twice.
 *
 * WHY NOT WIRED: the seller ledger (lib/stripe/refund-sync applyToLedger) and
 * the end-to-end Stripe model (tests/e2e24, tests/e2e-store-currency) treat
 * reverse_transfer as reversing the seller's NET transfer (charge less the
 * application fee) in proportion, which already hands the fee's share back to
 * the seller; if that is how the live account behaves, returning Storelib's
 * share again would pay it twice. Confirm with one test-mode partial refund
 * (compare the transfer reversal amount with the refund) before wiring
 * returnStorelibFeeForRefund into syncChargeRefund and ledgerFeeRatio into
 * applyToLedger. Until then refunds behave exactly as before wave 19.
 *
 * A sale made before wave 19 (no `fee_split`) is untouched: its fee is kept
 * as it always was. Disputes are not refunds; a lost dispute keeps the fee
 * as before (Storelib carries dispute losses, losses.payments = application).
 */
import { parseFeeSplit } from "@/lib/billing/fee-calculator"

/** Storelib's fee given back over every refund so far: the fee x refunded / charged, rounded down. Pure. */
export function storelibFeeReturnedFor(storelibFeeCents: number, chargeCents: number, refundedCents: number): number {
  const fee = Math.max(0, Math.floor(storelibFeeCents || 0))
  const charge = Math.max(0, Math.floor(chargeCents || 0))
  const refunded = Math.max(0, Math.min(charge, Math.floor(refundedCents || 0)))
  if (fee === 0 || charge === 0 || refunded === 0) return 0
  if (refunded >= charge) return fee
  return Math.floor((fee * refunded) / charge)
}

/** What ONE refund gives back of Storelib's fee, after the refunds before it. Pure. */
export function storelibFeeRefundForRefund(p: { storelibFeeCents: number; chargeCents: number; refundedBeforeCents: number; refundCents: number }): number {
  const before = storelibFeeReturnedFor(p.storelibFeeCents, p.chargeCents, p.refundedBeforeCents)
  const after = storelibFeeReturnedFor(p.storelibFeeCents, p.chargeCents, p.refundedBeforeCents + Math.max(0, p.refundCents || 0))
  return Math.max(0, after - before)
}

/**
 * The share of a refund's fee the seller's ledger keeps off the seller: for a
 * wave-19 sale only Storelib's part comes back (processing is kept), so of
 * the whole application fee's share only storelib / (storelib + processing).
 * 1 for a sale with no split (as before).
 */
export function ledgerFeeRatio(feeSplitValue: unknown): number {
  const split = parseFeeSplit(feeSplitValue)
  if (!split) return 1
  const whole = split.storelibFeeCents + split.processingRecoveryCents
  return whole > 0 ? split.storelibFeeCents / whole : 1
}

type StripeFeeRefunds = {
  applicationFees: {
    listRefunds(id: string, params?: { limit?: number }): Promise<{ data: { amount: number; metadata?: Record<string, string> | null }[] }>
    createRefund(id: string, params: { amount: number; metadata?: Record<string, string> }, options?: { idempotencyKey?: string }): Promise<{ id: string; amount: number }>
  }
}

export interface ChargeLike {
  id: string
  amount: number
  application_fee?: string | { id: string } | null
  metadata?: Record<string, string> | null
}

/**
 * Gives the seller back Storelib's part of the fee for one succeeded refund
 * of a wave-19 charge. Returns the cents given back (0 when nothing is due or
 * the charge has no split). Never throws: a failure is logged and the refund
 * itself stands; the next delivery of the event tries again.
 */
export async function returnStorelibFeeForRefund(
  stripe: StripeFeeRefunds,
  charge: ChargeLike,
  refund: { id: string; amount: number },
  refundedBeforeCents: number,
  /** The split, when the caller has it from elsewhere (the order); else the charge's metadata. */
  feeSplitValue?: unknown,
): Promise<number> {
  const split = parseFeeSplit(feeSplitValue ?? charge.metadata?.fee_split)
  if (!split || split.storelibFeeCents <= 0) return 0
  const feeId = typeof charge.application_fee === "string" ? charge.application_fee : charge.application_fee?.id
  if (!feeId) return 0
  const amount = storelibFeeRefundForRefund({ storelibFeeCents: split.storelibFeeCents, chargeCents: charge.amount, refundedBeforeCents, refundCents: refund.amount })
  if (amount <= 0) return 0
  try {
    const existing = await stripe.applicationFees.listRefunds(feeId, { limit: 100 })
    if (existing.data.some((r) => r.metadata?.storelib_refund_id === refund.id)) return amount
    await stripe.applicationFees.createRefund(
      feeId,
      { amount, metadata: { storelib_refund_id: refund.id, reason: "storelib_fee_share" } },
      { idempotencyKey: `storelib-fee-share:${refund.id}` },
    )
    return amount
  } catch (e) {
    console.error("[fee-refund] Storelib fee share not returned:", { refund: refund.id, charge: charge.id, error: e instanceof Error ? e.message : String(e) })
    return 0
  }
}
