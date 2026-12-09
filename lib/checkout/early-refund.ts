import "server-only"

import type Stripe from "stripe"
import { stripe } from "@/lib/stripe"

/**
 * ===========================================================================
 *  A PAYMENT REFUNDED BEFORE ITS ORDER WAS WRITTEN
 * ===========================================================================
 * A refund reaches the orders through charge.refunded (lib/stripe/refund-sync),
 * which finds them by the payment. When the refund came first (the order's
 * write failing and Stripe retrying it, while the seller or Stripe refunded
 * the payment in the dashboard), that event found no order and was done
 * with, and the order written later stood as a completed sale: in the
 * buyer's library and on the seller's balance, for money that had gone back
 * (round 85).
 *
 * So whoever writes the orders of a payment (the single product checkout,
 * a basket's Stripe page, a website's own checkout) asks the charge it
 * already read, and a charge with money refunded is brought onto the orders
 * now by the same sync, which counts each refund once whoever runs it.
 * Never throws: the order is written, and the next charge event or a
 * repeat of this check finishes what a failure here left.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

/** True when the charge had money refunded and it is now on the orders. */
export async function applyEarlyRefund(admin: Db, charge: Stripe.Charge | string | null | undefined, where: string): Promise<boolean> {
  if (!charge || typeof charge !== "object") return false
  if (!(Number(charge.amount_refunded) > 0)) return false
  try {
    const { syncChargeRefund } = await import("@/lib/stripe/refund-sync")
    await syncChargeRefund(admin as never, stripe, charge)
    return true
  } catch (e) {
    console.error(`[${where}] refund made before the order was not applied:`, charge.id, e instanceof Error ? e.message : e)
    return false
  }
}

/*
 * ===========================================================================
 *  A PAYMENT DISPUTED BEFORE ITS ORDER WAS WRITTEN
 * ===========================================================================
 * The same race for a dispute (round 85). charge.dispute.created took the
 * creator's share back and held it on their balance (that needs no order),
 * but found no order to mark, so the order written later stood as a
 * completed sale in the buyer's library while the bank held the money.
 *
 * So the charge is asked here too. One whose dispute is open or lost has
 * its orders marked and the library closed by the webhook's own helpers
 * (lib/stripe/dispute-orders), which only set, never add: running them
 * again changes nothing. A won dispute or a bank's inquiry leaves a sale.
 * What the creator's balance holds stays the webhook's, once per dispute.
 * Never throws, as above.
 */
type DisputeSeen = { id: string; status: string }

const idOf = (v: unknown): string | null => {
  if (typeof v === "string" && v) return v
  if (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string") return (v as { id: string }).id
  return null
}

/** The charge's disputes: Stripe's own list, or what the webhook recorded when Stripe does not answer. */
async function disputesOf(admin: Db, charge: Stripe.Charge, paymentIntentId: string): Promise<DisputeSeen[]> {
  try {
    const list = await stripe.disputes.list({ charge: charge.id, limit: 10 })
    return (list.data ?? []).map((d) => ({ id: d.id, status: d.status }))
  } catch {
    const { data } = await admin.from("payment_disputes").select("stripe_dispute_id, status").eq("payment_intent_id", paymentIntentId)
    return ((data ?? []) as Array<{ stripe_dispute_id: string; status: string }>).map((d) => ({ id: d.stripe_dispute_id, status: d.status }))
  }
}

export async function applyEarlyDispute(admin: Db, charge: Stripe.Charge | string | null | undefined, where: string): Promise<void> {
  if (!charge || typeof charge !== "object" || charge.disputed !== true) return
  const paymentIntentId = idOf(charge.payment_intent)
  if (!paymentIntentId) return
  try {
    const { isInquiry } = await import("@/lib/stripe/dispute-facts")
    const holding = (await disputesOf(admin, charge, paymentIntentId)).filter((d) => d.status !== "won" && !isInquiry(d.status))
    if (holding.length === 0) return
    const { closeAccessForDispute, disputedProductName, markPaymentDisputed } = await import("@/lib/stripe/dispute-orders")
    const { communityAccessAfterEntitlement } = await import("@/lib/communities/server/payment-hooks")
    const rows = await markPaymentDisputed(admin, paymentIntentId)
    await closeAccessForDispute(admin, paymentIntentId, "stripe_payment_intent_id", communityAccessAfterEntitlement)
    /* The dispute's record names the order it is about, as when the order came first. */
    const productIds = [...new Set(rows.map((r) => r.product_id).filter((id): id is string => !!id))]
    if (rows.length === 0 || productIds.length === 0) return
    const { data: prods } = await admin.from("products").select("id, title").in("id", productIds)
    const titleOf = new Map(((prods ?? []) as Array<{ id: string; title: string | null }>).map((p) => [p.id, p.title]))
    const named = { order_id: rows[0].id, product_title: disputedProductName(productIds.map((id) => titleOf.get(id))), updated_at: new Date().toISOString() }
    for (const d of holding) await admin.from("payment_disputes").update(named).eq("stripe_dispute_id", d.id)
  } catch (e) {
    console.error(`[${where}] dispute opened before the order was not applied:`, charge.id, e instanceof Error ? e.message : e)
  }
}
