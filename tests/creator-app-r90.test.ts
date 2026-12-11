/**
 * ===========================================================================
 *  ROUND 90, THE CREATOR APP: WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * Each block is one finding, traced from a real caller to the wrong result,
 * checked with the real functions where there is one to call.
 *
 *   R90-1  a purchase through the physical checkout (any cart with a thing
 *          that ships, and every cash on delivery order) never entered the
 *          creator's automations: lib/physical/checkout-server.ts
 *          onceForOrder wrote the customer, the coupon use, the ledger and
 *          the emails of the order, and never called triggerEmailFlows.
 *          "After purchase" and "First purchase" flows, including one the
 *          builder lets you limit to physical products, never sent.
 *   R90-2  Customers counted every order row as an order: a failed card, a
 *          payment still pending, a refused cash on delivery and each line
 *          of one basket. Its Last order could be a payment that never went
 *          through. Contacts and Analytics count paid payments.
 *   R90-3  Emails' overview counted a campaign that was cancelled, failed
 *          or was still queued as sent to its whole audience (the old
 *          fallback for campaigns from before recipient rows), so Sent was
 *          too high and the open and click rates too low.
 *   R90-4  The coupon status badges (Active, Scheduled, Expired, Used up,
 *          Off) were English in every language.
 */
import { readFileSync } from "node:fs"
import { readCode } from "./_source"
import * as purchaseFlows from "@/lib/checkout/purchase-flows"
import * as spent from "@/lib/customers/spent"
import * as campaignState from "@/lib/email-campaigns/state"
import { COUPON_STATE_LABEL } from "@/lib/checkout/coupon-state"
import { setCatalog } from "@/lib/i18n/text"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 500)}`}`)
  }
}
function safely<T>(f: () => T): T | Error {
  try {
    return f()
  } catch (e) {
    return e as Error
  }
}

/* ─── R90-1 ─────────────────────────────────────────────────────────── */
console.log("\nR90-1  a physical checkout enters the purchase automations")
{
  const physical = readCode("lib/physical/checkout-server.ts")
  const once = physical.slice(physical.indexOf("async function onceForOrder"))
  const body = once.slice(0, once.indexOf("\nexport ") > 0 ? once.indexOf("\nexport ") : undefined)
  check("onceForOrder enters the creator's flows", /triggerEmailFlows\(/.test(body))
  check("as one step the sweep can finish, keyed by the basket", /f\.idempotent\("email flows"/.test(body))

  const basketFlow = (purchaseFlows as { basketFlowParams?: (i: unknown) => unknown }).basketFlowParams
  const made = basketFlow
    ? safely(() =>
        basketFlow({ creatorId: "c1", buyerEmail: "ana@example.com", firstName: "Ana", productIds: ["p1", "p2", "p3"], titles: ["Mug", "Poster", "Mug"], orderId: "o1", source: "website" }),
      )
    : null
  const p = made as { triggerType?: string; productIds?: string[]; productTitle?: string; orderId?: string; recipientEmail?: string; productId?: string } | null
  check("one purchase for the basket, every product in it", p?.triggerType === "purchase" && p.productIds?.join() === "p1,p2,p3" && p.productId === "p1" && p.orderId === "o1", made)
  check("the products named once each, as the cart checkout names them", p?.productTitle === "Mug and Poster", p?.productTitle)
  const none = basketFlow ? basketFlow({ creatorId: "c1", buyerEmail: null, firstName: null, productIds: ["p1"], titles: ["Mug"], orderId: "o1", source: null }) : "missing"
  check("no address, nothing to enter", none === null, none)
  const cart = readCode("lib/checkout/fulfil-cart-session.ts")
  check("the cart checkout asks the same function", /basketFlowParams\(/.test(cart))
}

/* ─── R90-2 ─────────────────────────────────────────────────────────── */
console.log("\nR90-2  Customers counts paid payments")
{
  const counts = (spent as { customerOrders?: (rows: unknown[]) => (email: string) => { count: number; last: { created_at: string; title: string | null } | null } }).customerOrders
  const rows = [
    /* A basket of two, paid. */
    { id: "a1", created_at: "2026-11-01T10:00:00Z", buyer_email: "Ana@x.com", status: "completed", stripe_session_id: "cs_1", product: { title: "Mug" } },
    { id: "a2", created_at: "2026-11-01T10:00:00Z", buyer_email: "ana@x.com", status: "completed", stripe_session_id: "cs_1", product: { title: "Poster" } },
    /* A card that failed, later. */
    { id: "a3", created_at: "2026-11-05T10:00:00Z", buyer_email: "ana@x.com", status: "failed", stripe_session_id: "cs_2", product: { title: "Hoodie" } },
    /* Still pending, later still. */
    { id: "a4", created_at: "2026-11-06T10:00:00Z", buyer_email: "ana@x.com", status: "pending", stripe_session_id: "cs_3", product: { title: "Hoodie" } },
    /* Refunded is still an order they placed. */
    { id: "a5", created_at: "2026-11-03T10:00:00Z", buyer_email: "ana@x.com", status: "refunded", stripe_session_id: null, product: { title: "Ebook" } },
  ]
  const of = counts ? safely(() => counts(rows)) : null
  const ana = typeof of === "function" ? of("ana@x.com") : null
  check("two paid orders: the basket once, the refunded one; not the failed or pending", ana?.count === 2, ana)
  check("the last order is the last one paid, not the failed card", ana?.last?.created_at === "2026-11-03T10:00:00Z" && ana?.last?.title === "Ebook", ana?.last)
  check("someone with no orders has none", typeof of === "function" && of("bo@x.com").count === 0 && of("bo@x.com").last === null)
  const page = readCode("app/(storelib)/app/customers/page.tsx")
  check("the page counts with it", /customerOrders\(/.test(page) && !/orders:\s*orders\.length/.test(page))
}

/* ─── R90-3 ─────────────────────────────────────────────────────────── */
console.log("\nR90-3  Emails' Sent counts what went out")
{
  const sentOf = (campaignState as { campaignSentCount?: (status: string, wentOut: number | null, audience: number | null) => number }).campaignSentCount
  check("a cancelled campaign that sent nobody sent 0", sentOf?.("cancelled", null, 5000) === 0, sentOf?.("cancelled", null, 5000))
  check("a failed campaign that sent nobody sent 0", sentOf?.("failed", null, 5000) === 0)
  check("a queued campaign has sent nobody yet", sentOf?.("queued", null, 800) === 0)
  check("a campaign that went out counts its rows", sentOf?.("sent", 4980, 5000) === 4980 && sentOf?.("cancelled", 120, 5000) === 120)
  check("a campaign sent before recipient rows existed keeps its audience", sentOf?.("sent", null, 300) === 300)
  const route = readCode("app/api/email/stats/route.ts")
  check("the overview and each row count with it", (route.match(/campaignSentCount\(/g) ?? []).length >= 2 && !/stats\.sent \|\| c\.audience_count/.test(route))
}

/* ─── R90-4 ─────────────────────────────────────────────────────────── */
console.log("\nR90-4  coupon status badges in the dashboard's language")
{
  const catalogs = ["de", "es", "fr", "it", "pl", "pt-BR"]
  for (const code of catalogs) {
    const src = readFileSync(`lib/i18n/catalog/${code}.ts`, "utf8")
    const missing = ["Active", "Scheduled", "Expired", "Used up", "Off"].filter((w) => !src.includes(`\n "${w}": `))
    check(`${code} has every badge`, missing.length === 0, missing)
  }
  const de = readFileSync("lib/i18n/catalog/de.ts", "utf8")
  const body = de.slice(de.indexOf("{"), de.lastIndexOf("}") + 1)
  const words = JSON.parse(body) as Record<string, string>
  setCatalog("de", words)
  const shown = [COUPON_STATE_LABEL.active, COUPON_STATE_LABEL.expired, COUPON_STATE_LABEL.off, COUPON_STATE_LABEL.used_up]
  check("in German the badges are German", shown[0] === words["Active"] && shown[1] === words["Expired"] && shown[2] === words["Off"] && shown[3] === words["Used up"] && shown[0] !== "Active", shown)
  setCatalog("en", {})
  check("in English they are as they were", COUPON_STATE_LABEL.active === "Active" && COUPON_STATE_LABEL.used_up === "Used up")
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) {
  console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
