/**
 * ===========================================================================
 *  WHICH CURRENCY A PLAN IS SHOWN AND SOLD IN (wave 19)
 * ===========================================================================
 * Grow and Pro are one Stripe price each with currency_options for USD, EUR
 * and GBP at the same figures (19.90 / 99.90, lib/billing/plan-config). Which
 * of the three a visitor sees and checks out in is decided here, on the
 * server, in this order:
 *
 *   1. an explicit choice in the request (`?currency=eur`, or the body of a
 *      checkout), only ever one of usd / eur / gbp
 *   2. the choice remembered in the PLAN_CURRENCY_COOKIE cookie (same rule)
 *   3. the visitor's country (Vercel's `x-vercel-ip-country` header): the
 *      United Kingdom and the Crown dependencies pay in pounds, the EEA,
 *      Switzerland and the euro microstates in euro
 *   4. the region in their browser's Accept-Language (en-GB, de-DE, ...)
 *   5. US dollars
 *
 * Nothing here converts money: the amounts are the configured ones, the
 * same figure in each currency, and the Checkout Session is created in that
 * currency (lib/billing/checkout-session). Stripe's Adaptive Pricing (its own
 * conversion to a local currency) is turned off on that session.
 *
 * An EXISTING subscription keeps its currency for life: Stripe never changes
 * a subscription's currency, so a plan change reads the currency from the
 * subscription (lib/billing/plan-change), whatever this file would pick now.
 *
 * Pure and client safe: no headers are read here; the server helper that
 * reads the request is lib/billing/currency-server.ts.
 *
 * FOR THE PRICING SURFACES: `planPricing(currency)` is the public pricing
 * information (amounts and formatted labels), computed once per currency and
 * kept; it never asks Stripe. `GET /api/billing/currency` answers the same
 * for the current visitor, and `POST` with `{ currency }` remembers a choice.
 */
import { DEFAULT_PLAN_CURRENCY, PLAN_CONFIG, PLAN_CURRENCIES, STORED_PLAN_IDS, isPlanCurrency, type PlanCurrency, type PublicPlanId } from "./plan-config"

export type { PlanCurrency } from "./plan-config"
export { PLAN_CURRENCIES, DEFAULT_PLAN_CURRENCY } from "./plan-config"

/** The cookie a visitor's currency choice is kept in. Holds only "usd", "eur" or "gbp". */
export const PLAN_CURRENCY_COOKIE = "storelib_plan_currency"
/** How long a choice is kept: a year. */
export const PLAN_CURRENCY_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

/** One of the three plan currencies, or null. Case and spaces ignored; anything else (a symbol, "jpy", an object) is null. */
export function parsePlanCurrency(raw: unknown): PlanCurrency | null {
  if (typeof raw !== "string") return null
  const v = raw.trim().toLowerCase()
  if (v.length !== 3) return null
  return isPlanCurrency(v) ? v : null
}

/** Pounds: the United Kingdom, Guernsey, Jersey, the Isle of Man and Gibraltar. "UK" is accepted as some browsers send it. */
const GBP_COUNTRIES = new Set(["GB", "UK", "GG", "JE", "IM", "GI"])
/**
 * Euro: the euro area, the rest of the EU and the EEA, Switzerland, and the
 * microstates that use the euro. Euro is the closest of the three for a
 * visitor whose own currency (RON, PLN, SEK, CHF...) is not offered.
 */
const EUR_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL",
  "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "CH", "AD", "MC", "SM", "VA", "ME", "XK",
  /* French and Portuguese overseas regions and the Spanish islands that are part of the EU. */
  "GF", "GP", "MQ", "RE", "YT", "PM", "BL", "MF", "AX", "EA", "IC",
])

/** The plan currency for an ISO 3166 country code, or null when the country is not one of the euro or pound regions (or unknown). */
export function currencyForCountry(country: unknown): PlanCurrency | null {
  if (typeof country !== "string") return null
  const c = country.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(c)) return null
  if (GBP_COUNTRIES.has(c)) return "gbp"
  if (EUR_COUNTRIES.has(c)) return "eur"
  /* Every other known country: dollars (the default), said explicitly so a country beats the browser's language. */
  if (c === "XX" || c === "T1" || c === "ZZ") return null
  return "usd"
}

/** Languages spoken almost only inside the euro area, for an Accept-Language entry with no region. */
const EURO_LANGUAGES = new Set(["de", "it", "nl", "fi", "el", "sk", "sl", "et", "lv", "lt", "mt", "ga", "lb"])

/**
 * The plan currency an Accept-Language header suggests: the region of the
 * most preferred entry that has one ("en-GB" is pounds, "fr-FR" euro, "en-US"
 * dollars), else a language spoken only in the euro area. Null when it says
 * nothing (no header, "en", "fr", "*").
 */
export function currencyForAcceptLanguage(header: unknown): PlanCurrency | null {
  if (typeof header !== "string" || !header.trim()) return null
  const entries = header
    .slice(0, 512)
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";")
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="))
      const weight = q ? Number(q.slice(2)) : 1
      return { tag: tag.trim(), weight: Number.isFinite(weight) ? weight : 0, i }
    })
    .filter((e) => e.tag && e.tag !== "*" && e.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.i - b.i)
  for (const e of entries) {
    const parts = e.tag.split(/[-_]/)
    const region = parts.slice(1).find((p) => /^[A-Za-z]{2}$/.test(p))
    if (region) {
      const byRegion = currencyForCountry(region)
      if (byRegion) return byRegion
    }
  }
  for (const e of entries) {
    const lang = e.tag.split(/[-_]/)[0].toLowerCase()
    if (EURO_LANGUAGES.has(lang)) return "eur"
  }
  return null
}

export type PlanCurrencySource = "request" | "cookie" | "country" | "language" | "default"

export interface PlanCurrencyInputs {
  /** An explicit choice in this request (query string or body). */
  requested?: unknown
  /** The PLAN_CURRENCY_COOKIE cookie's value. */
  cookie?: unknown
  /** The visitor's country (x-vercel-ip-country). */
  country?: unknown
  /** The Accept-Language header. */
  acceptLanguage?: unknown
}

/** The currency to show and sell in, and why. Always one of the three; dollars when nothing says otherwise. */
export function resolvePlanCurrency(input: PlanCurrencyInputs): { currency: PlanCurrency; source: PlanCurrencySource } {
  const requested = parsePlanCurrency(input.requested)
  if (requested) return { currency: requested, source: "request" }
  /* The owner, 2026-12: automatic, from where the visitor is. A pick an old switcher remembered (the cookie) only decides when nothing else does. */
  const country = currencyForCountry(input.country)
  if (country) return { currency: country, source: "country" }
  const language = currencyForAcceptLanguage(input.acceptLanguage)
  if (language) return { currency: language, source: "language" }
  const cookie = parsePlanCurrency(input.cookie)
  if (cookie) return { currency: cookie, source: "cookie" }
  return { currency: DEFAULT_PLAN_CURRENCY, source: "default" }
}

/** "$19.90", "€19.90", "£99.90"; "$0" for Free. Whole amounts without cents. */
export function formatPlanAmount(minor: number, currency: PlanCurrency): string {
  const symbol = currency === "eur" ? "€" : currency === "gbp" ? "£" : "$"
  const text = minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2)
  return `${symbol}${text}`
}

export interface PlanPriceInfo {
  /** Public id: free, grow, pro. */
  id: PublicPlanId
  /** Stored id: free, growth, pro (what rows and Stripe metadata say). */
  storedId: "free" | "growth" | "pro"
  /** Monthly amount in minor units of `currency`. */
  amountMinor: number
  /** The amount as a label: "€19.90". */
  formatted: string
}

export interface PlanPricing {
  currency: PlanCurrency
  /** Upper case, for a label: "EUR". */
  currencyCode: string
  interval: "month"
  plans: PlanPriceInfo[]
  /** The three currencies a visitor may choose from. */
  supported: PlanCurrency[]
}

const pricingCache = new Map<PlanCurrency, PlanPricing>()

/**
 * The public pricing for one currency: what a pricing card, an upgrade modal
 * or the billing screen shows. From the plan table, computed once per
 * currency and kept (no Stripe call, ever: lib/billing/price-guard refuses a
 * checkout whose Stripe price says anything else). Frozen: share it freely.
 */
export function planPricing(currency: unknown = DEFAULT_PLAN_CURRENCY): PlanPricing {
  const cur = parsePlanCurrency(currency) ?? DEFAULT_PLAN_CURRENCY
  const hit = pricingCache.get(cur)
  if (hit) return hit
  const plans = STORED_PLAN_IDS.map((id) => {
    const c = PLAN_CONFIG[id]
    const amountMinor = c.monthlyPriceMinor[cur]
    return Object.freeze({ id: c.publicId, storedId: id, amountMinor, formatted: formatPlanAmount(amountMinor, cur) })
  })
  const value: PlanPricing = Object.freeze({
    currency: cur,
    currencyCode: cur.toUpperCase(),
    interval: "month" as const,
    plans: Object.freeze(plans) as unknown as PlanPriceInfo[],
    supported: [...PLAN_CURRENCIES],
  })
  pricingCache.set(cur, value)
  return value
}

/** One plan's monthly amount in a currency (minor units), or null for an unknown plan or currency. */
export function planAmountMinor(planId: unknown, currency: unknown): number | null {
  const cur = parsePlanCurrency(currency)
  if (!cur) return null
  const id = typeof planId === "string" ? planId.trim().toLowerCase() : ""
  const found = planPricing(cur).plans.find((p) => p.id === id || p.storedId === id)
  return found ? found.amountMinor : null
}

/**
 * Where a "Get Grow" / "Get Pro" button sends a visitor: the in-app plans page
 * with the plan and currency it was pressed in. Signed out, the app sends
 * them through login (proxy.ts keeps the whole path as `next`, checked by
 * lib/auth/continue safeNext) and back here; `signupHref` is the same trip
 * through sign up for a visitor who has no account.
 */
export function subscribeHref(planId: unknown, currency?: unknown, interval?: unknown): string {
  const plan = typeof planId === "string" ? planId.trim().toLowerCase() : ""
  const publicId = plan === "growth" || plan === "grow" ? "grow" : plan === "pro" ? "pro" : null
  const params = new URLSearchParams()
  if (publicId) params.set("plan", publicId)
  const cur = parsePlanCurrency(currency)
  if (cur) params.set("currency", cur)
  /* Yearly picked on /pricing (the owner, 2026-12) is still picked on the upgrade page (components/billing/plan-interval reads it). */
  if (interval === "year") params.set("interval", "year")
  const q = params.toString()
  return `/app/settings/billing/upgrade${q ? `?${q}` : ""}`
}

/** The same destination through sign up: `/signup?next=<subscribeHref>`. */
export function signupHref(planId: unknown, currency?: unknown, interval?: unknown): string {
  return `/signup?next=${encodeURIComponent(subscribeHref(planId, currency, interval))}`
}
