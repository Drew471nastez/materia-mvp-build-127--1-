import { PLAN_CONFIG } from "@/lib/billing/plan-config"
import { CURRENCY_FEE_RULES } from "./currency-rules"
import type { StorelibFeeConfig } from "./types"

/**
 * The code's own fee rules: what checkout uses when no version is active in
 * storelib_fee_rule_versions. Run-now part 80 activates the same rules in the
 * database, so the two agree either way.
 *
 * THE FREE PLAN IS 5%. It was 6%. The small-order rate moves with it, from
 * 12.25% to 11.25%, because it is not a separate price: under the
 * currency's threshold the fixed fee is dropped and the percentage carries
 * it instead, so the small-order rate is the standard rate plus whatever
 * makes the two meet at the threshold (6.25% in USD: $4.00 x 6.25% = the
 * $0.25 fixed fee). Moving only the standard rate would have made the fee
 * FALL as a price rose past the threshold: $3.99 would pay 49c and $4.00
 * would pay 45c. With both moved, $3.99 and $4.00 both pay 45c.
 *
 * Paid plans are unchanged. Stripe's own processing fee is a separate thing
 * and is not set here.
 *
 * SCALE IS 1.5% (wave 13, the owner). The $99 plan (id `pro`) had been
 * charged Pro's 3%; it now has its own rate, 1.5% + the fixed fee, and on
 * small orders 7.75% (1.5% plus the 6.25% that carries the fixed fee under
 * the threshold, as for the other plans: $4.00 x 6.25% = $0.25). Free and
 * Pro are unchanged.
 *
 * PHYSICAL SALES HAVE THEIR OWN RATES (v5, the owner). Digital sales are
 * unchanged. A product that ships pays, each plus the fixed fee at the
 * threshold and up ($0.25 at $4.00 in USD):
 *
 *   plan (tier)            digital   physical
 *   Free  (free)           5%        3%
 *   Grow  (paid, growth)   3%        1.5%
 *   Pro   (scale, pro)     1.5%      1.5%
 *
 * Under the threshold (the small-order rate, no fixed part) a physical sale
 * pays the NEXT plan's small-order rate: Free physical pays the paid tier's
 * 9.25% (PAID_MICRO_RATE), Grow physical pays Scale's 7.75%
 * (SCALE_MICRO_RATE), and Pro is unchanged at 7.75%. Each is the physical
 * standard rate plus the 6.25% that carries the fixed fee under the
 * threshold, so the fee still never falls as a price rises past $4.00:
 * Free physical $3.99 and $4.00 both pay 37c, Grow physical both pay 31c.
 * Digital keeps today's small-order rates.
 */
/*
 * WAVE 19 (the owner, "pass Stripe through"), REPLACING EVERYTHING ABOVE:
 * one Storelib platform fee per plan, on every kind of sale and every size
 * of order, with no fixed part:
 *
 *   Free  (tier free,  id free)     3%
 *   Grow  (tier paid,  id growth)   1.5%
 *   Pro   (tier scale, id pro)      0%
 *
 * No digital/physical split, no small-order ("micro") rate, no $0.25. The
 * rates are lib/billing/plan-config.ts platformFeeRate. Every legacy rate
 * field below is set to the plan's one rate (so older readers and the admin
 * screens read the same number), and every currency's fixed fee is 0.
 * On top of it the application fee recovers Stripe's processing cost
 * (passThroughProcessing, lib/payments/fees/processing.ts), stored apart.
 *
 * THIS CODE VERSION IS AUTHORITATIVE (lib/payments/fees/active.ts): an active
 * row in storelib_fee_rule_versions is used only when its version_key is this
 * one, so an older stored version can never quietly keep the old rates.
 * Run-now part 478 writes and activates this version in the database.
 */
export const CODE_FEE_RULE_VERSION = "2026-12-storelib-w19-pass-through"

/** The version before wave 19, kept for the record and the tests. */
export const PREVIOUS_FEE_RULE_VERSION = "2026-11-storelib-v5-physical-rates"

const FREE_RATE = PLAN_CONFIG.free.platformFeeRate
const PAID_RATE = PLAN_CONFIG.growth.platformFeeRate
const SCALE_RATE = PLAN_CONFIG.pro.platformFeeRate

/** Scale's rates, also the fallback for a stored version that has none. */
export const CODE_SCALE_STANDARD_RATE = SCALE_RATE
export const CODE_SCALE_MICRO_RATE = SCALE_RATE

/**
 * Physical rates, also the fallback for a stored version that has none.
 * The small-order ones are the next plan's (see above): Free physical is the
 * paid tier's 9.25%, Grow physical is Scale's 7.75%, Pro physical is its own.
 */
export const CODE_FREE_PHYSICAL_STANDARD_RATE = FREE_RATE
export const CODE_FREE_PHYSICAL_MICRO_RATE = FREE_RATE
export const CODE_PAID_PHYSICAL_STANDARD_RATE = PAID_RATE
export const CODE_PAID_PHYSICAL_MICRO_RATE = PAID_RATE
export const CODE_SCALE_PHYSICAL_STANDARD_RATE = CODE_SCALE_STANDARD_RATE
export const CODE_SCALE_PHYSICAL_MICRO_RATE = CODE_SCALE_MICRO_RATE

export function codeDefaultFeeConfig(): StorelibFeeConfig {
  return {
    versionKey: CODE_FEE_RULE_VERSION,
    freeStandardRate: FREE_RATE,
    freeMicroRate: FREE_RATE,
    paidStandardRate: PAID_RATE,
    paidMicroRate: PAID_RATE,
    scaleStandardRate: CODE_SCALE_STANDARD_RATE,
    scaleMicroRate: CODE_SCALE_MICRO_RATE,
    freePhysicalStandardRate: CODE_FREE_PHYSICAL_STANDARD_RATE,
    freePhysicalMicroRate: CODE_FREE_PHYSICAL_MICRO_RATE,
    paidPhysicalStandardRate: CODE_PAID_PHYSICAL_STANDARD_RATE,
    paidPhysicalMicroRate: CODE_PAID_PHYSICAL_MICRO_RATE,
    scalePhysicalStandardRate: CODE_SCALE_PHYSICAL_STANDARD_RATE,
    scalePhysicalMicroRate: CODE_SCALE_PHYSICAL_MICRO_RATE,
    currencies: Object.values(CURRENCY_FEE_RULES).map((r) => ({
      currency: r.currency,
      microThresholdMinor: r.microThresholdMinor,
      fixedFeeMinor: r.fixedFeeMinor,
      enabled: true,
    })),
    passThroughProcessing: true,
  }
}
