/**
 * ===========================================================================
 *  ROUND 88 FOLLOW UPS: PLATFORM RELIABILITY, PINNED
 * ===========================================================================
 * 1. A download link from an email (lib/storage/token-download.ts) spent one
 *    of its downloads before anything was signed. When storage signed
 *    nothing the person was told to try again, and each try used another,
 *    until the link said its limit was reached with no file ever sent. Now
 *    the files are signed first and the download counted only after.
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"
import { createAdminClient } from "../lib/supabase/admin"
import { serveTokenDownload } from "../lib/storage/token-download"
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

async function main() {
  const j = await Journey.start()
  await tokenDownloads(j)
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) { for (const f of failures) console.log(`  - ${f}`); process.exit(1) }
  process.exit(0)
}
main()
