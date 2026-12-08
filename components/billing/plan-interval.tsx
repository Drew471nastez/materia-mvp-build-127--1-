"use client"

/**
 * ===========================================================================
 *  MONTHLY OR YEARLY, ONCE A PAGE (the owner, 2026-12)
 * ===========================================================================
 * Yearly is ten months' price: Grow 190 and Pro 990 a year. One value for the
 * whole page, so the cards, the comparison and the checkout a button starts
 * all say the same interval.
 *
 * Only while yearly is sold (lib/billing/plan-config yearlyOn: the deploy
 * names both yearly Stripe prices). Until then there is no switch, the value
 * is always "month", and nothing on any page changes.
 *
 * The choice lives for the visit (sessionStorage), and a link may carry it
 * (?interval=year, from /pricing through sign up to the upgrade page).
 */
import * as React from "react"
import { yearlyOn, type BillingInterval } from "@/lib/billing/plan-config"
import { tt } from "@/lib/i18n/text"

const STORE_KEY = "storelib:plan-interval"

let current: BillingInterval = "month"
let started = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function start() {
  if (started || typeof window === "undefined") return
  started = true
  if (!yearlyOn()) return
  let picked: string | null = null
  try {
    picked = new URLSearchParams(window.location.search).get("interval") ?? window.sessionStorage.getItem(STORE_KEY)
  } catch {
    picked = null
  }
  if (picked === "year" && current !== "year") {
    current = "year"
    /* After the first render, so the server's markup (monthly) and the browser's first paint agree. */
    queueMicrotask(emit)
  }
}

function subscribe(l: () => void) {
  listeners.add(l)
  start()
  return () => listeners.delete(l)
}

/** Monthly or yearly, picked: shown on every card at once and kept for the visit. */
export function choosePlanInterval(i: BillingInterval) {
  if (!yearlyOn()) return
  current = i
  try {
    window.sessionStorage.setItem(STORE_KEY, i)
  } catch {}
  emit()
}

/** The interval right now, outside React (a click handler sending it to checkout). Always "month" while yearly is not sold. */
export function currentPlanInterval(): BillingInterval {
  return yearlyOn() ? current : "month"
}

/** The page's interval: "month" on the server and while yearly is not sold. */
export function usePlanInterval(): BillingInterval {
  const v = React.useSyncExternalStore(subscribe, () => current, () => "month" as BillingInterval)
  return yearlyOn() ? v : "month"
}

/**
 * Monthly / Yearly, a small segmented control, the same shape the currency
 * switcher had. Nothing at all while yearly is not sold.
 */
export function PlanIntervalSwitch({ className = "" }: { className?: string }) {
  const value = usePlanInterval()
  if (!yearlyOn()) return null
  const options: { id: BillingInterval; label: string; note?: string }[] = [
    { id: "month", label: tt("Monthly") },
    { id: "year", label: tt("Yearly"), note: tt("2 months free") },
  ]
  return (
    <div role="radiogroup" aria-label={tt("Billing period")} data-plan-interval="" className={`inline-flex items-center gap-0.5 rounded-full bg-[#f4f4f5] p-[3px] ring-1 ring-[#e4e4e7] ${className}`}>
      {options.map((o) => {
        const on = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => choosePlanInterval(o.id)}
            data-plan-interval-option={o.id}
            className={`inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-[background-color,color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c3aed]/40 ${
              on ? "bg-white text-[#18181b] shadow-[0_1px_2px_rgba(24,24,27,0.10)]" : "text-[#6b7280] hover:text-[#18181b]"
            }`}
          >
            {o.label}
            {o.note ? <span className="font-medium text-[#7c3aed]">{o.note}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
