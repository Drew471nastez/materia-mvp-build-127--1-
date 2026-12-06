/**
 * ===========================================================================
 *  WHAT THE COMPARISON PAGES SAY ABOUT STORELIB, READ FROM THE CODE
 * ===========================================================================
 * Every number a comparison page prints about Storelib comes from here, and
 * everything here comes from lib/marketing/facts, which reads the tables
 * checkout and billing use: the fee
 * rules (lib/payments/fees), the plan price (lib/billing/plans), the site
 * limits (lib/sites/plan) and storage (lib/storage/plans). Change a fee and
 * every comparison page, its calculator and its FAQ change with it.
 *
 * Pure and client safe, so the calculator can import it.
 */
import { calculateStorelibFee } from "@/lib/payments/fees/calculate"
import { processingRecoveryMinor } from "@/lib/payments/fees/processing"
import { ratePercentLabel } from "@/lib/payments/fees/config"
import type { StorelibProductKind } from "@/lib/payments/fees/types"
import { PRO_CHECKOUT_PLAN_ID } from "@/lib/billing/plans"
import { FEES, PLANS, proBreakEvenDollars as factsBreakEven } from "@/lib/marketing/facts"
import type { Rate, Source } from "./types"
import { CHECKED_ON } from "./checked"

export type StorelibPlanId = "free" | typeof PRO_CHECKOUT_PLAN_ID

/** The words every page uses for Storelib's plans and fees, from lib/marketing/facts (which reads them from the code). */
export const STORELIB = {
  proPrice: PLANS.pro.price,
  proPriceCents: PLANS.pro.monthlyCents,
  freeRate: ratePercentLabel(PLANS.free.rate),
  proRate: ratePercentLabel(PLANS.pro.rate),
  /** Kept for its readers: one rate per plan since wave 19, so these equal freeRate / proRate. */
  freeSmallRate: ratePercentLabel(PLANS.free.smallOrderRate),
  proSmallRate: ratePercentLabel(PLANS.pro.smallOrderRate),
  /** "" since wave 19: no fixed part. */
  fixed: FEES.fixedCents > 0 ? FEES.fixed : "",
  smallOrderBelow: FEES.smallOrderBelow,
  /** "3%": the Storelib fee on every sale on Free. */
  freeFee: PLANS.free.feeLabel,
  proFee: PLANS.pro.feeLabel,
  /** The same one rate on a product that ships (wave 19). */
  freePhysicalFee: PLANS.free.physicalFeeLabel,
  proPhysicalFee: PLANS.pro.physicalFeeLabel,
  freeSites: PLANS.free.websites,
  proSites: PLANS.pro.websites,
  freeStorage: PLANS.free.storage,
  proStorage: PLANS.pro.storage,
  proCustomDomain: PLANS.pro.ownDomain,
  freeCustomDomain: PLANS.free.ownDomain,
} as const

/**
 * The monthly sales at which Pro's lower rate pays for its price, rounded up
 * to the next $10, the same sum the pricing page's FAQ does (lib/billing/plans planQuestions).
 */
export function proBreakEvenDollars(): number {
  return factsBreakEven()
}

/** Storelib's fee on one sale of `priceCents` in US dollars, exactly as checkout charges it. The comparison pages sell downloads, so digital unless said. */
export function storelibFeeCents(priceCents: number, plan: StorelibPlanId, productKind: StorelibProductKind = "digital"): number {
  return calculateStorelibFee({ grossMinor: priceCents, currency: "USD", sellerPlan: plan === "free" ? "free" : "paid", productKind }).totalStorelibFeeMinor
}

/**
 * Payment processing (Stripe) on one Storelib sale in US dollars, as checkout
 * recovers it (wave 19, passed through to the seller apart from Storelib's
 * fee: lib/payments/fees/processing.ts). The comparison pages use this for
 * Storelib, so their sums match what a seller is really charged.
 */
export function storelibProcessingCents(priceCents: number): number {
  return processingRecoveryMinor(priceCents, "USD")
}

/**
 * Stripe's published standard rate for a domestic US card, sourced like any
 * competitor fact. It is what a competitor that runs on Stripe pays; Storelib's
 * own processing is storelibProcessingCents above.
 */
export const STRIPE_US_RATE: Rate = { percent: 2.9, fixedCents: 30 }

export const STRIPE_PRICING_SOURCE: Source = {
  id: "stripe-pricing",
  title: "Stripe pricing and fees",
  url: "https://stripe.com/pricing",
  publisher: "Stripe",
  checkedOn: CHECKED_ON,
}

/** Where a reader checks Storelib's own numbers. */
export const STORELIB_FEE_HELP_PATH = "/orders-and-payouts/fees"
