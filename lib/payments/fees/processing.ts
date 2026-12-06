/**
 * ===========================================================================
 *  PAYMENT PROCESSING (STRIPE), PASSED THROUGH TO THE SELLER (wave 19)
 * ===========================================================================
 * WHY THIS EXISTS. Every sale is a destination charge on Storelib's platform
 * account (transfer_data.destination + application_fee_amount), and connected
 * accounts are opened with controller.fees.payer = "application"
 * (lib/payments/stripe/account-attempts.ts). So Stripe takes its processing
 * fee, and any currency conversion, from STORELIB's balance, not the
 * seller's (docs/audits/currency-audit-2026-10-18.md 2.2, point 4). Until
 * wave 19 that came out of Storelib's own fee. The owner approved "pass
 * Stripe through": the seller covers it, collected inside the same
 * application fee, and shown as its own line ("Payment processing (Stripe)"),
 * never mixed into "Storelib fee".
 *
 * WHAT STRIPE CHARGES THE PLATFORM. The platform account is in Romania
 * (docs/stripe-connect-checklist.md: "Storelib's platform account is in
 * Romania", STRIPE_PLATFORM_COUNTRY=RO) and settles in RON (the platform
 * currency defaults to RON, lib/payments/fees/currency-rules.ts). Stripe's
 * published card pricing for a Romanian account (stripe.com/ro/pricing):
 *   standard EEA cards   1.5% + RON 1.00
 *   premium EEA cards    1.9% + RON 1.00
 *   UK cards             2.5% + RON 1.00
 *   international cards  3.25% + RON 1.00
 *   currency conversion  +2% when the charge is not in a settlement currency
 * RON 1.00 is about $0.22 / EUR 0.20 / GBP 0.17 (the 4.6 RON/USD the fee
 * tables already use). Confirm the contracted rates in the Stripe Dashboard;
 * every order records what Stripe really took (orders.stripe_processing_fee_cents,
 * from the charge's balance transaction) next to what was recovered, so any
 * gap shows in /admin and can be corrected here.
 *
 * THE ESTIMATE PER CHARGE CURRENCY. The buyer's card is not known when the
 * fee is set (it is fixed on the PaymentIntent before the card is entered),
 * so each currency takes the rate of the card a buyer paying in it most
 * likely has, rounded to the side where Storelib does not lose:
 *   RON  1.9% + 1.00 lei   EEA cards (premium rate covers standard), no conversion
 *   EUR  3.9% + EUR 0.20   EEA premium 1.9% + 2% conversion to RON
 *   GBP  4.5% + GBP 0.18   UK cards 2.5% + 2% conversion
 *   USD  5.25% + $0.23     international cards 3.25% + 2% conversion
 *   CAD  5.25% + C$0.31    the same
 *   AUD  5.25% + A$0.34    the same
 *   JPY  5.25% + 35 yen    the same (zero-decimal currency)
 * The conversion part (conversionPercent) is charged only for a currency
 * that is not in PLATFORM_SETTLEMENT_CURRENCIES: when Storelib adds a USD,
 * EUR or GBP bank account to the platform (multi-currency settlement, no
 * conversion), list it there and that currency's sellers stop paying the 2%.
 *
 * NOT COVERED (Storelib's own cost, as today): dispute fees (losses.payments
 * = application), Connect's per-account and payout fees, refunds' lost
 * processing on the platform side beyond what is kept below.
 *
 * ROUNDING. The recovery rounds UP to the minor unit (never under-recovers by
 * rounding); the fixed part is whole minor units already.
 *
 * Pure and client safe: fee previews in the browser use the same numbers.
 */

import { UnsupportedFeeCurrencyError } from "./currency-rules"

/** Currencies the platform account settles in without a conversion. RON only, until a bank account in another currency is added in Stripe. */
export const PLATFORM_SETTLEMENT_CURRENCIES: readonly string[] = ["RON"]

export interface ProcessingRecoveryRule {
  /** ISO 4217, upper case. */
  currency: string
  /** The card part of Stripe's rate, as a fraction (0.019 = 1.9%). */
  cardPercent: number
  /** Stripe's conversion fee for a charge outside the settlement currencies, as a fraction. */
  conversionPercent: number
  /** The fixed part, in this currency's minor units (whole units for a zero-decimal currency). */
  fixedMinor: number
}

export const PROCESSING_RECOVERY_RULES: Readonly<Record<string, ProcessingRecoveryRule>> = {
  RON: { currency: "RON", cardPercent: 0.019, conversionPercent: 0.02, fixedMinor: 100 },
  EUR: { currency: "EUR", cardPercent: 0.019, conversionPercent: 0.02, fixedMinor: 20 },
  GBP: { currency: "GBP", cardPercent: 0.025, conversionPercent: 0.02, fixedMinor: 18 },
  USD: { currency: "USD", cardPercent: 0.0325, conversionPercent: 0.02, fixedMinor: 23 },
  CAD: { currency: "CAD", cardPercent: 0.0325, conversionPercent: 0.02, fixedMinor: 31 },
  AUD: { currency: "AUD", cardPercent: 0.0325, conversionPercent: 0.02, fixedMinor: 34 },
  JPY: { currency: "JPY", cardPercent: 0.0325, conversionPercent: 0.02, fixedMinor: 35 },
}

/** A currency with no processing rule is refused like one with no fee rule: checkout answers that the currency is not available. */
export { UnsupportedFeeCurrencyError as UnsupportedProcessingCurrencyError }

/** The percent (fraction) and fixed part Storelib recovers for a charge in this currency. Throws for a currency with no rule. */
export function processingRateFor(currency: string): { percent: number; fixedMinor: number; converts: boolean } {
  const key = currency.trim().toUpperCase()
  const rule = PROCESSING_RECOVERY_RULES[key]
  if (!rule) throw new UnsupportedFeeCurrencyError(key)
  const converts = !PLATFORM_SETTLEMENT_CURRENCIES.includes(key)
  /* Rounded to 4 decimals so 0.0325 + 0.02 is 0.0525, not 0.052500000000000005. */
  const percent = Math.round((rule.cardPercent + (converts ? rule.conversionPercent : 0)) * 10_000) / 10_000
  return { percent, fixedMinor: rule.fixedMinor, converts }
}

/** What Storelib recovers for Stripe's processing on a charge of `chargeMinor`. Zero for a zero (or negative) charge. */
export function processingRecoveryMinor(chargeMinor: number, currency: string): number {
  const charge = Math.max(0, Math.floor(Number(chargeMinor) || 0))
  if (charge === 0) return 0
  const { percent, fixedMinor } = processingRateFor(currency)
  /* Up to the minor unit; the tiny epsilon keeps 1000 * 0.0525 = 52.5 -> 53 and 1000 * 0.019 = 19 (not 19.000000000000004 -> 20). */
  return Math.ceil(charge * percent - 1e-9) + fixedMinor
}

/** "5.25% + $0.23" style label pieces, for previews. */
export function processingRateLabel(currency: string): { percent: string; fixedMinor: number } {
  const { percent, fixedMinor } = processingRateFor(currency)
  return { percent: `${Number((percent * 100).toFixed(2))}%`, fixedMinor }
}
