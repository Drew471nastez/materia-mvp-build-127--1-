/**
 * The owner, 2026-12: "When I'm in /app/settings/billing/upgrade and I click
 * the X button, it should not open back the settings. It should take me back
 * to where I was." And: "when I close the settings, it should take me to the
 * /app where I was left, like the dashboard, if I access it from the upgrade
 * to Grow."
 *
 * Settings and the plans page open from one another, so the way out of both
 * is the last page of the app that is neither. Two pieces carry it:
 * lib/ui/app-navigation (settingsReturnHref, the page under the sheet) and
 * lib/navigation/in-app-history (stepsOutOf, one traversal past every Settings
 * and plans entry). The X of the plans page (components/app/billing/
 * upgrade-page-client.tsx) and the sheet's close (components/app/
 * settings-sheet.tsx) both use them; tests/settings-flow.test.ts and
 * tests/nav23.test.ts pin those call sites.
 */
import {
  forgetCommitted,
  inSettingsFlow,
  markCommitted,
  pageUnderSettingsSheet,
  settingsReturnHref,
} from "../lib/ui/app-navigation"
import {
  expectTraversal,
  noteClientNavigation,
  notePopNavigation,
  previousPath,
  stepsOutOf,
} from "../lib/navigation/in-app-history"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)}`}`)
  }
}

console.log("\nWHICH PAGES ARE SETTINGS")
check("Settings and the plans page are", inSettingsFlow("/app/settings") && inSettingsFlow("/app/settings/billing/upgrade") && inSettingsFlow("/app/settings/billing"))
check("the dashboard, orders and a community's settings are not", !inSettingsFlow("/app") && !inSettingsFlow("/app/orders") && !inSettingsFlow("/app/community/abc/settings") && !inSettingsFlow("/app/settingsx"))

console.log("\nWHERE THE X GOES")
forgetCommitted()
check("nothing known: the dashboard", settingsReturnHref() === "/app", settingsReturnHref())
markCommitted("/app/orders", "?status=open")
check("the last page of the app, with its filter", settingsReturnHref() === "/app/orders?status=open", settingsReturnHref())
markCommitted("/app/settings", "?tab=billing")
check("Settings opened over it keeps it", settingsReturnHref() === "/app/orders?status=open")
check("and the page under the sheet is it", pageUnderSettingsSheet("/app/settings") === "/app/orders", pageUnderSettingsSheet("/app/settings"))
markCommitted("/app/settings/billing/upgrade", "")
check("the plans page opened from Settings keeps it too", settingsReturnHref() === "/app/orders?status=open")
markCommitted("/app/settings", "?tab=billing")
check("Settings opened from the plans page is over the orders, never over the plans", pageUnderSettingsSheet("/app/settings") === "/app/orders", pageUnderSettingsSheet("/app/settings"))
markCommitted("/app", "")
markCommitted("/app/settings/billing/upgrade", "")
check("Upgrade to Grow on the dashboard: back to the dashboard", settingsReturnHref() === "/app", settingsReturnHref())
forgetCommitted()
check("left the app (the website builder): an X with nothing behind goes to the dashboard, not a page from before", settingsReturnHref() === "/app")

console.log("\nONE TRAVERSAL OUT")
noteClientNavigation("/app/orders")
check("the plans page opened straight from orders: one step", stepsOutOf(inSettingsFlow) === 1)
noteClientNavigation("/app/settings")
check("from orders to Settings to the plans: two steps, past Settings", stepsOutOf(inSettingsFlow) === 2)
noteClientNavigation("/app/settings/billing/upgrade")
check("and with Settings opened again from the plans: three", stepsOutOf(inSettingsFlow) === 3)
expectTraversal(3)
notePopNavigation()
check("the traversal is one popstate, and the trail forgets all three entries", previousPath() === null && stepsOutOf(inSettingsFlow) === null, previousPath())
noteClientNavigation("/app")
notePopNavigation()
check("a plain Back after it is one entry again", previousPath() === null)
check("nothing of the app behind (a link from an email): no steps, so the X replaces the page instead", stepsOutOf(inSettingsFlow) === null)

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
