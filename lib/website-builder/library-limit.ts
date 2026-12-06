/**
 * ===========================================================================
 *  HOW MANY WEBSITES A CREATOR KEEPS: THEIR PLAN SAYS (wave 19)
 * ===========================================================================
 * Websites are a plan limit: Free 2, Grow 5, Pro 10 (lib/billing/plan-config
 * maxSites, read through lib/sites/plan.ts). A website is every website the
 * creator keeps: each one in the website library (store_theme_installs: the
 * one that is live and the drafts beside it) and each code site (sites, the
 * older /app/sites product). Only one library website is live at a time; the
 * publish route already unpublishes the previous one.
 *
 * Changed on purpose (wave 19): the library kept a flat THEME_INSTALL_LIMIT
 * (7) for everybody. The plan's number now decides, for every door that
 * makes a website: Add theme, a marketplace template, Duplicate, Import,
 * Start with AI, Start from blank, an update copied into a new draft, the
 * admin's build for a creator, and a code site (lib/sites/projects.ts).
 *
 * A library over its plan's number (from before, or after a downgrade) keeps
 * every website it has. Only a NEW one is refused, with the usage against the
 * limit and the way to upgrade (lib/sites/plan.ts websiteLimitMessage).
 *
 * The rule's words are written here once, from the number, so changing the
 * limit changes every sentence that states it.
 */

import type { SupabaseClient } from "@supabase/supabase-js"
import { THEME_INSTALL_LIMIT } from "./theme-registry"
import { entitledPlanId, PLAN_CONFIG, type StoredPlanId } from "@/lib/billing/plan-config"
import { websiteLimitDetail, websiteLimitMessage } from "@/lib/sites/plan"

/** Drafts a creator can keep beside the live website: the largest plan's room, less the live one. */
export const DRAFT_LIMIT = THEME_INSTALL_LIMIT - 1

/** "One website is live at a time; the others are drafts." The number is the plan's (websiteLimitFor). */
export const LIBRARY_RULE = "One website is live at a time; the others are drafts you can edit and publish in its place."

/** "One live website, the rest drafts", for a heading. */
export const LIBRARY_RULE_TITLE = "One live website, the rest drafts"

/** Said when the plan and the count could not be read: nothing is added, and nothing names a wrong number. */
export const LIBRARY_FULL_MESSAGE = "Your plan's websites are all in use. Remove one, or upgrade to add another."

/** Sent with a refusal, so the page can open the full library sheet rather than show a toast. */
export const LIBRARY_FULL_CODE = "library_full"

/** The database's refusal for a code site over the limit (run-now part 481). */
export const WEBSITE_LIMIT_CODE = "website_limit"

/** The plan's number of websites (Free 2, Grow 5, Pro 10). */
export function websiteLimitFor(plan: StoredPlanId | string): number {
  return PLAN_CONFIG[entitledPlanId(plan, "active")].maxSites
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Reader = { from: (table: string) => any }

/**
 * The plan whose website limit applies: the creator row's plan while its
 * status keeps features (active, trialing, past_due), else Free. Null when
 * it could not be read: every caller then refuses (a website past the limit
 * nobody can see is worse than one refused add).
 */
export async function websitePlanOf(db: Reader, creatorId: string): Promise<StoredPlanId | null> {
  try {
    const { data, error } = await db.from("creators").select("subscription_plan_id, subscription_status").eq("id", creatorId).maybeSingle()
    if (error) return null
    const row = data as { subscription_plan_id?: string | null; subscription_status?: string | null } | null
    if (!row) return "free"
    return entitledPlanId(row.subscription_plan_id, row.subscription_status)
  } catch {
    return null
  }
}

/**
 * Every website the creator keeps: library websites plus code sites. Null
 * when the library count could not be read. A code site table that is not
 * there (or not readable to this caller) counts none: the database's own
 * check (part 481) counts both when it runs.
 */
export async function websitesUsed(db: Reader, creatorId: string): Promise<number | null> {
  let installs: number | null = null
  try {
    const { count, error } = await db.from("store_theme_installs").select("id", { count: "exact", head: true }).eq("creator_id", creatorId)
    if (!error && typeof count === "number") installs = count
  } catch {
    installs = null
  }
  if (installs === null) return null
  let sites = 0
  try {
    const { count, error } = await db.from("sites").select("id", { count: "exact", head: true }).eq("creator_id", creatorId)
    if (!error && typeof count === "number") sites = count
  } catch {
    sites = 0
  }
  return installs + sites
}

export interface LibrarySpace {
  /** How many more websites may be added. Never negative; 0 when anything could not be read. */
  left: number
  used: number | null
  limit: number | null
  plan: StoredPlanId | null
  /** What a refusal says: the usage against the limit and the upgrade, or LIBRARY_FULL_MESSAGE when unread. */
  message: string
}

/** The plan, the count and what is left, read together. */
export async function librarySpace(db: Reader, creatorId: string): Promise<LibrarySpace> {
  const [plan, used] = await Promise.all([websitePlanOf(db, creatorId), websitesUsed(db, creatorId)])
  if (plan === null || used === null) return { left: 0, used, limit: plan ? websiteLimitFor(plan) : null, plan, message: LIBRARY_FULL_MESSAGE }
  const limit = websiteLimitFor(plan)
  return { left: Math.max(0, limit - used), used, limit, plan, message: websiteLimitMessage(plan, used) }
}

/** A refusal's body: the words, the code the page opens its sheet for, and the usage against the limit. */
export function libraryRefusalBody(space: LibrarySpace): { error: string; code: typeof LIBRARY_FULL_CODE; used: number | null; limit: number | null; upgradeUrl: string | null } {
  const detail = space.plan && space.used !== null ? websiteLimitDetail(space.plan, space.used) : null
  return { error: space.message, code: LIBRARY_FULL_CODE, used: space.used, limit: space.limit, upgradeUrl: detail ? detail.upgradeUrl : "/app/settings/billing/upgrade" }
}

/** What a refusal says for this creator now (librarySpace's message). */
export async function libraryFullMessage(db: Reader, creatorId: string): Promise<string> {
  return (await librarySpace(db, creatorId)).message
}

/*
 * ===========================================================================
 *  TWO AT ONCE STILL KEEP TO THE LIMIT
 * ===========================================================================
 * librarySlotsLeft, below, counts before the insert. Two requests at the same
 * moment (an import and a duplicate, two tabs, a double tap) both read one
 * left and both insert. Two guards close that:
 *
 *   1. The database refuses the insert itself once a creator has their plan's
 *      websites (run-now part 481, which replaces RUN_THEME_LIBRARY_LIMIT.sql's
 *      flat seven). Its trigger takes a lock per creator, so concurrent inserts
 *      for one creator are counted one after the other. The refusal's message
 *      is LIBRARY_FULL_CODE, which isLibraryFullError reads.
 *   2. Until that part has been run on a database, every route counts again
 *      right after its insert (keptWithinLimit) and removes its own row if the
 *      creator went past the limit. Each request counts after its own insert
 *      has committed, so the later of two always sees both and backs out. At
 *      worst both back out and the person tries again; nobody ends up over.
 */

/** The database's own refusal (RUN_THEME_LIBRARY_LIMIT.sql), read as a full library. */
export function isLibraryFullError(error: { message?: unknown } | null | undefined): boolean {
  return !!error && typeof error.message === "string" && error.message.includes(LIBRARY_FULL_CODE)
}

/**
 * After an insert: is this creator still within their plan's limit? If not,
 * the new website is removed again and the answer is false, which the route
 * sends as a full library. A count or plan that cannot be read keeps the
 * website: the check before the insert passed, and removing a real website on
 * a failed read is the worse mistake.
 */
export async function keptWithinLimit(admin: SupabaseClient | Reader, creatorId: string, installId: string): Promise<boolean> {
  const [plan, used] = await Promise.all([websitePlanOf(admin, creatorId), websitesUsed(admin, creatorId)])
  if (plan === null || used === null || used <= websiteLimitFor(plan)) return true
  await admin.from("store_theme_installs").delete().eq("id", installId).eq("creator_id", creatorId)
  return false
}

/** How many more websites this creator may add on their plan. Never negative; 0 when it could not be read. */
export async function librarySlotsLeft(supabase: SupabaseClient | Reader, creatorId: string): Promise<number> {
  /* A plan or count that could not be read is treated as full. Refusing one add is recoverable; a website past the limit nobody can see is not. */
  return (await librarySpace(supabase, creatorId)).left
}

/**
 * Where a new website goes: after every website already there.
 *
 * The page lists websites by `sort_order`, and it draws the incoming one at
 * the end of the library while it is being made, so the real one has to land
 * there too. Add and Duplicate used the COUNT plus one, which after a delete
 * could equal an existing website's place and put the new one somewhere in
 * the middle, or tied with another. The highest place plus one never does.
 */
export async function nextSortOrder(supabase: SupabaseClient, creatorId: string): Promise<number> {
  const { data } = await supabase
    .from("store_theme_installs")
    .select("sort_order")
    .eq("creator_id", creatorId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle()
  const top = typeof data?.sort_order === "number" ? data.sort_order : -1
  return top + 1
}

/**
 * Where an IMPORTED website goes: before every website already there.
 *
 * An import is the website somebody has just brought in and is about to
 * open, so it is the first row of the library, not the last one below the
 * fold. The page draws it there while it uploads (app/app/website-builder/
 * incoming.tsx), and scrolls to it and rings it when it lands. The lowest
 * place minus one, so it never ties with another; `sort_order` is a plain
 * integer and may go below zero.
 */
export async function firstSortOrder(supabase: SupabaseClient, creatorId: string): Promise<number> {
  const { data } = await supabase
    .from("store_theme_installs")
    .select("sort_order")
    .eq("creator_id", creatorId)
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle()
  return sortOrderBefore(typeof data?.sort_order === "number" ? data.sort_order : null)
}

/** The place before the first one, or 0 in an empty library. Pure, for the test. */
export function sortOrderBefore(lowest: number | null): number {
  return lowest === null ? 0 : lowest - 1
}
