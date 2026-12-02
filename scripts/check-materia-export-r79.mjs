#!/usr/bin/env node
/**
 * ===========================================================================
 *  ROUND 79: THE OWNER'S NEW MATERIA SECTIONS, BEFORE AND AFTER, IN CHROMIUM
 * ===========================================================================
 *   node scripts/check-materia-export-r79.mjs [--templates merch,clothing,default]
 *        [--widths 1440,390] [--sections a,b] [--jobs 3] [--out results.json]
 *
 * Every section file of round 79's export half (the changed ones and the new
 * ones: tests/fixtures/materia-export-r79-sections.json) placed as Add
 * section places it, on the website's page, in each template, at each width,
 * twice: with this checkout's files, and with those files as they were
 * before the port (scripts/check-materia-export-r79-sites.ts BEFORE_COMMIT).
 * Read in each:
 *
 *   error     script errors and console errors
 *   liquid    "Liquid error" in the section
 *   missing   the section not drawn
 *   wide      the page wider than the window
 *   offenders what scripts/check-blocks-measure.mjs finds (icon, wide,
 *             overflow, tall, overlap, unstyled, asset, outline)
 *   height    the section's height (said when it moved by more than half)
 *
 * A finding counts when the after page has it and the before page did not
 * (a new section has no before). Prints each and exits 1 when there are any.
 */
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { measure } from "./check-blocks-measure.mjs"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const args = process.argv.slice(2)
const value = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const TEMPLATES = value("--templates", "merch,clothing,default").split(",")
const WIDTHS = value("--widths", "1440,390").split(",").map(Number)
const JOBS = Number(value("--jobs", "3"))
const OUT = value("--out", null)
const root = process.cwd()
const fixture = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/materia-export-r79-sections.json"), "utf8"))
const themePaths = [...Object.keys(fixture.files), ...Object.keys(fixture.renamed ?? {}).map((k) => fixture.renamed[k])]
const allSections = [...new Set(themePaths.filter((p) => p.startsWith("sections/") && p.endsWith(".liquid")).map((p) => p.slice(9, -7)))].sort()
const sections = value("--sections", null)?.split(",") ?? allSections
const changedFiles = [...new Set(themePaths)]

fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const bundle = path.join(root, ".wb-probe", `export-r79-${process.pid}.mjs`)
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "scripts/check-materia-export-r79-sites.ts"), "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${bundle}`], { cwd: root })
const { startSite } = await import(bundle)
fs.rmSync(bundle, { force: true })

const browser = await chromium.launch()
const STILL = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}.scroll-trigger,[data-aos],motion-element,[data-motion],.reveal,.animate{opacity:1!important;transform:none!important;visibility:visible!important}"
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function newPage(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
  page.__errors = []
  page.on("pageerror", (e) => page.__errors.push(String(e.message || e).split("\n")[0].slice(0, 160)))
  page.on("console", (m) => { if (m.type() === "error") page.__errors.push(m.text().slice(0, 160)) })
  page.on("response", (r) => { const u = r.url(); if (r.status() >= 400 && /\/__asset\/|\.(css|js)(\?|$)/.test(u)) page.__errors.push(`asset ${r.status()} ${u.split("/").pop().slice(0, 80)}`) })
  await page.route(/media\.example\.test/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#56606a"/></svg>' }))
  return page
}

/* One section on one page: everything read. */
async function read(page, url, sid) {
  page.__errors.splice(0)
  await page.goto(url, { waitUntil: "load", timeout: 60000 }).catch((e) => page.__errors.push(`load: ${String(e).slice(0, 100)}`))
  await page.addStyleTag({ content: STILL }).catch(() => {})
  await sleep(500)
  const m = await page.evaluate(measure, sid).catch((e) => ({ offenders: [{ kind: "error", at: "-", size: String(e).slice(0, 120) }] }))
  const extra = await page.evaluate((sid) => {
    const sec = document.getElementById(`shopify-section-${sid}`)
    return { liquid: sec ? /Liquid (syntax )?error/i.test(sec.outerHTML) : false, wide: document.documentElement.scrollWidth - window.innerWidth }
  }, sid).catch(() => ({ liquid: false, wide: 0 }))
  const out = []
  if (m.missing) out.push({ kind: "missing", at: "-", size: "section not drawn" })
  for (const o of m.offenders ?? []) out.push(o)
  if (extra.liquid) out.push({ kind: "liquid", at: "-", size: "Liquid error in the section" })
  if (extra.wide > 1) out.push({ kind: "wide", at: "page", size: `${extra.wide}px wider than the window` })
  for (const e of page.__errors.splice(0)) out.push({ kind: "error", at: "-", size: e.replace(/r79_section|\d{6,}/g, "#") })
  return { height: m.height ?? 0, out }
}

async function sweep(template, mode) {
  const before = mode === "before" ? changedFiles : undefined
  const workers = []
  for (let j = 0; j < JOBS; j++) workers.push({ site: await startSite(template, { before }), pages: await Promise.all(WIDTHS.map(newPage)) })
  const res = {}
  let next = 0
  await Promise.all(workers.map(async (w) => {
    while (next < sections.length) {
      const type = sections[next++]
      const at = w.site.place(type)
      if (!at) { res[type] = null; continue }
      res[type] = {}
      for (const [i, p] of w.pages.entries()) res[type][WIDTHS[i]] = await read(p, w.site.base + at.path, at.id)
    }
  }))
  for (const w of workers) { await Promise.all(w.pages.map((p) => p.close())); w.site.close() }
  return res
}

let total = 0
const findings = []
const seen = { before: 0, after: 0, drawn: 0 }
for (const template of TEMPLATES) {
  process.stderr.write(`${template}: ${sections.length} sections, before\n`)
  const b = await sweep(template, "before")
  process.stderr.write(`${template}: after\n`)
  const a = await sweep(template, "after")
  for (const type of sections) for (const w of WIDTHS) { if (a[type]?.[w]) { seen.drawn++; seen.after += a[type][w].out.length } if (b[type]?.[w]) seen.before += b[type][w].out.length }
  for (const type of sections) {
    if (!a[type]) { if (b[type]) { findings.push({ template, type, width: "-", kind: "missing", at: "-", size: "in the theme before, not after" }) } continue }
    for (const w of WIDTHS) {
      const after = a[type][w], prior = b[type]?.[w]
      const key = (o) => `${o.kind} ${o.at} ${o.kind === "error" ? o.size : ""}`
      const had = new Set((prior?.out ?? []).map(key))
      for (const o of after.out) if (!had.has(key(o))) findings.push({ template, type, width: w, ...o })
      if (prior && prior.height > 40 && Math.abs(after.height - prior.height) > 0.5 * prior.height) findings.push({ template, type, width: w, kind: "height", at: "-", size: `${prior.height} before, ${after.height} after`, note: true })
    }
  }
}
for (const f of findings) {
  if (!f.note) total++
  console.log(`  ${f.note ? "note" : "FAIL"}  ${f.template.padEnd(9)} ${f.type.padEnd(34)} ${String(f.width).padEnd(5)} ${f.kind.padEnd(9)} ${String(f.at).slice(0, 44).padEnd(44)} ${f.size}`)
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(findings, null, 1))
console.log(`\n${seen.drawn} pages read after; findings in all of them: ${seen.before} before, ${seen.after} after`)
console.log(`${sections.length} sections x ${TEMPLATES.length} templates x ${WIDTHS.length} widths: ${total} new findings, ${findings.length - total} notes`)
await browser.close()
process.exit(total ? 1 : 0)
