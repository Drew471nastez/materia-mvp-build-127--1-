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
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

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

/*
  WAVE 20: every way into the plans page and out of Settings, walked in a real browser (a throwaway probe: the real
  Settings, Plan tab and plans page over a dashboard, with a real history and Next's tree per entry). Already right:
  dashboard, orders, Settings > Plan > Upgrade, X, the Billing arrow then close. Still wrong, fixed here and pinned:
*/
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const sheet = read("components/app/settings-sheet.tsx")
const upgrade = read("components/app/billing/upgrade-page-client.tsx")
const billing = read("components/app/billing/billing-page-client.tsx")

console.log("\nX ON THE PLANS PAGE (wave 20)")
const close = upgrade.slice(upgrade.indexOf("const close = "), upgrade.indexOf("const close = ") + 900)
check("X goes back past every Settings and plans entry in one traversal, else the page the app was last on", /stepsOutOf\(inSettingsFlow\)/.test(close) && /backThen\(\(\) => router\.replace\(target\), undefined, steps\)/.test(close) && /router\.replace\(target\)/.test(close) && /settingsReturnHref\(\)/.test(close))
check("X never goes to Settings: its link is the dashboard, not Billing", /href="\/app"\s+onClick=\{close\}/.test(upgrade) && !/BILLING_HREF/.test(close))

console.log("\nCLOSING SETTINGS WITH NOTHING OF OURS BEHIND (wave 20)")
/*
  Measured before the fix: the plans page back from Stripe Checkout (or from an email), its Billing arrow (a replace
  to Settings, drawn over the plans), then Settings' close: a Back, out of the app to Checkout or the email.
*/
check("Settings over a page the tab landed on closes to the page under it, never a Back out of the app", /if \(window\.history\.length <= 1 \|\| !canReturnInApp\(\)\) return router\.replace\(under\(\)\)/.test(sheet))
check("and the page under it is never the plans page", /inSettingsFlow\(committedPath\) \? pathOf\(settingsReturnHref\(\)/.test(read("lib/ui/app-navigation.ts")))

console.log("\nUPGRADE LINKS ARE CLIENT NAVIGATIONS (wave 20)")
/* A whole page load leaves no trail, so X could only guess; the community's domain prompt was the last plain <a>. */
check("the community domain prompt's Upgrade is a Link", /<Link href=\{subscribeHref\("grow"\)\}/.test(read("components/community/creator/community-domain-panel.tsx")) && !/<a href=\{subscribeHref/.test(read("components/community/creator/community-domain-panel.tsx")))

console.log("\nNO LINE UNDER THE PLANS HEADINGS (wave 20)")
const header = billing.slice(billing.indexOf("data-plans-header"), billing.indexOf("data-plans-header") + 600)
check("Settings > Plan: the heading alone", /Plans and pricing/.test(header) && !/<p[ >]/.test(header.slice(0, header.indexOf("</div>"))))
/* Changed on purpose (the owner, 2026-12, later): "a subheading, very small, short, simple". */
check("the plans page: one small short line under Choose a plan", /headingOverride=\{tt\("Choose a plan"\)\}/.test(upgrade) && /subtitleOverride=\{tt\("Start free\. Change or cancel anytime\."\)\}/.test(upgrade) && /\bquietSubtitle\b/.test(upgrade))

console.log("\nNO OLD CARD WORDS LEFT IN THE CATALOGS (wave 20)")
const gone = ["Verified badge", "Rates from 3% + $0.25", "Rates from 1.5% + $0.25", "Lowest rates: 1.5% + $0.25", "Pay yearly", "/month, billed yearly", "per month, billed yearly", "Yearly opens soon", "Start free. Upgrade when you're ready, and change or cancel anytime.", "Grow is {price} a month. Cancel at any time from Billing."]
for (const f of readdirSync(join(process.cwd(), "lib/i18n/catalog")).filter((f) => f.endsWith(".ts"))) {
  const cat = read(`lib/i18n/catalog/${f}`)
  const left = gone.filter((k) => cat.includes(`${JSON.stringify(k)}:`))
  check(`${f}: none of the pre wave 19 card strings or the old subtitles`, left.length === 0, left)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
