/**
 * ROUND 37: CANCEL WHAT'S LEFT ON A PARTLY SHIPPED ORDER
 *
 * Part of an order went out and the rest won't. Cancel order refuses once anything shipped, and a part refund keeps
 * every unit owed, so such an order sat at Partially fulfilled with its stock held for good. Cancel what's left
 * (lib/physical/orders-server cancelRemaining) closes the units not sent: the order reads Fulfilled from what did
 * ship, the held stock goes back on sale once, and a shipment cancelled afterwards makes its own units owed again.
 * Nothing is refunded by it. Over the journey harness (in-memory PostgREST with the commerce functions).
 *
 * Run: node scripts/run-push-tests.mjs (in STRICT_SUITES)
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { Journey } from "./_journey/harness"
import { leftToShip, owedQuantity } from "../lib/physical/status"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 1200)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

async function main() {
  section("1. The rule: closed units are not owed, shipped ones always are")
  check("3 ordered, 1 shipped, 2 closed: nothing left", leftToShip({ quantity: 3, fulfilled: 1, requiresShipping: true, closedQuantity: 2 }) === 0)
  check("  its shipment cancelled: the shipped one is owed again", leftToShip({ quantity: 3, fulfilled: 0, requiresShipping: true, closedQuantity: 2 }) === 1)
  check("  a closed count never takes back what went out", owedQuantity({ quantity: 3, fulfilled: 3, closedQuantity: 2 }) === 3)
  check("  no closed count: as before", leftToShip({ quantity: 3, fulfilled: 1, requiresShipping: true }) === 2)

  section("2. A store that ships itself, an order of three mugs and a bowl")
  const j = await Journey.start()
  const seller = await j.signUp("rest37@example.com", { name: "Rae Rest" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "rae-shop" } })
  const creator = j.rows("creators")[0]
  await j.call("PUT /api/store/settings", { as: seller, body: { storeName: "Rae Shop", supportEmail: "hello@rae.example", defaultCountry: "US" } })
  await j.call("POST /api/payments/start", { as: seller, body: { agree: true, kind: "individual", country: "US" } })
  const acct = j.rows("creators")[0].stripe_account_id as string
  j.world.activate(acct)
  await j.webhook("account.updated", j.world.account(acct), { connect: true, account: acct })
  await j.call("POST /api/physical/onboarding", { as: seller, body: { model: "self" } })
  const loc = j.rows("inventory_locations")[0].id as string
  await j.call(`PATCH /api/physical/locations/${loc}`, { as: seller, body: { name: "Studio", kind: "home", addressLine1: "12 Main St", city: "Portland", region: "OR", postalCode: "97201", country: "US" } })
  const profileId = j.rows("shipping_profiles")[0].id as string
  await j.call("POST /api/physical/shipping/zones", { as: seller, body: { profileId, countries: ["US"], name: "US" } })
  const zone = j.rows("shipping_zones").find((z) => (z.countries ?? []).includes("US"))
  await j.call("POST /api/physical/shipping/rates", { as: seller, body: { zoneId: zone?.id, kind: "flat", name: "Ground", priceCents: 800, minDays: 1, maxDays: 2 } })
  const newProduct = (title: string, priceCents: number) => {
    const [row] = j.db.insert("products", { creator_id: creator.id, type: "physical", title, slug: title.toLowerCase(), description: `<p>${title}</p>`, status: "published", price_cents: priceCents, thumbnail_url: "https://cdn.example.com/p.jpg", pay_what_you_want: false }, {})
    return row.id as string
  }
  const mug = newProduct("Mug", 1250)
  const bowl = newProduct("Bowl", 3000)
  await j.call(`PUT /api/physical/products/${mug}`, { as: seller, body: { variants: [{ options: [], priceCents: 1250, sku: "MUG", weightGrams: 300, stock: { [loc]: 10 } }], requiresShipping: true, weightGrams: 300, taxable: false, trackInventory: true, fulfillmentLocationId: loc } })
  await j.call(`PUT /api/physical/products/${bowl}`, { as: seller, body: { variants: [{ options: [], priceCents: 3000, sku: "BOWL", weightGrams: 400, stock: { [loc]: 5 } }], requiresShipping: true, weightGrams: 400, taxable: false, trackInventory: true, fulfillmentLocationId: loc } })
  const mugV = j.rows("product_variants").find((v) => v.product_id === mug)!.id as string
  const bowlV = j.rows("product_variants").find((v) => v.product_id === bowl)!.id as string
  const lv = (v: string) => {
    const l = j.rows("inventory_levels").find((x) => x.variant_id === v && x.location_id === loc)
    return { onHand: Number(l?.on_hand ?? 0), committed: Number(l?.committed ?? 0) }
  }
  const address = { name: "Lee Park", line1: "500 Oak Ave", city: "Seattle", region: "WA", postalCode: "98101", country: "US" }
  const cart = [{ productId: mug, variantId: null, quantity: 3 }, { productId: bowl, variantId: null, quantity: 1 }]
  const q = await j.call("POST /api/physical/checkout/quote", { body: { items: cart, shopId: creator.id, country: "US", postalCode: "98101" } })
  const ground = (q.json?.delivery?.options ?? []).find((o: any) => o.name === "Ground")?.id
  await j.call("POST /api/physical/checkout", { body: { shopId: creator.id, items: cart, email: "lee@example.com", name: address.name, address, deliveryOptionId: ground, clientKey: "rest37-1" } })
  const co0 = j.rows("commerce_checkouts").find((c) => c.client_key === "rest37-1")!
  const paid = j.world.pay(co0.stripe_session_id)
  await j.webhook("payment_intent.succeeded", paid.intent)
  await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
  const co = j.rows("commerce_checkouts").find((c) => c.id === co0.id)!
  const mugLine = j.rows("orders").find((o) => o.checkout_id === co.id && o.product_id === mug)!
  check("paid, four units held", co.status === "paid" && lv(mugV).committed === 3 && lv(bowlV).committed === 1, { status: co.status, mug: lv(mugV), bowl: lv(bowlV) })
  const act = (body: Record<string, unknown>) => j.call(`POST /api/physical/orders/${co.id}`, { as: seller, body })

  section("3. Nothing shipped yet: that is Cancel order")
  const early = await act({ action: "cancel_rest" })
  check("refused, nothing changed", early.status === 400 && /Cancel order/.test(String(early.json?.error)) && lv(mugV).committed === 3, { status: early.status, body: early.json })

  section("4. One mug shipped, then the rest cancelled")
  const f1 = await act({ action: "fulfil", items: [{ orderId: mugLine.id, quantity: 1 }], carrier: "UPS", trackingNumber: "1Z999AA10123456784", key: "rest37-ship-1", locationId: loc })
  check("one mug out: Partially fulfilled", f1.status === 200 && f1.json?.order?.fulfillmentStatus === "partially_fulfilled" && lv(mugV).onHand === 9 && lv(mugV).committed === 2, { status: f1.status, mug: lv(mugV) })
  const plain = await act({ action: "cancel" })
  check("  Cancel order still refuses, as it should", plain.status === 400, plain.json)
  const rest = await act({ action: "cancel_rest", reason: "Out of glaze" })
  check("Cancel what's left: the order reads Fulfilled", rest.status === 200 && rest.json?.order?.fulfillmentStatus === "fulfilled" && !rest.json?.order?.cancelledAt, { status: rest.status, body: rest.json?.error, f: rest.json?.order?.fulfillmentStatus })
  check("  two mugs and the bowl back on sale, the shipped mug still gone", lv(mugV).onHand === 9 && lv(mugV).committed === 0 && lv(bowlV).onHand === 5 && lv(bowlV).committed === 0, { mug: lv(mugV), bowl: lv(bowlV) })
  check("  nothing refunded by it", j.rows("orders").filter((o) => o.checkout_id === co.id).every((o) => !Number(o.refund_amount_cents)), j.rows("orders").map((o) => o.refund_amount_cents))
  const ev = j.rows("commerce_order_events").filter((e) => e.checkout_id === co.id && e.kind === "order.rest_cancelled")
  check("  one entry on the timeline naming what won't ship", ev.length === 1 && /Mug ×2/.test(ev[0].message) && /Bowl ×1/.test(ev[0].message) && /Out of glaze/.test(ev[0].message), ev.map((e) => e.message))
  check("  the line's snapshot kept whole, with the closed count", j.rows("orders").find((o) => o.id === mugLine.id)?.product_snapshot?.closed_quantity === 2 && !!j.rows("orders").find((o) => o.id === mugLine.id)?.product_snapshot?.title, j.rows("orders").find((o) => o.id === mugLine.id)?.product_snapshot)
  const again = await act({ action: "cancel_rest" })
  check("  pressed again: nothing more released, no second entry", again.status === 200 && lv(mugV).committed === 0 && lv(mugV).onHand === 9 && j.rows("commerce_order_events").filter((e) => e.checkout_id === co.id && e.kind === "order.rest_cancelled").length === 1, { status: again.status, mug: lv(mugV) })
  const more = await act({ action: "fulfil", items: [{ orderId: mugLine.id, quantity: 1 }], carrier: "UPS", trackingNumber: "1Z999AA10123456785", key: "rest37-ship-2", locationId: loc })
  check("  a closed unit can't be shipped", more.status === 400 && lv(mugV).onHand === 9, { status: more.status, body: more.json })

  section("5. The shipped mug's shipment cancelled afterwards")
  const shipment = j.rows("fulfillments").find((f) => f.checkout_id === co.id && f.status !== "cancelled")!
  const undo = await act({ action: "shipment", fulfillmentId: shipment.id, status: "cancelled" })
  check("that one mug is owed again and held, the closed ones stay closed", undo.status === 200 && undo.json?.order?.fulfillmentStatus === "unfulfilled" && lv(mugV).onHand === 10 && lv(mugV).committed === 1 && lv(bowlV).committed === 0, { status: undo.status, f: undo.json?.order?.fulfillmentStatus, mug: lv(mugV), bowl: lv(bowlV) })

  section("6. On the order page")
  const panel = readFileSync("components/physical/order-panel.tsx", "utf8")
  check("Cancel what's left shows once something shipped, Cancel order only before", /live\.length > 0 \? \[\{ label: tt\("Cancel what's left"\)/.test(panel) && /live\.length === 0 \? \[\{ label: tt\("Cancel order"\)/.test(panel))
  check("  its dialog says nothing is refunded by it", /Nothing is refunded by this: use Refund on the order for those items\./.test(panel))
  const slips = readFileSync("app/api/physical/orders/packing-slips/route.ts", "utf8")
  check("  packing slips leave out an order with nothing left to ship, closed units included", /order\.lines\.some\(\(l\) => leftToShip\(l\) > 0\)/.test(slips))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
