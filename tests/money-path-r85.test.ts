/**
 * ===========================================================================
 *  ROUND 85: THE MONEY PATH, THROUGH THE REAL ROUTES (tests/_journey)
 * ===========================================================================
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"
import { readBasketParams } from "@/lib/checkout/basket-link"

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
      await j.webhook("checkout.session.completed", j.world.expand(j.world.sessions.get(session.id))!)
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
