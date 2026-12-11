/**
 * ===========================================================================
 *  ROUND 89: CREATOR APP SCREENS THAT DID NOT FIT, PINNED
 * ===========================================================================
 * scripts/check-visual-hunt-r89.mjs draws the real /app screens with long
 * names, big numbers and other languages at 375, 390, 768, 1024 and 1280, and
 * `--fit` measures these four in Chromium (exit 1 on a failure):
 *
 *   node scripts/check-visual-hunt-r89.mjs home,analytics,payouts,products --fit --w=375,768,1024,1280 --lang=en,de,es
 *
 * Before: 21 failures. After: none.
 *
 * 1. Try Grow's strip from 768px to about 1000px. The rail leaves the page
 *    518px; the line and Upgrade need 586 in English, more in German or
 *    Spanish. Upgrade was drawn at 729..826 in a strip ending at 758, the
 *    words ran past the page's rounded corner and the page could be swiped
 *    sideways. The words now take an ellipsis and Upgrade stays whole, on
 *    Home's rotating strip and on Analytics, Emails and Payouts.
 * 2. Home's four figures from 768px. Four columns of 84px: "Conversion Rate"
 *    and "Orders per visitor" were cut in English, every figure's name in
 *    Polish, under the chart arrow too. Below 1024px the row scrolls
 *    sideways as it does on a phone, each figure as wide as its name.
 *    Analytics' four figures had the same cut ("Total Revenue", "Conversion
 *    Rate" in English at 768; analytics added to the probe with its figures
 *    counted by the real buildReports) and scroll the same way below 1024px.
 * 3. Payouts' Sales and Payouts switch was a fixed 176px: "Auszahlungen"
 *    and "Transferencias" read "Auszahl...", at every width. It is now as wide
 *    as its longest name, never narrower than before.
 * 4. Products' title beside its buttons at 768px: "Produkte" needed 124.03px
 *    and had 123.77, drawn "Produ...". Collections now shows from 1024px; from
 *    768px it is under Products in the rail, as it is in the phone's menu.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")
const home = read("components/app/dashboard-client.tsx")
const strip = read("components/app/announcement-bar-mobile.tsx")
const payouts = read("app/(storelib)/app/payouts/payouts-client.tsx")
const products = read("app/(storelib)/app/products/products-client.tsx")

out("\n1. Try Grow's strip keeps Upgrade inside it")
check("Home's slides share one column no wider than the strip", /announce-stack[^"]*grid grid-cols-\[minmax\(0,1fr\)\][^"]*whitespace-nowrap/.test(home))
const slides = home.match(/className="announce-slide [^"]*"/g) ?? []
check("each of Home's three slides may be narrower than its line", slides.length === 3 && slides.every((c) => c.includes("min-w-0")), slides)
check("and its words take the ellipsis, not its button", (home.match(/<span className="min-w-0 truncate text-\[12px\] md:text-\[14px\]">/g) ?? []).length === 3)
check("the other pages' strip the same", /<span className="min-w-0 truncate text-\[12px\] md:text-\[14px\]">/.test(strip) && /flex min-w-0 max-w-\[1200px\]/.test(strip))
check("its button never shrinks", /STRIP_ACTION =\s*\n?\s*"inline-flex shrink-0/.test(strip))

out("\n2. Home's figures scroll below 1024px")
const kpi = home.slice(home.indexOf("KPI Metric Tabs"), home.indexOf("Shared Chart Area"))
check("four columns only from lg", /data-scroll-x className="relative flex overflow-x-auto scrollbar-hide lg:grid lg:grid-cols-4/.test(kpi))
check("each figure as wide as its name below lg", (kpi.match(/className="flex-shrink-0 min-w-\[130px\] lg:min-w-0"/g) ?? []).length === 4)
check("the chart arrow sticks to the row's end below lg", /sticky right-0 flex items-center lg:absolute lg:right-2 lg:top-2/.test(kpi))
check("nothing in the row still switches at md", !/\bmd:(grid|min-w|absolute|right|top|p-0|bg-transparent)/.test(kpi))

out("\n2b. Analytics' figures scroll below 1024px too (follow-up)")
const analytics = read("app/(storelib)/app/analytics/analytics-client.tsx")
check("columns only from lg", /overflow-x-auto scrollbar-hide lg:grid \$\{tabOrder\.length === 3 \? "lg:grid-cols-3" : "lg:grid-cols-4"\}/.test(analytics))
check("each figure as wide as its name below lg", /const STRIP_TAB = "flex-shrink-0 min-w-\[130px\] lg:min-w-0"/.test(analytics))
check("the arrow that pages the row shows until lg", /<StripArrow className="lg:hidden" \/>/.test(analytics))
check("nothing in the row still switches at md", !/md:grid|md:min-w-0|StripArrow className="md:hidden"/.test(analytics))

out("\n3. Payouts' switch is as wide as its names")
check("no fixed width", !/w-\[176px\] grid-cols-2|w-\[252px\] grid-cols-3/.test(payouts))
check("as wide as the longest name, columns equal, never narrower than before", /"relative grid h-11 w-max max-w-full shrink md:h-8"/.test(payouts) && /grid-cols-2 \[min-width:min\(176px,100%\)\] md:\[min-width:min\(168px,100%\)\]/.test(payouts) && /grid-cols-3 \[min-width:min\(252px,100%\)\]/.test(payouts))
check("the white segment still slides by whole columns", /translateX\(\$\{tabIndex \* 100\}%\)/.test(payouts) && /w-\[calc\(50%-2px\)\]/.test(payouts))

out("\n4. Products' title is whole beside its buttons")
check("Collections from 1024px", /className=\{cn\(buttonSecondary, "max-lg:hidden"\)\}>\s*\{tt\("Collections"\)\}/.test(products))
check("and it is under Products in the rail", /\{ href: "\/app\/products\/collections", label: tt\("Collections"\) \}/.test(read("components/app/sidebar.tsx")))

out(`\n${passed} passed, ${failed} failed`)
if (failed) {
  out(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
process.exit(0)
