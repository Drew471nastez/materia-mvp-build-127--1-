/**
 * ===========================================================================
 *  A CUSTOM DOMAIN IS A PAID PLAN'S, AND WHAT HAPPENS WHEN THE PLAN ENDS
 * ===========================================================================
 * Wave 19 policy, the same on every path (lib/billing/plan-config customDomain:
 * Free no, Grow and Pro yes):
 *
 *   CONNECT AND VERIFY: only on Grow or Pro (app/api/domains POST and
 *   app/api/domains/verify refuse Free with the upgrade). DNS ownership and
 *   SSL are checked exactly as before.
 *
 *   ON A DOWNGRADE (the plan ends, or is canceled, unpaid or expired; a
 *   past_due card Stripe is still retrying keeps it): NOTHING IS DELETED. The
 *   domain's row, its DNS records, its Vercel registration and its
 *   verification all stay. It just stops being served as the store's own
 *   address: every page asked for at the domain is sent, with a temporary
 *   302 (never a permanent 301, so browsers and search engines do not keep
 *   it), to the same page at the store's Storelib address
 *   (<name>.storelib.com for a website, storelib.com/<name> for a creator
 *   page, storelib.com/community/<slug> for a community). The Storelib
 *   address stops sending visitors to the domain, and canonical links name
 *   the Storelib address.
 *
 *   ON RE-UPGRADE: the same rows serve the domain again at once (the proxy
 *   reads the plan on each lookup; cached answers last a minute at most).
 *   Nothing to reconnect.
 *
 * Pure: the proxy (edge) and the routes read it.
 */
import { entitledPlanId, PLAN_CONFIG } from "@/lib/billing/plan-config"

export interface DomainOwnerPlan {
  subscription_plan_id?: string | null
  subscription_status?: string | null
}

/**
 * Whether the owner's plan serves a custom domain now. A row that was not
 * read (undefined) keeps serving: a database blink must not bounce a paying
 * store's visitors; the next read decides.
 */
export function domainServedForPlan(owner: DomainOwnerPlan | null | undefined): boolean {
  if (owner === undefined) return true
  if (owner === null) return false
  if (owner.subscription_plan_id === undefined && owner.subscription_status === undefined) return true
  return PLAN_CONFIG[entitledPlanId(owner.subscription_plan_id, owner.subscription_status)].customDomain
}

/** Where a domain's visitors go while the plan does not serve it: the store's own Storelib address (a host and an optional path prefix). */
export function storelibAddressFor(input: { purpose: "website" | "creator_page" | "community"; username: string; communitySlug?: string | null; mainDomain: string }): { host: string; prefix: string } | null {
  const main = input.mainDomain
  if (input.purpose === "community") return input.communitySlug ? { host: main, prefix: `/community/${input.communitySlug}` } : { host: main, prefix: "" }
  if (!input.username) return null
  if (input.purpose === "creator_page") return { host: main, prefix: `/${input.username}` }
  return { host: `${input.username}.${main}`, prefix: "" }
}

/** The full address for a path at the Storelib address: prefix + path, the query kept. */
export function downgradedRedirect(address: { host: string; prefix: string }, pathname: string, search: string): string {
  const path = address.prefix ? `${address.prefix}${pathname === "/" ? "" : pathname}` : pathname
  return `https://${address.host}${path || "/"}${search}`
}
