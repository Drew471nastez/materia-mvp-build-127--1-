/**
 * Round 73: Say It Plainly's book as one paperback, drawn by the theme itself.
 *
 *   node scripts/theme-templates/draw-r73/draw-authorbook.mjs
 *
 * The hero no longer shows a rendered photograph of a paperback beside an
 * e-reader. It shows the flat cover, and Hero Product 2's "3D book" style
 * (base/assets/hero-product-two.css) stands it up as a book with a spine, a
 * page block and a shadow, so a creator who uploads their own cover gets the
 * same book. This script writes the two pictures that feed it:
 *
 *   theme-packages/materia/templates/authorbook/assets/authorbook-cover.webp
 *     the flat cover (draw-r70/authorbook-cover.html), 1000 wide
 *   scripts/theme-templates/products/authorbook/authorbook-ebook.webp
 *     the ebook's product picture: the same CSS book on paper, 900 by 1125
 *
 * Fonts: Fraunces and Schibsted Grotesk (SIL Open Font License), loaded by the
 * cover page from Google Fonts while drawing; the pictures carry no font.
 */
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const require = createRequire(import.meta.url)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..")
const ASSETS = join(ROOT, "theme-packages", "materia", "templates", "authorbook", "assets")
const PRODUCTS = join(ROOT, "scripts", "theme-templates", "products", "authorbook")
let chromium
try { ({ chromium } = require("playwright")) } catch { ({ chromium } = require("/opt/node22/lib/node_modules/playwright")) }

const browser = await chromium.launch()

/* the flat cover */
const coverPage = await browser.newPage({ viewport: { width: 1400, height: 2160 } })
await coverPage.setContent(readFileSync(join(ROOT, "scripts", "theme-templates", "draw-r70", "authorbook-cover.html"), "utf8"), { waitUntil: "networkidle" })
await coverPage.evaluate(() => document.fonts.ready)
if (!(await coverPage.evaluate(() => document.fonts.check("600 40px Fraunces")))) throw new Error("Fraunces did not load")
const cover = await coverPage.screenshot()
await coverPage.close()
await sharp(cover).resize(1000).webp({ quality: 90 }).toFile(join(ASSETS, "authorbook-cover.webp"))

/* the product picture: the theme's own book on paper */
const css = readFileSync(join(ROOT, "theme-packages", "materia", "base", "assets", "hero-product-two.css"), "utf8")
const coverUrl = `data:image/png;base64,${(await sharp(cover).resize(1000).png().toBuffer()).toString("base64")}`
const product = await browser.newPage({ viewport: { width: 900, height: 1125 }, deviceScaleFactor: 1 })
await product.setContent(`<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&family=Schibsted+Grotesk:wght@600&display=swap" rel="stylesheet">
<style>html,body{margin:0}body{width:900px;height:1125px;overflow:hidden;background:radial-gradient(120% 90% at 50% 30%,#f2eee6,#e2dccf)}
.hp2{--heading-font:'Fraunces',serif;--body-font:'Schibsted Grotesk',sans-serif;--hp2-spine:#ece6da}
.hp2{--hp2-height-m:1000px;--hp2-height-d:1000px;--hp2-floor-light:0}.hp2__media{width:900px;margin-top:40px}
${css}</style></head><body><div class="hp2"><div class="hp2__media" data-hp2-book><div class="hp2__book"><div class="hp2__book-body"><picture><img src="${coverUrl}" alt=""></picture><span class="hp2__book-light"></span><span class="hp2__book-spine"><span class="hp2__book-title">Say it plainly.</span><span class="hp2__book-author">Hanna Reyes</span></span><span class="hp2__book-top"></span><span class="hp2__book-floor"></span></div></div></div></div></body></html>`, { waitUntil: "networkidle" })
await product.evaluate(() => document.fonts.ready)
await product.waitForTimeout(200)
await sharp(await product.screenshot()).webp({ quality: 88 }).toFile(join(PRODUCTS, "authorbook-ebook.webp"))

await browser.close()
for (const f of [join(ASSETS, "authorbook-cover.webp"), join(PRODUCTS, "authorbook-ebook.webp")]) {
  const m = await sharp(f).metadata()
  console.log(f.replace(ROOT + "/", ""), m.width, m.height)
}
