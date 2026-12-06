/**
 * ===========================================================================
 *  WHICH CURRENCY A PLAN PRICE IS SHOWN IN (wave 19)
 * ===========================================================================
 * Storelib's plans are sold in US dollars, euros and pounds at the SAME
 * configured amounts (lib/billing/plan-config.ts monthlyPriceMinor: Grow
 * 19.90, Pro 99.90 in each). Nothing is converted: the page shows the amount
 * the Stripe price charges in that currency.
 *
 * The rule, in one place so the pricing page, the comparison, the upgrade
 * page and checkout all agree:
 *   1. the visitor's own choice (the switcher), when it is a plan currency;
 *   2. else where Vercel sees them (`x-vercel-ip-country`): an EU member
 *      state reads EUR, the United Kingdom GBP;
 *   3. else US dollars.
 *
 * PURE AND CLIENT SAFE: no imports but the plan table, no environment, no
 * Stripe. Billing reuses it server side (and validates the currency again
 * before it creates a Checkout session).
 */
import { DEFAULT_PLAN_CURRENCY, PLAN_CURRENCIES, isPlanCurrency, toPublicPlanId, type PlanCurrency, type PublicPlanId } from "./plan-config"

export type { PlanCurrency } from "./plan-config"
export { PLAN_CURRENCIES } from "./plan-config"

/** The 27 member states of the European Union (ISO 3166-1 alpha-2). */
export const EU_COUNTRIES: ReadonlySet<string> = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
])

/** The header Vercel sets on every request with the visitor's country. */
export const COUNTRY_HEADER = "x-vercel-ip-country"

/** The query parameter a currency travels in (pricing page -> upgrade page / checkout). */
export const CURRENCY_PARAM = "currency"

/** The currency a country's visitor sees first: EU -> EUR, GB -> GBP, anything else (or nothing) -> USD. */
export function currencyForCountry(country: string | null | undefined): PlanCurrency {
  const c = typeof country === "string" ? country.trim().toUpperCase() : ""
  if (c === "GB") return "gbp"
  if (EU_COUNTRIES.has(c)) return "eur"
  return DEFAULT_PLAN_CURRENCY
}

/** A supported plan currency from anything (a query value, a stored choice), lowercase; null when it is not one. */
export function parsePlanCurrency(v: unknown): PlanCurrency | null {
  return isPlanCurrency(v) ? ((v as string).toLowerCase() as PlanCurrency) : null
}

/** The currency to show: the visitor's valid choice first, then their country, then USD. */
export function displayCurrency({ chosen, country }: { chosen?: unknown; country?: string | null }): PlanCurrency {
  return parsePlanCurrency(chosen) ?? currencyForCountry(country)
}

const SYMBOL: Record<PlanCurrency, string> = { usd: "$", eur: "€", gbp: "£" }

/** "$", "€" or "£". */
export function currencySymbol(currency: PlanCurrency): string {
  return SYMBOL[currency]
}

/** "USD", "EUR", "GBP": what the switcher reads. */
export function currencyCode(currency: PlanCurrency): string {
  return currency.toUpperCase()
}

/** A plan price from minor units: "$19.90", "€99.90", "£0" (whole amounts have no decimals). */
export function formatDisplayPrice(minor: number, currency: PlanCurrency): string {
  const text = minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2)
  return `${SYMBOL[currency]}${text}`
}

/** The in-app page where a plan is chosen and paid for (app/(storelib)/app/settings/billing/upgrade). */
export const UPGRADE_PATH = "/app/settings/billing/upgrade"

/**
 * THE ONE UPGRADE LINK: the upgrade page with the plan (`grow` or `pro`, the
 * public ids) and, when one is known, the currency. Billing reads both and
 * checks them on the server; nothing here is trusted as a price.
 */
export function upgradeHref(plan: string, currency?: PlanCurrency | null): string {
  const id: PublicPlanId = toPublicPlanId(plan) ?? "grow"
  const q = new URLSearchParams({ plan: id === "free" ? "grow" : id })
  const cur = parsePlanCurrency(currency)
  if (cur) q.set(CURRENCY_PARAM, cur)
  return `${UPGRADE_PATH}?${q.toString()}`
}

/** For somebody signed out: sign up, then land on the same upgrade link (the signup page's own `redirect`). */
export function signupThenUpgradeHref(plan: string, currency?: PlanCurrency | null): string {
  return `/signup?${new URLSearchParams({ redirect: upgradeHref(plan, currency) }).toString()}`
}

/** Every plan currency, in the order the switcher shows them. */
export const SWITCHER_CURRENCIES: readonly PlanCurrency[] = PLAN_CURRENCIES

/** A plan's monthly price in every plan currency, for prose: "$19.90, €19.90 or £19.90". */
export function pricesInEveryCurrency(minor: Record<PlanCurrency, number>): string {
  const parts = PLAN_CURRENCIES.map((c) => formatDisplayPrice(minor[c], c))
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} or ${parts[parts.length - 1]}`
}
