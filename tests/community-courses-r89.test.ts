/**
 * ===========================================================================
 *  ROUND 89: COMMUNITIES, COURSES AND BOOKINGS, AS A PERSON CLICKS THROUGH
 * ===========================================================================
 * 1. A deleted comment kept its count. Deleting your own comment (or a
 *    moderator removing one) took it off the screen but left the post's
 *    "3 comments" over two: the count came down only on the live change the
 *    server broadcasts, and only while the comment was still in the list,
 *    which a comment with no replies no longer is once Delete has run
 *    (components/community/member/comment-gone.ts).
 *
 * 2. A member nobody could find by name. The member directory and the "@"
 *    list read the first 200 people on all of Storelib whose name held the
 *    words and kept the members here among them. With more than 200 people
 *    called "an..." on Storelib, Anna in this community was not found
 *    (lib/communities/server/directory.ts searchMemberIds).
 *
 * 3. A lesson marked not finished finished itself again. The player sends
 *    the buyer's place every fifteen seconds and as the page closes; from
 *    past 90% each of those marked the lesson finished again
 *    (lib/courses/progress.ts crossesFinish).
 *
 * 4. A declined booking request read "Cancelled" on the visitor's own page
 *    (app/(storelib)/booking/[token]/manage-booking.tsx).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import * as progress from "@/lib/courses/progress"
import * as directory from "@/lib/communities/server/directory"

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

/* ── 1. The comment count ────────────────────────────────────────────── */
async function commentCount() {
  out("\n1. A deleted comment takes one off the post's count, once")
  let mod: { goneOnce?: (onCount: () => ((d: number) => void) | undefined) => (id: string) => boolean } = {}
  try {
    mod = await import("@/components/community/member/comment-gone")
  } catch {
    mod = {}
  }
  check("comment-gone.ts counts a comment that goes", typeof mod.goneOnce === "function")
  if (typeof mod.goneOnce === "function") {
    for (const order of [["delete", "live"], ["live", "delete"], ["delete"], ["live"]]) {
      let count = 3
      const gone = mod.goneOnce(() => (d) => (count += d))
      for (const _ of order) gone("c1")
      check(`${order.join(" then ")}: 3 comments become 2`, count === 2, count)
    }
    let count = 3
    const gone = mod.goneOnce(() => (d) => (count += d))
    gone("a")
    gone("b")
    check("two comments deleted: 3 become 1", count === 1, count)
  }
  const c = src("components/community/member/comments.tsx")
  const del = c.slice(c.indexOf('title: "Delete this comment?"'), c.indexOf('toast("Comment deleted")'))
  const rem = c.slice(c.indexOf('title: "Remove this comment?"'), c.indexOf('toast("Comment removed")'))
  check("the author's Delete takes it off the count", /rows\.gone\(c\.id\)/.test(del))
  check("a moderator's Remove takes it off the count", /rows\.gone\(c\.id\)/.test(rem))
  const live = c.slice(c.indexOf("const gone = (id: string)"), c.indexOf('listenLive(post.communityId, post.id, "comment-change"'))
  check("the live change counts through the same once", /countGone\(id\)/.test(live) && !/onCountRef\.current\?\.\(-1\)/.test(live))
}

/* ── 2. Finding a member by name ─────────────────────────────────────── */
type Row = Record<string, unknown>
function fakeDb(tables: Record<string, Row[]>) {
  const reads: string[] = []
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])]
    let limit = Infinity
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
      in: (k: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[k]))), q),
      gt: (k: string, v: string) => ((rows = rows.filter((r) => String(r[k]) > v)), q),
      or: (f: string) => {
        const needle = (/ilike\."%(.*?)%"/.exec(f)?.[1] ?? "").toLowerCase()
        rows = rows.filter((r) => String(r.display_name ?? "").toLowerCase().includes(needle) || String(r.username ?? "").toLowerCase().includes(needle))
        return q
      },
      order: (k: string, o?: { ascending?: boolean }) => ((rows = rows.sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1) * (o?.ascending === false ? -1 : 1))), q),
      limit: (n: number) => ((limit = n), q),
      then: (ok: (v: { data: Row[]; error: null }) => unknown) => {
        reads.push(table)
        return Promise.resolve(ok({ data: rows.slice(0, limit), error: null }))
      },
    }
    return q
  }
  return { db: { from } as never, reads }
}
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`

async function memberSearch() {
  out("\n2. A member is found by name however many people Storelib has")
  const search = (directory as unknown as { searchMemberIds?: (db: never, communityId: string, q: string) => Promise<string[] | null> }).searchMemberIds
  check("directory.ts finds members by name (searchMemberIds)", typeof search === "function")
  if (typeof search !== "function") return
  const community = id(9999)
  /* 500 people called "an..." on Storelib who are not members, then Anna, who is. */
  const profiles: Row[] = Array.from({ length: 500 }, (_, i) => ({ id: id(i + 1), display_name: `Dan ${i}`, username: `dan${i}` }))
  profiles.push({ id: id(777777), display_name: "Anna Lee", username: "annalee" })
  const members: Row[] = [
    { id: id(900001), community_id: community, user_id: id(777777), status: "active" },
    { id: id(900002), community_id: community, user_id: id(888888), status: "active" },
  ]
  profiles.push({ id: id(888888), display_name: "Sam", username: "sam" })
  const { db } = fakeDb({ profiles, community_members: members })
  const found = await search(db, community, "an")
  check("Anna is found among 500 others called \"an\"", !!found?.includes(id(777777)), found)
  check("and only members are", !!found && found.every((x) => x === id(777777)), found)
  /* A few people by that name: one read, as before. */
  const small = fakeDb({ profiles: profiles.slice(-2), community_members: members })
  const few = await search(small.db, community, "an")
  check("a name few people have is one read", small.reads.length === 1 && !!few?.includes(id(777777)), small.reads)
  /* The old shape is gone: no first-200-on-Storelib read decides the result alone. */
  const d = src("lib/communities/server/directory.ts")
  check("listMembers searches through searchMemberIds", /matchIds = await searchMemberIds\(/.test(d))
}

/* ── 3. A lesson marked not finished ─────────────────────────────────── */
function lessonUnmark() {
  out("\n3. A lesson marked not finished stays so until it is watched past the line again")
  const crosses = (progress as unknown as { crossesFinish?: (p: number, prev: number | null | undefined, d: number | null) => boolean }).crossesFinish
  check("progress.ts says when a place finishes a lesson (crossesFinish)", typeof crosses === "function")
  if (typeof crosses !== "function") return
  check("88% then 93% of 100 s: finished", crosses(93, 88, 100) === true)
  check("a first place past the line: finished", crosses(95, null, 100) === true)
  check("95% saved, then 95% sent again (the beacon as the page closes): not finished again", crosses(95, 95, 100) === false)
  check("95% saved, then 99%: not finished again", crosses(99, 95, 100) === false)
  check("watched again from 10%: finished", crosses(92, 10, 100) === true)
  check("no length known: never on its own", crosses(500, 0, null) === false)
  const route = src("app/api/courses/progress/route.ts")
  check("the progress route finishes a lesson only on crossing", /crossesFinish\(position, existing \? existing\.positionSeconds : null, length\)/.test(route) && !/shouldAutoComplete\(position/.test(route))
}

/* ── 4. A declined booking ───────────────────────────────────────────── */
function declinedBooking() {
  out("\n4. A declined request says Declined on the visitor's page")
  const m = src("app/(storelib)/booking/[token]/manage-booking.tsx")
  check("declined reads Declined, cancelled reads Cancelled", /b\.status === "declined" \? "Declined"/.test(m) && /"Cancelled"/.test(m))
}

async function main() {
  await commentCount()
  await memberSearch()
  lessonUnmark()
  declinedBooking()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

void main()
