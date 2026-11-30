/**
 * ===========================================================================
 *  THE EDITOR, FASTER TO OPEN ON A MATERIA WEBSITE (round 73)
 * ===========================================================================
 * The owner: "make the editor much faster ... very fast, stable, reliable,
 * secure, no glitches". Round 72 grew the Materia theme by about 4 MB, and
 * the editor opened after a Publish had its canvas's data in 8.3 s at
 * 3 MB/s (tests/editor-open-r68.test.ts, the stand-in Supabase of
 * tests/_r65-rest-world.ts). Measured, then changed:
 *
 *   THE THEME'S FILES   the editor's read (files?compat=1&scripts=versions)
 *                       still read every plain script's text from the
 *                       database, 4.5 MB of its 9.3, to hash it for the
 *                       script's address. A script's version is now its
 *                       row's time, read with the revision the read already
 *                       makes (files-revision.ts rowVersion); no script text
 *                       is read.
 *   THE SCHEMAS         an imported section's <schema> was written
 *                       JSON.stringify(schema, null, 2): 7.2 MB of a Materia
 *                       website's 15.9 MB of schema text was indentation.
 *                       Written one setting to a line now
 *                       (lib/storelib-theme/schema-text.ts): the same JSON.
 *   THE FIRST DRAW      (scripts/check-editor-open-r68.mjs PROFILE=1, CPU 4x)
 *                       the button label pass was an expression whose work
 *                       grew with the square of a text run (640 ms), every
 *                       split of a section file looked for its schema with a
 *                       lazy expression (124 ms), and the + between blocks
 *                       and the block catalogue were worked out in the
 *                       render that draws the canvas first (520 ms).
 *
 * Each scenario prints R73 <name>: <numbers>. The browser half, as medians
 * of several opens: scripts/check-editor-speed-r73.mjs.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { world, net, seedStore, resetCounts, installFetch, holdRequest, table, CREATOR_ID, USER_ID } from "./_r65-rest-world"
import { composeTemplateFiles } from "@/lib/themes/template-packages"
import { convertTemplateFiles } from "@/lib/themes/template-install"
import { storeImportedTheme } from "@/lib/themes/imported-theme-store"
import { createAdminClient } from "@/lib/supabase/admin"
import { forgetSigningKeys } from "@/lib/auth/verify-token"
import { forgetHeldBlobs } from "@/lib/website-builder/theme-file-refs"
import { forgetSectionFileMemo } from "@/lib/website-builder/custom-schemas"
import { sectionTypesOf } from "@/lib/website-builder/source-parts"
import { PLAIN_SCRIPT } from "@/lib/storelib-theme/compat/script-version"
import { rowVersion } from "@/lib/website-builder/files-revision"
import { forgetEditorReads } from "@/lib/website-builder/editor-reads"
import { fixButtonLabels, fixPlainRules, fixPlainRulesByExpression } from "@/lib/storelib-theme/compat/button-label"
import { compatMarkupOf, schemaTextAfter, splitCompatFile } from "@/lib/storelib-theme/compat/theme"
import { schemaJsonText } from "@/lib/storelib-theme/schema-text"
import { lazyObject } from "@/lib/website-builder/storelib-schemas"
import { GET as installGet } from "@/app/api/website-builder/themes/[installId]/route"
import { GET as sectionsGet } from "@/app/api/website-builder/themes/[installId]/sections/route"
import { GET as filesGet } from "@/app/api/website-builder/themes/[installId]/files/route"
import { POST as publishPost } from "@/app/api/website-builder/themes/[installId]/publish/route"
import * as nextCache from "../scripts/speed18/shims/next-cache"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}
const report = (name: string, line: string) => out(`  R73 ${name}: ${line}`)
console.warn = () => {}
console.error = () => {}
console.info = () => {}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const MB = (n: number) => `${(n / 1e6).toFixed(2)} MB`

let INSTALL = ""
const afterTasks: (() => unknown)[] = []
;(globalThis as Record<string, unknown>).__PUSH_TEST_AFTER__ = (task: () => unknown) => void afterTasks.push(task)

async function app(path: string, init?: RequestInit): Promise<Response> {
  holdRequest()
  const req = new Request(`https://storelib.com${path}`, init)
  const id = path.split("/")[4]?.split("?")[0] ?? ""
  const params = { params: Promise.resolve({ installId: id }) }
  const p = path.split("?")[0]
  if (p === `/api/website-builder/themes/${id}`) return (await installGet(req, params)) as Response
  if (p === `/api/website-builder/themes/${id}/sections`) return (await sectionsGet(req, params)) as Response
  if (p === `/api/website-builder/themes/${id}/files`) return (await filesGet(req, params)) as Response
  if (p === `/api/website-builder/themes/${id}/publish`) return (await publishPost(req, params)) as Response
  return new Response("{}", { status: 404 })
}
installFetch(app)

const base = () => `/api/website-builder/themes/${INSTALL}`
type Timed = { status: number; ms: number; kb: number; text: string; etag: string | null; db: number }
async function timed(path: string, init?: RequestInit): Promise<Timed> {
  const before = world.bytes
  const t = performance.now()
  const r = await fetch(path, init)
  const text = await r.text()
  return { status: r.status, ms: Math.round(performance.now() - t), kb: Math.round(text.length / 1024), text, etag: r.headers.get("etag"), db: world.bytes - before }
}

/** What round 72 converted a section's schema as: the old writer, to compare. */
const pretty = (file: string) => file.replace(/<schema>\n([\s\S]*?)\n<\/schema>/, (_m, j: string) => `<schema>\n${JSON.stringify(JSON.parse(j), null, 2)}\n</schema>`)

async function main() {
  ;(globalThis as { __PUSH_TEST_NEXT_CACHE__?: unknown }).__PUSH_TEST_NEXT_CACHE__ = nextCache
  forgetSigningKeys()
  seedStore()
  const converted = await convertTemplateFiles(composeTemplateFiles("materia/clothing"), "Clothing")
  const themeFiles = (converted!.theme as unknown as { files: Record<string, string> }).files

  out("\n1. Schemas one setting to a line: the same JSON, far less text")
  {
    let now = 0
    let before = 0
    let schemas = 0
    let sameJson = true
    for (const [path, text] of Object.entries(themeFiles)) {
      if (typeof text !== "string") continue
      now += text.length
      const was = pretty(text)
      before += was.length
      const m = /<schema>\n([\s\S]*?)\n<\/schema>/.exec(text)
      if (m && path.endsWith(".storelib")) {
        schemas++
        const value = JSON.parse(m[1])
        if (JSON.stringify(JSON.parse(schemaJsonText(value))) !== JSON.stringify(value)) sameJson = false
      }
    }
    const product = themeFiles["sections/main-product.storelib"]
    report("theme text", `${MB(before)} written as before, ${MB(now)} now (${schemas} schemas); main-product.storelib ${MB(pretty(product).length)} before, ${MB(product.length)} now`)
    check("every schema reads back as the same value", sameJson && schemas > 400, schemas)
    check("a Materia website holds at least 5 MB less text", before - now >= 5_000_000, MB(before - now))
    check("main-product.storelib is under 1 MB (1.5 MB before)", product.length < 1_000_000, product.length)
    const sample = { name: "A", settings: [{ type: "select", id: "s", options: [{ value: "a", label: "A" }], default: "a" }], blocks: [], nothing: undefined, list: [1, undefined, "x"] }
    check("schemaJsonText is JSON.stringify's value, undefined dropped as it drops it", schemaJsonText(sample) !== JSON.stringify(sample) && JSON.stringify(JSON.parse(schemaJsonText(sample))) === JSON.stringify(sample))
    const lines = schemaJsonText(JSON.parse(/<schema>\n([\s\S]*?)\n<\/schema>/.exec(product)![1])).split("\n")
    check("a setting is one line of the code editor, and no line is a whole schema", lines.some((l) => /^\s+\{"type":"checkbox","id":"[a-z_]+"/.test(l)) && lines.every((l) => l.length < 20_000), Math.max(...lines.map((l) => l.length)))
    check("the converter writes it so", /schemaJsonText\(schema\)/.test(read("lib/storelib-theme/shopify/convert.ts")))
  }

  out("\n2. The first draw's text passes, the same answers in one pass")
  {
    const texts = Object.values(themeFiles).filter((v) => typeof v === "string" && !v.startsWith("base64:"))
    const big = texts.join("\n")
    let t = performance.now()
    const byExpression = fixPlainRulesByExpression(big)
    const was = performance.now() - t
    t = performance.now()
    const byPass = fixPlainRules(big)
    const now = performance.now() - t
    report("button rules", `the theme's ${MB(big.length)} of text: the expression ${Math.round(was)} ms, the pass ${Math.round(now)} ms`)
    check("the pass finds and fixes what the expression did, on the whole theme", byExpression === byPass)
    check("and at least 5 times as fast", now * 5 < was, { was: Math.round(was), now: Math.round(now) })
    const parts = ["{", "}", "<", ">", " ", "\n", "\t", ".btn", "button", "BTN", ".Button:hover", "a", "background:#f07a5c;", "color:#13292c;", "color:#fff;", "color: #ffffff", "background: var(--x);", "--x: #e3a63a;", "background-color:#ff7a00;", ";", "x", " .btn{background:#f07a5c;color:#13292c;}", ".button:hover{background:#f07a5c}", "} .x__btn { background: #f07a5c; color: #12292c; }", ">.btn{background:#f0b54a;color:#1b1a16}"]
    let seed = 73
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n }
    let differ = 0
    let changed = 0
    for (let i = 0; i < 100_000; i++) {
      let s = ""
      const len = rnd(32)
      for (let k = 0; k < len; k++) s += parts[rnd(parts.length)]
      const a = fixPlainRulesByExpression(s)
      if (a !== s) changed++
      if (fixPlainRules(s) !== a) differ++
    }
    check("and on 100,000 made-up pages, some fixed and most not, the same text out", differ === 0 && changed > 1000, { differ, changed })
    check("fixButtonLabels runs the pass", /return fixPlainRules\(out\)/.test(read("lib/storelib-theme/compat/button-label.ts")))
    check("a template's old pair is still fixed", fixButtonLabels(`<style>#s .rnc { --lapis: #e3a63a; } #s .rnc__btn { display: flex; background: var(--lapis); color: #15130f; }</style>`) !== `<style>#s .rnc { --lapis: #e3a63a; } #s .rnc__btn { display: flex; background: var(--lapis); color: #15130f; }</style>`)

    const old = /<schema>\s*([\s\S]*?)\s*<\/schema>/
    let files = 0
    let wrong = 0
    for (const text of texts) {
      if (!/^<template compat/m.test(text)) continue
      files++
      const lines = text.split("\n")
      const tail = lines.slice(lines.findIndex((l) => /^<\/template>\s*$/.test(l)) + 1).join("\n")
      const m = old.exec(tail)
      if ((m ? m[1] : null) !== schemaTextAfter(tail)) wrong++
      const split = splitCompatFile(text)
      if (split.schema === null && m) wrong++
      if (compatMarkupOf(text) !== split.markup) wrong++
    }
    check("the schema is found as the expression found it, in every compatible file", files > 400 && wrong === 0, { files, wrong })
    check("and an unclosed or missing <schema> is still none", schemaTextAfter("x <schema> {") === null && schemaTextAfter("none") === null && schemaTextAfter("<schema>\n \n</schema>") === "")
  }

  out("\n3. Read when asked: the block catalogue, and the + between blocks once the canvas has painted")
  {
    let made = 0
    const lazy = lazyObject(() => { made++; return { a: { type: "a" }, b: { type: "b" } } as Record<string, { type: string }> })
    check("nothing is made until something reads it", made === 0)
    check("then it reads as the record: keys, values, in, a spread", Object.keys(lazy).join() === "a,b" && Object.values(lazy).map((v) => v.type).join() === "a,b" && "a" in lazy && !("c" in lazy) && lazy.b.type === "b" && JSON.stringify({ ...lazy }) === JSON.stringify({ a: { type: "a" }, b: { type: "b" } }) && made === 1)
    const page = read("app/(storelib)/website-builder/editor/[installId]/page.tsx")
    check("the editor's block catalogue is made when asked", page.includes("useMemo(() => lazyObject(() => themeBlockCatalog(storelibSources"))
    check("the + between blocks waits for the canvas's paint", /afterCanvasPainted\(\(\) => \{\s*later = window\.setTimeout\(\(\) => setBlockLevelsOn\(true\), BLOCK_LEVELS_AFTER_PAINT_MS\)/.test(page) && page.includes("if (!blockLevelsOn) return out"))
  }

  holdRequest()
  net.rttMs = 0
  net.mbps = 1e6
  const stored = await storeImportedTheme(createAdminClient(), { userId: USER_ID, creatorId: CREATOR_ID }, converted!.theme, converted!.report, { name: "Clothing" })
  check("the template is stored", stored.ok === true, stored)
  if (!stored.ok) return
  INSTALL = stored.installId
  await fetch(base())
  const home = JSON.parse((await timed(`${base()}/sections?page=home`)).text) as { sections: { type: string }[] }
  const TYPES = sectionTypesOf(home.sections).join(",")

  out("\n4. The theme's files for the canvas: no script's text read from the database")
  {
    forgetHeldBlobs()
    resetCounts()
    const full = await timed(`${base()}/files?compat=1`)
    resetCounts()
    const lean = await timed(`${base()}/files?compat=1&scripts=versions`)
    const l = JSON.parse(lean.text) as { files: Record<string, string>; script_versions: Record<string, string> }
    const rows = table("store_theme_custom_files").filter((r) => r.install_id === INSTALL)
    const scriptRows = rows.filter((r) => PLAIN_SCRIPT.test(String(r.path)))
    const scriptText = scriptRows.reduce((s, r) => s + String(r.content ?? "").length, 0)
    report("theme files read", `every script's text: database ${MB(full.db)} | scripts by version: database ${MB(lean.db)}, answer ${lean.kb} KB (${scriptRows.length} scripts, ${MB(scriptText)} of their text not read)`)
    check("the database moves at least the scripts' text less (4.5 MB on Materia)", full.db - lean.db >= scriptText * 0.95 && scriptText > 4_000_000, { full: full.db, lean: lean.db, scriptText })
    check("and under 7 MB from the database for the canvas's theme files (11 MB before)", lean.db < 7_000_000, MB(lean.db))
    check("every plain script has its version, and no script's text is sent", scriptRows.every((r) => typeof l.script_versions[PLAIN_SCRIPT.exec(String(r.path))![1]] === "string") && Object.keys(l.files).every((k) => !PLAIN_SCRIPT.test(k)))
    const one = scriptRows[0]
    const name = PLAIN_SCRIPT.exec(String(one.path))![1]
    const v1 = l.script_versions[name]
    const again = JSON.parse((await timed(`${base()}/files?compat=1&scripts=versions`)).text) as { script_versions: Record<string, string> }
    check("read again, unchanged, every script keeps its version (the canvas keeps its scripts)", JSON.stringify(again.script_versions) === JSON.stringify(l.script_versions))
    const was = { content: one.content, draft_content: one.draft_content, updated_at: one.updated_at }
    one.draft_content = `${String(one.content)}\n// r73`
    one.updated_at = new Date(Date.parse(String(one.updated_at)) + 1000).toISOString()
    const edited = JSON.parse((await timed(`${base()}/files?compat=1&scripts=versions`)).text) as { script_versions: Record<string, string> }
    check("a script saved (its row written) is a new version, and only it", edited.script_versions[name] !== v1 && edited.script_versions[name] === rowVersion(String(one.path), String(one.updated_at)) && Object.keys(l.script_versions).filter((k) => k !== name).every((k) => edited.script_versions[k] === l.script_versions[k]))
    Object.assign(one, was)
    /* A script in a folder under assets/ is no plain script: its text still comes, as before. */
    const at = new Date().toISOString()
    table("store_theme_custom_files").push({ id: "r73-nested", install_id: INSTALL, path: "shopify/assets/vendor/x.js", content: "window.r73 = 1", draft_content: null, updated_at: at })
    const nested = JSON.parse((await timed(`${base()}/files?compat=1&scripts=versions`)).text) as { files: Record<string, string> }
    check("a script in a folder under assets/ still comes with its text", nested.files["shopify/assets/vendor/x.js"] === "window.r73 = 1")
    const files = table("store_theme_custom_files")
    files.splice(files.findIndex((r) => r.id === "r73-nested"), 1)
    const fullFiles = JSON.parse(full.text) as { files: Record<string, string> }
    check("everything that is not a plain script is as the full read has it", Object.keys(fullFiles.files).filter((k) => !PLAIN_SCRIPT.test(k)).every((k) => l.files[k] === fullFiles.files[k]) && Object.keys(l.files).every((k) => fullFiles.files[k] === l.files[k]))
    const lean304 = await timed(`${base()}/files?compat=1&scripts=versions`, { headers: { "if-none-match": lean.etag ?? "" } })
    check("its tag is still a 304 that reads no file", lean304.status === 304 && lean304.db < 200_000, { status: lean304.status, db: lean304.db })
  }

  out("\n5. The open, pressed 2.5 s after Publish (as tests/editor-open-r68.test.ts measures it)")
  const results: Record<number, number> = {}
  for (const mbps of [10, 3]) {
    net.rttMs = 25
    net.shared = true
    net.pool = 10
    net.mbps = mbps
    forgetEditorReads()
    afterTasks.length = 0
    holdRequest()
    const pub = await fetch(`${base()}/publish`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "publish" }) })
    await pub.text()
    forgetHeldBlobs()
    forgetSectionFileMemo()
    resetCounts()
    const running = Promise.all(afterTasks.splice(0).map((task) => Promise.resolve().then(task).catch(() => {})))
    await new Promise((r) => setTimeout(r, 2500))
    const t0 = performance.now()
    const [install, sections] = await Promise.all([timed(base()), timed(`${base()}/sections?page=home`)])
    const first = Math.round(performance.now() - t0)
    const [compat, sources] = await Promise.all([timed(`${base()}/files?compat=1&scripts=versions`), timed(`${base()}/files?sources=1&types=${TYPES}`)])
    const canvasData = Math.round(performance.now() - t0)
    /* A second open, the same browser: what it holds is sent back as its tags. */
    const t1 = performance.now()
    const [c2, s2] = await Promise.all([
      timed(`${base()}/files?compat=1&scripts=versions`, { headers: { "if-none-match": compat.etag ?? "" } }),
      timed(`${base()}/files?sources=1&types=${TYPES}`, { headers: { "if-none-match": sources.etag ?? "" } }),
    ])
    const second = Math.round(performance.now() - t1)
    await running
    net.shared = false
    net.pool = 0
    results[mbps] = canvasData
    report(`open after Publish, ${mbps} MB/s`, `canvas has its data ${canvasData} ms (first read ${first} ms, theme files ${compat.kb} KB in ${compat.ms} ms, sources ${sources.kb} KB in ${sources.ms} ms); a second open's canvas reads ${c2.status}/${s2.status}, ${c2.kb + s2.kb} KB, ${second} ms`)
    check(`at ${mbps} MB/s every read answers`, [install, sections, compat, sources].every((x) => x.status === 200))
    check(`at ${mbps} MB/s a second open's canvas reads are 304s with no body`, c2.status === 304 && s2.status === 304 && c2.kb + s2.kb === 0, [c2.status, s2.status])
  }
  /* Measured 2.1 to 2.5 s and 5.8 to 6.1 s on a shared machine; 3.1 s and 8.3 s before this round. */
  check("at 10 MB/s the canvas has its data within 2.8 s (3.1 s before round 73)", results[10] < 2800, results)
  check("at 3 MB/s the canvas has its data within 7 s (8.3 s before round 73)", results[3] < 7000, results)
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
