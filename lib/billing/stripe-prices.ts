/**
 * ===========================================================================
 *  WHICH STRIPE PRICE IS WHICH PLAN
 * ===========================================================================
 * One place for the plan prices in Stripe, read by checkout
 * (app/api/billing/subscription/create), a plan change
 * (app/api/billing/subscription/change) and everything that reads a
 * subscription back (lib/billing/subscription-state paidPlanFromPrice, so the
 * webhook's sync and the Billing tab).
 *
 * GROW WENT FROM $29 TO $14, THEN TO $19 (the owner, round 73). A Stripe
 * price's amount cannot be edited, so Grow has a price per amount on the same
 * Stripe product:
 *
 *   PRICE_GROWTH_MONTHLY          the $19 price every new Grow checkout uses
 *   PRICE_GROWTH_MONTHLY_LEGACY   the older Grow prices, comma separated: the
 *                                 $14 one (what PRICE_GROWTH_MONTHLY named
 *                                 before round 73) and any $29 one. Their
 *                                 subscribers keep paying what they signed
 *                                 up at; nobody is moved to $19
 *
 * All are read as `growth`, and so is the $29 price this code always knew
 * (LEGACY_GROWTH_PRICE_ID), so a subscriber on any of them is Grow throughout.
 * A subscription on a Grow price missing from that list still stays Grow: the
 * checkout wrote plan_id "growth" on it, and a paying subscription on a price
 * this code does not know keeps the stored paid plan (lib/billing/subscription-state).
 *
 * NEVER A PRICE THE PAGE DID NOT SHOW. Every screen says PRO_PRICE_CENTS
 * (lib/billing/plans). Until PRICE_GROWTH_MONTHLY names a $19 price, the
 * price it names (the $14 one, or the $29 fallback below) does not match
 * the card. lib/billing/grow-price-guard asks Stripe what the price
 * charges, and a Grow checkout or upgrade is refused (nothing charged) while
 * it is anything but PRO_PRICE_CENTS a month in US dollars.
 *
 * Pure: no imports, so the subscription readers stay light.
 */
/** The $29 Grow price, live since the plans were made. Kept as `growth` for every subscriber still on it. */
export const LEGACY_GROWTH_PRICE_ID = "price_1SzBWaBYevnBVyznNCTOXDoS"
/** The $99 Pro price (plan id `pro`). */
export const DEFAULT_PRO_PRICE_ID = "price_1SzBXSBYevnBVyznYjXfOOXX"

function envList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.startsWith("price_"))
}

/*
  WAVE 19: THE NEW MULTI-CURRENCY PRICES. Grow $19.90 / €19.90 / £19.90 and
  Pro $99.90 / €99.90 / £99.90 a month (lib/billing/plan-config), one Stripe
  price per plan with currency_options for USD, EUR and GBP, named in Vercel
  as STRIPE_GROW_PRICE_ID and STRIPE_PRO_PRICE_ID. Those are read first; the
  old names (PRICE_GROWTH_MONTHLY, PRICE_PRO_MONTHLY) are the fallback, and
  every price a subscriber may still be on keeps resolving to its plan:
    Grow  STRIPE_GROW_PRICE_ID, PRICE_GROWTH_MONTHLY, PRICE_GROWTH_MONTHLY_LEGACY, LEGACY_GROWTH_PRICE_ID
    Pro   STRIPE_PRO_PRICE_ID, PRICE_PRO_MONTHLY, PRICE_PRO_MONTHLY_LEGACY, DEFAULT_PRO_PRICE_ID
  Existing subscribers stay on the price they signed up at (Stripe keeps
  billing it); a checkout or a plan change only ever uses the current one,
  and only while lib/billing/price-guard says it charges what is shown.
*/

type Env = Record<string, string | undefined>

function envPrice(value: string | undefined): string | null {
  const v = value?.trim()
  return v && v.startsWith("price_") ? v : null
}

/** The price a new Grow checkout uses: STRIPE_GROW_PRICE_ID, else PRICE_GROWTH_MONTHLY, else the legacy one (refused by the price guard while it is not the shown price). */
export function growthPriceId(env: Env = process.env): string {
  return envPrice(env.STRIPE_GROW_PRICE_ID) || envPrice(env.PRICE_GROWTH_MONTHLY) || LEGACY_GROWTH_PRICE_ID
}

/** The price a new Pro checkout uses: STRIPE_PRO_PRICE_ID, else PRICE_PRO_MONTHLY, else the $99 default (refused by the price guard while it is not the shown price). */
export function proPriceId(env: Env = process.env): string {
  return envPrice(env.STRIPE_PRO_PRICE_ID) || envPrice(env.PRICE_PRO_MONTHLY) || DEFAULT_PRO_PRICE_ID
}

/** The price a new checkout uses for a plan (either spelling of Grow); null for Free or anything unknown. */
export function checkoutPriceIdFor(planId: string | null | undefined, env: Env = process.env): string | null {
  const v = (planId ?? "").toLowerCase().trim()
  if (v === "grow" || v === "growth") return growthPriceId(env)
  if (v === "pro") return proPriceId(env)
  return null
}

/** Every price id read as Grow: the current one, the old env names, PRICE_GROWTH_MONTHLY_LEGACY's ($14, $29) and the old $29 one. */
export function growthPriceIds(env: Env = process.env): string[] {
  return [...new Set([growthPriceId(env), envPrice(env.STRIPE_GROW_PRICE_ID), envPrice(env.PRICE_GROWTH_MONTHLY), ...envList(env.PRICE_GROWTH_MONTHLY_LEGACY), LEGACY_GROWTH_PRICE_ID].filter((v): v is string => !!v))]
}

/** Every price id read as Pro: the current one, PRICE_PRO_MONTHLY (the $99 price once STRIPE_PRO_PRICE_ID is set), PRICE_PRO_MONTHLY_LEGACY and the default $99 one. */
export function proPriceIds(env: Env = process.env): string[] {
  return [...new Set([proPriceId(env), envPrice(env.STRIPE_PRO_PRICE_ID), envPrice(env.PRICE_PRO_MONTHLY), ...envList(env.PRICE_PRO_MONTHLY_LEGACY), DEFAULT_PRO_PRICE_ID].filter((v): v is string => !!v))]
}

/** The Grow prices a subscriber may still be on that are not the current one. */
export function legacyGrowthPriceIds(env: Env = process.env): string[] {
  const current = growthPriceId(env)
  return growthPriceIds(env).filter((id) => id !== current)
}

/** The Pro prices a subscriber may still be on that are not the current one. */
export function legacyProPriceIds(env: Env = process.env): string[] {
  const current = proPriceId(env)
  return proPriceIds(env).filter((id) => id !== current)
}

/** The plan a Stripe price is, or null for a price this code does not know. Never "free". Returns the STORED id ("growth"). */
export function planFromPriceId(priceId: string | null | undefined, env: Env = process.env): "growth" | "pro" | null {
  if (!priceId) return null
  if (growthPriceIds(env).includes(priceId)) return "growth"
  if (proPriceIds(env).includes(priceId)) return "pro"
  /* The live account's own ids, whatever the environment says (as before). */
  if (priceId.includes("SzBWa")) return "growth"
  if (priceId.includes("SzBXS")) return "pro"
  return null
}
