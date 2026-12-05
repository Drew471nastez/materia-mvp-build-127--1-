/**
 * ===========================================================================
 *  ROUND 82: WHAT THE STRESS RUN OF THE EDITOR FOUND, PINNED
 * ===========================================================================
 * scripts/check-editor-stress-r82.mjs drives the real editor on Materia
 * templates and a native theme, at 1280 and 390, the way creators use it
 * fast and often, against a store that keeps every save with the routes'
 * versions. Each problem it found, and fixed at its cause, is pinned here.
 *
 * 1. Two tabs, one silent overwrite. Tab B saved; tab A heard it and read
 *    the page again, and its read stored B's version before B's sections
 *    were on A's screen. An edit made in A in that moment was drawn from
 *    the older list, and saved with B's version: the server took it and
 *    B's section was gone. Measured with RACE=1 RACE_CPU=4 on merch at
 *    1280: 3 of 6 rounds lost B's save without a word before, 0 after
 *    (3 kept both, 3 said "Another tab or device changed this page").
 *    The version is now held until what it is the version of is on screen
 *    (lib/website-builder/draft-versions-client.ts holdRead).
 *
 * 2. A theme script run twice in the canvas. Main article duplicated on the
 *    Materia posters article page, and the page drawn again: its section's
 *    `<script src="blog.js" defer>` was in the page twice and the second run
 *    threw "Identifier 'SocialShare' has already been declared" (SEED=1
 *    TEMPLATES=posters WIDTHS=1280, action 42, every run before; none after).
 *    The live site already dropped the later copy; the canvas now does too
 *    (lib/storelib-theme/compat/script-order.ts deferredOnce).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import * as client from "@/lib/website-builder/draft-versions-client"
import * as scriptOrder from "@/lib/storelib-theme/compat/script-order"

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

function heldVersions() {
  out("\n1. A quiet read's version waits for its sections to be on screen")
  const c = client as unknown as Record<string, unknown>
  const ok = typeof c.holdRead === "function" && typeof c.laidDown === "function" && typeof c.settleRead === "function"
  check("draft-versions-client holds a quiet read (holdRead, laidDown, settleRead)", ok)
  if (!ok) return

  /* The race: A holds v1, B saved v2, A's read laid B's list down, and an edit drawn from A's older list got there first. */
  const v = client.newDraftVersions()
  v.pages.set("home", "v1")
  v.settings = "s1"
  const older = [{ id: "a" }, { id: "b" }]
  const read = client.holdRead("home", "v2", { version: "s2" })
  check("the read takes nothing when it is made", v.pages.get("home") === "v1" && v.settings === "s1")
  const bList = [{ id: "a" }, { id: "b-copy" }, { id: "b" }]
  client.laidDown(v, read, "sections", older, bList)
  const settingsBefore = { color: "#111" }
  const settingsAfter = { color: "#222" }
  client.laidDown(v, read, "settings", settingsBefore, settingsAfter)
  check("nor when its value is only laid down", v.pages.get("home") === "v1" && v.settings === "s1")
  const aEdit = [{ id: "a" }, { id: "a-copy" }, { id: "b" }]
  const done = client.settleRead(v, read, { sections: aEdit, settings: settingsAfter })
  check("an edit drawn from the older list on screen: the page keeps v1, so the next save is refused (409)", v.pages.get("home") === "v1", [...v.pages])
  check("the settings that did land take their version", v.settings === "s2")
  check("and the read is settled", done === true)

  /* The ordinary case: the read's list is what is on screen after the render. */
  const v2 = client.newDraftVersions()
  v2.pages.set("home", "v1")
  const read2 = client.holdRead("home", "v2")
  client.laidDown(v2, read2, "sections", older, bList)
  /* An older list on screen once the read was laid down is an edit that got there first. */
  check("the older list on screen after the render: dropped, v1 kept", client.settleRead(v2, read2, { sections: older, settings: {} }) === true && v2.pages.get("home") === "v1")
  const v3 = client.newDraftVersions()
  v3.pages.set("home", "v1")
  const read3 = client.holdRead("home", "v2")
  check("waiting until the updater has run", client.settleRead(v3, read3, { sections: older, settings: {} }) === false)
  client.laidDown(v3, read3, "sections", older, bList)
  check("the read's list on screen: v2 is taken", client.settleRead(v3, read3, { sections: bList, settings: {} }) === true && v3.pages.get("home") === "v2")

  /* Nothing changed: the list on screen is already the read's. */
  const v4 = client.newDraftVersions()
  v4.pages.set("home", "v1")
  const read4 = client.holdRead("home", "v2")
  client.laidDown(v4, read4, "sections", older, older)
  check("a read that changes nothing takes its version at once (no render follows)", v4.pages.get("home") === "v2")
}

function wiring() {
  out("\n2. The editor reads quietly through the hold")
  const fetchStart = page.indexOf("const fetchPageSections = useCallback(")
  const fetchBody = page.slice(fetchStart, page.indexOf("}, [installId", fetchStart))
  check("fetchPageSections keeps a held read's version instead of taking it", /if \(held\) held\.version = data\.version\s*\n\s*else draftVersions\.current\.pages\.set\(page, data\.version\)/.test(fetchBody))
  const loadStart = page.indexOf("const loadData = useCallback(")
  const load = page.slice(loadStart, page.indexOf("}, [installId, currentPage, fetchPageSections", loadStart))
  check("a quiet load asks for the page with a hold", /const pageRead[^\n]*= quiet \? \{\} : undefined/.test(load) && /fetchPageSections\(currentPage, pageRead\)/.test(load))
  check("the install's settings version is held on a quiet load, not taken", /if \(quiet\) settingsRead = \{ version: settingsVersionRead \}\s*\n\s*else draftVersions\.current\.settings = settingsVersionRead/.test(load))
  check("the quiet apply lays both halves down through the hold", /holdRead\(currentPage, pageRead\?\.version, settingsRead\)/.test(load) && /laidDown\(draftVersions\.current, read, "settings", prev, next\)/.test(load) && /laidDown\(draftVersions\.current, read, "sections", prev, next\)/.test(load))
  check("and the hold is settled after each render of the sections or the settings", /settleRead\(draftVersions\.current, held, \{ sections, settings: settingsDraft \}\)/.test(page) && /\}, \[sections, settingsDraft\]\)/.test(page))
  check("another tab's save read under an edit says so as another tab's, not GitHub's", /if \(opts\.peer\) \{\s*\n\s*draftConflict\.current = \{ target: "page", page: currentPage, version: pageRead\?\.version \}/.test(load) && /loadData\(\{ quiet: true, peer: true \}\)/.test(page))
}

function deferredOnceInCanvas() {
  out("\n3. A deferred file two copies of a section write runs once in the canvas")
  const once = (scriptOrder as unknown as { deferredOnce?: (html: string) => { html: string; dropped: number } }).deferredOnce
  check("script-order has the canvas's half of rule 3 (deferredOnce)", typeof once === "function")
  if (!once) return
  const section = (id: string) => `<div id="shopify-section-${id}" class="shopify-section"><script src="/api/site-theme/assets/i/edit/blog.js?v=1" defer="defer"></script><social-share></social-share></div>`
  const page = `<!doctype html><html><head><script src="/assets/theme.js" defer></script></head><body>${section("main")}${section("main-copy")}<script src="/api/site-theme/assets/i/edit/sticky.js" data-sid="a" defer></script><script src="/api/site-theme/assets/i/edit/sticky.js" data-sid="b" defer></script><script>window.x = 1</script><script>window.x = 1</script></body></html>`
  const r = once(page)
  check("the second copy of blog.js is dropped, the first kept where it was", r.dropped === 1 && (r.html.match(/blog\.js/g) ?? []).length === 1 && r.html.indexOf("blog.js") < r.html.indexOf("main-copy"), r.html)
  check("a section's own file (data-sid) runs for each copy, and inline scripts are left", (r.html.match(/sticky\.js/g) ?? []).length === 2 && (r.html.match(/window\.x = 1/g) ?? []).length === 2)
  const tag = '<script src="/api/site-theme/assets/i/edit/blog.js?v=1" defer="defer"></script>'
  const second = page.indexOf(tag, page.indexOf(tag) + 1)
  check("nothing else in the page changes", r.html === page.slice(0, second) + page.slice(second + tag.length))
  const kept = `<html data-storelib-scripts="as-written"><head></head><body>${section("a")}${section("b")}</body></html>`
  check("a theme that keeps its scripts as written keeps both", once(kept).dropped === 0)
  const canvas = readFileSync(join(root, "components/website-builder/compat/compat-canvas.tsx"), "utf8")
  check("the canvas draws its page through it", /canvasInsets\(deferredOnce\(drawn\.html\)\.html\)/.test(canvas))
  /* The live route keeps the same rule (calmerScripts drops later copies). */
  const live = scriptOrder.calmerScripts(page)
  check("the live site's rule is unchanged: the later copy is dropped there too", live.dropped === 1)
}

function main() {
  heldVersions()
  wiring()
  deferredOnceInCanvas()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
