/**
 * Storage quota tracking and enforcement.
 * Checks per-creator storage usage against plan limits.
 */

import { type SupabaseClient } from "@supabase/supabase-js"
import { formatBytes, getPlanLimits, type PlanLimits } from "./plans"
import { ServiceUnavailable } from "@/lib/net/service-error"
import { entitledPlanId, PLAN_CONFIG, UPGRADE_PATH, type StoredPlanId } from "@/lib/billing/plan-config"
import { storageGrandfatherInput } from "./grandfather-server"

export interface QuotaInfo {
  usedBytes: number
  limitBytes: number
  remainingBytes: number
  usagePercent: number
  isOverQuota: boolean
}

/**
 * Storage a creator is using, in bytes: every digital file that is uploaded
 * OR still uploading. Pending uploads count because the bytes are in the
 * bucket from the moment the signed URL is used; counting only completed ones
 * let anybody who never called /complete store without limit.
 *
 * The RPC (supabase/migrations/20260929_upload_safety.sql) is one SUM in the
 * database. The fallback is the same sum here, for a database that has not
 * run it yet.
 */
export async function getCreatorStorageUsage(
  admin: SupabaseClient,
  creatorId: string,
): Promise<number> {
  const { data, error } = await admin.rpc("get_creator_storage_usage", {
    p_creator_id: creatorId,
  })

  if (!error && data !== null && data !== undefined && Number.isFinite(Number(data))) {
    return Number(data)
  }

  /* The embed is aliased `product`, so the filter is on `product.`, not
     `products.`: the old spelling matched nothing and every creator read 0. */
  const { data: assets } = await admin
    .from("digital_assets")
    .select("file_size, product:products!inner(creator_id)")
    .eq("product.creator_id", creatorId)
    .in("upload_status", ["pending", "completed"])

  if (assets && assets.length > 0) {
    return assets.reduce((sum: number, a: { file_size: number | null }) => sum + (Number(a.file_size) || 0), 0)
  }

  return 0
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (table: string) => any; rpc?: (fn: string, args: Record<string, unknown>) => any }
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * ===========================================================================
 *  ONE MEASURE OF STORAGE, ONE QUOTA (wave 19)
 * ===========================================================================
 * Every upload that counts against a plan's storage asks these two:
 *
 *   creatorStorageEntitlement  the quota: the creator row's plan while its
 *                              status keeps features (active, trialing,
 *                              past_due; else Free), with the grandfather rule
 *                              (storage_grandfather, lib/storage/plans.ts): a
 *                              subscriber from before wave 19 keeps Grow 25 GB
 *                              or Pro 100 GB while on that plan and that
 *                              subscription; new quotas Free 5, Grow 10, Pro
 *                              25 GB. Never a plan the browser sends.
 *   getCreatorTotalStorageUsage  the bytes: product files (digital_assets,
 *                              pending and completed, so a reservation counts
 *                              from the moment its signed URL exists), course
 *                              lesson videos, captions and downloads, and
 *                              community videos kept in Storelib's storage.
 *
 * Before, product files were measured against the plan with no status (a
 * cancelled Pro kept Pro's quota), courses added their own bytes and
 * community videos theirs, so the same creator had three different "used"
 * numbers. Over the quota, nothing is ever deleted: new uploads are refused
 * and everything already there stays.
 */
export interface StorageEntitlement {
  planId: StoredPlanId
  limits: PlanLimits
  /** True when this creator keeps a grandfathered quota. */
  grandfathered: boolean
}

/** The quota and limits this creator is entitled to. Throws ServiceUnavailable when the plan could not be read (never Free's quota for a paying store). */
export async function creatorStorageEntitlement(admin: Db, creatorId: string): Promise<StorageEntitlement> {
  let read: { data: any; error: any } // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    read = await admin.from("creators").select("subscription_plan_id, subscription_status").eq("id", creatorId).maybeSingle()
  } catch (e) {
    read = { data: null, error: { message: e instanceof Error ? e.message : String(e) } }
  }
  if (read.error && read.error.code !== "PGRST116") throw new ServiceUnavailable("creator plan", "upstream")
  const row = (read.data ?? null) as { subscription_plan_id?: string | null; subscription_status?: string | null } | null
  const planId = entitledPlanId(row?.subscription_plan_id, row?.subscription_status)
  if (planId === "free") return { planId, limits: getPlanLimits("free"), grandfathered: false }
  const g = await storageGrandfatherInput(admin, creatorId)
  /* The grandfather rule reads "keeps features" the same way: past_due keeps the bigger quota while Stripe retries. */
  const status = (row?.subscription_status || "active").toLowerCase() === "past_due" ? "active" : row?.subscription_status
  const limits = getPlanLimits(planId, { status, stripeSubscriptionId: g.stripeSubscriptionId, grandfather: g.grandfather })
  return { planId, limits, grandfathered: limits.storageQuotaBytes !== PLAN_CONFIG[planId].storageBytes }
}

/** Bytes of course lessons (videos, captions, downloads) a creator keeps. 0 when unreadable or not set up. */
async function courseBytes(db: Db, creatorId: string): Promise<number> {
  try {
    const { courseMediaBytes } = await import("@/lib/courses/manage")
    return Number(await courseMediaBytes(db as never, creatorId)) || 0
  } catch {
    return 0
  }
}

/** Bytes of community videos kept in Storelib's own storage (not a video provider's). 0 when unreadable or not set up. */
async function communityVideoBytesOf(db: Db, creatorId: string): Promise<number> {
  try {
    const { data, error } = await db.from("media_videos").select("size_bytes").eq("creator_id", creatorId).eq("provider", "storage").neq("status", "failed")
    if (error) return 0
    return ((data as { size_bytes: number | null }[] | null) ?? []).reduce((sum, r) => sum + (Number(r.size_bytes) || 0), 0)
  } catch {
    return 0
  }
}

/**
 * THE ONE USAGE NUMBER: product files + course media + community videos.
 * Every quota check and every usage screen reads this, so "used" is the same
 * number wherever it is shown or enforced.
 */
export async function getCreatorTotalStorageUsage(admin: Db, creatorId: string): Promise<number> {
  const [files, courses, videos] = await Promise.all([
    getCreatorStorageUsage(admin as SupabaseClient, creatorId).catch(() => 0),
    courseBytes(admin, creatorId),
    communityVideoBytesOf(admin, creatorId),
  ])
  return files + courses + videos
}

/** What a refusal over the quota says: the usage against the limit, nothing deleted, and the way to more room. */
export function storageQuotaMessage(usedBytes: number, quotaBytes: number, planId: StoredPlanId): string {
  const usage = `You are using ${formatBytes(usedBytes)} of ${formatBytes(quotaBytes)} on ${PLAN_CONFIG[planId].name}.`
  return planId === "pro"
    ? `${usage} This upload would go over it. Remove files you no longer need; nothing already uploaded is affected.`
    : `${usage} This upload would go over it. Remove files you no longer need, or upgrade for more room (${UPGRADE_PATH}); nothing already uploaded is affected.`
}

/**
 * Get full quota info for a creator based on their subscription plan.
 */
export async function getCreatorQuota(
  admin: SupabaseClient,
  creatorId: string,
): Promise<QuotaInfo> {
  const { limits } = await creatorStorageEntitlement(admin, creatorId)
  const usedBytes = await getCreatorTotalStorageUsage(admin, creatorId)
  const remainingBytes = Math.max(0, limits.storageQuotaBytes - usedBytes)
  const usagePercent = limits.storageQuotaBytes > 0
    ? Math.round((usedBytes / limits.storageQuotaBytes) * 100)
    : 0

  return {
    usedBytes,
    limitBytes: limits.storageQuotaBytes,
    remainingBytes,
    usagePercent,
    isOverQuota: usedBytes >= limits.storageQuotaBytes,
  }
}

/**
 * Check if a file can be uploaded within quota and size limits.
 * Returns { allowed: true } or { allowed: false, reason: string }.
 *
 * `fileSize` is the NEW bytes this upload adds. A reservation already
 * written (a pending digital_assets row, a course lesson's size) is part of
 * the usage; callers pass only what comes on top of it.
 */
export async function checkUploadAllowed(
  admin: SupabaseClient | Db,
  creatorId: string,
  fileSize: number,
): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  /* A size is a number the page sends; NaN or a negative one would pass every
     comparison below. */
  if (typeof fileSize !== "number" || !Number.isFinite(fileSize) || fileSize <= 0) {
    return { allowed: false, reason: "That file is empty." }
  }

  let entitlement: StorageEntitlement
  try {
    entitlement = await creatorStorageEntitlement(admin, creatorId)
  } catch {
    /* A plan read that failed is refused with a true reason, never measured against Free's limits (round rel2-auth). */
    return { allowed: false, reason: "Storelib is not answering right now. Try again." }
  }
  const { limits, planId } = entitlement

  // Check individual file size limit
  if (fileSize > limits.maxFileSizeBytes) {
    const limitMB = Math.round(limits.maxFileSizeBytes / (1024 * 1024))
    return {
      allowed: false,
      reason: `File size exceeds your plan limit of ${limitMB} MB. Upgrade your plan for larger uploads.`,
    }
  }

  // Check storage quota, on the one usage number
  const usedBytes = await getCreatorTotalStorageUsage(admin, creatorId)
  if (usedBytes + fileSize > limits.storageQuotaBytes) {
    return { allowed: false, reason: storageQuotaMessage(usedBytes, limits.storageQuotaBytes, planId) }
  }

  return { allowed: true }
}

/**
 * AFTER A RESERVATION IS WRITTEN: still within the quota? Two uploads that
 * started at the same moment both passed checkUploadAllowed before either
 * wrote its pending row. Each counts again after its own row exists, so the
 * later of two sees both and backs out (the caller removes its own row and
 * nothing else). Null when within the quota, or when the count could not be
 * read (the check before passed); otherwise what to say.
 */
export async function overQuotaAfterReserve(admin: SupabaseClient | Db, creatorId: string): Promise<string | null> {
  try {
    const { limits, planId } = await creatorStorageEntitlement(admin, creatorId)
    const used = await getCreatorTotalStorageUsage(admin, creatorId)
    return used > limits.storageQuotaBytes ? storageQuotaMessage(used, limits.storageQuotaBytes, planId) : null
  } catch {
    return null
  }
}

/**
 * Increment storage usage tracking on the creator record (denormalized counter).
 */
export async function updateCreatorStorageUsed(
  admin: SupabaseClient,
  creatorId: string,
): Promise<void> {
  const usedBytes = await getCreatorTotalStorageUsage(admin, creatorId)
  await admin
    .from("creators")
    .update({ storage_used_bytes: usedBytes })
    .eq("id", creatorId)
}

/**
 * OVER THE QUOTA, NO NEW UPLOADS ANYWHERE (wave 19). Pictures and videos that
 * go to the public buckets are not measured byte by byte (no row records
 * their size), but a store already at or over its quota (after a downgrade,
 * say) uploads nothing new through Storelib's routes until it has room again.
 * Nothing is deleted. Null when there is room, or when the creator or the
 * count could not be read (the measured uploads still decide); otherwise
 * what to say.
 */
export async function storageFullMessage(admin: SupabaseClient | Db, creatorId: string): Promise<string | null> {
  try {
    const { limits, planId } = await creatorStorageEntitlement(admin, creatorId)
    const used = await getCreatorTotalStorageUsage(admin, creatorId)
    if (used < limits.storageQuotaBytes) return null
    return `You are using ${formatBytes(used)} of ${formatBytes(limits.storageQuotaBytes)} on ${PLAN_CONFIG[planId].name}, so new uploads are paused. Remove files you no longer need${planId === "pro" ? "" : ", or upgrade for more room"}; nothing already uploaded is affected.`
  } catch {
    return null
  }
}

/** storageFullMessage for a signed in person's own store (their creator row), or null when they have none. */
export async function storageFullMessageForUser(admin: SupabaseClient | Db, userId: string): Promise<string | null> {
  try {
    const { data } = await admin.from("creators").select("id").eq("user_id", userId).maybeSingle()
    const id = (data as { id?: string } | null)?.id
    return id ? await storageFullMessage(admin, id) : null
  } catch {
    return null
  }
}
