#!/usr/bin/env node
/**
 * ===========================================================================
 *  ONE LIVE COPY OF EACH STYLESHEET, IN CHROMIUM (round 75)
 * ===========================================================================
 *   node scripts/check-sheet-copies-r75.mjs
 *
 * Materia's layout keeps one live copy of each stylesheet a page links more
 * than once (lib/storelib-theme/compat/sheet-copies.ts). Here a page holds
 * three sections that each link one stylesheet, which sizes a 24-unit icon
 * to 20px, answered as the editor's draft answers its stylesheets (must-
 * revalidate, 300ms late), as the website answers them (immutable) and not
 * kept at all. Then sections are drawn again in turn, each new drawing with
 * its own copy, as the section rendering API and the canvas put them in,
 * and the icon is measured in the next two painted frames, 50ms on, and
 * once every copy has answered. Run with the script as stores installed it
 * before round 74, as round 74 shipped it, and as round 75 serves it.
 *
 * Prints each case and exits 1 when round 75's ever draws the icon past
 * 20px or the page stops answering.
 */
import { createRequire } from "node:module"
import { createServer } from "node:http"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const root = process.cwd()

const scriptOf = (rev) => execFileSync("git", ["show", `${rev}:theme-packages/materia/base/layout/theme.liquid`]).toString().match(/<script>\(function\(\)\{if\(!window\.MutationObserver\)return;var reg=\{\};[\s\S]*?\}\)\(\);<\/script>/)[0]
const out = path.join(root, ".wb-probe", `sheet-copies-${process.pid}.mjs`)
fs.mkdirSync(path.dirname(out), { recursive: true })
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "lib/storelib-theme/compat/sheet-copies.ts"), "--format=esm", "--log-level=error", `--outfile=${out}`])
const { SHEET_COPIES_SCRIPT } = await import(out)
fs.rmSync(out, { force: true })
const SCRIPTS = { "installed (before r74)": scriptOf("ea1a73306"), "round 74": scriptOf("188d68547"), "round 75": SHEET_COPIES_SCRIPT }
const CACHES = { "editor draft (must-revalidate)": "private, max-age=0, must-revalidate", "not kept (no-store)": "no-store", "website (immutable)": "public, max-age=31536000, immutable" }
const SEQUENCES = [["s1"], ["s1", "s1", "s2", "s1", "s3"], ["s2", "s1"], ["s3", "s2", "s1"]]

let script = ""
let cache = ""
const server = createServer((req, res) => {
  if (req.url.startsWith("/a.css")) { setTimeout(() => { res.writeHead(200, { "Content-Type": "text/css", "Cache-Control": cache }); res.end(".icon{width:20px;height:20px}") }, 300); return }
  res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" })
  res.end(`<!doctype html><html><head>${script}</head><body><div id="s1"><link rel="stylesheet" href="/a.css"><svg class="icon" viewBox="0 0 24 24"></svg></div><div id="s2"><link rel="stylesheet" href="/a.css">two</div><div id="s3"><link rel="stylesheet" href="/a.css">three</div></body></html>`)
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch()
let bad = 0
const totals = {}
try {
  for (const [sname, s] of Object.entries(SCRIPTS)) for (const [cname, c] of Object.entries(CACHES)) {
    script = s
    cache = c
    let blown = 0, hung = 0
    for (const seq of SEQUENCES) {
      const ctx = await browser.newContext()
      const page = await ctx.newPage()
      await page.goto(base, { waitUntil: "load" })
      await page.waitForTimeout(700)
      const frames = []
      for (const which of seq) {
        const r = await Promise.race([
          page.evaluate((which) => {
            const w = () => Math.round(document.querySelector("svg").getBoundingClientRect().width)
            const s = document.getElementById(which)
            const t = document.createElement("template")
            t.innerHTML = s.outerHTML
            s.replaceWith(t.content.firstElementChild)
            return new Promise((ok) => requestAnimationFrame(() => { const a = w(); requestAnimationFrame(() => { const b = w(); setTimeout(() => ok([a, b, w()]), 50) }) }))
          }, which),
          new Promise((r) => setTimeout(() => r("hung"), 5000)),
        ])
        if (r === "hung") { hung++; frames.push(`${which}: hung`); break }
        await page.waitForTimeout(1000)
        const settled = await page.evaluate(() => Math.round(document.querySelector("svg").getBoundingClientRect().width))
        frames.push(`${which}: ${r.join("/")} then ${settled}`)
        if ([...r, settled].some((x) => x > 20)) blown++
      }
      console.log(`  ${sname.padEnd(24)} ${cname.padEnd(32)} ${frames.join(", ")}`)
      await Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))])
      if (hung) break
    }
    totals[`${sname} | ${cname}`] = { blown, hung }
    if (sname === "round 75" && (blown || hung)) bad++
  }
} finally {
  await browser.close()
  server.close()
}
console.log("\nredraws where the icon drew past its 20px, or the page hung:")
for (const [k, v] of Object.entries(totals)) console.log(`  ${k.padEnd(60)} past 20px ${v.blown}, hung ${v.hung}`)
process.exit(bad ? 1 : 0)
