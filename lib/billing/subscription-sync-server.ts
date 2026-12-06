import "server-only"

/**
 * The plan sync (lib/billing/subscription-sync.ts) wired to the platform's
 * Stripe key and the service role: the Stripe webhook, the checkout return
 * (app/api/billing/checkout/status), the Billing tab's reconciliation of a
 * stale plan and the admin's reconcile button all call this one.
 */
import { stripe } from "@/lib/stripe"
import { createAdminClient } from "@/lib/supabase/admin"
import { recordPaidPlan } from "./plan-override"
import { invalidateBillingRead } from "./subscription-reader"
import {
  customerMatchesCreator,
  stripeListForSync,
  syncCreatorFromStripe,
  WEBHOOK_STRIPE_TIMEOUT_MS,
  type CreatorBilling,
  type SyncDeps,
  type SyncPlan,
} from "./subscription-sync"

type Db = { from: (table: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export function platformSyncDeps(db: Db = createAdminClient()): SyncDeps {
  return {
    db,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    listSubscriptions: stripeListForSync((params, options) => stripe.subscriptions.list(params, options) as any),
    clearPendingPlan: async (id, metadata) => {
      await stripe.subscriptions.update(id, { metadata: { ...metadata, pending_plan_id: "" } }, { timeout: WEBHOOK_STRIPE_TIMEOUT_MS })
    },
    recordPaidPlan: (creatorId, planId, status) => recordPaidPlan(db, creatorId, planId, status),
    log: (message, detail) => console.log(message, detail ?? ""),
  }
}

/** Reads the creator's billing rows and syncs them from Stripe. Null when there is no such creator. Throws when Stripe or the database did not answer. */
export async function syncCreatorPlanById(
  creatorId: string,
  opts: { db?: Db; extraCustomers?: readonly (string | null | undefined)[]; dryRun?: boolean; requireCustomer?: string | null } = {},
): Promise<SyncPlan | null> {
  const db = opts.db ?? createAdminClient()
  const { data: c, error } = await db.from("creators").select("id, stripe_customer_id, subscription_plan_id, subscription_status").eq("id", creatorId).maybeSingle()
  if (error) throw new Error(`creators read failed: ${error.message}`)
  if (!c) return null
  const { data: row, error: rowError } = await db
    .from("subscriptions")
    .select("stripe_subscription_id, stripe_customer_id, plan_id, status, cancel_at_period_end")
    .eq("creator_id", creatorId)
    .maybeSingle()
  if (rowError) throw new Error(`subscriptions read failed: ${rowError.message}`)
  const creator: CreatorBilling = { ...(c as Omit<CreatorBilling, "row">), row: (row as CreatorBilling["row"]) ?? null }
  /* A checkout or event naming this creator on a customer that is not theirs is not synced (lib/billing/subscription-sync customerMatchesCreator). */
  if (opts.requireCustomer !== undefined && !customerMatchesCreator(creator, opts.requireCustomer)) {
    console.warn("[Subscription sync] a customer that is not the creator's; nothing written", { creatorId })
    return null
  }
  const plan = await syncCreatorFromStripe(platformSyncDeps(db), creator, { extraCustomers: opts.extraCustomers, dryRun: opts.dryRun })
  if (!opts.dryRun) for (const customer of [creator.stripe_customer_id, ...plan.customersRead]) invalidateBillingRead(customer)
  return plan
}

/*
  RECONCILE ON READ, AT MOST EVERY TEN MINUTES PER CREATOR. The Billing tab
  notices when Stripe and the stored plan disagree (a webhook missed or
  late). It then syncs once, in the background of that read; a second read
  inside the window does not ask again. Per server instance.
*/
const RECONCILE_EVERY_MS = 10 * 60_000
const lastReconcile = new Map<string, number>()

export function shouldReconcile(creatorId: string, now: number = Date.now()): boolean {
  const at = lastReconcile.get(creatorId)
  if (at !== undefined && now - at < RECONCILE_EVERY_MS) return false
  if (lastReconcile.size > 5_000) lastReconcile.clear()
  lastReconcile.set(creatorId, now)
  return true
}

/** Syncs a creator whose stored plan drifted from Stripe's. Never throws: a failure is logged and the next window tries again. */
export async function reconcileDriftedCreator(creatorId: string): Promise<SyncPlan | null> {
  if (!shouldReconcile(creatorId)) return null
  try {
    const plan = await syncCreatorPlanById(creatorId)
    console.log("[Billing reconcile] stored plan synced from Stripe", { creatorId, outcome: plan?.outcome ?? "no_creator", changed: !!plan?.creatorUpdate })
    return plan
  } catch (error) {
    console.warn("[Billing reconcile] not synced", { creatorId, error: error instanceof Error ? error.message : String(error) })
    return null
  }
}
