import "server-only"

/**
 * ===========================================================================
 *  PRICING A PHYSICAL OR MIXED CART, ON THE SERVER, FROM IDS ALONE
 * ===========================================================================
 * The browser sends product ids, variant ids and quantities. Everything
 * else is read here: each product must be published and one shop's, each
 * variant must be that product's and active, every price is the row's, the
 * stock is checked (and later held, atomically, by physical_reserve), the
 * code is the shop's own and its rules are applied, the delivery options
 * are quoted from the shop's rates for the buyer's country and the tax from
 * its own rates. The page shows these numbers; the payment is created from
 * them computed again, never from anything the page sends back.
 *
 * Digital products can share the cart: they are one each, need no
 * delivery and hold no stock. Something the buyer already owns is left out.
 */

import { selectTolerant } from "@/lib/supabase/tolerant-select"
import { salesStandings } from "@/lib/products/sales-standings"
import { MAX_PWYW_CENTS, baseFor, wholeCents, variantSoldOut, type PricedVariant } from "@/lib/checkout/pricing"
import { ownedKey, ownedLines } from "@/lib/checkout/owned"
import { couponLabel, couponStanding, findCoupon, lineDiscounts, normaliseCode, type CouponRow } from "@/lib/checkout/coupons"
import { couponMinimumError, needsCollections, productsInCollections, scopeCovers } from "@/lib/checkout/coupon-scope"
import type { Db } from "./auth"
import { defaultPackageGrams, loadLocations, loadProfiles, loadSettings, loadTaxSettings, type CommerceSettings } from "./config-server"
import { methodOf, readMethod } from "./fulfillment"
import { madeToOrder } from "./partner"
import { isPickupOptionId, pickupOptions } from "./pickup"
import { localDeliveryOptions } from "./local-delivery"
import { quoteDelivery, pickOption, unshippableMessage, type Quote } from "./rates"
import { countryName } from "@/lib/checkout/countries"
import { physicalTotals, type PhysicalTotals, type TaxSettings } from "./totals"
import { applyOffers, stackWithCode, suggestionsFor, type AppliedOffer, type Offer } from "@/lib/offers/offers"
import { loadOffers, offerLinesFor } from "@/lib/offers/offers-server"
import { orderLimits, overLimit } from "./order-limit"
import type { Address, DeliveryOption, Location, PricedLine } from "./types"
import { carrierRatesFor, liveCarrierQuotes } from "@/lib/integrations/shipping/checkout-rates-server"
import { addressFormat } from "@/lib/address/format"
import { readStoreCurrency } from "@/lib/store/selling-currency-server"
import { canSell, sellsWhenOut } from "./inventory-rules"
import { lineProperties, propertiesKey } from "./cart-link"

export const MAX_CHECKOUT_LINES = 50
export const MAX_LINE_QUANTITY = 999

export interface CheckoutItem {
  productId: string
  variantId: string | null
  quantity: number
  /** A pay what you want amount the buyer named for a digital line; held to its minimum below (baseFor). */
  customPriceCents?: number
  /**
   * The line's properties (lib/physical/cart-link lineProperties): kept on
   * the order line, never read for a price. The same option with different
   * properties is a line of its own, as Shopify keeps it.
   */
  properties?: Record<string, string>
}

export function readItems(input: unknown): CheckoutItem[] {
  if (!Array.isArray(input)) return []
  const merged = new Map<string, CheckoutItem>()
  for (const raw of input.slice(0, MAX_CHECKOUT_LINES)) {
    const r = raw as Record<string, unknown>
    if (typeof r?.productId !== "string" || !/^[0-9a-f-]{36}$/i.test(r.productId)) continue
    const variantId = typeof r.variantId === "string" && /^[0-9a-f-]{36}$/i.test(r.variantId) ? r.variantId : null
    const quantity = Math.max(1, Math.min(MAX_LINE_QUANTITY, Math.floor(Number(r.quantity) || 1)))
    const properties = lineProperties(r.properties)
    const key = `${r.productId}:${variantId ?? ""}:${propertiesKey(properties)}`
    const had = merged.get(key)
    const custom = wholeCents(r.customPriceCents, 0, MAX_PWYW_CENTS) ?? had?.customPriceCents ?? null
    merged.set(key, {
      productId: r.productId,
      variantId,
      quantity: Math.min(MAX_LINE_QUANTITY, (had?.quantity ?? 0) + quantity),
      ...(custom !== null ? { customPriceCents: custom } : {}),
      ...(properties ? { properties } : {}),
    })
  }
  return [...merged.values()]
}

export interface StockIssue {
  productId: string
  variantId: string | null
  title: string
  available: number
}

export type PricedCheckout =
  | {
      ok: true
      creatorId: string
      lines: PricedLine[]
      dropped: string[]
      /**
       * Things that ship with more than one option, put in the cart with none
       * chosen: asked for on the checkout line (choose the size there) rather
       * than dropped from the order as "Black Sleeve (choose an option)".
       * Not priced and not paid for until one is chosen.
       */
      needsOption?: { productId: string; title: string; imageUrl: string | null; quantity: number }[]
      /** Digital lines left out because the buyer owns them (lib/checkout/owned); their titles are in `dropped` too. */
      owned?: { productId: string; variantId: string | null; title: string; thumbnailUrl: string | null }[]
      stockIssues: StockIssue[]
      coupon: CouponRow | null
      couponLabel: string | null
      /** The store's upsells and bundles this cart qualifies for (lib/offers), already in the lines' discounts. */
      offers: AppliedOffer[]
      /** Checkout offers to suggest: their product isn't in the cart yet. */
      suggestions: Offer[]
      freeShipping: boolean
      settings: CommerceSettings
      tax: TaxSettings
      requiresShipping: boolean
      /** The shop's locations, for pickup. */
      locations: Location[]
      /** Stock available at a fulfilling location, as read for this cart. */
      available: (variantId: string, locationId: string) => number
    }
  | { ok: false; status: number; error: string }

const SELLABLE = new Set(["physical", "digital", "course"])

interface ProductRow {
  id: string
  title: string
  slug: string
  type: string
  status: string
  creator_id: string
  price_cents: number
  compare_at_price_cents?: number | null
  pay_what_you_want?: boolean | null
  pwyw_min_price_cents?: number | null
  thumbnail_url: string | null
  requires_shipping?: boolean | null
  weight_grams?: number | null
  taxable?: boolean | null
  track_inventory?: boolean | null
  continue_selling?: boolean | null
  fulfillment_location_id?: string | null
  fulfillment_method?: string | null
  shipping_profile_id?: string | null
  tags?: string[] | null
  vendor?: string | null
  created_at?: string
  category?: string | null
}

const PRODUCT_COLUMNS =
  "id, title, slug, type, status, creator_id, price_cents, compare_at_price_cents:compare_at_cents, pay_what_you_want, pwyw_min_price_cents, thumbnail_url, requires_shipping, weight_grams, taxable, track_inventory, continue_selling, fulfillment_location_id, fulfillment_method, shipping_profile_id, tags, vendor, created_at, category"
const OPTIONAL_PRODUCT_COLUMNS = PRODUCT_COLUMNS.split(",").map((c) => c.trim()).slice(7)
const VARIANT_COLUMNS =
  "id, product_id, name, price_cents, sku, weight_grams, image_url, track_inventory, inventory_policy, requires_shipping, taxable, active, fulfillment_location_id, fulfillment_method, pay_what_you_want, pwyw_min_price_cents"
const OPTIONAL_VARIANT_COLUMNS = VARIANT_COLUMNS.split(",").map((c) => c.trim()).slice(4)

export async function priceCheckout(
  db: Db,
  /* `buyerEmail` is the address typed (a code's per customer limit); `ownerEmail` one the buyer proved, whose orders count as owned (lib/checkout/owned). */
  req: { items: CheckoutItem[]; couponCode?: unknown; buyerId?: string | null; buyerEmail?: string | null; ownerEmail?: string | null; shopId?: string | null },
): Promise<PricedCheckout> {
  if (req.items.length === 0) return { ok: false, status: 400, error: "Your cart is empty." }
  const productIds = [...new Set(req.items.map((i) => i.productId))]
  /* Every column past the first seven has a default below, so one a database
     has not added yet is left out of the read rather than refusing the cart
     (lib/supabase/tolerant-select). */
  const { data: products, error } = await selectTolerant(
    "checkout products",
    PRODUCT_COLUMNS,
    OPTIONAL_PRODUCT_COLUMNS,
    (columns) => db.from("products").select(columns).in("id", productIds).eq("status", "published"),
  )
  if (error) {
    const missing = error.code === "42703" || error.code === "PGRST204"
    console.error("[checkout] products read failed:", error.code, missing ? error.message : "")
    return { ok: false, status: missing ? 503 : 500, error: missing ? "This shop is not ready to sell physical products yet." : "Could not read the cart." }
  }
  const rows = (products ?? []) as ProductRow[]
  if (rows.length === 0) return { ok: false, status: 400, error: "Nothing in the cart is on sale any more." }
  const creatorIds = [...new Set(rows.map((p) => p.creator_id))]
  if (creatorIds.length !== 1 || (req.shopId && creatorIds[0] !== req.shopId)) return { ok: false, status: 400, error: "A cart can only hold one shop's products." }
  const creatorId = creatorIds[0]
  const byId = new Map(rows.map((p) => [p.id, p]))

  /* The variants of the physical products asked for, all of them: a line with no variant chosen takes the only one. */
  const physicalIds = rows.filter((p) => p.type === "physical").map((p) => p.id)
  const variantsByProduct = new Map<string, Record<string, any>[]>()
  if (physicalIds.length) {
    const { data: vs } = await selectTolerant(
      "checkout variants",
      VARIANT_COLUMNS,
      OPTIONAL_VARIANT_COLUMNS,
      (columns) => db.from("product_variants").select(columns).in("product_id", physicalIds),
    )
    for (const v of (vs ?? []) as Record<string, any>[]) {
      const list = variantsByProduct.get(v.product_id) ?? []
      list.push(v)
      variantsByProduct.set(v.product_id, list)
    }
  }
  const digitalProductIds = rows.filter(p=>p.type!=="physical").map(p=>p.id)
  const digitalVariants=new Map<string,Record<string,any>>()
  const digitalByProduct=new Map<string,Record<string,any>[]>()
  const hasDigitalVariants=new Set<string>()
  if(digitalProductIds.length){
    let result:any
    for(const columns of ["id, product_id, name, price_cents, pay_what_you_want, pwyw_min_price_cents, max_purchases, active","id, product_id, name, price_cents, pay_what_you_want, pwyw_min_price_cents, max_purchases"]){
      result=await db.from("product_variants").select(columns).in("product_id",digitalProductIds)
      if(!result.error||!["42703","PGRST204"].includes(result.error.code))break
    }
    if(result.error)return {ok:false,status:503,error:"Options could not be read. Try again."}
    for(const v of result.data??[]){
      hasDigitalVariants.add(v.product_id)
      if(v.active===false||/^Archived /.test(v.name??""))continue
      digitalVariants.set(v.id,v)
      const list=digitalByProduct.get(v.product_id)||[];list.push(v);digitalByProduct.set(v.product_id,list)
    }
  }
  req={...req,items:req.items.map(i=>({...i}))}
  for(const item of req.items){
    if(byId.get(item.productId)?.type==="physical"||item.variantId)continue
    const options=digitalByProduct.get(item.productId)||[]
    if(options.length>1)return {ok:false,status:400,error:"Choose an option for each product."}
    if(options.length===1)item.variantId=options[0].id
    else if(hasDigitalVariants.has(item.productId))return {ok:false,status:400,error:"A product option is no longer available."}
  }
  /* What the buyer already owns, per option; a physical product never is (lib/checkout/owned). */
  const owned = await ownedLines(
    db,
    { userId: req.buyerId ?? null, provenEmail: req.ownerEmail ?? null },
    req.items.map((i) => ({ productId: i.productId, variantId: i.variantId ?? null, type: byId.get(i.productId)?.type ?? "physical" })),
  )
  const ownedList: { productId: string; variantId: string | null; title: string; thumbnailUrl: string | null }[] = []


  /* A download with a sales limit whose copies have all been sold is left out and named (lib/checkout/sales-limit). The checkout's hold decides the last copies. */
  const digitalIds = rows.filter((p) => p.type !== "physical").map((p) => p.id)
  const salesStanding = digitalIds.length ? await salesStandings(db as Parameters<typeof salesStandings>[0], digitalIds) : new Map()

  const [settings, locations] = await Promise.all([loadSettings(db, creatorId), loadLocations(db, creatorId)])
  const fulfilling = locations.filter((l) => l.active && l.fulfillsOrders).map((l) => l.id)
  const defaultLocation = settings.defaultLocationId && fulfilling.includes(settings.defaultLocationId) ? settings.defaultLocationId : (fulfilling[0] ?? null)

  /* Stock of the variants in play, at the locations that fulfil. */
  const physicalVariantIds = [...variantsByProduct.values()].flat().map((v) => v.id as string)
  const levelOf = new Map<string, number>()
  if (physicalVariantIds.length && fulfilling.length) {
    const { data: lv } = await db.from("inventory_levels").select("variant_id, location_id, available").in("variant_id", physicalVariantIds).in("location_id", fulfilling)
    for (const l of (lv ?? []) as { variant_id: string; location_id: string; available: number }[]) levelOf.set(`${l.variant_id}:${l.location_id}`, l.available)
  }

  const lines: PricedLine[] = []
  const dropped: string[] = []
  const needsOption: { productId: string; title: string; imageUrl: string | null; quantity: number }[] = []
  const stockIssues: StockIssue[] = []
  for (const item of req.items) {
    const p = byId.get(item.productId)
    if (!p) {
      dropped.push("A product that is no longer on sale")
      continue
    }
    if (!SELLABLE.has(p.type)) {
      dropped.push(p.title)
      continue
    }
    if (p.type !== "physical") {
      /* A download is one of it, whatever properties two lines of it carry: the second is the same purchase, never charged again. */
      if (lines.some((l) => l.type !== "physical" && l.productId === p.id && (l.variantId ?? null) === (item.variantId ?? null))) continue
      if (owned.has(ownedKey(p.id, item.variantId ?? null))) {
        dropped.push(p.title)
        ownedList.push({ productId: p.id, variantId: item.variantId ?? null, title: p.title, thumbnailUrl: p.thumbnail_url ?? null })
        continue
      }
      const standing = salesStanding.get(p.id)
      if (standing && standing.sold >= standing.limit) {
        dropped.push(p.title)
        continue
      }
      const v = item.variantId ? digitalVariants.get(item.variantId) : null
      if (item.variantId && (!v || v.product_id !== p.id || await variantSoldOut(db,v as PricedVariant))) {
        dropped.push(p.title)
        continue
      }
      /* Pay what you want is the amount the buyer named in the cart, held to
         the product's (or the option's) minimum and the ceiling, as the
         basket checkout holds it; none named is the minimum. Under it is
         refused with the reason, never charged at a price nobody chose. */
      const priced = baseFor(v ?? p, item.customPriceCents)
      if (priced.ok === false) return { ok: false, status: 400, error: `${p.title}: ${priced.error}` }
      const unit = priced.cents
      /* $0 is a price (a free download beside what ships); only an amount that can't be read is left out. */
      if (!Number.isFinite(unit) || unit < 0) {
        dropped.push(p.title)
        continue
      }
      lines.push({
        productId: p.id,
        variantId: v?.id ?? null,
        title: p.title,
        variantName: v?.name ?? null,
        sku: null,
        imageUrl: p.thumbnail_url,
        type: p.type,
        quantity: 1,
        unitCents: unit,
        discountCents: 0,
        requiresShipping: false,
        taxable: p.taxable !== false,
        weightGrams: 0,
        locationId: null,
        trackInventory: false,
        inventoryPolicy: "continue",
        shippingProfileId: null,
        fulfillmentMethod: null,
        ...(item.properties ? { properties: item.properties } : {}),
      })
      continue
    }

    const variants = (variantsByProduct.get(p.id) ?? []).filter((v) => v.active !== false)
    const v = item.variantId ? variants.find((x) => x.id === item.variantId) : variants.length === 1 ? variants[0] : null
    if (!v) {
      if (!item.variantId && variants.length > 1) needsOption.push({ productId: p.id, title: p.title, imageUrl: p.thumbnail_url ?? null, quantity: item.quantity })
      else dropped.push(item.variantId ? `${p.title} (that option is no longer sold)` : p.title)
      continue
    }
    /* A thing that ships may sell at $0 (a free sample, a gift with an order); a price that can't be read is not on sale. */
    const raw = Number(v.price_cents ?? p.price_cents)
    if (!Number.isFinite(raw) || raw < 0) {
      dropped.push(p.title)
      continue
    }
    const unit = Math.round(raw)
    const policy: "deny" | "continue" = sellsWhenOut(v.inventory_policy, p.continue_selling) ? "continue" : "deny"
    /* Where it ships from: its own location, else the one with enough available, else the default. */
    const own = v.fulfillment_location_id ?? p.fulfillment_location_id ?? null
    /* Printed when it sells at a location that holds no stock (Printful, Printify): never short for lack of stock there (./partner.ts). */
    const printed = madeToOrder(methodOf(readMethod(v.fulfillment_method), readMethod(p.fulfillment_method)), locations.find((l) => l.id === own))
    const tracked = printed ? false : (v.track_inventory ?? p.track_inventory ?? true)
    let locationId: string | null = own && fulfilling.includes(own) ? own : null
    if (!locationId) {
      locationId = fulfilling.find((l) => (levelOf.get(`${v.id}:${l}`) ?? 0) >= item.quantity) ?? defaultLocation
    }
    if (tracked && !locationId) {
      stockIssues.push({ productId: p.id, variantId: v.id, title: p.title, available: 0 })
      continue
    }
    const available = locationId ? (levelOf.get(`${v.id}:${locationId}`) ?? 0) : 0
    /* Two lines of one option (different properties) draw on the same stock: counted together. */
    const before = lines.filter((l) => l.variantId === v.id && l.locationId === locationId).reduce((n, l) => n + l.quantity, 0)
    if (!canSell({ tracked, keepSelling: policy === "continue", available, quantity: before + item.quantity })) {
      stockIssues.push({ productId: p.id, variantId: v.id, title: v.name && v.name !== "Default" ? `${p.title}, ${v.name}` : p.title, available: Math.max(0, available) })
      continue
    }
    lines.push({
      productId: p.id,
      variantId: v.id,
      title: p.title,
      variantName: v.name && v.name !== "Default" ? v.name : null,
      sku: v.sku ?? null,
      imageUrl: v.image_url ?? p.thumbnail_url,
      type: "physical",
      quantity: item.quantity,
      unitCents: unit,
      discountCents: 0,
      /* A THING THAT SHIPS IS NEVER PAID FOR WITHOUT WHERE TO. Whatever the row says (a row written while the column defaulted to false sold with no address): a physical line is shipped or picked up, and a hand over in person is local pickup. */
      requiresShipping: true,
      taxable: v.taxable ?? p.taxable ?? true,
      weightGrams: Math.max(0, Number(v.weight_grams ?? p.weight_grams ?? 0)),
      locationId,
      trackInventory: tracked,
      inventoryPolicy: policy,
      shippingProfileId: p.shipping_profile_id ?? null,
      fulfillmentMethod: methodOf(readMethod(v.fulfillment_method), readMethod(p.fulfillment_method)),
      ...(item.properties ? { properties: item.properties } : {}),
    })
  }

  /* Limit sales (./order-limit.ts): a product's variants together, never more than the seller allows in one order. */
  if (physicalIds.length) {
    const tooMany = overLimit(lines.filter((l) => l.type === "physical"), await orderLimits(db, physicalIds))
    if (tooMany) return { ok: false, status: 400, error: tooMany }
  }

  const tax = await loadTaxSettings(db, creatorId, settings)
  const available = (variantId: string, locationId: string) => levelOf.get(`${variantId}:${locationId}`) ?? 0
  /*
    Upsells and bundles (lib/offers): the store's own, applied to the lines this function just priced from the database, before any code.
    A line's discountCents is then the offers' part, and a code adds its own on what's left.
  */
  const { offers } = await loadOffers(db, creatorId, { activeOnly: true })
  const now = new Date()
  /* A pay what you want amount counts toward a set but is never discounted (lib/offers); a product's trigger collections are read only when an offer names some. */
  const pwyw = (l: PricedLine) => l.type !== "physical" && !!((l.variantId ? digitalVariants.get(l.variantId) : null) ?? byId.get(l.productId))?.pay_what_you_want
  const offerLines = await offerLinesFor(db, creatorId, offers, lines.map((l) => ({ productId: l.productId, unitCents: l.unitCents, quantity: l.quantity, payWhatYouWant: pwyw(l) })))
  const fromOffers = applyOffers(offerLines, offers, { now })
  /* Each line's discount, and which offers make it up, by name: the summary's saving lines and the order's record agree. */
  const keepOffers = (per: NonNullable<PricedLine["offers"]>[]) => {
    per.forEach((list, i) => {
      if (list.length) lines[i].offers = list
      else delete lines[i].offers
    })
  }
  fromOffers.discounts.forEach((d, i) => (lines[i].discountCents = d))
  keepOffers(fromOffers.lineOffers)
  const base = { ok: true as const, creatorId, lines, dropped, needsOption, owned: ownedList, stockIssues, settings, tax, requiresShipping: lines.some((l) => l.requiresShipping), locations, available, offers: fromOffers.applied, suggestions: suggestionsFor(offerLines, offers, { placement: "checkout", now }) }

  const typed = typeof req.couponCode === "string" && req.couponCode.trim() ? req.couponCode : null
  if (!typed || lines.length === 0) return { ...base, coupon: null, couponLabel: null, freeShipping: fromOffers.freeShipping }
  const code = normaliseCode(typed)
  if (!code) return { ok: false, status: 400, error: "That code is not valid." }
  const coupon = (await findCoupon(db, creatorId, code)) as (CouponRow & { free_shipping?: boolean; physical_only?: boolean; per_customer_limit?: number | null; collection_ids?: string[] | null }) | null
  const standing = couponStanding(coupon)
  if (standing.ok === false) return { ok: false, status: 400, error: standing.error }
  const c = standing.coupon as typeof coupon & CouponRow

  /* Which lines the code covers: its products, its collections, physical only. The one rule the download checkout and the basket use too (lib/checkout/coupon-scope). */
  const inCollections = needsCollections(c)
    ? await productsInCollections(db, creatorId, c.collection_ids as string[], rows.map((p) => ({ id: p.id, title: p.title, type: p.type, tags: p.tags ?? [], vendor: p.vendor ?? null, priceCents: p.price_cents, compareAtCents: p.compare_at_price_cents ?? null, inventory: null, weightGrams: p.weight_grams ?? null, createdAt: p.created_at, category: p.category ?? null })))
    : null
  const applies = lines.map((l) => scopeCovers(c, { id: l.productId, type: l.type }, inCollections))
  if (!applies.some(Boolean)) return { ok: false, status: 400, error: "That code does not apply to anything in your cart." }
  /* Round 41: the minimum is checked on what the covered lines cost after the offers, before the code, as the basket checks it (lib/checkout/coupon-scope couponMinimumError), inside the code's turn below. */
  const minimumCurrency = c.min_purchase_cents ? (await readStoreCurrency(db, creatorId)).currency : undefined
  if (c.per_customer_limit && c.per_customer_limit > 0 && req.buyerEmail) {
    const { count } = await db
      .from("commerce_checkouts")
      .select("id", { count: "exact", head: true })
      .eq("creator_id", creatorId)
      .eq("coupon_id", c.id)
      /* Partly refunded is still an order that used the code: counting "paid" alone let the same buyer use a once-per-customer code again after any refund. */
      .in("status", ["paid", "partially_refunded"])
      .eq("buyer_email", req.buyerEmail.toLowerCase().trim())
    if ((count ?? 0) >= c.per_customer_limit) return { ok: false, status: 400, error: "You have already used this code." }
  }
  /*
    The code on what each line costs after its offers, so a code and a bundle together never take a line below zero.
    An offer that doesn't combine with codes: the buyer gets whichever saves more, and a code that loses says why (lib/offers stackWithCode).
  */
  const stacked = stackWithCode(offerLines, offers, (remaining) => {
    const short = couponMinimumError(c, remaining, applies, minimumCurrency)
    if (short) return { error: short }
    return { discounts: Number(c.discount_value) > 0 ? lineDiscounts(c, remaining, applies) : remaining.map(() => 0) }
  }, { now })
  if (stacked.error) return { ok: false, status: 400, error: stacked.error }
  const discounts = stacked.codeDiscounts
  lines.forEach((l, i) => (l.discountCents = Math.min(l.unitCents * l.quantity, stacked.discounts[i] + discounts[i])))
  keepOffers(stacked.lineOffers)
  const freeShipping = c.free_shipping === true
  if (!freeShipping && discounts.every((d) => d <= 0)) return { ok: false, status: 400, error: "That code takes nothing off this order." }
  const label = [Number(c.discount_value) > 0 ? couponLabel(c, (await readStoreCurrency(db, creatorId)).currency) : null, freeShipping ? "free shipping" : null].filter(Boolean).join(" and ")
  return { ...base, offers: stacked.applied, coupon: c, couponLabel: label, freeShipping: freeShipping || stacked.freeShipping }
}

export interface CheckoutQuote {
  /** Shipping to the address: its options, or why there are none. */
  quote: Quote
  /** Local pickup points that can hand over this whole cart. */
  pickups: DeliveryOption[]
  option: DeliveryOption | null
  totals: PhysicalTotals
  /** The lines as they will be held: a pickup takes the stock from the pickup location. */
  lines: PricedLine[]
  /** The country the tax was worked out for (the delivery address, or the pickup point), kept on the order. */
  taxCountry?: string | null
}

/**
 * Delivery for the address and the totals with the chosen option (or the
 * cheapest shipping rate). A pickup option needs no address: tax is then
 * worked out for the pickup location, and the shipped lines' stock is held
 * there. Local delivery (./local-delivery.ts) joins the shipping options when
 * the address's postal code is one a location delivers to, and holds the
 * stock at that location. When something can't ship to the address, the
 * buyer is told which item, by name.
 */
export async function quoteCheckout(
  db: Db,
  priced: Extract<PricedCheckout, { ok: true }>,
  address: (Pick<Address, "country" | "region"> & { postalCode?: string | null; city?: string | null; line1?: string | null }) | null,
  optionId?: unknown,
  /** Paying on delivery: its fee (Settings › Checkout), in the total the buyer is shown and the order keeps. */
  pay: { codFeeCents?: number } = {},
): Promise<CheckoutQuote> {
  let quote: Quote = { ok: true, required: false, options: [] }
  let pickups: DeliveryOption[] = []
  if (priced.requiresShipping) {
    pickups = pickupOptions(priced.locations, priced.lines, priced.available)
    if (!address?.country) {
      quote = { ok: true, required: true, options: [] }
    } else {
      const [profiles, packageGrams, store] = await Promise.all([loadProfiles(db, priced.creatorId), defaultPackageGrams(db, priced.creatorId), readStoreCurrency(db, priced.creatorId)])
      /* Carrier calculated rates: priced live by Shippo or EasyPost, in a few seconds or left out (lib/integrations/shipping/checkout-rates-server.ts). */
      const carrierQuotes = await liveCarrierQuotes(db, {
        creatorId: priced.creatorId,
        profiles,
        /* The city and street too when the buyer has typed them: most European carriers price nothing without a city. */
        destination: { country: address.country, region: address.region ?? null, postalCode: address.postalCode ?? null, city: address.city ?? null, line1: address.line1 ?? null },
        grams: priced.lines.filter((l) => l.requiresShipping).reduce((n, l) => n + Math.max(0, l.weightGrams) * l.quantity, 0),
        /* Carriers price in the store's own currency, as its rates and the charge are. */
        currency: store.currency.toLowerCase(),
      }).catch(() => undefined)
      quote = quoteDelivery(
        profiles,
        priced.lines.map((l) => ({
          shippingProfileId: l.shippingProfileId,
          quantity: l.quantity,
          lineCents: l.unitCents * l.quantity - l.discountCents,
          weightGrams: l.weightGrams,
          requiresShipping: l.requiresShipping,
        })),
        { country: address.country, region: address.region ?? null },
        carrierQuotes,
        { packageGrams },
      )
      const shipsCents = priced.lines.filter((l) => l.requiresShipping).reduce((n, l) => n + Math.max(0, l.unitCents * l.quantity - l.discountCents), 0)
      const locals = localDeliveryOptions(priced.locations, priced.lines, priced.available, { country: address.country, postalCode: address.postalCode ?? null }, shipsCents)
      if (locals.length) quote = quote.ok && quote.required ? { ...quote, options: [...quote.options, ...locals] } : { ok: true, required: true, options: locals }
      else if (quote.ok === false && !quote.needsRegion && carrierRatesFor(profiles, { country: address.country, region: address.region ?? null }).length > 0 && ((!address.postalCode && addressFormat(address.country).postal.required) || !address.city)) {
        /*
          A zone priced by the carrier (Shippo, EasyPost) can't be priced
          before the postal code and the city are typed. Round 37: that used
          to read "Shipping isn't available to United States" while the buyer
          was still on the street line, and some left. It asks for the rest.
        */
        quote = { ...quote, error: "Enter your address to see shipping.", needsAddress: true }
      } else if (quote.ok === false && !quote.needsRegion) {
        /* Which items can't come, by name: the product's own profile, or the general one it falls back to. */
        const fallback = profiles.find((p) => p.isDefault) ?? profiles[0] ?? null
        const stuck = new Set(quote.unshippableProfileIds)
        const titles = priced.lines
          .filter((l) => l.requiresShipping && (stuck.has(l.shippingProfileId ?? "") || (!profiles.some((p) => p.id === l.shippingProfileId) && !!fallback && stuck.has(fallback.id))))
          .map((l) => l.title)
        const noRatesAtAll = profiles.every((p) => p.zones.every((z) => z.rates.every((r) => !r.active)))
        quote = { ...quote, error: unshippableMessage(titles.length ? titles : priced.lines.filter((l) => l.requiresShipping).map((l) => l.title), countryName(address.country) || null, { pickup: pickups.length > 0, noRatesAtAll }) }
      }
    }
  }
  const pickup = isPickupOptionId(optionId) ? (pickups.find((o) => o.id === optionId) ?? null) : null
  const option = pickup ?? (quote.ok && quote.required ? (pickOption(quote, optionId) ?? quote.options[0] ?? null) : null)
  /* Where the stock is handed over from: the pickup point, or the location that delivers it locally. */
  const handOverId = pickup ? (pickup.pickup?.locationId ?? null) : option?.kind === "local" ? (option.local?.locationId ?? null) : null
  const handOver = handOverId ? priced.locations.find((l) => l.id === handOverId) ?? null : null
  const lines = handOver
    ? priced.lines.map((l) => (l.type === "physical" && l.requiresShipping ? { ...l, locationId: handOver.id } : l))
    : priced.lines
  const taxPlace = pickup && handOver ? { country: handOver.country, region: handOver.region } : { country: address?.country ?? null, region: address?.region ?? null }
  const totals = physicalTotals(
    lines.map((l) => ({ productId: l.productId, unitCents: l.unitCents, quantity: l.quantity, discountCents: l.discountCents, taxable: l.taxable, digital: l.type !== "physical" })),
    { shippingCents: option?.priceCents ?? 0, freeShipping: priced.freeShipping, tax: priced.tax, country: taxPlace.country ?? null, region: taxPlace.region ?? null, codFeeCents: pay.codFeeCents ?? 0 },
  )
  /* The country the tax was worked out for, kept on the order so Settings › Taxes counts it by country (lib/tax/report-model). */
  return { quote, pickups, option, totals, lines, taxCountry: (taxPlace.country ?? null) as string | null }
}
