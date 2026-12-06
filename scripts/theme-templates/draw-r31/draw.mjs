// Round 31: draws the logos, marks and product covers of Take One and Plainwork in Chromium.
// Run from the repository root: node scripts/theme-templates/draw-r31/draw.mjs
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { resolve } from "node:path"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const sharp = require("sharp")
const here = resolve("scripts/theme-templates/draw-r31")
const assets = (t) => resolve(`theme-packages/materia/templates/${t}/assets`)
const products = (t) => resolve(`scripts/theme-templates/products/${t}`)
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
for (const t of ["takeone", "plainwork"]) {
  await p.goto(pathToFileURL(`${here}/${t}-logo.html`).href, { waitUntil: "networkidle" })
  await p.evaluate(() => document.fonts.ready)
  await sharp(await p.locator("#l").screenshot({ omitBackground: true })).webp({ quality: 92 }).toFile(`${assets(t)}/${t}-logo.webp`)
  await sharp(await p.locator("#m").screenshot({ omitBackground: true })).webp({ quality: 92 }).toFile(`${assets(t)}/${t}-mark.webp`)
}
const cards = [
  ["takeone", "takeone-cohort", { tone: "yellow", bg: "takeone-hero.webp", pos: "50% 30%", k: "Six week live cohort", h: "Take<br>One", p: "Plan, film, edit and publish six YouTube videos, one a week." }],
  ["takeone", "takeone-cohort-weeks", { tone: "black", k: "Week by week", h: "Six<br>videos", p: "One video published every Friday.", list: "01:Pick a topic and a title|02:Film with what you own|03:Cut it down|04:Thumbnails and titles|05:Sound, light and b-roll|06:A plan for the next ten" }],
  ["takeone", "takeone-cohort-calls", { tone: "white", bg: "takeone-idris-sit.webp", pos: "50% 20%", k: "Cohort seat and two calls", h: "Seat and<br>two calls", p: "The six weeks, plus two calls with Idris on your channel alone." }],
  ["takeone", "takeone-thumbnail-kit", { tone: "white", bg: "takeone-idris-shelf.webp", pos: "50% 25%", k: "Templates and a guide", h: "Title and<br>thumb<br>kit", p: "24 thumbnail layouts and 60 title patterns." }],
  ["takeone", "takeone-channel-review", { tone: "black", bg: "takeone-idris-studio.webp", pos: "50% 20%", k: "One to one, recorded", h: "Channel<br>review", p: "Twenty minutes of notes on your channel and your next three videos." }],
  ["takeone", "takeone-planner", { tone: "yellow", bg: "takeone-lesson-plan.webp", k: "Printable PDF", h: "One page<br>video<br>plan", p: "The planner from week one: hook, three beats, ending." }],
  ["plainwork", "plainwork-course", { tone: "sage", bg: "plainwork-hero.webp", pos: "50% 20%", k: "Self paced course", h: "Plainwork", p: "Seven modules on finding, pricing and keeping freelance clients." }],
  ["plainwork", "plainwork-course-syllabus", { tone: "deep", k: "Seven modules, 38 lessons", h: "The<br>syllabus", p: "About six hours of video, with a worksheet for each module.", doc: "Plainwork|1 What you sell:5 lessons|2 Who you sell it to:5 lessons|3 A portfolio that answers:6 lessons|4 Pricing:6 lessons|5 Finding work:6 lessons|6 Proposals and contracts:5 lessons|7 Keeping clients:5 lessons" }],
  ["plainwork", "plainwork-templates", { tone: "paper", k: "Nine documents", h: "Proposal and contract templates", p: "Proposals, a contract, a scope change note and invoices.", doc: "Proposal|Project:Brand identity|Scope:Three rounds|Timeline:Five weeks|Fee:Fixed|Deposit:Half up front" }],
  ["plainwork", "plainwork-rate", { tone: "brick", bg: "plainwork-coffee.webp", pos: "50% 30%", k: "Spreadsheet and PDF", h: "The rate worksheet", p: "Work out a day rate from what your year needs to cover." }],
  ["plainwork", "plainwork-review", { tone: "sage", bg: "plainwork-portfolio.webp", pos: "50% 70%", k: "One to one, written", h: "Portfolio review", p: "Naomi's notes on your portfolio and one proposal, within a week." }],
]
const c = await b.newPage({ viewport: { width: 1600, height: 1200 } })
for (const [t, name, o] of cards) {
  const q = new URLSearchParams({ ...o, ...(o.bg ? { bg: pathToFileURL(`${assets(t)}/${o.bg}`).href } : {}) })
  await c.goto(`${pathToFileURL(`${here}/${t === "takeone" ? "takeone" : "plainwork"}-card.html`).href}?${q}`, { waitUntil: "networkidle" })
  await c.evaluate(() => document.fonts.ready)
  await sharp(await c.screenshot()).webp({ quality: 82 }).toFile(`${products(t)}/${name}.webp`)
  console.log(name)
}
await b.close()
