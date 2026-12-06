import { NextResponse } from "next/server"
import { PLAN_CURRENCY_COOKIE, PLAN_CURRENCY_COOKIE_MAX_AGE, parsePlanCurrency, planPricing } from "@/lib/billing/currency"
import { requestPlanPricing } from "@/lib/billing/currency-server"

/**
 * GET  /api/billing/currency[?currency=eur]
 *   The plan prices for this visitor: the currency picked for them
 *   (lib/billing/currency resolvePlanCurrency: their choice, their country,
 *   their browser's language, else USD), why, and each plan's monthly amount.
 *   No Stripe call: the amounts are the plan table's.
 *
 * POST /api/billing/currency  { "currency": "gbp" }
 *   Remembers a visitor's choice (one of usd, eur, gbp; anything else is a
 *   400) in a cookie the checkout and the pricing pages read.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("currency")
  const pricing = await requestPlanPricing(requested)
  return NextResponse.json(pricing, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie, Accept-Language" } })
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { currency?: unknown } | null
  const currency = parsePlanCurrency(body?.currency)
  if (!currency) return NextResponse.json({ error: "Choose USD, EUR or GBP.", code: "unsupported_currency" }, { status: 400 })
  const res = NextResponse.json({ ...planPricing(currency), source: "request" })
  res.cookies.set(PLAN_CURRENCY_COOKIE, currency, { path: "/", maxAge: PLAN_CURRENCY_COOKIE_MAX_AGE, sameSite: "lax", secure: process.env.NODE_ENV === "production", httpOnly: false })
  return res
}
