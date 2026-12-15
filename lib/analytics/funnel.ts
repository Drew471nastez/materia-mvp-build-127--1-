/**
 * ===========================================================================
 *  THE FUNNEL'S WORDS, FOR SMALL NUMBERS TOO
 * ===========================================================================
 * Pure, so the Funnel card (app/(storelib)/app/analytics/analytics-reports)
 * and the tests read one rule. The steps come from lib/analytics/reports
 * (FunnelStep): each with its count and the share of the step before.
 */
import { tt } from "@/lib/i18n/text"
import { percentText } from "./percent"
import type { FunnelStep } from "./reports"

/**
 * How many people a step needs before the share who left it is called a drop (round 92, the owner's screenshot:
 * one visitor, "Biggest drop: Viewed a product, 100% lost" in red). Below this a share is still written, in grey,
 * but nothing is named or coloured: one person not opening a product is not a finding.
 */
export const MIN_DROP_BASE = 20

/** The step where the largest share of people did not go on, among the steps with a rate and enough people before them. */
export function biggestDrop(steps: FunnelStep[], minBase = MIN_DROP_BASE): FunnelStep | null {
  let worst: FunnelStep | null = null
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i]
    if (s.rate !== null && s.rate < 1 && steps[i - 1].value >= minBase && (!worst || s.rate < (worst.rate ?? 1))) worst = s
  }
  return worst
}

/** The line under the funnel: what was not recorded, the biggest drop, or why none is named. */
export function funnelNote(steps: FunnelStep[], minBase = MIN_DROP_BASE): string {
  const missing = steps.filter((s) => !s.recorded)
  if (missing.length) return tt("Not recorded: {steps}", { steps: missing.map((s) => s.label.toLowerCase()).join(", ") })
  const drop = biggestDrop(steps, minBase)
  if (drop && drop.rate !== null) return tt("Biggest drop: {step}, {share} lost", { step: drop.label, share: percentText(1 - drop.rate) })
  const first = steps[0]?.value ?? 0
  if (first > 0 && first < minBase) return tt("Too few visitors yet to name a drop")
  return " "
}
