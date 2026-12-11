/**
 * ===========================================================================
 *  ROUND 91: THE CREATOR SIDE OF COMMUNITIES, COURSES AND EVENTS, PINNED
 * ===========================================================================
 * 1. A lesson's notes typed just before the lesson is closed, or another is
 *    opened, were dropped with the panel's timer. Driven in Chromium by
 *    scripts/check-course-notes-r91.mjs; the source shape is pinned here.
 *
 * 2. Saving an event without touching its time told everybody going that it
 *    had moved. The start the editor sends ("...T17:00:00.000Z") was compared
 *    as text with the one the database answers ("...T17:00:00+00:00"), which
 *    never match, so a fixed typo in the title pushed "Event moved" to every
 *    member going and cleared the reminders already sent.
 *
 * 3. Complimentary access went round the rank rule. Members > Give access
 *    and End access asked only manage_members, which every admin has: an
 *    admin could give another admin (or a moderator with People switched
 *    on, an admin) complimentary access and then end it, which expires them
 *    out of the community, though nobody may act on an equal or above.
 *
 * 4. A module bought on its own closed again when the creator took its price
 *    off. Its lessons were opened only while the module still had a price
 *    (the player's openModulesFor and the lesson's own check), so a creator
 *    who stopped selling a module alone locked everyone who had paid for it.
 *
 * 5. A new place or meeting link for an event was told to nobody. The
 *    "Event updated" message exists end to end (notify.ts, fanout_event.ts)
 *    but the editor's save never queued it, so the people going kept the old
 *    address or link from their reminder until the day.
 *
 * 6. Reconnecting Google Calendar as a different Google account kept the
 *    first account's calendars: its busy calendars kept blocking bookings
 *    (or were never read again) and new bookings were written to a calendar
 *    the new account may not have. With no refresh token in the new answer,
 *    the first account's refresh token was even kept under the new address.
 *
 * 7. Cancelling an event that was already cancelled (a second press, a second
 *    tab) told everybody going a second time.
 */
import { readFileSync } from "node:fs"
import { fakeDb } from "./_fake-db"
import { stripComments } from "./_source"
import { checkEvent, type EventInput } from "@/components/community/creator/logic"
import { grantComplimentary, revokeComplimentary, setEventCancelled, updateEvent } from "@/lib/communities/server/creator"
import { saveTokens } from "@/lib/google-calendar/server"
import { openSecret, sealSecret } from "@/lib/physical/secrets"
import { openModulesFor } from "@/lib/communities/server/module-sales"
import type { CommunityRow } from "@/lib/communities/types"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`)
  }
}
const code = (p: string) => stripComments(readFileSync(p, "utf8"))

const UID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const CID = "6f1c2b9e-1d4f-4c55-9a0b-3f1e2d4c5b6a"
const EID = "2a1b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"
const OWNER = UID(1)
const community = { id: CID, slug: "makers", name: "Makers", status: "published", access: "free", creator_id: UID(90) } as unknown as CommunityRow

function eventInput(extra: Record<string, unknown> = {}): EventInput {
  const checked = checkEvent({ title: "Darkroom night", description: "", kind: "online", startDate: "2027-03-10", startTime: "19:00", endTime: "21:00", timezone: "Europe/Bucharest", ...extra })
  if (!checked.ok) throw new Error("event input")
  return checked.value
}

function eventDb() {
  return fakeDb({
    communities: [{ id: CID, name: "Makers", slug: "makers", creator_id: UID(90) }],
    community_events: [
      {
        id: EID,
        community_id: CID,
        title: "Darkrom night",
        /* As PostgREST answers a timestamptz: the same instant as 19:00 in Bucharest, written its own way. */
        starts_at: "2027-03-10T17:00:00+00:00",
        ends_at: "2027-03-10T19:00:00+00:00",
        timezone: "Europe/Bucharest",
        status: "scheduled",
        kind: "online",
        capacity: null,
        going_count: 2,
        access: {},
        description: null,
        cover_url: null,
        location: null,
        meeting_url: null,
        livestream_url: null,
        replay_video_id: null,
        reminder_24h_at: "2027-03-09T17:05:00+00:00",
        reminder_1h_at: null,
      },
    ],
    community_event_rsvps: [{ event_id: EID, user_id: UID(20), status: "going" }],
    community_jobs: [],
    community_audit_log: [],
  })
}

async function main() {
  console.log("\n1. lesson notes kept when the panel closes")
  const editor = code("app/(storelib)/app/products/new/course-editor.tsx")
  check("the panel's cleanup sends the notes waiting, not only clears their timer", /pendingNotes\.current\s*=\s*null[\s\S]{0,40}send\?\.\(\)/.test(editor) && /pendingNotes\.current = send/.test(editor))

  console.log("\n2. an event saved at the same time is not moved")
  {
    const db = eventDb()
    const done = await updateEvent(db as never, { community, creatorId: UID(90), eventId: EID, actorId: OWNER, input: eventInput() })
    check("the save goes through", done.ok, done)
    const jobs = db.tables.community_jobs as { kind: string; payload: { change?: string } }[]
    check("nobody going is told it moved", !jobs.some((j) => j.payload?.change === "moved"), jobs)
    const row = (db.tables.community_events as Record<string, unknown>[])[0]
    check("the reminder already sent stays sent", row.reminder_24h_at === "2027-03-09T17:05:00+00:00", row.reminder_24h_at)
    check("the title is saved", row.title === "Darkroom night", row.title)
    const audit = (db.tables.community_audit_log as { action: string; detail?: { moved?: boolean } }[]).find((a) => a.action === "event.updated")
    check("the audit says it did not move", audit?.detail?.moved === false, audit)
  }
  {
    const db = eventDb()
    const done = await updateEvent(db as never, { community, creatorId: UID(90), eventId: EID, actorId: OWNER, input: eventInput({ startTime: "20:00", endTime: "22:00" }) })
    check("a real move saves", done.ok, done)
    const jobs = db.tables.community_jobs as { kind: string; payload: { change?: string } }[]
    check("a real move is told to the people going", jobs.some((j) => j.kind === "fanout_event" && j.payload?.change === "moved"), jobs)
    const row = (db.tables.community_events as Record<string, unknown>[])[0]
    check("and its reminders are due again", row.reminder_24h_at === null, row.reminder_24h_at)
  }

  console.log("\n5. a new place or link is told to the people going")
  {
    const db = eventDb()
    await updateEvent(db as never, { community, creatorId: UID(90), eventId: EID, actorId: OWNER, input: eventInput({ meetingUrl: "https://meet.example.com/new-room" }) })
    const jobs = db.tables.community_jobs as { kind: string; payload: { change?: string; stamp?: string } }[]
    check("a new meeting link queues Event updated", jobs.some((j) => j.kind === "fanout_event" && j.payload?.change === "updated"), jobs)
    check("and not Event moved", !jobs.some((j) => j.payload?.change === "moved"))
    const again = await updateEvent(db as never, { community, creatorId: UID(90), eventId: EID, actorId: OWNER, input: eventInput({ meetingUrl: "https://meet.example.com/new-room" }) })
    const updates = (db.tables.community_jobs as { payload: { change?: string } }[]).filter((j) => j.payload?.change === "updated")
    check("saving it again tells nobody twice", again.ok && updates.length === 1, updates.length)
    const quiet = eventDb()
    await updateEvent(quiet as never, { community, creatorId: UID(90), eventId: EID, actorId: OWNER, input: eventInput({ description: "Bring negatives." }) })
    check("a new description alone is not news", !(quiet.tables.community_jobs as { payload: { change?: string } }[]).some((j) => j.payload?.change), quiet.tables.community_jobs)
    const placed = eventDb()
    await updateEvent(placed as never, { community, creatorId: UID(90), eventId: EID, actorId: OWNER, input: eventInput({ kind: "in_person", location: "Studio 4, Strada Lipscani 12" }) })
    check("a new address queues Event updated", (placed.tables.community_jobs as { payload: { change?: string } }[]).some((j) => j.payload?.change === "updated"))
  }

  console.log("\n6. Google Calendar reconnected as another account")
  {
    process.env.COMMERCE_SECRETS_KEY = process.env.COMMERCE_SECRETS_KEY || "test-only-key-for-r91"
    const row = () => ({ owner_id: OWNER, google_email: "studio@example.com", refresh_token_sealed: sealSecret("1//studio"), access_token_sealed: sealSecret("ya29.studio"), access_expires_at: "2999-01-01T00:00:00.000Z", busy_calendar_ids: ["studio@example.com", "team-cal@group.calendar.google.com"], write_calendar_id: "team-cal@group.calendar.google.com", status: "connected", last_error: null, updated_at: "" })
    const tokens = (email: string, refresh: string | null) => ({ accessToken: "ya29.new", expiresAt: Date.UTC(2999, 0, 1), refreshToken: refresh, scope: "openid email https://www.googleapis.com/auth/calendar", email })
    const other = fakeDb({ google_calendar_connections: [row()] })
    const saved = await saveTokens(other as never, OWNER, tokens("me@personal.example", "1//personal"))
    const r = (other.tables.google_calendar_connections as Record<string, unknown>[])[0]
    check("another account starts from its own primary calendar", saved.ok && JSON.stringify(r.busy_calendar_ids) === '["primary"]' && r.write_calendar_id === "primary", r)
    const noRefresh = fakeDb({ google_calendar_connections: [row()] })
    const kept = await saveTokens(noRefresh as never, OWNER, tokens("me@personal.example", null))
    const r2 = (noRefresh.tables.google_calendar_connections as Record<string, unknown>[])[0]
    check("another account without a refresh token never keeps the first account's", !kept.ok && openSecret(r2.refresh_token_sealed as string) === "1//studio" && r2.google_email === "studio@example.com", { kept, email: r2.google_email })
    const same = fakeDb({ google_calendar_connections: [row()] })
    const again = await saveTokens(same as never, OWNER, tokens("Studio@Example.com", null))
    const r3 = (same.tables.google_calendar_connections as Record<string, unknown>[])[0]
    check("the same account reconnecting keeps its calendars and refresh token", again.ok && r3.write_calendar_id === "team-cal@group.calendar.google.com" && (r3.busy_calendar_ids as string[]).length === 2 && openSecret(r3.refresh_token_sealed as string) === "1//studio", r3)
  }

  console.log("\n7. an event cancelled twice is told once")
  {
    const db = eventDb()
    const first = await setEventCancelled(db as never, { communityId: CID, eventId: EID, actorId: OWNER, cancelled: true })
    const second = await setEventCancelled(db as never, { communityId: CID, eventId: EID, actorId: OWNER, cancelled: true })
    const told = (db.tables.community_jobs as { payload: { change?: string } }[]).filter((j) => j.payload?.change === "cancelled")
    check("both presses answer ok", first.ok && second.ok)
    check("the people going hear it once", told.length === 1, told.length)
    const audits = (db.tables.community_audit_log as { action: string }[]).filter((a) => a.action === "event.cancelled")
    check("and the log says it once", audits.length === 1, audits.length)
    /* A notice's key carries its millisecond (notify.ts notifyEventChanged), so the test waits as a person would between presses. */
    await new Promise((r) => setTimeout(r, 5))
    const back = await setEventCancelled(db as never, { communityId: CID, eventId: EID, actorId: OWNER, cancelled: false })
    await new Promise((r) => setTimeout(r, 5))
    const again = await setEventCancelled(db as never, { communityId: CID, eventId: EID, actorId: OWNER, cancelled: true })
    const told2 = (db.tables.community_jobs as { payload: { change?: string } }[]).filter((j) => j.payload?.change === "cancelled")
    check("put back on and cancelled again is news again", back.ok && again.ok && told2.length === 2, told2.length)
  }

  console.log("\n3. complimentary access keeps to the rank rule")
  {
    const ADMIN_A = UID(30)
    const ADMIN_B = UID(31)
    const MEMBER = UID(32)
    const TIER = UID(40)
    const member = (id: string, userId: string, role: string, source: string) => ({ id, community_id: CID, user_id: userId, status: "active", role, tier_id: TIER, source, source_membership_id: null, source_product_id: null, joined_at: "2026-01-01T00:00:00+00:00", points: 0, level: 1 })
    const db = () =>
      fakeDb({
        community_tiers: [{ id: TIER, community_id: CID, name: "Members", archived_at: null }],
        community_members: [member(UID(50), ADMIN_A, "admin", "free"), member(UID(51), ADMIN_B, "admin", "manual"), member(UID(52), MEMBER, "member", "free"), member(UID(53), OWNER, "owner", "owner")],
        community_activity: [],
        community_audit_log: [],
      })
    const rowOf = (d: ReturnType<typeof db>, userId: string) => (d.tables.community_members as Record<string, unknown>[]).find((m) => m.user_id === userId)!

    const d1 = db()
    const ended = await revokeComplimentary(d1 as never, { community, actorId: ADMIN_A, actorRole: "admin", userId: ADMIN_B } as never)
    check("an admin cannot end another admin's access", !ended.ok && rowOf(d1, ADMIN_B).status === "active", { ended, status: rowOf(d1, ADMIN_B).status })

    const d2 = db()
    const given = await grantComplimentary(d2 as never, { community, actorId: ADMIN_A, actorRole: "admin", userId: ADMIN_B, tierId: TIER } as never)
    check("an admin cannot turn another admin's access into complimentary access", !given.ok && rowOf(d2, ADMIN_B).source === "manual" && rowOf(d2, ADMIN_A).source === "free", given)
    const d2b = db()
    const self = await grantComplimentary(d2b as never, { community, actorId: ADMIN_A, actorRole: "admin", userId: ADMIN_A, tierId: TIER } as never)
    check("nor their own", !self.ok && rowOf(d2b, ADMIN_A).source === "free", self)

    const d3 = db()
    const toMember = await grantComplimentary(d3 as never, { community, actorId: ADMIN_A, actorRole: "admin", userId: MEMBER, tierId: TIER } as never)
    check("an admin still gives a member complimentary access", toMember.ok && rowOf(d3, MEMBER).source === "manual", toMember)
    const back = await revokeComplimentary(d3 as never, { community, actorId: ADMIN_A, actorRole: "admin", userId: MEMBER } as never)
    check("and ends it", back.ok && rowOf(d3, MEMBER).status === "expired", back)

    const d4 = db()
    const byOwner = await revokeComplimentary(d4 as never, { community, actorId: OWNER, actorRole: "owner", userId: ADMIN_B } as never)
    check("the owner still ends an admin's complimentary access", byOwner.ok && rowOf(d4, ADMIN_B).status === "expired", byOwner)

    const route = code("app/api/app/community/[id]/members/route.ts")
    check("the members route says who is asking", (route.match(/actorRole: gate\.role/g) ?? []).length === 2)
  }

  console.log("\n4. a module bought stays open when its price is taken off")
  {
    const BUYER = UID(60)
    const COURSE = UID(70)
    const MOD_A = UID(71)
    const MOD_B = UID(72)
    const db = fakeDb({
      course_modules: [
        { id: MOD_A, course_id: COURSE, title: "Lighting", position: 0, price_cents: null },
        { id: MOD_B, course_id: COURSE, title: "Printing", position: 1, price_cents: 1900 },
      ],
      community_module_access: [
        { user_id: BUYER, module_id: MOD_A, revoked_at: null },
        { user_id: BUYER, module_id: MOD_B, revoked_at: null },
      ],
    })
    const open = await openModulesFor(db as never, BUYER, { courseId: COURSE })
    check("the module whose price was taken off is still open to its buyer", open.has(MOD_A), [...open])
    check("and the one still priced", open.has(MOD_B), [...open])
    const refunded = fakeDb({
      course_modules: [{ id: MOD_A, course_id: COURSE, title: "Lighting", position: 0, price_cents: null }],
      community_module_access: [{ user_id: BUYER, module_id: MOD_A, revoked_at: "2026-11-01T00:00:00+00:00" }],
    })
    check("a refunded module stays closed", (await openModulesFor(refunded as never, BUYER, { courseId: COURSE })).size === 0)
    const lesson = code("lib/courses/server.ts")
    check("a lesson opens for its module's buyer whether or not the module is priced today", /found\.level === "public" && userId\)\s*\{\s*const \{ ownedModules \}/.test(lesson))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
