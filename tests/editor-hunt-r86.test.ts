/**
 * ===========================================================================
 *  ROUND 86: WHAT THE EDITOR HUNT FOUND IN PAGES AND MENUS, PINNED
 * ===========================================================================
 * scripts/check-editor-hunt-r86.mjs drives the real editor against a store
 * that keeps every save. Each case below failed on the code before round 86
 * and passes after it.
 *
 * 1. Create page skipped what a page switch does on the way out. Undo right
 *    after it wrote the page left behind onto the new page and autosave saved
 *    it there (create-page-undo: 27 of Home's sections on the new page). And
 *    the copy held of the page left was not renewed, so going back to it
 *    showed it from before the last edit, and the next save wrote the edit
 *    away (create-page-back-home: editShown false, edit gone from the draft).
 *
 * 2. A page deleted and made again under the same name: its first save went
 *    with the version held of the deleted page, was refused as another tab's,
 *    and the conflict line asked the creator to pick (delete-and-remake-page).
 *
 * 3. A page deleted kept its links in the menus, so the next Publish put a
 *    link to a missing page in the live header (delete-page-in-menu).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { linksToPage, menusWithoutPage } from "@/lib/website-builder/nav-links"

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
const add = page.slice(page.indexOf("const handleAddCustomPage = async"), page.indexOf("const handleDeletePage = useCallback"))
const del = page.slice(page.indexOf("const handleDeletePage = useCallback"), page.indexOf("// Keyboard shortcuts for undo/redo"))

function createPage() {
  out("\n1. Create page leaves the page on screen as a page switch does")
  check("the unsaved edit of the page left is saved first", /const leftSaved: Promise<boolean> = leavingDirty \? saveDraft\(\{ quiet: true \}\)/.test(add))
  check("started before the new page's write", add.indexOf("const leftSaved") > 0 && add.indexOf("const leftSaved") < add.indexOf("method: \"PUT\""))
  const after = add.slice(add.indexOf("await leftSaved"))
  check("the history is cleared before the new page is shown", after.indexOf("clearHistory()") > 0 && after.indexOf("clearHistory()") < after.indexOf("setSections(starterSections)"))
  check("the copy held of the page left is renewed", /keepPageLeft\(leaving, leavingSections, leftOk, leavingDirty\)/.test(after))
}

function remadePage() {
  out("\n2. No version of an earlier page of the same name goes with a new page's first save")
  check("Delete drops the version held", /draftVersions\.current\.pages\.delete\(key\)/.test(del))
  check("Create page drops it too", /draftVersions\.current\.pages\.delete\(pageKey\)/.test(add))
}

function menuLinks() {
  out("\n3. A deleted page's links leave the menus")
  check("a link to the page", linksToPage("/promo", "/promo"))
  check("a link to a section of it", linksToPage("/promo#faq", "/promo"))
  check("not a page whose name starts the same", !linksToPage("/promotions", "/promo"))
  check("not another page", !linksToPage("/about", "/promo"))
  const menus = {
    "main-menu": { title: "Main menu", links: [{ title: "Home", url: "/" }, { title: "Promo", url: "/promo" }, { title: "More", url: "/promo", links: [{ title: "Promo again", url: "/promo#top" }, { title: "Contact", url: "/contact" }] }] },
    footer: { title: "Footer", links: [{ title: "Help", url: "/help" }] },
  }
  const next = menusWithoutPage(menus, "/promo")
  check("the link to it is gone", JSON.stringify(next).indexOf("/promo") === -1, next)
  check("a link holding sub-links keeps them and opens them", JSON.stringify(next["main-menu"].links[1]) === JSON.stringify({ title: "More", url: "#", links: [{ title: "Contact", url: "/contact" }] }), next["main-menu"].links)
  check("the rest kept", next["main-menu"].links[0].url === "/" && next.footer === menus.footer)
  check("the same object when nothing links to it", menusWithoutPage(menus, "/nowhere") === menus)
  check("no menus is no menus", menusWithoutPage(undefined, "/promo") === undefined)
  check("the editor takes them out after the delete answered", /if \(!res\.ok\) throw[\s\S]{0,700}menusWithoutPage\(menus, `\/\$\{key\}`\)[\s\S]{0,120}updateSettingRef\.current\("menus", kept\)/.test(del))
}

createPage()
remadePage()
menuLinks()

out(`\n${passed} passed, ${failed} failed`)
if (failed) {
  out(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
