/**
 * ===========================================================================
 *  SWITCHING PAGES AND ADDING BLOCKS IN THE EDITOR, WITHOUT GLITCHES (round 74)
 * ===========================================================================
 * The owner: "when I switch between different pages in the themes ...
 * website builder editor ... it's just flashing and glitching, and bugging
 * with other sections ... or sometimes rare page reloads, glitches randomly,
 * fully fix". And: "when I add certain blocks ... it bugs the whole theme".
 *
 * Filmed in headless Chromium on the real editor and the real Materia
 * template (scripts/check-editor-page-switch-r74.mjs), four causes:
 *
 *   A BLOCK ADDED UNSTYLED ITS SECTION. A section drawn again keeps its
 *   stylesheets as copies of its own in the head (canvas-bridge.ts keep).
 *   Materia's layout switches extra copies of a stylesheet off and the next
 *   one on when the live copy leaves; the copy went in while the section's
 *   own was still there, so it was switched off before it had loaded, and
 *   Chrome never loads a link that was off while loading. Main product lost
 *   main-product.css and four more stylesheets: 146 of its 218 elements
 *   styled otherwise than a fresh drawing, until a reload.
 *
 *   THE PAGE ON SCREEN WAS LOADED AGAIN BY ITSELF. Which files a page is
 *   drawn from was part of its document's key, counted whole; the rest of
 *   an imported theme's sections arrive a few seconds after the open, and
 *   the page on screen was loaded again then (its entrance, pop-ups and
 *   sliders started over), and no kept page ever matched again.
 *
 *   THE SECTIONS LIST NAMED ANOTHER PAGE. The list waited at most 3 s for
 *   the canvas; a Materia page takes longer on a phone, so the list showed
 *   Product's sections beside Home on the canvas for 4 s at CPU 4x.
 *
 *   A PAGE OPENED EARLY WAITED FOR THE WHOLE THEME. Product picked as the
 *   canvas came up waited for the other 350 sections (14.7 MB): 11.1 s. Its
 *   own sections are now read by themselves (files?sources=1&sections=).
 *
 * And a page the canvas cannot draw is said (reported, a toast) and the
 * editor goes back to the page on screen, never a reload.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { seedStore, installFetch, holdRequest, net, CREATOR_ID, USER_ID } from "./_r65-rest-world"
import { composeTemplateFiles } from "@/lib/themes/template-packages"
import { convertTemplateFiles } from "@/lib/themes/template-install"
import { storeImportedTheme } from "@/lib/themes/imported-theme-store"
import { createAdminClient } from "@/lib/supabase/admin"
import { forgetSigningKeys } from "@/lib/auth/verify-token"
import { sectionTypesOf, sourcesCover, withRest } from "@/lib/website-builder/source-parts"
import { CANVAS_BRIDGE } from "@/lib/storelib-theme/compat/canvas-bridge"
import { pageFilesShape } from "@/components/website-builder/compat/compat-canvas"
import { GET as installGet } from "@/app/api/website-builder/themes/[installId]/route"
import { GET as sectionsGet } from "@/app/api/website-builder/themes/[installId]/sections/route"
import { GET as filesGet } from "@/app/api/website-builder/themes/[installId]/files/route"
import * as nextCache from "../scripts/speed18/shims/next-cache"
import { materiaLayout } from "./_materia-layout"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}
console.warn = () => {}
console.error = () => {}
console.info = () => {}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

let INSTALL = ""
async function app(path: string, init?: RequestInit): Promise<Response> {
  holdRequest()
  const req = new Request(`https://storelib.com${path}`, init)
  const id = path.split("/")[4]?.split("?")[0] ?? ""
  const params = { params: Promise.resolve({ installId: id }) }
  const p = path.split("?")[0]
  if (p === `/api/website-builder/themes/${id}`) return (await installGet(req, params)) as Response
  if (p === `/api/website-builder/themes/${id}/sections`) return (await sectionsGet(req, params)) as Response
  if (p === `/api/website-builder/themes/${id}/files`) return (await filesGet(req, params)) as Response
  return new Response("{}", { status: 404 })
}
installFetch(app)
const base = () => `/api/website-builder/themes/${INSTALL}`
const json = async (path: string) => {
  const r = await fetch(path)
  return { status: r.status, body: (await r.json()) as { files?: Record<string, string>; part?: string }, etag: r.headers.get("etag") }
}

/*
  The bridge's guard on a kept stylesheet, run as the page runs it, against a link and an observer that behave as
  Chrome's do for this: the attribute observer is told after the change, in a microtask.
*/
function guardedLink() {
  const m = /var loadOn = (function \(l\) \{[\s\S]*?\n {2}\});/.exec(CANVAS_BRIDGE)
  if (!m) throw new Error("the bridge has no loadOn")
  const pending: (() => void)[] = []
  class MO {
    off = false
    constructor(private cb: () => void) {}
    observe(target: { mo?: MO }) { target.mo = this }
    disconnect() { this.off = true }
    note() { if (!this.off) pending.push(() => this.cb()) }
  }
  const listeners: Record<string, (() => void)[]> = {}
  const link = {
    mo: undefined as MO | undefined,
    sheet: null as object | null,
    off: false,
    log: [] as string[],
    get disabled() { return this.off },
    set disabled(v: boolean) { this.off = v; this.log.push(v ? "off" : "on"); this.mo?.note() },
    addEventListener(type: string, f: () => void) { (listeners[type] ??= []).push(f) },
    fire(type: string) { for (const f of listeners[type] ?? []) f() },
  }
  const flush = () => { while (pending.length) pending.shift()!() }
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const loadOn = new Function("MutationObserver", "setTimeout", `return ${m[1]}`)(MO, () => 0) as (l: unknown) => void
  loadOn(link)
  return { link, flush }
}

async function main() {
  ;(globalThis as { __PUSH_TEST_NEXT_CACHE__?: unknown }).__PUSH_TEST_NEXT_CACHE__ = nextCache

  out("\n1. A kept stylesheet is never left off before it has loaded (canvas-bridge.ts loadOn)")
  {
    const { link, flush } = guardedLink()
    /* Materia's one-live-copy script switches the newcomer off at once, the section's own copy still on the page. */
    link.disabled = true
    flush()
    const offNow = (): boolean => link.disabled
    check("switched off while loading, it is switched straight back on (its load goes on)", offNow() === false, link.log)
    link.sheet = {}
    link.fire("load")
    link.disabled = true
    flush()
    check("once it has loaded, the theme may switch it off as it likes (one live copy)", offNow() === true, link.log)
    link.disabled = false
    flush()
    check("and on again", offNow() === false)
    check("every kept <link> is guarded", /l\.rel = "stylesheet"; l\.href = href;[\s\S]{0,2500}?loadOn\(l\);\n {4}\}/.test(CANVAS_BRIDGE))
    /* Round 75: the export moved the script to snippets/head-guards.liquid; the layout is read as drawn. */
    const layout = materiaLayout()
    /* Round 75: the one-live-copy script no longer switches links off at all (it switches a loaded copy's sheet off, lib/storelib-theme/compat/sheet-copies.ts); the guard stays for any other script that switches a link off. */
    check("the theme's one-live-copy script is there, switching sheets off rather than links (round 75)", /__mtDup/.test(layout) && /l\.sheet\.disabled=true/.test(layout) && !/l\.disabled=true/.test(layout))
  }

  out("\n2. The rest of the theme arriving is not another page (compat-canvas.tsx pageFilesShape)")
  {
    const held = { "layout/theme.storelib": "x", "snippets/a.storelib": "y", "sections/header.storelib": "h", "sections/main-product.storelib": "m" }
    const rest = { "sections/slideshow.storelib": "s", "sections/faq.storelib": "f" }
    const withAll = withRest(held, rest)
    check("the other sections arriving leave the page's file count as it was (no load again)", pageFilesShape(held) === pageFilesShape(withAll) && pageFilesShape(held) === 2, [pageFilesShape(held), pageFilesShape(withAll)])
    check("a file every page is drawn with (a snippet) still loads the page again", pageFilesShape({ ...withAll, "snippets/new.storelib": "z" }) === 3)
    check("the theme's own files (shopify/…) count as before", pageFilesShape({ "shopify/layout/theme.liquid": "a", "shopify/sections/x.liquid": "b" }) === 2)
    const canvas = read("components/website-builder/compat/compat-canvas.tsx")
    check("the document's key counts files with it, not all of them", /docKeyFor = [^\n]*pageFilesShape\(rows\)[^\n]*pageFilesShape\(sources\)/.test(canvas) && !/Object\.keys\(rows\)\.length/.test(canvas))
  }

  out("\n3. A page opened before the rest is in reads its own sections (files?sources=1&sections=)")
  {
    forgetSigningKeys()
    seedStore()
    const converted = await convertTemplateFiles(composeTemplateFiles("materia/clothing"), "Clothing")
    holdRequest()
    net.rttMs = 0
    net.mbps = 1e6
    const stored = await storeImportedTheme(createAdminClient(), { userId: USER_ID, creatorId: CREATOR_ID }, converted!.theme, converted!.report, { name: "Clothing" })
    check("the template is stored", stored.ok === true, stored)
    if (!stored.ok) return
    INSTALL = stored.installId
    await fetch(base())
    const home = (await json(`${base()}/sections?page=home`)).body as unknown as { sections: { type: string }[] }
    const product = (await json(`${base()}/sections?page=product`)).body as unknown as { sections: { type: string }[] }
    const homeTypes = sectionTypesOf(home.sections)
    const page = await json(`${base()}/files?sources=1&types=${homeTypes.join(",")}`)
    const held = page.body.files ?? {}
    const missing = sectionTypesOf(product.sections).filter((t) => held[`sections/${t}.storelib`] === undefined)
    check("Product's sections are not all in Home's part (so it waited for the rest)", missing.length > 0 && !sourcesCover(product.sections, held), missing)
    const own = await json(`${base()}/files?sources=1&sections=${missing.join(",")}`)
    const files = own.body.files ?? {}
    const paths = Object.keys(files)
    const kb = Math.round(JSON.stringify(own.body).length / 1024)
    const restKb = Math.round(JSON.stringify((await json(`${base()}/files?sources=1&rest=${homeTypes.join(",")}`)).body).length / 1024)
    out(`  R74 sections part: ${missing.length} sections, ${kb} KB, against ${restKb} KB for the rest`)
    check("it answers those sections and only sections", own.status === 200 && own.body.part === "sections" && missing.every((t) => typeof files[`sections/${t}.storelib`] === "string") && paths.every((p) => p.startsWith("sections/")), paths.slice(0, 8))
    check("laid under what is held, Product can be drawn", sourcesCover(product.sections, withRest(held, files)))
    check("it is a small part of the rest", kb * 4 < restKb, { kb, restKb })
    const again = await fetch(`${base()}/files?sources=1&sections=${missing.join(",")}`, { headers: { "if-none-match": own.etag ?? "" } })
    check("asked again unchanged, a 304", again.status === 304, again.status)
    const bad = await json(`${base()}/files?sources=1&sections=..%2Fx`)
    check("a name that is not a section type is not a part (the whole read, as before)", bad.status === 200 && bad.body.part === undefined)
    const editor = read("app/(storelib)/website-builder/editor/[installId]/page.tsx")
    check("the editor asks for a page's missing sections while the rest is on its way", /readSourcesPart\(installId, `&sections=\$\{missing\.join\(","\)\}`\)/.test(editor) && /if \(!storelibPageRead \|\| storelibSourcesRead\) return/.test(editor))
  }

  out("\n4. The sections list waits for the canvas; a page that cannot be drawn is said, never reloaded")
  {
    const editor = read("app/(storelib)/website-builder/editor/[installId]/page.tsx")
    const hold = Number(/const LIST_HOLD_MS = ([\d_]+)/.exec(editor)?.[1].replace(/_/g, ""))
    check("the list is held as long as the canvas can take to bring a page forward (15 s, 3 s before)", hold >= 15_000, hold)
    check("the canvas says when it could not draw the page, and the editor goes back to the page on screen", /onPageFailed=\{compatPageFailed\}/.test(editor) && /handlePageChangeRef\.current\(key as PageKey\)/.test(editor) && /Couldn't show that page\. Try again\./.test(editor))
    const canvas = read("components/website-builder/compat/compat-canvas.tsx")
    const failBlock = /the page could not be drawn", e\)([\s\S]{0,700}?)return/.exec(canvas)?.[1] ?? ""
    check("a page that cannot be drawn is reported whether or not a page is on screen", /reportLoadProblem\("compat-canvas", e\)/.test(failBlock) && /props\.onPageFailed\?\./.test(failBlock), failBlock.slice(0, 200))
    check("and nothing in it reloads the editor", !/location\.reload/.test(failBlock))
  }
}

main()
  .catch((e) => {
    failed++
    failures.push(`threw: ${e instanceof Error ? e.stack : String(e)}`)
  })
  .finally(() => {
    out(`\n${passed} passed, ${failed} failed`)
    if (failed) {
      for (const f of failures) out(`  - ${f}`)
      process.exit(1)
    }
    process.exit(0)
  })
