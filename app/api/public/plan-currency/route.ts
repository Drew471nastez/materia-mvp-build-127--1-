/**
 * THE CURRENCY /pricing SHOWS FIRST (wave 19). The pricing page is built
 * once and served from the CDN, so it cannot read the visitor's country
 * itself; it asks here once, after it has painted (in US dollars). This
 * reads only Vercel's `x-vercel-ip-country` header (EU -> EUR, GB -> GBP,
 * else USD, lib/billing/display-currency) and answers with the currency
 * code: no session, no database, no Stripe, nothing stored.
 *
 * The answer is private to the visitor (it depends on where they are), so
 * it is never cached by a shared cache; the browser may keep it an hour.
 */
import { NextResponse, type NextRequest } from "next/server"
import { COUNTRY_HEADER, currencyForCountry } from "@/lib/billing/display-currency"

export const dynamic = "force-dynamic"

export function GET(request: NextRequest) {
  const currency = currencyForCountry(request.headers.get(COUNTRY_HEADER))
  return NextResponse.json({ currency }, { headers: { "Cache-Control": "private, max-age=3600", Vary: COUNTRY_HEADER } })
}
