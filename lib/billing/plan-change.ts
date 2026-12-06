/**
 * ===========================================================================
 *  A PLAN CHANGE ON THE SUBSCRIPTION A CREATOR ALREADY HAS (wave 19)
 * ===========================================================================
 * The pure half of app/api/billing/subscription/change:
 *
 *   Grow -> Pro   at once, the difference for the rest of the period invoiced
 *                 and charged now (lib/billing/plan-upgrade: always_invoice,
 *                 payment_behavior pending_if_incomplete). A payment that
 *                 fails or waits for the bank leaves the subscription on Grow:
 *                 Pro is never granted before it is paid.
 *   Pro -> Grow   at the end of the period paid for: a subscription schedule
 *                 whose first phase is the current price until the period
 *                 ends and whose second is Grow (downgradeSchedulePhases).
 *                 Pro stays until then; the pending plan is shown.
 *   -> Free       cancel at period end (app/api/billing/subscription/cancel).
 *
 * THE CURRENCY NEVER CHANGES. Stripe bills a subscription in one currency for
 * its whole life, so the new price is used in the subscription's own currency
 * (subscriptionCurrency), and the change is refused, with nothing changed,
 * when the new price has no option in that currency (planChangeCurrency).
 */
import { isPlanCurrency, planMonthlyPriceMinor, type PlanCurrency } from "./plan-config"
import { priceAllowsCurrency, PLAN_CURRENCY_LIST } from "./checkout-session"
import type { PriceCheck } from "./price-guard"

const ORDER: Record<string, number> = { free: 0, growth: 1, pro: 2 }

export type PlanChangeDirection = "upgrade" | "downgrade" | "same"

/** Which way a move goes between stored plan ids (free < growth < pro). */
export function planChangeDirection(current: string | null | undefined, target: string): PlanChangeDirection {
  const a = ORDER[current ?? "free"] ?? 0
  const b = ORDER[target] ?? 0
  return b > a ? "upgrade" : b < a ? "downgrade" : "same"
}

/** The currency a subscription bills in: its own `currency`, else its price's. Lower case; null when Stripe says neither. */
export function subscriptionCurrency(sub: { currency?: unknown; items?: { data?: { price?: { currency?: unknown } | null }[] } } | null | undefined): string | null {
  const own = typeof sub?.currency === "string" && sub.currency ? sub.currency : null
  const fromPrice = sub?.items?.data?.[0]?.price?.currency
  const v = own ?? (typeof fromPrice === "string" && fromPrice ? fromPrice : null)
  return v ? v.toLowerCase() : null
}

export type PlanChangeCurrency = { ok: true; currency: PlanCurrency } | { ok: false; error: string; code: "currency_not_supported" }

/**
 * Whether the target price can bill this subscription in its own currency.
 * A subscription in a currency the plans are not sold in (an old one in
 * another currency) cannot move between Grow and Pro here: Stripe would refuse
 * the mixed currency, so it is refused first, clearly, with nothing changed.
 */
export function planChangeCurrency(subCurrency: string | null, check: PriceCheck | null | undefined): PlanChangeCurrency {
  const currency = (subCurrency ?? "usd").toLowerCase()
  if (!isPlanCurrency(currency) || !priceAllowsCurrency(check, currency)) {
    return {
      ok: false,
      code: "currency_not_supported",
      error: `Your subscription is billed in ${currency.toUpperCase()}, and this plan is only sold in ${PLAN_CURRENCY_LIST}. Nothing was changed. Contact support and we'll move you over.`,
    }
  }
  return { ok: true, currency }
}

/** What the new plan costs a month in the subscription's currency (minor units). */
export function planMonthlyAmountIn(planId: string, currency: PlanCurrency): number {
  return planMonthlyPriceMinor(planId, currency) ?? 0
}

/**
 * The two phases of a scheduled downgrade: the price the subscription is on
 * until the period ends, then the lower plan's price, both in the
 * subscription's currency and without proration. The schedule releases at
 * its end, leaving an ordinary subscription on the new price.
 */
export function downgradeSchedulePhases(input: { currentPriceId: string; targetPriceId: string; phaseStart: number; phaseEnd: number; currency: PlanCurrency }) {
  return [
    {
      items: [{ price: input.currentPriceId, quantity: 1 }],
      start_date: input.phaseStart,
      end_date: input.phaseEnd,
      currency: input.currency,
      proration_behavior: "none" as const,
    },
    {
      items: [{ price: input.targetPriceId, quantity: 1 }],
      start_date: input.phaseEnd,
      currency: input.currency,
      proration_behavior: "none" as const,
    },
  ]
}
