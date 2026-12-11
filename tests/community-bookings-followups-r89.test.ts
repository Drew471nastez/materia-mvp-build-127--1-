/**
 * ===========================================================================
 *  ROUND 89 FOLLOW UPS: SEARCHES, THE DIRECTORY, AVAILABILITY, CHAT UNREAD
 * ===========================================================================
 * 1. The creator's member search and an event's ticket holder search read
 *    the first 300 people on all of Storelib by that name, as the member
 *    directory did: a member or holder past them was not found
 *    (lib/communities/server/people-search.ts, shared by all three).
 * 2. The directory switched off was still listed for an admin or a
 *    moderator by the default permissions, not the owner's own choice for
 *    "Invite people and change roles" (directoryOpenTo).
 * 3. Clearing a number in the availability editor put 30 back at once, so
 *    "45" could not be typed (lib/forms/number-draft.ts).
 * 4. A date change could not be on today when UTC was already tomorrow
 *    (or was offered yesterday): today is the booking zone's today.
 * 5. Hours could not end at midnight ("18:00 to 00:00" was refused).
 * 6. "Show more" on the members page added the page of the search before
 *    the one typed since.
 * 7. A chat message with no author (a deleted account) was never unread.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import * as creator from "@/lib/communities/server/creator"
import * as eventAdmin from "@/lib/communities/server/event-admin"
import * as directory from "@/lib/communities/server/directory"
import * as chat from "@/lib/communities/server/chat"
import { validateBooking } from "@/lib/forms/definition"
import { generateSlots, ownerDay } from "@/lib/forms/slots"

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
const src = (p: string) => readFileSync(join(root, p), "utf8")
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`

/* A small PostgREST stand in: eq, neq (null never matches, as in SQL), in, gt, is, or of name ilikes or author ids, order, limit, count. */
type Row = Record<string, unknown>
function fakeDb(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])]
    let limit = Infinity
    let head = false
    const orPart = (r: Row, part: string): boolean => {
      const ilike = /^(\w+)\.ilike\.(.*)$/.exec(part)
      if (ilike) {
        const needle = ilike[2].replace(/^"|"$/g, "").replace(/[%*]/g, "").toLowerCase()
        return String(r[ilike[1]] ?? "").toLowerCase().includes(needle)
      }
      const isNull = /^(\w+)\.is\.null$/.exec(part)
      if (isNull) return r[isNull[1]] === null || r[isNull[1]] === undefined
      const neq = /^(\w+)\.neq\.(.*)$/.exec(part)
      if (neq) return r[neq[1]] !== null && r[neq[1]] !== undefined && r[neq[1]] !== neq[2]
      return false
    }
    const q = {
      select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), q),
      eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
      neq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] !== null && r[k] !== undefined && r[k] !== v)), q),
      in: (k: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[k]))), q),
      gt: (k: string, v: string) => ((rows = rows.filter((r) => String(r[k]) > v)), q),
      is: (k: string, v: null) => ((rows = rows.filter((r) => (r[k] ?? null) === v)), q),
      or: (f: string) => ((rows = rows.filter((r) => f.split(/,(?![^(]*\))/).some((p) => orPart(r, p)))), q),
      order: (k: string, o?: { ascending?: boolean }) => ((rows = rows.sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1) * (o?.ascending === false ? -1 : 1))), q),
      limit: (n: number) => ((limit = n), q),
      then: (ok: (v: { data: Row[] | null; count: number; error: null }) => unknown, _bad?: unknown) => Promise.resolve(ok({ data: head ? null : rows.slice(0, limit), count: rows.length, error: null })),
    }
    return q
  }
  return { from } as never
}
/* 500 people called "Dan..." on Storelib, then Anna. */
function crowd(): Row[] {
  const people: Row[] = Array.from({ length: 500 }, (_, i) => ({ id: id(i + 1), display_name: `Dan ${i}`, username: `dan${i}`, email: `dan${i}@x.test` }))
  people.push({ id: id(777777), display_name: "Anna Lee", username: "annalee", email: "anna@x.test" })
  return people
}

async function searches() {
  out("\n1. The creator's member search and the ticket holder search find people however many share the name")
  const community = id(9999)
  const memberIds = (creator as unknown as { memberIdsMatching?: (db: never, communityId: string, q: string, withEmail: boolean) => Promise<{ ids: string[]; capped: boolean }> }).memberIdsMatching
  check("creator.ts finds members by name within the community (memberIdsMatching)", typeof memberIds === "function")
  if (typeof memberIds === "function") {
    const db = fakeDb({ profiles: crowd(), community_members: [{ id: id(900001), community_id: community, user_id: id(777777), status: "banned" }] })
    const found = await memberIds(db, community, "an", false)
    check("Anna, a banned member, is found among 500 others called \"an\"", found.ids.includes(id(777777)), found)
  }
  const holderIds = (eventAdmin as unknown as { holderIdsMatching?: (db: never, eventId: string, q: string, withEmail: boolean) => Promise<{ ids: string[]; capped: boolean }> }).holderIdsMatching
  check("event-admin.ts finds holders by name within the event (holderIdsMatching)", typeof holderIds === "function")
  if (typeof holderIds === "function") {
    const event = id(8888)
    const db = fakeDb({ profiles: crowd(), community_event_tickets: [{ id: id(700001), event_id: event, user_id: id(777777) }] })
    const found = await holderIds(db, event, "an", false)
    check("Anna, who holds a ticket, is found among 500 others", found.ids.includes(id(777777)), found)
  }
  const d = src("lib/communities/server/directory.ts")
  check("the member directory uses the same search", /peopleWithin\(/.test(d))
}

function directoryPermission() {
  out("\n2. The directory switched off follows the owner's choice for staff")
  const open = (directory as unknown as { directoryOpenTo?: (c: { directory_enabled: boolean }, v: unknown) => boolean }).directoryOpenTo
  check("directory.ts says who may list members (directoryOpenTo)", typeof open === "function")
  if (typeof open === "function") {
    const off = { directory_enabled: false }
    check("a moderator given people: listed", open(off, { role: "moderator", perms: { moderator: { people: true } } }) === true)
    check("an admin whose people was taken away: not listed", open(off, { role: "admin", perms: { admin: { people: false } } }) === false)
    check("a member: not listed", open(off, { role: "member", perms: null }) === false)
    check("the directory on: anybody", open({ directory_enabled: true }, { role: "member", perms: null }) === true)
  }
  for (const f of ["app/api/community/[communityId]/members/route.ts", "lib/communities/server/places.ts", "lib/communities/server/search.ts"]) {
    check(`${f} asks directoryOpenTo`, /directoryOpenTo\(/.test(src(f)) && !/can\([^)]*"manage_members"\)/.test(src(f)))
  }
}

async function numberFields() {
  out("\n3. A number in the availability editor can be cleared and typed")
  let mod: { draftNumber?: (t: string, min: number, max: number) => number | null; settleNumber?: (t: string, min: number, max: number, fallback: number) => number } = {}
  try {
    mod = await import("@/lib/forms/number-draft")
  } catch {
    mod = {}
  }
  check("number-draft.ts exists", typeof mod.draftNumber === "function" && typeof mod.settleNumber === "function")
  if (mod.draftNumber && mod.settleNumber) {
    check("cleared: nothing saved yet", mod.draftNumber("", 5, 480) === null)
    check("\"4\" on the way to 45: nothing saved yet", mod.draftNumber("4", 5, 480) === null)
    check("\"45\": 45", mod.draftNumber("45", 5, 480) === 45)
    check("left empty: back to what it was", mod.settleNumber("", 5, 480, 30) === 30)
    check("left at 4: the least it takes", mod.settleNumber("4", 5, 480, 30) === 5)
    check("left at 999: the most it takes", mod.settleNumber("999", 5, 480, 30) === 480)
  }
  const f = src("components/forms/forms-manager.tsx")
  check("the editor's numbers do not snap while typed", !/Number\(e\.target\.value\) \|\| 30/.test(f) && /NumberField/.test(f))
}

function todayInZone() {
  out("\n4. A date change's earliest date is today in the booking's zone")
  const at = Date.parse("2026-12-11T20:00:00Z")
  check("8 pm UTC on the 11th is the 12th in Auckland", ownerDay("Pacific/Auckland", at) === "2026-12-12")
  check("4 am UTC on the 11th is the 10th in Los Angeles", ownerDay("America/Los_Angeles", Date.parse("2026-12-11T04:00:00Z")) === "2026-12-10")
  const f = src("components/forms/forms-manager.tsx")
  check("DateChanges reads today in the booking's zone", /ownerDay\(timezone, Date\.now\(\)\)/.test(f) && /<DateChanges[^>]*timezone=\{b\.timezone\}/.test(f))
}

function midnight() {
  out("\n5. Hours may end at midnight")
  const base = { timezone: "Europe/London", duration: 30, buffer: 0, notice_hours: 0, days_ahead: 30 }
  let saved: ReturnType<typeof validateBooking> | null = null
  try {
    saved = validateBooking({ ...base, weekly: [{ day: 1, start: "18:00", end: "00:00" }] })
  } catch (e) {
    check("18:00 to 00:00 is taken", false, e instanceof Error ? e.message : e)
  }
  if (saved) {
    check("18:00 to 00:00 is kept as 18:00 to 24:00", saved.weekly[0]?.end === "24:00", saved.weekly)
    const monday = Date.parse("2026-12-14T00:00:00Z")
    const slots = generateSlots(saved, { fromMs: monday, toMs: monday + 86_400_000, nowMs: monday - 86_400_000 })
    check("the last time is 23:30, ending at midnight", slots[slots.length - 1]?.start === "2026-12-14T23:30:00.000Z" && slots.length === 12, slots.slice(-2))
  }
  let refused = ""
  try {
    validateBooking({ ...base, weekly: [{ day: 1, start: "00:00", end: "00:00" }] })
  } catch (e) {
    refused = e instanceof Error ? e.message : String(e)
  }
  check("00:00 to 00:00 is a whole day, not refused", !refused, refused)
  let dated: ReturnType<typeof validateBooking> | null = null
  try {
    dated = validateBooking({ ...base, weekly: [], overrides: [{ date: "2026-12-24", windows: [{ start: "20:00", end: "00:00" }] }] })
  } catch {
    dated = null
  }
  check("a date change may end at midnight too", dated?.overrides?.[0]?.windows[0]?.end === "24:00")
  const f = src("components/forms/forms-manager.tsx")
  check("the editor shows a 24:00 end as 00:00", /=== "24:00" \? "00:00"/.test(f))
}

function showMore() {
  out("\n6. Show more keeps to the search on screen")
  const m = src("components/community/member/members.tsx")
  const more = m.slice(m.indexOf("const more = async"), m.indexOf("const reload = useCallback"))
  check("a page of an older search is dropped", /const asked = url\(null\)/.test(more) && /listKey\.current !== asked/.test(more))
}

async function unread() {
  out("\n7. A message whose author's account is gone is unread like any other")
  const space = id(5555)
  const me = id(1)
  const db = fakeDb({
    community_space_reads: [],
    community_messages: [
      { id: id(11), space_id: space, status: "published", author_id: id(2), created_at: "2026-12-10T10:00:00Z" },
      { id: id(12), space_id: space, status: "published", author_id: null, created_at: "2026-12-10T11:00:00Z" },
      { id: id(13), space_id: space, status: "published", author_id: me, created_at: "2026-12-10T12:00:00Z" },
    ],
  })
  const counts = await chat.unreadCounts(db, { userId: me, member: { joined_at: "2026-12-01T00:00:00Z" } } as never, [space])
  check("two unread: somebody's and the one with no author, not my own", counts.get(space) === 2, [...counts])
}

async function main() {
  await searches()
  directoryPermission()
  await numberFields()
  todayInZone()
  midnight()
  showMore()
  await unread()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

void main()
