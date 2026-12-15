"use client"

import type React from "react"
import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Loader2, X } from "lucide-react"
import { inSettingsFlow, settingsReturnHref } from "@/lib/ui/app-navigation"
import { expectTraversal, pathStepsBack, previousPath, stepsOutOf } from "@/lib/navigation/in-app-history"
import { billingFromPlans } from "@/lib/billing/plans-exit"
import { startNavigationLoading } from "@/components/app/navigation-loading-bar"
import { moveLayer } from "@/components/app/page-layer"
import { backThen } from "@/lib/navigation/go-back"
import { isNativeApp } from "@/lib/native-bridge"
import { StorelibLogo } from "@/components/brand/storelib-logo"
import { planCardPrice, type PlanCardAction } from "@/components/billing/plan-cards"
/*
  ROUND 58, THE OWNER: the cards, the buttons, the compare table and the
  questions "must match the public pricing page", from the same components
  and the same data, "so the two can never disagree on prices or features".
  So this page draws /pricing's own sections: PricingSection (the heading,
  the cards from lib/billing/plans OFFERED_PLANS and pricing-lines, the
  Monthly and Yearly pill, Contact sales), ComparePlans with its Compare all
  features link (planComparison), and FaqSection. Only the buttons' actions
  are this page's: checkout, a plan change, the current plan.
*/
import { PricingSection } from "@/components/marketing/pricing-section"
import { ComparePlans, CompareLink } from "@/app/(storelib)/(marketing)/pricing/compare-plans"
import { FaqSection } from "@/components/marketing/faq-section"
import { offeredPlan, type OfferedPlanId } from "@/lib/billing/plans"
import { tt } from "@/lib/i18n/text"
import { planPricing, type PlanCurrency } from "@/lib/billing/currency"
import { PlanIntervalSwitch, choosePlanInterval, currentPlanInterval, usePlanInterval } from "@/components/billing/plan-interval"
import { getStripePromise } from "@/components/checkout/parts/stripe-loader"

/** Where Back goes: the Billing tab this page was opened from. */
const BILLING_HREF = "/app/settings?tab=billing"

interface UpgradePageClientProps {
  plans: any[]
  currentPlanId: string
  hasActiveSubscription: boolean
  pendingPlanId?: string | null
  cancelAtPeriodEnd?: boolean
  /**
   * Wave 19: the currency a checkout here is sold in (lib/billing/currency: the visitor's choice, country or
   * language, else USD; a subscriber's own, which never changes, when they already pay), the plan the visitor
   * came for (?plan=grow from a pricing page, through login), and whether they just backed out of Checkout.
   */
  currency?: PlanCurrency
  currencyFixed?: boolean
  /** A subscriber's own interval (the owner, 2026-12): a plan change keeps it, so the cards show it and there is no switch. */
  subscribedInterval?: "month" | "year" | null
  intendedPlanId?: "growth" | "pro" | null
  checkoutCanceled?: boolean
}

export function UpgradePageClient({
  plans,
  currentPlanId,
  hasActiveSubscription,
  pendingPlanId,
  cancelAtPeriodEnd = false,
  currency: initialCurrency = "usd",
  currencyFixed = false,
  subscribedInterval = null,
  intendedPlanId = null,
  checkoutCanceled = false,
}: UpgradePageClientProps) {
  const router = useRouter()
  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /*
    THE CURRENCY IS THE VISITOR'S OWN (the owner, 2026-12: "it should be automatic in the backend, based on the
    country"): the server picks it from where they are (lib/billing/currency resolvePlanCurrency), a subscriber's
    is their subscription's. There is no USD / EUR / GBP switcher any more.
  */
  const currency: PlanCurrency = initialCurrency
  void currencyFixed
  const pricing = planPricing(currency)
  const interval = usePlanInterval()

  /* A subscriber sees the interval they pay; the switch is for somebody choosing a first plan. */
  useEffect(() => {
    if (subscribedInterval) choosePlanInterval(subscribedInterval)
  }, [subscribedInterval])

  // Listen for in-app browser tab closing (native Capacitor)
  // When user finishes Stripe checkout and the tab closes,
  // navigate to billing page to show success/updated plan
  useEffect(() => {
    if (!isNativeApp()) return
    let cleanup: (() => void) | undefined
    import("@capacitor/browser")
      .then(({ Browser }) => {
        const listener = Browser.addListener("browserFinished", () => {
          // Tab closed — user either completed payment or cancelled
          // Navigate to billing to show latest status
          setLoading(null)
          router.push("/app/settings?tab=billing")
        })
        cleanup = () => { listener.then(h => h.remove()) }
      })
      .catch(() => {})
    return () => { cleanup?.() }
  }, [router])


  const handleUpgrade = async (planId: string) => {
    if (planId === currentPlanId || loading) return
    setLoading(planId)
    setError(null)

    try {
      if (planId === "free") {
        const response = await fetch("/api/billing/subscription/cancel", { method: "POST" })
        if (!response.ok) {
          const err = await response.json()
          throw new Error(err.error || tt("Failed to cancel subscription"))
        }
        router.push("/app/settings?tab=billing&success=1")
        return
      }

      if (hasActiveSubscription) {
        // Change plan
        const response = await fetch("/api/billing/subscription/change", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newPlanId: planId }),
        })
        let result = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(result.error || tt("Failed to change plan"))
        }
        /*
          The bank wants to confirm the upgrade's payment (3-D Secure). Until it does, Stripe holds the change
          (pending_if_incomplete) and the plan has not changed: Stripe's own window, then the server finishes the
          upgrade only once Stripe shows it paid (lib/billing/plan-upgrade). It used to report success here.
        */
        if (result.needsAction?.clientSecret) {
          const stripe = await getStripePromise()
          const confirmed = stripe ? await stripe.confirmCardPayment(result.needsAction.clientSecret) : null
          if (!confirmed || confirmed.error) {
            throw new Error(`${confirmed?.error?.message ?? tt("Your bank did not approve the payment.")} ${tt("Your plan did not change.")}`)
          }
          const finished = await fetch("/api/billing/subscription/change", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newPlanId: planId, finish: true }) })
          result = await finished.json().catch(() => ({}))
          if (!finished.ok) throw new Error(result.error || tt("Failed to change plan"))
        }
        router.push("/app/settings?tab=billing&success=1")
      } else {
        // Create new subscription - redirect to Stripe Checkout
        const origin = window.location.origin
        /* The plan and the currency only; the server picks the price and the customer, and comes back with Stripe's session id (lib/billing/checkout-session). */
        const response = await fetch("/api/billing/subscription/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planId,
            currency,
            interval: currentPlanInterval(),
            successUrl: `${origin}/app/settings?tab=billing&checkout=success`,
            cancelUrl: `${origin}/app/settings/billing/upgrade?checkout=canceled`,
          }),
        })
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || tt("Failed to create checkout session"))
        }
        const { checkoutUrl } = data
        if (checkoutUrl) {
          if (isNativeApp()) {
            // Native: open Stripe checkout in an in-app browser tab
            // iOS → SFSafariViewController, Android → Chrome Custom Tab
            // These appear as an overlay tab within the app, not the full browser
            try {
              const { Browser } = await import("@capacitor/browser")
              await Browser.open({
                url: checkoutUrl,
                toolbarColor: "#ffffff",
                presentationStyle: "popover",
              })
            } catch {
              // Fallback: redirect in same webview
              window.location.href = checkoutUrl
            }
            return // Don't clear loading — browser tab is open
          }
          // Web: redirect in same tab — Stripe redirects back after payment
          window.location.href = checkoutUrl
          return
        }
      }
    } catch (err: any) {
      setError(err.message || tt("An error occurred"))
    } finally {
      setLoading(null)
    }
  }

  /**
   * Three plans are offered: Free, Pro (internal id "growth") and Scale
   * (internal id "pro", the $99 plan, on sale again). The current plan is
   * found in the full list to decide which way a change goes.
   */
  const currentPlan = plans.find((p: any) => p.id === currentPlanId)
  const currentPriceCents = currentPlan?.price_cents ?? (currentPlanId === "free" ? 0 : null)

  const actionFor = (id: OfferedPlanId): PlanCardAction => {
    const offered = offeredPlan(id)
    const priceCents = plans.find((p: any) => p.id === id)?.price_cents ?? offered.priceCents
    const isCurrentPlan = id === currentPlanId
    const isPendingPlan = id === pendingPlanId
    const isFree = id === "free"
    const isDowngrade = currentPriceCents !== null && priceCents < currentPriceCents
    const isUpgrade = currentPriceCents !== null && priceCents > currentPriceCents

    let label: string
    if (isCurrentPlan) label = "Current plan"
    else if (isPendingPlan) label = isFree ? "Downgrade scheduled" : "Switch scheduled"
    else if (cancelAtPeriodEnd && isFree) label = "Cancellation scheduled"
    else if (isDowngrade) label = `Downgrade to ${offered.name}`
    else if (hasActiveSubscription) label = `Upgrade to ${offered.name}`
    else label = `Get ${offered.name}`

    const settled = isCurrentPlan || (cancelAtPeriodEnd && isFree) || (isPendingPlan && !isUpgrade)
    return {
      label,
      onClick: () => handleUpgrade(id),
      settled,
      current: isCurrentPlan,
      disabled: loading !== null,
      loading: loading === id,
    }
  }

  /*
    The compare table's buttons do what the cards' do, in words that fit its
    narrow columns on a phone: /pricing's own "Get Grow" and "Get Pro", and
    "Current plan" or "Scheduled" where the card's button is settled.
  */
  const compareActionFor = (id: OfferedPlanId): PlanCardAction => {
    const card = actionFor(id)
    const name = offeredPlan(id).name
    const label = card.current ? tt("Current plan") : card.settled ? tt("Scheduled") : /^Downgrade/.test(card.label) ? tt("Move to {name}", { name }) : tt("Get {name}", { name })
    return { ...card, label }
  }

  return (
    <div
      data-upgrade-page=""
      /* One number for the bar's height, read by the bar and by the compare table's plan row that sticks under it (--pz-head). */
      className="min-h-full bg-white [--upgrade-bar:56px] [--pz-head:var(--upgrade-bar)] sm:[--upgrade-bar:64px]"
    >
      <style href="upgrade-r58" precedence="default">{UPGRADE_CSS}</style>
      <UpgradeBar />

      <div
        data-upgrade-body=""
        className="pb-[env(safe-area-inset-bottom,0px)] transition-opacity duration-200"
      >
        {error && (
          <div role="alert" className="mx-4 mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-900 sm:mx-auto sm:max-w-xl">
            {error}
          </div>
        )}

        {checkoutCanceled && !error ? (
          <p role="status" data-upgrade-checkout-canceled="" className="mx-4 mt-6 rounded-xl border border-[#e5e7eb] bg-[#fafafa] p-4 text-[13px] text-[#374151] sm:mx-auto sm:max-w-xl">
            {tt("Checkout was canceled. Nothing was charged.")}
          </p>
        ) : null}

        {/* The plan the visitor came here for (?plan=grow from a pricing page, kept through login): one press away, never started on its own. */}
        {intendedPlanId && intendedPlanId !== currentPlanId && !hasActiveSubscription ? (
          <div data-upgrade-intended="" className="mx-4 mt-6 flex flex-col items-start gap-3 rounded-xl border border-[#ede9fe] bg-[#f5f3ff] p-4 text-[13px] text-[#374151] sm:mx-auto sm:max-w-xl sm:flex-row sm:items-center sm:justify-between">
            <span>
              {interval === "year"
                ? tt("Continue with {name} at {amount} a year.", { name: offeredPlan(intendedPlanId).name, amount: planCardPrice(intendedPlanId, currency, "year") })
                : tt("Continue with {name} at {amount} a month.", {
                    name: offeredPlan(intendedPlanId).name,
                    amount: pricing.plans.find((p) => p.storedId === intendedPlanId)?.formatted ?? "",
                  })}
            </span>
            <button
              type="button"
              onClick={() => void handleUpgrade(intendedPlanId)}
              disabled={loading !== null}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#1a1a2e] px-3.5 text-[13px] font-semibold text-white disabled:opacity-60"
            >
              {loading === intendedPlanId ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              {tt("Continue to checkout")}
            </button>
          </div>
        ) : null}

        {/* /pricing's plans section, with this page's actions and /pricing?source=upgrade's own heading and line. */}
        <PricingSection
          headingLevel={1}
          hideDetailsLink
          headingOverride={tt("Choose a plan")}
          /* The owner, 2026-12: one short, quiet line under "Choose a plan" (it had none). */
          subtitleOverride={tt("Start free. Change or cancel anytime.")}
          quietSubtitle
          actions={{ free: actionFor("free"), growth: actionFor("growth"), pro: actionFor("pro") }}
          lead={currentPlanId === "free" ? "growth" : undefined}
          /* Round 60: where /pricing's three across would cut "Downgrade to Free" (768px), the sideways row at /pricing's card width (components/billing/plan-cards FIT). */
          fit="page"
          /* Wave 19 surfaces: the cards and the table show this page's currency (the stopgap line of prices above them is gone). */
          currency={currency}
          cardsCenter={hasActiveSubscription ? undefined : <PlanIntervalSwitch />}
          cardsAside={<CompareLink />}
        />
        <ComparePlans actions={{ free: compareActionFor("free"), growth: compareActionFor("growth"), pro: compareActionFor("pro") }} currency={currency} />
        <FaqSection editorial />
      </div>
    </div>
  )
}

/*
  THE BAR, ITS OWN COMPONENT (round 58). A press on X or Billing changes only
  the bar (the spinner in X); the page under it goes quiet through CSS
  (UPGRADE_CSS, :has([data-leaving])), so the press never draws the cards,
  the compare table and the questions again. At a quarter of a phone's speed
  that drawing was a long task between the press and the drop.
*/
function UpgradeBar() {
  const router = useRouter()
  /* Back was pressed: said at once on the button and the page, whatever the page behind takes to arrive. */
  const [leaving, setLeaving] = useState(false)

  /* Billing is where Back goes when there is no page behind this one: fetched ahead, so the link lands at once. */
  useEffect(() => {
    router.prefetch("/app/settings?tab=billing")
    router.prefetch(settingsReturnHref())
  }, [router])

  /* Still here after a Back (restored from the browser's cache, or a navigation that never left): the page comes back to life. */
  useEffect(() => {
    if (!leaving) return
    const reset = () => setLeaving(false)
    const timer = window.setTimeout(reset, 8000)
    window.addEventListener("pageshow", reset)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("pageshow", reset)
    }
  }, [leaving])

  /**
   * BACK IS BACK.
   *
   * It used to fade this page out and then push Billing 180ms later, which
   * put a new entry on the history: Back from Billing then came here again,
   * and the phone's back gesture and this button went to different places.
   *
   * Now, when the page before this one is an /app page, Back is the
   * browser's back: the same entry, where you were on it, with no wait in
   * front of it, and the page it returns to lands on the shell's usual
   * entrance. Opened any other way (a bookmark, a Stripe cancel link, an
   * email) there is nothing in the app to go back to, and the link does
   * what it says instead, to the Billing tab.
   */
  /*
    AND IT ANSWERS AT ONCE. The press turns the arrow into a small spinner and
    lets the page go quiet on the same frame, and the app's loading bar is
    told, so however long the Billing tab takes there is never a moment where
    the tap seems not to have landed.
  */
  const goBack = (e: React.MouseEvent) => {
    if (leaving) {
      e.preventDefault()
      return
    }
    setLeaving(true)
    e.preventDefault()
    startNavigationLoading(BILLING_HREF)
    /*
      Billing is the page behind: back to it, where it was. Another page of the app is behind (the dashboard's "See what
      Grow adds"): back past the plans to it, then Billing opens over it, as Settings does from any page; a sheet never
      stands over the plans (lib/billing/plans-exit.ts). Nothing behind: Billing in place of this page, so a close of
      Settings after it never lands on the plans again. A back that does nothing is followed by Billing within BACK_WATCH_MS.
    */
    const stepsOut = stepsOutOf(inSettingsFlow)
    const way = billingFromPlans(previousPath(), stepsOut, stepsOut ? pathStepsBack(stepsOut) : null)
    if (way.kind === "back") moveLayer("leave", () => backThen(() => router.replace(BILLING_HREF)), false)
    else if (way.kind === "out-then-open") {
      moveLayer("leave", () => {
        /* Pushed once the page behind is the router's again, so Settings is caught over it and not over the plans. */
        const open = () => window.setTimeout(() => router.push(BILLING_HREF), 0)
        window.addEventListener("popstate", open, { once: true })
        expectTraversal(way.steps)
        backThen(() => {
          window.removeEventListener("popstate", open)
          router.replace(BILLING_HREF)
        }, undefined, way.steps)
      }, false)
    } else moveLayer("leave", () => router.replace(BILLING_HREF), false)
  }

  /**
   * X CLOSES THE PLANS, AND SETTINGS WITH THEM (the owner, 2026-12: "when I
   * click the X it should not open back the settings, it should take me back
   * to where I was"). Opened from Settings > Plan, a Back landed on Settings
   * again. Now X goes back past every Settings and plans entry in one
   * traversal to the page they were opened from (the dashboard's Upgrade to
   * Grow, the orders Settings was opened over), where it was left. With none
   * of those behind (a link from an email, a return from checkout), that page
   * as the app last knew it, or the dashboard, in place of this one.
   */
  const close = (e: React.MouseEvent) => {
    e.preventDefault()
    if (leaving) return
    setLeaving(true)
    const target = settingsReturnHref()
    startNavigationLoading(target)
    const steps = stepsOutOf(inSettingsFlow)
    moveLayer("leave", () => {
      if (!steps) return router.replace(target)
      expectTraversal(steps)
      backThen(() => router.replace(target), undefined, steps)
    }, false)
  }

  /*
    THE BAR (round 58, the owner: "an X button, and a back link to
    Billing"). Both go to the same place (goBack). It sticks to the top of
    the layer's scroller, so the X is always within reach, and its sides
    clear a phone's rounded corners and notch in landscape. The status
    bar's strip above it is the layer's (components/app/page-layer.tsx).

    ROUND 60, THE OWNER: the logo "from the centre to the left, aligned with
    the page content". The bar is laid out on the page's own width (the
    plans section's 1240px with 16 and 24px sides, then the cards' 1180px),
    so the mark's left edge is the first card's and the X's right edge the
    last card's. The mark, a hairline, then Billing, as the app's other
    full page layer, Payments setup (components/app/settings/
    payments-setup-flow), reads: mark, rule, where you are.
  */
  return (
      <div data-upgrade-bar="" className="sticky top-0 z-20 border-b border-[#ececef] bg-white" style={{ paddingLeft: "env(safe-area-inset-left, 0px)", paddingRight: "env(safe-area-inset-right, 0px)" }}>
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <div className="mx-auto flex h-[var(--upgrade-bar)] max-w-[1180px] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
          {/* The mark, 28 by 28 and never squeezed (both sides set from one size). */}
          <StorelibLogo size={28} priority data-upgrade-logo="" className="pointer-events-none shrink-0" />
          <span aria-hidden className="h-5 w-px shrink-0 bg-[#e5e7eb]" />
          <Link
            href={BILLING_HREF}
            onClick={goBack}
            data-upgrade-back=""
            data-leaving={leaving ? "" : undefined}
            aria-busy={leaving || undefined}
            className="-ml-1 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-[14px] font-medium text-[#1a1a2e] transition-[background-color,scale] duration-150 hover:bg-[#f3f4f6] active:scale-[0.97] active:bg-[#eceef1] data-[leaving]:bg-[#f3f4f6] [-webkit-tap-highlight-color:transparent]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {tt("Billing")}
          </Link>
          </div>
          <Link
            href="/app"
            onClick={close}
            aria-label={tt("Close")}
            data-upgrade-close=""
            data-leaving={leaving ? "" : undefined}
            aria-busy={leaving || undefined}
            className="-mr-1.5 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#1a1a2e] transition-[background-color,scale] duration-150 hover:bg-[#f3f4f6] active:scale-[0.94] active:bg-[#eceef1] data-[leaving]:bg-[#f3f4f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a2e]/20 [-webkit-tap-highlight-color:transparent]"
          >
            {/* Pressed: a small spinner in its place at once, however long Billing takes. */}
            {leaving ? <Loader2 className="h-[18px] w-[18px] animate-spin text-[#4b5563]" aria-hidden /> : <X className="h-5 w-5" strokeWidth={2} aria-hidden />}
          </Link>
        </div>
        </div>
      </div>
  )
}

/*
  On a phone the layer itself rises (layout.tsx), so the heading and cards do
  not rise inside it as well: one movement, not two. From 768px the layer is
  simply there and they come in as they do on /pricing.
*/
const UPGRADE_CSS = `
[data-upgrade-page]:has([data-upgrade-bar] [data-leaving]) [data-upgrade-body]{opacity:.6;pointer-events:none}
@media (max-width:767px){
  [data-upgrade-page] [data-pricing-enter] [data-pricing-title],[data-upgrade-page] [data-pricing-enter] [data-pricing-sub],[data-upgrade-page] [data-pricing-enter] [data-plan-slot],[data-upgrade-page] [data-pricing-enter] [data-plan-contact]{animation:none}
}
`
