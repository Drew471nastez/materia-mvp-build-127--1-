/**
 * ===========================================================================
 *  CENTS IN STORELIB, DECIMALS ON SCREEN
 * ===========================================================================
 * Storelib keeps every amount as an integer in the currency's smallest unit
 * (`amount_cents`, and the same for yen, where the smallest unit is one yen).
 * A person reads it in the MAJOR unit: 12.34 dollars is `12.34`, 1,200 yen
 * is `1200`, 1.234 dinars is `1.234`.
 *
 * The smallest unit is the one Stripe's API counts in, because every
 * amount Storelib keeps came from Stripe or goes to it
 * (docs.stripe.com/currencies). Most currencies have 2 decimals, these have
 * 0 and these have 3. No float arithmetic on money: the conversion works on
 * the digits.
 *
 * Four currencies are counted in hundredths by Stripe but have no coins
 * worth showing (WHOLE_ON_SCREEN): ISK and UGX are always sent as two
 * decimal values ending in 00 (5 kr is 500), and a HUF or TWD payout must be
 * a whole number of forints or dollars (a multiple of 100). They used to be
 * read as zero decimal here, so 5 kr from Stripe showed as 500 kr.
 */
import { formatCurrency, minorUnits } from "@/lib/markets/money"

/** Currencies with no minor unit, as Stripe counts them. */
const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "VND", "VUV", "XAF", "XOF", "XPF",
])

/**
 * Counted in hundredths by Stripe, written without decimals, and paid out
 * only in whole units (docs.stripe.com/currencies#special-cases).
 */
const WHOLE_ON_SCREEN = new Set(["HUF", "ISK", "TWD", "UGX"])

/** Currencies with three decimals. */
const THREE_DECIMAL = new Set(["BHD", "JOD", "KWD", "LYD", "OMR", "TND"])

/** How many decimals a currency's major unit has. */
export function decimalsOf(currency: string): number {
  const c = currency.trim().toUpperCase()
  if (ZERO_DECIMAL.has(c)) return 0
  if (THREE_DECIMAL.has(c)) return 3
  return 2
}

/**
 * An integer amount in the smallest unit, as a decimal string: 1234 USD is "12.34", 1234 JPY is "1234", 1234 KWD is "1.234".
 * Refuses anything that is not a whole number of smallest units.
 */
export function toMajor(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor)) throw new Error("An amount must be a whole number of the smallest unit.")
  const d = decimalsOf(currency)
  const negative = minor < 0
  const digits = String(Math.abs(minor))
  if (d === 0) return (negative ? "-" : "") + digits
  const padded = digits.padStart(d + 1, "0")
  const whole = padded.slice(0, padded.length - d)
  const frac = padded.slice(padded.length - d)
  return `${negative ? "-" : ""}${whole}.${frac}`
}

/**
 * How many decimals to write for this amount: the currency's own, except
 * that HUF, ISK, TWD and UGX are written whole ("5 kr", "12 500 Ft") unless
 * the amount really has a fraction (a HUF balance of 10.45 stays 10.45).
 */
export function shownDecimalsOf(minor: number, currency: string): number {
  const c = currency.trim().toUpperCase()
  const d = decimalsOf(c)
  if (WHOLE_ON_SCREEN.has(c) && Number.isFinite(minor) && Math.round(minor) % 100 === 0) return 0
  return d
}

/**
 * An amount in Stripe's smallest unit, written in `locale`'s way with the
 * currency's own mark: "$12.34", "12,34 €", "5 kr", "12 500 Ft", "¥1,200".
 * For a balance, a payout or a fee; prices a store sets go through
 * lib/markets/money formatMinor.
 */
export function formatStripeMinor(minor: number, currency: string, locale = "en"): string {
  const code = (currency || "usd").trim().toUpperCase()
  const value = Number.isFinite(minor) ? minor : 0
  const shown = shownDecimalsOf(value, code)
  return formatCurrency(value / 10 ** decimalsOf(code), code, locale, { minimumFractionDigits: shown, maximumFractionDigits: shown })
}

/** The same amount as a plain decimal for a CSV cell: "12.34", "5", "1045.00" (no grouping, no mark). */
export function plainStripeMinor(minor: number, currency: string): string {
  const code = (currency || "usd").trim().toUpperCase()
  const value = Number.isFinite(minor) ? minor : 0
  return (value / 10 ** decimalsOf(code)).toFixed(shownDecimalsOf(value, code))
}

/**
 * The most of `minor` Stripe will pay out in one payout of this currency:
 * all of it, except for HUF, ISK, TWD and UGX, where a payout is a whole
 * number of units, so 1045 (10.45 Ft) pays 1000 and the 0.45 stays.
 */
export function payableMinor(minor: number, currency: string): number {
  if (!Number.isFinite(minor) || minor <= 0) return 0
  const whole = Math.floor(minor)
  return WHOLE_ON_SCREEN.has(currency.trim().toUpperCase()) ? whole - (whole % 100) : whole
}

/*
  TWO COUNTS OF THE SAME MONEY. lib/markets/money (prices, rates, conversion) counts in the units Intl gives a
  currency, and Intl writes HUF, ISK, UGX, IDR or COP with no decimals, while Stripe counts all of them in
  hundredths. A Stripe amount handed to convertMinor as it was came out 100 times too big: a 1,045 Ft payout
  (104500 from Stripe) moved 104,500 forints' worth of dollars in the wallet. These two turn one count into the
  other; for USD, EUR, JPY or KWD they change nothing.
*/
/** A Stripe amount in the units lib/markets/money counts in (rounded to them when they have fewer decimals). */
export function stripeToIntlMinor(minor: number, currency: string): number {
  const shift = minorUnits(currency.trim().toUpperCase()) - decimalsOf(currency)
  return shift === 0 ? Math.round(minor) : Math.round(minor * 10 ** shift)
}

/** An amount in lib/markets/money's units back in Stripe's. */
export function intlToStripeMinor(minor: number, currency: string): number {
  const shift = decimalsOf(currency) - minorUnits(currency.trim().toUpperCase())
  return shift === 0 ? Math.round(minor) : Math.round(minor * 10 ** shift)
}

/** The same, as a JSON number. */
export function toMajorNumber(minor: number, currency: string): number {
  return Number(toMajor(minor, currency))
}

/**
 * An amount in the major unit (a number or a decimal string) back to an
 * integer in the smallest unit. Reads the digits, so 0.29 is 29 and never
 * 28.999999. More decimals than the currency has are rounded half up.
 */
export function toMinor(major: number | string | null | undefined, currency: string): number {
  if (major === null || major === undefined || major === "") return 0
  const raw = typeof major === "number" ? numberToPlain(major) : String(major).trim()
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error("Not an amount.")
  const negative = raw.startsWith("-")
  const [wholePart, fracPart = ""] = (negative ? raw.slice(1) : raw).split(".")
  const d = decimalsOf(currency)
  const kept = (fracPart + "0".repeat(d)).slice(0, d)
  const next = fracPart.charCodeAt(d) - 48
  let minor = Number(wholePart) * 10 ** d + (d > 0 ? Number(kept) : 0)
  if (next >= 5) minor += 1
  return negative ? -minor : minor
}

/** A JS number written out without exponent notation. */
function numberToPlain(n: number): string {
  if (!Number.isFinite(n)) throw new Error("Not an amount.")
  const s = String(n)
  if (!/e/i.test(s)) return s
  return n.toFixed(20).replace(/\.?0+$/, "")
}
