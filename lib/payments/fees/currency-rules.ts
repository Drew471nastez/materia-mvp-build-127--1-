/**
 * Explicit per-currency Storelib fee thresholds and fixed fees.
 * Minor units only. No FX conversion at fee time — every selling currency is configured.
 *
 * WAVE 19: the fixed Storelib fee is gone (fixedFeeMinor 0 everywhere) and
 * there is no small-order rate any more, so the threshold changes nothing
 * (kept as data: the table is still THE list of charge currencies checkout
 * accepts, read by lib/store/selling-currency and lib/markets). Stripe's
 * processing, recovered per currency, is lib/payments/fees/processing.ts.
 */

import { decimalsOf } from "@/lib/payments/money"

export interface CurrencyFeeRule {
  /** ISO 4217 */
  currency: string
  /** Gross below this (in minor units) uses micro tier. At or above uses standard + fixed. */
  microThresholdMinor: number
  /** Standard-tier fixed platform fee in this currency's minor units. Zero-decimal: whole units. */
  fixedFeeMinor: number
}

/**
 * Storelib checkout / charge currencies. If a currency is not listed, checkout must fail fee calculation.
 * (Extend this table when enabling a new charge currency — never guess.)
 */
export const CURRENCY_FEE_RULES: Record<string, CurrencyFeeRule> = {
  USD: { currency: "USD", microThresholdMinor: 400, fixedFeeMinor: 0 },
  RON: { currency: "RON", microThresholdMinor: 1840, fixedFeeMinor: 0 },
  EUR: { currency: "EUR", microThresholdMinor: 368, fixedFeeMinor: 0 },
  GBP: { currency: "GBP", microThresholdMinor: 316, fixedFeeMinor: 0 },
  CAD: { currency: "CAD", microThresholdMinor: 544, fixedFeeMinor: 0 },
  AUD: { currency: "AUD", microThresholdMinor: 600, fixedFeeMinor: 0 },
  /** Zero-decimal — thresholds in whole yen */
  JPY: { currency: "JPY", microThresholdMinor: 600, fixedFeeMinor: 0 },
}

export class UnsupportedFeeCurrencyError extends Error {
  readonly currency: string
  constructor(currency: string) {
    super(`Payments are not configured for currency ${currency}.`)
    this.name = "UnsupportedFeeCurrencyError"
    this.currency = currency
  }
}

export function feeRuleForCurrency(currency: string): CurrencyFeeRule {
  const key = currency.trim().toUpperCase()
  const rule = CURRENCY_FEE_RULES[key]
  if (!rule) throw new UnsupportedFeeCurrencyError(key)
  const d = decimalsOf(key)
  if (d === 0) {
    if (!Number.isInteger(rule.microThresholdMinor) || !Number.isInteger(rule.fixedFeeMinor)) {
      throw new Error(`Invalid zero-decimal fee rule for ${key}`)
    }
  }
  return rule
}

export function normalizeChargeCurrency(currency: string): string {
  return currency.trim().toUpperCase()
}

/** Charge currency from platform checkout (lowercase ISO). */
export function platformChargeCurrency(): string {
  const fromEnv = (process.env.NEXT_PUBLIC_PLATFORM_CURRENCY || "ron").toLowerCase()
  return fromEnv === "usd" ? "usd" : "ron"
}

export function platformChargeCurrencyUpper(): string {
  return normalizeChargeCurrency(platformChargeCurrency())
}
