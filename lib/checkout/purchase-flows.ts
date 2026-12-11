/**
 * ONE BASKET, ONE PURCHASE TO THE CREATOR'S AUTOMATIONS.
 *
 * What both checkouts that take a basket hand lib/email triggerEmailFlows
 * once its orders are written: the cart checkout
 * (lib/checkout/fulfil-cart-session.ts) and the physical one
 * (lib/physical/checkout-server.ts, any cart with a thing that ships, and
 * cash on delivery). The physical one never called it, so a purchase there
 * started no "After purchase" or "First purchase" flow (round 90).
 *
 * One thank you for the basket, not one per product, keyed by its first
 * order, so a retry or the webhook and the buyer's return together enter
 * nothing twice (the engine's entry is unique per order).
 */
import type { TriggerEmailFlowParams } from "@/lib/email"
import type { ContactSource } from "@/lib/contacts/contact-source"

export interface BasketFlowInput {
  creatorId: string
  buyerEmail: string | null | undefined
  firstName: string | null | undefined
  /** Every product in the basket, in its order. */
  productIds: string[]
  /** Each line's product name, where it has one. */
  titles: (string | null | undefined)[]
  /** The basket's first order. */
  orderId: string
  source: ContactSource | null
}

/** "Mug", "Mug and Poster", "Mug, Poster and Hoodie". */
export function basketTitle(titles: (string | null | undefined)[]): string | undefined {
  const names = [...new Set(titles.filter((t): t is string => typeof t === "string" && t.trim() !== ""))]
  if (names.length <= 1) return names[0]
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}

/** The purchase to enter, or null when there is nobody to write to. */
export function basketFlowParams(input: BasketFlowInput): TriggerEmailFlowParams | null {
  const email = typeof input.buyerEmail === "string" ? input.buyerEmail.trim() : ""
  if (!email || input.productIds.length === 0) return null
  return {
    triggerType: "purchase",
    creatorId: input.creatorId,
    recipientEmail: email,
    recipientName: input.firstName ?? undefined,
    productTitle: basketTitle(input.titles),
    productId: input.productIds[0],
    productIds: input.productIds,
    orderId: input.orderId,
    source: input.source,
  }
}
