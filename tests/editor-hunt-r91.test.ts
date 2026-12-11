/**
 * ===========================================================================
 *  ROUND 91, THE WEBSITE BUILDER: WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * The editor cases were found and measured in the real editor in headless
 * Chromium (scripts/check-editor-hunt-r91.mjs, takeone and vslhigh at 1280
 * and 390): both failed before the change and pass after. What is pinned
 * here is the code that made them pass, and the pure parts, called.
 *
 *   R91-1  Two tabs: tab B saves the page, tab A (nothing unsaved) reads it
 *          again and shows B's section. Undo in A put back A's own whole
 *          page from before, autosave wrote it at the version just read, and
 *          B's saved section was gone from the server without a word.
 *          Measured: bCopyKept false before, true after.
 *   R91-2  The footer's own panel offered Duplicate in its row of actions
 *          (the layer list, the canvas toolbar and the panel menu never do).
 *          Pressed, the page held two footers and the next save copied both
 *          to every page. Measured: footers 1 -> 2 before, 1 -> 1 after.
 *   R91-3  Replacing the website's domain (Website settings › Domains, the
 *          Publish panel) inserted the new domain as primary while the old
 *          primary was still there. custom_domains_one_primary refused it,
 *          the new domain's hosts were taken off Vercel, and the creator was
 *          told "This domain is connected to another Storelib account".
 *   R91-4  Deleting a website read its status without looking at the read's
 *          error: a read that failed was "not live", and the live website
 *          was deleted.
 */
import { readCode } from "./_source"
import { insertsAsPrimary } from "@/lib/custom-domains/primary"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 500)}`}`)
  }
}

const editor = readCode("app/(storelib)/website-builder/editor/[installId]/page.tsx")

/* ─── R91-1 ─────────────────────────────────────────────────────────── */
console.log("\nR91-1  another tab's save ends this tab's undo history")
{
  const load = editor.slice(editor.indexOf("const loadData = useCallback"), editor.indexOf("NEVER A LOADER WITH NOTHING TO PRESS FOR LONG"))
  const quiet = load.slice(load.indexOf("heldRead.current = read"), load.indexOf("} else {", load.indexOf("heldRead.current = read")))
  check("a quiet read heard from another tab clears the history before it lays the page down", /if \(opts\.peer\) clearHistory\(\)\s*startTransition\(/.test(quiet), quiet.slice(0, 300))
  check("and only that read: the conflict line's own reload keeps its Undo to get yours", /if \(fromTab\) pushUndo\(\)[\s\S]{0,300}await loadData\(\{ quiet: true \}\)/.test(editor))
  check("loadData lists clearHistory among what it uses", /\}, \[installId, currentPage, fetchPageSections, fetchHomeHeaderFooter, clearHistory\]\)/.test(editor))
  check("clearHistory is declared before loadData", editor.indexOf("const clearHistory = useCallback") > 0 && editor.indexOf("const clearHistory = useCallback") < editor.indexOf("const loadData = useCallback"))
}

/* ─── R91-2 ─────────────────────────────────────────────────────────── */
console.log("\nR91-2  the header and the footer are never duplicated")
{
  const dup = editor.slice(editor.indexOf("const duplicateSection = ("), editor.indexOf("COPY AND PASTE: A SECTION, ITS SETTINGS, A BLOCK"))
  check("duplicateSection refuses one of a site before it records an undo step", /if \(oneOfASite\(orig\)\) return\s*pushUndo\(\)/.test(dup), dup.slice(0, 400))
  check("one of a site is the header and the footer, as Paste reads them", /const oneOfASite = \(s: SectionInstance\) => isChromeType\(s\.type\) \|\| !!kindOfType\(s\.type\)/.test(editor))
  check("the panel's row of actions shows Duplicate only for the others", /\{!oneOfASite\(section\) && \(\s*<button[\s\S]{0,400}onClick=\{\(\) => duplicateSection\(section\.id\)\}/.test(editor))
}

/* ─── R91-3 ─────────────────────────────────────────────────────────── */
console.log("\nR91-3  replacing the website's domain")
{
  /* The table with its one-primary index, as Postgres keeps it. */
  type Row = { id: string; creator_id: string; purpose: string; domain: string; is_primary: boolean }
  const table = (rows: Row[]) => ({
    rows,
    insert(row: Row): { code: string } | null {
      if (row.is_primary && rows.some((r) => r.is_primary && r.creator_id === row.creator_id && r.purpose === row.purpose)) return { code: "23505" }
      rows.push(row)
      return null
    },
    remove(id: string) {
      rows.splice(rows.findIndex((r) => r.id === id), 1)
    },
    makePrimary(id: string) {
      const me = rows.find((r) => r.id === id)!
      for (const r of rows) if (r.creator_id === me.creator_id && r.purpose === me.purpose && r.id !== id) r.is_primary = false
      me.is_primary = true
    },
  })
  const old: Row = { id: "d1", creator_id: "c1", purpose: "website", domain: "old.com", is_primary: true }

  /* As the route did it before round 91: `replacing || none primary`, so primary whenever it replaced. */
  const before = table([{ ...old }])
  const refused = before.insert({ id: "d2", creator_id: "c1", purpose: "website", domain: "new.com", is_primary: true })
  check("the old order is refused by the index (what creators met)", refused?.code === "23505")

  /* As it is now. */
  const now = table([{ ...old }])
  const samePurpose = now.rows.filter((r) => r.purpose === "website")
  const err = now.insert({ id: "d2", creator_id: "c1", purpose: "website", domain: "new.com", is_primary: insertsAsPrimary({ replacing: true, community: false, samePurpose }) })
  /* Changed on purpose (Round 91): the old one now goes only once the new one verifies (lib/custom-domains/replace.ts, tests/domains-replace-r91.test.ts). */
  for (const r of samePurpose) now.remove(r.id)
  now.makePrimary("d2")
  check("a replacement goes in, and is the one primary once the old one is gone", err === null && now.rows.length === 1 && now.rows[0].domain === "new.com" && now.rows[0].is_primary === true, now.rows)

  check("a domain added beside others is primary only when none is", insertsAsPrimary({ replacing: false, community: false, samePurpose: [] }) && !insertsAsPrimary({ replacing: false, community: false, samePurpose: [{ is_primary: true }] }))
  check("a community's domain is never a primary", !insertsAsPrimary({ replacing: false, community: true, samePurpose: [] }) && !insertsAsPrimary({ replacing: true, community: true, samePurpose: [] }))

  const route = readCode("app/api/domains/route.ts")
  check("the route inserts with insertsAsPrimary", /is_primary: insertsAsPrimary\(\{ replacing, community: !!community, samePurpose \}\)/.test(route))
  check("and no longer as primary whenever it replaces", !/is_primary: replacing \|\|/.test(route))
  const replaceBlock = route.slice(route.indexOf("if (replacing) {"), route.indexOf("recommendedRecords(cleanDomain)"))
  /* Changed on purpose (Round 91): made primary at once only when no live old domain is waiting; otherwise the verify does it (finishReplacement). */
  check("the new one is made the primary once nothing live is left to wait for", /\.delete\(\)\.eq\("id", old\.id\)[\s\S]*else if \(waits\)[\s\S]*makePrimary\(admin, creatorId, newRow\)/.test(replaceBlock), replaceBlock.slice(0, 200))
  const ui = readCode("components/website-builder/website-settings/domains.tsx")
  check("Website settings › Domains is a caller that replaces", /purpose: "website", replace: Boolean\(current\)/.test(ui))
}

/* ─── R91-4 ─────────────────────────────────────────────────────────── */
console.log("\nR91-4  a website is deleted only when it is known not to be live")
{
  const route = readCode("app/api/website-builder/themes/[installId]/route.ts")
  const del = route.slice(route.indexOf("export async function DELETE"))
  check("the status read's error is looked at", /const \{ data: install, error: statusError \}/.test(del) && /if \(statusError \|\| !install\)[\s\S]{0,500}status: 503/.test(del))
  check("the delete itself skips a live website", /\.delete\(\)\s*\.eq\("id", installId\)\s*\.neq\("status", "published"\)/.test(del))
  check("nothing deleted and still there is said as the live one", /if \(!gone \|\| gone\.length === 0\)[\s\S]{0,400}Cannot delete the live theme/.test(del))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) {
  console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
