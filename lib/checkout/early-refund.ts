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

export async function applyEarlyRefund(admin: Db, charge: Stripe.Charge | string | null | undefined, where: string): Promise<void> {
  if (!charge || typeof charge !== "object") return
  if (!(Number(charge.amount_refunded) > 0)) return
  try {
    const { syncChargeRefund } = await import("@/lib/stripe/refund-sync")
    await syncChargeRefund(admin as never, stripe, charge)
  } catch (e) {
    console.error(`[${where}] refund made before the order was not applied:`, charge.id, e instanceof Error ? e.message : e)
  }
}
