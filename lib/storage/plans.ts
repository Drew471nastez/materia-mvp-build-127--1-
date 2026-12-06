/**
 * Plan-based storage configuration.
 * Defines upload limits, quotas, and download rules per plan tier.
 */

export const STORAGE_BUCKET = "digital-products" // single private bucket for all digital files
export const PUBLIC_BUCKET = "lead-form-files-v2" // public bucket for thumbnails/images
export const BUCKET_FILE_SIZE_LIMIT = 0 // 0 = no bucket-level limit (disables the check in Supabase Storage; only project-level global limit applies)

/**
 * The private buckets a paid file can live in: digital-products today,
 * product-files and digital-assets for files uploaded before it. A signed
 * download URL is only ever made for one of these, whatever a row says.
 */
export const DIGITAL_BUCKETS = [STORAGE_BUCKET, "product-files", "digital-assets"] as const

/** Global hard ceiling — effectively unlimited; actual limits are plan-based. */
export const MAX_FILE_SIZE_BYTES = Number.MAX_SAFE_INTEGER

import { ENTITLING_STATUSES, normalizePlanId, PLAN_CONFIG, type StoredPlanId } from "@/lib/billing/plan-config"

export type PlanId = StoredPlanId

export interface PlanLimits {
  storageQuotaBytes: number
  maxFileSizeBytes: number
  maxDownloadsPerLink: number
  linkExpiryDays: number
  maxFilesPerProduct: number
  rateLimit: { uploadsPerHour: number; downloadsPerHour: number }
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: {
    /* Quotas come from lib/billing/plan-config (wave 19): Free 5 GB (was 1 GB), Grow 10 GB, Pro 25 GB for new subscribers; see storageQuotaFor for those who keep more. */
    storageQuotaBytes: PLAN_CONFIG.free.storageBytes,
    maxFileSizeBytes: 10 * 1024 * 1024 * 1024, // 10 GB
    maxDownloadsPerLink: 10,
    linkExpiryDays: 30,
    maxFilesPerProduct: 20,
    rateLimit: { uploadsPerHour: 150, downloadsPerHour: 500 },
  },
  growth: {
    storageQuotaBytes: PLAN_CONFIG.growth.storageBytes,
    maxFileSizeBytes: 10 * 1024 * 1024 * 1024, // 10 GB: the per-file ceiling on every plan (lib/storage/security MAX_DIGITAL_PRODUCT_FILE_SIZE)
    maxDownloadsPerLink: 100,
    linkExpiryDays: 90,
    maxFilesPerProduct: 100,
    rateLimit: { uploadsPerHour: 500, downloadsPerHour: 5000 },
  },
  pro: {
    storageQuotaBytes: PLAN_CONFIG.pro.storageBytes,
    maxFileSizeBytes: 10 * 1024 * 1024 * 1024, // 10 GB, the same ceiling
    maxDownloadsPerLink: 9999,
    linkExpiryDays: 365,
    maxFilesPerProduct: 100,
    rateLimit: { uploadsPerHour: 1000, downloadsPerHour: 10000 },
  },
}

/**
 * WHO KEEPS THE BIGGER STORAGE (wave 19, the owner). A creator who was
 * paying for Grow (25 GB) or Pro (100 GB) before W19_CUTOVER_AT keeps that
 * quota for as long as they stay subscribed on that plan; new subscribers get
 * Grow 10 GB and Pro 25 GB. Nothing is ever deleted either way.
 *
 * The decision needs the snapshot run-now part 478 takes from data that
 * exists today (table storage_grandfather: the creator, the plan they were
 * paying for and THE STRIPE SUBSCRIPTION they paid with). It holds only while
 * all three still match:
 *   - the creator's current plan is the snapshot's plan (a move to the other
 *     plan, up or down, ends it: they get that plan's new quota),
 *   - their status still entitles (active or trialing),
 *   - their subscription is the same Stripe subscription (cancelling and
 *     subscribing again makes a new one, so it cannot be regained that way).
 * Nobody can write the table but the server, so it cannot be gamed from the
 * browser.
 *
 *   grandfather === undefined  the snapshot could not be read (part 478 not
 *                              run yet, or the read failed): the bigger quota
 *                              is kept for a paid plan, so a paying customer
 *                              is never cut below what they bought because a
 *                              table is missing. Generous to a new subscriber
 *                              for that window, never harmful.
 *   grandfather === null       read, and this creator is not in it: new quota.
 */
export interface StorageGrandfather {
  planId: string
  stripeSubscriptionId: string | null
}

export function storageGrandfathered(input: {
  planId: string | null | undefined
  status?: string | null
  stripeSubscriptionId?: string | null
  grandfather: StorageGrandfather | null | undefined
}): boolean {
  const plan = normalizePlanId(input.planId)
  if (plan === "free" || PLAN_CONFIG[plan].grandfatheredStorageBytes == null) return false
  /* The one status rule (lib/billing/plan-config ENTITLING_STATUSES): past_due keeps a grandfathered quota while Stripe retries. */
  const status = (input.status || "active").toLowerCase()
  if (!(ENTITLING_STATUSES as readonly string[]).includes(status)) return false
  if (input.grandfather === undefined) return true
  if (input.grandfather === null) return false
  if (normalizePlanId(input.grandfather.planId) !== plan) return false
  const snap = input.grandfather.stripeSubscriptionId
  return !!snap && !!input.stripeSubscriptionId && snap === input.stripeSubscriptionId
}

/** The storage quota in bytes for a creator, with the grandfather rule above. */
export function storageQuotaFor(input: Parameters<typeof storageGrandfathered>[0]): number {
  const plan = normalizePlanId(input.planId)
  const c = PLAN_CONFIG[plan]
  return storageGrandfathered(input) && c.grandfatheredStorageBytes != null ? c.grandfatheredStorageBytes : c.storageBytes
}

/**
 * The limits for a stored plan id. Case and spacing are ignored, "grow" is
 * Grow and "professional", an id from before the plans were renamed, is Pro
 * (lib/billing/plan-config normalizePlanId). Anything unknown is Free.
 *
 * `grandfather` is the storage_grandfather snapshot for the creator
 * (storageGrandfathered above). Left out, the snapshot is unknown and a paid
 * plan keeps its pre-wave-19 quota (Grow 25 GB, Pro 100 GB), exactly as
 * before: callers that know the snapshot pass it.
 */
export function getPlanLimits(
  planId: string | null | undefined,
  grandfather?: { status?: string | null; stripeSubscriptionId?: string | null; grandfather: StorageGrandfather | null | undefined },
): PlanLimits {
  const id = normalizePlanId(planId)
  const base = PLAN_LIMITS[id] ?? PLAN_LIMITS.free
  const quota = storageQuotaFor({ planId: id, status: grandfather?.status, stripeSubscriptionId: grandfather?.stripeSubscriptionId, grandfather: grandfather ? grandfather.grandfather : undefined })
  return quota === base.storageQuotaBytes ? base : { ...base, storageQuotaBytes: quota }
}

/**
 * Check if a file type is allowed for upload.
 * Policy: allow ANY file type — dangerous types are blocked by the security scanner
 * in validation.ts / security.ts (extension blocklist + magic byte analysis).
 */
export function isAllowedFileType(_mimeType: string): boolean {
  return true
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const k = 1024
  const sizes = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}
