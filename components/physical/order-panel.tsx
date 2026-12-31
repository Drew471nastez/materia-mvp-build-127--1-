"use client"

/**
 * ===========================================================================
 *  A PHYSICAL ORDER ON THE ORDERS PAGE: SHIP IT, TRACK IT, TAKE IT BACK
 * ===========================================================================
 * Laid out as Shopify lays out an order that ships, in the order's own
 * columns (app/app/orders/order-detail.tsx) rather than a block of its own:
 *
 *   main column   one Unfulfilled card per place the parcel leaves from,
 *                 with Fulfill items (quantities, tracking number, carrier,
 *                 the email to the buyer); one card per shipment with its
 *                 tracking, Mark as delivered, and in its menu tracking
 *                 changes, a return or cancelling it; the returns, once
 *                 there is one
 *   side column   the shipping address (copied in one press) and the
 *                 delivery the buyer chose and paid for; the buyer's note
 *   timeline      shipped with tracking, delivered, returns, emails and the
 *                 shop's own notes, among the order's other entries
 *                 (lib/orders/timeline physicalEvents)
 *
 * The digital lines of a mixed order keep their own card: only the lines
 * that ship are drawn here. Every action goes to /api/physical/orders/[id]
 * and comes back as the whole order again, so what is drawn is always what
 * the server holds.
 */

import * as React from "react"
import { Check, ClipboardCopy, Clock, Copy, ExternalLink, MapPin, MoreHorizontal, Package, PackageCheck, Plus, Printer, Truck, Undo2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { addressLines } from "@/lib/physical/address"
import { countryName } from "@/lib/checkout/countries"
import { deliveryEstimate } from "@/lib/physical/rates"
import { RETURN_LABEL, canMoveShipment, guessCarrier, leftToShip, orderNumber, trackingUrl as trackingLink } from "@/lib/physical/status"
import { NO_TRACKING, OTHER_CARRIER, carrierOf } from "@/lib/physical/carriers"
import { METHODS, shippedByLabel } from "@/lib/physical/fulfillment"
import { PICKUP_READY_LABEL } from "@/lib/physical/pickup"
import { NOTE_MAX } from "@/lib/physical/notes"
import { CANCELLED_AT_BUYERS_REQUEST, openCancelRequest } from "@/lib/physical/buyer-cancel"
import { HOLD_REASONS, holdOf, partnerSendState, type HoldReason, type PartnerSend } from "@/lib/physical/fulfilment-state"
import type { DeliveryMethod, FulfillmentMethod, FulfillmentStatus, PickupReady, ReturnStatus, ShipmentStatus } from "@/lib/physical/types"
import type { PhysicalHistory } from "@/lib/orders/timeline"
import { reasonLabel } from "@/lib/store/reasons"
import { useReasons } from "@/lib/store/use-reasons"
import { copyText } from "@/lib/platform/copy-text"
import { ResponsiveActionMenu, type ActionMenuItem } from "@/components/ui/responsive-action-menu"
import { TRACKING_LABEL, isTrackingStatus } from "@/lib/physical/tracking/labels"
import { TrackingTimeline, estimatedDay } from "./tracking-timeline"
import { CarrierLogo } from "./carrier-logo"
import { CarrierPicker, carrierOfChoice } from "./carrier-picker"
import { CarrierServices, firstCarrier, ownCarrierLink, rememberCarrier, useCarrierPrefs } from "./carrier-live"
import { StatusBadge, buttonPrimary, buttonSecondary, card, iconButton } from "@/app/(storelib)/app/orders/order-parts"
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, Field, Modal, Notice, SelectInput, TextInput, Toggle, actionKey, api, dateTime, money, peekGet, prefetchGet, useModalPhone } from "./ui"
import { LabelFields, ShipModeSwitch, labelPrintHref, labelsWithoutShipment, shipLabelRequest, useLabelFlow, useOrderLabels, voidLabelRequest, type LabelView } from "./buy-label"
import { tt } from "@/lib/i18n/text"
import { propertyText } from "@/lib/cart-uploads/rules"
import { PRINT_AFTER_MADE_MS, canShareSlip, printProgress, shareSlip } from "@/components/physical/slip-share"
import type { PaymentState } from "@/lib/physical/cash-on-delivery"

export interface PhysicalLine {
  orderId: string
  title: string
  variantName: string | null
  sku: string | null
  imageUrl: string | null
  type: string
  quantity: number
  unitCents: number
  discountCents: number
  requiresShipping: boolean
  locationId: string | null
  fulfillmentMethod: FulfillmentMethod | null
  fulfilled: number
  returned: number
  /** Units the shop won't send (round 37, Cancel what's left). */
  closedQuantity?: number
  amountCents: number
  refundedCents: number
  /** The buyer's words for this line from an imported theme's product form (an engraving). */
  properties?: Record<string, string> | null
  /** The store's offers in this line's discount, as the checkout named each saving (lib/physical/checkout-server snapshotLine). */
  offers?: { title: string; savedCents: number }[] | null
  /** The buyer's pictures on this line (lib/cart-uploads), each with an hour's link to show and download it. */
  files?: { property: string; id: string; name: string; width: number | null; height: number | null; url: string | null; downloadUrl?: string | null }[]
}
export interface PhysicalShipment {
  id: string
  status: ShipmentStatus
  carrier: string | null
  trackingNumber: string | null
  trackingUrl: string | null
  shippedAt: string | null
  deliveredAt: string | null
  createdAt: string
  locationId: string | null
  items: { orderId: string; quantity: number }[]
  /** Tracked and never marked delivered 60 days after shipping (lib/physical/unconfirmed-delivery-server.ts). */
  unconfirmedAt?: string | null
  /** The carrier's scans and state when Storelib follows the parcel (lib/physical/tracking); mode off when tracking is not set up yet. */
  checkpoints?: { at: string; status: string; message: string; location: string | null }[]
  tracking?: { mode: "auto" | "paused" | "off"; status: string | null; estimatedDelivery: string | null; checkedAt: string | null; providerName: string | null; error: string | null }
}
interface ReturnRec {
  id: string
  status: string
  reason: string
  requestedBy: string
  customerNote: string | null
  merchantNote: string | null
  createdAt: string
  refundedCents: number
  reasonLabel?: string | null
  /** ship_back, drop_off, or no_return_needed: the buyer keeps it and nothing comes back. */
  method?: string
  items: { id: string; orderId: string; quantity: number; restock: boolean; restockedQuantity: number }[]
}
export interface PhysicalOrder {
  id: string
  status: string
  fulfillmentStatus: FulfillmentStatus
  returnStatus: ReturnStatus
  currency: string
  buyerName: string | null
  buyerPhone: string | null
  totalCents: number
  refundedCents: number
  shippingCents: number
  shippingDiscountCents: number
  address: Record<string, any> | null
  delivery: { name: string; priceCents: number; minDays: number | null; maxDays: number | null; kind?: "ship" | "local"; note?: string | null } | null
  deliveryMethod: DeliveryMethod
  pickup: { locationId: string | null; name: string; address: string[]; instructions: string | null; ready: PickupReady; hours?: string | null } | null
  processingAt: string | null
  buyerNote: string | null
  /** An imported theme's cart attributes: a gift message, a delivery date (SQL part 164). */
  cartAttributes?: Record<string, string>
  merchantNote: string | null
  cancelledAt: string | null
  /** How it is paid (lib/physical/cash-on-delivery.ts): cash still to collect on delivery, or collected. */
  payment?: PaymentState
  cashCollectedAt?: string | null
  lines: PhysicalLine[]
  shipments: PhysicalShipment[]
  returns: ReturnRec[]
  events: { id: number; kind: string; message: string; actor: string; createdAt: string; detail?: Record<string, unknown> | null }[]
}
interface Loc {
  id: string
  name: string
}

/* ─── The order, read and acted on ───────────────────────────────────── */

const pathOf = (orderRowId: string) => `/api/physical/orders/${encodeURIComponent(orderRowId)}`

/**
 * One physical order, by any of its lines' ids: what a row press already
 * read (./ui prefetchGet, from app/app/orders/order-prefetch) on the first
 * frame, then the server's answer. `act` sends one action and draws the
 * order that comes back. A refund made with the Orders page's own dialog
 * bumps `revision`, and the order catches up with it.
 */
export function usePhysicalOrder(orderRowId: string | null, revision = 0) {
  const [data, setData] = React.useState<{ id: string; order: PhysicalOrder; locations: Loc[] } | null>(() => {
    const kept = orderRowId ? peekGet<{ order: PhysicalOrder; locations: Loc[] }>(pathOf(orderRowId)) : null
    return kept && orderRowId ? { id: orderRowId, ...kept } : null
  })
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!orderRowId) return
    let alive = true
    setError(null)
    const kept = peekGet<{ order: PhysicalOrder; locations: Loc[] }>(pathOf(orderRowId))
    setData((d) => (d?.id === orderRowId ? d : kept ? { id: orderRowId, ...kept } : null))
    void api<{ order: PhysicalOrder; locations: Loc[] }>(pathOf(orderRowId)).then((r) => {
      if (!alive) return
      if (r.ok) setData({ id: orderRowId, order: r.data.order, locations: r.data.locations })
      else setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [orderRowId])

  const order = orderRowId && data?.id === orderRowId ? data.order : null
  const orderId = order?.id ?? null
  React.useEffect(() => {
    if (revision === 0 || !orderId) return
    void api<{ order: PhysicalOrder }>(pathOf(orderId), { body: { action: "refunded" } }).then((r) => {
      if (r.ok) setData((d) => (d && d.order.id === r.data.order.id ? { ...d, order: r.data.order } : d))
    })
  }, [revision]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = React.useCallback(
    async (body: Record<string, unknown>): Promise<string | null> => {
      if (!orderId) return tt("The order is still loading.")
      setBusy(true)
      const r = await api<{ order: PhysicalOrder }>(pathOf(orderId), { body })
      setBusy(false)
      if (!r.ok) return r.error
      if (r.data.order) setData((d) => (d ? { ...d, order: r.data.order } : d))
      return null
    },
    [orderId],
  )

  /* An order that came back from elsewhere (Buy a label, ./buy-label.tsx), drawn as the server holds it. */
  const replace = React.useCallback((next: PhysicalOrder | null | undefined) => {
    if (next) setData((d) => (d && d.order.id === next.id ? { ...d, order: next } : d))
  }, [])

  return { order, locations: order && data ? data.locations : [], error, setError, busy, act, replace }
}
export type PhysicalOrderState = ReturnType<typeof usePhysicalOrder>

/** Read ahead of a row press (app/app/orders/order-prefetch), so the order draws whole on its first frame. */
export function prefetchPhysicalOrder(orderRowId: string): void {
  prefetchGet([pathOf(orderRowId)])
}

/** What the order's timeline draws from a physical order (lib/orders/timeline physicalEvents). */
export function historyOf(order: PhysicalOrder): PhysicalHistory {
  return { pickup: order.deliveryMethod === "pickup", shipments: order.shipments, events: order.events }
}

/* ─── Main column: to fulfil, shipments, returns ─────────────────────── */

const lineName = (l: PhysicalLine) => `${l.title}${l.variantName ? `, ${l.variantName}` : ""}`
const countLabel = (n: number) => tt("{n, plural, one {# item} other {# items}}", { n })

type Dialog = { fulfil: { lines: string[]; locationId: string | null } } | { tracking: PhysicalShipment } | "return" | "cancel" | "cancel_rest" | "hold" | null

export function PhysicalFulfillment({
  state,
  number: shown,
  className,
  onNotice,
  onRefund,
  onRefundAll,
}: {
  state: PhysicalOrderState
  /** The order's number on the Orders page (#1004), for each shipment's own (#1004-F1). */
  number?: number
  className?: string
  onNotice?: (message: string) => void
  /** Opens the order's Refund dialog: a received return offers it, and the refund is counted on that return (noteRefund). */
  onRefund?: (() => void) | null
  /** Refunds every paid line in full, through the Orders page's own refund: a buyer's cancel request said yes to. Absent for a team member. */
  onRefundAll?: (() => Promise<string>) | null
}) {
  const { order, locations, error, setError, busy, act, replace } = state
  const [dialog, setDialog] = React.useState<Dialog>(null)
  const phone = useModalPhone()
  /* Labels bought with Shippo or EasyPost, read again whenever a shipment comes or goes: printed and voided from the shipment's card. */
  /* Read on an order with no shipment too: a label bought whose items never got marked shipped is still on it. */
  const [labels, setLabels] = useOrderLabels(order?.id ?? null, order ? ["order", ...order.shipments.map((x) => `${x.id}:${x.status}`)].join(",") : "")

  if (!order) {
    if (error) return <Notice className={className}>{error}</Notice>
    return (
      <section className={cn(card, "min-w-0 px-4 py-3.5", className)} aria-busy="true" data-physical-loading="">
        <div className="h-[22px] w-28 animate-pulse rounded-[7px] bg-[#f1f2f4]" />
        <div className="mt-4 flex items-center gap-3">
          <div className="h-11 w-11 animate-pulse rounded-lg bg-[#f1f2f4]" />
          <div className="h-3 flex-1 animate-pulse rounded bg-[#f1f2f4]" />
        </div>
        <div className="mt-4 ml-auto h-8 w-28 animate-pulse rounded-lg bg-[#f1f2f4]" />
      </section>
    )
  }

  const pickup = order.deliveryMethod === "pickup"
  const request = openCancelRequest(order)
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? null
  /* What is left to ship (lib/physical/status leftToShip): a line refunded in full before it shipped is not. */
  const unfulfilled = order.lines.filter((l) => leftToShip(l) > 0)
  /* Who sends what, and from where: one card per method and place, each fulfilled on its own. */
  const groups = new Map<string, { method: FulfillmentMethod; locationId: string | null; lines: PhysicalLine[] }>()
  for (const l of unfulfilled) {
    const method = pickup ? "self" : (l.fulfillmentMethod ?? "self")
    const key = `${method}:${pickup ? "pickup" : (l.locationId ?? "")}`
    const g = groups.get(key) ?? { method, locationId: pickup ? (order.pickup?.locationId ?? null) : l.locationId, lines: [] }
    g.lines.push(l)
    groups.set(key, g)
  }
  const canFulfil = !order.cancelledAt && order.status !== "refunded" && order.status !== "pending"
  const returnable = order.status !== "refunded" && order.lines.some((l) => (l.requiresShipping ? l.fulfilled : l.quantity) - l.returned > 0)
  const run = async (body: Record<string, unknown>, done?: string) => {
    const e = await act(body)
    setError(e)
    if (!e && done) onNotice?.(done)
  }
  const live = order.shipments.filter((s) => s.status !== "cancelled")
  const groupsEmpty = groups.size === 0
  const firstLive = live[0] ? order.shipments.indexOf(live[0]) : -1
  /*
    PACKING SLIP: a page the server draws (app/api/physical/orders/[id]/packing-slip). On a computer it prints from a
    frame over this order; on a phone the menu's row is a link to it, with Back and Print, because a window opened once
    the sheet has closed is what a phone's pop-up rule blocks (it used to do nothing there).
  */
  const slip = (q: { f?: string; loc?: string | null; summary?: boolean }): ActionMenuItem => {
    const params = new URLSearchParams()
    if (q.f) params.set("f", q.f)
    if (q.loc) params.set("loc", q.loc)
    /* The order summary: the whole order's slip with each price and the totals, to print or save as a PDF. */
    if (q.summary) params.set("prices", "1")
    const qs = params.toString()
    const href = `/api/physical/orders/${encodeURIComponent(order.id)}/packing-slip${qs ? `?${qs}` : ""}`
    const label = q.summary ? tt("Order summary") : tt("Packing slip")
    /* Round 23: where a PDF can go to the share sheet (the iOS app, a phone's browser), it goes there (components/physical/slip-share). */
    if (canShareSlip()) return { label, icon: <Printer className="h-4 w-4" />, onClick: () => void shareSlip(href) }
    return phone
      ? { label, icon: <Printer className="h-4 w-4" />, href }
      : { label, icon: <Printer className="h-4 w-4" />, onClick: () => void printSlip(href).then((e) => e && setError(e)) }
  }
  const summaryOn = (where: "group" | "shipment", index: number) => (where === "group" ? index === 0 : groupsEmpty && index === firstLive)
  const number = (s: PhysicalShipment) => `${shown ? `#${shown}` : orderNumber(order.id)}-F${order.shipments.indexOf(s) + 1}`
  /* Void a label not used yet: refunded by the provider, and its shipment, if it has one, cancelled. */
  const voidOne = async (label: LabelView) => {
    if (!window.confirm(tt("Void this {providerName} label? {cost} is refunded once the carrier agrees it wasn't used, and the items go back to unfulfilled.", { providerName: label.providerName, cost: label.cost }))) return
    const r = await voidLabelRequest(order.id, label.id)
    if (r.ok === false) return setError(r.error)
    replace(r.order)
    setLabels(labels.map((l) => (l.id === r.label.id ? r.label : l)))
    onNotice?.(r.label.status === "voided" ? tt("Label voided and refunded") : tt("Label void requested"))
  }
  const loose = labelsWithoutShipment(labels, order.shipments)
  const anyToShip = order.lines.some((l) => leftToShip(l) > 0)
  /* Hold fulfillment (lib/physical/fulfilment-state.ts): nothing ships or goes to a partner until it is released. */
  const hold = order.cancelledAt ? null : holdOf(order.events)

  return (
    <div className={cn("grid min-w-0 gap-4", className)} data-physical-order="">
      {hold && anyToShip ? (
        <section className={cn(card, "min-w-0 px-4 py-3.5")} data-order-hold={hold.reason}>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="attention">{tt("On hold")}</StatusBadge>
            <span className="text-[12px] text-[#6b7280]">{dateTime(hold.at)}</span>
          </div>
          <p className="mt-2 text-[13.5px] leading-5 text-[#1a1a2e]">{tt(hold.label)}</p>
          {hold.note ? <p className="mt-0.5 text-[13px] leading-5 text-[#6b7280]">{hold.note}</p> : null}
          <div className="mt-3 flex justify-end">
            <button type="button" className={cn(buttonPrimary, "h-9 sm:h-8")} disabled={busy} data-release-hold="" onClick={() => void run({ action: "release_hold" }, tt("Hold released"))}>
              {tt("Release hold")}
            </button>
          </div>
        </section>
      ) : null}

      {order.cancelledAt ? (
        <Notice tone="gray">
          {order.payment === "cod_due" ? tt("This order was cancelled and its stock released. It was to be paid in cash on delivery, so there is nothing to refund.") : tt("This order was cancelled and its stock released. Refund the payment with Refund if you haven't.")}
        </Notice>
      ) : null}

      {/* Paid in cash when it arrives (lib/physical/cash-on-delivery.ts): the shop marks the cash received here. */}
      {!order.cancelledAt && order.payment === "cod_due" ? (
        <section className={cn(card, "min-w-0 px-4 py-3.5")} data-cash-due="">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="attention">{tt("Cash on delivery")}</StatusBadge>
          </div>
          <p className="mt-2 text-[13.5px] leading-5 text-[#1a1a2e]">
            {pickup ? tt("{amount} to collect when it's picked up.", { amount: money(order.totalCents - order.refundedCents, order.currency) }) : tt("{amount} to collect when it's delivered.", { amount: money(order.totalCents - order.refundedCents, order.currency) })}
          </p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {/* The buyer would not pay, or it could not be delivered: nothing to refund, and what went out comes back as a return. */}
            <button
              type="button"
              className={cn(buttonSecondary, "h-9 sm:h-8")}
              disabled={busy}
              data-cash-refused=""
              onClick={() => {
                if (!window.confirm(pickup ? tt("Mark this order as not picked up? It is cancelled, nothing is refunded, and its stock goes back.") : tt("Mark this order as refused on delivery? It is cancelled, nothing is refunded, and what was sent comes back as a return."))) return
                void run({ action: "cash_refused" }, tt("Marked as refused"))
              }}
            >
              {pickup ? tt("Not picked up") : tt("Refused on delivery")}
            </button>
            <button
              type="button"
              className={cn(buttonPrimary, "h-9 sm:h-8")}
              disabled={busy}
              data-cash-collected=""
              onClick={() => {
                if (!window.confirm(tt("Mark this order as paid? Only do this once you have the cash."))) return
                void run({ action: "cash_collected" }, tt("Marked as paid"))
              }}
            >
              {tt("Mark as paid")}
            </button>
          </div>
        </section>
      ) : null}
      {order.payment === "cod_collected" && order.cashCollectedAt ? (
        <p className="px-1 text-[13px] leading-5 text-[#6b7280]" data-cash-paid="">
          {tt("Paid in cash on {date}", { date: dateTime(order.cashCollectedAt) })}
        </p>
      ) : null}

      {/* The buyer pressed Cancel order on their order page (lib/physical/buyer-cancel.ts): the shop's answer, here. */}
      {request ? (
        <section className={cn(card, "min-w-0 px-4 py-3.5")} data-cancel-request="">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="attention">{tt("Cancel requested")}</StatusBadge>
            <span className="text-[12px] text-[#6b7280]">{dateTime(request.at)}</span>
          </div>
          <p className="mt-2 text-[13.5px] leading-5 text-[#1a1a2e]">{order.buyerName?.trim() || tt("The buyer")} {tt("asked to cancel this order before it ships. Don't send it yet.")}</p>
          {request.reason ? <p className="mt-1 text-[13px] leading-5 text-[#6b7280]">{tt("Reason: {reason}", { reason: request.reason })}</p> : null}
          {order.events.some((e) => e.kind === "fulfillment.forwarded") ? <p className="mt-1 text-[13px] leading-5 text-[#b45309]">{tt("It was already sent to your print partner. Cancel it there too.")}</p> : null}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" className={cn(buttonSecondary, "h-9 sm:h-8")} disabled={busy} data-cancel-keep="" onClick={() => void run({ action: "cancel_decline" }, tt("Order kept. Let the buyer know you're sending it."))}>
              {tt("Keep order")}
            </button>
            <button
              type="button"
              className={cn(buttonPrimary, "h-9 sm:h-8")}
              disabled={busy}
              data-cancel-approve=""
              onClick={async () => {
                if (!window.confirm(onRefundAll ? tt("Cancel this order and refund the buyer in full? Its stock goes back on sale.") : tt("Cancel this order? Its stock goes back on sale. The owner refunds it."))) return
                const e = await act({ action: "cancel", reason: CANCELLED_AT_BUYERS_REQUEST })
                if (e) return setError(e)
                onNotice?.(onRefundAll ? await onRefundAll() : tt("Order cancelled. The buyer was emailed."))
              }}
            >
              {onRefundAll ? tt("Cancel and refund") : tt("Cancel order")}
            </button>
          </div>
        </section>
      ) : null}

      {[...groups.values()].map((g, gi) => {
        const left = g.lines.reduce((n, l) => n + leftToShip(l), 0)
        const from = pickup ? tt("Pickup at {value}", { value: order.pickup?.name ?? tt("your location") }) : g.method === "self" ? (locName(g.locationId) ? tt("Ships from {name}", { name: locName(g.locationId) }) : tt("Shipped by you")) : shippedByLabel(g.method, locName(g.locationId))
        const menu: ActionMenuItem[] = [
          slip({ loc: pickup ? null : g.locationId }),
          ...(summaryOn("group", gi) ? [slip({ summary: true })] : []),
          ...(gi === 0 && canFulfil && live.length === 0
            ? [order.processingAt
                ? { label: tt("Back to unfulfilled"), icon: <Undo2 className="h-4 w-4" />, onClick: () => void run({ action: "processing", on: false }) }
                : { label: tt("Mark as in progress"), icon: <Clock className="h-4 w-4" />, onClick: () => void run({ action: "processing", on: true }, tt("Marked as in progress")) }]
            : []),
          ...(gi === 0 && canFulfil && !hold ? [{ label: tt("Hold fulfillment"), icon: <Clock className="h-4 w-4" />, onClick: () => setDialog("hold") }] : []),
          ...(gi === 0 && !order.cancelledAt && live.length === 0 ? [{ label: tt("Cancel order"), icon: <X className="h-4 w-4" />, variant: "destructive" as const, separatorBefore: true, onClick: () => setDialog("cancel") }] : []),
          /* Round 37: part of it went out and the rest won't. Without this the order sat at Partially fulfilled, its stock held, for good. */
          ...(gi === 0 && !order.cancelledAt && live.length > 0 ? [{ label: tt("Cancel what's left"), icon: <X className="h-4 w-4" />, variant: "destructive" as const, separatorBefore: true, onClick: () => setDialog("cancel_rest") }] : []),
        ]
        const sendState = g.method !== "self" && !pickup ? partnerSendState(order.events, g.locationId) : null
        return (
          <section key={`${g.method}:${g.locationId}`} className={cn(card, "min-w-0")} data-ship-group={g.method} data-unfulfilled-card="">
            <CardTop
              badge={<StatusBadge tone="attention">{hold ? tt("On hold") : order.processingAt ? tt("In progress") : tt("Unfulfilled")}</StatusBadge>}
              count={left}
              sub={from}
              menu={<CardMenu title={tt("Unfulfilled")} items={menu} />}
            />
            <ul className="mx-4 mt-2 divide-y divide-[#f0f1f3] border-y border-[#f0f1f3]">
              {g.lines.map((l) => (
                <LineRow key={l.orderId} line={l} quantity={leftToShip(l)} currency={order.currency} />
              ))}
            </ul>
            {g.method !== "self" && !pickup ? <PartnerSendLine state={sendState} fallback={METHODS[g.method].afterSale} currency={order.currency} place={locName(g.locationId)} /> : null}
            <div className="flex flex-wrap justify-end gap-2 px-4 py-3">
              {/* The partner never got it (refused, or every try failed): sent again from here once the reason is fixed. */}
              {sendState?.state === "failed" && canFulfil && !hold && g.locationId ? (
                <button type="button" className={cn(buttonSecondary, "h-9 sm:h-8")} disabled={busy} data-partner-resend="" onClick={() => void run({ action: "resend", locationId: g.locationId }, tt("Sending it again"))}>
                  {tt("Send again")}
                </button>
              ) : null}
              <button
                type="button"
                className={cn(buttonPrimary, "h-9 sm:h-8")}
                onClick={() => setDialog({ fulfil: { lines: g.lines.map((l) => l.orderId), locationId: g.locationId } })}
                disabled={busy || !canFulfil || !!hold}
                data-fulfil=""
              >
                {pickup ? tt("Mark ready for pickup") : tt("Fulfill items")}
              </button>
            </div>
          </section>
        )
      })}

      {order.shipments.map((s) => {
        const items = s.items.reduce((n, i) => n + i.quantity, 0)
        const cancelled = s.status === "cancelled"
        const delivered = s.status === "delivered"
        const problem = s.status === "failed"
        const badge = cancelled ? (
          <StatusBadge tone="neutral">{tt("Cancelled")}</StatusBadge>
        ) : problem ? (
          <StatusBadge tone="critical">{tt("Delivery problem")}</StatusBadge>
        ) : s.unconfirmedAt && !delivered ? (
          <StatusBadge tone="attention">{tt("Delivery not confirmed")}</StatusBadge>
        ) : delivered ? (
          <StatusBadge tone="success">{pickup ? tt("Picked up") : tt("Delivered")}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{pickup ? tt("Ready for pickup") : tt("Fulfilled")}</StatusBadge>
        )
        const transit = s.status === "in_transit" ? tt("In transit") : s.status === "out_for_delivery" ? tt("Out for delivery") : s.status === "failed" ? tt("Delivery problem") : null
        const label = labels.find((l) => l.fulfillmentId === s.id && l.status !== "voided") ?? null
        const labelUnused = !!label && (label.status === "purchased" || label.status === "void_rejected") && (s.status === "shipped" || s.status === "pending" || s.status === "submitted")
        const menu: ActionMenuItem[] = cancelled
          ? []
          : [
              ...(label && labelPrintHref(label) && label.status === "purchased" ? [{ label: tt("Print label"), icon: <Printer className="h-4 w-4" />, onClick: () => window.open(labelPrintHref(label)!, "_blank", "noopener") }] : []),
              ...(label?.invoiceUrl && label.status === "purchased" ? [{ label: tt("Print customs invoice"), icon: <Printer className="h-4 w-4" />, onClick: () => window.open(label.invoiceUrl!, "_blank", "noopener") }] : []),
              ...(labelUnused ? [{ label: tt("Void label"), icon: <X className="h-4 w-4" />, onClick: () => void voidOne(label!) }] : []),
              /* A delivered parcel can still have its number corrected (a typo found later): the record is fixed, the buyer is not emailed again. */
              ...(!pickup ? [{ label: delivered ? tt("Correct tracking") : s.trackingNumber ? tt("Edit tracking") : tt("Add tracking"), icon: <Truck className="h-4 w-4" />, onClick: () => setDialog({ tracking: s }) }] : []),
              /* Where the parcel is, set by hand when no carrier reports it: each step a buyer reads on their order page, the last two emailed. */
              ...(!pickup && (s.status === "shipped" || s.status === "submitted" || s.status === "pending" || s.status === "failed") ? [{ label: tt("Mark as in transit"), icon: <Truck className="h-4 w-4" />, onClick: () => void run({ action: "shipment", fulfillmentId: s.id, status: "in_transit" }, tt("Marked as in transit")) }] : []),
              ...(!pickup && (s.status === "shipped" || s.status === "submitted" || s.status === "pending" || s.status === "in_transit" || s.status === "failed") ? [{ label: tt("Mark as out for delivery"), icon: <Truck className="h-4 w-4" />, onClick: () => void run({ action: "shipment", fulfillmentId: s.id, status: "out_for_delivery" }, tt("Marked as out for delivery. The buyer was emailed.")) }] : []),
              ...(!pickup && !delivered && s.status !== "failed" ? [{ label: tt("Report a delivery problem"), icon: <X className="h-4 w-4" />, onClick: () => { if (window.confirm(tt("Mark this package as having a delivery problem? The buyer sees it on their order page."))) void run({ action: "shipment", fulfillmentId: s.id, status: "failed" }, tt("Marked as a delivery problem")) } }] : []),
              /* Courier tracking moves this shipment by itself; the seller can stop that for this one parcel and set it by hand. */
              ...(!pickup && !delivered && s.tracking?.mode === "auto" ? [{ label: tt("Pause automatic updates"), icon: <Clock className="h-4 w-4" />, onClick: () => void run({ action: "tracking_auto", fulfillmentId: s.id, on: false }, tt("Automatic updates paused for this package")) }] : []),
              ...(!pickup && !delivered && s.tracking?.mode === "paused" ? [{ label: tt("Resume automatic updates"), icon: <Clock className="h-4 w-4" />, onClick: () => void run({ action: "tracking_auto", fulfillmentId: s.id, on: true }, tt("Automatic updates on again")) }] : []),
              ...(returnable ? [{ label: tt("Start return"), icon: <Undo2 className="h-4 w-4" />, onClick: () => setDialog("return") }] : []),
              slip({ f: s.id }),
              ...(summaryOn("shipment", order.shipments.indexOf(s)) ? [slip({ summary: true })] : []),
              /* Only while the parcel is still with the shop (lib/physical/status canMoveShipment): one the carrier has comes back as a return. */
              ...(canMoveShipment(s.status, "cancelled")
                ? [{
                    label: pickup ? tt("Not ready after all") : tt("Cancel fulfillment"),
                    icon: <X className="h-4 w-4" />,
                    variant: "destructive" as const,
                    separatorBefore: true,
                    onClick: () => {
                      /* A bought label stays on the order after this, to ship with again or void: said, so its cost isn't forgotten. */
                      const ask = pickup ? tt("Undo ready for pickup? The items go back to unfulfilled.") : labelUnused ? tt("Cancel this fulfillment? Its items go back to unfulfilled and back in stock. The {providerName} label stays on the order: ship with it again, or void it to get {cost} back.", { providerName: label!.providerName, cost: label!.cost }) : tt("Cancel this fulfillment? Its items go back to unfulfilled and back in stock.")
                      if (!window.confirm(ask)) return
                      void run({ action: "shipment", fulfillmentId: s.id, status: "cancelled", notifyBuyer: false }, tt("Fulfillment cancelled"))
                    },
                  }]
                : []),
            ]
        return (
          <section key={s.id} className={cn(card, "min-w-0", cancelled && "opacity-60")} data-shipment={s.status}>
            <CardTop badge={badge} count={items} sub={[number(s), s.shippedAt ? dateTime(s.shippedAt) : null, locName(s.locationId)].filter(Boolean).join(" · ")} menu={menu.length ? <CardMenu title={number(s)} items={menu} /> : null} />
            {!pickup && !cancelled ? <TrackingRow shipment={s} transit={problem ? null : transit} onAdd={() => setDialog({ tracking: s })} onNotice={onNotice} /> : null}
            {!pickup && !cancelled && s.tracking ? <CarrierUpdates shipment={s} /> : null}
            {label && !cancelled ? (
              <p className="mx-4 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] leading-[18px] text-[#6b7280]" data-shipment-label={label.status}>
                <span>
                  {tt("{providerName} label · {cost} your cost", { providerName: label.providerName, cost: label.cost })}{label.testMode ? tt(" · test") : ""}
                  {label.status === "void_pending" ? tt(" · void requested") : label.status === "void_rejected" ? tt(" · void refused") : ""}
                </span>
                {labelPrintHref(label) && label.status === "purchased" ? (
                  <a href={labelPrintHref(label)!} target="_blank" rel="noopener noreferrer" className="-my-[7px] inline-flex h-8 items-center gap-1 font-medium text-[#1a1a2e] underline-offset-2 hover:underline" data-shipment-label-print="">
                    <Printer className="h-3.5 w-3.5" aria-hidden />
                    {tt("Print label")}
                  </a>
                ) : null}
                {label.invoiceUrl && label.status === "purchased" ? (
                  <a href={label.invoiceUrl} target="_blank" rel="noopener noreferrer" className="-my-[7px] inline-flex h-8 items-center font-medium text-[#1a1a2e] underline-offset-2 hover:underline" data-shipment-label-invoice="">
                    {tt("Print customs invoice")}
                  </a>
                ) : null}
              </p>
            ) : null}
            {/* What the buyer reads on their order page and in the Delivery problem email, said here in the shop's words, with the next step. */}
            {problem ? (
              <p className="mx-4 mt-2 rounded-lg bg-[#fef3f2] px-3 py-2 text-[12.5px] leading-[18px] text-[#b42318]" data-delivery-problem="">
                {tt("The carrier reported a problem delivering this package. The buyer sees it and gets the Delivery problem email. Contact them or the carrier, then mark it in transit or delivered when it moves.")}
              </p>
            ) : null}
            {s.unconfirmedAt && !delivered && !problem && !cancelled ? (
              <p className="mx-4 mt-2 rounded-lg bg-[#fffaeb] px-3 py-2 text-[12.5px] leading-[18px] text-[#93370d]" data-delivery-unconfirmed="">
                {tt("Shipped 60 days ago and never marked delivered. Check with the carrier or the buyer, then mark it delivered or report a delivery problem.")}
              </p>
            ) : null}
            {pickup && !cancelled && order.pickup ? <p className="px-4 pt-2 text-[13px] text-[#4b5563]">{tt("At {name}", { name: order.pickup.name })}</p> : null}
            <ul className="mx-4 mt-2 divide-y divide-[#f0f1f3] border-y border-[#f0f1f3]">
              {s.items.map((i) => {
                const l = order.lines.find((x) => x.orderId === i.orderId)
                return l ? <LineRow key={i.orderId} line={l} quantity={i.quantity} currency={order.currency} /> : null
              })}
            </ul>
            {!cancelled && !delivered ? (
              <div className="flex justify-end px-4 py-3">
                <button
                  type="button"
                  className={cn(buttonSecondary, "h-9 sm:h-8")}
                  disabled={busy}
                  data-mark-delivered=""
                  onClick={() => void run({ action: "shipment", fulfillmentId: s.id, status: "delivered" }, pickup ? tt("Marked as picked up") : tt("Marked as delivered"))}
                >
                  {pickup ? <Check className="h-3.5 w-3.5" /> : <PackageCheck className="h-3.5 w-3.5" />}
                  {pickup ? tt("Mark picked up") : tt("Mark as delivered")}
                </button>
              </div>
            ) : delivered && s.deliveredAt ? (
              <p className="px-4 py-3 text-[12px] text-[#6b7280]">
                {pickup ? tt("Picked up") : tt("Delivered")} {dateTime(s.deliveredAt)}
              </p>
            ) : (
              <div className="h-3" />
            )}
          </section>
        )
      })}

      {/* A bought label with no live shipment (its shipment cancelled, or saving it failed after the purchase): printed, shipped with or voided from here. */}
      {loose.map((l) => (
        <section key={l.id} className={cn(card, "min-w-0")} data-label-loose={l.status}>
          <div className="flex min-h-8 items-center gap-2 px-4 pt-3">
            <StatusBadge tone="attention">{tt("Label not on a shipment")}</StatusBadge>
          </div>
          <div className="mx-4 mt-2 flex items-center gap-2.5 rounded-lg bg-[#f7f7f8] py-1.5 pl-1.5 pr-3">
            <CarrierLogo carrier={l.carrier} size={28} decorative={!!l.carrier} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium text-[#1a1a2e]">
                {[l.carrier, l.service].filter(Boolean).join(" ")}
                {l.trackingNumber ? <span className="ml-1 font-mono text-[12px] font-normal">{l.trackingNumber}</span> : null}
              </p>
              <p className="text-[11.5px] text-[#6b7280]">
                {tt("{providerName} label · {cost} your cost", { providerName: l.providerName, cost: l.cost })}
                {l.testMode ? tt(" · test") : ""}
                {l.status === "void_rejected" ? tt(" · void refused") : ""}
              </p>
            </div>
          </div>
          <p className="mx-4 mt-2 text-[12.5px] leading-[18px] text-[#6b7280]">{anyToShip && l.status === "purchased" ? tt("Its items aren't marked shipped. Ship them with it, or void it to get the money back.") : tt("Nothing on this order is waiting for it. Void it to get the money back.")}</p>
          <div className="flex flex-wrap justify-end gap-2 px-4 py-3">
            <button type="button" className={cn(buttonSecondary, "h-9 sm:h-8")} disabled={busy} onClick={() => void voidOne(l)} data-label-loose-void="">
              {tt("Void label")}
            </button>
            {labelPrintHref(l) && l.status === "purchased" ? (
              <a href={labelPrintHref(l)!} target="_blank" rel="noopener noreferrer" className={cn(buttonSecondary, "h-9 sm:h-8")} data-label-loose-print="">
                <Printer className="h-3.5 w-3.5" aria-hidden />
                {tt("Print label")}
              </a>
            ) : null}
            {anyToShip && l.status === "purchased" ? (
              <button
                type="button"
                className={cn(buttonPrimary, "h-9 sm:h-8")}
                disabled={busy}
                data-label-loose-ship=""
                onClick={async () => {
                  /* The buyer is emailed only when they never heard of this parcel: a shipment cancelled and sent again with the same label is not news. */
                  const r = await shipLabelRequest(order.id, l.id, !l.fulfillmentId)
                  if (r.ok === false) return setError(r.error)
                  replace(r.order)
                  setLabels(labels.map((x) => (x.id === r.label.id ? r.label : x)))
                  setError(null)
                  onNotice?.(tt("Items marked shipped"))
                }}
              >
                <Truck className="h-3.5 w-3.5" aria-hidden />
                {tt("Ship with this label")}
              </button>
            ) : null}
          </div>
        </section>
      ))}

      {error ? <Notice>{error}</Notice> : null}

      {order.returns.length > 0 ? <ReturnsCard order={order} busy={busy} onRefund={onRefund} onMove={(returnId, status, extra) => void run({ action: "return_move", returnId, status, ...extra })} /> : null}

      {dialog && typeof dialog === "object" && "fulfil" in dialog ? (
        <FulfilDialog
          order={order}
          only={dialog.fulfil.lines}
          from={pickup ? (order.pickup?.name ?? null) : locName(dialog.fulfil.locationId)}
          locationId={dialog.fulfil.locationId}
          onLabel={(next, label) => {
            replace(next)
            setLabels([...labels.filter((l) => l.id !== label.id), label])
            onNotice?.(tt("Label bought. The items are marked shipped."))
          }}
          onLabelKept={(label) => setLabels([...labels.filter((l) => l.id !== label.id), label])}
          onClose={() => setDialog(null)}
          onSubmit={async (body) => {
            const e = await act({ action: "fulfil", locationId: dialog.fulfil.locationId, ...body })
            if (!e) {
              setDialog(null)
              onNotice?.(pickup ? tt("Marked ready for pickup") : tt("Items fulfilled"))
            }
            return e
          }}
        />
      ) : null}
      {dialog === "return" ? <ReturnDialog order={order} onClose={() => setDialog(null)} onSubmit={async (body) => { const e = await act({ action: "return", ...body }); if (!e) { setDialog(null); onNotice?.(tt("Return opened")) } return e }} /> : null}
      {dialog === "hold" ? <HoldDialog onClose={() => setDialog(null)} onSubmit={async (reason, note) => { const e = await act({ action: "hold", reason, note }); if (!e) { setDialog(null); onNotice?.(tt("Fulfillment on hold")) } return e }} /> : null}
      {dialog === "cancel_rest" ? <CancelDialog rest onClose={() => setDialog(null)} onSubmit={async (reason) => { const e = await act({ action: "cancel_rest", reason }); if (!e) { setDialog(null); onNotice?.(tt("The rest was cancelled and its stock released")) } return e }} /> : null}
      {dialog === "cancel" ? <CancelDialog onClose={() => setDialog(null)} onSubmit={async (reason) => { const e = await act({ action: "cancel", reason }); if (!e) { setDialog(null); onNotice?.(tt("Order cancelled")) } return e }} /> : null}
      {dialog && typeof dialog === "object" && "tracking" in dialog ? <TrackingDialog shipment={dialog.tracking} country={typeof order.address?.country === "string" ? order.address.country : null} onClose={() => setDialog(null)} onSubmit={async (body) => { const e = await act({ action: "shipment", fulfillmentId: dialog.tracking.id, ...body }); if (!e) { setDialog(null); onNotice?.(tt("Tracking saved")) } return e }} /> : null}
    </div>
  )
}

function CardTop({ badge, count, sub, menu }: { badge: React.ReactNode; count: number; sub: string; menu: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 px-4 pt-3">
      <div className="min-w-0">
        <div className="flex min-h-8 items-center gap-2">
          {badge}
          <span className="text-[12px] tabular-nums text-[#6b7280]">{countLabel(count)}</span>
        </div>
        <p className="truncate text-[12px] leading-4 text-[#6b7280]">{sub}</p>
      </div>
      {menu}
    </div>
  )
}

function CardMenu({ title, items }: { title: string; items: ActionMenuItem[] }) {
  return (
    <ResponsiveActionMenu
      title={title}
      items={items}
      menuWidth="w-52"
      trigger={
        <button type="button" aria-label={`${title}: more actions`} className={cn(iconButton, "-mr-1.5 shrink-0")}>
          <MoreHorizontal className="h-4 w-4" />
        </button>
      }
    />
  )
}

/** The carrier and number, the link to follow it, and a copy of the number: what a shop is asked for most. */
function TrackingRow({ shipment: s, transit, onAdd, onNotice }: { shipment: PhysicalShipment; transit: string | null; onAdd: () => void; onNotice?: (m: string) => void }) {
  if (!s.trackingNumber) {
    return (
      <div className="mx-4 mt-2 flex items-center justify-between gap-3 rounded-lg bg-[#f7f7f8] px-3 py-2">
        <span className="text-[12px] text-[#6b7280]">{transit ? tt("{transit}, no tracking number", { transit }) : tt("No tracking number")}</span>
        <button type="button" onClick={onAdd} className="text-[12px] font-medium text-[#1a1a2e] underline-offset-2 hover:underline">
          {tt("Add tracking")}
        </button>
      </div>
    )
  }
  return (
    <div className="mx-4 mt-2 flex items-center gap-2.5 rounded-lg bg-[#f7f7f8] py-1 pl-1.5 pr-1" data-tracking="">
      {/* The carrier's own logo (lib/physical/carriers.ts), a neutral mark for one we don't know. */}
      <CarrierLogo carrier={s.carrier} size={28} decorative={!!s.carrier} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] font-medium text-[#1a1a2e]">
          {s.carrier ? `${s.carrier} ` : ""}
          <span className="font-mono text-[12px] font-normal">{s.trackingNumber}</span>
        </p>
        {transit ? <p className="text-[11.5px] text-[#6b7280]">{transit}</p> : null}
      </div>
      <button
        type="button"
        aria-label={tt("Copy tracking number")}
        title={tt("Copy tracking number")}
        className={cn(iconButton, "h-8 w-8 shrink-0")}
        onClick={async () => onNotice?.((await copyText(s.trackingNumber!)) ? tt("Tracking number copied") : tt("Could not copy the tracking number"))}
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
      {s.trackingUrl ? (
        <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className={cn(buttonSecondary, "h-8 shrink-0 px-2.5 text-[12px]")}>
          {tt("Track")}
          <ExternalLink className="h-3 w-3" />
        </a>
      ) : null}
    </div>
  )
}

/**
 * What the carrier says about the parcel (lib/physical/tracking): its state, the estimated delivery and its scans,
 * Updated automatically while Storelib follows it; paused, or not set up yet, said plainly, with the statuses still the
 * seller's to set from the menu.
 */
function CarrierUpdates({ shipment: s }: { shipment: PhysicalShipment }) {
  const t = s.tracking!
  const delivered = s.status === "delivered"
  const said = t.status && isTrackingStatus(t.status) ? TRACKING_LABEL[t.status].label : null
  const eta = delivered ? null : estimatedDay(t.estimatedDelivery)
  const checked = t.checkedAt ? dateTime(t.checkedAt) : null
  if (t.mode === "off") {
    if (delivered) return null
    return (
      <p className="mx-4 mt-2 text-[12px] leading-[17px] text-[#6b7280]" data-tracking-mode="off">
        {tt("Automatic updates turn on when Storelib's tracking is set up. Until then, set the status from the menu.")}
      </p>
    )
  }
  return (
    <div className="mx-4 mt-2" data-tracking-mode={t.mode}>
      <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] leading-[17px] text-[#6b7280]">
        {t.mode === "auto" ? (
          <span className="inline-flex items-center gap-1 font-medium text-[#166534]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" />
            {tt("Updated automatically")}
          </span>
        ) : (
          <span className="font-medium text-[#92400e]">{tt("Automatic updates paused")}</span>
        )}
        {said ? <span>· {said}</span> : t.mode === "auto" && !checked ? <span>· {tt("Checking with the carrier")}</span> : null}
        {eta ? <span>· {tt("Estimated delivery {eta}", { eta })}</span> : null}
        {checked && t.mode === "auto" && !delivered ? <span className="text-[#9ca3af]">· {tt("Checked {checked}", { checked })}</span> : null}
      </p>
      {t.error && t.mode === "auto" && !delivered ? <p className="mt-1 text-[12px] leading-[17px] text-[#92400e]">{tt("The carrier couldn't be read last time: {error} Storelib tries again.", { error: t.error })}</p> : null}
      {s.checkpoints && s.checkpoints.length > 0 ? <TrackingTimeline checkpoints={s.checkpoints} size="seller" className="mt-2 rounded-lg border border-[#f0f1f3] px-3 py-2.5" /> : null}
    </div>
  )
}

function LineRow({ line, quantity, currency }: { line: PhysicalLine; quantity: number; currency: string }) {
  /* What one unit sold for, its share of the line's discount taken off. */
  const unit = line.quantity > 0 ? Math.max(0, Math.round((line.unitCents * line.quantity - (line.discountCents || 0)) / line.quantity)) : line.unitCents
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#eceef1] bg-[#f4f5f7]">
        {line.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={line.imageUrl} alt="" width={44} height={44} decoding="async" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-[#9ca3af]">
            <Package className="h-4 w-4" />
          </div>
        )}
        {quantity > 1 ? <span className="absolute -right-0 -top-0 rounded-bl-md bg-[#1a1a2e] px-1 text-[10px] font-semibold leading-[14px] text-white">{quantity}</span> : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-[#1a1a2e]">{line.title}</p>
        {line.variantName || line.sku ? <p className="truncate text-[12px] text-[#6b7280]">{[line.variantName, line.sku ? tt("SKU {sku}", { sku: line.sku }) : null].filter(Boolean).join(" · ")}</p> : null}
        {(line.offers ?? []).map((o, i) => (
          <p key={`${o.title}:${i}`} data-line-offer="" className="truncate text-[12px] tabular-nums text-[#6b7280]">
            {o.title} −{money(o.savedCents, currency)}
          </p>
        ))}
      </div>
      <span className="hidden text-[13px] tabular-nums text-[#6b7280] sm:inline">
        {money(unit, currency)} &times; {quantity}
      </span>
      <span className="w-[76px] text-right text-[13px] font-medium tabular-nums text-[#1a1a2e]">
        <span className="sm:hidden">&times; {quantity}</span>
        <span className="hidden sm:inline">{money(unit * quantity, currency)}</span>
      </span>
    </li>
  )
}

/* ─── Side column: where it goes ─────────────────────────────────────── */

/** The shipping address, copied in one press, and the delivery the buyer chose and paid for. */
export function ShippingCard({
  order,
  onNotice,
  onEditAddress,
  className,
}: {
  order: PhysicalOrder | null
  onNotice?: (m: string) => void
  /** Change the address before anything ships (lib/physical/orders-server updateAddress); null where the page can't. */
  onEditAddress?: ((address: Record<string, string>, notifyBuyer: boolean) => Promise<string | null>) | null
  className?: string
}) {
  const [editing, setEditing] = React.useState(false)
  if (!order) return <section className={cn(card, "h-[148px] animate-pulse", className)} aria-busy="true" />
  const pickup = order.deliveryMethod === "pickup"
  const lines = addressLines(order.address as any)
  const paid = order.shippingCents - order.shippingDiscountCents
  /* Only while nothing has gone out: after that the parcel is the carrier's to redirect. */
  const editable = !!onEditAddress && !pickup && !order.cancelledAt && !order.shipments.some((x) => x.status !== "cancelled") && order.lines.some((l) => l.requiresShipping)
  return (
    <section className={cn(card, "px-4 py-3.5", className)} data-shipping-card="">
      {pickup && order.pickup ? (
        <>
          <h2 className="text-[13px] font-semibold text-[#1a1a2e]">{tt("Pickup at")}</h2>
          <p className="mt-2 text-[13px] leading-[19px] text-[#303036]">
            {[order.pickup.name, ...order.pickup.address].map((l, i) => (
              <span key={`${i}:${l}`} className="block">
                {l}
              </span>
            ))}
          </p>
          <p className="mt-1 text-[12px] text-[#6b7280]">{PICKUP_READY_LABEL[order.pickup.ready]}</p>
          {order.pickup.hours ? <p className="text-[12px] text-[#6b7280]">{tt("Open {hours}", { hours: order.pickup.hours })}</p> : null}
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-[#1a1a2e]">{tt("Shipping address")}</h2>
            <span className="-mr-1.5 flex items-center">
            {editable ? (
              <button type="button" onClick={() => setEditing(true)} className="h-7 rounded-md px-2 text-[12.5px] font-medium text-[#4b5563] transition-colors hover:bg-[#f4f4f6] hover:text-[#1a1a2e]" data-edit-address="">
                {tt("Edit")}
              </button>
            ) : null}
            {lines.length ? (
              <button
                type="button"
                aria-label={tt("Copy shipping address")}
                title={tt("Copy shipping address")}
                className={cn(iconButton, "h-7 w-7")}
                onClick={async () => onNotice?.((await copyText(lines.join("\n"))) ? tt("Address copied") : tt("Could not copy the address"))}
                data-copy-address=""
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
              </button>
            ) : null}
            </span>
          </div>
          {lines.length ? (
            <address className="mt-1.5 text-[13px] not-italic leading-[19px] text-[#303036]">
              {lines.map((l, i) => (
                <span key={`${i}:${l}`} className="block">
                  {l}
                </span>
              ))}
            </address>
          ) : (
            <p className="mt-1.5 text-[13px] text-[#9ca3af]">{tt("No address")}</p>
          )}
          {lines.length && order.address?.country ? (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lines.filter((l) => l !== order.address?.phone && l !== order.address?.name).join(", "))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-[#6d4ae0] hover:underline"
            >
              <MapPin className="h-3 w-3" />
              {tt("View map")}
            </a>
          ) : null}
        </>
      )}
      <div className="mt-3 border-t border-[#f0f1f3] pt-3">
        <h3 className="text-[12px] font-medium text-[#6b7280]">{pickup ? tt("Delivery") : tt("Shipping method")}</h3>
        <p className="mt-0.5 flex items-baseline justify-between gap-3 text-[13px] text-[#303036]" data-shipping-method="">
          <span className="min-w-0 truncate">{pickup ? tt("Local pickup") : (order.delivery?.name ?? tt("Not recorded"))}</span>
          <span className="shrink-0 tabular-nums">{pickup || paid <= 0 ? "Free" : money(paid, order.currency)}</span>
        </p>
        {!pickup && order.delivery && deliveryEstimate(order.delivery) ? <p className="text-[12px] text-[#6b7280]">{deliveryEstimate(order.delivery)}</p> : null}
        {order.delivery?.kind === "local" ? <p className="text-[12px] text-[#6b7280]" data-local-delivery="">{tt("You deliver this one yourself. Mark it delivered when it's handed over.")}</p> : null}
      </div>
      {editable && onEditAddress ? (
        <AddressEditor
          open={editing}
          address={(order.address ?? {}) as Record<string, unknown>}
          onClose={() => setEditing(false)}
          onSave={async (address, notify) => {
            const problem = await onEditAddress(address, notify)
            if (!problem) {
              setEditing(false)
              onNotice?.(notify ? tt("Address saved. The buyer was emailed.") : tt("Address saved"))
            }
            return problem
          }}
        />
      ) : null}
    </section>
  )
}

/**
 * EDIT SHIPPING ADDRESS. The fields the checkout asked, filled with what the
 * buyer typed; the country is shown, not changed (shipping and tax were
 * priced for it). "Email the buyer" is on: they are told the new address
 * (Order updated), so a change they didn't ask for is caught before it ships.
 */
function AddressEditor({
  open,
  address,
  onClose,
  onSave,
}: {
  open: boolean
  address: Record<string, unknown>
  onClose: () => void
  onSave: (address: Record<string, string>, notifyBuyer: boolean) => Promise<string | null>
}) {
  const start = React.useCallback(
    () => ({
      name: String(address.name ?? ""),
      company: String(address.company ?? ""),
      line1: String(address.line1 ?? ""),
      line2: String(address.line2 ?? ""),
      city: String(address.city ?? ""),
      region: String(address.region ?? ""),
      postalCode: String(address.postalCode ?? ""),
      phone: String(address.phone ?? ""),
      country: String(address.country ?? ""),
    }),
    [address],
  )
  const [form, setForm] = React.useState(start)
  const [notify, setNotify] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  /*
    Filled once, as it opens. Not again while it is open: the order is read
    afresh behind it (a cached copy replaced by the server's, a parent
    redraw with no address making a new {}), and refilling then wiped what
    the seller had typed.
  */
  const wasOpen = React.useRef(false)
  React.useEffect(() => {
    if (open && !wasOpen.current) {
      setForm(start())
      setError(null)
      setNotify(true)
    }
    wasOpen.current = open
  }, [open, start])
  const set = (k: keyof ReturnType<typeof start>) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const save = async () => {
    setBusy(true)
    setError(null)
    const problem = await onSave(form, notify)
    setBusy(false)
    if (problem) setError(problem)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tt("Edit shipping address")}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {tt("Cancel")}
          </button>
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void save()} data-save-address="">
            {busy ? tt("Saving") : tt("Save")}
          </button>
        </div>
      }
    >
      <div className="space-y-3" data-address-editor="">
        <Field label={tt("Name")}>
          <TextInput value={form.name} onChange={set("name")} autoComplete="off" maxLength={120} />
        </Field>
        {form.company || address.company ? (
          <Field label={tt("Company")}>
            <TextInput value={form.company} onChange={set("company")} autoComplete="off" maxLength={120} />
          </Field>
        ) : null}
        <Field label={tt("Address")}>
          <TextInput value={form.line1} onChange={set("line1")} autoComplete="off" maxLength={200} />
        </Field>
        <Field label={tt("Apartment, suite, etc.")}>
          <TextInput value={form.line2} onChange={set("line2")} autoComplete="off" maxLength={200} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tt("City")}>
            <TextInput value={form.city} onChange={set("city")} autoComplete="off" maxLength={120} />
          </Field>
          <Field label={tt("Region")}>
            <TextInput value={form.region} onChange={set("region")} autoComplete="off" maxLength={120} />
          </Field>
          <Field label={tt("Postal code")}>
            <TextInput value={form.postalCode} onChange={set("postalCode")} autoComplete="off" maxLength={20} />
          </Field>
        </div>
        <Field label={tt("Phone")}>
          <TextInput value={form.phone} onChange={set("phone")} autoComplete="off" inputMode="tel" maxLength={40} />
        </Field>
        <p className="text-[12.5px] text-[#6b7280]">
          {tt("Country:")} {form.country ? countryName(form.country) : tt("Not recorded")}{tt(". It stays the same: shipping and tax were worked out for it at checkout.")}
        </p>
        <Toggle label={tt("Email the buyer the new address")} checked={notify} onChange={setNotify} />
        {error ? <Notice>{error}</Notice> : null}
      </div>
    </Modal>
  )
}

/**
 * What the buyer wrote at checkout, what the shop's cart asked them (an
 * imported theme's cart attributes and each line's properties), and the
 * shop's older single note. Only when there is one.
 */
export function BuyerNoteCard({ order, className }: { order: PhysicalOrder | null; className?: string }) {
  const attributes = Object.entries(order?.cartAttributes ?? {})
  const lineProps = (order?.lines ?? []).filter((l) => l.properties && Object.keys(l.properties).length)
  if (!order || (!order.buyerNote && !order.merchantNote && !attributes.length && !lineProps.length)) return null
  return (
    <section className={cn(card, "px-4 py-3.5", className)} data-order-notes="">
      <h2 className="text-[13px] font-semibold text-[#1a1a2e]">{tt("Notes")}</h2>
      {order.buyerNote ? (
        <>
          <p className="mt-2 text-[12px] font-medium text-[#6b7280]">{tt("From the buyer")}</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-[#303036]">{order.buyerNote}</p>
        </>
      ) : null}
      {attributes.length ? (
        <>
          <p className="mt-2 text-[12px] font-medium text-[#6b7280]">{tt("From the cart")}</p>
          <dl className="mt-0.5 space-y-0.5 text-[13px]" data-order-attributes="">
            {attributes.map(([k, v]) => (
              <div key={k} className="flex flex-wrap gap-x-1.5">
                <dt className="text-[#6b7280]">{k}:</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words text-[#303036]">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {lineProps.length ? (
        <>
          <p className="mt-2 text-[12px] font-medium text-[#6b7280]">{tt("On the items")}</p>
          <ul className="mt-0.5 space-y-1 text-[13px]" data-order-line-properties="">
            {lineProps.map((l) => (
              <li key={l.orderId} className="break-words text-[#303036]">
                <span className="font-medium">{l.title}</span>
                {l.variantName ? `, ${l.variantName}` : ""}:{" "}
                {Object.entries(l.properties ?? {})
                  .map(([k, v]) => `${k}: ${propertyText(v)}`)
                  .join(" · ")}
                {l.files?.length ? (
                  <span className="mt-1.5 flex flex-wrap gap-2" data-order-line-files="">
                    {l.files.map((f) => (
                      <span key={f.id} className="flex items-center gap-2 rounded-lg border border-[#e5e7eb] bg-[#f8f9fa] py-1 pl-1 pr-2.5">
                        {f.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={f.url} alt={f.name} width={40} height={40} className="h-10 w-10 shrink-0 rounded-md bg-white object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <span className="h-10 w-10 shrink-0 rounded-md bg-white" />
                        )}
                        <span className="min-w-0">
                          <span className="block max-w-[160px] truncate text-[12.5px] text-[#303036]">{f.name}</span>
                          <span className="block text-[12px] text-[#6b7280]">
                            {f.width && f.height ? `${f.width} × ${f.height} · ` : ""}
                            {f.url ? (
                              <a href={f.downloadUrl ?? f.url} target="_blank" rel="noopener noreferrer" className="font-medium text-[#1a1a2e] underline decoration-[#1a1a2e]/30 underline-offset-2 hover:decoration-[#1a1a2e]">
                                {tt("Download")}
                              </a>
                            ) : null}
                          </span>
                        </span>
                      </span>
                    ))}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {order.merchantNote ? (
        <>
          <p className="mt-2 text-[12px] font-medium text-[#6b7280]">{tt("Yours")}</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-[#303036]">{order.merchantNote}</p>
        </>
      ) : null}
    </section>
  )
}

/* ─── The timeline's note box ────────────────────────────────────────── */

/**
 * Shopify's "Leave a comment", under the timeline's last entry: a note only
 * the shop sees, posted to the order's history where it happened. Enter
 * with Cmd or Ctrl posts; Enter alone is a new line.
 */
export function NoteComposer({ onPost }: { onPost: (text: string, key: string) => Promise<string | null> }) {
  const [text, setText] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const key = React.useRef(actionKey())
  const area = React.useRef<HTMLTextAreaElement>(null)
  const post = async () => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    const e = await onPost(t, key.current)
    setBusy(false)
    setError(e)
    if (!e) {
      setText("")
      key.current = actionKey()
      if (area.current) area.current.style.height = ""
    }
  }
  return (
    <div className="mt-1 pb-2" data-note-composer="">
      <div className="rounded-xl border border-[#e3e4e8] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] transition-[border-color,box-shadow] duration-150 focus-within:border-[#c9ccd3] focus-within:shadow-[0_0_0_3px_rgba(17,17,19,0.06)]">
        <textarea
          ref={area}
          value={text}
          rows={1}
          maxLength={NOTE_MAX}
          aria-label={tt("Add a note to this order")}
          placeholder={tt("Add a note")}
          onChange={(e) => {
            setText(e.target.value)
            const el = e.currentTarget
            el.style.height = ""
            el.style.height = `${Math.min(160, el.scrollHeight)}px`
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void post()
            }
          }}
          className="block min-h-[40px] w-full resize-none bg-transparent px-3 pt-2.5 text-[16px] leading-5 text-[#1a1a2e] outline-none placeholder:text-[#9ca3af] sm:text-[13px]"
        />
        <div className="flex items-center justify-between gap-2 px-2 pb-2 pl-3">
          <span className="text-[11.5px] text-[#9ca3af]">{tt("Only you can see notes")}</span>
          <button type="button" className={cn(buttonPrimary, "h-7 px-2.5 text-[12px]")} disabled={!text.trim() || busy} onClick={() => void post()} data-note-post="">
            {busy ? tt("Posting…") : tt("Post")}
          </button>
        </div>
      </div>
      {error ? <p className="mt-1.5 text-[12px] text-[#b42318]">{error}</p> : null}
    </div>
  )
}

/* ─── Dialogs ─────────────────────────────────────────────────────────── */

/** Minus, the number, plus: a thumb's way to choose how many of a line go in this parcel. */
function Stepper({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) {
  const step = "grid h-9 w-9 place-items-center rounded-lg text-[18px] leading-none text-[#1a1a2e] transition-colors hover:bg-[#f1f2f4] active:bg-[#e8e9ec] disabled:opacity-30 sm:h-8 sm:w-8"
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-xl border border-[#e3e4e8] bg-white p-0.5" role="group" aria-label={label}>
      <button type="button" className={step} aria-label={tt("One fewer")} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))}>
        &minus;
      </button>
      <span className="min-w-[52px] text-center text-[13px] tabular-nums text-[#1a1a2e]" aria-live="polite">
        {value} <span className="text-[#6b7280]">{tt("of {max}", { max })}</span>
      </span>
      <button type="button" className={step} aria-label={tt("One more")} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        +
      </button>
    </div>
  )
}

/* ─── Carrier and tracking ───────────────────────────────────────────── */

/** The carrier part of Fulfill items and Edit tracking, as the seller fills it in. */
export type Ship = { choice: string; other: string; url: string; tracking: string }

/** The picker's choice for what a shipment holds: a carrier we know, a name of the seller's own (Other), or none. */
function shipFrom(carrier: string | null, number: string | null, url: string | null): Ship {
  const known = carrierOf(carrier)
  if (known) return { choice: known.id, other: "", url: "", tracking: number ?? "" }
  if (carrier?.trim()) return { choice: OTHER_CARRIER, other: carrier.trim(), url: url ?? "", tracking: number ?? "" }
  return { choice: number ? "" : NO_TRACKING, other: "", url: "", tracking: number ?? "" }
}

/** What the server is sent: no carrier and no number for Local delivery / no tracking. */
export function shipBody(s: Ship): { carrier: string | null; trackingNumber: string | null; trackingUrl: string | null } {
  const none = s.choice === NO_TRACKING
  const number = s.tracking.replace(/\s/g, "") || null
  return {
    carrier: none ? null : s.choice === OTHER_CARRIER ? s.other.trim() || null : (carrierOfChoice(s.choice)?.name ?? null),
    trackingNumber: none ? null : number,
    /* An Other carrier: the link typed, else the shop's own carrier's link with this number in it (./carrier-live.tsx). */
    trackingUrl: s.choice === OTHER_CARRIER ? s.url.trim() || ownCarrierLink(s.other, number) : null,
  }
}

/**
 * THE TRACKING NUMBER RULE, as the seller meets it (the server keeps the same one, lib/physical/carriers.ts
 * trackingRuleProblem). Every carrier gives a parcel a number and the buyer follows the parcel with it, so it is
 * asked for; Local delivery / no tracking is the one choice without. Each field's reason, empty when it can be sent.
 */
export function shipProblems(s: Ship): { carrier?: string; other?: string; tracking?: string; url?: string } {
  if (!s.choice) return { carrier: tt("Choose the carrier, or Local delivery / no tracking.") }
  if (s.choice === NO_TRACKING) return {}
  const out: { carrier?: string; other?: string; tracking?: string; url?: string } = {}
  if (s.choice === OTHER_CARRIER && !s.other.trim()) out.other = tt("Name the carrier.")
  const n = s.tracking.replace(/\s/g, "")
  if (!n) out.tracking = tt("Add the tracking number: the buyer follows the parcel with it. Nothing to track? Choose Local delivery / no tracking.")
  else if (!/^[A-Za-z0-9-]{4,60}$/.test(n)) out.tracking = tt("Check the number: letters, digits and dashes only.")
  if (s.choice === OTHER_CARRIER && s.url.trim() && !/^https:\/\/[^\s"'<>]+$/.test(s.url.trim())) out.url = tt("The link must start with https://")
  return out
}

/** The tracking page a shipment's buyer opens: the carrier's own, or the link the seller gave an Other carrier. */
function shipLink(s: Ship, country: string | null): string | null {
  const b = shipBody(s)
  if (!b.trackingNumber) return null
  return b.trackingUrl ?? trackingLink(b.carrier, b.trackingNumber, country)
}

/**
 * The carrier first, then its number. The carrier comes from the picker (./carrier-picker.tsx): the shipping country's
 * usual carriers first, each with its logo. A number typed before a carrier is chosen fills the carrier in from its
 * shape (lib/physical/status guessCarrier), as Shopify does, until the seller picks one. Once both are there the
 * buyer's tracking page is named and can be opened, so a wrong number is caught here and not by the buyer.
 */
export function TrackingFields({ ship, set, country, check, orderId = null, locationId = null }: { ship: Ship; set: (patch: Partial<Ship>) => void; country: string | null; check: boolean; orderId?: string | null; locationId?: string | null }) {
  const picked = React.useRef(ship.choice !== "")
  /*
    THE FIRST GUESS, once the shop's own carriers are read: its default, else the carrier it last shipped with, else
    the shipping country's first pick (lib/physical/carrier-prefs preselectCarrier). Only for a shipment with nothing
    chosen yet; a number typed first still names its carrier from its shape, below.
  */
  const { prefs, loaded } = useCarrierPrefs()
  React.useEffect(() => {
    if (!loaded || picked.current || ship.choice) return
    const first = firstCarrier(prefs, { country, guessed: guessCarrier(ship.tracking) })
    const known = carrierOf(first)
    if (known) set({ choice: known.id })
    else if (first) set({ choice: OTHER_CARRIER, other: first })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])
  const problems = check ? shipProblems(ship) : {}
  const none = ship.choice === NO_TRACKING
  const link = shipLink(ship, country)
  const host = link ? new URL(link).hostname.replace(/^www\./, "") : null
  const id = React.useId()
  return (
    <div className="grid gap-3.5" data-tracking-fields="">
      <Field label={tt("Carrier")} error={problems.carrier} htmlFor={`${id}-carrier`}>
        <CarrierPicker
          id={`${id}-carrier`}
          value={ship.choice}
          onChange={(v) => {
            picked.current = true
            set({ choice: v })
          }}
          country={country}
          otherName={ship.other}
          onOtherName={(n) => set({ other: n })}
          invalid={!!problems.carrier}
        />
      </Field>
      {/* What the shop's provider has for this carrier: its services, and on an order its live rates on request. */}
      {none ? null : <CarrierServices carrier={shipBody(ship).carrier} orderId={orderId} locationId={locationId} />}
      {ship.choice === OTHER_CARRIER ? (
        <Field label={tt("Carrier name")} error={problems.other} htmlFor={`${id}-other`}>
          <TextInput id={`${id}-other`} value={ship.other} maxLength={40} onChange={(e) => set({ other: e.target.value })} aria-invalid={!!problems.other || undefined} />
        </Field>
      ) : null}
      {none ? (
        <p className="rounded-lg bg-[#f6f7f8] px-3 py-2.5 text-[13px] leading-[18px] text-[#4b5563]" data-no-tracking="">
          {tt("No tracking number. The buyer is told it's on its way, without a link to follow it.")}
        </p>
      ) : (
        <Field
          label={tt("Tracking number")}
          htmlFor={`${id}-number`}
          error={problems.tracking}
          hint={
            host && link ? (
              <span data-tracking-link="">
                {tt("The buyer follows it on {site}.", { site: host })}{" "}
                <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium text-[#1a1a2e] underline-offset-2 hover:underline">
                  {tt("Check the link")}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </span>
            ) : (
              tt("Required: the buyer follows the parcel with it.")
            )
          }
        >
          <TextInput
            id={`${id}-number`}
            value={ship.tracking}
            maxLength={60}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            aria-invalid={!!problems.tracking || undefined}
            data-tracking-number=""
            className="font-mono tracking-[0.01em]"
            onChange={(e) => {
              const v = e.target.value.replace(/\s/g, "")
              const guess = picked.current ? null : guessCarrier(v)
              set({ tracking: v, ...(picked.current ? {} : { choice: guess ? (carrierOf(guess)?.id ?? "") : "" }) })
            }}
          />
        </Field>
      )}
      {ship.choice === OTHER_CARRIER ? (
        <Field label={tt("Tracking link")} hint={tt("Optional, the carrier's page for this parcel")} error={problems.url} htmlFor={`${id}-url`}>
          <TextInput id={`${id}-url`} value={ship.url} maxLength={500} inputMode="url" placeholder="https://" onChange={(e) => set({ url: e.target.value })} />
        </Field>
      ) : null}
    </div>
  )
}

/**
 * WHAT THE BUYER GETS, before it is sent: the shipping email's subject, its opening line and the tracking box, as
 * lib/physical/email-templates shipmentEmail words them (in the buyer's language when it goes; read here in the
 * seller's). The Track button is the real link, so it can be tried.
 */
function EmailPreview({ order, ship, partial, country }: { order: PhysicalOrder; ship: Ship; partial: boolean; country: string | null }) {
  const local = order.delivery?.kind === "local"
  const first = order.buyerName?.trim().split(/\s+/)[0] || null
  const number = orderNumber(order.id)
  const body = shipBody(ship)
  const link = shipLink(ship, country)
  const subject = partial ? tt("Part of order {number} is on the way", { number }) : tt("Order {number} is on the way", { number })
  const hello = first ? `${tt("Good news, {name}.", { name: first })} ` : ""
  const line = local
    ? tt("Your order is on its way. We're delivering it to you ourselves.")
    : `${partial ? tt("Some of your items have shipped. The rest follow in another package, and we'll email you when they do.") : tt("Your order has shipped.")}${link ? ` ${tt("Track it any time with the link below.")}` : ""}`
  return (
    <div className="rounded-xl border border-[#eceef1] bg-[#fafafb] px-3 py-2.5" data-email-preview="">
      <p className="text-[12px] font-medium text-[#6b7280]">{tt("What the buyer gets")}</p>
      <p className="mt-1 text-[13.5px] font-semibold leading-5 text-[#1a1a2e]">{subject}</p>
      <p className="mt-0.5 text-[13px] leading-[19px] text-[#4b5563]">
        {hello}
        {line}
      </p>
      {body.trackingNumber && !local ? (
        <div className="mt-2 flex min-w-0 items-center gap-2.5 rounded-lg border border-[#eceef1] bg-white py-1.5 pl-2 pr-1.5">
          <CarrierLogo carrier={body.carrier} size={24} decorative />
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-[#1a1a2e]">
            <span className="font-medium">{body.carrier ?? tt("Tracking")}</span> <span className="font-mono text-[12px] text-[#4b5563]">{body.trackingNumber}</span>
          </p>
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-md bg-[#1a1a2e] px-2.5 py-1 text-[12px] font-medium text-white">
              {tt("Track your package")}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** One parcel in the Fulfill dialog: how many of each line go in it, and how it travels (TrackingFields). */
interface ParcelDraft {
  id: number
  qty: Record<string, number>
  ship: Ship
}

function FulfilDialog({ order, only, from, locationId = null, onLabel, onLabelKept, onClose, onSubmit }: { order: PhysicalOrder; only: string[]; from: string | null; locationId?: string | null; onLabel?: (order: PhysicalOrder, label: LabelView) => void; onLabelKept?: (label: LabelView) => void; onClose: () => void; onSubmit: (b: Record<string, unknown>) => Promise<string | null> }) {
  const pickup = order.deliveryMethod === "pickup"
  const country = typeof order.address?.country === "string" ? order.address.country : null
  const open = order.lines.filter((l) => leftToShip(l) > 0 && only.includes(l.orderId))
  const leftOf = (l: PhysicalLine) => leftToShip(l)
  /* An order the shop delivers itself starts on Local delivery / no tracking. */
  const startShip = (): Ship => ({ choice: order.delivery?.kind === "local" ? NO_TRACKING : "", other: "", url: "", tracking: "" })
  const nextId = React.useRef(1)
  const blank = (qty: Record<string, number>): ParcelDraft => ({ id: nextId.current++, qty, ship: startShip() })
  /* One parcel unless the shop splits it: then each parcel has its own items and its own carrier and number. */
  const [parcels, setParcels] = React.useState<ParcelDraft[]>(() => [blank(Object.fromEntries(open.map((l) => [l.orderId, leftOf(l)])))])
  const first = parcels[0]
  const split = parcels.length > 1
  const setShipOf = React.useCallback((id: number, patch: Partial<Ship>) => setParcels((all) => all.map((x) => (x.id === id ? { ...x, ship: { ...x.ship, ...patch } } : x))), [])
  const set = React.useCallback((patch: Partial<Ship>) => setShipOf(first.id, patch), [setShipOf, first.id])
  /* More of a line in one parcel is taken from the others (the first parcel first), so the parcels never add up to more than is left. */
  const setQty = (id: number, orderId: string, n: number) =>
    setParcels((all) => {
      const line = open.find((l) => l.orderId === orderId)
      if (!line) return all
      const next = all.map((x) => ({ ...x, qty: { ...x.qty } }))
      next.find((x) => x.id === id)!.qty[orderId] = n
      let over = next.reduce((s, x) => s + (x.qty[orderId] ?? 0), 0) - leftOf(line)
      for (const x of next) {
        if (over <= 0) break
        if (x.id === id) continue
        const take = Math.min(over, x.qty[orderId] ?? 0)
        x.qty[orderId] = (x.qty[orderId] ?? 0) - take
        over -= take
      }
      return next
    })
  const [check, setCheck] = React.useState(false)
  const [notify, setNotify] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const key = React.useRef(actionKey())
  const unitsOf = (p: ParcelDraft) => Object.values(p.qty).reduce((n, q) => n + q, 0)
  const chosen = parcels.reduce((n, p) => n + unitsOf(p), 0)
  const openUnits = open.reduce((n, l) => n + leftOf(l), 0)
  const emptyAt = split ? parcels.findIndex((p) => unitsOf(p) === 0) : -1
  /* Part of the order, not all of it: the buyer is told the rest follows. */
  const left = order.lines.reduce((n, l) => n + leftToShip(l), 0)
  const partial = chosen > 0 && chosen < left
  const verb = pickup ? tt("Mark ready") : tt("Fulfill")
  /* Buy a label (Shippo, EasyPost), beside Add tracking, while one is connected: ./buy-label.tsx. One parcel only. */
  /*
    Not for an order the shop delivers itself (local delivery: no carrier), nor for items a warehouse, supplier or
    print partner sends: they print their own label, and their tracking comes back to the order.
  */
  const labelsFit = !pickup && order.delivery?.kind !== "local" && open.every((l) => (l.fulfillmentMethod ?? "self") === "self")
  const flow = useLabelFlow({ orderId: order.id, locationId, items: Object.entries(first.qty).map(([orderId, quantity]) => ({ orderId, quantity })), notify, enabled: labelsFit && !split, onBought: (o, l) => onLabel?.(o, l), onKept: (l) => onLabelKept?.(l) })
  const labelMode = labelsFit && !split && flow.available && (flow.mode === "label" || !!flow.bought)
  const canSplit = !pickup && !labelMode && openUnits > 1 && parcels.length < 20
  const carriers = useCarrierPrefs()
  const submit = async () => {
    if (!pickup && parcels.some((p) => Object.keys(shipProblems(p.ship)).length)) {
      setCheck(true)
      return
    }
    setBusy(true)
    const e = await onSubmit(
      split
        ? {
            /* Several parcels: saved together or not at all (orders-server fulfilParcels). */
            parcels: parcels.map((p) => ({ items: Object.entries(p.qty).filter(([, q]) => q > 0).map(([orderId, quantity]) => ({ orderId, quantity })), locationId, ...shipBody(p.ship) })),
            notifyBuyer: notify,
            key: key.current,
          }
        : {
            items: Object.entries(first.qty).map(([orderId, quantity]) => ({ orderId, quantity })),
            ...(pickup ? { carrier: null, trackingNumber: null, trackingUrl: null } : shipBody(first.ship)),
            notifyBuyer: notify,
            key: key.current,
          },
    )
    setBusy(false)
    setError(e)
    /* The carrier it went with is where the next order starts, when the shop has no default. */
    if (!e && !pickup) rememberCarrier(carriers.save, carriers.prefs.ready, shipBody(first.ship).carrier)
  }
  return (
    <Modal
      open
      onClose={onClose}
      closeButton={false}
      wide={split}
      title={pickup ? tt("Ready for pickup") : flow.bought ? tt("Label bought") : tt("Fulfill items")}
      footer={
        labelMode ? (
          flow.bought ? (
            <button type="button" className={BTN_SECONDARY} onClick={onClose} data-label-done="">
              {tt("Done")}
            </button>
          ) : (
            <>
              <button type="button" className={BTN_SECONDARY} onClick={onClose}>
                {tt("Cancel")}
              </button>
              <button type="button" className={BTN_PRIMARY} disabled={!flow.footer || flow.footer.disabled} onClick={flow.footer?.onClick} data-label-submit="">
                {flow.footer?.label}
              </button>
            </>
          )
        ) : (
          <>
            <button type="button" className={BTN_SECONDARY} onClick={onClose}>
              {tt("Cancel")}
            </button>
            <button type="button" className={BTN_PRIMARY} disabled={busy || chosen === 0 || emptyAt >= 0} data-fulfil-submit="" onClick={() => void submit()}>
              {busy ? tt("Saving…") : chosen === 0 ? verb : split ? tt("{verb} {items} in {n} parcels", { verb, items: countLabel(chosen), n: parcels.length }) : `${verb} ${countLabel(chosen)}`}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4" data-fulfil-dialog="">
        {from && !flow.bought ? <p className="text-[13px] text-[#6b7280]">{pickup ? tt("Pickup at {from}", { from }) : tt("Ships from {from}", { from })}</p> : null}
        {split ? null : (
          <ul className={cn("divide-y divide-[#f1f2f4] rounded-xl border border-[#eceef1]", flow.bought && "hidden")} data-fulfil-items="">
            {open.map((l) => (
              <FulfilLineRow key={l.orderId} line={l}>
                <Stepper value={first.qty[l.orderId] ?? 0} max={leftOf(l)} onChange={(n) => setQty(first.id, l.orderId, n)} label={tt("Units of {title}", { title: l.title })} />
              </FulfilLineRow>
            ))}
          </ul>
        )}
        {pickup || split ? null : <ShipModeSwitch flow={flow} />}
        {pickup ? null : labelMode ? (
          <LabelFields flow={flow} />
        ) : split ? (
          <ol className="space-y-3" data-parcels="">
            {parcels.map((p, i) => (
              <li key={p.id} className="rounded-xl border border-[#eceef1] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]" data-parcel={i + 1}>
                <div className="flex items-center justify-between gap-3 border-b border-[#f1f2f4] px-3 py-2">
                  <p className="text-[13px] font-semibold text-[#1a1a2e]">
                    {tt("Parcel {n}", { n: i + 1 })} <span className="font-normal text-[#6b7280]">· {countLabel(unitsOf(p))}</span>
                  </p>
                  <button
                    type="button"
                    className="h-8 rounded-lg px-2 text-[12.5px] font-medium text-[#4b5563] hover:bg-[#f1f2f4] hover:text-[#1a1a2e]"
                    data-parcel-remove=""
                    onClick={() =>
                      setParcels((all) => {
                        /* Its items go back to the first parcel left, so removing a parcel drops nothing. */
                        const rest = all.filter((x) => x.id !== p.id)
                        return rest.map((x, j) => (j === 0 ? { ...x, qty: Object.fromEntries(open.map((l) => [l.orderId, (x.qty[l.orderId] ?? 0) + (p.qty[l.orderId] ?? 0)])) } : x))
                      })
                    }
                  >
                    {tt("Remove")}
                  </button>
                </div>
                <ul className="divide-y divide-[#f1f2f4]">
                  {open.map((l) => (
                    <FulfilLineRow key={l.orderId} line={l} compact>
                      <Stepper value={p.qty[l.orderId] ?? 0} max={leftOf(l)} onChange={(n) => setQty(p.id, l.orderId, n)} label={tt("Units of {title} in parcel {n}", { title: l.title, n: i + 1 })} />
                    </FulfilLineRow>
                  ))}
                </ul>
                <div className="border-t border-[#f1f2f4] px-3 py-3">
                  <TrackingFields ship={p.ship} set={(patch) => setShipOf(p.id, patch)} country={country} check={check} orderId={order.id} locationId={locationId} />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <TrackingFields ship={first.ship} set={set} country={country} check={check} orderId={order.id} locationId={locationId} />
        )}
        {canSplit ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={cn(BTN_GHOST, "-ml-3")} data-parcel-add="" onClick={() => setParcels((all) => [...all, blank(Object.fromEntries(open.map((l) => [l.orderId, 0])))])}>
              <Plus className="h-4 w-4" />
              {split ? tt("Add another parcel") : tt("Ship in more than one parcel")}
            </button>
            {split ? (
              <p className="text-[12.5px] text-[#6b7280]" data-parcel-summary="">
                {chosen < openUnits ? tt("{chosen} of {open} items in parcels. The rest stay unfulfilled.", { chosen, open: openUnits }) : tt("Every item is in a parcel.")}
              </p>
            ) : null}
          </div>
        ) : null}
        {emptyAt >= 0 ? <p className="text-[12.5px] text-[#b42318]">{tt("Parcel {n} is empty. Add an item or remove it.", { n: emptyAt + 1 })}</p> : null}
        {flow.bought ? null : (
          <Toggle
            label={pickup ? tt("Tell the buyer it's ready") : tt("Send shipment details to the buyer")}
            description={pickup ? tt("With your pickup address and instructions.") : split ? tt("One email listing every parcel and its tracking link.") : labelMode ? tt("An email with the tracking link.") : undefined}
            checked={notify}
            onChange={setNotify}
          />
        )}
        {notify && !pickup && !labelMode && !flow.bought && !split ? <EmailPreview order={order} ship={first.ship} partial={partial} country={country} /> : null}
        {error && !labelMode ? <Notice>{error}</Notice> : null}
      </div>
    </Modal>
  )
}

/** An item in the Fulfill dialog: its picture, name, variant and SKU, and what is chosen of it beside. */
function FulfilLineRow({ line: l, compact, children }: { line: PhysicalLine; compact?: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center justify-between gap-3 px-3", compact ? "py-2" : "py-2.5")}>
      <div className="flex min-w-0 items-center gap-2.5">
        <div className={cn("shrink-0 overflow-hidden rounded-lg border border-[#eceef1] bg-[#f4f5f7]", compact ? "h-8 w-8" : "h-10 w-10")}>
          {l.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.imageUrl} alt="" width={40} height={40} decoding="async" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-[#9ca3af]">
              <Package className="h-3.5 w-3.5" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium text-[#1a1a2e]">{l.title}</p>
          {l.variantName || l.sku ? <p className="truncate text-[12px] text-[#6b7280]">{[l.variantName, l.sku ? tt("SKU {sku}", { sku: l.sku }) : null].filter(Boolean).join(" · ")}</p> : null}
        </div>
      </div>
      {children}
    </li>
  )
}

function TrackingDialog({ shipment, country, onClose, onSubmit }: { shipment: PhysicalShipment; country: string | null; onClose: () => void; onSubmit: (b: Record<string, unknown>) => Promise<string | null> }) {
  const [ship, setShip] = React.useState<Ship>(() => shipFrom(shipment.carrier, shipment.trackingNumber, shipment.trackingUrl))
  const set = React.useCallback((patch: Partial<Ship>) => setShip((s) => ({ ...s, ...patch })), [])
  const [check, setCheck] = React.useState(false)
  const [notify, setNotify] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const carriers = useCarrierPrefs()
  return (
    <Modal
      open
      onClose={onClose}
      closeButton={false}
      title={shipment.trackingNumber ? tt("Edit tracking") : tt("Add tracking")}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {tt("Cancel")}
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy}
            data-tracking-save=""
            onClick={async () => {
              if (Object.keys(shipProblems(ship)).length) return setCheck(true)
              setBusy(true)
              const e = await onSubmit({ ...shipBody(ship), notifyBuyer: notify })
              setError(e)
              setBusy(false)
              if (!e) rememberCarrier(carriers.save, carriers.prefs.ready, shipBody(ship).carrier)
            }}
          >
            {busy ? tt("Saving…") : tt("Save")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <TrackingFields ship={ship} set={set} country={country} check={check} />
        {/* Already delivered: the number is corrected for the record, and the buyer is not emailed (lib/physical/orders-server.ts). */}
        {shipment.status === "delivered" ? <p className="text-[13px] leading-[19px] text-[#6b7280]">{tt("This package was delivered, so the buyer is not emailed about the change.")}</p> : <Toggle label={tt("Email the buyer the new number")} checked={notify} onChange={setNotify} />}
        {error ? <Notice>{error}</Notice> : null}
      </div>
    </Modal>
  )
}

function ReturnDialog({ order, onClose, onSubmit }: { order: PhysicalOrder; onClose: () => void; onSubmit: (b: Record<string, unknown>) => Promise<string | null> }) {
  const lines = order.lines.filter((l) => (l.requiresShipping ? l.fulfilled : l.quantity) - l.returned > 0)
  const [qty, setQty] = React.useState<Record<string, number>>({})
  const [restock, setRestock] = React.useState<Record<string, boolean>>({})
  /* The store's own return reasons (Settings › Returns and refunds). */
  const reasons = useReasons("return")
  const [reason, setReason] = React.useState("other")
  const [method, setMethod] = React.useState("ship_back")
  const [note, setNote] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  /* One press, one return: a second tap while the first was on its way opened the return twice and emailed the buyer twice. */
  const [saving, setSaving] = React.useState(false)
  const chosen = Object.values(qty).reduce((n, q) => n + q, 0)
  return (
    <Modal
      open
      onClose={onClose}
      title={tt("Start a return")}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {tt("Cancel")}
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={chosen === 0 || saving}
            data-return-submit=""
            onClick={async () => {
              if (saving) return
              setSaving(true)
              const e = await onSubmit({
                items: Object.entries(qty)
                  .map(([orderId, quantity]) => ({ orderId, quantity, restock: restock[orderId] !== false }))
                  .filter((i) => i.quantity > 0),
                reason,
                method,
                note,
              })
              setSaving(false)
              setError(e)
            }}
          >
            {saving ? tt("Saving…") : tt("Create return")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="divide-y divide-[#f1f2f4] rounded-xl border border-[#eceef1]">
          {lines.map((l) => {
            const can = (l.requiresShipping ? l.fulfilled : l.quantity) - l.returned
            return (
              <li key={l.orderId} className="space-y-2 px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] text-[#1a1a2e]">{l.title}</p>
                    {l.variantName ? <p className="truncate text-[12px] text-[#6b7280]">{l.variantName}</p> : null}
                  </div>
                  <Stepper value={qty[l.orderId] ?? 0} max={can} onChange={(n) => setQty((q) => ({ ...q, [l.orderId]: n }))} label={tt("Units of {title} to return", { title: l.title })} />
                </div>
                {l.type === "physical" && (qty[l.orderId] ?? 0) > 0 ? (
                  <label className="flex items-center gap-2 text-[13px] text-[#4b5563]">
                    <input type="checkbox" checked={restock[l.orderId] !== false} onChange={(e) => setRestock((r) => ({ ...r, [l.orderId]: e.target.checked }))} className="h-4 w-4 accent-[#1a1a2e]" />
                    {tt("Put back in stock when received")}
                  </label>
                ) : null}
              </li>
            )
          })}
        </ul>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tt("Reason")}>
            <SelectInput value={reason} onChange={setReason}>
              {reasons.map(({ value: v, label: l }) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label={tt("How it comes back")}>
            <SelectInput value={method} onChange={setMethod}>
              <option value="ship_back">{tt("The buyer ships it back")}</option>
              <option value="drop_off">{tt("The buyer drops it off")}</option>
              <option value="no_return_needed">{tt("Keep it, no need to send")}</option>
            </SelectInput>
          </Field>
        </div>
        <Field label={tt("Instructions for the buyer")} hint={tt("Emailed with the approval")}>
          <textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={3} className="w-full rounded-lg border border-[#e5e7eb] px-3 py-2 text-[16px] outline-none focus:border-[#9ca3af] sm:text-[14px]" />
        </Field>
        <p className="text-[12.5px] text-[#6b7280]">{tt("Refund the money with Refund on this order when you're ready. A return doesn't refund by itself.")}</p>
        {error ? <Notice>{error}</Notice> : null}
      </div>
    </Modal>
  )
}

function ReturnsCard({ order, busy, onMove, onRefund }: { order: PhysicalOrder; busy: boolean; onMove: (returnId: string, status: string, extra?: Record<string, unknown>) => void; onRefund?: (() => void) | null }) {
  const nameOfLine = (id: string) => {
    const l = order.lines.find((x) => x.orderId === id)
    return l ? lineName(l) : tt("Item")
  }
  return (
    <section className={cn(card, "min-w-0")} data-returns="">
      <div className="flex min-h-[44px] items-center gap-2 px-4 pt-3">
        <h3 className="text-[13px] font-semibold text-[#1a1a2e]">{tt("Returns")}</h3>
        {order.returnStatus !== "none" ? <StatusBadge tone={order.returnStatus === "requested" ? "attention" : "neutral"}>{RETURN_LABEL[order.returnStatus].label}</StatusBadge> : null}
      </div>
      <ul className="space-y-3 px-4 pb-4 pt-1">
        {order.returns.map((r) => (
          <ReturnBlock key={r.id} r={r} currency={order.currency} nameOfLine={nameOfLine} busy={busy} canRefund={!!onRefund && order.status !== "refunded"} onRefund={onRefund ?? undefined} onMove={(status, extra) => onMove(r.id, status, extra)} />
        ))}
      </ul>
    </section>
  )
}

function ReturnBlock({
  r,
  currency,
  nameOfLine,
  busy,
  canRefund,
  onRefund,
  onMove,
}: {
  r: ReturnRec
  currency: string
  nameOfLine: (id: string) => string
  busy: boolean
  canRefund: boolean
  onRefund?: () => void
  onMove: (status: string, extra?: Record<string, unknown>) => void
}) {
  const tone = r.status === "requested" ? "attention" : r.status === "completed" ? "success" : "neutral"
  const label: Record<string, string> = { requested: tt("Requested"), approved: tt("Approved"), rejected: tt("Declined"), in_transit: tt("On its way back"), received: tt("Received"), completed: tt("Closed"), cancelled: tt("Cancelled") }
  const reasons = useReasons("return")
  const small = "h-8 px-3 text-[12.5px]"
  /*
    "Keep it, no need to send" (no_return_needed): nothing comes back, so there is nothing to mark received. Once
    approved it is refunded and closed as a received one is (orders-server moveReturn lets it close from
    approved); it used to offer only "Mark received", so the seller had to say a parcel arrived to refund it.
  */
  const keep = r.method === "no_return_needed"
  const settle = r.status === "received" || (keep && r.status === "approved")
  /* Approving or declining asks for the words the buyer's email carries: how to send it back, or why not. */
  const [answer, setAnswer] = React.useState<{ to: "approved" | "rejected"; note: string } | null>(null)
  return (
    <li className="rounded-xl border border-[#eceef1] px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-[#1a1a2e]">
          <StatusBadge tone={tone}>{label[r.status] ?? r.status}</StatusBadge>
          <span className="truncate">{r.reasonLabel || reasonLabel(r.reason, "return", reasons)}</span>
          {r.requestedBy === "buyer" ? <span className="shrink-0 text-[12px] font-normal text-[#6b7280]">{tt("asked by the buyer")}</span> : null}
        </p>
        <span className="text-[12px] text-[#9ca3af]">{dateTime(r.createdAt)}</span>
      </div>
      <ul className="mt-1.5 text-[13px] text-[#4b5563]">
        {r.items.map((i) => (
          <li key={i.id}>
            {i.quantity} &times; {nameOfLine(i.orderId)}
            {i.restockedQuantity ? <span className="text-[#166534]"> · {tt("back in stock")}</span> : i.restock ? <span className="text-[#6b7280]"> · {tt("restock on receipt")}</span> : null}
          </li>
        ))}
      </ul>
      {r.customerNote ? <p className="mt-1.5 text-[13px] italic text-[#4b5563]">&ldquo;{r.customerNote}&rdquo;</p> : null}
      {r.merchantNote && !answer ? <p className="mt-1.5 text-[13px] text-[#4b5563]"><span className="font-medium text-[#1a1a2e]">{tt("Your note:")}</span> {r.merchantNote}</p> : null}
      {r.refundedCents > 0 ? <p className="mt-1.5 text-[13px] text-[#166534]" data-return-refunded="">{tt("Refunded {amount}", { amount: money(r.refundedCents, currency) })}</p> : null}
      {answer ? (
        <div className="mt-2 space-y-2" data-return-answer={answer.to}>
          <label className="block text-[12.5px] font-medium text-[#1a1a2e]" htmlFor={`return-note-${r.id}`}>
            {answer.to === "approved" ? tt("Instructions for the buyer") : tt("Why it can't be returned")}
          </label>
          <textarea
            id={`return-note-${r.id}`}
            autoFocus
            rows={3}
            maxLength={1000}
            value={answer.note}
            onChange={(e) => setAnswer({ ...answer, note: e.target.value })}
            placeholder={answer.to === "approved" ? tt("Pack it in its box, write the order number inside and post it to the address in this email.") : tt("It was used, or it's past the return window.")}
            className="w-full rounded-lg border border-[#d9dce1] px-3 py-2 text-[13.5px] leading-5 focus:border-[#1a1a2e] focus:outline-none"
          />
          <p className="text-[12px] text-[#6b7280]">{answer.to === "approved" ? tt("Emailed to the buyer with your default location's address.") : tt("Emailed to the buyer.")}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={cn(answer.to === "approved" ? BTN_PRIMARY : BTN_DANGER, small)}
              disabled={busy}
              onClick={() => {
                onMove(answer.to, { note: answer.note.trim() || null })
                setAnswer(null)
              }}
            >
              {answer.to === "approved" ? tt("Approve and email") : tt("Decline and email")}
            </button>
            <button type="button" className={cn(BTN_SECONDARY, small)} disabled={busy} onClick={() => setAnswer(null)}>
              {tt("Back")}
            </button>
          </div>
        </div>
      ) : null}
      <div className={cn("mt-2 flex flex-wrap gap-2", answer && "hidden")}>
        {r.status === "requested" ? (
          <>
            <button type="button" className={cn(BTN_PRIMARY, small)} disabled={busy} onClick={() => setAnswer({ to: "approved", note: r.merchantNote ?? "" })}>
              {tt("Approve")}
            </button>
            <button type="button" className={cn(BTN_DANGER, small)} disabled={busy} onClick={() => setAnswer({ to: "rejected", note: "" })}>
              {tt("Decline")}
            </button>
          </>
        ) : null}
        {(r.status === "approved" && !keep) || r.status === "in_transit" ? (
          <button type="button" className={cn(BTN_PRIMARY, small)} disabled={busy} onClick={() => onMove("received")}>
            {tt("Mark received")}
          </button>
        ) : null}
        {settle && canRefund && onRefund ? (
          <button type="button" className={cn(BTN_PRIMARY, small)} disabled={busy} onClick={onRefund} data-return-refund="">
            {tt("Refund")}
          </button>
        ) : null}
        {settle ? (
          <button type="button" className={cn(BTN_SECONDARY, small)} disabled={busy} onClick={() => onMove("completed")} data-return-close="">
            {r.refundedCents > 0 ? tt("Close return") : tt("Close without refund")}
          </button>
        ) : null}
        {r.status === "approved" || r.status === "requested" ? (
          <button type="button" className={cn(BTN_SECONDARY, small)} disabled={busy} onClick={() => onMove("cancelled")}>
            {tt("Cancel return")}
          </button>
        ) : null}
      </div>
    </li>
  )
}

function CancelDialog({ onClose, onSubmit, rest = false }: { onClose: () => void; onSubmit: (reason: string) => Promise<string | null>; rest?: boolean }) {
  const [reason, setReason] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  return (
    <Modal
      open
      onClose={onClose}
      title={rest ? tt("Cancel what's left to ship?") : tt("Cancel this order?")}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {tt("Keep order")}
          </button>
          <button
            type="button"
            className={BTN_DANGER}
            disabled={saving}
            data-cancel-submit=""
            onClick={async () => {
              if (saving) return
              setSaving(true)
              const e = await onSubmit(reason)
              setSaving(false)
              setError(e)
            }}
          >
            {saving ? tt("Saving…") : rest ? tt("Cancel the rest") : tt("Cancel order")}
          </button>
        </>
      }
    >
      <p className="text-[14px] leading-[21px] text-[#4b5563]">{rest ? tt("What already shipped stays as it is. The items not sent yet go back on sale. Nothing is refunded by this: use Refund on the order for those items.") : tt("Its stock goes back on sale. The payment isn't refunded by this: use Refund on the order for that.")}</p>
      <Field label={tt("Reason")} hint={tt("Optional, for your history")} className="mt-3">
        <TextInput value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error ? <Notice className="mt-3">{error}</Notice> : null}
    </Modal>
  )
}

/** Hold fulfillment: a reason, as Shopify asks, and a note for the shop's own history. */
function HoldDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (reason: HoldReason, note: string) => Promise<string | null> }) {
  const [reason, setReason] = React.useState<HoldReason>("out_of_stock")
  const [note, setNote] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  return (
    <Modal
      open
      onClose={onClose}
      title={tt("Hold fulfillment")}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {tt("Cancel")}
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={saving}
            data-hold-submit=""
            onClick={async () => {
              setSaving(true)
              setError(await onSubmit(reason, note.trim()))
              setSaving(false)
            }}
          >
            {saving ? tt("Saving…") : tt("Hold")}
          </button>
        </>
      }
    >
      <p className="text-[14px] leading-[21px] text-[#4b5563]">{tt("Nothing on this order ships, gets a label or goes to a partner until you release it.")}</p>
      <Field label={tt("Reason")} className="mt-3">
        <SelectInput value={reason} onChange={(v) => setReason(v as HoldReason)} data-hold-reason="">
          {HOLD_REASONS.map((r) => (
            <option key={r.id} value={r.id}>
              {tt(r.label)}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field label={tt("Note")} hint={tt("Optional, for your history")} className="mt-3">
        <TextInput value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} data-hold-note="" />
      </Field>
      {error ? <Notice className="mt-3">{error}</Notice> : null}
    </Modal>
  )
}

/** Where a partner location's order stands: sent (and what it costs you), held back, being sent again, or not sent and why. */
function PartnerSendLine({ state, fallback, currency, place }: { state: PartnerSend; fallback: string; currency: string; place: string | null }) {
  if (!state) return <p className="mx-4 mt-3 text-[12px] leading-[17px] text-[#6b7280]">{fallback}</p>
  if (state.state === "failed")
    return (
      <p className="mx-4 mt-3 rounded-lg bg-[#fef3f2] px-3 py-2 text-[12.5px] leading-[18px] text-[#b42318]" data-partner-send="failed">
        {state.message}
      </p>
    )
  const text =
    state.state === "sent"
      ? [state.message || tt("Sent to {name}", { name: place ?? tt("your partner") }), dateTime(state.at), state.cost ? tt("{cost} your cost", { cost: money(state.cost.cents, state.cost.currency || currency) }) : null].filter(Boolean).join(" · ")
      : state.state === "held"
        ? tt("Not sent yet: the order is on hold.")
        : tt("Sending it again. This updates in a moment.")
  return (
    <p className="mx-4 mt-3 text-[12px] leading-[17px] text-[#6b7280]" data-partner-send={state.state}>
      {text}
    </p>
  )
}

/**
 * Prints a packing slip on a computer without leaving the order: the page is read, put in a frame out of sight, and
 * the frame prints itself once its pictures are in. Null when it printed, else what went wrong. The phone's notice
 * (components/physical/slip-share printProgress) runs over it: the ring while it is made, the check once it is in.
 */
export async function printSlip(href: string): Promise<string | null> {
  const progress = printProgress()
  const res = await fetch(href, { credentials: "same-origin", cache: "no-store" }).catch(() => null)
  if (!res?.ok) {
    progress.failed()
    return null
  }
  const html = await res.text()
  document.querySelectorAll("iframe[data-packing-slip-frame]").forEach((f) => f.remove())
  const frame = document.createElement("iframe")
  frame.setAttribute("data-packing-slip-frame", "")
  frame.setAttribute("aria-hidden", "true")
  frame.tabIndex = -1
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none"
  frame.onload = () => {
    const w = frame.contentWindow
    if (!w) return progress.failed()
    progress.made()
    w.addEventListener("afterprint", () => {
      progress.done()
      window.setTimeout(() => frame.remove(), 0)
    })
    /* The check is seen, then the print dialog. */
    window.setTimeout(() => {
      w.focus()
      w.print()
      /* A browser whose print() returns at once without afterprint: the notice still goes. */
      window.setTimeout(() => progress.done(), 1500)
    }, PRINT_AFTER_MADE_MS)
  }
  frame.srcdoc = html
  document.body.appendChild(frame)
  return null
}

/* ─── The whole panel, on its own ────────────────────────────────────── */

/**
 * Everything above in one column, for a page that shows a physical order
 * without the Orders page around it (the help screenshots and
 * scripts/render-physical.tsx). The Orders page lays the same parts out in
 * its own columns.
 */
export function PhysicalOrderPanel({ orderRowId, revision = 0, className }: { orderRowId: string; revision?: number; className?: string }) {
  const state = usePhysicalOrder(orderRowId, revision)
  const { order } = state
  const groups = new Map<string, true>()
  if (order) for (const l of order.lines) if (l.requiresShipping) groups.set(`${l.fulfillmentMethod}:${l.locationId}`, true)
  return (
    <div className={cn("grid min-w-0 gap-4", className)}>
      <PhysicalFulfillment state={state} />
      <ShippingCard order={order} />
      <BuyerNoteCard order={order} />
      {order ? (
        <section className={cn(card, "min-w-0 px-4 py-4")}>
          <h3 className="mb-2 text-[13px] font-semibold text-[#1a1a2e]">{tt("Order history")}</h3>
          <ol className="space-y-2.5">
            {order.events.slice(0, 8).map((e) => (
              <li key={e.id} className="flex gap-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#c4c8cf]" />
                <div className="min-w-0">
                  <p className="text-[13px] text-[#1a1a2e]">{e.message}</p>
                  <p className="text-[12px] text-[#9ca3af]">{dateTime(e.createdAt)}</p>
                </div>
              </li>
            ))}
            {order.events.length === 0 ? <li className="text-[13px] text-[#6b7280]">{tt("Nothing yet.")}</li> : null}
          </ol>
        </section>
      ) : null}
    </div>
  )
}
