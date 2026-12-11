"use client"

/**
 * ===========================================================================
 *  THE CHECKOUT'S PAGE, ONE SHAPE FOR EVERY CHECKOUT (round 78)
 * ===========================================================================
 * The owner asked for every checkout to sit "a little bit" more like
 * Shopify's: the form on white at the left, the order on a light grey panel
 * at the right that runs the page's full height behind a hairline, and a bar
 * across the top with the store at the left and a bag at the right.
 *
 * On a phone the order folds into one grey bar under the top bar, "Show
 * order summary" with the total at its end, and the form has the whole
 * width. A computer always shows the order; it is open in the server's HTML
 * at that width already (the lg: rows below), so nothing moves when the page
 * wakes up.
 *
 * Used by Storelib's own checkout (checkout-client.tsx), a website's
 * checkout (site/site-checkout.tsx), a shipped order's checkout
 * (physical/physical-checkout.tsx) and a membership (membership-checkout.tsx).
 * The bars above it are their own (each knows where Back goes); they share
 * BAR_INNER so the store's name lines up with the form under it.
 *
 * Round 79: on a computer the order stays in view while the form scrolls
 * (sticky inside the full height grey column); a phone keeps the fold.
 */

import * as React from "react"
import { ChevronDown, ShoppingBag } from "lucide-react"
import { cn } from "@/lib/utils"
import { useCt } from "./words"

/* 2 x (520px column + 38px gutter) + 2 x 38px: the bar's ends meet the two columns' outer edges. */
export const BAR_INNER = "mx-auto flex h-16 w-full max-w-[1192px] items-center gap-1.5 px-3 sm:px-5 lg:h-[72px] lg:px-[34px]"

/* The bar itself: white on one hairline, no shadow. */
export const BAR_CLASS = "relative z-10 border-b border-[#dedede] bg-white pt-[env(safe-area-inset-top)]"

/** The grey of the order's panel. */
export const SUMMARY_GREY = "#f5f5f5"

/** The bag at the right of the bar: back to the shop. A 44px target round a 24px bag. */
export function BagLink({ href, onClick, label }: { href: string; onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void; label?: string }) {
  const ct = useCt()
  const name = label ?? ct("Continue shopping")
  return (
    <a
      href={href}
      onClick={onClick}
      aria-label={name}
      title={name}
      data-continue=""
      className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-[var(--ck-accent,#2563eb)] outline-none transition-[background-color,scale] duration-150 hover:bg-black/[0.04] focus-visible:outline-2 focus-visible:outline-[var(--ck-accent,#2563eb)] active:scale-[0.94] [-webkit-tap-highlight-color:transparent]"
    >
      <ShoppingBag aria-hidden strokeWidth={1.75} className="h-6 w-6" />
    </a>
  )
}

export function CheckoutSplit({
  summary,
  total,
  children,
  summaryLabel,
  className,
  defaultOpen = false,
}: {
  /** The order: lines, code, totals. Drawn once; the panel moves, not the content. */
  summary: React.ReactNode
  /** The total, written as the page writes money, for the phone's bar. */
  total: string
  /** The form. */
  children: React.ReactNode
  summaryLabel?: string
  className?: string
  defaultOpen?: boolean
}) {
  const ct = useCt()
  const [open, setOpen] = React.useState(defaultOpen)
  const [wide, setWide] = React.useState(false)
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)")
    const read = () => setWide(mq.matches)
    read()
    mq.addEventListener("change", read)
    return () => mq.removeEventListener("change", read)
  }, [])
  const shown = open || wide
  return (
    <div data-checkout-split="" className={cn("grid flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-2", className)}>
      {/* ── The order: first on a phone (under its bar), the right column on a computer. ── */}
      <aside
        aria-label={summaryLabel ?? ct("Order summary")}
        data-summary=""
        className="border-b border-[#dedede] bg-[#f5f5f5] lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:border-b-0 lg:border-l"
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={shown}
          aria-controls="checkout-order"
          data-summary-toggle=""
          className="flex min-h-[60px] w-full cursor-pointer items-center gap-2 px-5 py-3 text-left outline-none focus-visible:bg-black/[0.03] lg:hidden [-webkit-tap-highlight-color:transparent]"
        >
          <span className="text-[14px] text-[var(--ck-accent,#2563eb)]">{open ? ct("Hide order summary") : ct("Show order summary")}</span>
          <ChevronDown
            aria-hidden
            className={cn("h-4 w-4 text-[var(--ck-accent,#2563eb)] transition-[rotate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", open && "rotate-180")}
          />
          <span data-total="" className="ml-auto text-[18px] font-semibold tabular-nums text-[#1a1a2e]">
            {total}
          </span>
        </button>
        <div
          id="checkout-order"
          data-open={shown ? "" : undefined}
          inert={!shown}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:flex-1 lg:grid-rows-[1fr] lg:opacity-100",
            shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          {/*
            STICKY ON A COMPUTER (round 79, the owner). The grey panel is the
            whole column, as tall as the form; the order inside it stays in
            view while the form scrolls, held at the top of the screen (below
            the notch in the app). An order taller than the screen scrolls
            inside itself instead of being cut off. The fold's clip is a
            phone's only: overflow-hidden on a computer would stop the sticky.
          */}
          <div className="min-h-0 overflow-hidden lg:overflow-visible">
            <div
              data-summary-body=""
              className="checkout-enter px-5 pb-6 pt-1 sm:px-6 lg:sticky lg:top-[env(safe-area-inset-top,0px)] lg:max-h-[calc(100dvh-env(safe-area-inset-top,0px))] lg:overflow-y-auto lg:overscroll-contain lg:px-[38px] lg:pb-16 lg:pt-[38px]"
            >
              <div className="mx-auto w-full max-w-[520px] lg:mx-0 lg:max-w-[460px]">{summary}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* ── The form: white, the left column. ── */}
      <main className="checkout-enter bg-white px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:col-start-1 lg:row-start-1 lg:px-[38px] lg:pb-16 lg:pt-[38px] [animation-delay:60ms]">
        <div className="mx-auto w-full max-w-[520px] lg:ml-auto lg:mr-0">{children}</div>
      </main>
    </div>
  )
}
