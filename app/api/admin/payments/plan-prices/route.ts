import { NextResponse } from "next/server"

import { adminFailure, requireAdmin } from "@/lib/admin/gate"
import { stripe } from "@/lib/stripe"
import { clearPlanPriceChecks, planPriceCheck, priceHealthLines, stripeKeyIsLive } from "@/lib/billing/price-guard"
import { checkoutPriceIdFor } from "@/lib/billing/stripe-prices"
import { PLAN_CONFIG } from "@/lib/billing/plan-config"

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
    const plans = await Promise.all(
      (["growth", "pro"] as const).map(async (plan) => {
        const priceId = checkoutPriceIdFor(plan)
        const source =
          plan === "growth"
            ? env.STRIPE_GROW_PRICE_ID?.trim().startsWith("price_") ? "STRIPE_GROW_PRICE_ID" : env.PRICE_GROWTH_MONTHLY?.trim().startsWith("price_") ? "PRICE_GROWTH_MONTHLY (fallback)" : "built-in legacy id (no env set)"
            : env.STRIPE_PRO_PRICE_ID?.trim().startsWith("price_") ? "STRIPE_PRO_PRICE_ID" : env.PRICE_PRO_MONTHLY?.trim().startsWith("price_") ? "PRICE_PRO_MONTHLY (fallback)" : "built-in legacy id (no env set)"
        const check = await planPriceCheck(stripe, plan, priceId)
        return {
          plan,
          name: PLAN_CONFIG[plan].name,
          priceId,
          source,
          ok: check.ok,
          expected: PLAN_CONFIG[plan].monthlyPriceMinor,
          checks: priceHealthLines(check, { requireLivemode: live }),
        }
      }),
    )
    return NextResponse.json({ keyMode: live ? "live" : "test", checkedAt: new Date().toISOString(), plans }, { headers: NO_STORE })
  } catch (e) {
    return adminFailure("plan prices", e, "The plan prices could not be checked.")
  }
}
