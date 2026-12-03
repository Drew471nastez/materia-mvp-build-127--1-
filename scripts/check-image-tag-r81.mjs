/**
 * ===========================================================================
 *  ROUND 81: THE FILE A BROWSER TAKES FOR AN image_tag, BEFORE AND AFTER
 * ===========================================================================
 *   WAS_DIR=<a checkout of the commit before> ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-image-tag-r81.mjs
 *
 * Materia's own image_tag calls that name no widths, drawn by each
 * checkout's engine (lib/storelib-theme/compat/filters.ts) and laid out in
 * Chromium at the size the theme draws them: a phone (390 wide, three
 * times), a laptop (1440, once) and a desktop (1440, twice). For each, the
 * file the browser took ("took") against the pixels it fills ("needs", the
 * drawn width times the density). WAS taking more than twice what it needs
 * is the waste; NOW taking less than it needs (and less than WAS took)
 * would be a blurrier picture, and is counted as "softer".
 */
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import puppeteer from "puppeteer-core"

const WAS_DIR = process.env.WAS_DIR
if (!WAS_DIR) throw new Error("WAS_DIR: a checkout of the commit to compare against")
const load = async (dir) => (await import(pathToFileURL(join(dir, "lib/storelib-theme/compat/filters.ts")).href)).compatFilter
const ENGINES = { was: await load(WAS_DIR), now: await load(process.cwd()) }
const picture = { src: "https://storelib.com/media/p/photo.jpg", width: 2400, height: 2400, alt: "" }
/* [where, image_url width, image_tag kwargs, drawn CSS width on a phone, on a desktop] */
const CALLS = [
  ["categories-menu-mobile (phone menu)", 160, { loading: "lazy", alt: "", width: 48, height: 48 }, 48, 48],
  ["cart-page-block icon", 96, { alt: "", loading: "lazy", width: 48, height: 48 }, 48, 48],
  ["review-card-block avatar", 160, { loading: "lazy", alt: "", width: 64, height: 64, sizes: "64px" }, 64, 64],
  ["vsl-reviews avatar", 120, { loading: "lazy", alt: "" }, 48, 48],
  ["pib-pro gift", 200, { loading: "lazy", alt: "", width: 100, height: 100 }, 100, 100],
  ["product-shop-the-look thumb", 320, { loading: "lazy", alt: "", widths: "120, 240, 320" }, 80, 80],
  ["horizontal-menu phone logo", 400, { loading: "eager", alt: "" }, 140, 140],
  ["vsl-footer logo", 480, { alt: "", loading: "lazy" }, 160, 200],
  ["password launch logo", 600, { alt: "" }, 240, 300],
  ["pib-pro ingredient", 900, { loading: "lazy", alt: "", sizes: "(min-width: 990px) 280px, 45vw" }, 175, 280],
  ["image-with-text-steps placeholder", 1200, { alt: "", loading: "lazy", sizes: "(max-width: 767px) 100vw, 50vw" }, 390, 720],
  ["a hero with no widths", 1600, { loading: "eager", alt: "" }, 390, 1440],
  ["password launch background", 2200, { loading: "eager", alt: "" }, 390, 1440],
]
const DEVICES = [["phone", 390, 3], ["laptop", 1440, 1], ["desktop", 1440, 2]]
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox"] })
const rows = []
let softer = 0, wasteWas = 0, wasteNow = 0
for (const [name, vw, dpr] of DEVICES) {
  const page = await browser.newPage()
  await page.setViewport({ width: vw, height: 900, deviceScaleFactor: dpr, isMobile: name === "phone" })
  /* Every file answers with nothing: only the choice is read, from currentSrc. */
  await page.setRequestInterception(true)
  page.on("request", (r) => r.url().startsWith("http://x/") && !/\/page$/.test(r.url()) ? r.respond({ status: 204 }) : r.continue())
  const tags = CALLS.map(([, w, kw, phone, desk]) => {
    const out = {}
    for (const V of ["was", "now"]) {
      const f = ENGINES[V], ctx = { registers: {} }
      const u = f("image_url")(picture, [], { width: w }, ctx)
      out[V] = String(f("image_tag")(u, [], { ...kw, loading: "eager" }, ctx)).replace(/^<img /, `<img style="display:block;width:${name === "phone" ? phone : desk}px;height:auto" `)
    }
    return out
  })
  await page.goto("about:blank")
  await page.setContent(`<!doctype html><meta name=viewport content="width=device-width"><base href="http://x/">${tags.map((t) => t.was + t.now).join("")}`)
  await new Promise((r) => setTimeout(r, 300))
  const chosen = await page.evaluate(() => [...document.images].map((i) => Number(new URL(i.currentSrc, location.href).searchParams.get("w")) || 0))
  CALLS.forEach(([call, , , phone, desk], i) => {
    const needs = (name === "phone" ? phone : desk) * dpr
    const was = chosen[2 * i], now = chosen[2 * i + 1]
    if (now < needs && now < was) softer++
    if (was > 2 * needs) wasteWas++
    if (now > 2 * needs) wasteNow++
    rows.push(`${name.padEnd(8)} ${call.padEnd(36)} needs ${String(needs).padStart(5)}  took was ${String(was).padStart(5)} now ${String(now).padStart(5)}${now !== was ? "  *" : ""}`)
  })
  await page.close()
}
await browser.close()
console.log(rows.join("\n"))
console.log(`\nmore than twice the pixels needed: was ${wasteWas}, now ${wasteNow} of ${rows.length}; softer than needed and than before: ${softer}`)
