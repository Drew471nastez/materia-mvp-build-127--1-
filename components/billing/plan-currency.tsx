"use client"

/**
 * ===========================================================================
 *  THE PLAN CURRENCY ON A PAGE, AND ITS SWITCHER (wave 19)
 * ===========================================================================
 * One value for the whole page, so the cards, the comparison and every
 * upgrade link show and send the same currency:
 *
 *   - the visitor's own pick from the switcher (kept in this browser);
 *   - else the region the server reads (/api/public/plan-currency, Vercel's
 *     country header: EU -> EUR, GB -> GBP), asked once a visit;
 *   - else US dollars, which is also what the server's markup shows, so
 *     hydration never mismatches.
 *
 * The amounts are the plan table's (lib/billing/plan-config publicPlans):
 * nothing is converted, and nothing here is trusted by checkout, which
 * validates the currency again on the server.
 */
import * as React from "react"
import { DEFAULT_PLAN_CURRENCY } from "@/lib/billing/plan-config"
import { SWITCHER_CURRENCIES, currencyCode, currencySymbol, parsePlanCurrency, type PlanCurrency } from "@/lib/billing/display-currency"
import { tt } from "@/lib/i18n/text"

const STORE_KEY = "storelib_plan_currency"

let current: PlanCurrency = DEFAULT_PLAN_CURRENCY
let started = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function readChoice(): PlanCurrency | null {
  try {
    return parsePlanCurrency(window.localStorage.getItem(STORE_KEY))
  } catch {
    return null
  }
}

/** Once a page load: the stored choice, else ask the server for the region's currency. */
function start() {
  if (started || typeof window === "undefined") return
  started = true
  const chosen = readChoice()
  if (chosen) {
    current = chosen
    emit()
    return
  }
  fetch("/api/public/plan-currency", { credentials: "omit" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { currency?: unknown } | null) => {
      const region = parsePlanCurrency(d?.currency)
      /* A pick made while the answer was on its way wins. */
      if (region && !readChoice() && region !== current) {
        current = region
        emit()
      }
    })
    .catch(() => {})
}

function subscribe(l: () => void) {
  listeners.add(l)
  start()
  return () => listeners.delete(l)
}

/** The visitor picks a currency: shown everywhere on the page at once and remembered in this browser. */
export function choosePlanCurrency(c: PlanCurrency) {
  try {
    window.localStorage.setItem(STORE_KEY, c)
  } catch {}
  current = c
  emit()
}

/** The plan currency right now, outside React (a click handler sending it to checkout). */
export function currentPlanCurrency(): PlanCurrency {
  return current
}

/** The page's plan currency (USD on the server and until the browser knows better). */
export function usePlanCurrency(): PlanCurrency {
  return React.useSyncExternalStore(subscribe, () => current, () => DEFAULT_PLAN_CURRENCY)
}

/**
 * USD / EUR / GBP, a small segmented control. The same amounts in each
 * (Grow 19.90, Pro 99.90): it changes the currency you pay in, not the price.
 */
export function PlanCurrencySwitcher({ className = "" }: { className?: string }) {
  const value = usePlanCurrency()
  return (
    <div role="radiogroup" aria-label={tt("Currency")} data-plan-currency="" className={`inline-flex items-center gap-0.5 rounded-full bg-[#f4f4f5] p-[3px] ring-1 ring-[#e4e4e7] ${className}`}>
      {SWITCHER_CURRENCIES.map((c) => {
        const on = c === value
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => choosePlanCurrency(c)}
            data-plan-currency-option={c}
            className={`inline-flex h-7 min-w-[56px] items-center justify-center gap-1 rounded-full px-2.5 text-[12.5px] font-semibold tabular-nums transition-[background-color,color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c3aed]/40 ${
              on ? "bg-white text-[#18181b] shadow-[0_1px_2px_rgba(24,24,27,0.10)]" : "text-[#6b7280] hover:text-[#18181b]"
            }`}
          >
            <span aria-hidden="true">{currencySymbol(c)}</span>
            {currencyCode(c)}
          </button>
        )
      })}
    </div>
  )
}
