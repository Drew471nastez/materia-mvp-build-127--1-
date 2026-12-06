/**
 * Wave 20: a small renderer for the drawings of three templates (vslhigh,
 * plainwork, linkbio). Each drawing is an HTML page set in Google Fonts,
 * photographed in Chromium at its own size and saved as WebP.
 *
 *   node scripts/theme-templates/draw-w20/draw.mjs [vslhigh|plainwork|linkbio ...]
 */
import { createRequire } from "node:module"
import sharp from "sharp"

const require = createRequire(import.meta.url)
let chromium
for (const p of ["playwright", "playwright-core", "/opt/node-tools/node_modules/playwright-core", "/opt/node22/lib/node_modules/playwright"]) {
  try { ({ chromium } = require(p)); break } catch {}
}

let browser
export async function render(html, { width, height, out, quality = 88, scale = 1, fonts = [], transparent = false }) {
  browser ??= await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] })
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  await page.setContent(html, { waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)
  for (const f of fonts) if (!(await page.evaluate((f) => document.fonts.check(f), f))) throw new Error(`${f} did not load for ${out}`)
  await page.waitForTimeout(150)
  const png = await page.screenshot({ type: "png", omitBackground: transparent })
  await page.close()
  let img = sharp(png)
  if (scale !== 1) img = img.resize(width, height)
  await img.webp({ quality }).toFile(out)
  const m = await sharp(out).metadata()
  console.log(`${out}  ${m.width}x${m.height}`)
}
export async function done() { await browser?.close() }

/** One page around a body, with the fonts it uses. */
export function doc(families, css, body) {
  const q = families.map((f) => `family=${f}`).join("&")
  return `<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?${q}&display=block" rel="stylesheet"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;-webkit-font-smoothing:antialiased}${css}</style></head><body>${body}</body></html>`
}
