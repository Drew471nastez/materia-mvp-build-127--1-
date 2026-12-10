/**
 * ===========================================================================
 *  ROUND 87: WHAT THE EDITOR HUNT FOUND IN PAGE SWITCHES, PINNED
 * ===========================================================================
 * scripts/check-editor-hunt-r87.mjs drives the real editor against a store
 * that keeps every save. Each case below failed on the code before round 87
 * and passes after it.
 *
 * 1. A product page opened from the page list did not save the page left.
 *    Words typed on Home and a product picked within autosave's second and a
 *    half were replaced by the product page and never written
 *    (quick-switch-to-product: savedOnHome false before, true after).
 *
 * 2. A page switch saved the page left as it was at the press, and that page
 *    stayed on screen and editable until the next one came. On a slow
 *    network, words typed in that wait were drawn and said unsaved, then
 *    dropped with the page (slow-switch-typing, the next page 5 s late:
 *    savedOnHome false before, true after, and on screen when Home is opened
 *    again).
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
const page = readFileSync(join(root, "app/(storelib)/website-builder/editor/[installId]/page.tsx"), "utf8")
const late = page.slice(page.indexOf("const saveLateEdits = async"), page.indexOf("const saveLateEdits = async") + 600)
const switchPage = page.slice(page.indexOf("const handlePageChange = async"), page.indexOf("function pageOpenFailed("))
const product = page.slice(page.indexOf("const handleSelectProductPage = async"), page.indexOf("// ── Editor-internal navigation"))

function productSwitch() {
  out("\n1. A product page is left for as any page is")
  check("the page left is saved at the press", /const saved: Promise<boolean> = leavingDirty \? saveDraft\(\{ quiet: true \}\)/.test(product))
  check("autosave held off while it comes, and let go however it ends", /switchingPage\.current = true\s*try \{[\s\S]*?\} finally \{\s*switchingPage\.current = false/.test(product))
  check("the save is waited for with the product page's read", /left\.saved,\s*\]\)/.test(product))
  check("the copy held of the page left is renewed", /keepPageLeft\(left\.leaving, late\?\.list \?\? left\.leavingSections/.test(product))
}

function lateEdits() {
  out("\n2. What was done while the next page came is saved where it was done")
  check("a change since the press is noticed", /const list = sectionsRef\.current\s*if \(list === leavingSections && !\(isDirtyRef\.current && !leavingDirty\)\) return null/.test(late), late)
  check("saved by the latest saveDraft, whose page is still the one left", /saveDraftLatest\.current\(\{ quiet: true \}\)/.test(late))
  const at = switchPage.indexOf("await saveLateEdits(leavingSections, leavingDirty)")
  check("a page switch asks before it shows the next page", at > 0 && at < switchPage.indexOf("const show = () =>"))
  check("the header and footer drawn are the ones as they now are", /const chromeNow = late \? siteChromeOf\(leaving, late\.list\) : siteChrome/.test(switchPage))
  const p = product.indexOf("await saveLateEdits(left.leavingSections, left.leavingDirty)")
  check("a product page asks too, before it shows", p > 0 && p < product.indexOf("const show = () =>"))
}

productSwitch()
lateEdits()

out(`\n${passed} passed, ${failed} failed`)
if (failed) {
  out(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
