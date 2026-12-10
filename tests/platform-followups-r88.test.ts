/**
 * ===========================================================================
 *  ROUND 88 FOLLOW UPS: PLATFORM RELIABILITY, PINNED
 * ===========================================================================
 * 1. A download link from an email (lib/storage/token-download.ts) spent one
 *    of its downloads before anything was signed. When storage signed
 *    nothing the person was told to try again, and each try used another,
 *    until the link said its limit was reached with no file ever sent. Now
 *    the files are signed first and the download counted only after.
 *
 * 2. A segment by what people bought (lib/email-campaigns/segments-server.ts
 *    boughtByEmail) read the store's orders and, when that read failed,
 *    stopped and carried on with what it had: nobody, or the first pages
 *    only. A "never bought" segment then held every buyer, and an email
 *    meant for people who had not bought went to customers. Now the read
 *    failing fails the segment, and the send says try again, as a failed
 *    subscriber read already did.
 *
 * 3. The nightly rollup (app/api/cron/rollup-daily) counted views and orders
 *    per product (analytics_daily_rollups) for yesterday only, so a night it
 *    did not run left that day out for good, and the creators' "views but no
 *    sales" notice read a fortnight with a hole in it. Each plain run now
 *    counts the six days before yesterday again; counting a day again gives
 *    the same rows, because the raw events are kept.
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"
import { createAdminClient } from "../lib/supabase/admin"
import { serveTokenDownload } from "../lib/storage/token-download"
import { segmentMemberIds } from "../lib/email-campaigns/segments-server"
import { fakeDb } from "./_fake-db"
import { randomUUID } from "node:crypto"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label); console.log(`  FAIL  ${label}${detail !== undefined ? ` ${JSON.stringify(detail)?.slice(0, 600)}` : ""}`) }
}

const DAY = 86_400_000

async function tokenDownloads(j: Journey) {
  console.log("\n1. A download link from an email, when storage signs nothing")
  const seller = await j.signUp("seller-dl@example.com")
  const creatorId = j.db.insert("creators", { user_id: seller.id, slug: "seller-dl" }, {})[0].id
  const productId = j.db.insert("products", { creator_id: creatorId, title: "Free guide", slug: "free-guide", status: "published", price_cents: 0 }, {})[0].id
  for (let i = 0; i < 2; i++) j.db.insert("digital_assets", { product_id: productId, file_path: `${creatorId}/digital-products/guide-${i}.pdf`, file_name: `guide-${i}.pdf`, file_size: 100, storage_bucket: "digital-products", upload_status: "completed", scan_status: "clean", mime_type: "application/pdf" }, {})
  const token = randomUUID()
  const link = j.db.insert("subscriber_digital_products", { subscriber_email: "reader@example.com", onepage_id: randomUUID(), product_id: productId, download_token: token, download_count: 0, max_downloads: 10, expires_at: new Date(Date.now() + 7 * DAY).toISOString() }, {})[0]
  const rowNow = () => j.rows("subscriber_digital_products").find((r: any) => r.id === link.id)

  /* Storage signing nothing: a 503 for every signed URL. */
  j.net.routes.push({ match: (u) => u.pathname.startsWith("/storage/v1/object/sign/"), answer: () => new Response(JSON.stringify({ statusCode: "503", error: "Service Unavailable", message: "busy" }), { status: 503, headers: { "content-type": "application/json" } }) })
  const req = () => new Request(`https://storelib.com/api/onepage/download/${token}`, { headers: { "x-forwarded-for": "198.51.100.7" } })
  const failedAnswers: number[] = []
  for (let i = 0; i < 3; i++) failedAnswers.push((await serveTokenDownload(req(), createAdminClient() as never, token)).status)
  console.log(`  measured: three tries with storage down answered ${failedAnswers.join(", ")}; downloads used ${rowNow()?.download_count}`)
  check("each try is told to try again", failedAnswers.every((s) => s === 500), failedAnswers)
  check("  and none of them spends a download", rowNow()?.download_count === 0, rowNow()?.download_count)

  /* Storage back: the files are signed and the download counted once. */
  j.net.routes.pop()
  j.net.routes.push({
    match: (u) => u.pathname.startsWith("/storage/v1/object/sign/"),
    answer: (r) => new Response(JSON.stringify({ signedURL: `${new URL(r.url).pathname.replace("/storage/v1", "")}?token=t` }), { status: 200, headers: { "content-type": "application/json" } }),
  })
  const ok = await serveTokenDownload(req(), createAdminClient() as never, token)
  const body = await ok.json().catch(() => null)
  check("with storage back, both files are handed over", ok.status === 200 && Array.isArray(body?.files) && body.files.length === 2, { status: ok.status, body })
  check("  and that is one download", rowNow()?.download_count === 1, rowNow()?.download_count)
  j.net.routes.pop()
}

async function segments() {
  console.log("\n2. A segment by what people bought, when the orders cannot be read")
  const CREATOR = "33333333-3333-4333-8333-333333333333"
  const subscribers = [
    { id: "s-buyer", creator_id: CREATOR, email: "buyer@example.com", status: "subscribed", is_active: true, source: "checkout", subscribed_at: "2026-11-01T00:00:00Z" },
    { id: "s-new", creator_id: CREATOR, email: "new@example.com", status: "subscribed", is_active: true, source: "onepage", subscribed_at: "2026-11-02T00:00:00Z" },
  ]
  const orders = [{ id: "o1", creator_id: CREATOR, buyer_email: "buyer@example.com", product_id: "p1", status: "completed" }]
  const ok = fakeDb({ subscribers, orders })
  const picked = await segmentMemberIds(ok as never, CREATOR, { purchased: "not_bought" })
  check("orders read: \"never bought\" holds only the subscriber who never bought", picked.join() === "s-new", picked)

  const down = fakeDb({ subscribers, orders }, { failWith: { orders: { code: "57014", message: "canceling statement due to statement timeout" } } })
  let outcome: string
  try {
    outcome = `picked ${JSON.stringify(await segmentMemberIds(down as never, CREATOR, { purchased: "not_bought" }))}`
  } catch {
    outcome = "failed"
  }
  console.log(`  measured: orders read timing out, "never bought" segment: ${outcome}`)
  check("orders not read: the segment fails, it does not take everyone for a non buyer", outcome === "failed", outcome)
  let boughtOutcome: string
  try {
    boughtOutcome = `picked ${JSON.stringify(await segmentMemberIds(down as never, CREATOR, { purchased: "bought" }))}`
  } catch {
    boughtOutcome = "failed"
  }
  check("  nor everyone for nobody (\"bought something\")", boughtOutcome === "failed", boughtOutcome)
  const anyone = await segmentMemberIds(down as never, CREATOR, { purchased: "any" })
  check("  a segment that does not ask what was bought still works without the orders", anyone.length === 2, anyone)
}

async function rollups(j: Journey) {
  console.log("\n3. The nightly analytics rollup after a night it did not run")
  const counted: string[] = []
  j.net.routes.push({
    match: (u) => u.pathname === "/rest/v1/rpc/refresh_daily_rollup",
    answer: async (r) => {
      const body = (await r.json().catch(() => ({}))) as { target_date?: string }
      if (body.target_date) counted.push(body.target_date)
      return new Response("0", { status: 200, headers: { "content-type": "application/json" } })
    },
  })
  const { POST } = await import("../app/api/cron/rollup-daily/route")
  await POST(new Request("https://storelib.com/api/cron/rollup-daily", { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }))
  j.net.routes.pop()
  const day = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10)
  console.log(`  measured: one plain run counted these days again: ${counted.join(", ") || "none"}`)
  check("yesterday is counted", counted.includes(day(1)), counted)
  check("  and the day before, which a missed night left without its views and orders, is counted too", counted.includes(day(2)), counted)
  check("  back a week, each day once", [1, 2, 3, 4, 5, 6, 7].every((n) => counted.filter((d) => d === day(n)).length === 1), counted)
}

async function main() {
  await segments()
  const j = await Journey.start()
  await tokenDownloads(j)
  await rollups(j)
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) { for (const f of failures) console.log(`  - ${f}`); process.exit(1) }
  process.exit(0)
}
main()
