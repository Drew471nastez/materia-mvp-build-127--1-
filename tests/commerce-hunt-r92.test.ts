/**
 * ROUND 92 COMMERCE WALK: one-use codes on the single, basket and physical
 * checkouts, refunds in part and in full and what the library keeps, an
 * option's purchase limit (a part refund keeps its copy sold, as the
 * product's own limit counts it), and physical stock released on refund,
 * cancel, expiry and a refund made in Stripe's dashboard.
 */
import "./_journey/env"
import { Journey, type Person } from "./_journey/harness"
import { instantOrderBody } from "../lib/onepage/product-block"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 900)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

function newProduct(j: Journey, creatorId: string, p: { type: string; title: string; priceCents: number }): string {
  const slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const [row] = j.db.insert("products", { creator_id: creatorId, type: p.type, title: p.title, slug, description: `<p>${p.title}</p>`, status: "published", price_cents: p.priceCents, thumbnail_url: "https://cdn.example.com/p.jpg", pay_what_you_want: false }, {})
  return row.id as string
}

async function buySingle(j: Journey, buyer: Person | null, productId: string, email: string, extra: Record<string, unknown> = {}, ip = "198.51.100.10") {
  const started = await j.call("POST /api/checkout/stripe-session", { as: buyer, body: { ...instantOrderBody({ productId, email, name: "Pat Buyer" }, false), ...extra }, headers: { "x-forwarded-for": ip } })
  const piId = started.json?.paymentIntentId as string | undefined
  if (!piId) return { started, piId: null as string | null, paid: null as any }
  const paid = j.world.payIntent(piId)
  const done = await j.webhook("payment_intent.succeeded", j.world.intents.get(piId)!)
  return { started, piId, paid, done }
}

async function main() {
  const j = await Journey.start()

  section("0. A store with payments on")
  const seller = await j.signUp("hunt@example.com", { name: "Hana Hunt" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "hana" } })
  const creatorId = j.rows("creators")[0].id as string
  await j.call("PUT /api/store/settings", { as: seller, body: { storeName: "Hana Shop", supportEmail: "hello@hana.example", defaultCountry: "US" } })
  await j.call("POST /api/payments/start", { as: seller, body: { agree: true, kind: "individual", country: "US" } })
  const acct = j.rows("creators")[0].stripe_account_id as string
  j.world.activate(acct)
  await j.webhook("account.updated", j.world.account(acct), { connect: true, account: acct })

  section("1. A code with one use, single product checkout")
  const pack = newProduct(j, creatorId, { type: "digital", title: "Drum Pack", priceCents: 2000 })
  const made = await j.call("POST /api/coupons", { as: seller, body: { code: "ONCE", discount_type: "percentage", discount_value: 50, usage_limit: 1 } })
  check("code saved", made.status === 200 || made.status === 201, made.json)
  const a = await buySingle(j, null, pack, "ann@example.com", { couponCode: "ONCE" }, "198.51.100.11")
  check("first buyer pays 10.00", a.started.status === 200 && a.started.json?.amountCents === 1000, a.started.json)
  const coupon = j.rows("coupons").find((c) => c.code === "ONCE")
  check("the use is counted once", Number(coupon?.usage_count) === 1, coupon)
  const b = await j.call("POST /api/checkout/stripe-session", { body: { ...instantOrderBody({ productId: pack, email: "ben@example.com", name: "Ben" }, false), couponCode: "ONCE" }, headers: { "x-forwarded-for": "198.51.100.12" } })
  check("a second buyer is refused the code", b.status === 400, b.json)

  section("2. Basket with a one use code")
  const loops = newProduct(j, creatorId, { type: "digital", title: "Loop Kit", priceCents: 3000 })
  await j.call("POST /api/coupons", { as: seller, body: { code: "BASKET1", discount_type: "fixed", discount_value: 5, usage_limit: 1 } })
  const r = await j.call("POST /api/checkout/cart", { body: { items: [{ productId: loops, quantity: 1 }], couponCode: "BASKET1", ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.13" } })
  const session = [...j.world.sessions.values()].find((s) => s.metadata?.coupon_code === "BASKET1")
  check("basket session made", r.status === 200 && !!session, r.json)
  if (session) {
    const paid = j.world.pay(session.id)
    await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
    const c2 = j.rows("coupons").find((c) => c.code === "BASKET1")
    check("basket code counted once", Number(c2?.usage_count) === 1, c2)
  }

  section("3. Single product refunded in full, then the buyer's library")
  const buyer = await j.signUp("lib@example.com", { name: "Lib Buyer" })
  const c = await buySingle(j, buyer, loops, "lib@example.com", {}, "198.51.100.14")
  const order = j.rows("orders").find((o) => o.stripe_payment_intent_id === c.piId)
  check("order written with buyer", !!order && order.buyer_id === buyer.id, order)
  check("entitlement made", j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === loops))
  const ref = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: order?.id, reason: "requested_by_customer" } })
  check("refund ok", ref.status === 200, ref.json)
  check("entitlement gone", !j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === loops))


  section("4. A digital option with a purchase limit of 1")
  const [vp] = j.db.insert("products", { creator_id: creatorId, type: "digital", title: "Preset Pack", slug: "preset-pack", description: "<p>x</p>", status: "published", price_cents: 1500, thumbnail_url: null, pay_what_you_want: false }, {})
  const [v1] = j.db.insert("product_variants", { product_id: vp.id, name: "Lite", price_cents: 1500, max_purchases: 1, position: 0 }, {})
  j.db.insert("product_variants", { product_id: vp.id, name: "Pro", price_cents: 4500, max_purchases: null, position: 1 }, {})
  const v1a = await buySingle(j, null, vp.id as string, "va@example.com", { variantId: v1.id }, "198.51.100.20")
  check("first copy of the limited option sells", v1a.started.status === 200, v1a.started.json)
  const v1b = await j.call("POST /api/checkout/stripe-session", { body: { ...instantOrderBody({ productId: vp.id as string, email: "vb@example.com", name: "Vb" }, false), variantId: v1.id }, headers: { "x-forwarded-for": "198.51.100.21" } })
  check("second copy is refused", v1b.status === 400, { status: v1b.status, json: v1b.json })

  section("4b. A part refund keeps the option's copy sold")
  const [v2] = j.db.insert("product_variants", { product_id: vp.id, name: "Studio", price_cents: 2000, max_purchases: 1, position: 2 }, {})
  const v2a = await buySingle(j, null, vp.id as string, "vc@example.com", { variantId: v2.id }, "198.51.100.23")
  const v2order = j.rows("orders").find((o) => o.stripe_payment_intent_id === v2a.piId)
  const v2r = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: v2order?.id, amount: 5, reason: "requested_by_customer" } })
  if (v2a.paid) await j.webhook("charge.refunded", j.world.charges.get(v2a.paid.charge.id)!)
  const v2after = j.rows("orders").find((o) => o.id === v2order?.id)
  check("the first copy sold, then 5.00 refunded", v2r.status === 200 && Number(v2after?.refund_amount_cents) === 500, { r: v2r.json, o: v2after && [v2after.status, v2after.refund_amount_cents] })
  const v2b = await j.call("POST /api/checkout/stripe-session", { body: { ...instantOrderBody({ productId: vp.id as string, email: "vd@example.com", name: "Vd" }, false), variantId: v2.id }, headers: { "x-forwarded-for": "198.51.100.24" } })
  check("a second buyer is still refused the option", v2b.status === 400, { status: v2b.status, json: v2b.json })
  const v2c = await j.call("POST /api/checkout/cart", { body: { items: [{ productId: vp.id, variantId: v2.id, quantity: 1 }], ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.25" } })
  check("and refused it in a basket", v2c.status !== 200 || !!v2c.json?.dropped?.length || !v2c.json?.url, { status: v2c.status, json: v2c.json })
  const v2full = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: v2order?.id, reason: "requested_by_customer" } })
  if (v2a.paid) await j.webhook("charge.refunded", j.world.charges.get(v2a.paid.charge.id)!)
  const v2e = await j.call("POST /api/checkout/stripe-session", { body: { ...instantOrderBody({ productId: vp.id as string, email: "ve@example.com", name: "Ve" }, false), variantId: v2.id }, headers: { "x-forwarded-for": "198.51.100.26" } })
  check("refunded in full, the copy is free again", v2full.status === 200 && v2e.status === 200, { r: v2full.json, s: v2e.status, j: v2e.json })

  section("5. Partial refund of a download, then the rest")
  const pbuyer = await j.signUp("part@example.com", { name: "Part Buyer" })
  const pr = await buySingle(j, pbuyer, pack, "part@example.com", {}, "198.51.100.22")
  const porder = j.rows("orders").find((o) => o.stripe_payment_intent_id === pr.piId)
  const p1 = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: porder?.id, amount: 5, reason: "requested_by_customer" } })
  await j.webhook("charge.refunded", j.world.charges.get(pr.paid.charge.id)!)
  check("partial refund ok, library kept", p1.status === 200 && j.rows("entitlements").some((e) => e.buyer_id === pbuyer.id && e.product_id === pack), { p1: p1.json, order: j.rows("orders").find((o) => o.id === porder?.id) })
  const p2 = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: porder?.id, reason: "requested_by_customer" } })
  await j.webhook("charge.refunded", j.world.charges.get(pr.paid.charge.id)!)
  const after2 = j.rows("orders").find((o) => o.id === porder?.id)
  check("the rest refunded: 15.00, the library entry gone", p2.status === 200 && p2.json?.amount === 1500 && Number(after2?.refund_amount_cents) === 2000 && !j.rows("entitlements").some((e) => e.buyer_id === pbuyer.id && e.product_id === pack), { p2: p2.json, order: after2 && [after2.status, after2.refund_amount_cents] })

  section("6. Physical: refund every line, cancel, expiry")
  await j.call("POST /api/physical/onboarding", { as: seller, body: { model: "self" } })
  const loc = j.rows("inventory_locations")[0].id as string
  await j.call(`PATCH /api/physical/locations/${loc}`, { as: seller, body: { name: "Home", kind: "home", addressLine1: "1 Main St", city: "Austin", postalCode: "73301", region: "TX", country: "US" } })
  const profileId = j.rows("shipping_profiles")[0].id as string
  await j.call("POST /api/physical/shipping/zones", { as: seller, body: { profileId, countries: ["US"], name: "US" } })
  const zone = j.rows("shipping_zones").find((z) => (z.countries ?? []).includes("US"))
  await j.call("POST /api/physical/shipping/rates", { as: seller, body: { zoneId: zone?.id, kind: "flat", name: "Standard", priceCents: 500, minDays: 1, maxDays: 3 } })
  const mug = newProduct(j, creatorId, { type: "physical", title: "Mug", priceCents: 1200 })
  await j.call(`PUT /api/physical/products/${mug}`, { as: seller, body: { variants: [{ options: [], priceCents: 1200, sku: "MUG", weightGrams: 400, stock: { [loc]: 10 } }], requiresShipping: true, weightGrams: 400, taxable: false, trackInventory: true, fulfillmentLocationId: loc } })
  const cap = newProduct(j, creatorId, { type: "physical", title: "Cap", priceCents: 2000 })
  await j.call(`PUT /api/physical/products/${cap}`, { as: seller, body: { variants: [{ options: [], priceCents: 2000, sku: "CAP", weightGrams: 200, stock: { [loc]: 5 } }], requiresShipping: true, weightGrams: 200, taxable: false, trackInventory: true, fulfillmentLocationId: loc } })
  const mugV = j.rows("product_variants").find((v) => v.product_id === mug)?.id as string
  const capV = j.rows("product_variants").find((v) => v.product_id === cap)?.id as string
  const level = (variant: string) => {
    const l = j.rows("inventory_levels").find((x) => x.variant_id === variant && x.location_id === loc)
    return { onHand: Number(l?.on_hand ?? 0), committed: Number(l?.committed ?? 0) }
  }
  const addr = { name: "Sam Ship", line1: "5 Elm St", city: "Austin", postalCode: "73301", region: "TX", country: "US", phone: "+1 512 555 0100" }
  const buy = async (items: any[], email: string, key: string, extra: Record<string, unknown> = {}) => {
    const q = await j.call("POST /api/physical/checkout/quote", { body: { items, shopId: creatorId, country: "US", postalCode: "73301", region: "TX" } })
    const option = (q.json?.delivery?.options ?? []).find((o: any) => o.name === "Standard")?.id
    const start = await j.call("POST /api/physical/checkout", { body: { shopId: creatorId, items, email, name: addr.name, address: addr, deliveryOptionId: option, clientKey: key, ...extra } })
    const co = j.rows("commerce_checkouts").find((c) => c.client_key === key)
    return { start, co }
  }
  const pay = async (co: any) => {
    const paid = j.world.pay(co.stripe_session_id)
    await j.webhook("payment_intent.succeeded", paid.intent)
    await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
    return paid
  }
  const o1 = await buy([{ productId: mug, variantId: null, quantity: 2 }, { productId: cap, variantId: null, quantity: 1 }], "sam@example.com", "hunt-phys-1")
  check("physical checkout starts", o1.start.status === 200 && !!o1.co?.stripe_session_id, o1.start.json)
  const paid1 = o1.co ? await pay(o1.co) : null
  check("held: mug 2 committed, cap 1 committed", level(mugV).committed === 2 && level(capV).committed === 1, { mug: level(mugV), cap: level(capV) })
  const mugLine = j.rows("orders").find((o) => o.checkout_id === o1.co?.id && o.product_id === mug)
  const capLine = j.rows("orders").find((o) => o.checkout_id === o1.co?.id && o.product_id === cap)
  const r1 = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: mugLine?.id, reason: "requested_by_customer" } })
  const r2 = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: capLine?.id, reason: "requested_by_customer" } })
  if (paid1) await j.webhook("charge.refunded", j.world.charges.get(paid1.charge!.id)!)
  const co1 = j.rows("commerce_checkouts").find((c) => c.id === o1.co?.id)
  check("every line refunded: both refunds ok", r1.status === 200 && r2.status === 200, [r1.json, r2.json])
  check("  refunded total equals the order total", Number(co1?.refunded_cents) === Number(co1?.total_cents), { refunded: co1?.refunded_cents, total: co1?.total_cents, status: co1?.status, lines: [mugLine?.amount_cents, capLine?.amount_cents] })
  check("  the stock goes back", level(mugV).committed === 0 && level(capV).committed === 0 && level(mugV).onHand === 10, { mug: level(mugV), cap: level(capV) })

  const o2 = await buy([{ productId: mug, variantId: null, quantity: 3 }], "sue@example.com", "hunt-phys-2")
  if (o2.co) await pay(o2.co)
  const cancel = await j.call(`POST /api/physical/orders/${o2.co?.id}`, { as: seller, body: { action: "cancel", reason: "Out of stock" } })
  check("cancel releases the 3 mugs", cancel.status === 200 && level(mugV).committed === 0, { cancel: cancel.json?.error, mug: level(mugV) })

  const o3 = await buy([{ productId: cap, variantId: null, quantity: 2 }], "sol@example.com", "hunt-phys-3")
  check("an unpaid checkout holds 2 caps", level(capV).committed === 2, level(capV))
  if (o3.co) {
    const s = j.world.sessions.get(o3.co.stripe_session_id)
    if (s) Object.assign(s, { status: "expired" })
    await j.webhook("checkout.session.expired", j.world.expand(s!)!)
  }
  check("expired: the caps go back", level(capV).committed === 0, level(capV))

  section("7. Physical with a one use code")
  await j.call("POST /api/coupons", { as: seller, body: { code: "SHIP1", discount_type: "percentage", discount_value: 10, usage_limit: 1 } })
  const o4 = await buy([{ productId: mug, variantId: null, quantity: 1 }], "cy@example.com", "hunt-phys-4", { couponCode: "SHIP1" })
  check("physical with code starts", o4.start.status === 200, o4.start.json)
  if (o4.co) await pay(o4.co)
  check("  the code counted once", Number(j.rows("coupons").find((c) => c.code === "SHIP1")?.usage_count) === 1, j.rows("coupons").find((c) => c.code === "SHIP1"))
  const o5 = await buy([{ productId: mug, variantId: null, quantity: 1 }], "cz@example.com", "hunt-phys-5", { couponCode: "SHIP1" })
  check("  a second buyer is refused it", o5.start.status === 400, { s: o5.start.status, j: o5.start.json })

  section("8. Physical refunded in Stripe's dashboard in full")
  const o6 = await buy([{ productId: cap, variantId: null, quantity: 1 }], "dash@example.com", "hunt-phys-6")
  const paid6 = o6.co ? await pay(o6.co) : null
  if (paid6) {
    j.world.refund({ payment_intent: paid6.intent.id, reverse_transfer: true })
    await j.webhook("charge.refunded", j.world.charges.get(paid6.charge!.id)!)
  }
  const co6 = j.rows("commerce_checkouts").find((c) => c.id === o6.co?.id)
  check("dashboard refund: refunded and the cap back", Number(co6?.refunded_cents) === Number(co6?.total_cents) && level(capV).committed === 0, { co: co6 && [co6.status, co6.refunded_cents, co6.total_cents], cap: level(capV) })

  console.log(`\n${passed} passed, ${failed} failed`)
  if (j.serverErrors.length) console.log("server errors:", JSON.stringify(j.serverErrors).slice(0, 2000))
  if (j.afterErrors.length) console.log("after errors:", JSON.stringify(j.afterErrors).slice(0, 2000))
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
