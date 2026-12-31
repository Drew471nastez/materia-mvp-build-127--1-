import "server-only"

/**
 * ===========================================================================
 *  THE PHYSICAL COMMERCE JOB QUEUE (commerce_jobs)
 * ===========================================================================
 * Anything that talks to the outside world after an order is a job: the
 * buyer's emails, the order emailed to a supplier, the signed webhook to a
 * merchant's own system. A job is queued with an idempotency key (so the
 * same thing is never queued twice), tried straight away after the response
 * (next/server after), and retried by the cron (/api/cron/physical) with
 * backoff until it succeeds or runs out of attempts. commerce_claim_jobs
 * hands each job to one worker at a time (FOR UPDATE SKIP LOCKED, a lease),
 * so two runs never send the same email.
 */

import { loadCheckoutConfig } from "@/lib/store/settings-server"
import { createHmac } from "node:crypto"
import https from "node:https"
import type net from "node:net"
import { after } from "next/server"
import { et, inEmailLanguage } from "@/lib/emails/words"
import { buyerEmailLanguage } from "@/lib/emails/words-server"
import { buyerChannel } from "@/lib/emails/buyer-channel"
import { publicLookup, publicUrlProblem } from "@/lib/api/public-fetch"
import { sendEmail, buildFromHeader } from "@/lib/mail"
import { loadBrand } from "@/lib/email-campaigns/brand-server"
import { resolveCreatorIdentity, resolveSellerEmail } from "@/lib/email"
import { getMainDomain } from "@/lib/url-helpers"
import type { Db } from "./auth"
import { addOrderEvent } from "./events-server"
import { loadCustomerEmailCopy, replyAddress } from "@/lib/emails/customer-copy-server"
import { emailIdForJob, itemsText, pickCopy, resolveCopy, type ResolvedCopy } from "@/lib/emails/customer-custom"
import { withOwnFrame } from "@/lib/emails/layout"
import { COD_PAYMENT_METHOD, COD_PROVIDER } from "./cash-on-delivery"
import { orderCancelledEmail, orderConfirmationEmail, orderDateText, orderUpdatedEmail, paymentFailedEmail, pickupEmail, refundEmail, returnEmail, shipmentEmail, supplierOrderEmail, type EmailBrand, type EmailLine } from "./email-templates"
import { creatorTimeZone } from "@/lib/account/time-zone"
import { storeIdentity } from "@/lib/store/identity-server"
import { addressLines } from "./address"
import { METHODS, readMethod } from "./fulfillment"
import { PICKUP_READY_LABEL } from "./pickup"
import type { PickupReady } from "./types"
import { deliveryEstimate } from "./rates"
import { orderNumber, trackingUrl } from "./status"
import { openSecret } from "./secrets"
import { orderPageUrl, storeOriginFor } from "./order-link-server"
import { orderStoreUrl } from "./store-link"
import { siteCheckoutHref } from "@/lib/checkout/site-checkout"
import { buyerProperties, lineProperties, physicalCheckoutHref } from "./cart-link"
import { PARTNER_PAGE_PREFIX, signPartnerLink } from "./partner-link"
import { lowStockEmail, sellerCommerceEmail, sellerKindForEvent } from "@/lib/notify/seller-commerce"
import { variantLowStockLines } from "./inventory-server"
import { lowForAlert, lowStockAt } from "./inventory-rules"
import { sellerOrderNumber } from "@/lib/orders/order-number-server"
import { pushSellerOrderEvent } from "./seller-push"
import { EMAIL_REPLY_TO } from "@/lib/mail"
import { connectorFor, forwardToProvider, syncProviderTracking } from "@/lib/integrations/fulfilment/forward-server"
import { HELD_BACK, HOLD, HOLD_RELEASED, RESENT, heldBackJob, holdOf, type OrderHold } from "./fulfilment-state"
import { runStockSyncJob } from "@/lib/integrations/fulfilment/links-server"
import { realStockDeps } from "@/lib/integrations/fulfilment/stock-deps-server"
import { realForwardDeps } from "@/lib/integrations/fulfilment/forward-deps-server"
import { runMarketingJob } from "@/lib/integrations/marketing/sync-server"
import { realMarketingDeps } from "@/lib/integrations/marketing/deps-server"
import { pushToShipStation, syncShipStation } from "@/lib/integrations/shipping/shipstation-server"
import { realShipStationDeps } from "@/lib/integrations/shipping/shipping-deps-server"

/* shipstation_push and shipstation_sync: orders out to ShipStation and its shipments back (lib/integrations/shipping, SQL part 163 lets the kinds in). */
export type JobKind = "forward_fulfillment" | "supplier_email" | "webhook_delivery" | "tracking_sync" | "inventory_sync" | "send_email" | "shipstation_push" | "shipstation_sync" | "marketing_sync"

export async function enqueueJob(db: Db, j: { creatorId: string | null; kind: JobKind; key: string; payload: Record<string, unknown>; runNow?: boolean; runAfter?: Date }): Promise<void> {
  await queueJobOnce(db, j)
}

/** enqueueJob, saying whether this call queued it: the same key again (23505) is false, so a caller can do something once per job (r57). */
async function queueJobOnce(db: Db, j: { creatorId: string | null; kind: JobKind; key: string; payload: Record<string, unknown>; runNow?: boolean; runAfter?: Date }): Promise<boolean> {
  const { data, error } = await db
    .from("commerce_jobs")
    .insert({ creator_id: j.creatorId, kind: j.kind, payload: j.payload, idempotency_key: j.key, ...(j.runAfter ? { run_after: j.runAfter.toISOString() } : {}) })
    .select("id")
    .maybeSingle()
  if (error && error.code !== "23505") console.error("[physical] job not queued:", j.kind, error.code)
  if (data?.id && j.runNow !== false && !j.runAfter) {
    try {
      after(() => runJobs(db, 5).then(() => undefined))
    } catch {
      /* Outside a request: the cron picks it up. */
    }
  }
  return !!data?.id
}

/** After the response has gone, inside a request; outside one (a script, a test) now. Never throws. */
function soon(task: () => Promise<unknown>): void {
  const safe = () => task().catch((e) => console.error("[push] order event:", e instanceof Error ? e.message : e))
  try {
    after(safe)
  } catch {
    void safe()
  }
}

export async function queueOrderConfirmation(db: Db, checkoutId: string, creatorId: string): Promise<void> {
  await enqueueJob(db, { creatorId, kind: "send_email", key: `email:confirmation:${checkoutId}`, payload: { template: "confirmation", checkoutId } })
}

/**
 * `batch`: several parcels shipped in one press (orders-server fulfilParcels). One email names
 * them all, keyed by the first, so the buyer is not sent one per parcel.
 */
export async function queueShipmentEmail(db: Db, checkoutId: string, creatorId: string, fulfillmentId: string, kind: "shipped" | "out_for_delivery" | "delivered" | "tracking" | "issue", key?: string, batch?: string[]): Promise<void> {
  await enqueueJob(db, { creatorId, kind: "send_email", key: key ?? `email:${kind}:${fulfillmentId}`, payload: { template: "shipment", kind, checkoutId, fulfillmentId, ...(batch && batch.length > 1 ? { fulfillmentIds: batch.slice(0, 20) } : {}) } })
}

/** Cancelled before it shipped: once per order. */
export async function queueCancelledEmail(db: Db, checkoutId: string, creatorId: string): Promise<void> {
  await enqueueJob(db, { creatorId, kind: "send_email", key: `email:cancelled:${checkoutId}`, payload: { template: "cancelled", checkoutId } })
}

/**
 * Money went back. Keyed by the order's refunded total, so the Refund button
 * and Stripe's webhook for the same refund queue one email, and a second
 * refund later queues its own. amountCents is this refund alone.
 */
export async function queueRefundEmail(db: Db, checkoutId: string, creatorId: string, refundedCents: number, amountCents: number): Promise<void> {
  if (amountCents <= 0) return
  /*
    ONE EMAIL FOR ONE PRESS. Cancel and refund walks an order's lines, one Stripe refund each, and Stripe's event
    follows each: every step queued an email keyed by the running total, so a three line order sent three refund
    emails. Each now waits a short while; when it goes, one whose total has been passed says nothing (the later one
    tells all of it), and the one that goes names everything refunded since the buyer was last told (sendBuyerEmail).
  */
  await enqueueJob(db, { creatorId, kind: "send_email", key: `email:refund:${checkoutId}:${refundedCents}`, payload: { template: "refund", checkoutId, refundedCents, amountCents }, runAfter: new Date(Date.now() + refundEmailSettleMs()) })
  /* The ten minute cron would send it; this request waits out the pause and sends it itself, so the buyer hears within the minute. */
  try {
    after(async () => {
      await new Promise((r) => setTimeout(r, refundEmailSettleMs() + 1500))
      await runJobs(db, 5)
    })
  } catch {
    /* Outside a request: the cron picks it up. */
  }
}

/** How long a refund email waits for the other refunds of the same press. STORELIB_REFUND_EMAIL_SETTLE_MS changes it (the test runner sets 0, so suites need no clock). */
export function refundEmailSettleMs(): number {
  const n = Number(process.env.STORELIB_REFUND_EMAIL_SETTLE_MS)
  return Number.isFinite(n) && n >= 0 && process.env.STORELIB_REFUND_EMAIL_SETTLE_MS !== undefined && process.env.STORELIB_REFUND_EMAIL_SETTLE_MS !== "" ? Math.min(n, 120_000) : 20_000
}

/** The largest refunded total a refund email has already told this order's buyer (the email.sent entries, keyed by that total). */
async function refundTold(db: Db, checkoutId: string): Promise<number> {
  try {
    const { data } = await db.from("commerce_order_events").select("idempotency_key").eq("checkout_id", checkoutId).eq("kind", "email.sent").ilike("idempotency_key", `email_sent:refund:${checkoutId}:%`).limit(200)
    let most = 0
    for (const r of (data ?? []) as { idempotency_key: string | null }[]) {
      const n = Number(String(r.idempotency_key ?? "").split(":").pop())
      if (Number.isFinite(n) && n > most) most = n
    }
    return most
  } catch {
    return 0
  }
}

/**
 * The latest credit note of a refunded checkout (lib/checkout/credit-note.ts), issued now if its refund has none
 * yet, with the buyer's link to it (their receipt token is the key). Null when there is none to link.
 */
async function refundCreditNote(db: Db, checkoutId: string, creatorId: string): Promise<{ number: string; url: string } | null> {
  try {
    const { data } = await db.from("orders").select("id, created_at, currency, receipt_token").eq("checkout_id", checkoutId).limit(50)
    const rows = ((data ?? []) as Array<{ id: string; created_at: string | null; currency: string | null; receipt_token: string | null }>).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id))
    const token = rows.find((r) => r.receipt_token)?.receipt_token
    if (!token) return null
    const { creditNoteNumber, creditNotePath, ensureCreditNotes } = await import("@/lib/checkout/credit-note")
    const notes = await ensureCreditNotes(db as never, rows, creatorId)
    const last = notes[notes.length - 1]
    if (!last) return null
    const base = (process.env.NEXT_PUBLIC_APP_URL || "https://storelib.com").replace(/\/$/, "")
    return { number: creditNoteNumber(last.seq), url: `${base}${creditNotePath(token, last.id)}` }
  } catch {
    return null
  }
}

export async function queueReturnEmail(db: Db, checkoutId: string, creatorId: string, returnId: string, status: "requested" | "approved" | "rejected" | "received" | "completed"): Promise<void> {
  await enqueueJob(db, { creatorId, kind: "send_email", key: `email:return:${returnId}:${status}`, payload: { template: "return", status, checkoutId, returnId } })
}

/**
 * The shipping address was changed before anything shipped (orders-server
 * updateAddress). Keyed by the new address, so pressing Save twice sends one
 * email, and a second change later sends its own.
 */
export async function queueOrderUpdatedEmail(db: Db, checkoutId: string, creatorId: string, addressKey: string): Promise<void> {
  await enqueueJob(db, { creatorId, kind: "send_email", key: `email:order_updated:${checkoutId}:${addressKey}`.slice(0, 200), payload: { template: "order_updated", checkoutId } })
}

/** How long after a declined payment the buyer is told, if they still haven't paid: time to try another card first. */
export const PAYMENT_FAILED_DELAY_MS = 30 * 60 * 1000

/**
 * A payment on this checkout was declined (Stripe's payment_intent.payment_failed).
 * One email per checkout, ever, and half an hour later: a buyer who tries
 * again and pays meanwhile gets nothing (sendBuyerEmail checks the checkout
 * is still unpaid). The buyer's email rides along so the checkout reminder
 * can see it was told and send nothing more for the same cart.
 */
export async function queuePaymentFailedEmail(db: Db, checkoutId: string, creatorId: string, buyerEmail: string | null): Promise<void> {
  await enqueueJob(db, {
    creatorId,
    kind: "send_email",
    key: `email:payment_failed:${checkoutId}`,
    payload: { template: "payment_failed", checkoutId, buyerEmail: buyerEmail ? buyerEmail.trim().toLowerCase() : null },
    runAfter: new Date(Date.now() + PAYMENT_FAILED_DELAY_MS),
  })
}

/**
 * The order goes to whoever ships it: for each location in the order that
 * forwards by email or webhook, a job. A location shipped by the merchant
 * themselves needs nothing; a provider integration that is not live yet is
 * said on the timeline instead of pretending it was sent.
 */
export async function queueForwarding(db: Db, checkoutId: string, creatorId: string): Promise<void> {
  const { data: co } = await db.from("commerce_checkouts").select("lines, delivery_method").eq("id", checkoutId).maybeSingle()
  /* Picked up: the seller hands it over, nobody else is sent anything. */
  if (co?.delivery_method === "pickup") return
  const lines = (co?.lines ?? []) as { location_id: string | null; requires_shipping: boolean; fulfillment_method?: string | null; title?: string }[]
  const ids = [...new Set(lines.filter((l) => l.requires_shipping && l.location_id).map((l) => l.location_id as string))]
  /* An item a partner fulfils, with nowhere to send it: said on the order, never silently dropped. */
  const partnerLines = lines.filter((l) => l.requires_shipping && (readMethod(l.fulfillment_method) ?? "self") !== "self")
  if (ids.length === 0) {
    for (const l of partnerLines) {
      await addOrderEvent(db, {
        checkoutId,
        creatorId,
        kind: "fulfillment.manual_needed",
        message: `${l.title ?? "An item"} is set to ${METHODS[readMethod(l.fulfillment_method) ?? "self"].title.toLowerCase()} but has no partner location. Send it to them yourself.`,
        key: `partner_missing:${checkoutId}:${l.title ?? ""}`.slice(0, 200),
      })
    }
    return
  }
  const { data: locs } = await db.from("inventory_locations").select("id, name, kind, forwarding, email, integration_id").eq("creator_id", creatorId).in("id", ids)
  for (const loc of (locs ?? []) as { id: string; name: string; kind?: string | null; forwarding: string; email: string | null; integration_id: string | null }[]) {
    const partnerHere = partnerLines.some((l) => l.location_id === loc.id)
    /*
      The seller's own place (home, their own warehouse, a shop) that takes no orders: they ship from it themselves.
      A product saved while "From my own warehouse" meant a 3PL (before round 51) still says "warehouse" here; it is
      the seller's to pack, never "send it to them".
    */
    if (loc.forwarding === "none" && partnerHere && loc.kind && OWN_PLACE_KINDS.has(loc.kind)) continue
    if (loc.forwarding === "none" && partnerHere) {
      await addOrderEvent(db, {
        checkoutId,
        creatorId,
        kind: "fulfillment.manual_needed",
        message: `${loc.name} fulfils part of this order but doesn't receive orders automatically. Send it to them, then add their tracking.`,
        key: `partner_manual:${checkoutId}:${loc.id}`,
      })
      continue
    }
    if (loc.forwarding === "email" && loc.email) {
      await enqueueJob(db, { creatorId, kind: "supplier_email", key: `supplier_email:${checkoutId}:${loc.id}`, payload: { checkoutId, locationId: loc.id } })
    } else if (loc.forwarding === "webhook") {
      await enqueueJob(db, { creatorId, kind: "webhook_delivery", key: `webhook:${checkoutId}:${loc.id}`, payload: { checkoutId, locationId: loc.id, event: "order.paid" } })
    } else if (loc.forwarding === "provider" && loc.integration_id && (await providerTakesOrders(db, creatorId, loc.integration_id))) {
      /* Printful or Printify, connected: the order goes there (lib/integrations/fulfilment/forward-server.ts). */
      await enqueueJob(db, { creatorId, kind: "forward_fulfillment", key: `provider:${checkoutId}:${loc.id}`, payload: { checkoutId, locationId: loc.id, integrationId: loc.integration_id, creatorId } })
    } else if (loc.forwarding === "provider") {
      await addOrderEvent(db, {
        checkoutId,
        creatorId,
        kind: "fulfillment.manual_needed",
        message: `${loc.name} is set to forward through a provider that is not connected. Send this order to them yourself.`,
        key: `provider_manual:${checkoutId}:${loc.id}`,
      })
    }
  }
}

/** The kinds of place the seller runs themselves (lib/physical/fulfillment.ts METHODS.self.locationKinds). */
const OWN_PLACE_KINDS = new Set<string>(METHODS.self.locationKinds)

/** A location's integration that Storelib sends orders to: Printful, Printify, Gelato or CJ Dropshipping, connected. */
async function providerTakesOrders(db: Db, creatorId: string, integrationId: string): Promise<boolean> {
  const { data } = await db.from("commerce_integrations").select("provider, status").eq("id", integrationId).eq("creator_id", creatorId).maybeSingle()
  return !!data && data.status === "connected" && !!connectorFor(data.provider)
}

/* ── holds, Send again, and a cancel passed on (./fulfilment-state.ts) ──── */

/** The order's hold now, read from its timeline, or null. */
export async function orderHold(db: Db, checkoutId: string): Promise<OrderHold | null> {
  const { data } = await db.from("commerce_order_events").select("id, kind, created_at, detail").eq("checkout_id", checkoutId).in("kind", [HOLD, HOLD_RELEASED]).order("created_at", { ascending: false }).limit(10)
  return holdOf(((data ?? []) as { id: number; kind: string; created_at: string; detail: Record<string, unknown> | null }[]).map((r) => ({ id: r.id, kind: r.kind, createdAt: r.created_at, detail: r.detail })))
}

/** A job that came up while the order was held: written on the order, to run once the hold is released. */
async function holdBack(db: Db, job: { id: number; kind: JobKind; payload: Record<string, any>; creator_id: string | null }): Promise<void> {
  const checkoutId = String(job.payload.checkoutId)
  const where = job.kind === "shipstation_push" ? "ShipStation" : job.kind === "supplier_email" ? "the supplier" : job.kind === "webhook_delivery" ? "your webhook" : "your partner"
  await addOrderEvent(db, {
    checkoutId,
    creatorId: job.creator_id,
    kind: HELD_BACK,
    message: `Not sent to ${where} yet: the order is on hold. It goes when you release the hold.`,
    detail: { job: job.kind, payload: job.payload, ...(job.payload.locationId ? { location_id: String(job.payload.locationId) } : {}) },
    key: `held_back:${job.id}`,
  })
}

/**
 * The hold is released: each job held back is queued again, once (keyed by the entry that held it). A job held back
 * on an earlier hold and sent since already has its key, so nothing is sent twice.
 */
export async function releaseHeldJobs(db: Db, creatorId: string, checkoutId: string): Promise<number> {
  const { data } = await db.from("commerce_order_events").select("id, detail").eq("checkout_id", checkoutId).eq("kind", HELD_BACK).limit(50)
  let queued = 0
  for (const e of (data ?? []) as { id: number; detail: Record<string, any> | null }[]) {
    const kind = e.detail?.job as JobKind | undefined
    const payload = e.detail?.payload
    if (!kind || !payload || typeof payload !== "object" || String(payload.checkoutId) !== checkoutId) continue
    if (!heldBackJob(kind, payload)) continue
    await enqueueJob(db, { creatorId, kind, key: `released:${e.id}`, payload: { ...payload, attempt: `released-${e.id}` } })
    queued++
  }
  return queued
}

/** How the location's partner gets orders, and whether this order already reached it. */
async function partnerRoute(db: Db, creatorId: string, checkoutId: string, locationId: string): Promise<{ kind: JobKind; payload: Record<string, unknown>; done: boolean; name: string } | { error: string }> {
  const { data: loc } = await db.from("inventory_locations").select("id, name, forwarding, email, integration_id").eq("id", locationId).eq("creator_id", creatorId).maybeSingle()
  if (!loc) return { error: "That location is not one of yours." }
  const sent = async (key: string) => !!(await db.from("commerce_order_events").select("id").eq("idempotency_key", key).maybeSingle()).data
  if (loc.forwarding === "provider" && loc.integration_id) {
    if (!(await providerTakesOrders(db, creatorId, loc.integration_id))) return { error: `${loc.name} is not connected. Connect it in Settings › Integrations first.` }
    return { kind: "forward_fulfillment", payload: { checkoutId, locationId, integrationId: loc.integration_id, creatorId }, done: await sent(`forwarded_provider:${checkoutId}:${locationId}`), name: loc.name }
  }
  if (loc.forwarding === "email" && loc.email) return { kind: "supplier_email", payload: { checkoutId, locationId }, done: await sent(`forwarded_email:${checkoutId}:${locationId}`), name: loc.name }
  if (loc.forwarding === "webhook") return { kind: "webhook_delivery", payload: { checkoutId, locationId, event: "order.paid" }, done: await sent(`forwarded_webhook:${checkoutId}:${locationId}:order.paid`), name: loc.name }
  return { error: `${loc.name} doesn't receive orders automatically. Send it to them yourself.` }
}

/**
 * SEND AGAIN, from the order panel: the partner at this location did not get the order (it refused it, or every try
 * failed). Queued again as a fresh job, never when it already has the order, and never while the order is held,
 * cancelled or has nothing left to send from there.
 */
export async function resendToPartner(db: Db, creatorId: string, checkoutId: string, locationId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: co } = await db.from("commerce_checkouts").select("id, status, cancelled_at, delivery_method").eq("id", checkoutId).eq("creator_id", creatorId).maybeSingle()
  if (!co) return { ok: false, error: "Order not found." }
  if (co.cancelled_at) return { ok: false, error: "This order is cancelled." }
  if (co.status !== "paid" && co.status !== "partially_refunded") return { ok: false, error: "Only a paid order goes to a partner." }
  if (await orderHold(db, checkoutId)) return { ok: false, error: "This order is on hold. Release the hold and it is sent." }
  const route = await partnerRoute(db, creatorId, checkoutId, locationId)
  if ("error" in route) return { ok: false, error: route.error }
  if (route.done) return { ok: false, error: `${route.name} already has this order.` }
  const at = Date.now()
  await addOrderEvent(db, { checkoutId, creatorId, kind: RESENT, message: `Sending this order to ${route.name} again.`, detail: { location_id: locationId }, actor: "creator", key: `resent:${checkoutId}:${locationId}:${at}` })
  await enqueueJob(db, { creatorId, kind: route.kind, key: `again:${route.kind}:${checkoutId}:${locationId}:${at}`, payload: { ...route.payload, attempt: `again-${at}` } })
  return { ok: true }
}

/**
 * The shop cancelled the order (./events-server.ts, on order.cancelled): each partner that has it is told. Printful,
 * Printify, Gelato and CJ cancel their order (forward-server cancelAtProvider); your own system gets order.cancelled,
 * signed as order.paid was; a supplier who was emailed it is a step for the seller, said on the order.
 */
export async function queuePartnerCancels(db: Db, checkoutId: string, creatorId: string): Promise<void> {
  const { data } = await db.from("commerce_order_events").select("id, message, detail, idempotency_key").eq("checkout_id", checkoutId).eq("kind", "fulfillment.forwarded").limit(50)
  for (const e of (data ?? []) as { id: number; message: string | null; detail: Record<string, any> | null; idempotency_key: string | null }[]) {
    const key = e.idempotency_key ?? ""
    const d = e.detail ?? {}
    if (key.startsWith("forwarded_provider:") && d.provider_order_id) {
      const locationId = String(d.location_id ?? key.split(":")[2] ?? "")
      const { data: loc } = await db.from("inventory_locations").select("integration_id").eq("id", locationId).eq("creator_id", creatorId).maybeSingle()
      await enqueueJob(db, { creatorId, kind: "forward_fulfillment", key: `provider_cancel:${checkoutId}:${locationId}`, payload: { op: "cancel", checkoutId, locationId, creatorId, integrationId: loc?.integration_id ?? null, provider: d.provider ?? null, providerOrderId: String(d.provider_order_id) } })
    } else if (key.startsWith("forwarded_webhook:") && key.endsWith(":order.paid")) {
      const locationId = key.split(":")[2] || null
      await enqueueJob(db, { creatorId, kind: "webhook_delivery", key: `webhook:cancelled:${checkoutId}:${locationId ?? ""}`, payload: { checkoutId, locationId, event: "order.cancelled" } })
    } else if (key.startsWith("forwarded_email:")) {
      const where = (e.message ?? "").replace(/^Order emailed to /, "").trim() || "the supplier"
      await addOrderEvent(db, { checkoutId, creatorId, kind: "fulfillment.manual_needed", message: `This order was emailed to ${where}. Tell them it is cancelled.`, detail: { location_id: key.split(":")[2] ?? null }, key: `supplier_cancel:${key}`.slice(0, 200) })
    }
  }
}

/**
 * THE SHOP CHANGED THE SHIPPING ADDRESS (./orders-server.ts updateAddress, on order.address_changed) after a partner
 * was sent the order: Printful, Printify, Gelato or CJ, your own system or a supplier was given the old address with
 * it, and ships there whatever Storelib says now. Nothing told the seller: the buyer was emailed that it "will be sent
 * to the address below" while the partner's copy kept the old one (round 37). Each partner that has it is now a step
 * on the order, naming the new address, once per partner and address. ShipStation is sent the new one on its own.
 */
export async function queuePartnerAddressChanges(db: Db, checkoutId: string, creatorId: string, to: string): Promise<void> {
  const { data } = await db.from("commerce_order_events").select("message, detail, idempotency_key").eq("checkout_id", checkoutId).eq("kind", "fulfillment.forwarded").limit(50)
  const seen = new Set<string>()
  for (const e of (data ?? []) as { message: string | null; detail: Record<string, any> | null; idempotency_key: string | null }[]) {
    const key = e.idempotency_key ?? ""
    /* Only the order as it was first sent: a webhook told of a cancellation is not a partner holding an address. */
    if (!key.startsWith("forwarded_provider:") && !key.startsWith("forwarded_email:") && !(key.startsWith("forwarded_webhook:") && key.endsWith(":order.paid"))) continue
    const locationId = String(e.detail?.location_id ?? key.split(":")[2] ?? "")
    if (seen.has(locationId)) continue
    seen.add(locationId)
    const { data: loc } = locationId ? await db.from("inventory_locations").select("name").eq("id", locationId).eq("creator_id", creatorId).maybeSingle() : { data: null }
    const name = (typeof loc?.name === "string" && loc.name.trim()) || (key.startsWith("forwarded_webhook:") ? "your webhook" : "the partner")
    const where = to.replace(/\s+/g, " ").trim().slice(0, 160)
    await addOrderEvent(db, {
      checkoutId,
      creatorId,
      kind: "fulfillment.manual_needed",
      message: `${name} was sent this order with the old address. Change it there too: ${where}`,
      /* No location_id: the partner's card keeps reading Sent (fulfilment-state partnerSendState), since it has the order; this is a step on the timeline. */
      detail: { partner: name, address: where },
      key: `address_partner:${checkoutId}:${locationId}:${where.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.slice(0, 200),
    })
  }
}

/**
 * After a sale: each variant that sold down to its low stock line (the
 * product's own, else the shop's) is emailed to the seller when the shop has
 * low stock emails on: ONE email a day at most, listing what sold down.
 * The day's email is one job keyed by the shop and the day; a later sale the
 * same day adds its variants to it while it waits, and once it has gone they
 * wait for tomorrow's (run_after the next midnight UTC), so nothing that
 * sold down is left out and no seller gets two in a day.
 */
export async function queueLowStockAlerts(db: Db, creatorId: string, variantIds: string[]): Promise<void> {
  const ids = [...new Set(variantIds)].slice(0, 100)
  if (ids.length === 0) return
  const { data: settings } = await db.from("commerce_settings").select("low_stock_alerts, low_stock_default").eq("creator_id", creatorId).maybeSingle()
  if (settings && settings.low_stock_alerts === false) return
  const fallback = Number(settings?.low_stock_default ?? 5)
  const [{ data: variants }, { data: levels }, own] = await Promise.all([
    db.from("product_variants").select("id, name, product_id, track_inventory, inventory_policy, products!inner(title, creator_id, low_stock_threshold, track_inventory, type, fulfillment_method)").in("id", ids),
    db.from("inventory_levels").select("variant_id, available").eq("creator_id", creatorId).in("variant_id", ids),
    /* A variant's own line (part 214), where it has one. */
    variantLowStockLines(db, ids),
  ])
  const sum = new Map<string, number>()
  for (const l of (levels ?? []) as { variant_id: string; available: number }[]) sum.set(l.variant_id, (sum.get(l.variant_id) ?? 0) + Number(l.available ?? 0))
  const low: { variantId: string; title: string; variantName: string | null; available: number; threshold: number }[] = []
  for (const v of (variants ?? []) as Record<string, any>[]) {
    const p = Array.isArray(v.products) ? v.products[0] : v.products
    if (!p || p.creator_id !== creatorId || p.type !== "physical") continue
    if (p.fulfillment_method === "print_on_demand" || (v.track_inventory ?? p.track_inventory ?? true) === false) continue
    const threshold = lowStockAt(own.get(v.id), p.low_stock_threshold, fallback)
    const available = sum.get(v.id) ?? 0
    if (!lowForAlert(available, threshold, true)) continue
    low.push({ variantId: v.id, title: p.title, variantName: v.name && v.name !== "Default" ? v.name : null, available, threshold })
  }
  if (low.length === 0) return
  await queueDailyLowStock(db, creatorId, low)
}

type LowItem = { variantId: string; title: string; variantName: string | null; available: number; threshold: number }

/** Today's items and the new ones, one per variant, the newest stock count kept. */
export function mergeLowItems(had: unknown, next: LowItem[]): LowItem[] {
  const byId = new Map<string, LowItem>()
  for (const i of Array.isArray(had) ? (had as LowItem[]) : []) if (i && typeof i.variantId === "string") byId.set(i.variantId, i)
  for (const i of next) byId.set(i.variantId, i)
  return [...byId.values()].slice(0, 50)
}

/** The key of a shop's low stock email for a day (YYYY-MM-DD, UTC). */
export const lowStockKey = (creatorId: string, day: string) => `email:low_stock:${creatorId}:${day}`

async function queueDailyLowStock(db: Db, creatorId: string, low: LowItem[], now = new Date()): Promise<void> {
  const today = now.toISOString().slice(0, 10)
  const tomorrowAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  for (const [day, runAfter] of [[today, null], [tomorrowAt.toISOString().slice(0, 10), tomorrowAt.toISOString()]] as const) {
    const key = lowStockKey(creatorId, day)
    const { data: job } = await db.from("commerce_jobs").select("id, status, payload").eq("idempotency_key", key).maybeSingle()
    if (!job) {
      const { error } = await db.from("commerce_jobs").insert({ creator_id: creatorId, kind: "send_email", status: "queued", payload: { template: "low_stock", creatorId, items: low }, idempotency_key: key, ...(runAfter ? { run_after: runAfter } : {}) })
      if (!error) {
        if (!runAfter) {
          try {
            after(() => runJobs(db, 5).then(() => undefined))
          } catch {
            /* Outside a request: the cron picks it up. */
          }
          /* The phone hears today's first, once (r57); what joins it later in the day is in the same email. Tomorrow's is quiet. */
          soon(() => pushSellerOrderEvent(db, { creatorId, kind: "low_stock", key, lowItems: low }))
        }
        return
      }
      if (error.code !== "23505") return console.error("[physical] low stock email not queued:", error.code)
      continue
    }
    /* Still waiting: the new variants join it. Sent (or being sent): tomorrow's takes them. */
    if (job.status === "queued" || job.status === "failed") {
      const payload = (job.payload ?? {}) as Record<string, unknown>
      await db.from("commerce_jobs").update({ payload: { ...payload, template: "low_stock", creatorId, items: mergeLowItems(payload.items, low) }, updated_at: new Date().toISOString() }).eq("id", job.id).in("status", ["queued", "failed"])
      return
    }
  }
}

/**
 * THE SELLER IS TOLD about an order event (lib/physical/events-server.ts
 * calls this for the kinds sellerEmailFor names): one job per event, keyed
 * by the event's own key, so the same event never mails twice.
 */
export async function queueSellerEmail(db: Db, e: { checkoutId: string; creatorId: string; kind: string; message: string; detail: Record<string, unknown> | null; key: string | null }): Promise<void> {
  const kind = sellerKindForEvent(e.kind)
  if (!kind) return
  const key = `email:seller:${e.kind}:${e.key ?? e.checkoutId}`.slice(0, 200)
  const fresh = await queueJobOnce(db, { creatorId: e.creatorId, kind: "send_email", key, payload: { template: "seller", event: e.kind, checkoutId: e.checkoutId, message: e.message.slice(0, 300), detail: e.detail ?? null } })
  /* And the seller's phone, once: only the call that queued the email (lib/physical/seller-push.ts, r57). */
  if (fresh) soon(() => pushSellerOrderEvent(db, { creatorId: e.creatorId, kind, key, checkoutId: e.checkoutId }))
}

/**
 * A SHIPMENT THAT COULD NOT BE DELIVERED (its status moved to failed, by the
 * seller's Report a delivery problem or a partner's tracking, all through
 * orders-server updateShipment; lib/physical/events-server.ts calls this for
 * the "fulfillment.failed" entry). The ONE place a failed delivery is
 * emailed: the newest failed shipment of the order, the buyer told what
 * happened (Settings › Customer emails › Delivery issue, kind "issue") and
 * the seller told to act, each once per time it fails (keyed by the shipment
 * and when it changed). The buyer's email is left out when the shipment, or
 * the press that failed it, says not to notify them.
 */
export async function queueDeliveryProblem(db: Db, checkoutId: string, creatorId: string, message: string, opts: { notifyBuyer?: boolean; problem?: string | null } = {}): Promise<void> {
  const { data: f } = await db.from("fulfillments").select("id, status, updated_at, carrier, tracking_number, notify_buyer").eq("checkout_id", checkoutId).eq("status", "failed").order("updated_at", { ascending: false }).limit(1).maybeSingle()
  if (!f?.id) return
  const at = String(f.updated_at ?? "")
  const problem = typeof opts.problem === "string" && opts.problem.trim() ? opts.problem.trim().slice(0, 200) : null
  if (f.notify_buyer !== false && opts.notifyBuyer !== false)
    await enqueueJob(db, { creatorId, kind: "send_email", key: `email:issue:${f.id}:${at}`.slice(0, 200), payload: { template: "shipment", kind: "issue", checkoutId, fulfillmentId: f.id, ...(problem ? { problem } : {}) } })
  await queueSellerEmail(db, { checkoutId, creatorId, kind: "delivery.exception", message, detail: { carrier: f.carrier ?? null, trackingNumber: f.tracking_number ?? null }, key: `failed:${f.id}:${at}` })
}

function backoffSeconds(attempts: number): number {
  return Math.min(6 * 3600, 60 * 2 ** Math.max(0, attempts - 1))
}

/** A job claimed past its last attempt: only a lease that ran out gets here (a failure on the last attempt is marked dead in the catch). */
export function deadAfterLease(job: { attempts: number; max_attempts: number }): boolean {
  return Number(job.attempts) > Number(job.max_attempts)
}

/** How long a claim holds a job (commerce_claim_jobs p_lease_seconds), and how long a renewal before an email holds it again. */
export const JOB_LEASE_SECONDS = 120

/** The claim a run holds: commerce_claim_jobs adds one to attempts on every claim, so (id, running, attempts) names this claim and no other. */
export interface JobClaim {
  id: number
  attempts: number
}

/** Thrown before an email when the claim is gone: another run took the job after its lease ran out, and that run owns it now. */
export class LostJobLease extends Error {
  constructor() {
    super("Another run took this job after its lease ran out.")
    this.name = "LostJobLease"
  }
}

/**
 * Finishes a job only while this run still holds it. A handler that ran past
 * its lease may have been taken again by another run (attempts one higher);
 * then nothing is written here and false comes back, and the other run's
 * result stands.
 */
export async function finishClaimedJob(db: Db, claim: JobClaim, patch: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.from("commerce_jobs").update(patch).eq("id", claim.id).eq("status", "running").eq("attempts", claim.attempts).select("id")
  return !error && Array.isArray(data) && data.length > 0
}

/**
 * Renews the lease just before an email goes, and says whether this run
 * still holds the job. A lease that already ran out is not renewed (another
 * run may be taking it now), so the email is left to that run.
 */
export async function renewJobLease(db: Db, claim: JobClaim, now = Date.now()): Promise<boolean> {
  const { data, error } = await db
    .from("commerce_jobs")
    .update({ locked_until: new Date(now + JOB_LEASE_SECONDS * 1000).toISOString(), updated_at: new Date(now).toISOString() })
    .eq("id", claim.id)
    .eq("status", "running")
    .eq("attempts", claim.attempts)
    .gt("locked_until", new Date(now).toISOString())
    .select("id")
  return !error && Array.isArray(data) && data.length > 0
}

/** Each sender calls this right before sendEmail. Without a claim (a direct call) the email goes. */
type LeaseCheck = (() => Promise<boolean>) | undefined
async function holdLease(lease: LeaseCheck): Promise<void> {
  if (lease && !(await lease())) throw new LostJobLease()
}

export async function runJobs(db: Db, limit = 20): Promise<{ done: number; failed: number }> {
  const { data, error } = await db.rpc("commerce_claim_jobs", { p_limit: limit, p_lease_seconds: JOB_LEASE_SECONDS })
  if (error) return { done: 0, failed: 0 }
  let done = 0
  let failed = 0
  for (const job of (data ?? []) as { id: number; kind: JobKind; payload: Record<string, any>; attempts: number; max_attempts: number; creator_id: string | null }[]) {
    /*
      A LEASE THAT RAN OUT ON ITS LAST ATTEMPT. commerce_claim_jobs takes back
      a running job whose lease ran out whatever its attempts, and counts one
      more. A job whose run is cut off every time (the function's time ran
      out mid send) never reached the catch below, so it was never marked
      dead and was taken again every ten minutes for ever. Past its attempts
      it is dead now, without running again (deadAfterLease).
    */
    const claim: JobClaim = { id: job.id, attempts: job.attempts }
    if (deadAfterLease(job)) {
      failed++
      await finishClaimedJob(db, claim, { status: "dead", last_error: "Its run was cut off on every attempt.", locked_until: null, finished_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      continue
    }
    try {
      /* The order is on hold (lib/physical/fulfilment-state.ts): nothing goes to a partner yet. Written down, and sent when the hold is released. */
      if (heldBackJob(job.kind, job.payload) && job.payload?.checkoutId && (await orderHold(db, String(job.payload.checkoutId)))) await holdBack(db, job)
      else await handle(db, job, () => renewJobLease(db, claim))
      /* Every finishing write is on this claim alone: a run that lost the lease writes nothing (finishClaimedJob). */
      if (await finishClaimedJob(db, claim, { status: "done", finished_at: new Date().toISOString(), last_error: null, locked_until: null, updated_at: new Date().toISOString() })) done++
    } catch (e) {
      /* Another run took the job before its email went: that run sends it and writes the result. */
      if (e instanceof LostJobLease) continue
      failed++
      const message = (e instanceof Error ? e.message : "failed").slice(0, 500)
      const dead = job.attempts >= job.max_attempts
      const ours = await finishClaimedJob(db, claim, {
        status: dead ? "dead" : "failed",
        last_error: message,
        locked_until: null,
        run_after: new Date(Date.now() + backoffSeconds(job.attempts) * 1000).toISOString(),
        finished_at: dead ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      if (ours && dead && job.payload?.checkoutId) {
        await addOrderEvent(db, {
          checkoutId: job.payload.checkoutId,
          creatorId: job.creator_id,
          kind: "job.failed",
          message: job.kind === "send_email" ? (job.payload?.template === "seller" ? "An email to you about this order could not be sent." : "An email to the buyer could not be sent.") : job.kind === "supplier_email" ? "The order could not be emailed to the supplier." : job.kind === "forward_fulfillment" ? "The order could not be sent to your print partner. Send it to them yourself." : job.kind === "tracking_sync" ? "Tracking could not be read from your print partner. Check the order there." : job.kind === "shipstation_push" ? "ShipStation could not be updated with this order. Check it there, or ship it from Storelib." : job.kind === "shipstation_sync" ? "Shipments could not be read from ShipStation. Check the order there." : "The order could not be sent to your webhook.",
          detail: { error: message, ...(job.payload?.locationId ? { location_id: String(job.payload.locationId), job: job.kind } : {}) },
          key: `job_dead:${job.id}`,
        })
      }
    }
  }
  return { done, failed }
}

/* ── what each job does ───────────────────────────────────────────────── */

async function handle(db: Db, job: { kind: JobKind; payload: Record<string, any> }, lease?: LeaseCheck): Promise<void> {
  switch (job.kind) {
    case "send_email":
      return job.payload?.template === "low_stock" ? sendLowStockEmail(db, job.payload, lease) : job.payload?.template === "seller" ? sendSellerEmail(db, job.payload, lease) : sendBuyerEmail(db, job.payload, lease)
    case "supplier_email":
      return sendSupplierEmail(db, job.payload, lease)
    case "webhook_delivery":
      return deliverWebhook(db, job.payload)
    case "forward_fulfillment":
      return forwardToProvider(db, job.payload, realForwardDeps)
    case "tracking_sync":
      return syncProviderTracking(db, job.payload, realForwardDeps)
    case "inventory_sync":
      /* CJ Dropshipping's stock, every six hours for the products that ask for it (lib/integrations/fulfilment/links-server.ts). */
      return runStockSyncJob(db, job.payload, realStockDeps)
    case "shipstation_push":
      return pushToShipStation(db, job.payload, realShipStationDeps)
    case "shipstation_sync":
      return syncShipStation(db, job.payload, realShipStationDeps)
    /* Klaviyo and Omnisend: subscribers, order events, unsubscribes back (lib/integrations/marketing/sync-server.ts). */
    case "marketing_sync":
      return runMarketingJob(db, job.payload, realMarketingDeps)
    default:
      throw new Error("This kind of job is not available yet.")
  }
}

interface CheckoutForEmail {
  id: string
  creator_id: string
  /** pending, paid, partially_refunded, refunded, expired, failed. */
  status?: string | null
  buyer_email: string | null
  buyer_name: string | null
  cancel_reason?: string | null
  refunded_cents?: number | null
  currency: string
  items_subtotal_cents: number
  discount_cents: number
  shipping_cents: number
  shipping_discount_cents: number
  tax_cents: number
  total_cents: number
  shipping_address: Record<string, any> | null
  shipping_rate: Record<string, any> | null
  lines: Record<string, any>[]
  receipt_token: string
  buyer_note: string | null
  /** The code the buyer typed, as written (lib/physical/checkout-server). */
  coupon_code?: string | null
  delivery_method?: string | null
  pickup?: { name: string; address: string[]; instructions: string | null; ready: string; hours?: string | null } | null
  paid_at?: string | null
  created_at?: string | null
  /** stripe, free or cod (lib/physical/cash-on-delivery.ts), and when a cash order's cash came in. */
  provider?: string | null
  cod_collected_at?: string | null
  /** Where it was placed (lib/orders/order-source OrderOrigin): a website's host in `site`. */
  origin?: Record<string, unknown> | null
}

function pickupOf(co: CheckoutForEmail) {
  if (co.delivery_method !== "pickup" || !co.pickup) return null
  return {
    name: co.pickup.name,
    address: Array.isArray(co.pickup.address) ? co.pickup.address : [],
    ready: PICKUP_READY_LABEL[co.pickup.ready as PickupReady] ? et(PICKUP_READY_LABEL[co.pickup.ready as PickupReady]) : null,
    instructions: co.pickup.instructions ?? null,
    /* The location's opening hours (part 154, recorded on the order): their own line, "Opening hours: ...". */
    hours: typeof co.pickup.hours === "string" && co.pickup.hours.trim() ? co.pickup.hours.trim().slice(0, 300) : null,
  }
}

async function loadCheckout(db: Db, id: string): Promise<CheckoutForEmail> {
  const { data } = await db.from("commerce_checkouts").select("*").eq("id", id).maybeSingle()
  if (!data) throw new Error("checkout gone")
  return data as CheckoutForEmail
}

/** "Visa ending 4242", "PayPal", "Card": as the receipt says it. */
function paymentLabelOf(row: { payment_method?: string | null; card_brand?: string | null; card_last4?: string | null } | null): string | null {
  if (!row?.payment_method) return null
  if (row.payment_method === "card") {
    const brand = row.card_brand ? row.card_brand.charAt(0).toUpperCase() + row.card_brand.slice(1) : "Card"
    return row.card_last4 ? et("{brand} ending {last4}", { brand: brand === "Card" ? et("Card") : brand, last4: row.card_last4 }) : brand === "Card" ? et("Card") : brand
  }
  const named: Record<string, string> = { paypal: "PayPal", apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link", klarna: "Klarna", [COD_PAYMENT_METHOD]: et("Cash on delivery") }
  return named[row.payment_method] ?? row.payment_method.replace(/_/g, " ")
}


function emailLines(lines: Record<string, any>[]): EmailLine[] {
  return lines.map((l) => {
    /* The buyer's own words on the line (an engraving); a theme's own notes (a name starting with "_") stay with the store. */
    const shown = buyerProperties(lineProperties(l.properties))
    return {
      title: l.title,
      variantName: l.variant_name ?? null,
      quantity: l.quantity,
      cents: Math.max(0, l.unit_cents * l.quantity - (l.discount_cents ?? 0)),
      fullCents: Math.max(0, l.unit_cents * l.quantity),
      imageUrl: l.image_url ?? null,
      sku: l.sku ?? null,
      ...(shown.length ? { properties: shown } : {}),
    }
  })
}

/** Each offer the order's lines kept (lib/physical/checkout-server snapshotLine `offers`), by the name the checkout showed, added up over the lines. */
export function savingsOf(lines: Record<string, any>[]): { label: string; cents: number }[] {
  const out: { label: string; cents: number }[] = []
  for (const l of lines ?? []) {
    for (const o of Array.isArray(l?.offers) ? l.offers : []) {
      const label = typeof o?.title === "string" ? o.title : ""
      const cents = Math.max(0, Math.round(Number(o?.saved_cents ?? o?.savedCents) || 0))
      if (!label || cents <= 0) continue
      const same = out.find((x) => x.label === label)
      if (same) same.cents += cents
      else out.push({ label, cents })
    }
  }
  return out
}

function addressOf(a: Record<string, any> | null) {
  /* The company too: a checkout that asks for one (Settings › Checkout) had it dropped from every email, the supplier's "Ship to" among them. */
  return a ? { name: a.name, ...(typeof a.company === "string" && a.company.trim() ? { company: a.company.trim() } : {}), line1: a.line1, line2: a.line2, city: a.city, region: a.region, postalCode: a.postalCode, country: a.country, phone: a.phone } : null
}

/** The same line in two parcels, once, with both quantities. */
function mergeLines(items: { order_id: string; quantity: number }[]): { order_id: string; quantity: number }[] {
  const by = new Map<string, number>()
  for (const i of items) by.set(i.order_id, (by.get(i.order_id) ?? 0) + i.quantity)
  return [...by].map(([order_id, quantity]) => ({ order_id, quantity }))
}

/** Item rows for an email from the order rows it names (a shipment's items, a return's items). */
async function linesOfOrders(db: Db, checkoutId: string, items: { order_id: string; quantity: number }[]): Promise<EmailLine[]> {
  if (items.length === 0) return []
  const { data: orders } = await db.from("orders").select("id, product_snapshot").eq("checkout_id", checkoutId)
  const snap = new Map(((orders ?? []) as { id: string; product_snapshot: Record<string, any> | null }[]).map((o) => [o.id, o.product_snapshot ?? {}]))
  return items.map((i) => {
    const s = snap.get(i.order_id) ?? {}
    return { title: s.title ?? "Item", variantName: s.variant_name ?? null, quantity: i.quantity, cents: 0, imageUrl: s.image_url ?? null }
  })
}

/** Where a return is sent: the store's default location when the store ships from it, as address lines. The return email and the packing slip say it. */
export async function returnAddressOf(db: Db, creatorId: string): Promise<string[] | null> {
  const { data: settings } = await db.from("commerce_settings").select("default_location_id").eq("creator_id", creatorId).maybeSingle()
  let q = db.from("inventory_locations").select("name, kind, address_line1, address_line2, city, region, postal_code, country, forwarding").eq("creator_id", creatorId).eq("active", true)
  q = settings?.default_location_id ? q.eq("id", settings.default_location_id) : q.order("priority", { ascending: true })
  const { data } = await q.limit(1).maybeSingle()
  if (!data?.address_line1) return null
  /* A partner's warehouse is theirs; the buyer is told by the store where to send it, in its note. */
  if (["print_on_demand", "dropshipper", "supplier", "third_party_logistics"].includes(data.kind)) return null
  return addressLines({ name: data.name, line1: data.address_line1, line2: data.address_line2, city: data.city, region: data.region, postalCode: data.postal_code, country: data.country })
}

/**
 * The legal line under every buyer email: the business behind the store, its
 * address and tax number, when Settings › Store details has them (read off
 * the store's identity under these names, so whichever part adds them is
 * used without a change here). Nothing given, the store's name alone.
 */
export function legalOf(store: object | null | undefined): EmailBrand["legal"] {
  const s = (store ?? {}) as Record<string, unknown>
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "")
  /* Settings › Store details › Business details (SQL part 153): storeIdentity's `legal`, { name, lines, taxId, taxIdLabel }. */
  const l = (s.legal && typeof s.legal === "object" ? s.legal : s) as Record<string, unknown>
  const rawLines = Array.isArray(l.lines) ? l.lines : Array.isArray(l.legalAddress) ? l.legalAddress : text(l.legalAddress, 300) ? [l.legalAddress] : []
  const address = (rawLines as unknown[]).map((x) => text(x, 120)).filter(Boolean).slice(0, 6)
  const name = text(l.name ?? l.legalName, 120)
  const taxId = text(l.taxId, 60)
  if (!name) return null
  return { name, address, taxId: taxId || null, taxIdLabel: text(l.taxIdLabel, 40) || null }
}

/**
 * HOW MANY EMAILS ONE ORDER MAY SEND ITS BUYER IN A DAY. An order's whole
 * life (confirmed, shipped, out for delivery, delivered, a return and its
 * refund) is under ten; past this, a store pressing a status back and forth
 * or a loop somewhere would be filling a buyer's inbox, so further emails
 * are held and the order says so. Each email is still sent once at most
 * (the job's key); this is the ceiling on top.
 */
export const BUYER_EMAILS_PER_ORDER_PER_DAY = 15

async function overBuyerLimit(db: Db, checkoutId: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
    const { data, error } = await db.from("commerce_order_events").select("id").eq("checkout_id", checkoutId).eq("kind", "email.sent").gte("created_at", since).limit(BUYER_EMAILS_PER_ORDER_PER_DAY)
    if (error) return false
    return (data ?? []).length >= BUYER_EMAILS_PER_ORDER_PER_DAY
  } catch {
    return false
  }
}

async function sendBuyerEmail(db: Db, p: Record<string, any>, lease?: LeaseCheck): Promise<void> {
  const co = await loadCheckout(db, p.checkoutId)
  if (!co.buyer_email) return
  /* A declined payment is only news while the order is still unpaid: paid since, cancelled or refunded, nothing goes. */
  if (p.template === "payment_failed" && co.status !== "pending" && co.status !== "expired" && co.status !== "failed") return
  /* Or they paid after all on a fresh try: a reload makes a new checkout, so this one stays unpaid while the same buyer has a paid order from this store made since. "Your order wasn't placed" after their confirmation is wrong. */
  if (p.template === "payment_failed") {
    const { data: paidSince } = await db.from("commerce_checkouts").select("id").eq("creator_id", co.creator_id).eq("buyer_email", co.buyer_email).in("status", ["paid", "partially_refunded", "refunded"]).gte("created_at", co.created_at ?? new Date(0).toISOString()).limit(1)
    if (Array.isArray(paidSince) && paidSince.length > 0) return
  }
  if (await overBuyerLimit(db, co.id)) {
    await addOrderEvent(db, { checkoutId: co.id, creatorId: co.creator_id, kind: "email.held", message: `An email to the buyer was held: this order already sent ${BUYER_EMAILS_PER_ORDER_PER_DAY} today.`, key: `email_held:${co.id}:${new Date().toISOString().slice(0, 13)}` })
    return
  }
  const [identity, store, zone, look, language] = await Promise.all([resolveCreatorIdentity(db, co.creator_id), storeIdentity(db, co.creator_id), creatorTimeZone(db, co.creator_id), loadBrand(db, co.creator_id).catch(() => null), buyerEmailLanguage(co.creator_id, buyerChannel({ family: "physical", surface: co.origin?.surface, lang: co.origin?.lang }), co.origin?.lang)])
  /* In the language the order was placed in (lib/emails/words.ts): each email is built inside it. */
  const say = <T,>(build: () => T): T => inEmailLanguage(language.lang, language.words, build)
  /* When it was placed, in the store's own time zone, on every email about it. */
  const orderDate = say(() => orderDateText(co.paid_at ?? co.created_at ?? null, zone)) || null
  const shopName = store.name || identity.fromName || "Storelib"
  const firstName = co.buyer_name ? co.buyer_name.split(/\s+/)[0] : null
  const number = orderNumber(co.id)
  /* On the store's own website when it has one (the one the order was placed on first), else storelib.com: ./order-link.ts. */
  const [orderUrl, website] = await Promise.all([orderPageUrl(db, co), orderStoreUrl({ creator_id: co.creator_id, origin: co.origin }, { db })])
  /* The live website the order was placed on (./store-link.ts), for the logo, the footer and Visit our store; never the creator page. None, no link. */
  const storeUrl = website || null
  /* The store's logo and ways to reach it, on every email; "Get help" goes to the order page's help form. */
  const brand: EmailBrand = { logoUrl: store.logoUrl, email: store.email, phone: store.phone, websiteUrl: storeUrl, helpUrl: `${orderUrl}#get-help`, legal: legalOf(store), accent: look?.accent ?? null }
  let mail: { subject: string; html: string; text: string }
  /* Settings › Customer emails: the store's own words for this one, if it changed any (lib/emails/customer-custom.ts). */
  const saved = await loadCustomerEmailCopy(db, co.creator_id)
  /* The store's own words in the buyer's language: the main ones in the website's, the ones written for another language in that one, the standard words when there are none (pickCopy). */
  let ownCopy: ResolvedCopy | undefined
  const copyFor = (id: string | null, lines: { title?: string | null }[]) =>
    (ownCopy = id ? resolveCopy(pickCopy(saved[id], language), { customer_name: firstName, order_number: number, shop_name: shopName, items: itemsText(lines.map((l) => l.title)) }) : undefined)

  if (p.template === "confirmation") {
    /* How it was paid: optional, the email reads without it. */
    const { data: paidRow } = await db.from("orders").select("payment_method, card_brand, card_last4").eq("checkout_id", co.id).limit(1).maybeSingle()
    /* Paid on delivery: the shop's own note for it (Settings › Checkout), under the amount to have ready. */
    const cashNote = co.provider === COD_PROVIDER && !co.cod_collected_at ? (await loadCheckoutConfig(db, co.creator_id)).codInstructions || null : null
    mail = say(() =>
      orderConfirmationEmail({
      storeUrl,
      paymentLabel: paymentLabelOf(paidRow),
      supportEmail: store.email || identity.replyTo || null,
      brand: { ...brand, websiteUrl: null },
      shopName,
      orderNumber: number,
      buyerFirstName: firstName,
      lines: emailLines(co.lines),
      totals: {
        subtotal: co.items_subtotal_cents,
        discount: co.discount_cents,
        shipping: co.shipping_cents,
        shippingDiscount: co.shipping_discount_cents,
        tax: co.tax_cents,
        taxIncluded: !!co.shipping_rate?.tax_included,
        /* "VAT 19%", as the checkout named it (part 153); "Tax" for an order from before. */
        taxLabel: typeof co.shipping_rate?.tax_label === "string" ? co.shipping_rate.tax_label : null,
        total: co.total_cents,
        currency: co.currency,
        /* Cash on delivery's fee, kept inside shipping (lib/physical/checkout-server): its own row. */
        codFee: Number(co.shipping_rate?.cod_fee_cents) || 0,
        /* Each offer's saving its own row, as the checkout's summary showed them. */
        savings: savingsOf(co.lines),
        /* The code's row named by the code, as the checkout's summary named it. */
        couponCode: co.coupon_code ?? null,
      },
      address: addressOf(co.shipping_address),
      deliveryName: co.shipping_rate?.name ?? null,
      /* A local delivery has no carrier estimate: the shop's own note says when it comes. */
      deliveryEstimate: co.shipping_rate?.kind === "local" ? (co.shipping_rate.local_note ?? null) : co.shipping_rate ? deliveryEstimate({ minDays: co.shipping_rate.min_days ?? null, maxDays: co.shipping_rate.max_days ?? null }) || null : null,
      statusUrl: orderUrl,
      hasDownloads: co.lines.some((l) => l.type !== "physical"),
      pickup: pickupOf(co),
      local: co.shipping_rate?.kind === "local",
      copy: copyFor("order_confirmation", co.lines),
      orderDate,
      cashDue: co.provider === COD_PROVIDER && !co.cod_collected_at,
      cashNote,
    }),
    )
  } else if (p.template === "shipment") {
    const { data: f } = await db.from("fulfillments").select("id, carrier, tracking_number, tracking_url, notify_buyer, status").eq("id", p.fulfillmentId).maybeSingle()
    if (!f || f.notify_buyer === false || f.status === "cancelled") return
    /* Several parcels shipped together (fulfilParcels): every live one of them, in the order they were saved. */
    const batchIds = p.kind === "shipped" && Array.isArray(p.fulfillmentIds) ? (p.fulfillmentIds as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 20) : []
    const { data: batchRows } = batchIds.length > 1 ? await db.from("fulfillments").select("id, carrier, tracking_number, tracking_url, notify_buyer, status").eq("checkout_id", co.id).in("id", batchIds) : { data: null }
    const parcels = ((batchRows ?? []) as { id: string; carrier: string | null; tracking_number: string | null; tracking_url: string | null; notify_buyer: boolean | null; status: string }[])
      .filter((x) => x.status !== "cancelled" && x.notify_buyer !== false)
      .sort((a, b) => batchIds.indexOf(a.id) - batchIds.indexOf(b.id))
    const { data: items } = await db.from("fulfillment_items").select("order_id, quantity").in("fulfillment_id", parcels.length > 1 ? parcels.map((x) => x.id) : [f.id])
    const shipped = await linesOfOrders(db, co.id, mergeLines((items ?? []) as { order_id: string; quantity: number }[]))
    const pickup = pickupOf(co)
    if (pickup) {
      if (p.kind === "out_for_delivery" || p.kind === "tracking" || p.kind === "issue") return
      mail = say(() => pickupEmail({ shopName, orderNumber: number, buyerFirstName: firstName, lines: shipped, kind: p.kind === "delivered" ? "picked_up" : "ready", pickup, statusUrl: orderUrl, brand, copy: copyFor(emailIdForJob("shipment", p.kind, null, true), shipped), orderDate }))
    } else {
      /* Part of the order: what still has to ship after every live shipment so far. */
      const { data: all } = await db.from("fulfillments").select("id, status, fulfillment_items ( quantity )").eq("checkout_id", co.id)
      const sent = ((all ?? []) as { status: string; fulfillment_items: { quantity: number }[] | null }[]).filter((x) => x.status !== "cancelled").reduce((n, x) => n + (x.fulfillment_items ?? []).reduce((m, i) => m + i.quantity, 0), 0)
      const owed = co.lines.filter((l) => l.requires_shipping).reduce((n, l) => n + (l.quantity ?? 0), 0)
      mail = say(() =>
      shipmentEmail({
        shopName,
        orderNumber: number,
        buyerFirstName: firstName,
        lines: shipped,
        carrier: f.carrier,
        trackingNumber: f.tracking_number,
        trackingUrl: f.tracking_url ?? trackingUrl(f.carrier, f.tracking_number),
        parcels: parcels.length > 1 ? parcels.map((x) => ({ carrier: x.carrier, trackingNumber: x.tracking_number, trackingUrl: x.tracking_url ?? trackingUrl(x.carrier, x.tracking_number) })) : undefined,
        address: addressOf(co.shipping_address),
        deliveryName: co.shipping_rate?.name ?? null,
        partial: p.kind === "shipped" && owed > 0 && sent < owed,
        statusUrl: orderUrl,
        kind: p.kind,
        /* Brought by the store itself (part 154): worded as its own delivery, with its note. */
        local: co.shipping_rate?.kind === "local",
        localNote: co.shipping_rate?.kind === "local" ? (co.shipping_rate.local_note ?? null) : null,
        problem: p.kind === "issue" && typeof p.problem === "string" ? p.problem.slice(0, 200) : null,
        brand,
        copy: copyFor(emailIdForJob("shipment", p.kind, null, false), shipped),
        orderDate,
      }),
      )
    }
  } else if (p.template === "return") {
    /* A parcel refused at the door comes back as a return in the books; its buyer sent nothing and is owed nothing, so "we received your return, your refund follows" is not theirs to get. */
    if (co.cancel_reason === "Refused on delivery" && co.provider === COD_PROVIDER && !co.cod_collected_at) return
    const [{ data: r }, { data: items }] = await Promise.all([
      db.from("commerce_returns").select("merchant_note, refunded_cents, method").eq("id", p.returnId).maybeSingle(),
      db.from("commerce_return_items").select("order_id, quantity").eq("return_id", p.returnId),
    ])
    const returned = await linesOfOrders(db, co.id, (items ?? []) as { order_id: string; quantity: number }[])
    /* "Keep it, no need to send": no address, and nothing "arrived back". */
    const keepIt = r?.method === "no_return_needed"
    if (keepIt && p.status === "received") return
    const returnAddress = p.status === "approved" && !keepIt ? await returnAddressOf(db, co.creator_id) : null
    mail = say(() =>
      returnEmail({
      shopName,
      orderNumber: number,
      status: p.status,
      note: r?.merchant_note ?? null,
      refundedCents: r?.refunded_cents ?? 0,
      currency: co.currency,
      statusUrl: orderUrl,
      lines: returned,
      returnAddress,
      keep: keepIt,
      brand,
      copy: copyFor(emailIdForJob("return", null, p.status), returned),
      orderDate,
    }),
    )
  } else if (p.template === "order_updated") {
    mail = say(() => orderUpdatedEmail({ shopName, orderNumber: number, buyerFirstName: firstName, change: "address", address: addressOf(co.shipping_address), lines: emailLines(co.lines), statusUrl: orderUrl, brand, copy: copyFor("order_updated", co.lines), orderDate }))
  } else if (p.template === "payment_failed") {
    /* Back to the same cart on the store's own website when it has one, else on storelib.com. */
    const items = (co.lines ?? [])
      .filter((l) => typeof l.product_id === "string")
      .map((l) => ({ productId: String(l.product_id), variantId: typeof l.variant_id === "string" ? l.variant_id : null, quantity: Math.max(1, Number(l.quantity) || 1) }))
    if (items.length === 0) return
    const origin = await storeOriginFor(db, co.creator_id, co.origin)
    const site = origin !== `https://${getMainDomain()}`
    const checkoutUrl = site ? siteCheckoutHref({ origin, items }) : physicalCheckoutHref(co.creator_id, items, null, origin)
    mail = say(() => paymentFailedEmail({ shopName, buyerFirstName: firstName, lines: emailLines(co.lines), checkoutUrl, brand, copy: copyFor("payment_failed", co.lines) }))
  } else if (p.template === "cancelled") {
    /* Paid in cash on delivery and never collected: nothing was charged, so nothing is said about a refund. A reason the seller never typed (the default) is not printed as theirs. */
    const unpaidCash = co.provider === COD_PROVIDER && !co.cod_collected_at
    const typedReason = co.cancel_reason && !["Cancelled by the shop", "Refused on delivery", "Refunded in full before it shipped"].includes(co.cancel_reason) ? co.cancel_reason : null
    mail = say(() => orderCancelledEmail({ shopName, orderNumber: number, buyerFirstName: firstName, nothingPaid: unpaidCash, refused: co.cancel_reason === "Refused on delivery", reason: typedReason, refundedCents: co.refunded_cents ?? 0, totalCents: co.total_cents, currency: co.currency, lines: emailLines(co.lines), statusUrl: orderUrl, brand, copy: copyFor("order_cancelled", co.lines), orderDate }))
  } else if (p.template === "refund") {
    /* A later refund of the same press has its own email waiting, with the larger total: this one says nothing (queueRefundEmail). */
    const mine = Math.max(0, Number(p.refundedCents) || 0)
    if (Math.max(0, Number(co.refunded_cents ?? 0)) > mine) return
    const told = await refundTold(db, co.id)
    if (told >= mine && mine > 0) return
    if (mine > told) p = { ...p, amountCents: mine - told }
    const { data: paidRow } = await db.from("orders").select("payment_method, card_brand, card_last4").eq("checkout_id", co.id).limit(1).maybeSingle()
    const creditNote = await refundCreditNote(db, co.id, co.creator_id)
    mail = say(() => refundEmail({ creditNote, shopName, orderNumber: number, buyerFirstName: firstName, amountCents: Number(p.amountCents) || 0, refundedCents: Number(p.refundedCents) || 0, totalCents: co.total_cents, currency: co.currency, paymentLabel: paymentLabelOf(paidRow), statusUrl: orderUrl, brand, copy: copyFor("refund", co.lines), orderDate, cash: paidRow?.payment_method === COD_PAYMENT_METHOD }))
  } else {
    return
  }
  /* The store's own preheader and footer line, around whichever template drew it (lib/emails/layout.ts). */
  mail = withOwnFrame(mail, ownCopy)
  await holdLease(lease)
  const sent = await sendEmail({
    from: buildFromHeader(shopName),
    store: co.creator_id,
    to: co.buyer_email,
    /* The store's contact email, the one the footer shows; never Storelib's own support inbox standing in for a store that has none. */
    replyTo: replyAddress(store.email) ?? (identity.replyTo && identity.replyTo !== EMAIL_REPLY_TO ? identity.replyTo : undefined),
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  })
  if (!sent.success) throw new Error(sent.error || "Email not sent")
  await addOrderEvent(db, {
    checkoutId: co.id,
    creatorId: co.creator_id,
    kind: "email.sent",
    message:
      p.template === "confirmation"
        ? "Order confirmation emailed to the buyer"
        : p.template === "shipment"
          ? co.delivery_method === "pickup"
            ? p.kind === "delivered"
              ? "Pickup confirmation emailed to the buyer"
              : "Ready for pickup email sent to the buyer"
            : p.kind === "delivered"
              ? "Delivery email sent to the buyer"
              : p.kind === "out_for_delivery"
                ? "Out for delivery email sent to the buyer"
                : p.kind === "issue"
                  ? "Delivery issue emailed to the buyer"
                : p.kind === "tracking"
                  ? "New tracking number emailed to the buyer"
                  : "Shipping email sent to the buyer"
          : p.template === "order_updated"
            ? "Order update emailed to the buyer"
            : p.template === "payment_failed"
              ? "Payment failed email sent to the buyer"
          : p.template === "cancelled"
            ? "Cancellation emailed to the buyer"
            : p.template === "refund"
              ? "Refund emailed to the buyer"
              : "Return update emailed to the buyer",
    key: `email_sent:${p.template}:${p.fulfillmentId ?? p.returnId ?? co.id}:${p.kind ?? p.status ?? p.refundedCents ?? ""}`,
  })
}

/** The seller's own inbox, or null when the store has none (Storelib's support address is never a seller's). */
async function sellerInbox(db: Db, creatorId: string): Promise<string | null> {
  const to = (await resolveSellerEmail(db, creatorId)).trim().toLowerCase()
  return to && to.includes("@") && to !== EMAIL_REPLY_TO.trim().toLowerCase() ? to : null
}

async function sendLowStockEmail(db: Db, p: Record<string, any>, lease?: LeaseCheck): Promise<void> {
  const creatorId = String(p.creatorId ?? "")
  const items = (Array.isArray(p.items) ? p.items : []).slice(0, 50) as { title: string; variantName: string | null; available: number; threshold: number }[]
  if (!creatorId || items.length === 0) return
  const to = await sellerInbox(db, creatorId)
  if (!to) return
  const identity = await resolveCreatorIdentity(db, creatorId)
  const mail = lowStockEmail({ shopName: identity.fromName || "Storelib", items, inventoryUrl: `https://${getMainDomain()}/app/inventory?filter=low` })
  await holdLease(lease)
  const sent = await sendEmail({ from: buildFromHeader("Storelib"), to, subject: mail.subject, html: mail.html, text: mail.text, headers: { "X-Storelib-Notification": "LOW_STOCK" } })
  if (!sent.success) throw new Error(sent.error || "Email not sent")
}

/**
 * A return asked for, an order the buyer cancelled, a parcel the carrier
 * couldn't deliver, a payment that failed: to the seller, in Storelib's
 * look (lib/notify/seller-commerce.ts), when they have sales emails on in
 * Settings › Notifications.
 */
async function sendSellerEmail(db: Db, p: Record<string, any>, lease?: LeaseCheck): Promise<void> {
  const kind = sellerKindForEvent(String(p.event ?? ""))
  if (!kind) return
  const co = await loadCheckout(db, p.checkoutId)
  const { data: creator } = await db.from("creators").select("user_id").eq("id", co.creator_id).maybeSingle()
  const userId: string | null = creator?.user_id ?? null
  const [{ allowed }, { entryFor }, { preferencesUrl }] = await Promise.all([import("@/lib/notify/preferences"), import("@/lib/notify/registry"), import("@/lib/notify/unsubscribe")])
  if (userId && !(await allowed(db, userId, entryFor("NEW_SALE"), "email"))) return
  const to = await sellerInbox(db, co.creator_id)
  if (!to) return
  const detail = (p.detail && typeof p.detail === "object" ? p.detail : {}) as Record<string, unknown>
  const { data: firstOrder } = await db.from("orders").select("id").eq("checkout_id", co.id).order("created_at", { ascending: true }).limit(1).maybeSingle()
  let lines: { title: string; variantName: string | null; quantity: number; imageUrl: string | null }[] = emailLines(co.lines).map((l) => ({ title: l.title, variantName: l.variantName, quantity: l.quantity, imageUrl: l.imageUrl }))
  let reason: string | null = typeof detail.reason === "string" ? detail.reason : null
  let note: string | null = null
  if (kind === "return_requested") {
    /* The newest return the buyer asked for on this order: its items, reason and note. */
    const { data: r } = await db.from("commerce_returns").select("id, reason, reason_label, customer_note").eq("checkout_id", co.id).eq("status", "requested").order("created_at", { ascending: false }).limit(1).maybeSingle()
    if (r) {
      const { data: items } = await db.from("commerce_return_items").select("order_id, quantity").eq("return_id", r.id)
      const returned = await linesOfOrders(db, co.id, (items ?? []) as { order_id: string; quantity: number }[])
      if (returned.length) lines = returned.map((l) => ({ title: l.title, variantName: l.variantName, quantity: l.quantity, imageUrl: l.imageUrl }))
      reason = r.reason_label ?? r.reason ?? null
      note = r.customer_note ?? null
    }
  }
  if (kind === "order_cancelled" && !reason) reason = co.cancel_reason ?? null
  if (kind === "delivery_exception" && !reason) reason = p.message ?? null
  /* About one order: transactional, so no Unsubscribe and no List-Unsubscribe header; the footer links Notification settings. */
  const mail = sellerCommerceEmail(
    kind,
    {
      orderId: firstOrder?.id ?? null,
      /* The Orders page's number for the seller, the buyer's reference beside it (lib/orders/order-number-server.ts). */
      orderNumber: (await sellerOrderNumber(db, co.creator_id, { checkoutId: co.id })) ?? orderNumber(co.id),
      buyerReference: orderNumber(co.id),
      buyerName: co.buyer_name,
      buyerEmail: co.buyer_email,
      lines,
      reason,
      note,
      totalCents: co.total_cents,
      refundedCents: co.refunded_cents ?? null,
      currency: co.currency,
      carrier: typeof detail.carrier === "string" ? detail.carrier : null,
      trackingNumber: typeof detail.trackingNumber === "string" ? detail.trackingNumber : typeof detail.tracking_number === "string" ? detail.tracking_number : null,
    },
    { baseUrl: `https://${getMainDomain()}`, preferencesUrl: preferencesUrl() },
  )
  await holdLease(lease)
  const sent = await sendEmail({
    from: buildFromHeader("Storelib"),
    to,
    replyTo: co.buyer_email && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(co.buyer_email) ? co.buyer_email : undefined,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    headers: { "X-Storelib-Notification": `SELLER_${kind.toUpperCase()}` },
  })
  if (!sent.success) throw new Error(sent.error || "Email not sent")
}

/** The partner's own page for this order, where tracking is added (./partner-server.ts), or null without a signing key. */
function partnerPageUrl(checkoutId: string, location: { id: string; email: string | null; forwarding: string | null }): string | null {
  const token = signPartnerLink(checkoutId, location)
  return token ? `https://${getMainDomain()}${PARTNER_PAGE_PREFIX}${token}` : null
}

/** An order that is cancelled, or no longer paid, is not sent to anybody to ship: a job that waited out a failure used to go after the cancellation, with no cancel to follow it. */
function notToShip(co: CheckoutForEmail & { cancelled_at?: string | null }): boolean {
  return !!co.cancelled_at || (!!co.status && co.status !== "paid" && co.status !== "partially_refunded")
}

async function sendSupplierEmail(db: Db, p: Record<string, any>, lease?: LeaseCheck): Promise<void> {
  const co = await loadCheckout(db, p.checkoutId)
  if (notToShip(co)) return
  const { data: loc } = await db.from("inventory_locations").select("id, name, email, forwarding").eq("id", p.locationId).eq("creator_id", co.creator_id).maybeSingle()
  if (!loc?.email) throw new Error("The location has no email address.")
  const identity = await resolveCreatorIdentity(db, co.creator_id)
  const shopName = identity.fromName || "Storelib"
  const lines = emailLines(co.lines.filter((l) => l.location_id === loc.id && l.requires_shipping))
  if (lines.length === 0) return
  const mail = supplierOrderEmail({
    shopName,
    orderNumber: orderNumber(co.id),
    locationName: loc.name,
    lines,
    address: addressOf(co.shipping_address),
    buyerEmail: null,
    deliveryName: co.shipping_rate?.name ?? null,
    note: co.buyer_note,
    trackingLink: partnerPageUrl(co.id, loc),
  })
  await holdLease(lease)
  const sent = await sendEmail({ from: buildFromHeader(shopName), to: loc.email, replyTo: identity.replyTo || identity.sellerEmail || undefined, subject: mail.subject, html: mail.html, text: mail.text })
  if (!sent.success) throw new Error(sent.error || "Email not sent")
  await addOrderEvent(db, { checkoutId: co.id, creatorId: co.creator_id, kind: "fulfillment.forwarded", message: `Order emailed to ${loc.name}`, detail: { location_id: loc.id }, key: `forwarded_email:${co.id}:${loc.id}` })
}

/** POST, to a public https address only, with the socket's own lookup refusing private addresses. */
function postJson(url: string, body: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const req = https.request(
      u,
      { method: "POST", lookup: publicLookup as unknown as net.LookupFunction, headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body).toString(), "user-agent": "Storelib-Webhooks/1.0", ...headers } },
      (res) => {
        res.resume()
        resolve(res.statusCode ?? 0)
      },
    )
    req.setTimeout(10_000, () => req.destroy(new Error("timed out")))
    req.on("error", reject)
    req.end(body)
  })
}

async function deliverWebhook(db: Db, p: Record<string, any>): Promise<void> {
  const co = await loadCheckout(db, p.checkoutId)
  if ((p.event ?? "order.paid") === "order.paid" && notToShip(co)) return
  const { data: integration } = await db.from("commerce_integrations").select("id, config, webhook_secret_ciphertext, status").eq("creator_id", co.creator_id).eq("provider", "custom_webhook").maybeSingle()
  const url = integration?.config?.url as string | undefined
  if (!integration || !url) throw new Error("No webhook address is set.")
  if (!url.startsWith("https://") || publicUrlProblem(url)) throw new Error("The webhook address must be a public https address.")
  const secret = openSecret(integration.webhook_secret_ciphertext)
  if (!secret) throw new Error("The webhook signing secret could not be read. Set it again.")
  const payload = JSON.stringify({
    event: p.event ?? "order.paid",
    created: Math.floor(Date.now() / 1000),
    order: {
      id: co.id,
      number: orderNumber(co.id),
      currency: co.currency,
      total_cents: co.total_cents,
      shipping: co.shipping_rate ? { name: co.shipping_rate.name, price_cents: co.shipping_rate.price_cents } : null,
      address: addressOf(co.shipping_address),
      note: co.buyer_note,
      /* Where this order went, and where to say it shipped: POST signed the same way, with your secret (lib/physical/partner-server.ts). */
      location_id: p.locationId ?? null,
      tracking_endpoint: `https://${getMainDomain()}/api/physical/partner-tracking`,
      lines: co.lines
        .filter((l) => !p.locationId || l.location_id === p.locationId)
        .map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, title: l.title, variant: l.variant_name, sku: l.sku, quantity: l.quantity, requires_shipping: l.requires_shipping })),
    },
  })
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const signature = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex")
  /* A failure is kept on the integration too, so Settings › Integrations shows it, not only the order (round 23). */
  const status = await postJson(url, payload, { "x-storelib-timestamp": timestamp, "x-storelib-signature": `v1=${signature}`, "x-storelib-event": String(p.event ?? "order.paid") }).catch(async (e) => {
    await db.from("commerce_integrations").update({ last_error: `Your webhook could not be reached (${e instanceof Error ? e.message : "no answer"}). Storelib tries again.`.slice(0, 500) }).eq("id", integration.id)
    throw e
  })
  if (status < 200 || status >= 300) {
    await db.from("commerce_integrations").update({ last_error: `Your webhook answered ${status}. Storelib tries again.` }).eq("id", integration.id)
    throw new Error(`Your webhook answered ${status}.`)
  }
  await db.from("commerce_integrations").update({ last_sync_at: new Date().toISOString(), last_error: null, status: "connected" }).eq("id", integration.id)
  await addOrderEvent(db, { checkoutId: co.id, creatorId: co.creator_id, kind: p.event === "order.cancelled" ? "fulfillment.partner_cancelled" : "fulfillment.forwarded", message: p.event === "order.cancelled" ? "Your webhook was told the order is cancelled" : "Order sent to your webhook", detail: p.locationId ? { location_id: String(p.locationId) } : null, key: `forwarded_webhook:${co.id}:${p.locationId ?? ""}:${p.event ?? ""}` })
}

/**
 * Settings › Integrations › Your own system: Send a test. A `ping`, signed
 * exactly as an order is (X-Storelib-Timestamp, X-Storelib-Signature
 * v1=HMAC-SHA256 of "<timestamp>.<body>"), so the seller's system can be
 * checked before a real order arrives. What the address answered, said back.
 */
export async function sendTestWebhook(db: Db, creatorId: string): Promise<{ ok: true; status: number } | { ok: false; error: string }> {
  const { data: integration } = await db.from("commerce_integrations").select("id, config, webhook_secret_ciphertext").eq("creator_id", creatorId).eq("provider", "custom_webhook").maybeSingle()
  const url = integration?.config?.url as string | undefined
  if (!integration || !url) return { ok: false, error: "Save a webhook address first." }
  if (!url.startsWith("https://") || publicUrlProblem(url)) return { ok: false, error: "The webhook address must be a public https address." }
  const secret = openSecret(integration.webhook_secret_ciphertext)
  if (!secret) return { ok: false, error: "The signing secret could not be read. Set it again." }
  const payload = JSON.stringify({ event: "ping", created: Math.floor(Date.now() / 1000), test: true })
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const signature = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex")
  try {
    const status = await postJson(url, payload, { "x-storelib-timestamp": timestamp, "x-storelib-signature": `v1=${signature}`, "x-storelib-event": "ping" })
    const ok = status >= 200 && status < 300
    await db.from("commerce_integrations").update(ok ? { last_sync_at: new Date().toISOString(), last_error: null } : { last_error: `Your webhook answered ${status} to a test.` }).eq("id", integration.id)
    return ok ? { ok: true, status } : { ok: false, error: `Your address answered ${status}. It should answer 2xx.` }
  } catch (e) {
    return { ok: false, error: `Your address could not be reached (${e instanceof Error ? e.message : "no answer"}).` }
  }
}
