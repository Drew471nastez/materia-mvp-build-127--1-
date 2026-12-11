/**
 * ===========================================================================
 *  ROUND 89: STAFF ARE WHAT THE OWNER MADE THEM, EVERYWHERE
 * ===========================================================================
 * The owner can switch each group of actions on or off for admins and
 * moderators (communities.role_permissions). Several places still asked the
 * defaults (`can(role, action)` with no permissions): the Manage link to
 * Learn, who plays Learn as its creator and manages a program, who sees an
 * event's meeting link any time, the card's Settings and Event links, the
 * community bar's Manage link, the word list's Edit, and who hears about
 * reports. An admin whose Learn was switched off still played every paid
 * lesson; a moderator given Learn could not. Every one now passes the
 * owner's choices. isTeam (safety.ts) stays on the role on purpose: it is
 * who the community's own blocklist alone applies to, not a permission.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
import { eventHrefFor, settingsHrefFor } from "@/lib/communities/server/wall"
import { runReportDigest } from "@/lib/communities/server/jobs/report_digest"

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
    out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 600)}` : ""}`)
  }
}
const root = process.cwd()

const GROUPED = "moderate_content pin lock feature mute suspend ban remove_member approve_member review_reports view_audit announce mention_everyone manage_members change_role invite manage_spaces manage_classroom manage_events price_events refund_tickets manage_settings manage_gamification award_points archive view_analytics".split(" ")
/* The one place that asks the role on purpose (see above). */
const ON_PURPOSE = new Set(["lib/communities/server/safety.ts:isTeam"])

function scan() {
  out("\n1. No check of an owner-set action skips the owner's choices")
  const files = execFileSync("git", ["ls-files", "app", "components", "lib"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f))
  const call = /\bcan\(\s*([^,()]+(?:\([^()]*\))?[^,()]*),\s*"([a-z_]+)"\s*\)/g
  const found: string[] = []
  for (const f of files) {
    const text = readFileSync(join(root, f), "utf8")
    if (!text.includes("can(")) continue
    text.split("\n").forEach((line, i) => {
      const t = line.trim()
      if (t.startsWith("*") || t.startsWith("//") || t.startsWith("/*")) return
      for (const m of line.matchAll(call)) {
        if (!GROUPED.includes(m[2])) continue
        if (ON_PURPOSE.has(`${f}:isTeam`) && t === 'return can(role, "moderate_content")') continue
        found.push(`${f}:${i + 1} ${m[0]}`)
      }
    })
  }
  check("every can() of an owner-set action passes the permissions", found.length === 0, found)
}

function links() {
  out("\n2. The card's links follow the owner's choices")
  const community = { id: "c", slug: "studio", events_enabled: true }
  const admin = { isOwner: false, isCreatorAccount: true, active: true, role: "admin" as const }
  check("an admin with settings: Settings", settingsHrefFor(community, { ...admin, perms: null } as never) === "/app/community/studio/settings")
  check("an admin whose settings were switched off: no Settings", settingsHrefFor(community, { ...admin, perms: { admin: { settings: false } } } as never) === null)
  check("an admin whose calendar was switched off: no Event", eventHrefFor(community, { ...admin, perms: { admin: { events: false } } } as never) === null)
  const mod = { ...admin, role: "moderator" as const }
  check("a moderator given the calendar: Event", eventHrefFor(community, { ...mod, perms: { moderator: { events: true } } } as never) === "/app/community/studio/events?new=1")
}

async function digest() {
  out("\n3. The reports digest goes to staff who may review reports")
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
  const tables: Record<string, Record<string, unknown>[]> = {
    community_members: [{ community_id: U(1), user_id: U(2), status: "active", role: "admin" }],
    communities: [{ id: U(1), role_permissions: { admin: { reports: false } } }],
  }
  const db = {
    from: (t: string) => {
      let rows = [...(tables[t] ?? [])]
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
        in: (k: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[k]))), q),
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(ok({ data: rows, error: null })),
      }
      return q
    },
  }
  let outcome: string
  try {
    outcome = await runReportDigest(db as never, { report: true, userId: U(2), communityId: U(1), since: "2026-12-10T00:00:00Z", day: "2026-12-11" }, Date.parse("2026-12-11T09:00:00Z"), { enabled: true })
  } catch (e) {
    outcome = `threw ${e instanceof Error ? e.message : e}`
  }
  check("an admin whose reports were switched off gets no digest", outcome === "not_staff", outcome)
}

async function main() {
  scan()
  links()
  await digest()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

void main()
