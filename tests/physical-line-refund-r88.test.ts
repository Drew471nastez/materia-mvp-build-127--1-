/**
 * ===========================================================================
 *  ROUND 88: ONE ITEM OF A PHYSICAL ORDER REFUNDED BEFORE IT SHIPPED
 * ===========================================================================
 * A buyer orders a mug and a poster. The mug is out, so the seller refunds the
 * mug's line in full from the order's Refund dialog (app/api/stripe/refund),
 * which then catches the order up (lib/physical/orders-server noteRefund and
 * restateCheckoutRefunds). Before this round:
 *
 *   - the refunded mug stayed in the Unfulfilled card and in Fulfill's items,
 *     and the server accepted shipping it, so the seller could send an item
 *     the buyer had already been paid back for;
 *   - shipping the poster left the order "Partially fulfilled" for good,
 *     in the To ship list, waiting on an item nobody owes any more;
 *   - the mug's unit stayed committed, so the shop showed one fewer on sale
 *     than it had (only a refund of the whole order released stock).
 *
 * Now a line refunded in full owes nothing that has not already gone out
 * (lib/physical/status leftToShip), and its unshipped units are released
 * from the order's reservation once, keyed by the line.
 *
 * Run: NODE_OPTIONS="--conditions=react-server" npx tsx tests/physical-line-refund-r88.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fakeDb } from "./_fake-db"
import { fulfilParcels, noteRefund, restateCheckoutRefunds, updateShipment } from "@/lib/physical/orders-server"
import * as status from "@/lib/physical/status"

/* Read off the module, so the run before the fix reports each check rather than stopping at the import. */
const { fulfillmentStatusOf } = status
const leftToShip = (status as unknown as { leftToShip?: (l: { quantity: number; fulfilled: number; requiresShipping: boolean; amountCents: number; refundedCents: number }) => number }).leftToShip ?? (() => Number.NaN)

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok  ${name}`)
  } else {
    failed++
    console.log(`  FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail, null, 1)?.slice(0, 1500))
  }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

const SHOP = "8a000000-0000-4000-8000-000000000001"
const STUDIO = "8a000000-0000-4000-8000-000000000002"
const MUG = "8a000000-0000-4000-8000-000000000003"
const MUG_V = "8a000000-0000-4000-8000-000000000004"
const POSTER = "8a000000-0000-4000-8000-000000000005"
const POSTER_V = "8a000000-0000-4000-8000-000000000006"
const CO = "8a000000-0000-4000-8000-0000000000c1"
const MUG_LINE = "8a000000-0000-4000-8000-0000000000a1"
const POSTER_LINE = "8a000000-0000-4000-8000-0000000000a2"
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

function shop() {
  const db = fakeDb({
    commerce_checkouts: [{ id: CO, creator_id: SHOP, status: "paid", fulfillment_status: "unfulfilled", return_status: "none", currency: "USD", buyer_email: "b@example.com", buyer_name: "Ana Pop", items_subtotal_cents: 4000, discount_cents: 0, shipping_cents: 0, shipping_discount_cents: 0, tax_cents: 0, total_cents: 4000, refunded_cents: 0, receipt_token: "tok_bbbbbbbbbbbbbbbbbbbbbbbb", delivery_method: "ship", shipping_rate: { name: "Standard" }, lines: [{ title: "Mug", type: "physical" }, { title: "Poster", type: "physical" }], paid_at: ago(1), created_at: ago(1) }],
    orders: [
      { id: MUG_LINE, checkout_id: CO, product_id: MUG, variant_id: MUG_V, quantity: 1, amount_cents: 1500, refund_amount_cents: 0, status: "completed", requires_shipping: true, fulfillment_location_id: STUDIO, product_snapshot: { title: "Mug", type: "physical" }, created_at: ago(1) },
      { id: POSTER_LINE, checkout_id: CO, product_id: POSTER, variant_id: POSTER_V, quantity: 1, amount_cents: 2500, refund_amount_cents: 0, status: "completed", requires_shipping: true, fulfillment_location_id: STUDIO, product_snapshot: { title: "Poster", type: "physical" }, created_at: ago(1) },
    ],
    inventory_reservations: [
      { id: "8a000000-0000-4000-8000-0000000000r1", checkout_id: CO, creator_id: SHOP, variant_id: MUG_V, location_id: STUDIO, quantity: 1, fulfilled_quantity: 0, status: "sold" },
      { id: "8a000000-0000-4000-8000-0000000000r2", checkout_id: CO, creator_id: SHOP, variant_id: POSTER_V, location_id: STUDIO, quantity: 1, fulfilled_quantity: 0, status: "sold" },
    ],
    fulfillments: [],
    fulfillment_items: [],
    fulfillment_events: [],
    commerce_returns: [],
    commerce_return_items: [],
    commerce_order_events: [],
    commerce_jobs: [],
    store_reasons: [],
  })
  const calls: { name: string; args: Record<string, unknown> }[] = []
  ;(db as unknown as { rpc: (n: string, a: Record<string, unknown>) => Promise<unknown> }).rpc = async (name, args) => {
    calls.push({ name, args })
    return { data: name === "physical_inventory_apply" ? { applied: true, on_hand: 5, committed: 0, incoming: 0, available: 5 } : null, error: null }
  }
  return { db, calls }
}

async function main() {
  console.log("\nPure: what a line still owes")
  check("a line refunded in full owes nothing that has not shipped", leftToShip({ quantity: 2, fulfilled: 0, requiresShipping: true, amountCents: 3000, refundedCents: 3000 }) === 0)
  check("  a line partly refunded still ships", leftToShip({ quantity: 2, fulfilled: 0, requiresShipping: true, amountCents: 3000, refundedCents: 1000 }) === 2)
  check("  an unrefunded line ships what is left", leftToShip({ quantity: 3, fulfilled: 1, requiresShipping: true, amountCents: 3000, refundedCents: 0 }) === 2)
  check("  a free line is never read as refunded", leftToShip({ quantity: 1, fulfilled: 0, requiresShipping: true, amountCents: 0, refundedCents: 0 }) === 1)
  check("every shipping line refunded before it left: nothing to ship, not Unfulfilled", fulfillmentStatusOf([{ orderId: "a", quantity: 0, requiresShipping: true, fulfilled: 0, returned: 0 }]) === "cancelled")

  console.log("\nThe mug refunded in full, then the poster shipped")
  {
    const { db, calls } = shop()
    /* The refund route wrote the line, then caught the order up (app/api/stripe/refund). */
    db.tables.orders[0].refund_amount_cents = 1500
    db.tables.orders[0].status = "refunded"
    await restateCheckoutRefunds(db as never, [CO], "creator")
    const noted = await noteRefund(db as never, SHOP, CO, null)
    check("the order is partly refunded", noted.ok && noted.order.status === "partially_refunded", noted)

    const release = calls.filter((c) => c.name === "physical_inventory_apply" && c.args.p_variant === MUG_V)
    check("the mug's unit is released from what the order holds, once", release.length === 1 && release[0].args.p_committed === -1 && release[0].args.p_location === STUDIO && release[0].args.p_on_hand === 0, calls)
    check("  the poster's is left alone", !calls.some((c) => c.name === "physical_inventory_apply" && c.args.p_variant === POSTER_V), calls)
    const mugHold = db.tables.inventory_reservations.find((r) => r.variant_id === MUG_V)
    check("  the reservation no longer counts it, so cancelling later releases nothing twice", mugHold?.quantity === 0 && mugHold?.status === "released", mugHold)
    check("  the cancel-everything release was not used (the poster still ships)", !calls.some((c) => c.name === "physical_cancel_unfulfilled"), calls)

    const shipPoster = await fulfilParcels(db as never, SHOP, CO, { parcels: [{ items: [{ orderId: POSTER_LINE, quantity: 1 }], carrier: null }], notifyBuyer: false })
    check("shipping the poster fulfils the order", shipPoster.ok && shipPoster.order.fulfillmentStatus === "fulfilled" && db.tables.commerce_checkouts[0].fulfillment_status === "fulfilled", { status: (shipPoster as { order?: { fulfillmentStatus?: string } }).order?.fulfillmentStatus, stored: db.tables.commerce_checkouts[0].fulfillment_status })
    const shipMug = await fulfilParcels(db as never, SHOP, CO, { parcels: [{ items: [{ orderId: MUG_LINE, quantity: 1 }], carrier: null }], notifyBuyer: false })
    check("shipping the refunded mug afterwards is refused", shipMug.ok === false, shipMug)
  }

  console.log("\nThe same refund seen again (the page's follow-up, Stripe's event)")
  {
    const { db, calls } = shop()
    db.tables.orders[0].refund_amount_cents = 1500
    db.tables.orders[0].status = "refunded"
    await restateCheckoutRefunds(db as never, [CO], "creator")
    await noteRefund(db as never, SHOP, CO, null)
    await restateCheckoutRefunds(db as never, [CO], "webhook")
    const release = calls.filter((c) => c.name === "physical_inventory_apply")
    check("released once, under one key", release.length === 1 && release[0].args.p_key === `refund_line:${MUG_LINE}:0`, calls)
  }

  console.log("\nThe mug shipped, refunded in full, then its shipment cancelled")
  {
    const { db, calls } = shop()
    const F = "8a000000-0000-4000-8000-0000000000f1"
    db.tables.fulfillments.push({ id: F, checkout_id: CO, creator_id: SHOP, status: "shipped", provider: "manual", carrier: null, tracking_number: null, notify_buyer: false, shipped_at: ago(1), created_at: ago(1) })
    db.tables.fulfillment_items.push({ fulfillment_id: F, order_id: MUG_LINE, quantity: 1 })
    db.tables.inventory_movements = [{ idempotency_key: `fulfill:${F}:${MUG_LINE}`, variant_id: MUG_V, location_id: STUDIO }]
    Object.assign(db.tables.inventory_reservations[0], { fulfilled_quantity: 1, status: "fulfilled" })
    db.tables.orders[0].refund_amount_cents = 1500
    db.tables.orders[0].status = "refunded"
    await noteRefund(db as never, SHOP, CO, null)
    check("refunded after it shipped: nothing released (it left; a return brings it back)", !calls.some((c) => c.name === "physical_inventory_apply"), calls)
    const cancelled = await updateShipment(db as never, SHOP, F, { status: "cancelled", notifyBuyer: false })
    const applied = calls.filter((c) => c.name === "physical_inventory_apply")
    const held = applied.find((c) => String(c.args.p_key).startsWith("unfulfill:"))
    const freed = applied.find((c) => String(c.args.p_key).startsWith("refund_line:"))
    check("its shipment cancelled: the unit is back on the shelf and not held for an order that will never send it", cancelled.ok && held?.args.p_committed === 1 && freed?.args.p_committed === -1 && db.tables.inventory_reservations[0].quantity === 0, { applied, res: db.tables.inventory_reservations[0] })
    check("  and the mug is not offered to ship again", cancelled.ok && !cancelled.order.lines.some((l) => l.orderId === MUG_LINE && leftToShip(l) > 0))
  }

  console.log("\nA line refunded only in part")
  {
    const { db, calls } = shop()
    db.tables.orders[0].refund_amount_cents = 500
    db.tables.orders[0].status = "refunded"
    await noteRefund(db as never, SHOP, CO, null)
    check("keeps its stock and still ships", !calls.some((c) => c.name === "physical_inventory_apply") && (await fulfilParcels(db as never, SHOP, CO, { parcels: [{ items: [{ orderId: MUG_LINE, quantity: 1 }], carrier: null }], notifyBuyer: false })).ok)
  }

  console.log("\nThe seller's screens read the same rule")
  {
    const panel = read("components/physical/order-panel.tsx")
    check("the order panel's Unfulfilled card and Fulfill read leftToShip, not quantity less fulfilled", /leftToShip/.test(panel) && !/l\.quantity - l\.fulfilled/.test(panel))
    const bulk = read("lib/physical/bulk-fulfil-server.ts")
    check("bulk Fulfill reads it too", /leftToShip/.test(bulk) && !/l\.quantity - l\.fulfilled/.test(bulk))
    check("so do the packing slip, the partner hand-off and the forward to a print partner", [read("lib/physical/packing-slip.ts"), read("lib/physical/partner-link.ts"), read("lib/physical/partner-server.ts"), read("lib/integrations/fulfilment/forward-server.ts")].every((s) => /leftToShip/.test(s) && !/l\.quantity - l\.fulfilled/.test(s)))
    check("and buying a label or taking a ShipStation shipment back never ships the refunded line", [read("lib/integrations/shipping/labels-server.ts"), read("lib/integrations/shipping/shipstation-server.ts")].every((s) => /leftToShip/.test(s) && !/l\.quantity - l\.fulfilled/.test(s) && !/l\.quantity > l\.fulfilled/.test(s)))
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
