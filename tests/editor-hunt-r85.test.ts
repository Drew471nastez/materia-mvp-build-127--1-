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

function main() {
  headerCopy()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
