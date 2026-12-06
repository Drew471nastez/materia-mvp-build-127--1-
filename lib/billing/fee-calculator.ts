import type { SupabaseClient } from "@supabase/supabase-js"
import { calculateStorelibFee, percentageRateFor, UnsupportedFeeCurrencyError, type StorelibFeeResult } from "@/lib/payments/fees/calculate"
import type { StorelibFeeConfig, StorelibProductKind } from "@/lib/payments/fees/types"
import { codeDefaultFeeConfig } from "@/lib/payments/fees/defaults"
import { platformChargeCurrencyUpper } from "@/lib/payments/fees/currency-rules"
import { ratePercentLabel, type StorelibSellerPlan } from "@/lib/payments/fees/config"
import { processingRateLabel } from "@/lib/payments/fees/processing"
import { ENTITLING_STATUSES, normalizePlanId } from "@/lib/billing/plan-config"

export type { StorelibProductKind }

/**
 * WHAT A CHECKOUT IS CHARGING FOR, as the fee needs it. Physical sales have
 * their own card rates (lib/payments/fees/defaults.ts):
 *   "digital"                a download, course, membership, community, tip
 *   "physical"               a product that ships (products.type "physical")
 *   { physicalCents }        a basket with both: how much of the amount is
 *                            physical goods and what ships with them; the
 *                            rest is digital
 */
export type FeeKindSplit = StorelibProductKind | { physicalCents: number }

/** A product row's kind for the fee: "physical" for one that ships, else "digital". */
export function productKindOf(type: string | null | undefined): StorelibProductKind {
  return String(type ?? "").toLowerCase() === "physical" ? "physical" : "digital"
}

/**
 * THE PHYSICAL PART OF A CHARGE, for the fee (lib/physical/checkout-server):
 * the whole total less what the digital lines (a download, course or
 * membership beside shipped goods) cost after their discounts. Delivery, a
 * cash on delivery fee and the tax stay with the physical part.
 */
export function physicalPartCents(lines: readonly { type: string; unitCents: number; quantity: number; discountCents: number }[], totalCents: number): number {
  const digital = lines.filter((l) => productKindOf(l.type) === "digital").reduce((sum, l) => sum + Math.max(0, l.unitCents * l.quantity - l.discountCents), 0)
  return Math.max(0, Math.min(totalCents, totalCents - digital))
}

/**
 * THE FEE BASIS (unchanged by wave 19): the amount each checkout passes is the
 * price after discounts, with a tip, WITHOUT tax added on top (stripe-session,
 * cart, site, communities, tips, memberships: renewalFeeBaseCents); a physical
 * checkout passes its whole total, delivery and tax included
 * (lib/physical/checkout-server). The processing recovery is worked out on
 * the whole CHARGE (`chargeCents`, when a caller adds tax on top), because
 * that is what Stripe charges its fee on.
 */
function splitInput(split: FeeKindSplit | undefined): { productKind?: StorelibProductKind; physicalMinor?: number } {
  if (!split) return { productKind: "digital" }
  if (typeof split === "string") return { productKind: split }
  return { physicalMinor: Math.max(0, Math.floor(Number(split.physicalCents) || 0)) }
}

// ────────────────────────────────────────────────────────────────
// TYPES
// ────────────────────────────────────────────────────────────────

export interface FeeCalculation {
  /**
   * THE WHOLE APPLICATION FEE (Stripe's application_fee_amount): Storelib's
   * platform fee + the processing recovery (wave 19). The name is older than
   * the split; every checkout passes it to Stripe as it always did. For the
   * parts use storelibFeeCents and processingRecoveryCents.
   */
  platformFeeCents: number
  /** The same number as platformFeeCents, named for what it is. */
  applicationFeeCents: number
  /** Storelib's own fee on the sale (the plan's rate x the fee basis). */
  storelibFeeCents: number
  /** Stripe's processing cost recovered from the seller (lib/payments/fees/processing.ts). */
  processingRecoveryCents: number
  /** The plan's platform fee rate (a fraction: 0.015 = 1.5%). */
  feeRate: number
  /** The recovery's percent (a fraction) and fixed part used. */
  processingPercent: number
  processingFixedCents: number
  /** The rate charged as Storelib's fee (the same as feeRate since wave 19). */
  feePercent: number
  /** Storelib's fixed fee part: 0 since wave 19. */
  feeFixedCents: number
  sellerReceivesCents: number
  planId: string
  planName: string
  pricingTier?: "standard" | "micro"
  feeRuleVersion?: string
  /** What the fee was worked out for: "mixed" for a basket with both kinds. */
  productKind?: StorelibProductKind | "mixed"
}

export interface SubscriptionPlan {
  id: string
  name: string
  fee_percent: number
  fee_fixed_cents: number
}

type SellerPlan = "free" | "growth" | "pro"

const PLAN_NAMES: Record<SellerPlan, string> = {
  free: "Free",
  growth: "Grow",
  pro: "Pro",
}

/**
 * The fee tier for a plan id: Free pays Free's rate, Grow (id `growth`) the
 * paid rate, and Pro (id `pro`, the engine's "scale" tier) its own, lower one.
 */
export function toStorelibPlan(plan: SellerPlan): StorelibSellerPlan {
  return plan === "pro" ? "scale" : plan === "growth" ? "paid" : "free"
}

function fromStorelibFee(fee: StorelibFeeResult, planId: SellerPlan): FeeCalculation {
  return {
    platformFeeCents: fee.applicationFeeMinor,
    applicationFeeCents: fee.applicationFeeMinor,
    storelibFeeCents: fee.platformFeeMinor,
    processingRecoveryCents: fee.processingRecoveryMinor,
    feeRate: fee.platformFeeRate,
    processingPercent: fee.processingPercent,
    processingFixedCents: fee.processingFixedMinor,
    feePercent: fee.percentageRate,
    feeFixedCents: fee.fixedFeeMinor,
    sellerReceivesCents: fee.creatorProceedsMinor,
    planId,
    planName: PLAN_NAMES[planId],
    pricingTier: fee.pricingTier,
    feeRuleVersion: fee.feeRuleVersion,
    productKind: fee.productKind,
  }
}

// ────────────────────────────────────────────────────────────────
// resolveSellerPlan — maps any plan ID string to SellerPlan
// ────────────────────────────────────────────────────────────────

function resolveSellerPlan(planId: string | null | undefined): SellerPlan {
  /* The one reading of a plan id (lib/billing/plan-config): "grow" and "growth" are Grow, "professional" is Pro, anything else Free. */
  return normalizePlanId(planId)
}

// ────────────────────────────────────────────────────────────────
// computeApplicationFee — pure, no DB
//
// Wave 19: Storelib's fee is the plan's one rate x the amount, rounded half
// up, no fixed part, no small-order rate. Examples (USD, any kind of sale):
//   Free  $10 (1000c) -> 3%   = 30c
//   Grow  $10 (1000c) -> 1.5% = 15c
//   Pro   $10 (1000c) -> 0%   = 0c
// The processing recovery comes on top in the application fee (USD:
// 5.25% + 23c = 76c on $10, lib/payments/fees/processing.ts); this helper
// returns Storelib's fee alone.
// ────────────────────────────────────────────────────────────────

export function computeApplicationFee({
  unitAmount,
  sellerPlan,
  currency,
  productKind = "digital",
}: {
  unitAmount: number
  sellerPlan: SellerPlan
  currency?: string
  productKind?: FeeKindSplit
}): number {
  /* Storelib's own fee only (what a plan saves you); the processing recovery is the same on every plan. */
  return calculateStorelibFee({
    grossMinor: unitAmount,
    currency: (currency || platformChargeCurrencyUpper()).toUpperCase(),
    sellerPlan: toStorelibPlan(sellerPlan),
    ...splitInput(productKind),
  }).totalStorelibFeeMinor
}

// ────────────────────────────────────────────────────────────────
// calculatePlatformFee — fetches creator plan from DB, then
// resolves to hardcoded fees based on plan ID.
//
// @param amountCents  Total charge (product + tip)
// @param creatorId    Creator row ID
// @param admin        The service role client: the plan is a private column (run-now part 63)
// @param split        Digital, physical, or a basket's physical part (FeeKindSplit)
// ────────────────────────────────────────────────────────────────

export async function calculatePlatformFee(
  amountCents: number,
  creatorId: string,
  admin: SupabaseClient,
  currency?: string,
  feeConfig?: StorelibFeeConfig,
  split: FeeKindSplit = "digital",
  opts: { chargeCents?: number } = {},
): Promise<FeeCalculation> {
  let effectivePlan: SellerPlan = "free"

  try {
    // Only need the plan ID and subscription status — we do NOT use
    // fee_percent from the database; we resolve it from the ID.
    const { data: creator, error } = await admin
      .from("creators")
      .select("subscription_plan_id, subscription_status")
      .eq("id", creatorId)
      .single()

    if (error || !creator) {
      console.warn("[fee-calc] Could not fetch creator, defaulting to free:", error?.message)
    } else {
      const rawPlanId = creator.subscription_plan_id
      const status = creator.subscription_status

      /* A paid plan while its status entitles (active, trialing, and past_due as the grace while Stripe retries a renewal): lib/billing/plan-config ENTITLING_STATUSES, the one rule (wave 19). */
      if (rawPlanId && rawPlanId !== "free" && (ENTITLING_STATUSES as readonly string[]).includes(String(status ?? ""))) {
        effectivePlan = resolveSellerPlan(rawPlanId)
      }
      // Otherwise effectivePlan stays "free"

      console.log("[fee-calc] Creator plan resolution:", {
        creatorId,
        rawPlanId,
        subscriptionStatus: status,
        effectivePlan,
      })
    }
  } catch (err: any) {
    console.error("[fee-calc] Exception fetching creator plan:", err?.message)
  }

  const chargeCurrency = (currency || platformChargeCurrencyUpper()).toUpperCase()
  const fee = calculateStorelibFee(
    {
      grossMinor: amountCents,
      currency: chargeCurrency,
      sellerPlan: toStorelibPlan(effectivePlan),
      ...splitInput(split),
      ...(opts.chargeCents != null ? { chargeMinor: opts.chargeCents } : {}),
    },
    feeConfig,
  )

  console.log("[fee-calc] Fee computation:", {
    plan: effectivePlan,
    amountCents,
    chargeCents: fee.chargeMinor,
    kind: fee.productKind,
    feePercent: `${(fee.percentageRate * 100).toFixed(2)}%`,
    storelibFeeCents: fee.platformFeeMinor,
    processingRecoveryCents: fee.processingRecoveryMinor,
    applicationFeeCents: fee.applicationFeeMinor,
    sellerReceivesCents: fee.creatorProceedsMinor,
    rule: fee.feeRuleVersion,
  })

  return fromStorelibFee(fee, effectivePlan)
}

// ────────────────────────────────────────────────────────────────
// calculateFeeWithPlan — compute fee for a given plan object.
// Overrides plan.fee_percent with the hardcoded value based on ID.
// ────────────────────────────────────────────────────────────────

export function calculateFeeWithPlan(
  amountCents: number,
  plan: SubscriptionPlan,
  currency?: string,
  split: FeeKindSplit = "digital",
): FeeCalculation {
  const resolved = resolveSellerPlan(plan.id)
  return fromStorelibFee(
    calculateStorelibFee({
      grossMinor: amountCents,
      currency: (currency || platformChargeCurrencyUpper()).toUpperCase(),
      sellerPlan: toStorelibPlan(resolved),
      ...splitInput(split),
    }),
    resolved,
  )
}

export { UnsupportedFeeCurrencyError }

// ────────────────────────────────────────────────────────────────
// getFeePreview — UI helper, no DB query
// ────────────────────────────────────────────────────────────────

export function getFeePreview(
  amountCents: number,
  planId: "free" | "growth" | "pro",
  currency?: string,
  split: FeeKindSplit = "digital",
): FeeCalculation {
  const resolved = resolveSellerPlan(planId)
  return fromStorelibFee(
    calculateStorelibFee({
      grossMinor: amountCents,
      currency: (currency || platformChargeCurrencyUpper()).toUpperCase(),
      sellerPlan: toStorelibPlan(resolved),
      ...splitInput(split),
    }),
    resolved,
  )
}

// ────────────────────────────────────────────────────────────────
// Formatting helpers
// ────────────────────────────────────────────────────────────────

export function formatFeePercent(feePercent: number): string {
  return `${(feePercent * 100).toFixed(feePercent >= 0.01 ? 1 : 2)}%`
}

export function formatCentsToDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

/*
 * THE FEE AS A SCREEN SAYS IT (wave 19). One Storelib fee per plan, no fixed
 * part, no small-order rate: "Storelib fee 1.5%". Stripe's payment processing
 * is a separate line every screen shows as such ("Payment processing
 * (Stripe)"), never folded into the Storelib fee and never a promised card
 * rate: it is Stripe's cost passed through (lib/payments/fees/processing.ts).
 * Written from the code's fee rules, never typed.
 */

/** The plan's Storelib fee rate (a fraction), from the code's fee rules. `kind` is kept for its callers: both kinds pay the same since wave 19. */
export function standardRateFor(planId: string, kind: StorelibProductKind = "digital"): number {
  return percentageRateFor(codeDefaultFeeConfig(), toStorelibPlan(resolveSellerPlan(planId)), kind, "standard")
}

/** Kept for its callers: there is no small-order rate since wave 19, so this is the plan's one rate. */
export function smallOrderRateFor(planId: string, kind: StorelibProductKind = "digital"): number {
  return standardRateFor(planId, kind)
}

/** Kept for its callers: Storelib has no fixed fee since wave 19. Always "". */
export function fixedFeeLabel(): string {
  return ""
}

/** Kept for its callers: there is no small-order threshold since wave 19. Always "". */
export function smallOrderThresholdLabel(): string {
  return ""
}

/** Kept for its callers: both kinds pay the same rate since wave 19, so "digital". */
export function lowestRateKind(_planId: string): StorelibProductKind {
  return "digital"
}

/** "3%": a plan's Storelib fee rate. No fixed part since wave 19. */
export function cardRateLabel(planId: string, kind: StorelibProductKind = "digital"): string {
  return ratePercentLabel(standardRateFor(planId, kind))
}

/** True since wave 19: every plan pays one rate on every kind of sale. */
export function sameRateForBothKinds(_planId: string): boolean {
  return true
}

/** "Storelib fee 3% per sale". Unknown plan ids read as Free. */
export function getFeeDescription(planId: string, kind: StorelibProductKind = "digital"): string {
  return `Storelib fee ${cardRateLabel(planId, kind)} per sale`
}

/** The line every fee screen shows under the Storelib fee. */
export const PROCESSING_SEPARATE_LINE = "Payment processing (Stripe) is separate and passed through at cost."

/** "Payment processing (Stripe): 5.25% + $0.23" for a charge currency, from lib/payments/fees/processing.ts. */
export function processingDescription(currency: string): string {
  const code = currency.toUpperCase()
  const { percent, fixedMinor } = processingRateLabel(code)
  const fixed = formatMinorAmount(fixedMinor, code)
  return `Payment processing (Stripe): ${percent} + ${fixed}`
}

function formatMinorAmount(minor: number, currency: string): string {
  const zeroDecimal = currency === "JPY"
  const amount = zeroDecimal ? String(minor) : (minor / 100).toFixed(2)
  const sign: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "C$", AUD: "A$", JPY: "¥" }
  return sign[currency] ? `${sign[currency]}${amount}` : `${amount} ${currency === "RON" ? "lei" : currency}`
}

/*
 * THE FEE'S TWO PARTS ON THE PAYMENT (wave 19). One metadata key, so no
 * checkout gets closer to Stripe's 50 keys (lib/checkout/stripe-metadata):
 *   fee_split = "w19:<storelib fee>:<processing recovery>:<platform rate>"
 * Written by every checkout next to platform_fee_cents (the whole
 * application fee); read back when the order is written and when Stripe's
 * real fee is recorded (lib/payments/stripe/reconcile-processing-fee.ts), and
 * by a refund to give back the Storelib part (lib/payments/fee-refund.ts).
 */
export const FEE_SPLIT_METADATA_KEY = "fee_split"

export function feeSplitMetadata(fee: Partial<Pick<FeeCalculation, "storelibFeeCents" | "processingRecoveryCents" | "feeRate">>): string {
  const rate = typeof fee.feeRate === "number" && Number.isFinite(fee.feeRate) ? Number(fee.feeRate.toFixed(6)) : 0
  const whole = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0))
  return `w19:${whole(fee.storelibFeeCents)}:${whole(fee.processingRecoveryCents)}:${rate}`
}

export interface FeeSplit {
  storelibFeeCents: number
  processingRecoveryCents: number
  feeRate: number
}

/** The two parts from a payment's metadata, or null for a payment made before wave 19 (no split recorded). */
export function parseFeeSplit(value: unknown): FeeSplit | null {
  if (typeof value !== "string") return null
  const m = /^w19:(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(value.trim())
  if (!m) return null
  const feeRate = Number(m[3])
  if (!(feeRate >= 0 && feeRate < 1)) return null
  return { storelibFeeCents: Number(m[1]), processingRecoveryCents: Number(m[2]), feeRate }
}
