/**
 * What each plan may do with Sites.
 *
 * One table, read by the dashboard, the create flow, the domain screen and the
 * publish route. The brief lists these limits in prose across six sections; the
 * moment they are also written in prose in four components, they disagree — and
 * the disagreement shows up as a creator being told they can do something and
 * then being refused.
 *
 * The plan itself comes from `resolveSellerPlan` in lib/billing/fee-calculator,
 * which is already the single source of truth for what tier somebody is on.
 * This file does not re-derive it and must never start.
 */

import { normalizePlanId, PAGES_PER_SITE_ABUSE_CEILING, PLAN_CONFIG, UPGRADE_PATH, type StoredPlanId } from "@/lib/billing/plan-config"

export type SitePlan = StoredPlanId

export interface SiteLimits {
  /** How many sites of kind='site' may exist. */
  maxSites: number
  /** Pages per site. */
  maxPages: number
  /** May connect a domain from `custom_domains`. */
  customDomain: boolean
  /** May turn off "Built with Storelib". */
  removeBranding: boolean
  /** May paste scripts into SiteSettings.customHeadScripts. */
  customCode: boolean
  /** May use templates where `themes.is_free` is false (after purchase). */
  premiumTemplates: boolean
  /** Shopify Storefront API integration. */
  shopify: boolean
  /** AI edits per calendar month. */
  aiEditsPerMonth: number
}

/*
  Written from the one plan table (lib/billing/plan-config.ts, wave 19):
  websites Free 2 / Grow 5 / Pro 10, pages unlimited on every plan (maxPages
  is only the abuse ceiling, never advertised), AI edits from the plan.
  Changed on purpose (wave 19): Grow 3 -> 5 websites; pages 5/20/50 ->
  unlimited; Free AI edits 200 -> 100 (see plan-config for the costs).
*/
function limitsFor(plan: SitePlan): SiteLimits {
  const c = PLAN_CONFIG[plan]
  return {
    maxSites: c.maxSites,
    maxPages: c.maxPagesPerSite ?? PAGES_PER_SITE_ABUSE_CEILING,
    customDomain: c.customDomain,
    removeBranding: c.removeBranding,
    customCode: c.customCode,
    premiumTemplates: c.premiumTemplates,
    shopify: c.shopify,
    aiEditsPerMonth: c.aiEditsPerMonth,
  }
}

const LIMITS: Record<SitePlan, SiteLimits> = {
  free: limitsFor("free"),
  growth: limitsFor("growth"),
  pro: limitsFor("pro"),
}

/** Pages are unlimited on every plan: true when maxPages is only the abuse ceiling. */
export function pagesUnlimited(plan: SitePlan): boolean {
  return PLAN_CONFIG[plan]?.maxPagesPerSite == null
}

export function siteLimits(plan: SitePlan | string): SiteLimits {
  return LIMITS[normalizePlanId(plan)] ?? LIMITS.free
}

/**
 * The reason a thing is refused, in words a creator can act on — or null when
 * it is allowed.
 *
 * It returns the SENTENCE rather than a boolean because every call site needs
 * one, and a boolean means each of them writes its own. "Upgrade to connect a
 * domain" written five slightly different ways in five components is how a
 * product stops sounding like one product.
 */
export function siteGate(
  plan: SitePlan,
  capability: keyof Omit<SiteLimits, "maxSites" | "maxPages" | "aiEditsPerMonth">,
): string | null {
  if (siteLimits(plan)[capability]) return null
  const reasons: Record<typeof capability, string> = {
    customDomain: "Connecting your own domain is available on Grow.",
    removeBranding: "Removing Storelib branding is available on Grow.",
    customCode: "Custom code is available on Pro.",
    premiumTemplates: "Premium templates are available on Grow.",
    shopify: "Connecting another store is available on Pro.",
  }
  return reasons[capability]
}

/**
 * WEBSITES: WHAT A REFUSAL SAYS (wave 19). The usage against the limit, in
 * one sentence, and where to upgrade: "You have 2 of 2 websites on Free.
 * Upgrade to Grow for up to 5." The count is every website the creator keeps
 * (lib/website-builder/library-limit.ts countWebsites: the website library
 * and any code site), so every door says the same number.
 */
export function websiteLimitMessage(plan: SitePlan | string, used: number): string {
  const id = normalizePlanId(plan)
  const max = siteLimits(id).maxSites
  const name = PLAN_CONFIG[id].name
  const next = id === "free" ? PLAN_CONFIG.growth : id === "growth" ? PLAN_CONFIG.pro : null
  const usage = `You have ${used} of ${max} ${max === 1 ? "website" : "websites"} on ${name}.`
  return next
    ? `${usage} Remove one, or upgrade to ${next.name} for up to ${next.maxSites} websites.`
    : `${usage} Remove one to add another.`
}

/** A refusal's machine-readable half: the page shows usage against the limit and links to the upgrade page. */
export function websiteLimitDetail(plan: SitePlan | string, used: number): { code: "website_limit"; used: number; limit: number; plan: SitePlan; upgradeUrl: string | null } {
  const id = normalizePlanId(plan)
  return { code: "website_limit", used, limit: siteLimits(id).maxSites, plan: id, upgradeUrl: id === "pro" ? null : UPGRADE_PATH }
}

/** Null when another site may be created, otherwise why not (the usage against the limit). */
export function siteCountGate(plan: SitePlan, current: number): string | null {
  const max = siteLimits(plan).maxSites
  if (current < max) return null
  return websiteLimitMessage(plan, current)
}

/**
 * Null when another page may be added, otherwise why not. Pages are
 * unlimited on every plan (wave 19): this only ever refuses at the hidden
 * abuse ceiling, the same on every plan, and never names a plan.
 */
export function sitePageGate(_plan: SitePlan, current: number): string | null {
  if (current < PAGES_PER_SITE_ABUSE_CEILING) return null
  return `A website can have up to ${PAGES_PER_SITE_ABUSE_CEILING} pages.`
}
