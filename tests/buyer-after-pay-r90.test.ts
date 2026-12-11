/**
 * ===========================================================================
 *  ROUND 90: WHAT BUYERS AND MEMBERS USE AFTER PAYING, PINNED
 * ===========================================================================
 * 1. An event's calendar file past its rule. An event for one tier (or a
 *    product's buyers, or a level) shows the rest of the community a teaser
 *    and no calendar link, but /api/community/<id>/events/<id>/ics only
 *    asked about tickets (eventDetailsOpen), so any member could read the
 *    whole description, door codes included, out of the .ics. It now asks
 *    the event's own rule first, as the page and the replay do.
 *
 * 2. A cancelled booking brought back by a payment. A booking that waits
 *    for payment can be cancelled by the creator (from Bookings) or by the
 *    visitor (from the link in their email) while a checkout for it is
 *    still open. Paying that checkout ran the "late" path, meant for a hold
 *    that ran out: the booking was confirmed again and the visitor emailed
 *    a confirmation, though the creator had called it off. Only a hold that
 *    ran out comes back now; a booking a person cancelled keeps the payment
 *    for review ("Refund it or book another time").
 *
 * 3. Receipt words under 4.5 to 1. "Order 1BE1AC18 · September 27, 2026",
 *    "Checking with the bank" and "Questions about this order?" with the
 *    refund lines sit on the receipt's #f5f6f8 page in #6b7280: 4.47 to 1
 *    (scripts/check-receipt.mjs SWEEP_CASES=paid,refunded,guest: 15 of 15
 *    screens failed contrast before, 0 after). They are the header's own
 *    #4b5563 now (6.99). The review card's "0 / 2000" counter was 12px
 *    #9ca3af on white, 2.54 to 1; it is #6b7280 (4.83).
 *
 * 4. A course question limit counted across every course. The route says
 *    "five a day per course" but counted every question the buyer sent to
 *    any creator, so five questions in one course left them unable to write
 *    in any other. It is counted per course now.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { eventDetailsOpen } from "@/lib/communities/server/events"
import type { Viewer } from "@/lib/communities/server/context"
import type { EventRow } from "@/lib/communities/types"

process.env.COMMERCE_SECRETS_KEY = process.env.COMMERCE_SECRETS_KEY || "test-only-key-for-booking-payments"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    out(`  ok    ${label}`)
  } else {
    failed++
    failures.push(label)
    out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`)
  }
}
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")

const GOLD = "00000000-0000-4000-b000-000000000071"
const viewer = (over: Partial<Viewer> = {}): Viewer =>
  ({ userId: "00000000-0000-4000-b000-000000000020", member: null, role: "member", active: true, status: "active", tierId: null, ownedProductIds: [], level: 1, points: 0, isOwner: false, isCreatorAccount: false, banned: false, mutedUntil: null, ...over }) as Viewer
const freeEvent = (access: unknown) =>
  ({ id: "00000000-0000-4000-b000-000000000041", community_id: "c", title: "Gold studio night", description: "<p>The door code is 4417.</p>", starts_at: "2026-12-20T18:00:00Z", ends_at: null, access, status: "scheduled", price_cents: null, currency: null }) as unknown as EventRow

async function icsFollowsTheRule() {
  out("\n1. an event's calendar file follows the event's own rule")
  /* A free event touches no table; a db that throws proves nothing is read. */
  const db = { from() { throw new Error("no read expected") } } as never
  const gold = freeEvent({ tierIds: [GOLD] })
  check("a member outside the tier is refused the details (and so the .ics)", (await eventDetailsOpen(db, gold, viewer())) === false)
  check("a member of the tier has them", (await eventDetailsOpen(db, gold, viewer({ tierId: GOLD }))) === true)
  check("staff have them", (await eventDetailsOpen(db, gold, viewer({ role: "admin" }))) === true)
  check("an event open to every member is open as before", (await eventDetailsOpen(db, freeEvent({}), viewer())) === true)
  check("a level event, below the level: refused", (await eventDetailsOpen(db, freeEvent({ minLevel: 3 }), viewer({ level: 2 }))) === false)
  const route = read("app/api/community/[communityId]/events/[eventId]/ics/route.ts")
  check("the .ics route asks eventDetailsOpen", /if \(!\(await eventDetailsOpen\(db, event, gate\.viewer\)\)\)/.test(route))
}

type Row = Record<string, unknown>
function bookingsDb(rows: Row[], stale?: Row) {
  let firstRead = true
  return {
    from(table: string) {
      if (table !== "form_bookings") throw new Error(table)
      let patch: Row | null = null
      const filters: ((r: Row) => boolean)[] = []
      let single = false
      const run = () => {
        /* stale: what the first read saw, before a cancel landed between that read and the update. */
        if (stale && firstRead && !patch && single) {
          firstRead = false
          return { data: { ...stale }, error: null }
        }
        const hit = rows.filter((r) => filters.every((f) => f(r)))
        if (patch) for (const r of hit) Object.assign(r, patch)
        return { data: single ? (hit[0] ? { ...hit[0] } : null) : hit.map((r) => ({ ...r })), error: null }
      }
      const q: Record<string, unknown> = {
        select: () => q,
        update: (v: Row) => ((patch = v), q),
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
        neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
        in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
        is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
        maybeSingle: () => ((single = true), q),
        then: (resolve: (v: unknown) => void) => resolve(run()),
      }
      return q
    },
  }
}

async function cancelledStaysCancelled() {
  out("\n2. a booking a person cancelled is not confirmed again by a late payment")
  const { applyBookingPayment, BOOKING_METADATA_KEY, BOOKING_AMOUNT_KEY } = await import("@/lib/forms/booking-payment")
  const PRODUCT = "aaaaaaaa-0000-4000-8000-0000000000a1"
  const BOOKING = "bbbbbbbb-0000-4000-8000-0000000000b1"
  const row = (over: Row): Row => ({
    id: BOOKING, owner_id: "owner", form_id: "form", submission_id: "sub", status: "cancelled", payment_status: "unpaid", payment_product_id: PRODUCT,
    payment_due_at: "2026-06-01T10:30:00Z", payment_amount_cents: 4500, payment_currency: "eur", payment_intent_id: null, created_at: "2026-06-01T10:00:00Z", cancelled_by: null, ...over,
  })
  const pi = { id: "pi_1", status: "succeeded", amount: 4500, amount_received: 4500, currency: "eur", metadata: { product_id: PRODUCT, [BOOKING_METADATA_KEY]: BOOKING, [BOOKING_AMOUNT_KEY]: "4500" } }

  for (const by of ["owner", "visitor"]) {
    const rows = [row({ cancelled_by: by })]
    let emails = 0
    const verdict = await applyBookingPayment(bookingsDb(rows) as never, pi, async () => void emails++)
    check(`cancelled by the ${by}: the payment is held for review, not a confirmation`, verdict.kind === "review", verdict)
    check(`cancelled by the ${by}: the booking stays cancelled and nobody is emailed`, rows[0].status === "cancelled" && rows[0].payment_status === "review" && emails === 0, { status: rows[0].status, payment: rows[0].payment_status, emails })
  }
  /* The race: the webhook read the booking as a hold that ran out, then the creator's cancel landed before its update. */
  const raced = [row({ cancelled_by: "owner" })]
  let racedEmails = 0
  await applyBookingPayment(bookingsDb(raced, row({ cancelled_by: null })) as never, pi, async () => void racedEmails++)
  check("a cancel that lands between the read and the update: the update itself refuses it", raced[0].status === "cancelled" && raced[0].payment_status === "review" && racedEmails === 0, { status: raced[0].status, payment: raced[0].payment_status, emails: racedEmails })

  const expired = [row({ cancelled_by: null, payment_note: "The hold ran out before payment." })]
  let emails = 0
  const verdict = await applyBookingPayment(bookingsDb(expired) as never, pi, async () => void emails++)
  check("a hold that ran out, with its time still free, is still confirmed by the payment", verdict.kind === "confirm" && expired[0].status === "confirmed" && emails === 1, { verdict, status: expired[0].status, emails })
}

function receiptContrast() {
  out("\n3. the receipt's words on its grey page read at 4.5 to 1")
  const view = read("app/(storelib)/receipt/[token]/receipt-view.tsx")
  check("the order line is #4b5563", /<p className="mt-1\.5 text-\[14px\] text-\[#4b5563\]">\s*<Slot sentence=\{ct\("Order \{number\}/.test(view))
  check("Checking with the bank is #4b5563", /text-\[13px\] text-\[#4b5563\]" aria-live="polite"/.test(view))
  check("the help lines (Questions about this order?, refunds) are #4b5563", /data-receipt-help=""[^>]*text-\[#4b5563\]/.test(view))
  const review = read("components/reviews/review-form.tsx")
  check("the review counter is #6b7280 on white", /justify-between gap-3 text-\[12px\] tabular-nums text-\[#6b7280\]/.test(review))
}

function contactPerCourse() {
  out("\n4. five questions a day per course, not per buyer")
  const route = read("app/api/courses/contact/route.ts")
  check("the day's count names the course", /\.contains\("metadata", \{ user_id: userId, product_id: product\.id \}\)/.test(route))
  check("and the row written carries it", /metadata: \{ user_id: userId,[^}]*product_id: product\.id/.test(route))
}

function emailChangeRetry() {
  out("\n5. a failed email change can be tried again with the same codes")
  const route = read("app/api/auth/verify-email-change/route.ts")
  const fail = route.indexOf("if (updateError) {")
  const failBody = route.slice(fail, route.indexOf("\n    }\n", fail))
  check("when Supabase refuses the change, the pending code is put back (verified false), so Try again finds it", /from\("email_change_codes"\)\.update\(\{ verified: false \}\)\.eq\("id", pending\.id\)/.test(failBody), failBody.slice(0, 200))
}

async function moveToSameTime() {
  out("\n6. moving a booking to the time it already has is not a move")
  const { moveBooking } = await import("@/lib/bookings/server")
  const START = "2030-06-03T08:00:00.000Z"
  const booking = { id: "c0000000-0000-4000-8000-000000000001", owner_id: "owner", form_id: "form", submission_id: "sub", starts_at: START, ends_at: "2030-06-03T08:30:00.000Z", hold_until: "2030-06-03T08:40:00.000Z", status: "confirmed", visitor_timezone: null, created_at: START, decided_at: null, reschedule_count: 1 }
  const writes: unknown[] = []
  const db = {
    from(table: string) {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        in: () => q,
        update: (v: unknown) => (writes.push(v), q),
        maybeSingle: () => Promise.resolve({ data: table === "form_bookings" ? { ...booking } : null, error: null }),
      }
      return q
    },
  }
  const r = await moveBooking(db as never, { ownerId: "owner", bookingId: booking.id, start: START, by: "visitor", nowMs: Date.parse("2030-06-01T00:00:00Z") })
  check("the server says it is already the booking's time, and writes nothing", r.ok === false && /already/.test((r as { error: string }).error) && writes.length === 0, r)
  const page = read("app/(storelib)/booking/[token]/manage-booking.tsx")
  check("after a move the picked time and day are cleared, so Change time opens fresh", /setMode\("view"\)\s*\n\s*setPicked\(null\)\s*\n\s*setDay\(null\)/.test(page))
}

async function main() {
  await icsFollowsTheRule()
  await cancelledStaysCancelled()
  receiptContrast()
  contactPerCourse()
  emailChangeRetry()
  await moveToSameTime()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
