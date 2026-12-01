#!/usr/bin/env node
/**
 * ===========================================================================
 *  THE COLLECTION PAGE'S COLUMN SWITCHER, CLICKED AND FILMED (round 75)
 * ===========================================================================
 *   node scripts/check-collection-cols-r75.mjs [--template clothing] [--path /collections/all] [--out DIR]
 *
 * The owner: "in the collections the changing of [columns] it's just not
 * working or flashing or glitching or stuttering". So the store's collection
 * page is drawn in Chromium (desktop 1440 and phone 390), each column button
 * the toolbar shows is clicked in turn, and every animation frame for 900ms
 * after the click is sampled:
 *
 *   columns   the cards in the first row once it settles, against the
 *             number the button asks for
 *   flash     a frame where a card on screen is drawn at under 0.35
 *             opacity, hidden, or with no picture where it had one
 *   reload    a card picture that loads again (its currentSrc changes to
 *             a file it had not drawn)
 *   jump      the page scrolled by the switch (the toolbar moves on screen
 *             by more than 4px after the cards settle)
 *   pressed   the button clicked is not the one marked pressed after
 *
 * Prints a line per click and the offenders; exits 1 when there are any.
 */
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const args = process.argv.slice(2)
const value = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const template = value("--template", "clothing")
const OUT = value("--out", null)
const PATH = value("--path", "/collections/all")
const root = process.cwd()
fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const bundle = path.join(root, ".wb-probe", `cols-r75-${process.pid}.mjs`)
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "scripts/check-blocks-r74-sites.ts"), "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${bundle}`], { cwd: root })
const { startSweep } = await import(bundle)
fs.rmSync(bundle, { force: true })
if (OUT) fs.mkdirSync(OUT, { recursive: true })

const site = await startSweep(template)
const browser = await chromium.launch()
const offenders = []
const lines = []
try {
  for (const [width, height, kind] of [[1440, 900, "desktop"], [390, 844, "mobile"]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on("pageerror", (e) => errors.push(String(e.message || e)))
    await page.goto(`${site.base}${PATH}`, { waitUntil: "load" })
    await page.waitForTimeout(800)
    const buttons = await page.$$eval(`[data-facets-cols="${kind}"]`, (bs) => bs.filter((b) => b.getBoundingClientRect().width > 0).map((b) => +b.getAttribute("data-cols")))
    if (!buttons.length) { offenders.push(`${kind}: no column buttons on screen`); await page.close(); continue }
    /* Bring the grid into view under the toolbar, as a shopper sees it after scrolling a little. */
    await page.evaluate(() => { const g = document.querySelector("#product-grid"); if (g) window.scrollTo(0, Math.max(0, g.getBoundingClientRect().top + scrollY - 160)) })
    await page.waitForTimeout(400)
    /* Every click goes to a different count than the one before, ending on the first. */
    const order = [...buttons.slice(1), buttons[0], ...buttons.slice(1).reverse(), buttons[0]]
    for (const want of order) {
      const sample = await page.evaluate(async ({ kind, want }) => {
        const grid = () => document.querySelector("#product-grid")
        const cards = () => [...document.querySelectorAll("#product-grid > .grid__item")]
        const inView = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight }
        const shownPictures = new Map()
        for (const c of cards()) { const img = c.querySelector("img"); if (img && img.complete && img.naturalWidth) shownPictures.set(c, img.currentSrc) }
        const seen = new Set([...shownPictures.values()])
        const toolbar = document.querySelector("[data-facets-part='view']")
        const top0 = toolbar ? toolbar.getBoundingClientRect().top : 0
        const button = document.querySelector(`[data-facets-cols="${kind}"][data-cols="${want}"]`)
        const frames = []
        const start = performance.now()
        button.click()
        await new Promise((resolve) => {
          const tick = () => {
            const t = performance.now() - start
            let low = 1, hidden = 0, blank = 0, reloaded = 0
            for (const c of cards().filter(inView).slice(0, 24)) {
              for (let n = c; n && n !== grid().parentElement; n = n.parentElement) {
                const cs = getComputedStyle(n)
                if (cs.visibility === "hidden" || cs.display === "none") { hidden++; break }
                low = Math.min(low, +cs.opacity)
              }
              const img = c.querySelector("img")
              if (img && shownPictures.has(c)) {
                const cs = getComputedStyle(img)
                low = Math.min(low, +cs.opacity)
                if (!img.complete || !img.naturalWidth) blank++
                if (img.currentSrc && !seen.has(img.currentSrc)) { reloaded++; seen.add(img.currentSrc) }
              }
            }
            frames.push({ t: Math.round(t), low, hidden, blank, reloaded })
            if (t < 900) requestAnimationFrame(tick); else resolve()
          }
          requestAnimationFrame(tick)
        })
        const row = cards().filter((c) => c.getBoundingClientRect().width > 0)
        const firstTop = row.length ? Math.round(row[0].getBoundingClientRect().top) : 0
        /* The grid's own tracks (a collection with fewer cards than columns still lays out that many), and the cards in its first row. */
        const tracks = grid() ? getComputedStyle(grid()).gridTemplateColumns.split(" ").filter(Boolean).length : 0
        const cols = row.filter((c) => Math.abs(Math.round(c.getBoundingClientRect().top) - firstTop) < 4).length
        const pressed = [...document.querySelectorAll(`[data-facets-cols="${kind}"][aria-pressed="true"]`)].map((b) => +b.getAttribute("data-cols"))
        const top1 = toolbar ? toolbar.getBoundingClientRect().top : 0
        return { frames, cols, tracks, pressed, moved: Math.round(top1 - top0), cards: row.length }
      }, { kind, want })
      const worst = sample.frames.reduce((a, f) => ({ low: Math.min(a.low, f.low), hidden: Math.max(a.hidden, f.hidden), blank: Math.max(a.blank, f.blank), reloaded: a.reloaded + f.reloaded }), { low: 1, hidden: 0, blank: 0, reloaded: 0 })
      const expect = Math.min(want, sample.cards)
      const line = `${kind} ${want} columns: ${sample.tracks} tracks, ${sample.cols} of ${sample.cards} cards in the first row, ${sample.frames.length} frames, lowest card opacity ${worst.low.toFixed(2)}, hidden ${worst.hidden}, blank pictures ${worst.blank}, pictures loaded again ${worst.reloaded}, toolbar moved ${sample.moved}px, pressed [${sample.pressed}]`
      lines.push(line)
      console.log(line)
      if (sample.tracks !== want || sample.cols !== expect) offenders.push(`columns  ${kind} asked ${want}, drew ${sample.tracks} tracks, ${sample.cols} in a row`)
      if (worst.low < 0.35 || worst.hidden || worst.blank) offenders.push(`flash    ${kind} ${want}: opacity ${worst.low.toFixed(2)}, hidden ${worst.hidden}, blank ${worst.blank}`)
      if (worst.reloaded) offenders.push(`reload   ${kind} ${want}: ${worst.reloaded} pictures loaded again`)
      if (Math.abs(sample.moved) > 4) offenders.push(`jump     ${kind} ${want}: toolbar moved ${sample.moved}px`)
      if (sample.pressed.length !== 1 || sample.pressed[0] !== want) offenders.push(`pressed  ${kind} ${want}: [${sample.pressed}]`)
      if (OUT) await page.screenshot({ path: path.join(OUT, `cols-${kind}-${want}.png`) })
    }
    if (errors.length) offenders.push(`error    ${kind}: ${errors.slice(0, 3).join(" | ")}`)
    await page.close()
  }
} finally {
  await browser.close()
  site.close()
}
console.log(`\n${offenders.length} offender${offenders.length === 1 ? "" : "s"}`)
for (const o of offenders) console.log(`  ${o}`)
process.exit(offenders.length ? 1 : 0)
