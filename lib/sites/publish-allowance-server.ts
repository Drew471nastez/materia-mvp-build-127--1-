import "server-only"

/**
 * The publish allowance for one creator, read from the database (wave 19;
 * the rule is ./publish-allowance.ts). Used by the public code site route
 * (is this site served?) and the sites list (which are over, until when, and
 * which the owner chose). Read with the service role.
 *
 * It also keeps website_publish_grace (run-now part 482) in step: the first
 * time a store is seen over its number the clock starts (over_since = now),
 * and the row goes when it is no longer over. A table that is not there yet
 * reads as no clock: everything stays served.
 */
import { creatorSitePlan } from "./plan-server"
import { siteLimits } from "./plan"
import { publishAllowance, type PublishAllowance } from "./publish-allowance"

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (table: string) => any }
/* eslint-enable @typescript-eslint/no-explicit-any */

export const GRACE_TABLE = "website_publish_grace"

export interface CreatorPublishAllowance extends PublishAllowance {
  keep: string[]
  /** False when part 482 has not run: no clock, nothing paused. */
  tracked: boolean
}

async function readGrace(db: Db, creatorId: string): Promise<{ row: { over_since: string; keep_site_ids: string[] | null } | null; tracked: boolean }> {
  try {
    const { data, error } = await db.from(GRACE_TABLE).select("over_since, keep_site_ids").eq("creator_id", creatorId).maybeSingle()
    if (error) return { row: null, tracked: false }
    return { row: (data as { over_since: string; keep_site_ids: string[] | null } | null) ?? null, tracked: true }
  } catch {
    return { row: null, tracked: false }
  }
}

/**
 * The allowance now. Null when the plan or the sites could not be read: the
 * caller serves the site (a read that failed never takes a site down).
 */
export async function creatorPublishAllowance(db: Db, creatorId: string, now: number = Date.now()): Promise<CreatorPublishAllowance | null> {
  let plan: Awaited<ReturnType<typeof creatorSitePlan>>
  try {
    plan = await creatorSitePlan(creatorId, db)
  } catch {
    return null
  }
  let published: { id: string; updatedAt: string | null }[]
  let libraryLive = false
  try {
    const [sites, live] = await Promise.all([
      db.from("sites").select("id, updated_at").eq("creator_id", creatorId).eq("status", "published"),
      db.from("store_theme_installs").select("id", { count: "exact", head: true }).eq("creator_id", creatorId).eq("status", "published"),
    ])
    if (sites.error) return null
    published = ((sites.data ?? []) as { id: string; updated_at: string | null }[]).map((r) => ({ id: r.id, updatedAt: r.updated_at }))
    libraryLive = !live.error && (live.count ?? 0) > 0
  } catch {
    return null
  }
  const grace = await readGrace(db, creatorId)
  const keep = (grace.row?.keep_site_ids ?? []).filter((v) => typeof v === "string")
  const result = publishAllowance({ limit: siteLimits(plan).maxSites, libraryLive, published, keep, overSince: grace.row?.over_since ?? null, now })
  if (grace.tracked) {
    try {
      if (result.over && !grace.row) {
        /* The clock starts the first time the store is seen over its number: fourteen days from now. */
        const at = new Date(now).toISOString()
        await db.from(GRACE_TABLE).upsert({ creator_id: creatorId, over_since: at, keep_site_ids: [], updated_at: at }, { onConflict: "creator_id", ignoreDuplicates: true })
        return { ...publishAllowance({ limit: siteLimits(plan).maxSites, libraryLive, published, keep, overSince: at, now }), keep, tracked: true }
      }
      if (!result.over && grace.row) await db.from(GRACE_TABLE).delete().eq("creator_id", creatorId)
    } catch {
      /* the next read tries again */
    }
  }
  return { ...result, keep, tracked: grace.tracked }
}

/* Held a minute per creator: every file of a site (each picture, each script) asks this. */
const HELD = new Map<string, { at: number; value: CreatorPublishAllowance | null }>()
const HELD_MS = 60_000

/** Whether a published code site is served now. Any failure is "served". */
export async function codeSiteServed(db: Db, creatorId: string, siteId: string, now: number = Date.now()): Promise<boolean> {
  const hit = HELD.get(creatorId)
  let value = hit && now - hit.at < HELD_MS ? hit.value : undefined
  if (value === undefined) {
    value = await creatorPublishAllowance(db, creatorId, now).catch(() => null)
    if (HELD.size > 5000) HELD.clear()
    HELD.set(creatorId, { at: now, value })
  }
  return !value || (!value.paused.has(siteId.toLowerCase()) && !value.paused.has(siteId))
}

/** For the owner's choice: drop what is held so the next visit reads it again. */
export function forgetPublishAllowance(creatorId: string): void {
  HELD.delete(creatorId)
}
