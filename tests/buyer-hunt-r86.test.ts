/**
 * ROUND 86: WHAT BUYERS AND VISITORS GET, TWO BUGS THROUGH THE REAL CODE
 *
 *   EXPLORE   a search on storelib.com/explore put the words straight into
 *             PostgREST's `or` filter. A comma there separates two filters
 *             and a parenthesis opens a group, so "planner, notion" or
 *             "ebook (pdf)" made a filter PostgREST cannot read: the read
 *             failed and the page said the products did not load, then
 *             asked again, and failed again. The header's quick search and
 *             a website's own search already cleaned their words; Explore,
 *             where Enter in that search lands, did not.
 *   MOVE      a visitor (or the creator) moving a booking for a creator with
 *             Google Calendar connected was refused every time that
 *             overlapped the booking's own time: Storelib writes each
 *             confirmed booking into Google, and the busy times read back
 *             from Google included that event, so the booking stood in its
 *             own way. Moving a 10:00 call to 10:15 said "That time is no
 *             longer available", and those times were missing from the
 *             list on the signed change link.
 *
 *   node scripts/run-push-tests.mjs (in SUITES)
 */
process.env.COMMERCE_SECRETS_KEY ||= "test-only-key-for-buyer-hunt-r86"
process.env.GOOGLE_CALENDAR_CLIENT_ID ||= "r86-client"
process.env.GOOGLE_CALENDAR_CLIENT_SECRET ||= "r86-secret"
import { readFileSync } from "node:fs"
import { fakeDb } from "./_fake-db"
import { moveBooking, readBusy } from "@/lib/bookings/server"
import { exploreSearchFilter } from "@/lib/explore/search-filter"
import { sealSecret } from "@/lib/physical/secrets"
import type { Fetch } from "@/lib/google-calendar/api"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

/*
  PostgREST's logic tree, as strictly as PostgREST reads it: terms split on
  top level commas, each `column.operator.value`, and an unquoted value may
  not hold a comma or a parenthesis (those are the tree's own syntax). The
  journey's PostgREST stand-in is lenient here (a term it cannot read is
  true), so this is the reading the real one gives.
*/
const OPERATORS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "cs", "cd", "fts", "plfts", "phfts", "wfts"])
function parsesAsPostgrest(expr: string): { ok: boolean; why?: string } {
  const terms: string[] = []
  let cur = ""
  let quoted = false
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i]
    if (c === '"' && expr[i - 1] !== "\\") quoted = !quoted
    if (!quoted && c === ",") {
      terms.push(cur)
      cur = ""
      continue
    }
    cur += c
  }
  terms.push(cur)
  for (const t of terms) {
    const m = /^([a-z_][a-z0-9_]*)\.(not\.)?([a-z]+)\.(.*)$/s.exec(t)
    if (!m) return { ok: false, why: `not column.operator.value: ${JSON.stringify(t)}` }
    if (!OPERATORS.has(m[3])) return { ok: false, why: `unknown operator in ${JSON.stringify(t)}` }
    const value = m[4]
    if (!value.startsWith('"') && /[()]/.test(value)) return { ok: false, why: `a parenthesis in an unquoted value: ${JSON.stringify(t)}` }
  }
  return { ok: true }
}

/* What Explore's products read sends as its `or`, for a search, from the page as it is. */
async function exploreFilterFor(q: string): Promise<string | null> {
  const page = readFileSync("app/(storelib)/(marketing)/explore/page.tsx", "utf8")
  if (/exploreSearchFilter\(searchQuery\)/.test(page)) {
    return exploreSearchFilter(q)
  }
  const raw = /query\.or\(`([^`]*)`\)/.exec(page)?.[1]
  return raw ? raw.split("${searchQuery}").join(q) : null
}

async function main() {
  section("EXPLORE: what a visitor types is a search, never filter syntax")
  {
    const typed = ["planner, notion", "ebook (pdf)", "50% off", 'the "best" preset', "a,b,c)", "templates"]
    for (const q of typed) {
      const filter = await exploreFilterFor(q.toLowerCase())
      const read = filter ? parsesAsPostgrest(filter) : { ok: false, why: "no filter found" }
      check(`/explore?q=${q}: the products read is one PostgREST can read`, read.ok, { filter, why: read.why })
    }
    const plain = await exploreFilterFor("templates")
    check("an ordinary word is searched in the title and the description, as before", plain === "title.ilike.%templates%,description.ilike.%templates%", plain)
    const comma = (await exploreFilterFor("planner, notion")) ?? ""
    check("  the comma stands as a one character wildcard, so a title with it still matches", /title\.ilike\.%planner_ notion%/.test(comma), comma)
    const page = readFileSync("app/(storelib)/(marketing)/explore/page.tsx", "utf8")
    check("the words the page shows back are what the visitor typed (only the filter is cleaned)", /searchQuery=\{searchQuery\}/.test(page) && /exploreCommunities\(\{ q: searchQuery/.test(page))
  }

  section("MOVE: a booking's own Google event does not stand in its way")
  {
    const OWNER = "a0000000-0000-4000-8000-000000000001"
    const FORM = "b0000000-0000-4000-8000-000000000001"
    const BOOKING = "c0000000-0000-4000-8000-000000000001"
    const NOW = Date.parse("2030-06-01T00:00:00Z")
    /* Weekdays 09:00 to 17:00 in London, 30 minutes, a 10 minute buffer. In June London is UTC+1. */
    const form = { id: FORM, owner_id: OWNER, title: "Call", published: { title: "Call", consent_text: "OK", fields: [], booking: { timezone: "Europe/London", duration: 30, buffer: 10, weekly: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: "09:00", end: "17:00" })), notice_hours: 0, days_ahead: 365 } }, draft: null }
    const booking = (over: Record<string, unknown> = {}) => ({
      id: BOOKING,
      owner_id: OWNER,
      form_id: FORM,
      submission_id: "d0000000-0000-4000-8000-000000000001",
      starts_at: "2030-06-03T09:00:00.000Z",
      ends_at: "2030-06-03T09:30:00.000Z",
      hold_until: "2030-06-03T09:40:00.000Z",
      status: "confirmed",
      visitor_timezone: "Europe/London",
      created_at: "2030-05-01T00:00:00.000Z",
      decided_at: null,
      payment_status: "none",
      reschedule_count: 0,
      google_event_id: "evt-own",
      google_calendar_id: "primary",
      ...over,
    })
    const connection = { owner_id: OWNER, google_email: "creator@example.com", refresh_token_sealed: sealSecret("1//r"), access_token_sealed: sealSecret("ya29.live"), access_expires_at: "2999-01-01T00:00:00.000Z", busy_calendar_ids: ["primary"], write_calendar_id: "primary", status: "connected", last_error: null, updated_at: "" }
    /* Google answers with what is on the creator's calendar: the booking's own event, and a dentist at 14:00. */
    const google = (busy: { start: string; end: string }[]): Fetch =>
      (async (url: string | URL | Request) => {
        if (/freeBusy/.test(String(url))) return new Response(JSON.stringify({ calendars: { primary: { busy } } }), { status: 200, headers: { "Content-Type": "application/json" } })
        return new Response("{}", { status: 404 })
      }) as Fetch
    const calendar = [
      { start: "2030-06-03T09:00:00Z", end: "2030-06-03T09:30:00Z" },
      { start: "2030-06-03T13:00:00Z", end: "2030-06-03T14:00:00Z" },
    ]
    const world = (over: Record<string, unknown> = {}) => fakeDb({ native_forms: [form], form_bookings: [booking(over)], google_calendar_connections: [connection] })

    const db = world()
    const moved = await moveBooking(db as never, { ownerId: OWNER, bookingId: BOOKING, start: "2030-06-03T09:20:00.000Z", by: "visitor", nowMs: NOW, fetcher: google(calendar) })
    check("a visitor moves their 10:00 call to 10:20 (overlapping its own time): it moves", moved.ok === true, moved)
    check("  and the row says the new time", (db.tables.form_bookings[0] as { starts_at: string }).starts_at === "2030-06-03T09:20:00.000Z", db.tables.form_bookings[0])

    const dentist = await moveBooking(world() as never, { ownerId: OWNER, bookingId: BOOKING, start: "2030-06-03T13:10:00.000Z", by: "visitor", nowMs: NOW, fetcher: google(calendar) })
    check("a time the creator is busy in Google is still refused", dentist.ok === false && (dentist as { taken?: boolean }).taken === true, dentist)

    const read = await readBusy(world() as never, { ownerId: OWNER, formId: FORM, settings: form.published.booking, fromMs: Date.parse("2030-06-03T00:00:00Z"), toMs: Date.parse("2030-06-04T00:00:00Z"), excludeId: BOOKING, own: booking(), fetcher: google(calendar) })
    const blocks = (start: string) => read.busy.some((b) => b.start < Date.parse(start) + 40 * 60_000 && Date.parse(start) < b.end)
    check("the change link's list offers 10:10 and 10:20 (the booking's own time)", !blocks("2030-06-03T09:10:00Z") && !blocks("2030-06-03T09:20:00Z"), read.busy.map((b) => [new Date(b.start).toISOString(), new Date(b.end).toISOString()]))
    check("  and still holds the dentist, buffer and all", blocks("2030-06-03T12:30:00Z") && blocks("2030-06-03T13:30:00Z") && blocks("2030-06-03T14:00:00Z") && !blocks("2030-06-03T14:10:00Z"))

    const merged = [{ start: "2030-06-03T08:30:00Z", end: "2030-06-03T09:30:00Z" }]
    const before = await readBusy(world() as never, { ownerId: OWNER, formId: FORM, settings: form.published.booking, fromMs: Date.parse("2030-06-03T00:00:00Z"), toMs: Date.parse("2030-06-04T00:00:00Z"), excludeId: BOOKING, own: booking(), fetcher: google(merged) })
    check("an event of the creator's own right before it (Google gives one merged block) still blocks its part", before.busy.some((b) => b.start === Date.parse("2030-06-03T08:20:00Z") && b.end === Date.parse("2030-06-03T08:50:00Z")) && !before.busy.some((b) => b.end > Date.parse("2030-06-03T08:50:00Z")), before.busy.map((b) => [new Date(b.start).toISOString(), new Date(b.end).toISOString()]))

    const pending = await moveBooking(world({ status: "pending", google_event_id: null }) as never, { ownerId: OWNER, bookingId: BOOKING, start: "2030-06-03T09:20:00.000Z", by: "visitor", nowMs: NOW, fetcher: google(calendar) })
    check("a booking with no Google event of its own (pending) leaves Google's busy time as it is", pending.ok === false, pending)

    const newBooking = await readBusy(world() as never, { ownerId: OWNER, formId: FORM, settings: form.published.booking, fromMs: Date.parse("2030-06-03T00:00:00Z"), toMs: Date.parse("2030-06-04T00:00:00Z"), fetcher: google(calendar) })
    check("a new booking's times (no booking being moved) still see every Google busy time", newBooking.busy.filter((b) => b.start === Date.parse("2030-06-03T08:50:00Z")).length >= 1, newBooking.busy.length)

    const routes = ["app/api/bookings/manage/[token]/route.ts", "app/api/bookings/[id]/slots/route.ts"].map((p) => readFileSync(p, "utf8"))
    check("the change link's list and the creator's move list pass the booking whose own event it is", routes.every((r) => /excludeId: booking\.id, own: booking/.test(r)))
  }

  console.log(`\nbuyer-hunt-r86: ${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
