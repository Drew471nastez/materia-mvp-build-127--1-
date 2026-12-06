/**
 * Central Storelib platform fee configuration (USD basis for thresholds).
 * Rates are decimals (0.05 = 5%). Prefer {@link codeDefaultFeeConfig} / DB active config for full rules;
 * these are kept equal to it (tests/fees-free-plan.test.ts holds them together).
 */

export { CODE_FEE_RULE_VERSION as FEE_RULE_VERSION } from "./defaults"
export type { StorelibSellerPlan, PricingTier, StorelibProductKind } from "./types"
import { PLAN_CONFIG } from "@/lib/billing/plan-config"
import {
  CODE_FREE_PHYSICAL_MICRO_RATE,
  CODE_FREE_PHYSICAL_STANDARD_RATE,
  CODE_PAID_PHYSICAL_MICRO_RATE,
  CODE_PAID_PHYSICAL_STANDARD_RATE,
  CODE_SCALE_PHYSICAL_MICRO_RATE,
  CODE_SCALE_PHYSICAL_STANDARD_RATE,
} from "./defaults"

/*
  Wave 19: one Storelib fee per plan (lib/billing/plan-config platformFeeRate),
  no small-order rate, no fixed part: Free 3%, Grow 1.5%, Pro 0%. The old
  names are kept for their imports and all read the plan's one rate.
*/
export const FREE_STANDARD_RATE = PLAN_CONFIG.free.platformFeeRate
export const FREE_MICRO_RATE = PLAN_CONFIG.free.platformFeeRate
export const PAID_STANDARD_RATE = PLAN_CONFIG.growth.platformFeeRate
export const PAID_MICRO_RATE = PLAN_CONFIG.growth.platformFeeRate
/** Scale (plan id `pro`, sold as Pro): 0% since wave 19. */
export const SCALE_STANDARD_RATE = PLAN_CONFIG.pro.platformFeeRate
export const SCALE_MICRO_RATE = PLAN_CONFIG.pro.platformFeeRate

/** Physical sales pay the same one rate as digital since wave 19. Kept for their imports. */
export const FREE_PHYSICAL_STANDARD_RATE = CODE_FREE_PHYSICAL_STANDARD_RATE
export const FREE_PHYSICAL_MICRO_RATE = CODE_FREE_PHYSICAL_MICRO_RATE
export const PAID_PHYSICAL_STANDARD_RATE = CODE_PAID_PHYSICAL_STANDARD_RATE
export const PAID_PHYSICAL_MICRO_RATE = CODE_PAID_PHYSICAL_MICRO_RATE
export const SCALE_PHYSICAL_STANDARD_RATE = CODE_SCALE_PHYSICAL_STANDARD_RATE
export const SCALE_PHYSICAL_MICRO_RATE = CODE_SCALE_PHYSICAL_MICRO_RATE

/** A rate as people read it: 0.05 is "5%", 0.1125 is "11.25%". For copy that names the fee, so the words come from the same number checkout charges. */
export function ratePercentLabel(rate: number): string {
  return `${Number((rate * 100).toFixed(2))}%`
}
