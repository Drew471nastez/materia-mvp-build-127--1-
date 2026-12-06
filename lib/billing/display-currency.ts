/**
 * ===========================================================================
 *  PLAN PRICES ON A PAGE: THE FEW DISPLAY HELPERS THE SURFACES ADD (wave 19)
 * ===========================================================================
 * The currency rules live in lib/billing/currency.ts (billing's: the
 * visitor's pick, their country, their browser's language, else USD; the
 * upgrade and sign-up links, subscribeHref / signupHref). This file only adds
 * what a pricing surface draws with, on top of it, and keeps no table of its
 * own: no country list, no amounts (the amounts are lib/billing/plan-config).
 *
 * Pure and client safe.
 */
import { PLAN_CURRENCIES, formatPlanAmount, type PlanCurrency } from "./currency"

export type { PlanCurrency } from "./currency"
export {
  PLAN_CURRENCIES,
  PLAN_CURRENCY_COOKIE,
  DEFAULT_PLAN_CURRENCY,
  parsePlanCurrency,
  currencyForCountry,
  resolvePlanCurrency,
  formatPlanAmount,
  planPricing,
  subscribeHref,
  signupHref,
} from "./currency"

const SYMBOL: Record<PlanCurrency, string> = { usd: "$", eur: "€", gbp: "£" }

/** "$", "€" or "£". */
export function currencySymbol(currency: PlanCurrency): string {
  return SYMBOL[currency]
}

/** "USD", "EUR", "GBP": what the switcher reads. */
export function currencyCode(currency: PlanCurrency): string {
  return currency.toUpperCase()
}

/** A plan price from minor units: "$19.90", "€99.90", "$0" (billing's formatPlanAmount). */
export const formatDisplayPrice = formatPlanAmount

/** A plan's monthly price in every plan currency, for prose: "$19.90, €19.90 or £19.90". */
export function pricesInEveryCurrency(minor: Record<PlanCurrency, number>): string {
  const parts = PLAN_CURRENCIES.map((c) => formatPlanAmount(minor[c], c))
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} or ${parts[parts.length - 1]}`
}

/** Every plan currency, in the order the switcher shows them. */
export const SWITCHER_CURRENCIES: readonly PlanCurrency[] = PLAN_CURRENCIES
