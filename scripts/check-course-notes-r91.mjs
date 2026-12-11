/**
 * ===========================================================================
 *  A LESSON'S LAST WORDS OF NOTES ARE KEPT WHEN ITS PANEL CLOSES (round 91)
 * ===========================================================================
 * The notes of a lesson are saved a moment after typing stops. Closing the
 * lesson, or opening another one, inside that moment used to throw the
 * waiting save away: the panel's timer was cleared when it went, and the
 * last sentence typed was never sent. Here the course card
 * (scripts/render-course-editor.tsx) is driven the way a creator does it:
 *
 *   WAIT    type notes and wait: saved (the timer works)
 *   CLOSE   type notes, close the lesson at once
 *   SWITCH  type notes, open the next lesson at once
 *
 * and what /api/courses/manage was sent is read back.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"

const root = process.cwd()
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
const stubs = join(root, ".course-notes-probe")
mkdirSync(stubs, { recursive: true })
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let browser
try {
  writeFileSync(join(stubs, "navigation.js"), `export const usePathname = () => "/app/products/x"
export const useRouter = () => ({ push() {}, replace() {}, prefetch() {}, back() {}, refresh() {} })
export const useSearchParams = () => new URLSearchParams()
`)
  writeFileSync(join(stubs, "link.jsx"), `import React from "react"
export default React.forwardRef(function Link({ href, children, prefetch, ...rest }, ref) { return React.createElement("a", { href, ref, ...rest }, children) })
`)
  const { build } = await import("esbuild")
  await build({
    entryPoints: [join(root, "scripts/render-course-editor.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@": ".", "next/navigation": "./.course-notes-probe/navigation.js", "next/link": "./.course-notes-probe/link.jsx" },
    banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
    loader: { ".css": "empty" },
    outfile: join(stubs, "app.js"),
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
  })
  const js = readFileSync(join(stubs, "app.js"), "utf8")

  const server = `
window.__actions = []
const tree = { courseId: null, modules: [] }
let n = 0
const id = () => "00000000-0000-4000-8000-" + String(++n).padStart(12, "0")
const lesson = (title) => ({ id: id(), title, notes: "", isPreview: false, durationSeconds: null, video: null, externalUrl: "", captions: false, attachments: [] })
const find = (lessonId) => tree.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId)
window.fetch = async (input, init) => {
  const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { "Content-Type": "application/json" } })
  if (!init || init.method !== "POST") return json({ tree })
  const b = JSON.parse(init.body)
  window.__actions.push(b)
  await new Promise((r) => setTimeout(r, 60))
  if (b.action === "add-module") { tree.courseId = tree.courseId || id(); tree.modules.push({ id: b.moduleId || id(), title: b.title, lessons: [{ ...lesson("Lesson 1"), id: b.lessonId || id() }] }) }
  if (b.action === "add-lesson") tree.modules.find((m) => m.id === b.moduleId).lessons.push({ ...lesson(b.title), id: b.lessonId || id() })
  if (b.action === "update-lesson") { const l = find(b.lessonId); if (b.notes !== undefined) l.notes = b.notes; if (b.title !== undefined) l.title = b.title }
  return json({ tree: JSON.parse(JSON.stringify(tree)) })
}
`
  browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox"] })
  const p = await browser.newPage()
  await p.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 })
  const errors = []
  p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
  const html = `<!doctype html><html><head><meta charset="utf-8"><script>${server}</script></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`
  await p.setRequestInterception(true)
  p.on("request", (r) => (new URL(r.url()).pathname === "/__probe" ? r.respond({ status: 200, contentType: "text/html", body: html }) : r.respond({ status: 404, body: "" })))
  await p.goto("https://storelib.com/__probe", { waitUntil: "domcontentloaded" })
  await p.waitForSelector("[data-course-editor]")
  await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Add a module")).click())
  await p.waitForSelector("[data-add-lesson]")
  await p.evaluate(() => document.querySelector("[data-add-lesson]").click())
  await p.waitForFunction(() => document.querySelectorAll("[data-lesson]").length === 2)
  await p.waitForSelector("[data-lesson-panel]")
  await sleep(500)

  const notesOf = () => p.evaluate(() => window.__actions.filter((a) => a.action === "update-lesson" && typeof a.notes === "string").map((a) => a.notes))
  const typeNotes = async (text) => {
    await p.click("[data-lesson-panel] [contenteditable=true]")
    await p.keyboard.type(text)
  }

  /* WAIT: typed and left alone, the notes save (the timer itself works). */
  await typeNotes("Light first. ")
  await sleep(1500)
  const waited = await notesOf()
  expect(waited.some((n) => n.includes("Light first.")), "WAIT: notes left alone a moment are saved", waited)

  /* SWITCH: the second lesson is open (it was just added). Type, then open the first at once. */
  await typeNotes("Bring a tripod")
  await p.evaluate(() => document.querySelectorAll("[data-lesson] > button")[0].click())
  await sleep(1500)
  const afterSwitch = await notesOf()
  expect(afterSwitch.some((n) => n.includes("Bring a tripod")), "SWITCH: notes typed just before opening another lesson are saved", afterSwitch)

  /* CLOSE: the first lesson is open now. Type, then close it at once. */
  await p.waitForSelector("[data-lesson-panel]")
  await typeNotes("Shoot at dusk")
  await p.evaluate(() => document.querySelector("[data-lesson-panel]").closest("[data-lesson]").querySelector(":scope > button").click())
  await sleep(1500)
  const afterClose = await notesOf()
  expect(afterClose.some((n) => n.includes("Shoot at dusk")), "CLOSE: notes typed just before closing the lesson are saved", afterClose)
  expect(errors.length === 0, "no errors on the page", errors)
} finally {
  if (browser) await browser.close()
  rmSync(stubs, { recursive: true, force: true })
}
if (broken) {
  console.log(`\n${broken} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
