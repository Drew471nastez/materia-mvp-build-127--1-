/**
 * ===========================================================================
 *  ROUND 85: THE MONEY PATH, THROUGH THE REAL ROUTES (tests/_journey)
 * ===========================================================================
 * Stripe and Supabase faked as every journey suite fakes them (an in-memory
 * PostgREST, a Stripe world whose webhooks are signed and delivered to the
 * real webhook route). What each section pins:
 *
 *  1. A cart line that named no option, for a product with one option: the
 *     cart route's address for the checkout used to leave it out (its key
 *     no longer matched the priced line), unnamed in `dropped`, and the site
 *     emptied the whole cart after payment. A saved cart priced again shows
 *     that option's price, which is what checkout charges.
 *  2. A basket paid, replayed, one line refunded: library and status per line.
 *  3. A paid basket whose return could not write it yet (Stripe or the
 *     database not answering) went to Explore, which says nothing. Now the
 *     basket's own page waits there for the order. A bank payment still
 *     clearing says processing there, never "nothing was charged".
 *  4. A basket with a code and tax on top: Stripe's total, the order lines,
 *     the seller's balance against Stripe's transfers, a line refunded.
 *  5. A free product that ships is not claimed as a download (quick-free).
 *  6, 7. A payment refunded in Stripe before its order was written: the
 *     order was written completed, in the library and on the balance.
 *  8, 9. The same for a dispute opened (or lost) before the order was
 *     written; a dispute already won leaves an ordinary sale.
 * 10. The same refund for an order that ships: written refunded, its stock
 *     back for sale, the balance even.
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"
import { readBasketParams } from "@/lib/checkout/basket-link"
import { instantOrderBody } from "@/lib/onepage/product-block"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else {
    failed++
    failures.push(name)
  }
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 900)}`}`)
}

function newProduct(j: Journey, creatorId: string, p: { title: string; priceCents: number; type?: string; extra?: Record<string, unknown> }): string {
  const slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const [row] = j.db.insert("products", { creator_id: creatorId, type: p.type ?? "digital", title: p.title, slug, description: `<p>${p.title}</p>`, status: "published", archived: false, price_cents: p.priceCents, thumbnail_url: "https://cdn.example.com/p.jpg", pay_what_you_want: false, ...(p.extra ?? {}) }, {})
  return row.id as string
}

async function main() {
  const j = await Journey.start()
  const seller = await j.signUp("maker-r85@example.com", { name: "Mara Maker" })
  await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "mara-r85" } })
  const creatorId = j.rows("creators")[0].id as string
  await j.call("PUT /api/store/settings", { as: seller, body: { storeName: "Mara Sounds", supportEmail: "hello@mara.example", defaultCountry: "US" } })
  await j.call("POST /api/payments/start", { as: seller, body: { agree: true, kind: "individual", country: "US" } })
  const acct = j.rows("creators")[0].stripe_account_id as string
  j.world.activate(acct)
  await j.webhook("account.updated", j.world.account(acct), { connect: true, account: acct })

  console.log("\n1. A product with one option, added to a cart without naming it, reaches the checkout")
  {
    const pack = newProduct(j, creatorId, { title: "Preset Pack", priceCents: 1200 })
    const [opt] = j.db.insert("product_variants", { product_id: pack, name: "Standard", price_cents: 1500, active: true }, {})
    const other = newProduct(j, creatorId, { title: "Sample Pack", priceCents: 900 })
    const items = [{ productId: pack, quantity: 1 }, { productId: other, quantity: 1 }]
    const r = await j.call("POST /api/checkout/cart", { body: { items, returnPath: "/cart", wholeCart: true }, headers: { "x-forwarded-for": "198.51.100.71" } })
    const url = typeof r.json?.url === "string" ? new URL(r.json.url) : null
    const sent = url ? readBasketParams(url.searchParams).items : []
    check("the cart route answers with the basket checkout's address", r.status === 200 && !!url, { status: r.status, body: r.json })
    check("  and the one option product is in it, with its option", sent.some((i) => i.productId === pack && i.variantId === opt.id), { sent, dropped: r.json?.dropped })
    check("  beside the other product", sent.some((i) => i.productId === other) && sent.length === 2, sent)

    /* A saved cart priced again (after a currency change) shows what checkout charges for that line: the option's 15.00, not the product's 12.00. */
    const prices = await j.call("POST /api/cart/prices", { body: { shopId: creatorId, items: [{ productId: pack, variantId: null }, { productId: other, variantId: null }] }, headers: { "x-forwarded-for": "198.51.100.73" } })
    const line = (prices.json?.lines ?? []).find((l: { productId: string }) => l.productId === pack)
    check("a saved cart priced again shows the one option's price, as checkout charges it", prices.status === 200 && line?.priceCents === 1500, prices.json)
    const [off] = j.db.insert("product_variants", { product_id: other, name: "Old", price_cents: 700, active: false }, {})
    const gone = await j.call("POST /api/cart/prices", { body: { shopId: creatorId, items: [{ productId: other, variantId: null }] }, headers: { "x-forwarded-for": "198.51.100.73" } })
    check("  a product whose every option is switched off reads as gone, as checkout refuses it", gone.json?.lines?.[0]?.priceCents === null, gone.json)
    j.db.rows("product_variants").splice(j.db.rows("product_variants").findIndex((v) => v.id === off.id), 1)
  }

  console.log("\n2. A basket paid by a signed in buyer, one line refunded in full")
  {
    const buyer = await j.signUp("bob-r85@example.com", { name: "Bob Buyer" })
    const a = newProduct(j, creatorId, { title: "Drum Kit", priceCents: 2000 })
    const b = newProduct(j, creatorId, { title: "Bass Kit", priceCents: 1000, extra: { pay_what_you_want: true, pwyw_min_price_cents: 500, price_cents: 0 } })
    const items = [{ productId: a, quantity: 1 }, { productId: b, quantity: 1, customPriceCents: 1300 }]
    const r = await j.call("POST /api/checkout/cart", { as: buyer, body: { items, ui: "embedded", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.72" } })
    const session = [...j.world.sessions.values()].find((s) => s.metadata?.buyer_id === buyer.id)
    check("the basket's Stripe page is 20.00 and the named 13.00", r.status === 200 && session?.amount_total === 3300, { status: r.status, body: r.json, total: session?.amount_total })
    if (session) {
      const paid = j.world.pay(session.id)
      const done = await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      const again = await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      const rows = j.rows("orders").filter((o) => o.stripe_session_id === session.id)
      check("paid: two order lines, once, through a replay", done.status === 200 && again.status === 200 && rows.length === 2, { done: done.status, again: again.status, rows: rows.length })
      check("  at 20.00 and 13.00", rows.map((o) => o.amount_cents).sort().join() === "1300,2000", rows.map((o) => o.amount_cents))
      const owns = (p: string) => j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === p)
      check("  both in the buyer's library", owns(a) && owns(b), j.rows("entitlements").map((e) => [e.buyer_id === buyer.id, e.product_id]))
      const lineA = rows.find((o) => o.product_id === a)!
      const refund = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: lineA.id, amount: 20, reason: "requested_by_customer" } })
      await j.webhook("charge.refunded", j.world.charges.get(paid.charge!.id)!)
      check("refunding the 20.00 line sends 20.00 back", refund.status === 200 && j.world.charges.get(paid.charge!.id)!.amount_refunded === 2000, { status: refund.status, body: refund.json })
      check("  that line leaves the library, the other stays", !owns(a) && owns(b), { a: owns(a), b: owns(b) })
      const after = j.rows("orders").filter((o) => o.stripe_session_id === session.id)
      check("  the refunded line reads refunded, the other completed", after.find((o) => o.product_id === a)?.status === "refunded" && after.find((o) => o.product_id === b)?.status === "completed", after.map((o) => [o.amount_cents, o.status, o.refund_amount_cents]))
    }
  }

  console.log("\n3. A paid basket whose return finds Stripe not answering: the basket's own page, never Explore")
  {
    const a = newProduct(j, creatorId, { title: "Loop Kit", priceCents: 1800 })
    const r = await j.call("POST /api/checkout/cart", { body: { items: [{ productId: a, quantity: 1 }], ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.74" } })
    const session = [...j.world.sessions.values()].find((s) => s.__params?.line_items?.[0]?.price_data?.product_data?.name === "Loop Kit")
    check("a hosted basket page for 18.00", r.status === 200 && session?.amount_total === 1800, { status: r.status, body: r.json })
    if (session) {
      j.world.pay(session.id)
      const sessions = (j.stripe as unknown as { checkout: { sessions: { retrieve: (...a: unknown[]) => Promise<unknown> } } }).checkout.sessions
      const real = sessions.retrieve
      sessions.retrieve = async () => {
        throw Object.assign(new Error("An error occurred with our connection to Stripe."), { type: "StripeConnectionError", code: "api_connection_error" })
      }
      const back = await j.call(`GET /api/checkout/cart/complete?session_id=${session.id}`)
      sessions.retrieve = real
      const to = back.location ? new URL(back.location) : null
      check("the return sends the buyer to the basket's own page to wait, not to Explore", !!to && to.pathname === `/receipt/cart/${session.id}` && to.searchParams.get("wait") === "1", back.location)
      check("  nothing is written yet", j.rows("orders").filter((o) => o.stripe_session_id === session.id).length === 0)

      const { default: CartReceiptPage } = await import("@/app/(storelib)/receipt/cart/[sessionId]/page")
      const redirects: string[] = []
      ;(globalThis as { __PUSH_TEST_REDIRECTS__?: string[] }).__PUSH_TEST_REDIRECTS__ = redirects
      const waiting = (await CartReceiptPage({ params: Promise.resolve({ sessionId: session.id }), searchParams: Promise.resolve({ wait: "1" }) })) as { props?: { state?: string } } | null
      check("  that page, Stripe saying paid and no order yet, waits there (no redirect back to the return)", waiting?.props?.state === "waiting" && redirects.length === 0, { props: waiting?.props, redirects })
      await j.webhook("checkout.session.completed", j.world.expand(j.world.sessions.get(session.id) ?? null)!)
      const order = j.rows("orders").find((o) => o.stripe_session_id === session.id)
      redirects.length = 0
      await CartReceiptPage({ params: Promise.resolve({ sessionId: session.id }), searchParams: Promise.resolve({ wait: "1" }) })
      check("  once the webhook writes the order, the page opens its receipt", !!order && redirects[0] === `/receipt/${order.receipt_token}`, { order: !!order, redirects })
      redirects.length = 0
      const fresh = await j.call(`GET /api/checkout/cart/complete?session_id=${session.id}`)
      check("  and the return itself, asked again, goes to the receipt", !!fresh.location && fresh.location.includes(`/receipt/${order?.receipt_token}`), fresh.location)
      delete (globalThis as { __PUSH_TEST_REDIRECTS__?: string[] }).__PUSH_TEST_REDIRECTS__
    }

    /* A bank payment that takes days: Stripe's page finished (status complete), the payment not settled yet (unpaid). */
    const b = newProduct(j, creatorId, { title: "Vocal Kit", priceCents: 2400 })
    await j.call("POST /api/checkout/cart", { body: { items: [{ productId: b, quantity: 1 }], ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.75" } })
    const bank = [...j.world.sessions.values()].find((s) => s.__params?.line_items?.[0]?.price_data?.product_data?.name === "Vocal Kit")
    if (bank) {
      Object.assign(bank, { status: "complete", payment_status: "unpaid" })
      const back = await j.call(`GET /api/checkout/cart/complete?session_id=${bank.id}`)
      const to = back.location ? new URL(back.location) : null
      check("a bank payment still clearing: the return goes to the basket's page, not Explore", !!to && to.pathname === `/receipt/cart/${bank.id}`, back.location)
      const { default: CartReceiptPage } = await import("@/app/(storelib)/receipt/cart/[sessionId]/page")
      const shown = (await CartReceiptPage({ params: Promise.resolve({ sessionId: bank.id }), searchParams: Promise.resolve({ wait: "1" }) })) as { props?: { state?: string } } | null
      check("  which says the payment is processing, not that nothing was charged", shown?.props?.state === "processing", shown?.props)
      const { PaymentStatus } = await import("@/components/receipt/payment-status")
      const { renderToStaticMarkup } = await import("react-dom/server")
      const { createElement } = await import("react")
      const html = renderToStaticMarkup(createElement(PaymentStatus, { state: "processing" }))
      check("  in words that never say nothing was charged or to pay again", /processing/i.test(html) && !/nothing was charged|try again/i.test(html) && !/unlock|elevate|seamless|powerful|effortlessly|supercharge|transform|—/i.test(html), html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "))
    }
  }

  console.log("\n4. A basket with a code and tax on top: what Stripe takes, the order lines, the seller's balance, a refund")
  {
    await j.call("PUT /api/store/taxes", { as: seller, body: { enabled: true, included: false, onShipping: true, digital: true } })
    await j.call("POST /api/store/taxes/regions", { as: seller, body: { country: "RO", rate: 19, name: "TVA" } })
    await j.call("POST /api/coupons", { as: seller, body: { code: "TENOFF", discount_type: "percentage", discount_value: 10 } })
    const a = newProduct(j, creatorId, { title: "Synth Kit", priceCents: 2000 })
    const b = newProduct(j, creatorId, { title: "Pad Kit", priceCents: 1000 })
    const r = await j.call("POST /api/checkout/cart", { body: { items: [{ productId: a, quantity: 1 }, { productId: b, quantity: 1 }], couponCode: "TENOFF", ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.76" } })
    const session = [...j.world.sessions.values()].find((s) => s.metadata?.coupon_code === "TENOFF")
    check("Stripe's page: 27.00 after the code, and 19% tax on it, 32.13", r.status === 200 && session?.amount_total === 3213, { status: r.status, body: r.json, total: session?.amount_total })
    if (session) {
      const paid = j.world.pay(session.id)
      await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      const rows = j.rows("orders").filter((o) => o.stripe_session_id === session.id)
      check("  the order lines add up to what was charged", rows.reduce((n, o) => n + (Number(o.amount_cents) || 0), 0) === 3213, rows.map((o) => [o.amount_cents, o.tax_cents]))
      const transfer = j.world.transfers.get(paid.charge!.transfer)!
      const sales = j.rows("ledger_events").filter((e) => e.event_type === "sale" && rows.some((o) => o.id === e.order_id))
      check("  the seller's sale is what Stripe moved to them", sales.reduce((n, e) => n + (Number(e.net_seller_cents) || 0), 0) === transfer.amount, { sales: sales.map((e) => e.net_seller_cents), transfer: transfer.amount })
      await j.cron()
      const lineA = rows.find((o) => o.product_id === a)!
      const refund = await j.call("POST /api/stripe/refund", { as: seller, body: { orderId: lineA.id, amount: (Number(lineA.amount_cents) || 0) / 100, reason: "requested_by_customer" } })
      await j.webhook("charge.refunded", j.world.charges.get(paid.charge!.id)!)
      const ch = j.world.charges.get(paid.charge!.id)!
      check("  refunding the Synth Kit line in full sends back its share with its tax", refund.status === 200 && ch.amount_refunded === lineA.amount_cents, { status: refund.status, body: refund.json, refunded: ch.amount_refunded, line: lineA.amount_cents })
      const ledger = j.rows("seller_ledger").find((l) => l.creator_id === creatorId)
      const stripeNet = [...j.world.transfers.values()].filter((t) => t.destination === acct).reduce((n, t) => n + t.amount - t.amount_reversed, 0)
      check("  the seller's balance matches every transfer Stripe made to them, less what was reversed", Number(ledger?.pending_amount) + Number(ledger?.available_amount ?? 0) === stripeNet, { ledger: ledger && [ledger.pending_amount, ledger.available_amount], stripeNet, transfers: [...j.world.transfers.values()].map((t) => [t.amount, t.amount_reversed]) })
    }
  }

  console.log("\n5. A free product that ships is not claimed as a download from a OnePage's free quick checkout")
  {
    const sample = newProduct(j, creatorId, { title: "Sticker Sample", priceCents: 0, type: "physical" })
    const guide = newProduct(j, creatorId, { title: "Free Guide", priceCents: 0 })
    const claim = (productId: string, email: string) => j.call("POST /api/checkout/quick-free", { body: { product_id: productId, first_name: "Gus", last_name: "Guest", email, attempt_id: crypto.randomUUID() }, headers: { "x-forwarded-for": "198.51.100.77" } })
    const shipped = await claim(sample, "gus-r85@example.com")
    check("the free sample that ships is refused, nothing written", shipped.status === 400 && j.rows("orders").filter((o) => o.product_id === sample).length === 0, { status: shipped.status, body: shipped.json, orders: j.rows("orders").filter((o) => o.product_id === sample).map((o) => [o.status, o.amount_cents]) })
    const download = await claim(guide, "gus-r85@example.com")
    check("  a free download is still claimed", download.status === 200 && j.rows("orders").some((o) => o.product_id === guide), { status: download.status, body: download.json })
  }

  console.log("\n6. A basket refunded in Stripe before its order was written (charge.refunded first, then the completion)")
  {
    const buyer = await j.signUp("cara-r85@example.com", { name: "Cara Buyer" })
    const a = newProduct(j, creatorId, { title: "Tape Kit", priceCents: 1600 })
    await j.call("POST /api/checkout/cart", { as: buyer, body: { items: [{ productId: a, quantity: 1 }], ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.78" } })
    const session = [...j.world.sessions.values()].find((s) => s.metadata?.buyer_id === buyer.id)
    if (session) {
      const paid = j.world.pay(session.id)
      /* Refunded in the Stripe dashboard while the order was not written yet (the write failing, Stripe retrying it). */
      j.world.refund({ payment_intent: paid.intent.id, reverse_transfer: true, refund_application_fee: true })
      const early = await j.webhook("charge.refunded", j.world.charges.get(paid.charge!.id)!)
      const done = await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      const row = j.rows("orders").find((o) => o.stripe_session_id === session.id)
      const owns = j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === a)
      const sale = j.rows("ledger_events").filter((e) => e.order_id === row?.id)
      check("the order is written as refunded, not completed", early.status === 200 && done.status === 200 && row?.status === "refunded", { early: early.status, done: done.status, status: row?.status })
      check("  nothing in the library", !owns)
      const net = sale.reduce((n, e) => n + (e.event_type === "sale" ? Number(e.net_seller_cents) || 0 : -(Number(e.net_seller_cents) || 0)), 0)
      check("  and the seller's balance is not credited for money that went back", net === 0, sale.map((e) => [e.event_type, e.net_seller_cents]))
    }
  }

  console.log("\n7. The same for one product paid in Storelib's card form")
  {
    const buyer = await j.signUp("dan-r85@example.com", { name: "Dan Buyer" })
    const p = newProduct(j, creatorId, { title: "Brass Kit", priceCents: 2500 })
    const started = await j.call("POST /api/checkout/stripe-session", { as: buyer, body: instantOrderBody({ productId: p, email: "dan-r85@example.com", name: "Dan Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.79" } })
    const piId = started.json?.paymentIntentId as string | undefined
    check("a card payment started", started.status === 200 && !!piId, { status: started.status, body: started.json })
    if (piId) {
      const paid = j.world.payIntent(piId)
      j.world.refund({ payment_intent: piId, reverse_transfer: true, refund_application_fee: true })
      await j.webhook("charge.refunded", j.world.charges.get(paid.charge!.id)!)
      const done = await j.webhook("payment_intent.succeeded", j.world.intents.get(piId)!)
      const row = j.rows("orders").find((o) => o.stripe_payment_intent_id === piId)
      const owns = j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === p)
      check("the order is written, as refunded, out of the library", done.status === 200 && row?.status === "refunded" && !owns, { status: done.status, row: row && [row.status, row.refund_amount_cents], owns })
      const back = await j.call("POST /api/checkout/confirm-payment", { as: buyer, body: { paymentIntentId: piId, clientSecret: started.json?.clientSecret } })
      check("  the buyer's page, confirming after, changes nothing back", j.rows("orders").filter((o) => o.stripe_payment_intent_id === piId).length === 1 && j.rows("orders").find((o) => o.stripe_payment_intent_id === piId)?.status === "refunded", { status: back.status })
      const ledger = j.rows("ledger_events").filter((e) => e.order_id === row?.id)
      check("  one sale and one refund on the seller's balance, never two", ledger.filter((e) => e.event_type === "sale").length === 1 && ledger.filter((e) => e.event_type === "refund").length === 1, ledger.map((e) => e.event_type))
    }
  }

  console.log("\n8. A payment disputed before its order was written (charge.dispute.created first, then the completion)")
  {
    const buyer = await j.signUp("eve-r85@example.com", { name: "Eve Buyer" })
    const a = newProduct(j, creatorId, { title: "Vinyl Kit", priceCents: 2200 })
    await j.call("POST /api/checkout/cart", { as: buyer, body: { items: [{ productId: a, quantity: 1 }], ui: "hosted", returnPath: "/cart" }, headers: { "x-forwarded-for": "198.51.100.80" } })
    const session = [...j.world.sessions.values()].find((s) => s.metadata?.buyer_id === buyer.id)
    if (session) {
      const paid = j.world.pay(session.id)
      const dispute = j.world.dispute(paid.charge!.id)
      const early = await j.webhook("charge.dispute.created", dispute)
      const done = await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      const row = j.rows("orders").find((o) => o.stripe_session_id === session.id)
      const owns = () => j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === a)
      check("the order is written as disputed, not completed", early.status === 200 && done.status === 200 && row?.status === "disputed", { early: early.status, done: done.status, status: row?.status })
      check("  not in the buyer's library while the bank holds the money", !owns())
      const held = () => j.rows("ledger_events").filter((e) => e.stripe_dispute_id === dispute.id && e.event_type === "dispute_created")
      check("  the seller's balance holds the dispute once", held().length === 1, held().map((e) => e.amount_cents))
      const record = j.rows("payment_disputes").find((d) => d.stripe_dispute_id === dispute.id)
      check("  the dispute names the order it is about", !!row && record?.order_id === row.id && record?.product_title === "Vinyl Kit", record && [record.order_id, record.product_title])
      await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      await j.webhook("charge.dispute.created", dispute)
      check("  a replay of either changes nothing", j.rows("orders").filter((o) => o.stripe_session_id === session.id).length === 1 && j.rows("orders").find((o) => o.stripe_session_id === session.id)?.status === "disputed" && held().length === 1 && !owns(), { held: held().length })
      dispute.status = "won"
      await j.webhook("charge.dispute.closed", dispute)
      check("  won afterwards: a sale again, back in the library", j.rows("orders").find((o) => o.stripe_session_id === session.id)?.status === "completed" && owns(), j.rows("orders").find((o) => o.stripe_session_id === session.id)?.status)
    }
  }

  console.log("\n9. One product disputed and won before its order was written: an ordinary sale")
  {
    const buyer = await j.signUp("fay-r85@example.com", { name: "Fay Buyer" })
    const p = newProduct(j, creatorId, { title: "Harp Kit", priceCents: 1900 })
    const started = await j.call("POST /api/checkout/stripe-session", { as: buyer, body: instantOrderBody({ productId: p, email: "fay-r85@example.com", name: "Fay Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.81" } })
    const piId = started.json?.paymentIntentId as string | undefined
    if (piId) {
      const paid = j.world.payIntent(piId)
      const dispute = j.world.dispute(paid.charge!.id)
      await j.webhook("charge.dispute.created", dispute)
      dispute.status = "won"
      await j.webhook("charge.dispute.closed", dispute)
      const done = await j.webhook("payment_intent.succeeded", j.world.intents.get(piId)!)
      const row = j.rows("orders").find((o) => o.stripe_payment_intent_id === piId)
      const owns = j.rows("entitlements").some((e) => e.buyer_id === buyer.id && e.product_id === p)
      check("the order is a completed sale, in the library", done.status === 200 && row?.status === "completed" && owns, { status: done.status, row: row?.status, owns })
    }

    const buyer2 = await j.signUp("gil-r85@example.com", { name: "Gil Buyer" })
    const q = newProduct(j, creatorId, { title: "Bell Kit", priceCents: 1700 })
    const started2 = await j.call("POST /api/checkout/stripe-session", { as: buyer2, body: instantOrderBody({ productId: q, email: "gil-r85@example.com", name: "Gil Buyer" }, false), headers: { "x-forwarded-for": "198.51.100.82" } })
    const pi2 = started2.json?.paymentIntentId as string | undefined
    if (pi2) {
      const paid = j.world.payIntent(pi2)
      const dispute = j.world.dispute(paid.charge!.id)
      await j.webhook("charge.dispute.created", dispute)
      dispute.status = "lost"
      await j.webhook("charge.dispute.closed", dispute)
      await j.webhook("payment_intent.succeeded", j.world.intents.get(pi2)!)
      const row = j.rows("orders").find((o) => o.stripe_payment_intent_id === pi2)
      const owns = j.rows("entitlements").some((e) => e.buyer_id === buyer2.id && e.product_id === q)
      check("one disputed and lost before its order: written disputed, out of the library", row?.status === "disputed" && !owns, { row: row?.status, owns })
    }
  }

  console.log("\n10. An order that ships, refunded in Stripe before it was written: refunded, the stock back on the shelf")
  {
    await j.call("POST /api/physical/onboarding", { as: seller, body: { model: "self" } })
    const locId = j.rows("inventory_locations").find((l) => l.creator_id === creatorId)!.id as string
    await j.call(`PATCH /api/physical/locations/${locId}`, { as: seller, body: { name: "Studio", kind: "home", addressLine1: "1 Main St", city: "Austin", postalCode: "78701", country: "US", region: "TX" } })
    const profileId = j.rows("shipping_profiles").find((r) => r.creator_id === creatorId)!.id as string
    await j.call("POST /api/physical/shipping/zones", { as: seller, body: { profileId, countries: ["US"], name: "United States" } })
    const zone = j.rows("shipping_zones").find((z) => (z.countries ?? []).includes("US"))
    await j.call("POST /api/physical/shipping/rates", { as: seller, body: { zoneId: zone?.id, kind: "flat", name: "Standard", priceCents: 500, minDays: 1, maxDays: 3 } })
    const mug = newProduct(j, creatorId, { title: "Studio Mug", priceCents: 2000, type: "physical" })
    await j.call(`PUT /api/physical/products/${mug}`, { as: seller, body: { variants: [{ options: [], priceCents: 2000, sku: "MUG", weightGrams: 400, stock: { [locId]: 5 } }], requiresShipping: true, weightGrams: 400, taxable: false, trackInventory: true, fulfillmentLocationId: locId } })
    const variantId = j.rows("product_variants").find((v) => v.product_id === mug)?.id
    const level = () => j.rows("inventory_levels").find((l) => l.variant_id === variantId && l.location_id === locId)
    const address = { name: "Hal Buyer", line1: "2 Oak Ave", city: "Austin", postalCode: "78702", country: "US", region: "TX", phone: "+1 512 555 0100" }
    const cart = [{ productId: mug, variantId: null, quantity: 2 }]
    const q = await j.call("POST /api/physical/checkout/quote", { body: { items: cart, shopId: creatorId, country: "US", postalCode: "78702" } })
    const std = (q.json?.delivery?.options ?? []).find((o: { name?: string }) => o.name === "Standard")
    const start = await j.call("POST /api/physical/checkout", { body: { shopId: creatorId, items: cart, email: "hal-r85@example.com", name: address.name, address, deliveryOptionId: std?.id, clientKey: "r85-physical-early-refund" } })
    const co = j.rows("commerce_checkouts").find((c) => c.client_key === "r85-physical-early-refund")
    check("an order that ships is started, two mugs held", start.status === 200 && !!co?.stripe_session_id && Number(level()?.committed) === 2, { status: start.status, body: start.json, level: level() && [level()!.on_hand, level()!.committed] })
    if (co?.stripe_session_id) {
      const paid = j.world.pay(co.stripe_session_id)
      j.world.refund({ payment_intent: paid.intent.id, reverse_transfer: true, refund_application_fee: true })
      const early = await j.webhook("charge.refunded", j.world.charges.get(paid.charge!.id)!)
      const done = await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      const rows = j.rows("orders").filter((o) => o.checkout_id === co.id)
      const after = j.rows("commerce_checkouts").find((c) => c.id === co.id)!
      check("the order is written refunded, not paid", early.status === 200 && done.status === 200 && rows.length === 1 && rows.every((o) => o.status === "refunded") && after.status === "refunded", { early: early.status, done: done.status, lines: rows.map((o) => [o.status, o.refund_amount_cents]), checkout: after.status })
      check("  not waiting to be packed", !!after.cancelled_at, { cancelled: after.cancelled_at, fulfilment: after.fulfillment_status })
      check("  the two mugs are back for sale", Number(level()?.on_hand) === 5 && Number(level()?.committed) === 0, level() && [level()!.on_hand, level()!.committed])
      const ledger = j.rows("ledger_events").filter((e) => rows.some((o) => o.id === e.order_id))
      const net = ledger.reduce((n, e) => n + (e.event_type === "sale" ? Number(e.net_seller_cents) || 0 : -(Number(e.net_seller_cents) || 0)), 0)
      check("  the seller's balance is not credited for money that went back", net === 0, ledger.map((e) => [e.event_type, e.net_seller_cents]))
      await j.webhook("checkout.session.completed", j.world.expand(paid.session)!)
      await j.webhook("charge.refunded", j.world.charges.get(paid.charge!.id)!)
      const again = j.rows("ledger_events").filter((e) => rows.some((o) => o.id === e.order_id))
      check("  replays change nothing", again.length === ledger.length && Number(level()?.committed) === 0 && Number(level()?.on_hand) === 5, { events: again.length, level: level() && [level()!.on_hand, level()!.committed] })
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) {
    console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`)
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
