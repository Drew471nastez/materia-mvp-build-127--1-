/**
 * ROUND 37: A PHYSICAL ORDER'S LIFE AFTER THE BUYER PAYS, SERVER SIDE
 *
 * One dollar store over the journey harness (tests/_journey: in-memory
 * PostgREST with the commerce functions, a Stripe world whose webhooks are
 * signed and delivered to the real webhook route, the cron and Mailgun's
 * mailbox), walked from the payment to the parcel:
 *
 *   paid          Stripe's three events, each sent twice: one order line per
 *                 cart line, its variant, quantity, shipping share and
 *                 currency, the address on the checkout, the stock committed
 *                 once
 *   told          the buyer's confirmation and the seller's new order email:
 *                 the lines listed at full price above a Subtotal that is
 *                 every line at full price, then the code's discount, so the
 *                 rows add up. They listed each line less its discount and
 *                 then took the discount off again (round 37)
 *   ship to       the company the buyer typed is on the seller's "Ship to",
 *                 as it is on the buyer's email and the label. It was left
 *                 out of the seller's email (round 37)
 *   shipped       Fulfill with tracking takes the stock once; the same press
 *                 again ships nothing more; a shipment cancelled puts it back
 *                 and holds it for the order again; delivered emails
 *   address       the shop changes the address of an order already emailed
 *                 to a supplier: the supplier still has the old one, and the
 *                 order says so, naming the new one. Nothing did (round 37),
 *                 while the buyer was told it "will be sent" to the new one
 *   late payment  paid after the hold expired: the stock taken again, once
 *   cash          cash on delivery placed, then cancelled: stock back, the
 *                 lines stop being a sale
 *   pickup        ready and picked up, the stock taken at the pickup point
 *
 * Run: node scripts/run-push-tests.mjs (in STRICT_SUITES)
 */
import "./_journey/env"
import { Journey, type Person } from "./_journey/harness"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 1200)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)
const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8199;|&#65279;|&#847;/g, "")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&minus;|\u2212/g, "-")
    .replace(/\s+/g, " ")

async function runJobs(j: Journey) {
  for (const job of j.rows("commerce_jobs")) if ((job.status === "queued" || job.status === "failed") && !String(job.idempotency_key ?? "").startsWith("email:low_stock:")) job.run_after = new Date(Date.now() - 1000).toISOString()
  await j.cron()
}
const act = (j: Journey, seller: Person, checkoutId: string, body: Record<string, unknown>) => j.call(`POST /api/physical/orders/${checkoutId}`, { as: seller, body })

async function main() {
  const j = await Journey.start()

  section("1. A dollar store that ships itself, asks for a company, and has a supplier")
  const seller = await j.signUp("orders37@example.com", { name: "Ora Orders" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "ora-shop" } })
  const creator = j.rows("creators")[0]
  await j.call("PUT /api/store/settings", { as: seller, body: { storeName: "Ora Shop", supportEmail: "hello@ora.example", defaultCountry: "US", checkout: { company: "optional" } } })
  await j.call("POST /api/payments/start", { as: seller, body: { agree: true, kind: "individual", country: "US" } })
  const acct = j.rows("creators")[0].stripe_account_id as string
  j.world.activate(acct)
  await j.webhook("account.updated", j.world.account(acct), { connect: true, account: acct })
  await j.call("POST /api/physical/onboarding", { as: seller, body: { model: "self" } })
  const loc = j.rows("inventory_locations")[0].id as string
  await j.call(`PATCH /api/physical/locations/${loc}`, { as: seller, body: { name: "Studio", kind: "home", addressLine1: "12 Main St", city: "Portland", region: "OR", postalCode: "97201", country: "US", pickupEnabled: true, pickupInstructions: "Ring the bell." } })
  const profileId = j.rows("shipping_profiles")[0].id as string
  await j.call("POST /api/physical/shipping/zones", { as: seller, body: { profileId, countries: ["US"], name: "US" } })
  const zone = j.rows("shipping_zones").find((z) => (z.countries ?? []).includes("US"))
  await j.call("POST /api/physical/shipping/rates", { as: seller, body: { zoneId: zone?.id, kind: "flat", name: "Ground", priceCents: 800, minDays: 1, maxDays: 2 } })
  const newProduct = (title: string, priceCents: number) => {
    const [row] = j.db.insert("products", { creator_id: creator.id, type: "physical", title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), description: `<p>${title}</p>`, status: "published", price_cents: priceCents, thumbnail_url: "https://cdn.example.com/p.jpg", pay_what_you_want: false }, {})
    return row.id as string
  }
  const bowl = newProduct("Tea Bowl", 3000)
  const savedBowl = await j.call(`PUT /api/physical/products/${bowl}`, {
    as: seller,
    body: {
      options: [{ name: "Colour", values: ["Blue", "Black"] }],
      variants: [
        { options: ["Blue"], priceCents: 3000, sku: "BOWL-BL", weightGrams: 400, stock: { [loc]: 5 } },
        { options: ["Black"], priceCents: 3500, sku: "BOWL-BK", weightGrams: 400, stock: { [loc]: 5 } },
      ],
      requiresShipping: true,
      weightGrams: 400,
      taxable: false,
      trackInventory: true,
      fulfillmentLocationId: loc,
    },
  })
  const mug = newProduct("Mug", 1250)
  const savedMug = await j.call(`PUT /api/physical/products/${mug}`, { as: seller, body: { variants: [{ options: [], priceCents: 1250, sku: "MUG", weightGrams: 300, stock: { [loc]: 10 } }], requiresShipping: true, weightGrams: 300, taxable: false, trackInventory: true, fulfillmentLocationId: loc } })
  check("both products saved with their stock", savedBowl.status === 200 && savedMug.status === 200, [savedBowl.json, savedMug.json])
  const black = j.rows("product_variants").find((v) => v.product_id === bowl && v.sku === "BOWL-BK")!.id as string
  const mugV = j.rows("product_variants").find((v) => v.product_id === mug)!.id as string
  const lv = (v: string, at = loc) => {
    const l = j.rows("inventory_levels").find((x) => x.variant_id === v && x.location_id === at)
    return { onHand: Number(l?.on_hand ?? 0), committed: Number(l?.committed ?? 0) }
  }
  await j.call("POST /api/coupons", { as: seller, body: { code: "TEN", discount_type: "percentage", discount_value: 10 } })

  const address = { name: "Lee Park", company: "Park Ceramics LLC", line1: "500 Oak Ave", city: "Seattle", region: "WA", postalCode: "98101", country: "US", phone: "+1 206 555 0100" }
  const ground = async (items: unknown[]) => {
    const q = await j.call("POST /api/physical/checkout/quote", { body: { items, shopId: creator.id, country: "US", postalCode: "98101" } })
    return (q.json?.delivery?.options ?? []).find((o: any) => o.name === "Ground")?.id as string | undefined
  }

  section("2. Paid by card: Stripe's events, each twice")
  const cart = [
    { productId: bowl, variantId: black, quantity: 1 },
    { productId: mug, variantId: null, quantity: 3 },
  ]
  const start = await j.call("POST /api/physical/checkout", { body: { shopId: creator.id, items: cart, email: "lee@example.com", name: address.name, address, deliveryOptionId: await ground(cart), clientKey: "orders37-card-1", couponCode: "TEN" } })
  const co0 = j.rows("commerce_checkouts").find((c) => c.client_key === "orders37-card-1")
  check("the checkout starts and holds the stock", start.status === 200 && !!co0?.stripe_session_id && lv(black).committed === 1 && lv(mugV).committed === 3, { status: start.status, body: start.json, bowl: lv(black), mug: lv(mugV) })
  const paid = j.world.pay(co0!.stripe_session_id)
  for (let k = 0; k < 2; k++) {
    await j.webhook("charge.succeeded", paid.charge!)
    await j.webhook("payment_intent.succeeded", paid.intent)
    await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
  }
  const co = j.rows("commerce_checkouts").find((c) => c.id === co0!.id)!
  const lines = j.rows("orders").filter((o) => o.checkout_id === co.id)
  const bowlLine = lines.find((l) => l.product_id === bowl)
  const mugLine = lines.find((l) => l.product_id === mug)
  check("paid: $72.50 less $7.25, $8.00 shipping, $73.25, as Stripe charged", co.status === "paid" && co.items_subtotal_cents === 7250 && co.discount_cents === 725 && co.shipping_cents === 800 && co.total_cents === 7325 && paid.intent.amount === 7325, { status: co.status, sub: co.items_subtotal_cents, disc: co.discount_cents, ship: co.shipping_cents, total: co.total_cents, charged: paid.intent.amount })
  check("  the address is the order's, company and all", co.shipping_address?.line1 === "500 Oak Ave" && co.shipping_address?.company === "Park Ceramics LLC" && co.shipping_address?.city === "Seattle", co.shipping_address)
  check("  one order line per cart line, written once however often Stripe said it", lines.length === 2 && !!bowlLine && !!mugLine, lines.map((l) => [l.product_id, l.quantity]))
  check("  each with its variant, quantity, dollars, and a share of the shipping that adds up", bowlLine?.variant_id === black && bowlLine?.quantity === 1 && mugLine?.quantity === 3 && lines.every((l) => l.currency === "usd") && lines.reduce((n, l) => n + Number(l.shipping_cents), 0) === 800 && lines.reduce((n, l) => n + Number(l.amount_cents), 0) === 7325, lines.map((l) => ({ v: l.variant_id, q: l.quantity, cur: l.currency, amt: l.amount_cents, ship: l.shipping_cents })))
  check("  the stock is committed once, nothing taken off the shelf yet", lv(black).committed === 1 && lv(black).onHand === 5 && lv(mugV).committed === 3 && lv(mugV).onHand === 10, { bowl: lv(black), mug: lv(mugV) })

  section("3. Told: the buyer's confirmation and the seller's new order")
  await runJobs(j)
  const conf = j.net.to("lee@example.com").filter((m) => /confirmed/i.test(m.subject))
  const confText = conf[0] ? words(conf[0].html) : ""
  check("the buyer gets one confirmation", conf.length === 1, j.net.to("lee@example.com").map((m) => m.subject))
  check("  the lines at full price, $35.00 and $37.50, above Subtotal $72.50 and the code's -$7.25", /Tea Bowl Black · Qty 1 \$35\.00/.test(confText) && /Mug Qty 3 \$37\.50/.test(confText) && /Subtotal \$72\.50/.test(confText) && /Discount \(TEN\) -\$7\.25/.test(confText) && /Shipping \$8\.00/.test(confText) && /Total \$73\.25/.test(confText), confText.slice(0, 900))
  check("  never a line less its discount, which took it off twice to the eye", !/\$31\.50|\$33\.75/.test(confText), confText.slice(0, 900))
  check("  the plain text says the same", conf[0] ? /1 x Tea Bowl \(Black\): \$35\.00/.test(conf[0].text ?? "") && /3 x Mug: \$37\.50/.test(conf[0].text ?? "") : false, conf[0]?.text?.slice(0, 600))
  check("  where it goes and how: the address with the company, and Ground", /Shipping address Lee Park Park Ceramics LLC 500 Oak Ave Seattle, WA, 98101 United States/.test(confText) && /Shipping method Ground/.test(confText), confText.slice(0, 1400))
  const sale = j.net.to("hello@ora.example").find((m) => /sale|order/i.test(m.subject) && /Tea Bowl/.test(m.subject))
  const saleText = sale ? words(sale.html) : ""
  check("the seller hears of it once", j.net.to("hello@ora.example").filter((m) => /Tea Bowl/.test(m.subject) && !/Low stock/.test(m.subject)).length === 1, j.net.to("hello@ora.example").map((m) => m.subject))
  check("  its lines at full price too, adding up to the Subtotal", /Tea Bowl Black · Qty 1 \$35\.00/.test(saleText) && /Mug Qty 3 \$37\.50/.test(saleText) && /Subtotal \$72\.50/.test(saleText) && /Discount \(TEN\) -\$7\.25/.test(saleText) && /Total paid \$73\.25/.test(saleText) && !/\$31\.50|\$33\.75/.test(saleText), saleText.slice(0, 900))
  check("  Ship to names the company the parcel goes to", /Ship to Lee Park, Park Ceramics LLC, 500 Oak Ave/.test(saleText), saleText.slice(saleText.indexOf("Delivery"), saleText.indexOf("Delivery") + 300))

  section("4. Shipped, once")
  const f1 = await act(j, seller, co.id, { action: "fulfil", items: [{ orderId: mugLine!.id, quantity: 2 }], carrier: "UPS", trackingNumber: "1Z999AA10123456784", key: "orders37-ship-1", locationId: loc })
  check("two mugs shipped: partly fulfilled, two off the shelf and out of the commitment", f1.status === 200 && f1.json?.order?.fulfillmentStatus === "partially_fulfilled" && lv(mugV).onHand === 8 && lv(mugV).committed === 1, { status: f1.status, body: f1.json?.error, mug: lv(mugV) })
  const again = await act(j, seller, co.id, { action: "fulfil", items: [{ orderId: mugLine!.id, quantity: 2 }], carrier: "UPS", trackingNumber: "1Z999AA10123456784", key: "orders37-ship-1", locationId: loc })
  check("  the same press again ships nothing more", again.status === 200 && lv(mugV).onHand === 8 && lv(mugV).committed === 1 && j.rows("fulfillments").filter((f) => f.checkout_id === co.id).length === 1, { status: again.status, mug: lv(mugV) })
  const over = await act(j, seller, co.id, { action: "fulfil", items: [{ orderId: mugLine!.id, quantity: 2 }], carrier: "UPS", trackingNumber: "1Z999AA10123456785", key: "orders37-ship-2", locationId: loc })
  check("  more than is left is refused", over.status === 400 && lv(mugV).onHand === 8, { status: over.status, body: over.json })
  await runJobs(j)
  const onWay = j.net.to("lee@example.com").find((m) => /on the way/i.test(m.subject))
  check("  the buyer is emailed the tracking number and the address", !!onWay && /1Z999AA10123456784/.test(words(onWay.html)) && /500 Oak Ave/.test(words(onWay.html)), j.net.to("lee@example.com").map((m) => m.subject))
  const firstShipment = j.rows("fulfillments").find((f) => f.checkout_id === co.id)!
  const undo = await act(j, seller, co.id, { action: "shipment", fulfillmentId: firstShipment.id, status: "cancelled" })
  check("a shipment cancelled: back on the shelf and held for the order again", undo.status === 200 && undo.json?.order?.fulfillmentStatus === "unfulfilled" && lv(mugV).onHand === 10 && lv(mugV).committed === 3, { status: undo.status, mug: lv(mugV) })
  const all = await act(j, seller, co.id, { action: "fulfil", items: [{ orderId: mugLine!.id, quantity: 3 }, { orderId: bowlLine!.id, quantity: 1 }], carrier: "UPS", trackingNumber: "1Z999AA10123456786", key: "orders37-ship-3", locationId: loc })
  check("  then everything in one parcel: fulfilled, each unit taken once", all.status === 200 && all.json?.order?.fulfillmentStatus === "fulfilled" && lv(mugV).onHand === 7 && lv(mugV).committed === 0 && lv(black).onHand === 4 && lv(black).committed === 0, { status: all.status, body: all.json?.error, mug: lv(mugV), bowl: lv(black) })
  const live = j.rows("fulfillments").find((f) => f.checkout_id === co.id && f.status !== "cancelled")!
  const done = await act(j, seller, co.id, { action: "shipment", fulfillmentId: live.id, status: "delivered" })
  await runJobs(j)
  check("delivered: the order reads Delivered and the buyer is told", done.status === 200 && done.json?.order?.fulfillmentStatus === "delivered" && j.net.to("lee@example.com").some((m) => /was delivered/i.test(m.subject)), { status: done.status, f: done.json?.order?.fulfillmentStatus, mails: j.net.to("lee@example.com").map((m) => m.subject) })

  section("5. A supplier was emailed the order, then the shop changed the address")
  const made = await j.call("POST /api/physical/locations", { as: seller, body: { name: "Kiln Co", kind: "supplier", forwarding: "email", email: "orders@kiln.example", country: "US" } })
  const kiln = (made.json?.location?.id ?? j.rows("inventory_locations").find((l) => l.name === "Kiln Co")?.id) as string
  const vase = newProduct("Vase", 4000)
  await j.call(`PUT /api/physical/products/${vase}`, { as: seller, body: { variants: [{ options: [], priceCents: 4000, sku: "VASE", weightGrams: 900, stock: {} }], requiresShipping: true, weightGrams: 900, taxable: false, trackInventory: false, fulfillmentMethod: "dropship", fulfillmentLocationId: kiln } })
  const vaseCart = [{ productId: vase, variantId: null, quantity: 1 }]
  const s5 = await j.call("POST /api/physical/checkout", { body: { shopId: creator.id, items: vaseCart, email: "moe@example.com", name: "Moe Move", address: { ...address, name: "Moe Move", company: "" }, deliveryOptionId: await ground(vaseCart), clientKey: "orders37-vase-1" } })
  const c5 = j.rows("commerce_checkouts").find((c) => c.client_key === "orders37-vase-1")
  const p5 = c5 ? j.world.pay(c5.stripe_session_id) : null
  if (p5) {
    await j.webhook("payment_intent.succeeded", p5.intent)
    await j.webhook("checkout.session.completed", j.world.expand(p5.session)!)
  }
  await runJobs(j)
  const supplierMail = j.net.to("orders@kiln.example").find((m) => /order/i.test(m.subject))
  check("paid, and Kiln Co is emailed the order with the address", s5.status === 200 && !!supplierMail && /500 Oak Ave/.test(words(supplierMail.html)), { status: s5.status, mails: j.net.to("orders@kiln.example").map((m) => m.subject) })
  const moved = await act(j, seller, c5!.id, { action: "address", address: { name: "Moe Move", line1: "77 Pine St", line2: "Apt 4", city: "Tacoma", region: "WA", postalCode: "98402", country: "US", phone: "+1 253 555 0101" } })
  const steps = (moved.json?.order?.events ?? []).filter((e: any) => e.kind === "fulfillment.manual_needed").map((e: any) => e.message as string)
  check("the address changes on the order", moved.status === 200 && j.rows("commerce_checkouts").find((c) => c.id === c5!.id)?.shipping_address?.line1 === "77 Pine St", { status: moved.status, body: moved.json?.error })
  check("  and the order says Kiln Co still has the old one, with the new one to give them", steps.length === 1 && /^Kiln Co was sent this order with the old address\. Change it there too: .*77 Pine St, Apt 4, Tacoma, WA, 98402/.test(steps[0]), steps)
  const step = j.rows("commerce_order_events").find((e) => e.checkout_id === c5!.id && e.kind === "fulfillment.manual_needed")
  check("  a step on the timeline only: Kiln Co's own card still reads sent, so Send again is not offered for an order it has", !!step && !step.detail?.location_id && step.detail?.partner === "Kiln Co", step?.detail)
  const same = await act(j, seller, c5!.id, { action: "address", address: { name: "Moe Move", line1: "77 Pine St", line2: "Apt 4", city: "Tacoma", region: "WA", postalCode: "98402", country: "US", phone: "+1 253 555 0101" } })
  check("  saving the same address again adds nothing", same.status === 200 && j.rows("commerce_order_events").filter((e) => e.checkout_id === c5!.id && e.kind === "fulfillment.manual_needed").length === 1)
  check("  an order no partner has gets no such step (the order above)", !j.rows("commerce_order_events").some((e) => e.checkout_id === co.id && e.kind === "fulfillment.manual_needed"))

  section("6. Paid after the hold ran out")
  const late = [{ productId: mug, variantId: null, quantity: 2 }]
  const before6 = lv(mugV)
  const s6 = await j.call("POST /api/physical/checkout", { body: { shopId: creator.id, items: late, email: "lou@example.com", name: "Lou Late", address: { ...address, name: "Lou Late" }, deliveryOptionId: await ground(late), clientKey: "orders37-late-1" } })
  const c6 = j.rows("commerce_checkouts").find((c) => c.client_key === "orders37-late-1")!
  check("held: two more committed", s6.status === 200 && lv(mugV).committed === before6.committed + 2, { status: s6.status, mug: lv(mugV) })
  const past = new Date(Date.now() - 60_000).toISOString()
  c6.expires_at = past
  for (const r of j.rows("inventory_reservations")) if (r.checkout_id === c6.id) r.expires_at = past
  await j.cron()
  check("  the hold runs out: the checkout expires and the two go back", j.rows("commerce_checkouts").find((c) => c.id === c6.id)?.status === "expired" && lv(mugV).committed === before6.committed, lv(mugV))
  const p6 = j.world.pay(c6.stripe_session_id)
  await j.webhook("payment_intent.succeeded", p6.intent)
  await j.webhook("checkout.session.completed", j.world.expand(p6.session)!)
  await j.webhook("checkout.session.completed", j.world.expand(p6.session)!)
  check("  paid anyway: the order is written once and the two are taken again, once", j.rows("commerce_checkouts").find((c) => c.id === c6.id)?.status === "paid" && j.rows("orders").filter((o) => o.checkout_id === c6.id).length === 1 && lv(mugV).committed === before6.committed + 2, { mug: lv(mugV), lines: j.rows("orders").filter((o) => o.checkout_id === c6.id).length })
  const cancel6 = await act(j, seller, c6.id, { action: "cancel", reason: "Customer asked" })
  const cancel6b = await act(j, seller, c6.id, { action: "cancel", reason: "Customer asked" })
  check("  cancelled, twice over: the two go back once", cancel6.status === 200 && cancel6b.status === 200 && lv(mugV).committed === before6.committed && lv(mugV).onHand === before6.onHand, lv(mugV))

  section("7. Cash on delivery, then cancelled")
  await j.call("PUT /api/store/settings", { as: seller, body: { checkout: { cashOnDelivery: true, codCountries: ["US"], codFeeCents: 300 } } })
  const one = [{ productId: mug, variantId: null, quantity: 1 }]
  const before7 = lv(mugV)
  const s7 = await j.call("POST /api/physical/checkout", { body: { shopId: creator.id, items: one, email: "cass@example.com", name: "Cass Cash", address: { ...address, name: "Cass Cash" }, deliveryOptionId: await ground(one), clientKey: "orders37-cod-1", cashOnDelivery: true } })
  const c7 = j.rows("commerce_checkouts").find((c) => c.client_key === "orders37-cod-1:cod")
  check("placed at once: $12.50, $8.00 shipping, $3.00 fee, one held", s7.status === 200 && c7?.status === "paid" && c7?.total_cents === 2350 && lv(mugV).committed === before7.committed + 1, { status: s7.status, body: s7.json, total: c7?.total_cents, mug: lv(mugV) })
  await runJobs(j)
  const codMail = j.net.to("cass@example.com").find((m) => /confirmed/i.test(m.subject))
  check("  the buyer is told what to pay in cash", !!codMail && /Pay \$23\.50 in cash when it's delivered/.test(words(codMail.html)) && /Mug Qty 1 \$12\.50/.test(words(codMail.html)), codMail ? words(codMail.html).slice(0, 700) : null)
  const cx = await act(j, seller, c7!.id, { action: "cancel", reason: "Customer asked" })
  check("  cancelled: the mug back, its line no longer a sale", cx.status === 200 && lv(mugV).committed === before7.committed && j.rows("orders").filter((o) => o.checkout_id === c7!.id).every((o) => o.status === "failed"), { status: cx.status, mug: lv(mugV) })

  section("8. Picked up")
  const before8 = lv(mugV)
  const s8 = await j.call("POST /api/physical/checkout", { body: { shopId: creator.id, items: one, email: "pia@example.com", name: "Pia Pick", deliveryOptionId: `pickup:${loc}`, clientKey: "orders37-pick-1" } })
  const c8 = j.rows("commerce_checkouts").find((c) => c.client_key === "orders37-pick-1")!
  const p8 = j.world.pay(c8.stripe_session_id)
  await j.webhook("payment_intent.succeeded", p8.intent)
  await j.webhook("checkout.session.completed", j.world.expand(p8.session)!)
  await runJobs(j)
  const l8 = j.rows("orders").find((o) => o.checkout_id === c8.id)!
  check("paid for pickup, no shipping and no address", s8.status === 200 && c8.delivery_method === "pickup" && c8.shipping_cents === 0 && !c8.shipping_address && lv(mugV).committed === before8.committed + 1, { status: s8.status, body: s8.json, method: c8.delivery_method })
  const ready = await act(j, seller, c8.id, { action: "fulfil", items: [{ orderId: l8.id, quantity: 1 }], key: "orders37-ready", locationId: loc })
  const sh8 = j.rows("fulfillments").find((f) => f.checkout_id === c8.id)!
  const picked = await act(j, seller, c8.id, { action: "shipment", fulfillmentId: sh8.id, status: "delivered" })
  await runJobs(j)
  check("  ready, then picked up: taken off the shelf once, the buyer told each time", ready.status === 200 && picked.json?.order?.fulfillmentStatus === "delivered" && lv(mugV).onHand === before8.onHand - 1 && lv(mugV).committed === before8.committed && j.net.to("pia@example.com").some((m) => /ready to pick up/i.test(m.subject)) && j.net.to("pia@example.com").some((m) => /picked up/i.test(m.subject)), { mug: lv(mugV), mails: j.net.to("pia@example.com").map((m) => m.subject) })

  check("no route answered with a server error", j.serverErrors.length === 0, j.serverErrors)
  console.log(`\n${passed} passed, ${failed} failed\n`)
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
