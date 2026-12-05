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
 *
 * 3. The longest task at open. The canvas's first draw of the page ran on
 *    in the task of the React commit that asked for it, and drew the whole
 *    page in one go: on the Materia clothing home page one task of about
 *    2 s (PROFILE=1: 1.2 s of Liquid, 0.6 s of the commit). The draw now
 *    starts in a task of its own and draws the template's sections a
 *    stretch at a time (lib/storelib-theme/compat/page.ts drawPageInTasks),
 *    into the very document drawPage draws.
 *
 * 4. The one thing the heap kept growing by. Over 200 actions in one sitting
 *    (HEAPSNAP=25,200) the heap went 88 -> 178 MB and back to 96 after a
 *    reload. Most of it is bounded on purpose: the pages kept loaded
 *    (KEEP_PAGES) and the undo history (30 steps, held by reference). One
 *    was not: Add section's layout around the cards, kept per theme and per
 *    page object, and every opening of the library made a page object of
 *    its own. 3 layouts at 25 actions, 16 at 200, about 0.5 MB each, and the
 *    layout drawn again on every opening. One page now, and 4 kept at most
 *    (components/website-builder/compat/compat-section-preview.tsx).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import * as client from "@/lib/website-builder/draft-versions-client"
import * as scriptOrder from "@/lib/storelib-theme/compat/script-order"
import * as compatPage from "@/lib/storelib-theme/compat/page"
import type { CompatPage } from "@/lib/storelib-theme/compat/theme"
import { composeTemplateFiles } from "@/lib/themes/template-packages"
import { convertTemplateFiles } from "@/lib/themes/template-install"
import * as preview from "@/components/website-builder/compat/compat-section-preview"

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

async function drawnInStretches() {
  out("\n4. The canvas's first draw: a task of its own, the sections a stretch at a time, the same document")
  type InTasks = (theme: unknown, page: CompatPage, sections: unknown, opts: { scripts: boolean; extraHead?: string; extraBodyEnd?: string }, between: () => Promise<boolean>, sliceMs?: number) => Promise<{ html: string; errors: Record<string, string[]> } | null>
  const inTasks = (compatPage as unknown as { drawPageInTasks?: InTasks }).drawPageInTasks
  check("page.ts draws a page in stretches (drawPageInTasks)", typeof inTasks === "function")
  if (!inTasks) return
  const r = await convertTemplateFiles(composeTemplateFiles("materia/clothing"), "materia/clothing")
  if (!r) { check("the clothing template converts", false); return }
  const files = r.theme.files as Record<string, string>
  const theme = compatPage.themeOfInstall(files, r.theme.settings, { assetUrl: (n) => `/a/${n}`, assetText: (n) => files[`shopify/assets/${n}`] ?? null })
  const sections = r.theme.pages.find((p: { page_key: string }) => p.page_key === "home")!.sections as compatPage.StoredSection[]
  const page = { template: "index", path: "/", designMode: true, themeDesignMode: false, products: [], collections: [], menus: {}, shop: { name: "Clothing" } } as unknown as CompatPage
  const opts = { scripts: true, extraHead: "<style data-x></style>", extraBodyEnd: "<script>window.x=1</script>" }
  const once = compatPage.drawPage(theme, page, sections, opts)
  let calls = 0
  const split = await inTasks(theme, page, sections, opts, async () => { calls++; await new Promise((res) => setTimeout(res, 0)); return true }, 0)
  const shown = sections.filter((s) => !s.group && !s.hidden).length
  check(`the same document as one pass (${once.html.length} chars) and the same errors`, !!split && split.html === once.html && JSON.stringify(split.errors) === JSON.stringify(once.errors), split ? { at: [...split.html].findIndex((c, i) => c !== once.html[i]) } : null)
  check(`a stretch per section at sliceMs 0: ${shown} sections, ${calls} waits`, calls === shown + 1, { calls, shown })
  let n = 0
  const stopped = await inTasks(theme, page, sections, opts, async () => ++n < 3, 0)
  check("told to stop, it stops and draws nothing", stopped === null && n === 3)
  const canvas = readFileSync(join(root, "components/website-builder/compat/compat-canvas.tsx"), "utf8")
  const prep = canvas.slice(canvas.indexOf("const prepareDraw = async"), canvas.indexOf("/** The page drawn ahead for these sections"))
  check("prepareDraw starts in a task of its own", /prepared\.current = null[\s\S]{0,1200}?await nextTask\(\)\s*\n\s*await whenCanvasRests\(\)\s*\n\s*if \(gone\(\)\) return/.test(prep))
  check("and draws the page in stretches, stopping on any change, then uses it", /drawPageInTasks\(compatTheme, page, list, \{ scripts: true, \.\.\.extra \}/.test(prep) && /return same\(\)/.test(prep) && /html = draw\(list, undefined, done\)/.test(prep))
}

async function libraryLayouts() {
  out("\n5. Add section's layout: one page for every opening, a few kept per theme")
  const p = preview as unknown as { sharedLibraryPage?: () => CompatPage; shellsHeld?: (t: unknown) => number }
  check("the library has one page (sharedLibraryPage) and says what it keeps (shellsHeld)", typeof p.sharedLibraryPage === "function" && typeof p.shellsHeld === "function")
  if (!p.sharedLibraryPage || !p.shellsHeld) return
  check("the same page object every time", p.sharedLibraryPage() === p.sharedLibraryPage())
  const src = readFileSync(join(root, "components/website-builder/compat/compat-section-preview.tsx"), "utf8")
  check("the provider draws on it", /useMemo<CompatPage>\(\(\) => sharedLibraryPage\(\), \[\]\)/.test(src))
  const r = await convertTemplateFiles(composeTemplateFiles("materia/merch"), "materia/merch")
  if (!r) { check("the merch template converts", false); return }
  const files = r.theme.files as Record<string, string>
  const theme = compatPage.themeOfInstall(files, r.theme.settings, preview.libraryThemeOptions("probe", files, () => "probe"))
  const schema = theme.schemaOf("sections", "merch-hero") as never
  const section = preview.previewSectionFor("merch-hero", 0, schema)
  const one = preview.previewDocument(theme, p.sharedLibraryPage(), section)
  for (let i = 0; i < 12; i++) preview.previewDocument(theme, p.sharedLibraryPage(), section)
  check("twelve openings on the shared page: one layout kept", p.shellsHeld(theme) === 1, p.shellsHeld(theme))
  for (let i = 0; i < 12; i++) preview.previewDocument(theme, { ...preview.libraryPage() }, section)
  check("twelve other page objects: no more than 4 kept", p.shellsHeld(theme) <= 4, p.shellsHeld(theme))
  check("and a card's document is the same as before", preview.previewDocument(theme, p.sharedLibraryPage(), section) === one)
}

async function main() {
  heldVersions()
  wiring()
  deferredOnceInCanvas()
  await drawnInStretches()
  await libraryLayouts()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

void main()
