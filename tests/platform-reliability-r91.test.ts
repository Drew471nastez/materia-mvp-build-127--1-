/**
 * ===========================================================================
 *  ROUND 91: PLATFORM RELIABILITY, PINNED
 * ===========================================================================
 * Background jobs that served the same few at the front of a list every run
 * and never reached the rest, run here against an in-memory database that
 * answers at most 1,000 rows a read (as PostgREST does) and a clock that
 * moves with every request, so "out of time" is the same on every machine.
 *
 * 1. REVIEW REQUESTS FOR EVERY STORE. lib/reviews/requests-server.ts read at
 *    most 300 stores with Storelib Reviews on, in the table's own order, and
 *    walked them in that order until its 25 s were spent. A store past the
 *    300th, or past the ones that fit in the time, was never reached, so its
 *    buyers were never asked for a review.
 *
 * 2. REVIEW REQUESTS FOR A BUSY STORE. Each store's newest 400 orders were
 *    read and only then were the ones due kept. A request is due days after
 *    the sale (7 by default, up to 60), so a store with 400 orders inside
 *    that wait read only orders not due yet, every hour, and asked nobody.
 *
 * 3. PHYSICAL READINESS FOR EVERY STORE. lib/physical/readiness-server.ts
 *    found the stores to check from one read of published physical products
 *    (limit 5000, answered with 1,000), and checked them in that order for
 *    8 s. A store past those rows, or past what fit in 8 s, was never told
 *    its checkout had stopped taking orders.
 *
 * 4. DISCORD AND TELEGRAM INSIDE THE MEMBERSHIPS RUN. /api/cron/memberships
 *    gives the memberships 45 s of its 60, then rechecked up to 400 grants
 *    and ran up to 200 Discord or Telegram calls with no clock at all, so a
 *    busy run was stopped by the platform part way through.
 */
import { fakeDb } from "./_fake-db"
import { sweepReviewRequests } from "../lib/reviews/requests-server"
import { sweepPhysicalReadiness } from "../lib/physical/readiness-server"
import { runCommunityRoleCron } from "../lib/community-roles/engine"
import { readFileSync } from "node:fs"
import { sweepPayoutReminders } from "../lib/notify/payout-weekly"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label); console.log(`  FAIL  ${label}${detail !== undefined ? ` ${JSON.stringify(detail)?.slice(0, 600)}` : ""}`) }
}

const DAY = 86_400_000
const HOUR = 3_600_000
const realNow = Date.now

/**
 * A clock that moves `stepMs` with every database request, and a database that answers at most 1,000 rows a read.
 * `filterKeys` turns a JSON path filter such as `reviews->>enabled` into a plain key the fake can compare.
 */
function world(tables: Record<string, any[]>, opts: { stepMs: number; start: number }) {
  const db = fakeDb(tables)
  let clock = opts.start
  Date.now = () => clock
  const from = (table: string) => {
    clock += opts.stepMs
    const b = db.from(table)
    const then = b.then.bind(b)
    b.then = (resolve: (v: any) => unknown, reject?: (e: unknown) => unknown) =>
      then((r: any) => resolve(Array.isArray(r?.data) && r.data.length > 1000 ? { ...r, data: r.data.slice(0, 1000) } : r), reject)
    return b
  }
  return { db: { ...db, from }, log: db.log, tables, setClock: (t: number) => (clock = t), now: () => clock }
}

const id = (n: number, prefix = "c") => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`

async function reviewStores() {
  console.log("\n1. Review requests reach every store with the app on")
  const N = 450
  const store_settings = Array.from({ length: N }, (_, i) => ({
    creator_id: id(i),
    "reviews->>enabled": "true",
    reviews: { enabled: true, request: { enabled: true } },
  }))
  const start = Date.UTC(2026, 11, 1, 0, 30)
  const w = world({ store_settings, orders: [], review_requests: [] }, { stepMs: 100, start })
  const reached = new Set<string>()
  let perRun = 0
  for (let hour = 0; hour < 48; hour++) {
    const at = start + hour * HOUR
    w.setClock(at)
    w.log.length = 0
    const r = await sweepReviewRequests({ db: w.db, now: at, budgetMs: 25_000 })
    if (hour === 0) perRun = r.stores
    for (const e of w.log) if (e.table === "orders" && e.op === "select") {
      const c = e.filters.find((f) => f[0] === "eq" && f[1] === "creator_id")
      if (c) reached.add(String(c[2]))
    }
  }
  check("one run fits only part of the stores, as a busy hour does", perRun > 0 && perRun < N, { perRun })
  check(`every one of ${N} stores is reached within two days of hourly runs`, reached.size === N, { reached: reached.size })
  check("the 301st store and later are reached at all", [300, 350, 449].every((i) => reached.has(id(i))))
}

async function reviewBusyStore() {
  console.log("\n2. A busy store's buyers are asked once their order is due")
  const now = Date.UTC(2026, 11, 10, 12, 0)
  const creator = id(1)
  const orders: any[] = []
  /* 500 orders in the last six days (not due: the wait is seven), then 30 from eight to ten days ago (due). */
  for (let i = 0; i < 500; i++) orders.push({ id: id(i, "a"), creator_id: creator, product_id: id(1, "b"), buyer_email: `new${i}@example.com`, status: "paid", amount_cents: 900, created_at: new Date(now - (i / 500) * 6 * DAY - 60_000).toISOString() })
  for (let i = 0; i < 30; i++) orders.push({ id: id(i, "d"), creator_id: creator, product_id: id(1, "b"), buyer_email: `due${i}@example.com`, status: "paid", amount_cents: 900, created_at: new Date(now - 8 * DAY - i * HOUR).toISOString() })
  const w = world(
    {
      store_settings: [{ creator_id: creator, "reviews->>enabled": "true", reviews: { enabled: true, request: { enabled: true, digitalDays: 7 } } }],
      orders,
      review_requests: [],
      products: [{ id: id(1, "b"), creator_id: creator, title: "Guide", status: "published" }],
      creators: [{ id: creator, user_id: id(9, "e"), slug: "shop" }],
    },
    { stepMs: 1, start: now },
  )
  await sweepReviewRequests({ db: w.db, now, budgetMs: 25_000 })
  const planned = new Set(w.tables.review_requests.map((r: any) => r.order_id))
  const dueOnes = orders.filter((o) => o.buyer_email.startsWith("due")).map((o) => o.id)
  check("every order past its wait gets its request", dueOnes.every((o) => planned.has(o)), { planned: planned.size, due: dueOnes.length })
  check("no order still inside its wait gets one", ![...planned].some((o) => String(o).startsWith("a")))
}

async function physicalStores() {
  console.log("\n3. Every store selling physical products has its readiness checked")
  process.env.PHYSICAL_COMMERCE_ENABLED = "1"
  /* 100 stores with ten products each fill the first 1,000 rows; 100 more stores come after them. */
  const products: any[] = []
  for (let c = 0; c < 200; c++) for (let p = 0; p < (c < 100 ? 10 : 1); p++) products.push({ id: id(c * 10 + p, "f"), creator_id: id(c), type: "physical", status: "published", title: "Mug", price_cents: 1200 })
  const start = Date.UTC(2026, 11, 1, 0, 25)
  const w = world({ products, physical_readiness_state: [] }, { stepMs: 20, start })
  const reached = new Set<string>()
  let perRun = 0
  for (let hour = 0; hour < 72; hour++) {
    const at = start + hour * HOUR
    w.setClock(at)
    w.log.length = 0
    const r = await sweepPhysicalReadiness(w.db, { budgetMs: 8_000 })
    if (hour === 0) perRun = r.checked
    for (const e of w.log) if (e.table === "products" && e.op === "select") {
      const c = e.filters.find((f) => f[0] === "eq" && f[1] === "creator_id")
      if (c) reached.add(String(c[2]))
    }
  }
  check("one run fits only part of the stores", perRun > 0 && perRun < 200, { perRun })
  check("every one of 200 stores is checked within three days of hourly runs", reached.size === 200, { reached: reached.size })
  check("a store whose products come after the first 1,000 rows is checked at all", [100, 150, 199].every((i) => reached.has(id(i))))
}

async function communityRoles() {
  console.log("\n4. Discord and Telegram stop inside the memberships run's time")
  const start = Date.UTC(2026, 11, 1, 0, 7)
  const grants: any[] = []
  /* 200 grants in, to be checked again, and 100 due to run, each Discord call taking 3 s. */
  for (let i = 0; i < 200; i++) grants.push({ id: id(i, "g"), mapping_id: id(1, "h"), creator_id: id(1), product_id: id(i, "b"), user_id: id(i, "e"), guild_id: "222222222222222222", role_id: "333333333333333333", discord_user_id: "444444444444444444", want: "in", status: "granted", attempts: 0, next_attempt_at: null, checked_at: null })
  for (let i = 0; i < 100; i++) grants.push({ id: id(500 + i, "g"), mapping_id: id(1, "h"), creator_id: id(1), product_id: id(i, "b"), user_id: id(i, "e"), guild_id: "222222222222222222", role_id: "333333333333333333", discord_user_id: "444444444444444444", want: "in", status: "pending", attempts: 0, next_attempt_at: new Date(start - 60_000).toISOString(), checked_at: new Date(start).toISOString() })
  const w = world({ discord_access_grants: grants, entitlements: [], memberships: [], discord_role_mappings: [], discord_servers: [] }, { stepMs: 30, start })
  let calls = 0
  const fetch = async () => {
    calls++
    w.setClock(w.now() + 3_000)
    return new Response(JSON.stringify({ message: "Server Error" }), { status: 500, headers: { "content-type": "application/json" } })
  }
  const env = { DISCORD_CLIENT_ID: "111111111111111111", DISCORD_CLIENT_SECRET: "client-secret", DISCORD_BOT_TOKEN: "bot-token" }
  const until = start + 12_000
  await runCommunityRoleCron({ db: w.db, fetch: fetch as never, env, now: () => w.now() }, { until } as never)
  const overrun = w.now() - until
  console.log(`  measured: ended ${Math.round((w.now() - start) / 1000)} s after the start for a ${(until - start) / 1000} s allowance, ${calls} Discord calls`)
  check("no check or call starts past the time it was given (one call of at most 8 s may finish)", overrun <= 8_000, { overrunMs: overrun })
  const route = readFileSync("app/api/cron/memberships/route.ts", "utf8")
  check("the memberships cron gives it a time within its 60 s", /runCommunityRoleCron\(realDeps\(admin\), \{ until: started \+ ROLES_UNTIL_MS \}\)/.test(route) && /const ROLES_UNTIL_MS = 43_000/.test(route))
}

async function payoutWeekly() {
  console.log("\n5. The weekly payout setup email reaches creators at the end of the id order too")
  const N = 5000
  const creators = Array.from({ length: N }, (_, i) => ({ id: id(i), user_id: id(i, "e"), stripe_account_id: null, charges_enabled: false, payouts_enabled: false, details_submitted: false, deleted_at: null }))
  const start = Date.UTC(2026, 11, 1, 15, 25)
  const w = world({ creators, notification_jobs: [], notification_events: [] }, { stepMs: 20, start })
  const reached = new Set<string>()
  let firstDay = 0
  for (let day = 0; day < 21; day++) {
    const at = start + day * DAY
    w.setClock(at)
    const before = w.tables.notification_events.length
    const log = console.log
    console.log = () => {}
    const r = await sweepPayoutReminders(w.db as never, { now: at, budgetMs: 8_000 }).finally(() => (console.log = log))
    if (day === 0) firstDay = r.emitted
    /* What the worker does with each: a PAYOUT_SETUP_WEEKLY job, sent, which counts as told for the week. */
    for (const e of w.tables.notification_events.slice(before)) {
      reached.add(String(e.creator_id))
      w.tables.notification_jobs.push({ creator_id: e.creator_id, type: "PAYOUT_SETUP_WEEKLY", state: "sent", created_at: new Date(at).toISOString() })
    }
  }
  check("one day's sweep fits only part of the creators", firstDay > 0 && firstDay < N / 7, { firstDay })
  check(`every one of ${N} creators without payouts is emailed within three weeks of daily sweeps`, reached.size === N, { reached: reached.size })
  check("the last creators by id are reached at all", [N - 1, N - 100, N - 400].every((i) => reached.has(id(i))))
}

async function main() {
  try {
    await reviewStores()
    await reviewBusyStore()
    await physicalStores()
    await communityRoles()
    await payoutWeekly()
  } finally {
    Date.now = realNow
  }
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}

main().catch((e) => {
  Date.now = realNow
  console.error(e)
  process.exit(1)
})
