/**
 * Central fee configuration model (code defaults + DB versions share this shape).
 */

/**
 * The fee tiers. "paid" is Pro (plan id `growth`), "scale" is Scale (plan id
 * `pro`, the $99 plan). "paid" keeps its old name because stored fee
 * versions (storelib_fee_rule_versions.config) and the admin tools use it.
 */
export type StorelibSellerPlan = "free" | "paid" | "scale"
export type PricingTier = "standard" | "micro"

/**
 * What is sold: a download, course, membership, community or tip is
 * "digital"; a product that ships (products.type "physical") is "physical".
 * Physical sales pay a lower card rate on Free and Grow
 * (lib/payments/fees/defaults.ts).
 */
export type StorelibProductKind = "digital" | "physical"

export interface CurrencyFeeRuleConfig {
  currency: string
  microThresholdMinor: number
  fixedFeeMinor: number
  enabled: boolean
}

export interface StorelibFeeConfig {
  versionKey: string
  freeStandardRate: number
  freeMicroRate: number
  paidStandardRate: number
  paidMicroRate: number
  /**
   * Scale's rates. Optional: a version stored before Scale had its own rate
   * has none, and the code's rates apply (lib/payments/fees/engine.ts), so
   * Scale is charged its rate whichever version is active.
   */
  scaleStandardRate?: number
  scaleMicroRate?: number
  /**
   * The rates for a physical sale (pricing round: physical card rates).
   * Optional for the same reason as Scale's: a version stored before
   * physical sales had their own rates has none, and the code's physical
   * rates apply to that part of a sale (lib/payments/fees/engine.ts), never
   * the digital ones and never a crash.
   */
  freePhysicalStandardRate?: number
  freePhysicalMicroRate?: number
  paidPhysicalStandardRate?: number
  paidPhysicalMicroRate?: number
  scalePhysicalStandardRate?: number
  scalePhysicalMicroRate?: number
  currencies: CurrencyFeeRuleConfig[]
  /**
   * WAVE 19, "pass Stripe through": the application fee also recovers Stripe's
   * processing cost (lib/payments/fees/processing.ts), computed and stored as
   * its own amount. True on the code's version 2026-12-storelib-w19-pass-through;
   * absent (false) on every older stored version, which therefore works out
   * exactly as it did (the admin simulator still reads old versions).
   */
  passThroughProcessing?: boolean
}

export interface StorelibFeeInput {
  grossMinor: number
  currency: string
  sellerPlan: StorelibSellerPlan
  /** What is sold. Defaults to "digital", the rate every sale paid before physical rates existed. */
  productKind?: StorelibProductKind
  /**
   * A basket with both kinds: how much of `grossMinor` is physical goods
   * (and what ships with them). Overrides `productKind` when given. The
   * basket is one charge, so its tier (and its one fixed fee) is decided by
   * the whole gross, and each part pays its own kind's percentage.
   */
  physicalMinor?: number
  /**
   * The whole amount the card is charged (tax added on top included), when it
   * differs from `grossMinor` (the fee basis, which leaves added tax out).
   * Stripe's processing is charged on the whole charge, so the recovery is
   * worked out on it, and the application fee is never more than it.
   * Defaults to `grossMinor`.
   */
  chargeMinor?: number
}

export interface StorelibFeeResult {
  grossMinor: number
  currency: string
  plan: StorelibSellerPlan
  pricingTier: PricingTier
  /** "mixed" for a basket with both kinds. */
  productKind: StorelibProductKind | "mixed"
  /** The part of the gross charged at the physical rate. */
  physicalMinor: number
  /** The rate charged: the kind's own, or for a mixed basket the two weighted by their parts. */
  percentageRate: number
  percentageFeeMinor: number
  fixedFeeMinor: number
  /**
   * STORELIB'S OWN FEE (the platform fee): percentage part + fixed part. Since
   * wave 19 the fixed part is 0 and this is the plan's rate x the basis.
   * Does NOT include the processing recovery.
   */
  totalStorelibFeeMinor: number
  /** What the seller keeps: the charge less the whole application fee. */
  creatorProceedsMinor: number
  feeRuleVersion: string
  /** Wave 19: the platform fee, the same number as totalStorelibFeeMinor (named for what it is). */
  platformFeeMinor: number
  /** Wave 19: the plan's platform fee rate on this sale (a fraction). */
  platformFeeRate: number
  /** Wave 19: Stripe's processing cost recovered from the seller (0 on versions without pass-through). */
  processingRecoveryMinor: number
  /** The recovery's percent (a fraction) and fixed part that were used, for the record. */
  processingPercent: number
  processingFixedMinor: number
  /** Everything kept back on the charge: platform fee + processing recovery. This is Stripe's application_fee_amount. */
  applicationFeeMinor: number
  /** The amount the card is charged (the input's chargeMinor, else grossMinor). */
  chargeMinor: number
}
