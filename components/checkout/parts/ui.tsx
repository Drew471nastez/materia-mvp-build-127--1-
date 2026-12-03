"use client"

/**
 * ===========================================================================
 *  THE CHECKOUT'S OWN FORM PIECES
 * ===========================================================================
 * Drawn after Stripe Checkout: slim boxes on a hairline border with a
 * shadow you feel more than see, labels small and grey above them, and
 * placeholders a light grey so a typed value is never mistaken for one.
 *
 * 48px boxes since round 80 (56 in round 78, 44 before), 14px text, as
 * Shopify's checkout draws them. On iOS alone the text is 16px
 * (globals.css, `@supports (-webkit-touch-callout: none)`): Safari zooms the
 * whole page into any field set smaller, and a checkout that jumps when you
 * tap it feels broken.
 *
 * The same values are handed to Stripe's own fields (`stripeAppearance` in
 * stripe-pay.tsx) so the card number and the name box beside it are one
 * family.
 */

import * as React from "react"
import { cn } from "@/lib/utils"
import { PLATFORM_CURRENCY } from "@/lib/checkout/currency"
import { currencyMarkOf, formatCurrency } from "@/lib/markets/money"
import { useCt } from "./words"
import { InfoTip } from "./info-tip"

export const INK = "#1a1a2e"

/*
  ROUND 78, THE CHECKOUT IN SHOPIFY'S SHAPE (the owner: "a little bit" more
  like Shopify's checkout, clean and smooth). Fields are 56px with the label
  inside the box (globals.css .ck-field), on a #d9d9d9 hairline with an 8px
  corner and no shadow, and the focus is a ring in the checkout's accent.
  Pay is 64px in the accent: blue, or the store's own button colour where a
  checkout is handed one (CheckoutAccent).
*/
/*
  ROUND 80, THE FIELDS AS SHOPIFY DRAWS THEM (the owner's screenshots of
  Shopify's checkout): 48px tall, a 10px corner, a 1px #dedede border, 14px
  text with an #707070 placeholder, 11px in from the left. The label still
  floats inside the box. Email, the security code and the order's Shipping
  line carry a question mark that explains them (info-tip.tsx).
*/
export const CHECKOUT_BLUE = "#2563eb"
export const FIELD_BORDER = "#dedede"
export const FIELD_RADIUS = "10px"
export const FIELD_PLACEHOLDER = "#707070"
const AccentContext = React.createContext<string>(CHECKOUT_BLUE)

/** The checkout's action colour for everything inside it: Pay, the focus ring, ticked boxes, the chosen tile, and Stripe's own fields. */
export function CheckoutAccent({ color, children }: { color?: string | null; children: React.ReactNode }) {
  const accent = color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : CHECKOUT_BLUE
  return (
    <AccentContext.Provider value={accent}>
      <div className="contents" style={{ ["--ck-accent" as string]: accent }}>
        {children}
      </div>
    </AccentContext.Provider>
  )
}

/** The accent as a colour value, for what cannot read a CSS variable (Stripe's Appearance API). */
export function useCheckoutAccent(): string {
  return React.useContext(AccentContext)
}

/*
  A CHOICE AS A CARD (round 79). The owner's screenshot of the chosen
  shipping method: the blue edge thicker at the left, square corners at the
  left and round at the right. Each choice was a row inside one clipped,
  bordered box with an inset ring drawn over it, so the box's grey line and
  the ring's blue line doubled on some sides and the clip cut the corners on
  others. Now every choice is its own card: one 1px border on all four
  sides, the same corner as a field at each (10px since round 80), the chosen one with the border in the
  accent and a pale tint of it, no ring, nothing clipping it. Used by the
  shipping methods, the pickup points, Ship or Pick up, the membership's
  Monthly or Yearly, and the card or cash choice.
*/
export const OPTION_CARD = "rounded-[10px] border transition-[border-color,background-color] duration-150"
export const OPTION_ON = "border-[var(--ck-accent,#2563eb)] bg-[color-mix(in_srgb,var(--ck-accent,#2563eb)_6%,white)]"
export const OPTION_OFF = "border-[#dedede] bg-white hover:border-[#bdbdbd]"
/** One choice's card, chosen or not. */
export function optionCard(selected: boolean, className?: string): string {
  return cn(OPTION_CARD, selected ? OPTION_ON : OPTION_OFF, className)
}

/* Kept for the pieces that still lift a box off the page (the cash choice). The fields themselves are flat since round 78. */
export const FIELD_SHADOW = "0 1px 1px rgba(0,0,0,0.03), 0 3px 6px rgba(0,0,0,0.02)"

export const inputClass =
  "ck-input block h-12 w-full min-w-0 rounded-[10px] border border-[#dedede] bg-white px-[11px] text-[14px] text-[#1a1a2e] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#707070] focus:border-[var(--ck-accent,#2563eb)] focus:shadow-[0_0_0_1px_var(--ck-accent,#2563eb)] aria-[invalid=true]:border-[#dc2626] aria-[invalid=true]:shadow-[0_0_0_1px_#dc2626] disabled:bg-[#f5f5f5] disabled:text-[#9ca3af]"

/**
 * True where the browser zooms into a field set under 16px: Safari on an
 * iPhone or iPad, and the iOS app's WKWebView. Read off a CSS feature only
 * iOS has, never the user agent: the same test globals.css makes for .ck-input.
 */
export function zoomsSmallFields(): boolean {
  try {
    return typeof CSS !== "undefined" && CSS.supports("-webkit-touch-callout", "none")
  } catch {
    return false
  }
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3.5 flex items-baseline justify-between gap-3">
      <h2 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#1a1a2e]">{children}</h2>
      {aside}
    </div>
  )
}

export function Field({
  id,
  label,
  error,
  hint,
  tip,
  children,
  className,
}: {
  id: string
  label: string
  error?: string | null
  hint?: React.ReactNode
  /** A question mark at the field's right edge that says this on hover, focus or a tap (info-tip.tsx). */
  tip?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("ck-field min-w-0", className)} data-tip={tip ? "" : undefined}>
      {children}
      <label htmlFor={id} className="ck-label mb-1.5 block text-[13px] font-medium text-[#4b5563]">
        {label}
      </label>
      {tip ? <InfoTip text={tip} className="ck-tip" /> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-[#dc2626]">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[12.5px] text-[#6b7280]">{hint}</p>
      ) : null}
    </div>
  )
}

export const TextInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function TextInput({ invalid, className, ...rest }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} className={cn(inputClass, className)} {...rest} />
  },
)

/**
 * A square box with a check, the size of a fingertip's target around it.
 *
 * Ticking it moves only opacity and scale: the near-black fill grows out of
 * the box's middle and the check follows it in a beat later with a little
 * give; unticking is the same backwards and quicker, so it never lingers. The
 * box itself sinks a touch while it is pressed, wherever on the row the press
 * lands.
 *
 * A NAMED GROUP, group/check, and not `group`: on a touch screen globals.css
 * switches off every transition inside a `.group` (the hover flash rule
 * under `@media (hover: none)`), which is where this box used to lose its
 * animation on every phone and only ever snapped.
 */
export function CheckRow({
  id,
  checked,
  onChange,
  children,
  invalid,
}: {
  id: string
  checked: boolean
  onChange: (on: boolean) => void
  children: React.ReactNode
  invalid?: boolean
}) {
  return (
    <label htmlFor={id} className="group/check flex cursor-pointer items-start gap-2.5 py-1 text-[14px] leading-[1.45] text-[#4b5563] [-webkit-tap-highlight-color:transparent]">
      <span
        data-check-box=""
        className="relative mt-[1px] grid h-[18px] w-[18px] shrink-0 place-items-center transition-[scale] duration-150 ease-out group-active/check:scale-[0.9] motion-reduce:transition-none"
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={invalid || undefined}
          className={cn(
            "absolute inset-0 m-0 h-[18px] w-[18px] cursor-pointer appearance-none rounded-[4px] border bg-white transition-[border-color] duration-200 ease-out",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ck-accent,#2563eb)]",
            checked ? "border-[var(--ck-accent,#2563eb)]" : invalid ? "border-[#dc2626]" : "border-[#c9ccd2] group-hover/check:border-[#9ca3af]",
          )}
        />
        {/* The fill grows from the middle; the tick then draws itself, left to right, like a pen stroke. Out, both simply fade. */}
        <span
          aria-hidden
          data-check-fill=""
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[4px] bg-[var(--ck-accent,#2563eb)] transition-[opacity,scale] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            checked ? "scale-100 opacity-100 duration-[220ms]" : "scale-[0.7] opacity-0 duration-[180ms]",
          )}
        />
        <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none relative h-3 w-3 text-white" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M20 6 9 17l-5-5"
            pathLength={1}
            className={cn(
              "[stroke-dasharray:1] transition-[stroke-dashoffset,opacity] motion-reduce:transition-none",
              checked
                ? "opacity-100 [stroke-dashoffset:0] delay-[60ms] duration-[260ms] ease-[cubic-bezier(0.65,0,0.35,1)]"
                : "opacity-0 [stroke-dashoffset:1] duration-[140ms] ease-out",
            )}
          />
        </svg>
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  )
}

/**
 * ===========================================================================
 *  OPENS AND CLOSES THE SAME WAY
 * ===========================================================================
 * A piece of the page that folds away (the code field, the tip's choices, the
 * order on a phone). The height goes through grid rows, 0fr to 1fr, which
 * reaches the content's own height without measuring it, and the content
 * fades and settles 4px as it goes, so closing is the opening played
 * backwards rather than a cut.
 *
 * `pad` keeps a 3px margin inside the clip so a focused field's ring is not
 * cut off at the edges; the caller hands it back with a -3px margin around
 * the whole group. `tall` is for a block of several hundred pixels (the
 * order on a phone), which reads as rushed at the short pieces' 260ms.
 */
export function Reveal({
  open,
  children,
  id,
  pad = false,
  tall = false,
  className,
}: {
  open: boolean
  children: React.ReactNode
  id?: string
  pad?: boolean
  tall?: boolean
  className?: string
}) {
  const time = tall ? "duration-[380ms]" : "duration-[260ms]"
  return (
    <div
      id={id}
      data-open={open ? "" : undefined}
      inert={!open}
      aria-hidden={!open || undefined}
      className={cn(
        "grid transition-[grid-template-rows,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        time,
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            "transition-[translate] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            time,
            open ? "translate-y-0" : tall ? "-translate-y-2" : "-translate-y-1",
            pad && "p-[3px]",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

/** "OR" between the express buttons and the form, as a rule with a word in it. */
export function OrDivider() {
  return (
    <div data-or="" className="my-6 flex items-center gap-4 text-[13px] text-[#707070]" aria-hidden>
      <span className="h-px flex-1 bg-[#dedede]" />
      OR
      <span className="h-px flex-1 bg-[#dedede]" />
    </div>
  )
}

/**
 * `late`: fades in only after 250ms. For a wait that is usually over before
 * then (a Back through history lands in well under a tenth of a second), so
 * a quick one shows nothing rather than a flicker, and a slow one still says
 * it is on its way. Written inline because both animations share one
 * `animation` property; the fade is globals.css's checkout-paid-in.
 */
export function Spinner({ className, late = false }: { className?: string; late?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)}
      style={late ? { animation: "spin 1s linear infinite, checkout-paid-in 180ms ease-out 250ms both" } : undefined}
    />
  )
}

/**
 * The one primary action. Full width, 48px, a small 8px corner, lit along
 * its top edge and sitting on a short shadow, the way Stripe's Pay is.
 */
/**
 * PAY SITS IN ITS PLACE AT THE END OF THE FORM (round 11, the owner: "In all checkouts across Storelib, don't make the
 * Buy button sticky at the bottom of the page."). Round 21 had pinned it to the foot of a phone's screen; now it is a
 * plain block under the terms, in the normal flow, on a phone and a desktop alike. The page's own bottom padding
 * (`pb-[max(2.5rem,env(safe-area-inset-bottom))]` on each checkout's <main>) keeps it clear of the home indicator, so
 * this box needs no safe-area room of its own. The wrapper stays so every checkout places Pay the same way.
 */
export function PayDock({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div data-pay-dock="" className={cn("mt-5", className)}>
      {children}
    </div>
  )
}

export function PayButton({
  children,
  busy,
  disabled,
  onClick,
}: {
  children: React.ReactNode
  busy?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-pay=""
      className="relative flex h-16 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--ck-accent,#2563eb)] text-[17px] font-semibold text-white transition-[filter,scale,opacity] duration-150 hover:brightness-[0.93] active:scale-[0.99] active:brightness-[0.86] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ck-accent,#2563eb)] disabled:cursor-not-allowed disabled:opacity-60 [-webkit-tap-highlight-color:transparent]"
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  )
}

export function ErrorBanner({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="checkout-rise flex items-start gap-2.5 rounded-[8px] border border-[#fecaca] bg-[#fef2f2] px-3.5 py-3 text-[14px] leading-snug text-[#991b1b]">
      <span aria-hidden className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#dc2626]" />
      <span className="min-w-0">{children}</span>
    </div>
  )
}

/*
  STRIPE'S WORDMARK, from Font Awesome's brand set (react-icons FaStripe),
  cut to the letters' own box so it sits on the text's baseline.
*/
const STRIPE_WORDMARK =
  "M165 144.7l-43.3 9.2-.2 142.4c0 26.3 19.8 43.3 46.1 43.3 14.6 0 25.3-2.7 31.2-5.9v-33.8c-5.7 2.3-33.7 10.5-33.7-15.7V221h33.7v-37.8h-33.7zm89.1 51.6l-2.7-13.1H213v153.2h44.3V233.3c10.5-13.8 28.2-11.1 33.9-9.3v-40.8c-6-2.1-26.7-6-37.1 13.1zm92.3-72.3l-44.6 9.5v36.2l44.6-9.5zM44.9 228.3c0-6.9 5.8-9.6 15.1-9.7 13.5 0 30.7 4.1 44.2 11.4v-41.8c-14.7-5.8-29.4-8.1-44.1-8.1-36 0-60 18.8-60 50.2 0 49.2 67.5 41.2 67.5 62.4 0 8.2-7.1 10.9-17 10.9-14.7 0-33.7-6.1-48.6-14.2v40c16.5 7.1 33.2 10.1 48.5 10.1 36.9 0 62.3-15.8 62.3-47.8 0-52.9-67.9-43.4-67.9-63.4zM640 261.6c0-45.5-22-81.4-64.2-81.4s-67.9 35.9-67.9 81.1c0 53.5 30.3 78.2 73.5 78.2 21.2 0 37.1-4.8 49.2-11.5v-33.4c-12.1 6.1-26 9.8-43.6 9.8-17.3 0-32.5-6.1-34.5-26.9h86.9c.2-2.3.6-11.6.6-15.9zm-87.9-16.8c0-20 12.3-28.4 23.4-28.4 10.9 0 22.5 8.4 22.5 28.4zm-112.9-64.6c-17.4 0-28.6 8.2-34.8 13.9l-2.3-11H363v204.8l44.4-9.4.1-50.2c6.4 4.7 15.9 11.2 31.4 11.2 31.8 0 60.8-23.2 60.8-79.6.1-51.6-29.3-79.7-60.5-79.7zm-10.6 122.5c-10.4 0-16.6-3.8-20.9-8.4l-.3-66c4.6-5.1 11-8.8 21.2-8.8 16.2 0 27.4 18.2 27.4 41.4.1 23.9-10.9 41.8-27.4 41.8zm-126.7 33.7h44.6V183.2h-44.6z"

/**
 * "Powered by stripe · Terms · Privacy", one quiet line just under the main
 * button, as Stripe Checkout signs its own. On every checkout, a free one
 * too, so the page ends the same way whatever it costs. Terms and Privacy
 * are the site's own pages (app/terms, app/privacy), in a new tab so the
 * order is still here after reading them.
 */
export function PoweredByStripe() {
  const ct = useCt()
  const link = "rounded-[4px] px-1 py-1.5 transition-colors hover:text-[#1a1a2e] focus-visible:outline-2 focus-visible:outline-[#1a1a2e]/40"
  return (
    <p data-powered-by="" className="mt-3.5 flex flex-wrap items-center justify-center gap-x-1 text-[12.5px] text-[#8b919a]">
      <a href="https://stripe.com" target="_blank" rel="noopener noreferrer" className={cn(link, "inline-flex items-center gap-1")}>
        {ct("Powered by")}
        <svg viewBox="0 120 640 272" aria-label="Stripe" role="img" className="mt-[1px] h-[14px] w-auto" fill="currentColor">
          <path d={STRIPE_WORDMARK} />
        </svg>
      </a>
      <span aria-hidden className="text-[#c4c8ce]">
        ·
      </span>
      <a href="/terms" target="_blank" className={link}>
        {ct("Terms")}
      </a>
      <span aria-hidden className="text-[#c4c8ce]">
        ·
      </span>
      <a href="/privacy" target="_blank" className={link}>
        {ct("Privacy")}
      </a>
    </p>
  )
}

/*
  THE CURRENCY THE CARD IS CHARGED IN (lib/checkout/currency PLATFORM_CURRENCY,
  the same NEXT_PUBLIC_PLATFORM_CURRENCY every PaymentIntent is made in, through
  lib/payments/fees/currency-rules platformChargeCurrency). It said "USD" here
  whatever was charged; production charges USD (the live build inlines it), so
  nothing changes there, and a deployment charging lei now shows lei too.
*/
export const CHECKOUT_CURRENCY = PLATFORM_CURRENCY

/* `currency`: a checkout that knows its store's currency can pass it; inside <CheckoutCurrency>, useMoney() reads it for you. */
export const money = (cents: number, currency: string = CHECKOUT_CURRENCY) => formatCurrency((cents || 0) / 100, (currency || CHECKOUT_CURRENCY).toUpperCase(), "en-US")

/** The charge currency's own mark for an amount field ("$", "RON"), as money() writes it. */
export const CURRENCY_MARK = markOf(CHECKOUT_CURRENCY)

/** An amount in a given currency, written as money() writes the platform's, or in `locale`'s way (lib/markets/checkout-charge checkoutMoneyLocale). */
export function moneyIn(cents: number, currency: string, locale = "en-US"): string {
  return formatCurrency((cents || 0) / 100, currency.toUpperCase(), locale)
}

/** A currency's own mark for an amount field ("$", "lei", "€"), as money() writes it. */
export function markOf(currency: string): string {
  return currencyMarkOf(currency, "en-US").mark
}

/*
  THE CURRENCY THIS CHECKOUT CHARGES IN. A store's website checkout and its
  cart checkout charge in the store's own currency (lib/store/selling-currency,
  Settings › Country & Currency), and wrap themselves in <CheckoutCurrency>
  with it; every amount, the tip and amount fields and Stripe's card form
  then read it here. Storelib's own checkout (/checkout) sets none and keeps
  the platform's currency, exactly as before.
*/
const CurrencyContext = React.createContext<string>(CHECKOUT_CURRENCY.toUpperCase())
/* How the amounts are written: en-US as every store price is, or the page's language for a market's currency. */
const MoneyLocaleContext = React.createContext<string>("en-US")

export function CheckoutCurrency({ currency, locale, children }: { currency: string; locale?: string; children: React.ReactNode }) {
  return (
    <CurrencyContext.Provider value={currency.toUpperCase()}>
      <MoneyLocaleContext.Provider value={locale || "en-US"}>{children}</MoneyLocaleContext.Provider>
    </CurrencyContext.Provider>
  )
}

/** "RON": the currency this checkout charges in. */
export function useCheckoutCurrency(): string {
  return React.useContext(CurrencyContext)
}

/** money() in this checkout's currency, written the way its page writes it. */
export function useMoney(): (cents: number) => string {
  const currency = useCheckoutCurrency()
  const locale = React.useContext(MoneyLocaleContext)
  return React.useCallback((cents: number) => moneyIn(cents, currency, locale), [currency, locale])
}

/** CURRENCY_MARK in this checkout's currency. */
export function useCurrencyMark(): string {
  return markOf(useCheckoutCurrency())
}
