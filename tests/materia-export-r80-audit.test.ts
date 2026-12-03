/**
 * Round 80, worker e1: the audit of round 79's port of the owner's Materia
 * export (/home/user/materia-new2 to /home/user/materia-new3).
 *
 * The three round 79 suites each pin one lane: the global suite layout,
 * config, locales, snippets and the shared assets (LANE_ASSETS); the
 * sections suite the files in tests/fixtures/materia-export-r79-sections.json;
 * the blocks suite the files in tests/fixtures/materia-export-r79-blocks.json
 * and the templates. A file the export changed that sits in none of them was
 * pinned by nobody, and one was missed: assets/section-ribbons-3d.css, whose
 * new `.mq-dup { display: contents; }` lays out the repeated words
 * scroll-ribbons.js and snippets/ribbons-3d.liquid now wrap in a
 * `<span class="mq-dup">`. Without it the copies are one inline box beside
 * the first run of words in the 3D ribbons' flex row.
 *
 *  0. The files found are here as exported, by their hash
 *     (tests/fixtures/materia-export-r79-audit.json), on every machine.
 *  1. Where the exports are on the machine: every file the export changed
 *     or added is pinned by a round 79 suite or by that fixture
 *     (sections/header-group.json is the owner's own store's header, left
 *     out on purpose).
 *  2. The ribbons stylesheet keeps the rule.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { createHash } from "node:crypto"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = join(process.cwd(), "theme-packages/materia/base")
const BEFORE = "/home/user/materia-new2"
const EXPORT = "/home/user/materia-new3"
const ours = (p: string) => readFileSync(join(M, p), "utf8")
const walk = (root: string, rel = ""): string[] =>
  readdirSync(join(root, rel), { withFileTypes: true }).flatMap((d) => {
    const p = rel ? `${rel}/${d.name}` : d.name
    return d.isDirectory() ? walk(root, p) : [p]
  })

/* tests/fixtures/materia-export-r79-audit.json: the files found here, hashed as the export has them. Its name puts them beside round 79's fixtures, so tests/materia-export-r75-sections.test.ts leaves them to this suite on a machine without the exports too. */
const audit = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/materia-export-r79-audit.json"), "utf8")) as { files: Record<string, string> }
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")

console.log("\n0. The files found unpinned are the export's\n")
for (const [rel, hash] of Object.entries(audit.files)) check(`${rel}: as exported`, existsSync(join(M, rel)) && sha(ours(rel)) === hash)

console.log("\n1. No file of the export is left unpinned\n")
if (!existsSync(join(EXPORT, "layout/theme.liquid")) || !existsSync(join(BEFORE, "layout/theme.liquid"))) console.log("  (the exports are not on this machine: skipped)")
else {
  const globalSuite = readFileSync(join(process.cwd(), "tests/materia-export-r79-global.test.ts"), "utf8")
  const lane = JSON.parse(globalSuite.match(/const LANE_ASSETS = (\[[\s\S]*?\])\n/)![1].replace(/,\s*\]/, "]")) as string[]
  const sections = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/materia-export-r79-sections.json"), "utf8"))
  const blocks = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/materia-export-r79-blocks.json"), "utf8"))
  const pinned = new Set<string>([...Object.keys(audit.files), ...Object.keys(sections.files), ...Object.keys(sections.renamed), ...Object.keys(blocks.schemas), ...blocks.unchanged, ...Object.keys(blocks.files), ...blocks.supersedes])
  const inLane = (p: string) => /^(layout|config|locales|snippets|templates)\//.test(p) || (p.startsWith("assets/") && lane.includes(p.slice(7)))
  const LEFT_OUT = new Set(["sections/header-group.json"])
  const was = new Set(walk(BEFORE))
  const unpinned = walk(EXPORT).filter((p) => !inLane(p) && !pinned.has(p) && !LEFT_OUT.has(p) && !(was.has(p) && readFileSync(join(BEFORE, p)).equals(readFileSync(join(EXPORT, p)))))
  check("every file the export changed is pinned by a round 79 suite or this one", unpinned.length === 0, unpinned)
  for (const p of unpinned) check(`${p}: here as exported`, existsSync(join(M, p)) && readFileSync(join(M, p)).equals(readFileSync(join(EXPORT, p))))
}

console.log("\n2. The 3D ribbons lay out their repeated words like the first\n")
{
  const css = ours("assets/section-ribbons-3d.css")
  check("section-ribbons-3d.css: .mq-dup is display: contents", /^\.mq-dup \{ display: contents; \}$/m.test(css))
  check("  the snippet that wraps the copies in .mq-dup loads that stylesheet", ours("snippets/ribbons-3d.liquid").includes("<span class=\"mq-dup\"") && ours("snippets/ribbons-3d.liquid").includes("{{ 'section-ribbons-3d.css' | asset_url | stylesheet_tag }}"))
  check("  scroll-ribbons.js wraps the copies it adds in .mq-dup", /<span class="mq-dup"/.test(ours("assets/scroll-ribbons.js")))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
