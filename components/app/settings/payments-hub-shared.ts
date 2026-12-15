import { formatStripeMinor } from "@/lib/payments/money"
import type { HubOverview } from "@/lib/payments/hub-types"
import { appLocale } from "@/lib/i18n/format"

export type Overview = HubOverview

/** A balance or payout from Stripe, as Stripe counts it (500 ISK is 5 kr), in the page's language (lib/payments/money). */
export function money(minor: number, currency: string): string {
  return formatStripeMinor(minor, currency, appLocale())
}
