import "server-only"

import type Stripe from "stripe"
import { stripe } from "@/lib/stripe"
import { parseFeeSplit } from "@/lib/billing/fee-calculator"

export interface StripeProcessingFeeFacts {
  balanceTransactionId: string
  grossMinor: number
  /** The balance transaction's currency: Storelib's settlement currency, which can differ from the charge's. */
  currency: string
  stripeProcessingFeeMinor: number
  applicationFeeMinor: number | null
  storelibNetMarginMinor: number | null
  /** Wave 19: the charge's own currency, and Stripe's fee in it (the balance fee / the exchange rate), to compare with what was recovered. */
  chargeCurrency?: string
  stripeFeeInChargeCurrencyMinor?: number | null
  /** Wave 19: the payment's recorded split (lib/billing/fee-calculator fee_split), null before wave 19. */
  feeSplit?: string | null
}

/**
 * Reads Stripe's reported processing fee from the balance transaction on a charge.
 * Never estimates — returns null if Stripe has not reported a fee yet.
 */
export async function processingFeeFromChargeId(chargeId: string): Promise<StripeProcessingFeeFacts | null> {
  if (!chargeId?.startsWith("ch_")) return null
  try {
    /* Bounded: it runs after a paid order's answer, and a fee Stripe has not given is filled by the reconcile later. */
    const charge = await stripe.charges.retrieve(chargeId, { expand: ["balance_transaction"] }, { timeout: 5_000, maxNetworkRetries: 1 })
    const bt = charge.balance_transaction
    if (!bt || typeof bt === "string") return null
    const balance = bt as Stripe.BalanceTransaction
    if (typeof balance.fee !== "number") return null

    const applicationFeeMinor =
      typeof charge.application_fee_amount === "number" ? charge.application_fee_amount : null

    const storelibNetMarginMinor =
      applicationFeeMinor !== null ? applicationFeeMinor - balance.fee : null

    /* Stripe's fee in the charge's currency: the balance transaction is in the settlement currency, converted at exchange_rate (charge x rate = balance amount). */
    const sameCurrency = String(balance.currency || "").toLowerCase() === String(charge.currency || "").toLowerCase()
    const rate = typeof balance.exchange_rate === "number" && balance.exchange_rate > 0 ? balance.exchange_rate : null
    const stripeFeeInChargeCurrencyMinor = sameCurrency ? balance.fee : rate ? Math.round(balance.fee / rate) : null

    return {
      balanceTransactionId: balance.id,
      grossMinor: balance.amount,
      currency: (balance.currency || charge.currency || "usd").toUpperCase(),
      stripeProcessingFeeMinor: balance.fee,
      applicationFeeMinor,
      storelibNetMarginMinor,
      chargeCurrency: (charge.currency || "").toUpperCase() || undefined,
      stripeFeeInChargeCurrencyMinor,
      feeSplit: typeof charge.metadata?.fee_split === "string" ? charge.metadata.fee_split : null,
    }
  } catch {
    return null
  }
}

export async function persistOrderStripeEconomics(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  orderId: string,
  facts: StripeProcessingFeeFacts,
): Promise<void> {
  const { error } = await admin
    .from("orders")
    .update({
      stripe_balance_transaction_id: facts.balanceTransactionId,
      stripe_processing_fee_cents: facts.stripeProcessingFeeMinor,
      storelib_net_margin_cents: facts.storelibNetMarginMinor,
    })
    .eq("id", orderId)
  /* Thrown, so an order follow-up records the step failed and the sweep writes it again. */
  if (error) throw new Error(`order stripe economics: ${error.code ?? ""} ${error.message ?? ""}`.trim())
  /* Wave 19: the split and Stripe's fee in the charge's currency, beside it (columns from run-now part 478; skipped quietly before it). */
  await persistOrderFeeBreakdown(admin, orderId, facts.feeSplit ?? null, {
    stripeFeeCurrency: facts.currency,
    stripeFeeInChargeCurrencyMinor: facts.stripeFeeInChargeCurrencyMinor ?? null,
  })
}

function missingColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  const code = String(error?.code ?? "")
  return code === "42703" || code === "PGRST204" || /column .* does not exist|Could not find the .* column/i.test(String(error?.message ?? ""))
}

/**
 * THE FEE'S PARTS ON THE ORDER (wave 19): Storelib's fee, its rate and the
 * processing recovered (from the payment's fee_split), and, once Stripe has
 * reported it, Stripe's real fee in the settlement currency and in the
 * charge's own, so over- or under-recovery is visible per order:
 *   processing_recovery_cents - stripe_fee_charge_currency_cents
 * Best effort and additive: before run-now part 478 adds the columns the
 * write is skipped (the order and its fee_cents are written as always).
 * Never throws.
 */
export async function persistOrderFeeBreakdown(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  orderId: string,
  feeSplitValue: unknown,
  stripe?: { stripeFeeCurrency?: string | null; stripeFeeInChargeCurrencyMinor?: number | null },
): Promise<boolean> {
  const split = parseFeeSplit(feeSplitValue)
  const update: Record<string, unknown> = {}
  if (split) {
    update.storelib_fee_cents = split.storelibFeeCents
    update.processing_recovery_cents = split.processingRecoveryCents
    update.storelib_fee_rate = split.feeRate
  }
  if (stripe?.stripeFeeCurrency) update.stripe_fee_currency = String(stripe.stripeFeeCurrency).toLowerCase()
  if (stripe && typeof stripe.stripeFeeInChargeCurrencyMinor === "number") update.stripe_fee_charge_currency_cents = stripe.stripeFeeInChargeCurrencyMinor
  if (Object.keys(update).length === 0 || !orderId) return false
  try {
    const { error } = await admin.from("orders").update(update).eq("id", orderId)
    if (error) {
      if (!missingColumn(error)) console.warn("[fees] order fee breakdown not written:", { orderId, code: error.code, message: error.message })
      return false
    }
    return true
  } catch (e) {
    console.warn("[fees] order fee breakdown not written:", { orderId, error: e instanceof Error ? e.message : String(e) })
    return false
  }
}
