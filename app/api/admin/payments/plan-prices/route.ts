import { NextResponse } from "next/server"

import { adminFailure, requireAdmin } from "@/lib/admin/gate"
import { stripe } from "@/lib/stripe"
import { clearPlanPriceChecks, planPriceCheck, priceHealthLines, stripeKeyIsLive } from "@/lib/billing/price-guard"
import { namedPlanPriceId, PLAN_PRICE_LOOKUP_KEYS } from "@/lib/billing/stripe-prices"
import { planPriceIdFor } from "@/lib/billing/plan-price-ensure"
import { PLAN_CONFIG, pricesOn, yearlyOn, type BillingInterval } from "@/lib/billing/plan-config"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

/**
 * GET /api/admin/payments/plan-prices[?fresh=1]
 *
 * Read only: whether the Grow and Pro Stripe prices are what every screen
 * shows (lib/billing/price-guard planPriceCheck: active, live mode on a live
 * key, monthly, per unit, USD / EUR / GBP options at exactly the configured
 * amounts), one pass or fail line per check. Which environment variable named
 * the price is said by name only; no key, secret or env value is returned.
 * The answer is the guard's own (cached 10 minutes); `fresh=1` asks Stripe now.
 */
export async function GET(req: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  try {
    if (new URL(req.url).searchParams.get("fresh") === "1") clearPlanPriceChecks()
    const live = stripeKeyIsLive()
    const env = process.env
    /* The owner, 2026-12: the new 19 / 99 prices once named, and the yearly ones while yearly is sold. */
    const rows: { plan: "growth" | "pro"; interval: BillingInterval }[] = [
      { plan: "growth", interval: "month" },
      { plan: "pro", interval: "month" },
      ...(yearlyOn() ? ([{ plan: "growth", interval: "year" }, { plan: "pro", interval: "year" }] as const) : []),
    ]
    const named = (v: string | undefined) => !!v?.trim().startsWith("price_")
    const plans = await Promise.all(
      rows.map(async ({ plan, interval }) => {
        /* The id checkout uses: named in Vercel, else found (or made once) in Stripe by its lookup key (lib/billing/plan-price-ensure). */
        const priceId = await planPriceIdFor(stripe as never, plan, interval)
        const source = pricesOn() && !namedPlanPriceId(plan, interval, env)
          ? `Stripe lookup key ${PLAN_PRICE_LOOKUP_KEYS[plan][interval]}`
          : interval === "year"
            ? plan === "growth" ? "STRIPE_GROW_YEARLY_PRICE_ID" : "STRIPE_PRO_YEARLY_PRICE_ID"
            : plan === "growth"
              ? pricesOn() && named(env.STRIPE_GROW_MONTHLY_PRICE_ID) ? "STRIPE_GROW_MONTHLY_PRICE_ID" : named(env.STRIPE_GROW_PRICE_ID) ? "STRIPE_GROW_PRICE_ID" : named(env.PRICE_GROWTH_MONTHLY) ? "PRICE_GROWTH_MONTHLY (fallback)" : "built-in legacy id (no env set)"
              : pricesOn() && named(env.STRIPE_PRO_MONTHLY_PRICE_ID) ? "STRIPE_PRO_MONTHLY_PRICE_ID" : named(env.STRIPE_PRO_PRICE_ID) ? "STRIPE_PRO_PRICE_ID" : named(env.PRICE_PRO_MONTHLY) ? "PRICE_PRO_MONTHLY (fallback)" : "built-in legacy id (no env set)"
        const check = await planPriceCheck(stripe, plan, priceId, interval)
        return {
          plan,
          interval,
          name: PLAN_CONFIG[plan].name,
          priceId,
          source,
          ok: check.ok,
          expected: interval === "year" ? PLAN_CONFIG[plan].yearlyPriceMinor : PLAN_CONFIG[plan].monthlyPriceMinor,
          checks: priceHealthLines(check, { requireLivemode: live }),
        }
      }),
    )
    return NextResponse.json({ keyMode: live ? "live" : "test", checkedAt: new Date().toISOString(), plans }, { headers: NO_STORE })
  } catch (e) {
    return adminFailure("plan prices", e, "The plan prices could not be checked.")
  }
}
