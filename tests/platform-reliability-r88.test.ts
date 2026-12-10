/**
 * ===========================================================================
 *  ROUND 88: PLATFORM RELIABILITY, PINNED
 * ===========================================================================
 * 1. THE MEMBERSHIPS JOB, ONCE THERE ARE MEMBERS. /api/cron/memberships runs
 *    every fifteen minutes with 45 s of budget in a 60 s function. Its first
 *    step called notice() for every membership renewing within its reminder
 *    window, every run, whether or not that member had been told: about a
 *    dozen reads each (the creator's name, brand, saved words, language) and
 *    an outbox write the key then threw away, with no look at the clock. A
 *    member renewing in three days was "reminded" about 290 times, and with
 *    a few hundred members in the window the step alone outlasted the
 *    function: the half started checkouts, the past grace removals and the
 *    creators' update emails after it never ran. Now the keys already
 *    recorded are read in one go and skipped, the soonest renewal goes
 *    first, and the step stops at a third of the budget.
 *
 * 2. A ZIP SAVED WITHOUT ONE OF ITS FILES. lib/bundles.ts skipped a file
 *    that storage would not sign or answered with an error (a 503, a 429),
 *    then saved the ZIP under the hash of ALL the files: every later buyer
 *    of a six file product got the ZIP with a file missing, until the
 *    creator changed the files. Now such a ZIP is not saved: this download
 *    gets the files one by one, and the next builds the ZIP again.
 *
 * 3. COURSE REMINDERS THAT STOPPED FOR GOOD. lib/courses/emails.ts read the
 *    100 learners quiet the longest (last_activity_at, oldest first) and only
 *    then kept those due a reminder. A learner reminded once who never came
 *    back is never due again, and stays at the front of that list for ever:
 *    once a hundred of them existed across Storelib, every hourly run read
 *    the same hundred, found nobody due, and no learner anywhere was
 *    reminded again. Now the ones reminded within the week are left out by
 *    the query, the latest quiet spells come first, and further pages are
 *    read until a batch is found.
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"
import { createAdminClient } from "../lib/supabase/admin"
import { runMembershipJobs } from "../lib/memberships/reminders"
import { ensureProductBundle } from "../lib/bundles"
import { fakeDb } from "./_fake-db"
import { runCourseEmails } from "../lib/courses/emails"
import { randomUUID } from "node:crypto"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label); console.log(`  FAIL  ${label}${detail !== undefined ? ` ${JSON.stringify(detail)?.slice(0, 600)}` : ""}`) }
}

const DAY = 86_400_000

async function memberships() {
  console.log("\n1. The memberships job with members renewing soon")
  const j = await Journey.start()
  const creatorUser = await j.signUp("seller@example.com", { name: "Seller" })
  const creatorId = j.db.insert("creators", { user_id: creatorUser.id, slug: "seller" }, {})[0].id
  const N = 80
  const now = Date.now()
  for (let i = 0; i < N; i++) {
    j.db.insert("memberships", {
      stripe_subscription_id: `sub_r88_${i}`,
      creator_id: creatorId,
      buyer_email: `m${i}@example.com`,
      title: "Studio club",
      billing_interval: "month",
      amount_cents: 900,
      currency: "usd",
      status: "active",
      cancel_at_period_end: false,
      /* All within the three day reminder window of a monthly membership; the last ones soonest. */
      current_period_end: new Date(now + 2 * DAY - i * 60_000).toISOString(),
      created_at: new Date(now - 40 * DAY).toISOString(),
    }, {})
  }

  /* Every database request counted, each answered a little later, as a real network does. */
  let requests = 0
  const handle = j.db.handle.bind(j.db)
  j.db.handle = async (req: Request) => {
    requests++
    await new Promise((r) => setTimeout(r, 3))
    return handle(req)
  }

  const first = await runMembershipJobs(createAdminClient() as never, { budgetMs: 60_000 })
  const told = j.rows("notification_events").filter((e: any) => e.name === "membership.renewal_upcoming")
  check("the first run tells every member renewing soon, once each", first.reminders === N && told.length === N, { reminders: first.reminders, events: told.length })

  requests = 0
  const t0 = Date.now()
  const second = await runMembershipJobs(createAdminClient() as never, { budgetMs: 60_000 })
  const secondMs = Date.now() - t0
  const secondRequests = requests
  console.log(`  measured: a run with all ${N} told made ${secondRequests} database requests in ${secondMs} ms`)
  check("a run fifteen minutes later reminds nobody again", second.reminders === 0, second.reminders)
  check("  and does not read each member's store again to find that out (requests not growing with members)", secondRequests < 40, { requests: secondRequests, members: N, ms: secondMs })
  check("  the outbox still holds one reminder each", j.rows("notification_events").filter((e: any) => e.name === "membership.renewal_upcoming").length === N)

  /* New members in the window, and a run with little budget: the step gives way to the rest of the job. */
  for (let i = 0; i < N; i++) {
    j.db.insert("memberships", {
      stripe_subscription_id: `sub_r88_new_${i}`,
      creator_id: creatorId,
      buyer_email: `n${i}@example.com`,
      title: "Studio club",
      billing_interval: "month",
      amount_cents: 900,
      currency: "usd",
      status: "active",
      cancel_at_period_end: false,
      current_period_end: new Date(now + DAY + i * 60_000).toISOString(),
      created_at: new Date(now - 40 * DAY).toISOString(),
    }, {})
  }
  const budgetMs = 1_500
  const t1 = Date.now()
  const third = await runMembershipJobs(createAdminClient() as never, { budgetMs })
  const thirdMs = Date.now() - t1
  console.log(`  measured: ${N} new in the window, budget ${budgetMs} ms: run took ${thirdMs} ms, told ${third.reminders}`)
  check("the reminders stop for the clock: a short budget is not outlasted", thirdMs < budgetMs + 1_000, { ms: thirdMs, budgetMs, reminders: third.reminders })
  check("  having told some, the soonest renewals first", third.reminders > 0 && third.reminders < N, third.reminders)
  const toldNew = new Set(j.rows("notification_events").filter((e: any) => e.name === "membership.renewal_upcoming" && String(e.event_key).includes(":renewal:")).map((e: any) => e.entity_id))
  const newRows = j.rows("memberships").filter((r: any) => String(r.stripe_subscription_id).startsWith("sub_r88_new_")).sort((a: any, b: any) => String(a.current_period_end).localeCompare(String(b.current_period_end)))
  const firstUntold = newRows.findIndex((r: any) => !toldNew.has(r.id))
  check("  in order: none told after one left waiting", firstUntold === -1 || newRows.slice(firstUntold).every((r: any) => !toldNew.has(r.id)), { firstUntold, told: newRows.filter((r: any) => toldNew.has(r.id)).length })
  await runMembershipJobs(createAdminClient() as never, { budgetMs: 60_000 })
  check("  and the next run tells the rest, still once each", j.rows("notification_events").filter((e: any) => e.name === "membership.renewal_upcoming").length === 2 * N)

  j.db.handle = handle
}

const PRODUCT = "11111111-1111-4111-8111-111111111111"
const CREATOR = "22222222-2222-4222-8222-222222222222"

function bundleWorld(files: Array<{ id: string; name: string; body: string }>, bad: { status?: Record<string, number>; unsigned?: string[] }) {
  const db = fakeDb({
    digital_assets: files.map((f, i) => ({ id: f.id, product_id: PRODUCT, file_path: `${CREATOR}/${f.id}`, file_name: f.name, file_size: f.body.length, storage_bucket: null, upload_status: "completed", scan_status: "clean", created_at: new Date(2026, 8, 1, 0, i).toISOString() })),
    product_bundles: [],
  })
  const uploads: string[] = []
  const admin = {
    ...db,
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => (bad.unsigned ?? []).some((id) => path.endsWith(`/${id}`)) ? { data: null, error: { message: "Gateway Timeout" } } : { data: { signedUrl: `https://files.test/${path}` }, error: null },
        upload: async (path: string) => (uploads.push(path), { data: { path }, error: null }),
      }),
    },
  }
  globalThis.fetch = (async (url: string) => {
    const f = files.find((x) => url.endsWith(`/${x.id}`))
    const status = f ? bad.status?.[f.id] : 404
    if (!f || status) return new Response("busy", { status: status ?? 404 })
    return new Response(f.body, { status: 200 })
  }) as typeof fetch
  return { db, admin: admin as never, uploads }
}

async function bundles() {
  console.log("\n2. A ZIP is saved only with every file in it")
  const files = Array.from({ length: 6 }, (_, i) => ({ id: `z${i}`, name: `lesson-${i + 1}.pdf`, body: `pdf ${i} `.repeat(20) }))
  const realFetch = globalThis.fetch
  {
    const w = bundleWorld(files, { status: { z3: 503 } })
    const result = await ensureProductBundle(w.admin, PRODUCT, "Course", CREATOR)
    check("storage answering 503 for one file: no ZIP for this download", result === null, result)
    check("  nothing uploaded and nothing recorded for the next buyer", w.uploads.length === 0 && w.db.tables.product_bundles.length === 0, { uploads: w.uploads, rows: w.db.tables.product_bundles.length })
  }
  {
    const w = bundleWorld(files, { unsigned: ["z5"] })
    const result = await ensureProductBundle(w.admin, PRODUCT, "Course", CREATOR)
    check("one file storage would not sign: no ZIP saved either", result === null && w.uploads.length === 0 && w.db.tables.product_bundles.length === 0, { result, uploads: w.uploads })
  }
  {
    const w = bundleWorld(files, {})
    const result = await ensureProductBundle(w.admin, PRODUCT, "Course", CREATOR)
    check("every file read: the ZIP is made and recorded with all six", !!result && w.db.tables.product_bundles.length === 1 && w.db.tables.product_bundles[0].file_count === 6, w.db.tables.product_bundles)
  }
  globalThis.fetch = realFetch
}

async function courses() {
  console.log("\n3. Course reminders with learners who never came back")
  const j = await Journey.start()
  const now = Date.now()
  const row = (over: Record<string, unknown>) => ({
    buyer_id: randomUUID(),
    course_id: randomUUID(),
    product_id: randomUUID(),
    percent: 40,
    completed_lessons: 2,
    total_lessons: 5,
    emails_off: false,
    completed_at: null,
    completion_emailed_at: null,
    nudges_sent: 0,
    last_nudge_at: null,
    started_at: new Date(now - 90 * DAY).toISOString(),
    ...over,
  })
  /* Reminded once, a few weeks ago, and never back: not due again until they return. */
  for (let i = 0; i < 150; i++) j.db.rows("course_enrollments").push({ id: randomUUID(), ...row({ last_activity_at: new Date(now - 40 * DAY - i * 60_000).toISOString(), last_nudge_at: new Date(now - 36 * DAY).toISOString(), nudges_sent: 1 }) })
  /* Quiet for four days now, never reminded: due. */
  const fresh = Array.from({ length: 3 }, (_, i) => ({ id: randomUUID(), ...row({ last_activity_at: new Date(now - 4 * DAY - i * 60_000).toISOString() }) }))
  for (const r of fresh) j.db.rows("course_enrollments").push(r)
  /* Reminded two days ago in this quiet spell: not due. Reminded ten days ago, back since, quiet again for five: due. */
  j.db.rows("course_enrollments").push({ id: randomUUID(), ...row({ last_activity_at: new Date(now - 5 * DAY).toISOString(), last_nudge_at: new Date(now - 2 * DAY).toISOString(), nudges_sent: 1 }) })
  const back = { id: randomUUID(), ...row({ last_activity_at: new Date(now - 5 * DAY).toISOString(), last_nudge_at: new Date(now - 10 * DAY).toISOString(), nudges_sent: 1 }) }
  j.db.rows("course_enrollments").push(back)
  const summary = await runCourseEmails(createAdminClient() as never, Date.now() + 20_000, new Date(now))
  const tried = summary.reminders + summary.skipped + summary.failed
  console.log(`  measured: 150 reminded and gone, 4 due, 1 reminded this week: ${tried} taken up (${JSON.stringify(summary)})`)
  /* Their products are not in this database, so each is taken up and then skipped: what counts is that each is reached. */
  check("the four learners due are reached, behind 150 reminded ones, and nobody else", summary.available && tried === 4, summary)
}

async function main() {
  await courses()
  await bundles()
  await memberships()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) { for (const f of failures) console.log(`  - ${f}`); process.exit(1) }
  process.exit(0)
}
main()
