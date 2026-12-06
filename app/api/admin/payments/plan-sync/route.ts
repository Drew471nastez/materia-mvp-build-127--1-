import { NextResponse } from "next/server"

import { adminFailure, requireAdmin } from "@/lib/admin/gate"
import { recordAdminAction } from "@/lib/admin/audit"
import { UUID_RE } from "@/lib/admin/platform-metrics"
import { createAdminClient } from "@/lib/supabase/admin"
import { syncCreatorPlanById } from "@/lib/billing/subscription-sync-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

/**
 * POST /api/admin/payments/plan-sync  { creatorId, dryRun? }
 *
 * The reconciliation for a missed webhook, from the admin: the creator's plan,
 * status, customer, subscription, period, cancellation and pending downgrade
 * synced from what Stripe says now (lib/billing/subscription-sync, the same
 * write the webhook makes). `dryRun` answers what would be written and writes
 * nothing. A real sync is on the admin audit log.
 */
export async function POST(req: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = (await req.json().catch(() => null)) as { creatorId?: unknown; dryRun?: unknown } | null
  const creatorId = typeof body?.creatorId === "string" ? body.creatorId.trim() : ""
  if (!UUID_RE.test(creatorId)) return NextResponse.json({ error: "No creator has this id." }, { status: 400, headers: NO_STORE })
  const dryRun = body?.dryRun === true
  try {
    const admin = createAdminClient()
    const plan = await syncCreatorPlanById(creatorId, { db: admin, dryRun })
    if (!plan) return NextResponse.json({ error: "No creator has this id." }, { status: 404, headers: NO_STORE })
    if (!dryRun) {
      await recordAdminAction(admin, {
        action: "creator_plan_synced",
        targetType: "creator",
        targetId: creatorId,
        detail: { outcome: plan.outcome, before: plan.before.plan, after: plan.planId, status: plan.status, subscription: plan.chosenSubscriptionId },
      })
    }
    return NextResponse.json(
      {
        dryRun,
        outcome: plan.outcome,
        planId: plan.planId,
        status: plan.status,
        subscription: plan.chosenSubscriptionId,
        before: { plan: plan.before.plan, status: plan.before.status },
        changes: { creator: plan.creatorUpdate, subscriptionRow: plan.subscriptionUpsert ? true : false },
      },
      { headers: NO_STORE },
    )
  } catch (e) {
    return adminFailure("plan sync", e, "Stripe or the database did not answer. Nothing was written.")
  }
}
