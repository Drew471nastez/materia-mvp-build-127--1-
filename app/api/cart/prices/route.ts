import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isUuid } from "@/lib/physical/auth"
import { readStoreCurrency } from "@/lib/store/selling-currency-read"
import { MAX_LINES, type LinePrice } from "@/lib/website-builder/cart"
import { LIMITS, addressSubject, rateLimit } from "@/lib/api/rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * ===========================================================================
 *  A SAVED CART, PRICED AGAIN
 * ===========================================================================
 * POST { shopId, items: [{ productId, variantId }] } answers each line's
 * price now and the store's currency (lib/website-builder/cart repricedLines).
 *
 * A website's cart is kept in the visitor's browser with the prices it was
 * filled at. After the store converts its currency those numbers are in the
 * old one; the cart asks here once rather than show them with the new
 * currency's mark. It asks once each visit too (cartRepriceDue, round 87),
 * so a cart kept from last week says today's prices. Published products of that store only, the same prices
 * every product page shows, so nothing here is private. Checkout prices the
 * order again from the database whatever this said.
 */
export async function POST(request: Request) {
  type Body = { shopId?: unknown; items?: unknown }
  const body: Body | null = await request.json().then((b: unknown) => (b && typeof b === "object" ? (b as Body) : null), () => null)
  const shopId = body?.shopId
  if (!isUuid(shopId)) return NextResponse.json({ error: "Bad request." }, { status: 400 })
  /* Asked once per visit with a saved cart, and after a currency change; a loop asking for every price of a store is not that (lib/api/rate-limit cartPrices, counted in memory first). */
  const limited = await rateLimit({ bucket: "cart-prices", subjects: [addressSubject(request)], windows: LIMITS.cartPrices, memoryFirst: true, message: "Prices could not be checked just now. Try again in a moment." })
  if (limited) return limited
  const asked: unknown = body?.items
  const items = (Array.isArray(asked) ? (asked as unknown[]) : [])
    .slice(0, MAX_LINES)
    .map((i) => i as { productId?: unknown; variantId?: unknown })
    .filter((i) => isUuid(i.productId))
    .map((i) => ({ productId: i.productId as string, variantId: isUuid(i.variantId) ? (i.variantId as string) : null }))

  const db = createAdminClient()
  const productIds = [...new Set(items.map((i) => i.productId))]
  const [store, products, variants] = await Promise.all([
    readStoreCurrency(db, shopId as string),
    productIds.length
      ? db.from("products").select("id, price_cents, pay_what_you_want, pwyw_min_price_cents").in("id", productIds).eq("creator_id", shopId).eq("status", "published")
      : Promise.resolve({ data: [] }),
    /* Every option of the products asked about: a line that named none is charged its product's only option when it has one (lib/checkout/pricing priceCart, round 85). */
    productIds.length ? db.from("product_variants").select("id, product_id, name, price_cents, pay_what_you_want, pwyw_min_price_cents, active").in("product_id", productIds) : Promise.resolve({ data: [] }),
  ])
  type Priced = { price_cents: number | null; pay_what_you_want?: boolean | null; pwyw_min_price_cents?: number | null }
  const byProduct = new Map(((products.data ?? []) as ({ id: string } & Priced)[]).map((p) => [p.id, p]))
  const byVariant = new Map(((variants.data ?? []) as ({ id: string; product_id: string; name?: string | null; active?: boolean | null } & Priced)[]).map((v) => [v.id, v]))
  /*
    The price checkout charges a line that named no amount (lib/checkout/pricing
    baseFor, on the option when there is one, else the product): pay what you
    want is its minimum, never `price_cents`, which the editor leaves at 0. An
    option's own pay what you want was read as its `price_cents`, so after a
    currency change the cart showed it free and checkout charged the minimum.
  */
  const shown = (o: Priced) => Math.max(0, Math.round(Number(o.pay_what_you_want ? o.pwyw_min_price_cents : o.price_cents) || 0))

  const lines: LinePrice[] = items.map(({ productId, variantId }) => {
    const p = byProduct.get(productId)
    if (!p) return { productId, variantId, priceCents: null }
    if (variantId) {
      const v = byVariant.get(variantId)
      /* Gone as checkout reads it: switched off, or archived by name (lib/checkout/pricing priceCart). */
      if (!v || v.product_id !== productId || v.active === false || /^Archived /.test(v.name ?? "")) return { productId, variantId, priceCents: null }
      return { productId, variantId, priceCents: shown(v) }
    }
    /* No option named: the product's only offered option, as checkout picks it; more than one and checkout asks which, so the product's own price stands. */
    const stored = ((variants.data ?? []) as ({ product_id: string; active?: boolean | null; name?: string | null } & Priced)[]).filter((v) => v.product_id === productId)
    const offered = stored.filter((v) => v.active !== false && !/^Archived /.test(v.name ?? ""))
    /* Every option switched off: checkout refuses the line, so it is gone here too. */
    if (stored.length > 0 && offered.length === 0) return { productId, variantId, priceCents: null }
    return { productId, variantId, priceCents: shown(offered.length === 1 ? offered[0] : p) }
  })
  return NextResponse.json({ currency: store.currency, lines }, { headers: { "Cache-Control": "no-store" } })
}
