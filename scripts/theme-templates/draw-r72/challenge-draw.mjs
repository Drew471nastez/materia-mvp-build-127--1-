// Round 72: draws the challenge template's logo, mark and product cards from challenge-logo.html and challenge-card.html
// in Chromium. Run from the repository root: node scripts/theme-templates/draw-r72/challenge-draw.mjs
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { resolve } from "node:path"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const sharp = require("sharp")
const here = resolve("scripts/theme-templates/draw-r72")
const assets = resolve("theme-packages/materia/templates/challenge/assets")
const products = resolve("scripts/theme-templates/products/challenge")
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
await p.goto(pathToFileURL(`${here}/challenge-logo.html`).href, { waitUntil: "networkidle" })
await p.evaluate(() => document.fonts.ready)
await sharp(await p.locator("#l").screenshot({ omitBackground: true })).webp({ quality: 92 }).toFile(`${assets}/challenge-logo.webp`)
await sharp(await p.locator("#m").screenshot({ omitBackground: true })).webp({ quality: 92 }).toFile(`${assets}/challenge-mark.webp`)
const cards = [
  ["challenge-hold-the-line", "challenge-hero.webp", "Five days of Stoic practice", "Hold the Line", "Five lessons, one exercise a day, fifteen minutes each."],
  ["challenge-evening-review", "challenge-desk.webp", "Printable and PDF", "The Evening Review Journal", "Seneca's three questions, one page for every night of the year."],
  ["challenge-stoic-year", "challenge-temple.webp", "Fifty two weeks", "The Stoic Year", "A reading and an exercise for every week after the course."],
]
const c = await b.newPage({ viewport: { width: 1200, height: 900 } })
for (const [name, bg, k, h, para] of cards) {
  const q = new URLSearchParams({ bg: pathToFileURL(`${assets}/${bg}`).href, k, h, p: para })
  await c.goto(`${pathToFileURL(`${here}/challenge-card.html`).href}?${q}`, { waitUntil: "networkidle" })
  await c.evaluate(() => document.fonts.ready)
  await sharp(await c.screenshot()).webp({ quality: 84 }).toFile(`${products}/${name}.webp`)
  console.log(name)
}
await b.close()
