/**
 * ===========================================================================
 *  ROUND 92: ANALYTICS THAT READ HONESTLY AT SMALL NUMBERS
 * ===========================================================================
 * The owner's screenshot: one visitor, a red "0%" under Visitors, "Biggest
 * drop: Viewed a product, 100% lost", and "iOS 1 -83%" in red. And: Send
 * analytics opened on grey bars and then said "Not connected".
 *
 *   the funnel names a drop only from MIN_DROP_BASE people (lib/analytics/funnel)
 *   each step's share is under its own name
 *   a row's change between counts under MIN_CHANGE_BASE is grey (lib/analytics/percent)
 *   a preset follows the calendar while the page is open (components/app/use-period-params)
 *   the period, its comparison and the day's edges on the creator's clock (lib/date-range/range)
 *   Send analytics knows its status before it opens (components/app/analytics/send-analytics)
 *   Add report starts from what is added on its first frame, and Save with no change writes nothing
 *   a membership's checkout records the funnel's Checkout step
 *
 * The browser half, with the numbers it measured before and after:
 * scripts/check-analytics-r92.mjs.
 */
import { readFileSync } from "node:fs"
import { biggestDrop, funnelNote, MIN_DROP_BASE } from "@/lib/analytics/funnel"
import { MIN_CHANGE_BASE, smallChange } from "@/lib/analytics/percent"
import type { FunnelStep } from "@/lib/analytics/reports"
import { boundsOf, compareBounds, compareRange, presetRange, resolveValue, todayIn } from "@/lib/date-range/range"
import { stripComments as code } from "./_source"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`)
}
const read = (p: string) => readFileSync(p, "utf8")

/** Five steps from their counts, with the rates lib/analytics/reports gives them. */
function funnel(values: number[]): FunnelStep[] {
  const keys: FunnelStep["key"][] = ["visitors", "product", "cart", "checkout", "orders"]
  const labels = ["Visitors", "Viewed a product", "Added to cart", "Started checkout", "Ordered"]
  return keys.map((key, i) => {
    const value = values[i]
    const recorded = !(value === 0 && values.slice(i + 1).some((v) => v > 0))
    const before = i > 0 ? values[i - 1] : 0
    const beforeRecorded = i > 0 && !(before === 0 && values.slice(i).some((v) => v > 0))
    const rate = i > 0 && recorded && beforeRecorded && before > 0 && value <= before ? value / before : null
    return { key, label: labels[i], value, rate, recorded }
  })
}

console.log("\nThe funnel at small numbers")
{
  const one = funnel([1, 0, 0, 0, 0])
  check("one visitor: no drop is named", biggestDrop(one) === null)
  check("and the line says there are too few visitors", funnelNote(one) === "Too few visitors yet to name a drop", funnelNote(one))
  const nineteen = funnel([19, 2, 0, 0, 0])
  check(`under ${MIN_DROP_BASE} visitors, still none`, biggestDrop(nineteen) === null && /Too few/.test(funnelNote(nineteen)))
  const busy = funnel([200, 80, 40, 20, 10])
  check("200 visitors: the step that loses the most share is named", biggestDrop(busy)?.key === "product" && funnelNote(busy) === "Biggest drop: Viewed a product, 60% lost", funnelNote(busy))
  /* A 0% from a step of 15 is the worst rate, but 15 people is too few: the drop before it, from 100, is named. */
  const thin = funnel([100, 15, 0, 0, 0])
  check("a worse share from too few people is passed over for a real one", biggestDrop(thin)?.key === "product", biggestDrop(thin)?.key)
  check("nobody: the line is blank, no advice", funnelNote(funnel([0, 0, 0, 0, 0])) === " ")
  const gap = funnel([50, 0, 4, 3, 2])
  check("a step not recorded is still said first", /^Not recorded: viewed a product$/.test(funnelNote(gap)), funnelNote(gap))
  check("exactly the threshold counts", biggestDrop(funnel([MIN_DROP_BASE, 5, 5, 5, 5]))?.key === "product")
}

console.log("\nThe Funnel card")
{
  const src = read("app/(storelib)/app/analytics/analytics-reports.tsx")
  const live = code(src)
  check("the card reads the rule from lib/analytics/funnel", /import \{ biggestDrop, funnelNote \} from "@\/lib\/analytics\/funnel"/.test(src) && /\{funnelNote\(steps\)\}/.test(live))
  check("a step's share is centred under its own column, not on the line before it", /data-step-rate=\{s\.key\}\s*className=\{cn\("absolute inset-x-0 bottom-\[-20px\] truncate px-0\.5 text-center/.test(live) && !/left-0 -translate-x-1\/2 whitespace-nowrap/.test(live))
  check("the first step has no share under it", /\{i > 0 \? \(/.test(live))
}

console.log("\nA row's change between small counts")
{
  check(`6 to 1 is small (under ${MIN_CHANGE_BASE})`, smallChange(1, 6))
  check("9 to 3 is small, 12 to 3 is not", smallChange(3, 9) && !smallChange(3, 12))
  check("negative money is measured by its size", !smallChange(-50, 5) && smallChange(-5, 5))
  check("not a number is nothing", smallChange(Number.NaN, 4))
  const live = code(read("app/(storelib)/app/analytics/analytics-reports.tsx"))
  check("RowChange writes a small change in grey, the count before as its title", /const quiet = smallChange\(value, previous\)/.test(live) && /quiet \? "text-\[#9ca3af\]" : pct > 0 \? "text-\[#15803d\]" : "text-\[#b42318\]"/.test(live) && /title=\{tt\("\{count\} before", \{ count: fmtCount\(previous\) \}\)\}/.test(live))
}

console.log("\nTime frames on the creator's clock")
{
  const LA = "America/Los_Angeles"
  /* 2026-12-15 07:30 UTC is 23:30 on the 14th in Los Angeles. */
  const lateNight = Date.UTC(2026, 11, 15, 7, 30)
  check("today is the creator's day, not UTC's", todayIn(LA, lateNight) === "2026-12-14" && todayIn("UTC", lateNight) === "2026-12-15")
  const today = presetRange("today", "2026-12-14")
  const b = boundsOf(today, LA, lateNight)
  check("Today starts at the creator's midnight and ends now", b.start === Date.UTC(2026, 11, 14, 8) && b.end === lateNight, b)
  const cb = compareBounds(today, { mode: "previous_period" }, LA, lateNight)
  check("Today is compared with yesterday until the same time", !!cb && cb.start === Date.UTC(2026, 11, 13, 8) && cb.end === Date.UTC(2026, 11, 14, 7, 30), cb)
  const week = presetRange("last_7_days", "2026-12-14")
  const prev = compareRange(week, { mode: "previous_period" })
  check("Last 7 days is seven days with today, against the seven before them", week.start === "2026-12-08" && week.end === "2026-12-14" && prev?.start === "2026-12-01" && prev?.end === "2026-12-07", { week, prev })
  const month = presetRange("last_30_days", "2026-12-14")
  const prevMonth = compareRange(month, { mode: "previous_period" })
  check("Last 30 days against the 30 days before, with no gap and no overlap", month.start === "2026-11-15" && prevMonth?.end === "2026-11-14" && prevMonth?.start === "2026-10-16", { month, prevMonth })
  /* The clocks go back in Bucharest on 25 October 2026: that day is 25 hours. */
  const dst = boundsOf({ start: "2026-10-25", end: "2026-10-25" }, "Europe/Bucharest")
  check("a day the clocks change is 25 hours, edge to edge", dst.end - dst.start === 25 * 3_600_000, (dst.end - dst.start) / 3_600_000)
  const custom = resolveValue({ preset: "custom", start: "2026-12-10", end: "2026-12-01" }, "2026-12-14")
  check("a custom range typed backwards is put in order", custom.start === "2026-12-01" && custom.end === "2026-12-10")
  const ahead = resolveValue({ preset: "custom", start: "2026-12-10", end: "2027-01-10" }, "2026-12-14")
  check("a custom range never reaches past today", ahead.end === "2026-12-14")
  /* A page open over midnight: the preset is read again against the new day. */
  const opened = resolveValue({ preset: "today" }, "2026-12-14")
  const next = resolveValue(opened, "2026-12-15")
  check("Today read again the next day is the next day", opened.start === "2026-12-14" && next.start === "2026-12-15" && next.end === "2026-12-15")
  const hook = code(read("components/app/use-period-params.ts"))
  check("the period hook reads a preset against today on every render, a custom range as picked", /const period = React\.useMemo\(\s*\(\) => \(chosen\.preset === "custom" \? chosen : resolveValue\(chosen, today, fallback, firstDay\)\),\s*\[chosen, today, fallback, firstDay\],?\s*\)/.test(hook))
  const client = code(read("app/(storelib)/app/analytics/analytics-client.tsx"))
  check("Analytics renders each minute, so the hook sees the new day", /setInterval\(again, 60_000\)/.test(client) && /usePeriodParams\(timeZone, "last_7_days"\)/.test(client))
}

console.log("\nSend analytics knows where each tool stands before it opens")
{
  const src = read("components/app/analytics/send-analytics.tsx")
  const live = code(src)
  check("each answer is kept for the tab", /function keep\(r: Read\): Read \{\s*if \(r\.ok && r\.data\?\.destinations\) known = \{ at: Date\.now\(\), answer: r\.data \}/.test(live) && /call<Answer>\("\/api\/analytics\/destinations"\)\.then\(keep\)/.test(live))
  check("the panel draws what is known on its first frame", /React\.useState<Answer \| null>\(knownDestinations\)/.test(live))
  check("a failed refresh under a drawn answer keeps it", /else if \(!knownDestinations\(\)\) setFailed/.test(live))
  check("the button asks once the page is idle, and still on hover, a press and focus", /requestIdleCallback\(warmDestinations, \{ timeout: 2000 \}\)/.test(live) && /onPointerEnter=\{warmDestinations\}/.test(live) && /onPointerDown=\{warmDestinations\}/.test(live) && /onFocus=\{warmDestinations\}/.test(live))
  check("Connect waits for the fields the tool needs; a kept key may stay empty", /const missing = fieldsOf\(p\)\.some\(\(f\) => !f\.optional && !\(values\[f\.key\] \?\? ""\)\.trim\(\) && !\(f\.secret && view\.connected\)\)/.test(live) && /disabled=\{busy !== null \|\| missing\}/.test(live))
}

console.log("\nAdd report")
{
  const live = code(read("app/(storelib)/app/analytics/add-reports.tsx"))
  check("the picker starts from what is added in the render that opens it, not in an effect after", /if \(open !== wasOpen\) \{\s*setWasOpen\(open\)\s*if \(open\) setPicked\(new Set\(added\)\)/.test(live) && !/React\.useEffect\(\(\) => \{\s*if \(open\) setPicked/.test(live))
  check("Save with nothing changed closes and writes nothing", /if \(changed\) onSave\(next\)/.test(live))
}

console.log("\nThe funnel's Checkout step on every checkout")
{
  const membership = code(read("app/(storelib)/checkout/membership-checkout.tsx"))
  check("a membership's checkout records checkout_start once it opens", /if \(creator\.id && !unavailable\) void trackFunnelStep\("checkout_start", creator\.id, product\.id\)/.test(membership))
  check("as the product, physical and website checkouts do", [
    "app/(storelib)/checkout/checkout-client.tsx",
    "app/(storelib)/checkout/physical/physical-checkout.tsx",
    "app/(storelib)/checkout/site/site-checkout.tsx",
  ].every((f) => /trackFunnelStep\("checkout_start"/.test(code(read(f)))))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
