/**
 * ===========================================================================
 *  FROM THE PLANS PAGE TO BILLING, NEVER A SHEET OVER THE PLANS (round 36)
 * ===========================================================================
 * The owner: "I'm in that sub page [/app/settings/billing/upgrade], and then
 * I click on the billing, it opens the settings modal sheet ... It should not
 * overlap."
 *
 * The plans page is a layer over the whole window (components/app/page-
 * layer.tsx); Billing is a tab of Settings, a sheet caught by app/(storelib)/
 * app/@sheet/(.)settings and drawn over the page it was opened from. A soft
 * navigation from the plans page to /app/settings was caught too, and the
 * page it was "opened from" was the plans page: the slot under the sheet
 * keeps what it last drew, so the sheet stood over the plans layer on a
 * computer and under it on a phone (sheet z 49 below lg, layer z 52).
 *
 * The rest of the app treats Settings as a sheet over the page you were on,
 * and the plans page as a full page that Settings opens and closes back to
 * (lib/ui/app-navigation.ts, THE WAY OUT OF SETTINGS AND THE PLANS). So:
 *
 *   BACK        Settings is the page behind the plans: the browser's back, to
 *               the sheet as it was (unchanged).
 *   OUT, THEN   another page of the app is behind (the dashboard's "See what
 *               Grow adds", a search): back past the plans to that page, then
 *               Billing opens over it, the way Settings opens from any page.
 *   REPLACE     nothing of the app behind (a link, a reload, a return from
 *               checkout): Billing in place of the plans, the sheet on its own.
 *
 * And whatever way Settings is reached while the plans page is still in the
 * slot under it (a plan changed, a fallback), the plans layer draws nothing
 * once the address is not its own (plansLayerShown), as the Settings sheet
 * already does when a link inside it opens another page.
 *
 * Pure: the upgrade page's bar (components/app/billing/upgrade-page-client)
 * passes what it knows.
 */
export const PLANS_PATH = "/app/settings/billing/upgrade"
export const BILLING_TAB_HREF = "/app/settings?tab=billing"

const isAppPath = (path: string) => path === "/app" || path.startsWith("/app/")

export type BillingFromPlans = { kind: "back" } | { kind: "out-then-open"; steps: number } | { kind: "replace" }

/**
 * How Billing is reached from the plans page. `previous` is the path one entry
 * back, `stepsOut` how many entries back the first page outside Settings and
 * the plans sits (lib/navigation/in-app-history stepsOutOf), `pageOut` that
 * page's path.
 */
export function billingFromPlans(previous: string | null, stepsOut: number | null, pageOut: string | null): BillingFromPlans {
  if (previous === "/app/settings") return { kind: "back" }
  if (stepsOut && stepsOut > 0 && pageOut && isAppPath(pageOut)) return { kind: "out-then-open", steps: stepsOut }
  return { kind: "replace" }
}

/** The plans layer is drawn only on its own address: under a Settings sheet that caught a later navigation it is nothing. */
export function plansLayerShown(pathname: string | null | undefined): boolean {
  return (pathname ?? "").replace(/\/+$/, "") === PLANS_PATH
}
