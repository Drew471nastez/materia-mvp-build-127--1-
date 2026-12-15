// Round 92: draws Anh Vo's and Covers & Costs' logos, marks and product covers in Chromium.
// Run from the repository root: node scripts/theme-templates/draw-r92/draw.mjs
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
const require = createRequire(import.meta.url)
const puppeteer = require("puppeteer-core")
const sharp = require("sharp")
const here = resolve("scripts/theme-templates/draw-r92")
const assets = (t) => resolve(`theme-packages/materia/templates/${t}/assets`)
const products = (t) => resolve(`scripts/theme-templates/products/${t}`)
const html = readFileSync(join(here, "pieces.html"), "utf8").replace("BG_LAMP", pathToFileURL(`${assets("vslhigh")}/vslhigh-lamp.webp`).href)
const page = join(mkdtempSync(join(tmpdir(), "draw-r92-")), "pieces.html")
writeFileSync(page, html)
const b = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", args: ["--no-sandbox", "--allow-file-access-from-files"] })
const p = await b.newPage()
await p.setViewport({ width: 1700, height: 1400, deviceScaleFactor: 1 })
await p.goto(pathToFileURL(page).href, { waitUntil: "networkidle0" })
await p.evaluate(() => document.fonts.ready)
const shot = async (id, opts = {}) => (await p.$(`#${id}`)).screenshot({ omitBackground: true, ...opts })
for (const [id, dir] of [["linkbio-logo", assets("linkbio")], ["linkbio-mark", assets("linkbio")], ["vslhigh-logo", assets("vslhigh")], ["vslhigh-mark", assets("vslhigh")]]) {
  await sharp(await shot(id)).webp({ quality: 92 }).toFile(`${dir}/${id}.webp`)
}
await sharp(await shot("vslhigh-costing")).resize(1200).webp({ quality: 84 }).toFile(`${assets("vslhigh")}/vslhigh-costing.webp`)
for (const id of ["vslhigh-rebuild", "vslhigh-audit", "vslhigh-workbook"]) {
  await sharp(await shot(id)).webp({ quality: 82 }).toFile(`${products("vslhigh")}/${id}.webp`)
}
await sharp(await shot("vslhigh-costing")).resize(1000, 1250, { fit: "contain", background: "#f4f0e8" }).webp({ quality: 82 }).toFile(`${products("vslhigh")}/vslhigh-costing-sheet.webp`)
await b.close()
console.log("drawn")
