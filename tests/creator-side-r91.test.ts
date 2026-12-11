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
 */
import { readFileSync } from "node:fs"
import { fakeDb } from "./_fake-db"
import { stripComments } from "./_source"
import { checkEvent, type EventInput } from "@/components/community/creator/logic"
import { updateEvent } from "@/lib/communities/server/creator"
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

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
