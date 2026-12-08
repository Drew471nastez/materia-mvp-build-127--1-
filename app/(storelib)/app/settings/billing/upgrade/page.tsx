import { redirect, unstable_rethrow } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { loadSubscriptionView } from "@/lib/billing/subscription-reader"
import { ENTITLED_STATUSES } from "@/lib/billing/subscription-state"
import { effectivePlanId, readPlanOverride } from "@/lib/billing/plan-override"
import { UpgradePageClient } from "@/components/app/billing/upgrade-page-client"
import { teamPageStore } from "@/lib/team/server"
import { TeamAreaClosed } from "@/components/app/team-area-closed"
import { planRow, withCodePrice } from "@/lib/billing/plans"
import { dataOrThrow, isServiceUnavailable } from "@/lib/net/service-error"
import { requestPlanCurrency } from "@/lib/billing/currency-server"
import { parsePlanCurrency, type PlanCurrency } from "@/lib/billing/currency"
import { toStoredPlanId } from "@/lib/billing/plan-config"

/* The three plans, from the one plan table (lib/billing/plans planRow, wave 19): never a copy of their own. */
const FREE_PLAN = planRow("free")
const GROWTH_PLAN = planRow("growth")
const PRO_PLAN = planRow("pro")

const FALLBACK_PLANS = [FREE_PLAN, GROWTH_PLAN, PRO_PLAN]

export default async function UpgradePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient()
  /* Wave 19: ?plan=grow|pro (the plan a pricing page sent them for, kept through login) and ?currency=usd|eur|gbp, each checked; anything else is ignored. */
  const params = (await searchParams) ?? {}
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const askedPlan = toStoredPlanId(first(params.plan))
  const intendedPlanId = askedPlan === "growth" || askedPlan === "pro" ? askedPlan : null
  const checkoutCanceled = first(params.checkout) === "canceled"
  let currency: PlanCurrency = (await requestPlanCurrency(first(params.currency))).currency
  let currencyFixed = false
  let subscribedInterval: "month" | "year" | null = null

  /* Round 42: changing the plan is the owner's, or a team member's with Change billing, working in the store (lib/team/money). The change routes ask again. */
  const access = await teamPageStore("billing_manage")
  if (access.kind === "signed_out") return null
  if (access.kind === "denied") return <TeamAreaClosed area="billing_manage" store={access.acting.name} permissions={access.acting.permissions} />

  let plans = FALLBACK_PLANS
  let currentPlanId = "free"
  let hasActiveSubscription = false
  let pendingPlanId: string | null = null
  let cancelAtPeriodEnd = false

  try {
    /* A read that failed throws (round rel2-auth): it was "no store", and a seller was sent to /sell. */
    const creator = dataOrThrow(
      "upgrade creator", // i18n-ignore: a label for the log
      await createAdminClient()
        .from("creators")
        .select("id, subscription_plan_id, subscription_status, stripe_customer_id")
        .eq(access.kind === "store" ? "id" : "user_id", access.kind === "store" ? access.creatorId : access.userId)
        .maybeSingle(),
    )

    if (!creator) {
      redirect("/sell")
    }

    // Fetch plans
    const { data: dbPlans } = await supabase
      .from("subscription_plans")
      .select("*")
      .eq("is_active", true)
      .order("price_cents", { ascending: true })

    if (dbPlans && dbPlans.length > 0) {
      /* At the price checkout charges (lib/billing/plans withCodePrice): a stored row still saying $29 never reaches the page. */
      plans = dbPlans.map(withCodePrice)
    }

    /* Through the shared billing reader (lib/billing/subscription-reader.ts): cached, single flight, bounded, and the
       stored plan when Stripe does not answer. A past_due or trialing subscription is a subscription here too, so this
       page never offers a second checkout to someone already paying. */
    const view = await loadSubscriptionView(createAdminClient(), creator)
    currentPlanId = view.planId
    hasActiveSubscription = !!view.subscription && ENTITLED_STATUSES.has(view.subscription.status)
    pendingPlanId = hasActiveSubscription ? view.subscription?.pending_plan_id ?? null : null
    cancelAtPeriodEnd = hasActiveSubscription && view.subscription?.cancel_at_period_end === true
    /* A subscriber's currency is their subscription's, for life (Stripe never changes it). */
    const subCurrency = hasActiveSubscription ? parsePlanCurrency(view.subscription?.currency) : null
    if (subCurrency) {
      currency = subCurrency
      currencyFixed = true
    }
    /* A subscriber changes plan at the interval they pay (app/api/billing/subscription/change), so the cards show it. */
    if (hasActiveSubscription && view.subscription?.interval === "year") subscribedInterval = "year"
    /* A plan set from /admin is the plan, whatever Stripe sells them (lib/billing/plan-override.ts). */
    currentPlanId = effectivePlanId(currentPlanId, await readPlanOverride(createAdminClient(), creator.id))
  } catch (error) {
    /* redirect("/sell") throws Next's own error: it goes on to Next, not into this catch's fallback. */
    unstable_rethrow(error)
    console.error("Upgrade page data loading error:", error)
    /*
      Round rel2-auth: the store or its plan could not be read. Drawn anyway, this page showed a paying store as Free
      with every plan on offer, a second checkout included. The page's boundary says Try again instead.
    */
    if (isServiceUnavailable(error)) throw error
  }

  return (
    <UpgradePageClient
      plans={plans}
      currentPlanId={currentPlanId}
      hasActiveSubscription={hasActiveSubscription}
      pendingPlanId={pendingPlanId}
      cancelAtPeriodEnd={cancelAtPeriodEnd}
      currency={currency}
      currencyFixed={currencyFixed}
      subscribedInterval={subscribedInterval}
      intendedPlanId={intendedPlanId}
      checkoutCanceled={checkoutCanceled}
    />
  )
}
