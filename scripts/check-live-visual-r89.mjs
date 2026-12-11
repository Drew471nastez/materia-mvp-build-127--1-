/**
 * ===========================================================================
 *  ROUND 89: THE LIVE BUYER AND VISITOR PAGES, READ BY THEIR GLYPHS
 * ===========================================================================
 * Read only: loads public pages of a running Storelib (the live site by
 * default) at 320, 375, 390, 768 and 1280 in the light, and 390 and 1280
 * with the system set to dark, and reads each with
 * scripts/visual-measure-r89.mjs (sideways scroll, text past the screen,
 * text cut with no ellipsis, WCAG contrast where a flat colour is behind)
 * and scripts/sweep-measure.mjs's COVERED (controls under a fixed bottom
 * bar). It prints what it found; a finding becomes a bug only once a local
 * probe reproduces it on this checkout.
 *
 *   PAGES=/explore,/noah-marceca WIDTHS=320 node scripts/check-live-visual-r89.mjs
 */
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { ANSWER_COOKIES, COVERED } from "./sweep-measure.mjs"
import { visualMeasure } from "./visual-measure-r89.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const BASE = (process.env.BASE ?? "https://storelib.com").replace(/\/$/, "")
const SHOTS = process.env.SHOTS || join(mkdtempSync(join(tmpdir(), "storelib-live-r89-")), "shots")
mkdirSync(SHOTS, { recursive: true })
const PAGES = (process.env.PAGES ?? "/explore,/explore/search?q=guide,/noah-marceca,/andrewrullz,/tired-mom-co,/tired-mom-co/my-friendship-skills-workbook-30-pages-ages-6-10-print-or-type,/secret-library/higgsfield-ads-for-profit-the-system-to-turn-clicks-into-customers,/community/").split(",")
const LIGHT = (process.env.WIDTHS ?? "320,375,390,768,1280").split(",").map(Number)
const DARK = (process.env.DARK_WIDTHS ?? "390,1280").split(",").filter(Boolean).map(Number)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function proxyFlags() {
  const flags = []
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy
  if (!proxy || !/^https:/.test(BASE)) return flags
  flags.push(`--proxy-server=${proxy}`)
  const spki = []
  for (const ca of ["/root/.ccr/agent-proxy-ca.crt", "/root/.ccr/ca-bundle.crt"]) {
    if (!existsSync(ca)) continue
    try {
      const pem = execFileSync("openssl", ["x509", "-in", ca, "-pubkey", "-noout"], { encoding: "buffer" })
      spki.push(createHash("sha256").update(execFileSync("openssl", ["pkey", "-pubin", "-outform", "der"], { input: pem })).digest("base64"))
    } catch { /* next */ }
  }
  if (spki.length) flags.push(`--ignore-certificate-errors-spki-list=${spki.join(",")}`)
  return flags
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", ...proxyFlags()] })
const vpFor = (w) => (w < 768 ? { width: w, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { width: w, height: 900, deviceScaleFactor: 1 })
const runs = [...LIGHT.map((w) => [w, "light"]), ...DARK.map((w) => [w, "dark"])]
let findings = 0
for (const path of PAGES) {
  for (const [w, scheme] of runs) {
    const page = await browser.newPage()
    await page.setViewport(vpFor(w))
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }])
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)))
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle2", timeout: 60000 }).catch((e) => errors.push(`load: ${e.message}`))
    await sleep(1200)
    if (await page.evaluate(ANSWER_COOKIES).catch(() => false)) await sleep(500)
    const m = await page.evaluate(visualMeasure).catch((e) => ({ error: e.message }))
    await page.screenshot({ path: join(SHOTS, `${path.replace(/\W+/g, "-")}-${w}-${scheme}.png`), fullPage: true }).catch(() => {})
    const covered = await page.evaluate(COVERED).catch(() => [])
    const issues = []
    if (m.error) issues.push(`measure failed: ${m.error}`)
    if (m.sideways > 0) issues.push(`sideways ${m.sideways}px`)
    if (m.offscreen?.length) issues.push(`offscreen: ${JSON.stringify(m.offscreen.slice(0, 4))}`)
    if (m.cut?.length) issues.push(`cut: ${JSON.stringify(m.cut.slice(0, 4))}`)
    if (m.contrast?.length) issues.push(`contrast: ${JSON.stringify(m.contrast.slice(0, 4))}`)
    if (covered.length) issues.push(`under a bottom bar: ${covered.join("; ")}`)
    if (errors.length) issues.push(`errors: ${errors.slice(0, 2).join(" | ")}`)
    if (issues.length) {
      findings++
      console.log(`\n${path} @${w} ${scheme}\n  - ${issues.join("\n  - ")}`)
    } else console.log(`${path} @${w} ${scheme}: clean`)
    await page.close()
  }
}
await browser.close()
console.log(`\n${findings} page and width pairs with something to look at. Shots: ${SHOTS}`)
