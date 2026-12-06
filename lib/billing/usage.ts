import "server-only"

/**
 * ===========================================================================
 *  WHAT A STORE USES OF ITS PLAN, FOR THE BILLING TAB (wave 19)
 * ===========================================================================
 * Read from the same places the limits are enforced, never estimated:
 *
 *   websites  the store's rows in `sites`, as lib/sites/projects counts them
 *             before a new site, against lib/sites/plan siteLimits maxSites
 *   storage   lib/storage/quota getCreatorStorageUsage (the uploads' sum),
 *             against the plan's quota with the storage grandfather rule
 *             (lib/storage/plans getPlanLimits + grandfather-server)
 *   AI edits  `site_agent_runs` since the 1st of the month (UTC), on
 *             Storelib's AI only (runs on the creator's own AI key are
 *             theirs), as lib/sites/agent/run monthlyQuotaError counts them
 *
 * Each part is null when it could not be read: the tab then leaves that line
 * out rather than showing a number nobody measured.
 */
import { siteLimits, type SitePlan } from "@/lib/sites/plan"
import { getPlanLimits } from "@/lib/storage/plans"
import { getCreatorStorageUsage } from "@/lib/storage/quota"
import { storageGrandfatherInput } from "@/lib/storage/grandfather-server"
import { effectivePlanForStatus } from "./subscription-state"

type Db = { from: (table: string) => any; rpc?: (...args: any[]) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export interface BillingUsage {
  websites: { used: number; limit: number } | null
  storage: { usedBytes: number; limitBytes: number; remainingBytes: number } | null
  ai: { used: number; limit: number; remaining: number; resetsAt: string } | null
}

/** The first moment of next month, UTC: when the AI allowance starts again. */
export function aiAllowanceResetsAt(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString()
}

function monthStart(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

/**
 * The store's usage of its effective plan (the stored plan through the one
 * status rule, lib/billing/subscription-state effectivePlanForStatus, or an
 * admin's override when the caller passes it as `planId` with status active).
 */
export async function loadBillingUsage(db: Db, creatorId: string, plan: { planId: string | null; status: string | null }): Promise<BillingUsage> {
  const effective = effectivePlanForStatus(plan.planId, plan.status)
  const limits = siteLimits(effective as SitePlan)

  /* Each part on its own: one that throws is null, never the whole answer. */
  const settle = async <T,>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read()
    } catch {
      return null
    }
  }

  const websites = settle(async () => {
    const { count, error } = await db.from("sites").select("id", { count: "exact", head: true }).eq("creator_id", creatorId)
    if (error) return null
    return { used: count ?? 0, limit: limits.maxSites }
  })

  const storage = settle(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const usedBytes = await getCreatorStorageUsage(db as any, creatorId)
    const gf = (await settle(() => storageGrandfatherInput(db, creatorId))) ?? { grandfather: undefined, stripeSubscriptionId: undefined }
    const limitBytes = getPlanLimits(effective, { status: plan.status, stripeSubscriptionId: gf.stripeSubscriptionId ?? null, grandfather: gf.grandfather }).storageQuotaBytes
    return { usedBytes, limitBytes, remainingBytes: Math.max(0, limitBytes - usedBytes) }
  })

  const ai = settle(async () => {
    const { count, error } = await db
      .from("site_agent_runs")
      .select("id", { count: "exact", head: true })
      .eq("creator_id", creatorId)
      .gte("created_at", monthStart())
      .not("provider", "like", "own:%")
    if (error) return null
    const used = count ?? 0
    return { used, limit: limits.aiEditsPerMonth, remaining: Math.max(0, limits.aiEditsPerMonth - used), resetsAt: aiAllowanceResetsAt() }
  })

  const [w, s, a] = await Promise.all([websites, storage, ai])
  return { websites: w, storage: s, ai: a }
}
