/**
 * ===========================================================================
 *  ROUND 37: THE SELLER'S PHYSICAL TOOLS IN /app
 * ===========================================================================
 * What a seller of physical products ran into in /app, each fixed here:
 *
 *   1. "Add the box you ship in" (Home's checklist and the readiness list)
 *      opened Settings › Shipping with "All shipping settings" folded shut
 *      after Quick setup, so no box form was anywhere on the page. The link
 *      now names the card (?section=packages) and Shipping opens on it.
 *   2. Home's "Add where your stock is" was ticked by the address-less place
 *      the product editor makes, so a seller was never asked where they ship
 *      from. It now asks for that place's address by name.
 *   3. Any action on an order page (resend receipt, download invoice, change
 *      email) wrote "Refunded order #…" to Settings › Activity, because the
 *      physical order's refund follow-up ran after every action.
 *   4. Start a return and Cancel order could be pressed twice while the first
 *      press was on its way: two returns, two emails to the buyer.
 *   5. A "Keep it, no need to send" return offered only "Mark received", so a
 *      seller had to say a parcel arrived that never would to refund it.
 *   6. A bulk Mark as fulfilled pressed again (an answer lost on the way) listed
 *      every order it had just shipped under "Not fulfilled: Already fulfilled".
 *   7. Receiving or cancelling a transfer left the readiness answer a minute old.
 *
 * Run: NODE_OPTIONS="--conditions=react-server" npx tsx tests/physical-seller-r37.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fakeDb } from "./_fake-db"
import { physicalSteps, physicalSetupDone, type PhysicalSetupFacts } from "@/lib/home/physical-setup"
import { physicalReadiness, shippingSectionAsked, shippingSectionHref, type ReadinessFacts } from "@/lib/physical/readiness"
import { bulkFulfil } from "@/lib/physical/bulk-fulfil-server"
import { moveReturn } from "@/lib/physical/orders-server"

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

const SHOP = "8b000000-0000-4000-8000-000000000001"
const STUDIO = "8b000000-0000-4000-8000-000000000002"
const MUG = "8b000000-0000-4000-8000-000000000003"
const MUG_V = "8b000000-0000-4000-8000-000000000004"
const CO = "8b000000-0000-4000-8000-0000000000c1"
const LINE = "8b000000-0000-4000-8000-0000000000a1"
const RET = "8b000000-0000-4000-8000-0000000000e1"
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

function shop() {
  const db = fakeDb({
    commerce_checkouts: [{ id: CO, creator_id: SHOP, status: "paid", fulfillment_status: "unfulfilled", return_status: "none", currency: "USD", buyer_email: "b@example.com", buyer_name: "Ana Pop", items_subtotal_cents: 1500, discount_cents: 0, shipping_cents: 0, shipping_discount_cents: 0, tax_cents: 0, total_cents: 1500, refunded_cents: 0, receipt_token: "tok_cccccccccccccccccccccccc", delivery_method: "ship", shipping_rate: { name: "Standard" }, shipping_address: { country: "US" }, lines: [{ title: "Mug", type: "physical" }], paid_at: ago(1), created_at: ago(1) }],
    orders: [{ id: LINE, creator_id: SHOP, checkout_id: CO, product_id: MUG, variant_id: MUG_V, quantity: 2, amount_cents: 1500, refund_amount_cents: 0, status: "completed", requires_shipping: true, fulfillment_location_id: STUDIO, product_snapshot: { title: "Mug", type: "physical" }, created_at: ago(1) }],
    inventory_reservations: [],
    fulfillments: [],
    fulfillment_items: [],
    fulfillment_events: [],
    commerce_returns: [],
    commerce_return_items: [],
    commerce_order_events: [],
    commerce_jobs: [],
    store_reasons: [],
  })
  ;(db as unknown as { rpc: (n: string, a: Record<string, unknown>) => Promise<unknown> }).rpc = async (name) => ({ data: name === "physical_inventory_apply" ? { applied: true, on_hand: 5, committed: 0, incoming: 0, available: 5 } : null, error: null })
  return db
}

async function main() {
  console.log("\n1. A link to a card inside Shipping opens on it")
  {
    check("the packages address", shippingSectionHref("packages") === "/app/settings?tab=shipping&section=packages")
    check("read back from the address", shippingSectionAsked("?tab=shipping&section=packages") === "packages" && shippingSectionAsked("?tab=shipping&section=fulfilment") === "fulfilment")
    check("  an older section, or none, asks for nothing here", shippingSectionAsked("?tab=shipping&section=delivery") === null && shippingSectionAsked("?tab=shipping") === null && shippingSectionAsked("") === null)
    const none: PhysicalSetupFacts = { fulfilmentChosen: true, locations: 1, rates: 1, pickupLocations: 0, physicalProducts: 1, stockedProducts: 1, packages: 0 }
    check("Home's Add the box you ship in goes to Packages", physicalSteps(none).find((s) => s.id === "package")?.href === "/app/settings?tab=shipping&section=packages")
    const facts: ReadinessFacts = {
      paymentsReady: true,
      products: [{ id: MUG, title: "Mug", live: true, requiresShipping: true, tracked: false, inStock: true, weightGrams: 300, priceCents: 1500, shippingProfileId: null, locationId: null }],
      profiles: [{ id: "p", name: "General", isDefault: true, zones: [{ id: "z", name: "US", countries: ["US"], regions: [], restOfWorld: false, rates: [{ id: "r", name: "Standard", kind: "weight", priceCents: 500, tiers: [{ from: 0, priceCents: 500 }], minValue: null, maxValue: null, freeOverCents: null, minDays: null, maxDays: null, active: true }] }] }] as never,
      locations: [],
      defaultLocationId: null,
      packages: 0,
      packageGrams: 0,
      taxMode: "none",
      taxRates: 0,
      contactEmail: true,
      businessDetails: null,
    }
    const pkg = physicalReadiness(facts).items.find((i) => i.id === "package")
    check("the readiness list's Add box goes there too", pkg?.href === "/app/settings?tab=shipping&section=packages", pkg)

    const ui = read("components/physical/shipping-settings.tsx")
    check("Shipping opens All shipping settings when a card is asked for", /const \[open, setOpen\] = React\.useState\(\(\) => !!asked \|\|/.test(ui) && /shippingSectionAsked\(window\.location\.search\)/.test(ui))
    check("  and goes to the card", /getElementById\(`shipping-\$\{asked\}`\)/.test(ui) && /id="shipping-packages"/.test(ui) && /id="shipping-fulfilment"/.test(ui))
    check("  a Fix pressed inside Settings is heard too", /storelib:shipping-section/.test(ui) && /takeShippingSection\(\)/.test(ui))
    const link = read("components/physical/readiness-client.tsx")
    check("ReadinessLink switches the tab in place for a link with a section", /\(&section=\[a-z_\]\+\)\?\$/.test(link) && /askShippingSection\(section\)/.test(link))
    check("Settings keeps ?section= on a link to Shipping (only an older section is rewritten)", /if \(to !== tab\)/.test(read("components/app/settings-form-new.tsx")))
  }

  console.log("\n2. Home asks for the address orders ship from")
  {
    const base: PhysicalSetupFacts = { fulfilmentChosen: true, locations: 1, rates: 1, pickupLocations: 0, physicalProducts: 1, stockedProducts: 1, packages: 1 }
    const step = physicalSteps({ ...base, shipFromMissing: "Shop location" }).find((s) => s.id === "location")!
    check("a place with no address is not done, and is named", !step.done && /address/i.test(step.label) && /Shop location/.test(step.line) && step.href === "/app/settings?tab=locations", step)
    check("  so the card stays until it has one", !physicalSetupDone({ ...base, shipFromMissing: "Shop location" }) && physicalSetupDone({ ...base, shipFromMissing: null }))
    check("facts without the field read as before", physicalSteps(base).find((s) => s.id === "location")?.done === true && physicalSteps({ ...base, locations: 0 }).find((s) => s.id === "location")?.done === false)
    check("  no location at all still asks to add one", /Add where your stock is/.test(physicalSteps({ ...base, locations: 0, shipFromMissing: "x" }).find((s) => s.id === "location")!.label))
    const server = read("lib/home/physical-setup-server.ts")
    check("the server picks the place as readiness does (default, else first fulfilling) and leaves partners alone", /fulfilling\.find\(\(l\) => l\.id === settings\?\.defaultLocationId\) \?\? fulfilling\[0\]/.test(server) && /PARTNER_KINDS = new Set\(\["print_on_demand", "dropshipper", "supplier", "third_party_logistics"\]\)/.test(server) && /!shipsFrom\.addressLine1 \|\| !shipsFrom\.city \|\| !shipsFrom\.country/.test(server))
  }

  console.log("\n3. Only a refund catches the order up as a refund")
  {
    const page = read("app/(storelib)/app/orders/order-detail.tsx")
    check("the physical order follows refunds, not every action", /usePhysicalOrder\(physicalOrder, refunds\)/.test(page) && !/usePhysicalOrder\(physicalOrder, revision\)/.test(page))
    check("  a refund from the dialog counts", /if \(action\.kind === "refund"\) setRefunds\(\(r\) => r \+ 1\)/.test(page))
    check("  a cancel request refunded in full counts when money went back", /if \(total > 0\) setRefunds\(\(r\) => r \+ 1\)/.test(page))
    check("the follow-up is what writes the Refunded activity", /refunded: "order\.refunded"/.test(read("app/api/physical/orders/[id]/route.ts")) && /if \(revision === 0 \|\| !orderId\) return/.test(read("components/physical/order-panel.tsx")))
  }

  console.log("\n4. Start a return and Cancel order: one press, one change")
  {
    const panel = read("components/physical/order-panel.tsx")
    const ret = panel.slice(panel.indexOf("function ReturnDialog("), panel.indexOf("function ReturnsCard("))
    check("Create return is off while it saves", /disabled=\{chosen === 0 \|\| saving\}/.test(ret) && /if \(saving\) return/.test(ret) && /setSaving\(true\)/.test(ret))
    const cancel = panel.slice(panel.indexOf("function CancelDialog("), panel.indexOf("function HoldDialog("))
    check("Cancel order is off while it saves", /disabled=\{saving\}/.test(cancel) && /if \(saving\) return/.test(cancel))
  }

  console.log("\n5. A return the buyer keeps")
  {
    const panel = read("components/physical/order-panel.tsx")
    const block = panel.slice(panel.indexOf("function ReturnBlock("), panel.indexOf("function CancelDialog("))
    check("approved, it offers Refund and Close, not Mark received", /const keep = r\.method === "no_return_needed"/.test(block) && /const settle = r\.status === "received" \|\| \(keep && r\.status === "approved"\)/.test(block) && /\(r\.status === "approved" && !keep\) \|\| r\.status === "in_transit"/.test(block) && /\{settle && canRefund && onRefund \?/.test(block))
    const db = shop()
    db.tables.fulfillments.push({ id: "8b000000-0000-4000-8000-0000000000f1", checkout_id: CO, creator_id: SHOP, status: "delivered", provider: "manual", notify_buyer: false, shipped_at: ago(1), created_at: ago(1) })
    db.tables.fulfillment_items.push({ fulfillment_id: "8b000000-0000-4000-8000-0000000000f1", order_id: LINE, quantity: 2 })
    db.tables.commerce_returns.push({ id: RET, checkout_id: CO, creator_id: SHOP, status: "approved", method: "no_return_needed", reason: "damaged", requested_by: "creator", refunded_cents: 0, created_at: ago(0) })
    db.tables.commerce_return_items.push({ id: "8b000000-0000-4000-8000-0000000000e2", return_id: RET, order_id: LINE, quantity: 1, restock: false, restocked_quantity: 0 })
    const closed = await moveReturn(db as never, SHOP, RET, { status: "completed" })
    check("the server closes it straight from approved", closed.ok && db.tables.commerce_returns[0].status === "completed", closed)
    const r2 = shop()
    r2.tables.commerce_returns.push({ id: RET, checkout_id: CO, creator_id: SHOP, status: "approved", method: "ship_back", reason: "damaged", requested_by: "creator", refunded_cents: 0, created_at: ago(0) })
    const shipBack = await moveReturn(r2 as never, SHOP, RET, { status: "completed" })
    check("  one that ships back still waits to be received", shipBack.ok === false)
  }

  console.log("\n6. Mark as fulfilled pressed again")
  {
    const db = shop()
    const first = await bulkFulfil(db as never, SHOP, { orders: [{ id: CO, carrier: null, trackingNumber: null }], notifyBuyer: false, key: "press-one" })
    check("the first press ships the order", first.length === 1 && first[0].ok && first[0].units === 2, first)
    const again = await bulkFulfil(db as never, SHOP, { orders: [{ id: CO, carrier: null, trackingNumber: null }], notifyBuyer: false, key: "press-one" })
    check("the same press again says it was fulfilled, with its units", again.length === 1 && again[0].ok && again[0].error === null && again[0].units === 2, again)
    check("  and ships nothing twice", db.tables.fulfillments.length === 1, db.tables.fulfillments.length)
    const other = await bulkFulfil(db as never, SHOP, { orders: [{ id: CO, carrier: null, trackingNumber: null }], notifyBuyer: false, key: "press-two" })
    check("a new press on a shipped order still says Already fulfilled", other.length === 1 && !other[0].ok && other[0].error === "Already fulfilled.", other)
  }

  console.log("\n7. Transfers")
  {
    const route = read("app/api/physical/transfers/[id]/route.ts")
    check("receiving and cancelling drop the cached readiness, as sending does", (route.match(/readinessChanged\(c, \{ recheck: false \}\)/g) ?? []).length === 3)
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
