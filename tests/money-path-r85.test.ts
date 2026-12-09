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
