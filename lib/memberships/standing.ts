/**
 * ===========================================================================
 *  A LIBRARY ROW A MEMBERSHIP GAVE STANDS WHILE THE MEMBERSHIP GIVES ACCESS
 * ===========================================================================
 * A membership's included products are written into the member's library
 * as entitlements marked with the membership (entitlements.membership_id,
 * lib/memberships/sync.ts grantIncluded), and taken out again when a sync
 * finds the membership without access. A sync only runs when Stripe writes:
 * a past due member whose seven days of grace ran out while Stripe was still
 * retrying, or a cancelled one whose period ended before Stripe's last
 * event arrived, kept downloading every included file meanwhile (round 86).
 *
 * So every place that reads entitlements to open something (the download
 * door, the library's files, a course) asks the membership itself, with the
 * same rule as everywhere else (./state grantsAccess): a row with no
 * membership is a purchase and stands as it is; a row whose membership no
 * longer gives access, or is gone, does not count. One read, and only when
 * a row carries a membership.
 *
 * A database without memberships (part 75 not run) has no such rows. Any
 * other failure to read them counts them out, the safe way round for a file
 * somebody may no longer be paying for: the member is asked to try again.
 */
import { grantsAccess, type AccessFields } from "./state"

type Db = { from: (table: string) => any }

const MISSING = /does not exist|schema cache/i

export async function standingEntitlements<T extends { membership_id?: string | null }>(db: Db, rows: readonly T[], now: number = Date.now()): Promise<T[]> {
  const ids = [...new Set(rows.map((r) => r.membership_id).filter((id): id is string => typeof id === "string" && id.length > 0))]
  if (ids.length === 0) return [...rows]
  let standing = new Set<string>()
  try {
    const { data, error } = await db.from("memberships").select("id, status, current_period_end, past_due_since").in("id", ids)
    if (error) {
      const code = (error as { code?: string }).code
      if (code === "42P01" || code === "PGRST205" || MISSING.test((error as { message?: string }).message ?? "")) return [...rows]
      console.error("[memberships] could not read the memberships behind library rows:", (error as { message?: string }).message ?? code)
    } else {
      standing = new Set(((data ?? []) as (AccessFields & { id: string })[]).filter((m) => grantsAccess(m, now)).map((m) => m.id))
    }
  } catch (e) {
    console.error("[memberships] could not read the memberships behind library rows:", e instanceof Error ? e.message : e)
  }
  return rows.filter((r) => !r.membership_id || standing.has(r.membership_id))
}
