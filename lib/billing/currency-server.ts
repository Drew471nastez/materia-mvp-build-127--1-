import "server-only"

/**
 * The plan currency for the request being served (lib/billing/currency.ts
 * resolvePlanCurrency): an explicit choice, the remembered cookie, Vercel's
 * country header, then Accept-Language, then dollars. For server components
 * and route handlers. Never asks Stripe.
 */
import { cookies, headers } from "next/headers"
import { PLAN_CURRENCY_COOKIE, planPricing, resolvePlanCurrency, type PlanCurrency, type PlanCurrencySource, type PlanPricing } from "./currency"

export async function requestPlanCurrency(requested?: unknown): Promise<{ currency: PlanCurrency; source: PlanCurrencySource }> {
  let cookie: string | undefined
  let country: string | null = null
  let acceptLanguage: string | null = null
  try {
    cookie = (await cookies()).get(PLAN_CURRENCY_COOKIE)?.value
  } catch {
    /* Outside a request: no cookie. */
  }
  try {
    const h = await headers()
    country = h.get("x-vercel-ip-country")
    acceptLanguage = h.get("accept-language")
  } catch {
    /* Outside a request: no headers. */
  }
  return resolvePlanCurrency({ requested, cookie, country, acceptLanguage })
}

/** The public pricing in the request's currency: `{ currency, plans: [{ id, amountMinor, formatted }] }`. */
export async function requestPlanPricing(requested?: unknown): Promise<PlanPricing & { source: PlanCurrencySource }> {
  const { currency, source } = await requestPlanCurrency(requested)
  return { ...planPricing(currency), source }
}
