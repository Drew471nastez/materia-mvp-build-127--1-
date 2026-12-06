/**
 * THE OLD GROW-ONLY GUARD, kept for its imports. Wave 19 generalised it to
 * both paid plans and all three plan currencies: lib/billing/price-guard.ts.
 * Grow's checks here are that guard's, for the plan id `growth`.
 */
import { checkPlanPrice, clearPlanPriceChecks, planPriceMatchesShown, PLAN_PRICE_NOT_READY, type PlanPriceFacts } from "@/lib/billing/price-guard"
import { growthPriceId } from "@/lib/billing/stripe-prices"

/** What a Stripe price charges, as far as this check needs it. */
export type PriceFacts = PlanPriceFacts

/** Whether a Stripe price charges exactly what the Grow card shows, in USD, EUR and GBP, once a month. */
export function priceChargesShownGrow(price: PriceFacts | null | undefined): boolean {
  return checkPlanPrice("growth", price).ok
}

/** Whether the Grow price checkout is about to use charges what the cards show (cached 10 minutes; a failed read is false). */
export async function growPriceMatchesShown(stripe: Parameters<typeof planPriceMatchesShown>[0], priceId = growthPriceId()): Promise<boolean> {
  return planPriceMatchesShown(stripe, "growth", priceId)
}

/** For tests: forget the cached answer. */
export function clearGrowPriceCheck() {
  clearPlanPriceChecks()
}

/** What a refused Grow checkout says. Nothing was charged. */
export const GROW_PRICE_NOT_READY = PLAN_PRICE_NOT_READY
