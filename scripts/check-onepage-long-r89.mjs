/**
 * ===========================================================================
 *  ROUND 89: A PUBLISHED ONEPAGE WITH A REAL CREATOR'S LONG WORDS, MEASURED
 * ===========================================================================
 * The real published OnePage (scripts/render-onepage-long-r89.tsx) with a
 * long name and bio, link buttons with long labels, a word with no place to
 * break, products with long titles and prices in the millions of yen, on
 * light and dark themes, at 320, 375, 390, 768 and 1280 wide. Measured with
 * scripts/visual-measure-r89.mjs:
 *
 *   SIDEWAYS  the page never scrolls sideways
 *   OFFSCREEN no text runs past the screen's edge
 *   CUT       no text is cut off by its box with no ellipsis
 *   CONTRAST  WCAG 4.5 (3 for large text) where a flat colour is behind
 *
 *   THEMES=default,night WIDTHS=320 node scripts/check-onepage-long-r89.mjs
 */
import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import puppeteer from "puppeteer-core"
import { serveEditorProbe } from "./onepage-probe-server.mjs"
import { visualMeasure } from "./visual-measure-r89.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const root = process.cwd()
const fail = (m) => {
  console.error(`\n${m}\n`)
  process.exit(1)
}
if (!existsSync(CHROMIUM)) fail(`No browser at ${CHROMIUM}.`)
const SHOTS = process.env.SHOTS || join(tmpdir(), "onepage-r89-shots")
mkdirSync(SHOTS, { recursive: true })
const THEMES = (process.env.THEMES || "default,cream,night,graphite,blueprint").split(",")
const WIDTHS = (process.env.WIDTHS || "320,375,390,768,1280").split(",").map(Number)
const CHECKS = (process.env.CHECKS || "sideways,offscreen,cut,contrast").split(",")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const expect = (ok, name, detail) => {
  if (!ok) failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `   ${JSON.stringify(detail).slice(0, 600)}`}`)
}

const { base, server } = await serveEditorProbe({ root, entry: "scripts/render-onepage-long-r89.tsx", fail })
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--font-render-hinting=none"] })
const rows = []
try {
  for (const theme of THEMES) {
    for (const w of WIDTHS) {
      const p = await browser.newPage()
      await p.setViewport({ width: w, height: w < 700 ? 800 : 900, ...(w < 700 ? { isMobile: true, hasTouch: true } : {}) })
      const errors = []
      p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
      await p.setRequestInterception(true)
      p.on("request", (r) => (r.url().startsWith(base) || r.url().startsWith("data:") ? r.continue() : r.abort()))
      await p.goto(`${base}/onepage-preview?theme=${theme}${process.env.WORD ? `&word=${encodeURIComponent(process.env.WORD)}` : ""}`, { waitUntil: "load" })
      await p.evaluate(() => document.documentElement.classList.remove("app-layout"))
      await p.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2000))]))
      await sleep(1200)
      /* Every block in: scrolled through once, so entrances have run. */
      await p.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
          scrollTo(0, y)
          await new Promise((r) => setTimeout(r, 60))
        }
        scrollTo(0, 0)
      })
      await sleep(700)
      const m = await p.evaluate(visualMeasure)
      await p.screenshot({ path: join(SHOTS, `${theme}-${w}.png`), fullPage: true })
      console.log(`\n${theme} @ ${w}`)
      if (CHECKS.includes("sideways")) expect(m.sideways <= 0, "SIDEWAYS: the page does not scroll sideways", { scrollW: m.scrollW, W: m.W })
      if (CHECKS.includes("offscreen")) expect(m.offscreen.length === 0, "OFFSCREEN: no text past the screen's edge", m.offscreen.slice(0, 5))
      if (CHECKS.includes("cut")) expect(m.cut.length === 0, "CUT: no text cut off without an ellipsis", m.cut.slice(0, 5))
      if (CHECKS.includes("contrast")) expect(m.contrast.length === 0, "CONTRAST: WCAG ratio met", m.contrast.slice(0, 5))
      expect(errors.length === 0, "no page errors", errors)
      rows.push(`${`${theme} @ ${w}`.padEnd(20)} sideways ${m.sideways}  offscreen ${m.offscreen.length}  cut ${m.cut.length}  contrast ${m.contrast.length}`)
      await p.close()
    }
  }
} finally {
  await browser.close()
  server.close()
}
console.log("\n" + rows.join("\n"))
console.log(`\nscreenshots: ${SHOTS}`)
if (failed) {
  console.log(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
