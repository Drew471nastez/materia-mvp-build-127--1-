import "server-only"

import type { StorageGrandfather } from "./plans"

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (table: string) => any }

/**
 * A creator's storage grandfather snapshot (run-now part 478, table
 * storage_grandfather; the rule is lib/storage/plans.ts storageGrandfathered).
 *
 *   undefined  unknown: the table is missing (part 478 not run) or the read
 *              failed. lib/storage/plans then keeps a paid plan's old, bigger
 *              quota, so a paying customer is never cut short by an outage.
 *   null       read: this creator is not in the snapshot (new quotas).
 *
 * Read with the service role: the table has no policy for anyone else.
 */
export async function readStorageGrandfather(db: Db, creatorId: string): Promise<StorageGrandfather | null | undefined> {
  if (!creatorId) return null
  try {
    const { data, error } = await db.from("storage_grandfather").select("plan_id, stripe_subscription_id").eq("creator_id", creatorId).maybeSingle()
    if (error) return undefined
    if (!data) return null
    const row = data as { plan_id: string; stripe_subscription_id: string | null }
    return { planId: row.plan_id, stripeSubscriptionId: row.stripe_subscription_id }
  } catch {
    return undefined
  }
}

/** The creator's current Stripe subscription id (subscriptions row), for the grandfather match. Undefined when it could not be read. */
export async function readCurrentSubscriptionId(db: Db, creatorId: string): Promise<string | null | undefined> {
  try {
    const { data, error } = await db.from("subscriptions").select("stripe_subscription_id").eq("creator_id", creatorId).maybeSingle()
    if (error) return undefined
    return (data as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id ?? null
  } catch {
    return undefined
  }
}

/**
 * Both reads, ready for lib/storage/plans getPlanLimits(planId, { status, ...this }).
 * Either read failing makes the snapshot unknown (undefined), never "not
 * grandfathered": an outage must not shrink a paying customer's quota.
 */
export async function storageGrandfatherInput(db: Db, creatorId: string): Promise<{ grandfather: StorageGrandfather | null | undefined; stripeSubscriptionId: string | null | undefined }> {
  const [grandfather, stripeSubscriptionId] = await Promise.all([readStorageGrandfather(db, creatorId), readCurrentSubscriptionId(db, creatorId)])
  if (grandfather === undefined || stripeSubscriptionId === undefined) return { grandfather: undefined, stripeSubscriptionId }
  return { grandfather, stripeSubscriptionId }
}
