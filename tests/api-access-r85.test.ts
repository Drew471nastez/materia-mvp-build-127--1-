/**
 * ===========================================================================
 *  ROUND 85: THE API'S ACCESS RULES, CALLED AS AN ATTACKER
 * ===========================================================================
 * scripts/audit-api-access-r85.mjs lists every app/api route handler and
 * what it checks: how the caller is identified (a session, staff, a cron
 * secret, a webhook signature, an agent key, a link token), whether the body
 * is read before that, whether the service role client is used and scoped
 * by an owner column, whether it is rate limited and whether its input is
 * checked. The rows it flags were read by hand; what was wrong is fixed and
 * pinned here, each by calling the real route handler in process, over the
 * in-memory PostgREST the journeys use (tests/_journey), as somebody who
 * must be refused.
 *
 * 1. /api/security/verify-email answers "Email does not match order" (403)
 *    or sends a code, so it says whether an email is the one an order was
 *    bought with. Its only count was per order, and only once the email
 *    matched: one address could try a list of emails against an order id
 *    with nothing to stop it (before: 25 wrong guesses, 25 answers of 403).
 *    It is now counted per address before the order is read.
 *
 * The rest are refusals that held when tried, pinned so they keep holding:
 * a second store's owner, a signed out caller and a read only agent key.
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
import { Journey, type Person } from "./_journey/harness"
import { hashToken, mintToken } from "@/lib/agent-access/token-format"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; failures.push(name); console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 700)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

type Handler = (req: Request, ctx: { params: Promise<Record<string, unknown>> }) => Promise<Response> | Response

/** A route handler called as Next calls it: the person's session cookie, next/headers answered from the request. */
async function hit(handler: Handler, method: string, url: string, opts: { as?: Person | null; body?: unknown; headers?: Record<string, string>; params?: Record<string, unknown> } = {}) {
  const jar = new Map<string, string>(opts.as?.cookies ?? [])
  const headers = new Headers({ "user-agent": "Mozilla/5.0 (attacker)", "x-forwarded-for": "198.51.100.23", ...(opts.headers ?? {}) })
  if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "))
  if (opts.body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json")
  const g = globalThis as Record<string, unknown>
  g.__PUSH_TEST_NEXT_HEADERS__ = {
    cookies: () => ({
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      has: (name: string) => jar.has(name),
      set: () => undefined,
      delete: () => undefined,
    }),
    headers: () => headers,
  }
  g.__PUSH_TEST_AFTER__ = () => undefined
  try {
    const res = await handler(new Request(url, { method, headers, body: method === "GET" || opts.body === undefined ? undefined : JSON.stringify(opts.body) }), { params: Promise.resolve(opts.params ?? {}) })
    const text = await res.text()
    let json: unknown = null
    try { json = text ? JSON.parse(text) : null } catch { json = text }
    return { status: res.status, json: json as Record<string, unknown> | null, text }
  } finally {
    delete g.__PUSH_TEST_NEXT_HEADERS__
    delete g.__PUSH_TEST_AFTER__
  }
}

async function main() {
  const j = await Journey.start()
  const now = new Date().toISOString()

  /* Two stores. Mia's is the one being attacked; Ola is the second store owner. */
  const mia = await j.signUp("mia@example.com")
  const ola = await j.signUp("ola@example.com")
  const MIA_CREATOR = "a1111111-1111-4111-8111-111111111111"
  const OLA_CREATOR = "b2222222-2222-4222-8222-222222222222"
  const MIA_INSTALL = "c3333333-3333-4333-8333-333333333333"
  j.rows("creators").push({ id: MIA_CREATOR, user_id: mia.id, slug: "mia", username: "mia", display_name: "Mia", created_at: now })
  j.rows("creators").push({ id: OLA_CREATOR, user_id: ola.id, slug: "ola", username: "ola", display_name: "Ola", created_at: now })
  j.rows("store_theme_installs").push({ id: MIA_INSTALL, creator_id: MIA_CREATOR, name: "Mia's site", status: "published", created_at: now })
  j.rows("store_theme_pages").push({ id: "d4444444-4444-4444-8444-444444444444", install_id: MIA_INSTALL, page_key: "home", sections: [{ id: "faq-1", type: "faq", name: "FAQ", settings: { heading: "Mia's secret draft" }, blocks: [] }], draft_sections: null })

  console.log("\n1. Guessing the email an order was bought with")
  {
    const route = (await import("@/app/api/security/verify-email/route")) as unknown as { POST: Handler }
    const ORDER = "e5555555-5555-4555-8555-555555555555"
    j.rows("orders").push({ id: ORDER, buyer_email: "buyer@example.com", product_id: null, status: "completed", created_at: now })
    const statuses: number[] = []
    for (let i = 0; i < 25; i++) {
      const r = await hit(route.POST, "POST", "https://storelib.com/api/security/verify-email", { body: { orderId: ORDER, email: `guess${i}@example.com` } })
      statuses.push(r.status)
    }
    const wrong = statuses.filter((s) => s === 403).length
    check("one address is stopped after a few wrong emails for an order (429), not answered 25 times", statuses.includes(429) && wrong <= 10, statuses.join(","))
    const other = await hit(route.POST, "POST", "https://storelib.com/api/security/verify-email", { body: { orderId: ORDER, email: "guess@example.com" }, headers: { "x-forwarded-for": "203.0.113.77" } })
    check("another address is still answered", other.status === 403, other)
    const src = read("app/api/security/verify-email/route.ts")
    check("the count runs before the order is read", src.indexOf("order-verify-email") > 0 && src.indexOf("order-verify-email") < src.indexOf('.from("orders")'))
  }

  console.log("\n2. A second store's owner, on the first store's website")
  {
    const files = (await import("@/app/api/website-builder/themes/[installId]/files/route")) as unknown as Record<string, Handler>
    const base = `https://storelib.com/api/website-builder/themes/${MIA_INSTALL}/files`
    const readAs = await hit(files.GET, "GET", `${base}?path=templates/home.json`, { as: ola, params: { installId: MIA_INSTALL } })
    check("reading Mia's draft page as Ola is refused", readAs.status === 403 || readAs.status === 404, readAs.status)
    check("  and nothing of the draft is in the answer", !readAs.text.includes("secret draft"))
    const del = await hit(files.DELETE, "DELETE", `${base}?path=sections/faq.storelib`, { as: ola, params: { installId: MIA_INSTALL } })
    check("deleting a file of Mia's site as Ola is refused", del.status === 403 || del.status === 404, del.status)
    const anon = await hit(files.GET, "GET", `${base}?path=templates/home.json`, { params: { installId: MIA_INSTALL } })
    check("signed out: 401", anon.status === 401, anon.status)
    const theme = (await import("@/app/api/website-builder/themes/[installId]/route")) as unknown as Record<string, Handler>
    const rename = await hit(theme.PATCH, "PATCH", `https://storelib.com/api/website-builder/themes/${MIA_INSTALL}`, { as: ola, body: { name: "Mine now" }, params: { installId: MIA_INSTALL } })
    check("renaming Mia's site as Ola is refused", rename.status === 403 || rename.status === 404, rename.status)
    check("  and the name is Mia's", j.rows("store_theme_installs").find((r) => r.id === MIA_INSTALL)?.name === "Mia's site")
    const gone = await hit(theme.DELETE, "DELETE", `https://storelib.com/api/website-builder/themes/${MIA_INSTALL}`, { as: ola, params: { installId: MIA_INSTALL } })
    check("deleting Mia's site as Ola is refused, and it is still there", (gone.status === 403 || gone.status === 404) && j.rows("store_theme_installs").some((r) => r.id === MIA_INSTALL), gone.status)
  }

  console.log("\n3. Billing, signed out and as somebody else")
  {
    const status = (await import("@/app/api/billing/checkout/status/route")) as unknown as Record<string, Handler>
    const anon = await hit(status.GET, "GET", "https://storelib.com/api/billing/checkout/status?session_id=cs_test_abc")
    check("a checkout's state, signed out: 401", anon.status === 401, anon)
  }

  console.log("\n4. A read only agent key")
  {
    const key = mintToken()
    j.rows("theme_agent_tokens").push({ id: "f6666666-6666-4666-8666-666666666666", install_id: MIA_INSTALL, creator_id: MIA_CREATOR, name: "Reader", token_hash: hashToken(key.token), token_prefix: key.prefix, revoked_at: null, last_used_at: now, expires_at: null, scopes: ["read"], created_at: now })
    const files = (await import("@/app/api/agent/v1/files/route")) as unknown as Record<string, Handler>
    const put = await hit(files.PUT, "PUT", "https://storelib.com/api/agent/v1/files", { headers: { authorization: `Bearer ${key.token}` }, body: { path: "sections/x.storelib", source: "<template></template>" } })
    check("a write with a read only key: 403", put.status === 403, put)
    const none = await hit(files.GET, "GET", "https://storelib.com/api/agent/v1/files")
    check("no key: 401", none.status === 401, none.status)
  }

  console.log("\n6. A template made twice when the check for it could not be read")
  {
    const flows = (await import("@/app/api/automations/flows/route")) as unknown as { POST: Handler }
    const WELCOME = "f6666666-6666-4666-8666-666666666666"
    j.rows("email_flows").push({ id: WELCOME, creator_id: MIA_CREATOR, name: "Welcome", trigger_type: "new_subscriber", trigger_config: { template: "welcome" }, status: "active", steps: [], created_at: now })
    const mine = () => j.rows("email_flows").filter((r) => r.creator_id === MIA_CREATOR).length
    const again = await hit(flows.POST, "POST", "https://storelib.com/api/automations/flows", { as: mia, body: { template: "welcome" } })
    check("choosing a template already made opens it", again.status === 200 && again.json?.id === WELCOME && mine() === 1, again)
    j.db.failNext("email_flows", { method: "GET" })
    const broke = await hit(flows.POST, "POST", "https://storelib.com/api/automations/flows", { as: mia, body: { template: "welcome" } })
    check("when that check cannot be read, no second Welcome is made (once on, both would send)", mine() === 1 && broke.status === 503, { status: broke.status, json: broke.json, flows: mine() })
    check("  and the answer says to try again, in our words", typeof broke.json?.error === "string" && /Try again/.test(String(broke.json?.error)) && !/57014|statement/.test(broke.text))
  }

  console.log("\n7. Connecting a domain another store already has")
  {
    const domains = (await import("@/app/api/domains/route")) as unknown as { POST: Handler }
    const URL_ = "https://storelib.com/api/domains"
    for (const c of j.rows("creators")) if (c.id === MIA_CREATOR) Object.assign(c, { subscription_plan_id: "grow", subscription_status: "active" })
    process.env.VERCEL_TOKEN = "test-token"
    process.env.VERCEL_PROJECT_ID = "prj_test"
    /* Vercel's project: every host asked for is already on it (Ola's), and what is taken off is written down. */
    const removed: string[] = []
    j.net.routes.push({
      match: (u) => u.host === "api.vercel.com",
      answer: (req) => {
        const path = new URL(req.url).pathname
        if (req.method === "DELETE") { removed.push(decodeURIComponent(path.split("/").pop() ?? "")); return new Response("{}") }
        if (req.method === "POST" && /\/domains$/.test(path)) return new Response(JSON.stringify({ error: { code: "domain_already_in_use" } }), { status: 409 })
        return new Response(JSON.stringify({ name: path.split("/").pop(), verified: true }))
      },
    })
    j.rows("custom_domains").push({ id: "a7777777-7777-4777-8777-777777777777", creator_id: OLA_CREATOR, domain: "ola-shop.com", status: "active", purpose: "website", is_primary: true, verification_token: "t", created_at: now })
    const plain = await hit(domains.POST, "POST", URL_, { as: mia, body: { domain: "ola-shop.com" } })
    check("asking for another store's domain is refused, and nothing of theirs is taken off Vercel", plain.status === 409 && removed.length === 0, { status: plain.status, json: plain.json, removed })

    /* The read that asks whose the name is breaks (a timeout): the list of Mia's own domains reads first and is answered. */
    const realHandle = j.db.handle.bind(j.db)
    let reads = 0
    j.db.handle = async (req: Request) => {
      if (req.method === "GET" && new URL(req.url).pathname === "/rest/v1/custom_domains" && ++reads === 2) j.db.failNext("custom_domains", { method: "GET" })
      return realHandle(req)
    }
    const blind = await hit(domains.POST, "POST", URL_, { as: mia, body: { domain: "ola-shop.com" } })
    j.db.handle = realHandle
    check("when that read breaks, Ola's live domain is not taken off Vercel", removed.length === 0, { status: blind.status, json: blind.json, removed })
    check("  and the answer is 503 Try again", blind.status === 503 && /Try again/.test(String(blind.json?.error)), blind)

    /* Two stores asking for the same new name at once: Ola's request commits its row between Mia's check and Mia's insert. */
    j.db.handle = async (req: Request) => {
      if (req.method === "POST" && new URL(req.url).pathname === "/rest/v1/custom_domains" && !j.rows("custom_domains").some((r) => r.domain === "race-shop.com")) {
        j.rows("custom_domains").push({ id: "a8888888-8888-4888-8888-888888888888", creator_id: OLA_CREATOR, domain: "race-shop.com", status: "pending", purpose: "website", is_primary: false, verification_token: "t2", created_at: now })
      }
      return realHandle(req)
    }
    const race = await hit(domains.POST, "POST", URL_, { as: mia, body: { domain: "race-shop.com" } })
    j.db.handle = realHandle
    check("losing that race does not take the winner's domain off Vercel", race.status === 409 && removed.length === 0, { status: race.status, json: race.json, removed })

    j.db.failNext("custom_domains", { method: "GET" })
    const list = await hit(domains.POST, "POST", URL_, { as: mia, body: { domain: "mia-new.com" } })
    check("when the store's own domains cannot be read, nothing is added past the limit or the one primary (503)", list.status === 503 && !j.rows("custom_domains").some((r) => r.domain === "mia-new.com"), { status: list.status, json: list.json })

    /* Changing or removing one of Mia's own domains when her list cannot be read: the domain is there, so not "not found". */
    const mine = { id: "a9999999-9999-4999-8999-999999999999", creator_id: MIA_CREATOR, domain: "mia-own.com", status: "active", purpose: "website", is_primary: true, verification_token: "t3", created_at: now }
    j.rows("custom_domains").push(mine)
    const allDomains = (await import("@/app/api/domains/route")) as unknown as { PATCH: Handler; DELETE: Handler }
    j.db.failNext("custom_domains", { method: "GET" })
    const patch = await hit(allDomains.PATCH, "PATCH", URL_, { as: mia, body: { domainId: mine.id, action: "make_primary" } })
    check("PATCH on a list that could not be read is 503 Try again, not 404 Domain not found", patch.status === 503 && /Try again/.test(String(patch.json?.error)), patch)
    j.db.failNext("custom_domains", { method: "GET" })
    const del = await hit(allDomains.DELETE, "DELETE", URL_, { as: mia, body: { domainId: mine.id } })
    check("DELETE on a list that could not be read is 503 Try again, not 404, and the domain stays", del.status === 503 && j.rows("custom_domains").some((r) => r.id === mine.id), del)

    /* The change is saved, then the list read for the answer breaks: an empty list in the answer would empty the screen. */
    const two = { id: "aa999999-9999-4999-8999-999999999999", creator_id: MIA_CREATOR, domain: "mia-two.com", status: "active", purpose: "website", is_primary: false, verification_token: "t4", created_at: now }
    j.rows("custom_domains").push(two)
    let wrote = false
    j.db.handle = async (req: Request) => {
      const path = new URL(req.url).pathname
      if (path === "/rest/v1/custom_domains" && req.method === "PATCH") wrote = true
      else if (path === "/rest/v1/custom_domains" && req.method === "GET" && wrote) j.db.failNext("custom_domains", { method: "GET" })
      return realHandle(req)
    }
    const reread = await hit(allDomains.PATCH, "PATCH", URL_, { as: mia, body: { domainId: two.id, action: "make_primary" } })
    j.db.handle = realHandle
    const answered = (reread.json?.domains as unknown[] | undefined) ?? null
    check("a saved change whose list could not be read again is not answered with an empty list", !(reread.status === 200 && Array.isArray(answered) && answered.length === 0), { status: reread.status, json: reread.json })
    check("  it says the change was saved (503, saved: true), and it was", reread.status === 503 && reread.json?.saved === true && /saved/i.test(String(reread.json?.error)) && j.rows("custom_domains").find((r) => r.id === two.id)?.is_primary === true, { status: reread.status, json: reread.json, wrote })

    /* A domain removed, then the list read for the answer breaks: the store's other domains are still answered. */
    const gone = { id: "ab999999-9999-4999-8999-999999999999", creator_id: MIA_CREATOR, domain: "mia-gone.com", status: "pending", purpose: "website", is_primary: false, verification_token: "t5", created_at: now }
    j.rows("custom_domains").push(gone)
    let removedRow = false
    j.db.handle = async (req: Request) => {
      const path = new URL(req.url).pathname
      if (path === "/rest/v1/custom_domains" && req.method === "DELETE") removedRow = true
      else if (path === "/rest/v1/custom_domains" && req.method === "GET" && removedRow) j.db.failNext("custom_domains", { method: "GET" })
      return realHandle(req)
    }
    const delAnswer = await hit(allDomains.DELETE, "DELETE", URL_, { as: mia, body: { domainId: gone.id } })
    j.db.handle = realHandle
    const left = ((delAnswer.json?.domains as { domain: string }[] | undefined) ?? []).map((d) => d.domain)
    check("a removal whose list could not be read again still answers the store's other domains, not an empty list", delAnswer.status === 200 && left.includes("mia-two.com") && !left.includes("mia-gone.com") && !j.rows("custom_domains").some((r) => r.id === gone.id), { status: delAnswer.status, left })
    delete process.env.VERCEL_TOKEN
    delete process.env.VERCEL_PROJECT_ID
  }

  console.log("\n8. An identity document sent by somebody signed out")
  {
    const payments = (await import("@/app/api/payments/[action]/route")) as unknown as { POST: Handler }
    /* A multipart body that writes down whether the server read it: a signed out request should be refused before the upload is taken in. */
    let pulled = 0
    const chunk = new TextEncoder().encode("--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"id.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n" + "x".repeat(1024) + "\r\n--b--\r\n")
    const stream = new ReadableStream<Uint8Array>({ pull(controller) { pulled++; controller.enqueue(chunk); controller.close() } }, { highWaterMark: 0 })
    const g = globalThis as Record<string, unknown>
    const headers = new Headers({ "content-type": "multipart/form-data; boundary=b", "x-forwarded-for": "198.51.100.24" })
    g.__PUSH_TEST_NEXT_HEADERS__ = { cookies: () => ({ getAll: () => [], get: () => undefined, has: () => false, set: () => undefined, delete: () => undefined }), headers: () => headers }
    g.__PUSH_TEST_AFTER__ = () => undefined
    let status = 0
    try {
      const req = new Request("https://storelib.com/api/payments/document", { method: "POST", headers, body: stream, duplex: "half" } as RequestInit)
      status = (await payments.POST(req, { params: Promise.resolve({ action: "document" }) })).status
    } finally {
      delete g.__PUSH_TEST_NEXT_HEADERS__
      delete g.__PUSH_TEST_AFTER__
    }
    check("signed out, the document upload is refused (401) before its body is read", status === 401 && pulled === 0, { status, pulled })
  }

  console.log("\n9. Saves to a wishlist from somebody signed out")
  {
    const wishlist = (await import("@/app/api/wishlist/route")) as unknown as { POST: Handler }
    const PRODUCT = "ab111111-1111-4111-8111-111111111111"
    j.rows("products").push({ id: PRODUCT, creator_id: MIA_CREATOR, title: "Mia's guide", slug: "guide", status: "published", created_at: now })
    /* No cookie, so every request is a brand new guest: without a limit, one script writes as many rows as it likes. */
    const statuses: number[] = []
    for (let i = 0; i < 80; i++) statuses.push((await hit(wishlist.POST, "POST", "https://storelib.com/api/wishlist", { body: { productId: PRODUCT }, headers: { "x-forwarded-for": "198.51.100.25" } })).status)
    const guestRows = j.rows("wishlist_items").filter((r) => r.product_id === PRODUCT && r.guest_id).length
    check("a script posting as a new guest every time is stopped after a few dozen saves", statuses[0] === 200 && statuses.includes(429) && guestRows <= 60, { first: statuses[0], refused: statuses.filter((s) => s === 429).length, guestRows })
    const bad = await hit(wishlist.POST, "POST", "https://storelib.com/api/wishlist", { body: { productId: "not-a-product" }, headers: { "x-forwarded-for": "198.51.100.26" } })
    check("  a product id that is not an id is refused (400) without reaching the database", bad.status === 400, { status: bad.status, json: bad.json })
  }

  console.log("\n5. The audit lists every route")
  {
    const out = execFileSync(process.execPath, ["scripts/audit-api-access-r85.mjs", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    const rows = JSON.parse(out) as { route: string; method: string; gate: string; flags: string[]; review: string | null }[]
    const routeFiles = execFileSync("find", ["app/api", "-name", "route.ts"], { encoding: "utf8" }).split("\n").filter(Boolean).length
    const covered = new Set(rows.map((r) => r.route)).size
    check("one row per handler, and every route file with a handler is in it", rows.length > 1000 && covered >= routeFiles - 30, { rows: rows.length, covered, routeFiles })
    check("the MCP endpoint is read as key gated", rows.some((r) => r.route === "/api/mcp" && r.method === "POST" && r.gate.includes("key")))
    check("a route that reads its site through resolveSite (the user's own client, under RLS) is read as user gated", ["GET", "DELETE"].every((m) => rows.some((r) => r.route === "/api/sites/[siteId]/run" && r.method === m && r.gate.includes("user"))))
    /* Every handler with the riskiest flags was read by hand and has a verdict; a new one fails here until somebody reads it. */
    const RISKY = ["service role behind a user gate, no owner scope seen", "service role read with no gate", "writes with no gate", "body before gate", "body not validated"]
    const unread = rows.filter((r) => r.flags.some((f) => RISKY.includes(f)) && !r.review)
    check("every flagged handler (admin client and no owner scope seen, ungated service role read, ungated write, body read before its gate, body not validated) has a verdict", unread.length === 0, unread.map((r) => `${r.method} ${r.route}`))
    const verdicts = rows.filter((r) => r.review)
    check("  each verdict says fine (why) or fixed (commit)", verdicts.length >= 221 && verdicts.every((r) => /^(fine: .{10,}|fixed [0-9a-f]{9}: .+)$/.test(r.review!)), verdicts.filter((r) => !/^(fine: .{10,}|fixed [0-9a-f]{9}: .+)$/.test(r.review!)))
  }

  j.net.uninstall()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
