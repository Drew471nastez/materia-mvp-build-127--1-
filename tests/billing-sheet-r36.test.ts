/**
 * The plans page and the Settings sheet never stack, round 36.
 *
 * The owner, on /app/settings/billing/upgrade: "I click on the billing, it
 * opens the settings modal sheet, which is weird and bad ... It should not
 * overlap." A soft navigation to /app/settings is caught by the @sheet slot
 * (app/(storelib)/app/@sheet/(.)settings) and drawn over the page slot, which
 * still held the plans layer, so the sheet stood over the plans.
 *
 *   WAY        Billing from the plans goes back to Settings when it is behind,
 *              back past the plans and then opens Billing over the app page
 *              they were opened from, or replaces the plans on a cold open
 *   LAYER      the plans layer draws nothing once the address is not its own,
 *              rendered with the suites' next/navigation
 *   TRAIL      the path a traversal lands on, read from the app's own history
 *   REVERSE    Upgrade to Grow from inside the sheet still leaves the sheet
 *              (the sheet draws nothing over any other address)
 *
 * Run with:  npm run test:push
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToString } from "react-dom/server"

import { BILLING_TAB_HREF, PLANS_PATH, billingFromPlans, plansLayerShown } from "@/lib/billing/plans-exit"
import { noteClientNavigation, notePopNavigation, pathStepsBack, previousPath, stepsOutOf } from "@/lib/navigation/in-app-history"
import { inSettingsFlow } from "@/lib/ui/app-navigation"
import { PlansLayerHere } from "@/components/app/billing/plans-layer-here"
import { UPGRADE_PATH } from "@/lib/billing/plan-config"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail === undefined ? "" : ` (${typeof detail === "string" ? detail : JSON.stringify(detail)})`}`)
  }
}
const code = (f: string) => readFileSync(join(process.cwd(), f), "utf8")

function main() {
  console.log("\nThe way from the plans to Billing")
  check("the plans page is the one every upgrade links to", PLANS_PATH === UPGRADE_PATH)
  check("Settings behind the plans: the browser's back, to the sheet as it was", billingFromPlans("/app/settings", 1, "/app/orders").kind === "back")
  {
    const way = billingFromPlans("/app", 1, "/app")
    check("the dashboard behind (See what Grow adds): back past the plans, then Billing over it", way.kind === "out-then-open" && way.steps === 1, way)
  }
  {
    const way = billingFromPlans("/app/settings/payments", 3, "/app/orders")
    check("Settings pages and the plans behind, then orders: one traversal of all of them", way.kind === "out-then-open" && way.steps === 3, way)
  }
  check("nothing of the app behind (a link, a reload): Billing replaces the plans", billingFromPlans(null, null, null).kind === "replace")
  check("a page outside the app behind is not where Billing opens", billingFromPlans("/explore", 1, "/explore").kind === "replace")
  check("Billing is the Settings tab", BILLING_TAB_HREF === "/app/settings?tab=billing")

  console.log("\nThe app's own history knows where a traversal lands")
  {
    /* The dashboard, its Upgrade to Grow card, then the plans page: the trail holds the pages left. */
    noteClientNavigation("/app")
    noteClientNavigation("/app/settings")
    noteClientNavigation("/app/settings/billing/upgrade")
    check("one back is the page just left", pathStepsBack(1) === "/app/settings/billing/upgrade" && previousPath() === pathStepsBack(1))
    const steps = stepsOutOf(inSettingsFlow)
    check("the first page outside Settings and the plans is three back", steps === 3, steps)
    check("and it is the dashboard", pathStepsBack(steps ?? 0) === "/app", pathStepsBack(steps ?? 0))
    check("nothing past the trail", pathStepsBack(99) === null && pathStepsBack(0) === null)
    for (let i = 0; i < 3; i++) notePopNavigation()
  }

  console.log("\nThe plans layer only on its own address, rendered")
  {
    /* The suites' next/navigation reads the address from this global (scripts/push-test-loader.mjs). */
    const draw = (path: string) => {
      ;(globalThis as { __PUSH_TEST_PATHNAME__?: string }).__PUSH_TEST_PATHNAME__ = path
      return renderToString(createElement(PlansLayerHere, null, createElement("div", { "data-plans": "" }, "plans")))
    }
    check("on the plans page it is drawn", draw(PLANS_PATH).includes("data-plans"))
    check("with a trailing slash too", draw(PLANS_PATH + "/").includes("data-plans"))
    check("under a Settings sheet caught over it, nothing", draw("/app/settings") === "", draw("/app/settings"))
    check("on Billing's old address, nothing", draw("/app/settings/billing") === "")
    check("on the dashboard, nothing", draw("/app") === "")
    check("plansLayerShown agrees", plansLayerShown(PLANS_PATH) && !plansLayerShown("/app/settings") && !plansLayerShown(undefined))
  }

  console.log("\nWired")
  {
    const layout = code("app/(storelib)/app/settings/billing/upgrade/layout.tsx")
    check("the plans layout wraps its layer in PlansLayerHere", /<PlansLayerHere>\s*<PageLayer inset="white" moves>/.test(layout))
    const upgrade = code("components/app/billing/upgrade-page-client.tsx")
    const bar = upgrade.slice(upgrade.indexOf("function UpgradeBar"))
    check("the bar decides with billingFromPlans", /billingFromPlans\(previousPath\(\), stepsOut, stepsOut \? pathStepsBack\(stepsOut\) : null\)/.test(bar))
    check("Settings behind: still the browser's back with Billing as the fallback", /way\.kind === "back"\) moveLayer\("leave", \(\) => backThen\(\(\) => router\.replace\(BILLING_HREF\)\), false\)/.test(bar))
    check("out then open: Billing is pushed after the traversal lands, not before", /const open = \(\) => window\.setTimeout\(\(\) => router\.push\(BILLING_HREF\), 0\)\s*\n\s*window\.addEventListener\("popstate", open, \{ once: true \}\)/.test(bar))
    check("  one traversal of every Settings and plans entry", /expectTraversal\(way\.steps\)\s*\n\s*backThen\(\(\) => \{[\s\S]{0,120}\}, undefined, way\.steps\)/.test(bar))
    check("  and a traversal that does nothing drops the listener and lands on Billing", /window\.removeEventListener\("popstate", open\)\s*\n\s*router\.replace\(BILLING_HREF\)/.test(bar))
    check("the bar's Billing link is still a real link to the tab", /href=\{BILLING_HREF\}\s*onClick=\{goBack\}/.test(bar) && /const BILLING_HREF = "\/app\/settings\?tab=billing"/.test(upgrade))
    const sheet = code("components/app/settings-sheet.tsx")
    check("Upgrade to Grow inside the sheet still leaves it: the caught sheet draws nothing over another address", /const here = !overlay \|\| pathname === SETTINGS_PATH/.test(sheet) && /if \(!here\) return null/.test(sheet))
    check("and the Billing tab's Upgrade to Grow goes to the plans page", /<Link href="\/app\/settings\/billing\/upgrade"/.test(code("components/app/billing/billing-page-client.tsx")))
    const BANNED = /\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform)\b|—/i
    check("no AI words or em dashes in what this round wrote", [code("lib/billing/plans-exit.ts"), code("components/app/billing/plans-layer-here.tsx")].every((s) => !BANNED.test(s)))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main()
