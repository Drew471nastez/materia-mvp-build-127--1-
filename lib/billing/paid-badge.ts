/**
 * THE PAID MEMBERSHIP BADGE (wave 19). Grow and Pro show a small plan badge
 * beside the creator's name: "Grow member" or "Pro member". Free shows none.
 * It says which plan the store is on and nothing else: it is NOT identity
 * verification and never says "verified" (Storelib's identity and admin
 * badges, lib/creators/badges.ts, are separate and untouched). Decided at
 * render time from the owner's plan (lib/sites/plan-server creatorSitePlan:
 * past_due keeps it, canceled and expired lose it), never stored.
 *
 * Pure and client safe.
 */
import { normalizePlanId, PLAN_CONFIG } from "./plan-config"

/** "Grow member", "Pro member", or null for a plan without the badge. */
export function paidBadgeLabel(plan: unknown): string | null {
  const c = PLAN_CONFIG[normalizePlanId(plan)]
  return c.paidBadge ? `${c.name} member` : null
}

/** The words where the plan is not known (the builder's canvas, an older page): a membership, never a verification. */
export const PAID_BADGE_FALLBACK = "Storelib member"
