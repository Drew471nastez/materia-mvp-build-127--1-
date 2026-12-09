/**
 * ===========================================================================
 *  ROUND 85: WHAT THE HUNT THROUGH THE EDITOR FOUND, PINNED
 * ===========================================================================
 * scripts/check-editor-hunt-r85.mjs drives the real editor case by case
 * (a failing save, a reload, undo, a page switch, the theme groups, ...) on
 * Materia templates at 1280 and 390. Each bug it found is pinned here.
 *
 * 1. The header and footer copy to the other pages failed silently. The
 *    header edited on Home; the page saved, sync-global answered 500: the
 *    bar said Saved, nothing was said, nothing tried again, and every other
 *    page kept the old header (Publish put that live). Before: takeone 1280
 *    header-sync-fails, label "Saved", no banner, the other pages without
 *    the edit 25 s after the route answered again. After: "Couldn't save"
 *    with the retry, and every page has it once the route answers.
 *
 * 2. A slider's number box ignored its own arrow keys. ArrowUp moved the
 *    thumb (50 -> 55 -> 60) and the box went on saying 50; leaving the box
 *    wrote 50 back, so the step was lost (every-control: 6 of 6 sliders on
 *    takeone saved nothing), and a digit typed after it was added to 50.
 *    After: the box says 55, 60, and the value is saved.
 *
 * 3. Ctrl+Z in a rich text field. Type, pause, type again, Ctrl+Z: the
 *    canvas lost the second run, the field still showed it, and the next
 *    letter wrote it back (richtext-undo and richtext-block-undo, takeone
 *    hero heading and text). The field took Undo's value for an echo of its
 *    own typing, because it kept every value it had sent until something
 *    came from outside. Each echo is now taken off as it comes back.
 *    Text style also follows the value now (Heading, Undo: Paragraph).
 *
 * 4. A reload or a closed tab right after typing was not asked about. The
 *    edit reaches the editor in a transition, and the browser's question
 *    read the rendered isDirty: linkbio 1280, reload at 0 ms after the last
 *    key, no question and the edit gone; at 300 ms it asked. It reads the
 *    flag as of the last setIsDirty call now: asked at 0 ms.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { arrowStep } from "@/components/website-builder/editor/slider-number-control"
import { ownEcho } from "@/components/website-builder/echo-field"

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
const send = page.slice(page.indexOf("const sendDraft = async"), page.indexOf("const lastWritten = useRef"))

function headerCopy() {
  out("\n1. A header and footer copy that fails is an unsaved edit")
  const sync = page.slice(page.indexOf("const syncHeaderFooterToAllPages = async"), page.indexOf("const sectionsForSave"))
  check("the copy keeps what the route said when it fails", /if \(!res\?\.ok\) \{[\s\S]{0,300}chromeFailure\.current = \{ status: res\?\.status \?\? null/.test(sync))
  check("not a console warning any more", !/console\.warn\("Failed to sync header\/footer/.test(sync))
  const tail = send.slice(send.indexOf("if (!sectionsRes.ok)"))
  check("a failed copy fails the save, after the page's own answers", /if \(!chromeOk\) \{[\s\S]{0,400}return \{ ok: false, problem: explainSaveProblem\(/.test(tail) && tail.indexOf("if (!chromeOk)") < tail.indexOf("return { ok: true }"))
  check("nothing answering is offline or a slow server, as the page's own write says", /failed\?\.status \?\? \(offline \? null : 503\)/.test(tail))
}

function sliderBox() {
  out("\n2. A slider's number box follows its own arrow keys")
  check("one step up and down, inside the range", arrowStep(50, 1, { min: 0, max: 100, step: 5 }) === 55 && arrowStep(0, -1, { min: 0, max: 100, step: 5 }) === 0 && arrowStep(100, 1, { min: 0, max: 100, step: 5 }) === 100)
  check("a step under one keeps its decimals (0.1 + 0.2 is 0.3)", arrowStep(0.2, 1, { min: 0, max: 1, step: 0.1 }) === 0.3)
  const src = readFileSync(join(root, "components/website-builder/editor/slider-number-control.tsx"), "utf8")
  const keys = src.slice(src.indexOf("onKeyDown={e => {"), src.indexOf("onKeyDown={e => {") + 1200)
  check("the box is given the stepped number, so leaving it does not write the old one back", /set\(next\)\s*flush\(\)\s*setInputStr\(String\(next\)\)/.test(keys))
}

function richEchoes() {
  out("\n3. A rich text field takes each of its echoes off as it comes back")
  const a = ownEcho(["H", "He", "Hel"], "He")
  check("an echo is its own, and it goes with every older one", !!a && JSON.stringify(a.rest) === JSON.stringify(["Hel"]))
  check("a value from somewhere else (Undo) is not", ownEcho(["Hello", "Hello w"], "Hi") === null)
  /* The bug: every value typed stayed in the list, so Undo to the end of the first run was taken for an echo. */
  let list = ["Hello", "Hello w", "Hello wo"]
  for (const v of ["Hello", "Hello w", "Hello wo"]) list = ownEcho(list, v)?.rest ?? list
  check("once its echoes are back, Undo to the end of the first run is written in", ownEcho(list, "Hello") === null)
  const block = readFileSync(join(root, "components/website-builder/rich-text-field.tsx"), "utf8")
  const effect = block.slice(block.indexOf("const recent = React.useRef<string[]>([])"), block.indexOf("const publish = React.useCallback"))
  check("rich text: consumed before the last-sent check, which used to return before any was taken off", effect.indexOf("ownEcho(recent.current, incoming)") > 0 && effect.indexOf("ownEcho(recent.current, incoming)") < effect.indexOf("if (incoming === sent.current) return") && !/recent\.current\.includes\(incoming\)/.test(effect))
  const inline = readFileSync(join(root, "components/website-builder/editor/controls/inline-richtext-control.tsx"), "utf8")
  const valueEffect = block.slice(block.indexOf("const own = ownEcho(recent.current, incoming)"), block.indexOf("}, [value])"))
  check("Text style follows a value from outside (Heading, then Undo, says Paragraph again)", /el\.contains\(sel\.anchorNode\)\) readActiveRef\.current\(\)\s*else setActive\(NO_FORMATTING\)/.test(valueEffect))
  check("inline rich text: the same", /const own = ownEcho\(sent\.current, incoming\)\s*if \(own\) \{ sent\.current = own\.rest; return \}/.test(inline) && !/sent\.current\.includes\(incoming\)/.test(inline))
}

function leaving() {
  out("\n4. Closing the tab straight after typing still asks")
  check("setIsDirty notes unsaved at the call, before the transition commits", /const dirtyNow = useRef\(false\)\s*const setIsDirty = useCallback\(\(dirty: boolean\) => \{\s*if \(dirty\) editRev\.current\+\+\s*dirtyNow\.current = dirty/.test(page))
  check("the browser's question reads it", /if \(isDirty \|\| dirtyNow\.current \|\| codeDirty \|\| saving \|\| publishing\) \{ e\.preventDefault\(\); e\.returnValue = "" \}/.test(page))
}

function main() {
  leaving()
  headerCopy()
  sliderBox()
  richEchoes()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
