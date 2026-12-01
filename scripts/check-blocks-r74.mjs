#!/usr/bin/env node
/**
 * ===========================================================================
 *  EVERY BLOCK, ADDED AS ADD BLOCK ADDS IT, DRAWN AND MEASURED (round 74)
 * ===========================================================================
 *   node scripts/check-blocks-r74.mjs [--template clothing] [--sections a,b]
 *        [--all] [--alone] [--canvas] [--out DIR] [--shots]
 *
 * The owner added blocks to Main product and the page came apart: a size
 * guide's ruler drawn 100px, a rating with a focus ring, a bag icon and a
 * chevron hundreds of pixels wide, the buy row out of its grid, a sticky
 * Add to cart bar drawn in the page. So for each section that takes blocks
 * (scripts/check-blocks-r74-sites.ts puts it where the store's pages have
 * it, or alone on home), every block type its schema offers is added with
 * the defaults the editor's Add block gives it, all together, and with
 * --alone one at a time, and the page is measured in Chromium at 1440 and
 * 390:
 *
 *   icon      an <svg> drawn from a small viewBox (an icon's, 64 or under)
 *             whose box is past 64px and past 1.5 times its drawing, or an
 *             icon picture past 96px
 *   wide      a picture or an svg wider than the section
 *   overflow  an element past the window's sides that nothing clips
 *   tall      a block taller than 1600px (at 1440) or 2400px (at 390) that
 *             is not mostly its picture
 *   sticky    a sticky Add to cart bar drawn in the page's flow
 *   overlap   two blocks drawn over each other (not a positioned one, nor
 *             a background the others sit on)
 *   outline   a ring of 2px or more on something nobody has focused, or
 *             focus put on something at load outside a pop-up
 *   unstyled  a block whose classes no stylesheet on the page names
 *   asset     a stylesheet or script the page asked for that did not load,
 *             or a linked stylesheet no copy of applies
 *   error     a script error, or the section not drawn
 *
 * --canvas draws the page as the builder's canvas does and adds the blocks
 * the way the editor does: the section first drawn with its preset (and
 * again with no blocks), then drawn again with them and swapped in by the
 * canvas bridge, so a block's stylesheet and script have to arrive with
 * the swap. Each block's box is compared with the same section opened with
 * its blocks from the start:
 *
 *   differs   a block more than 24px (and 10%) wider or taller added live
 *             than drawn with the page
 *
 * --native sweeps Storelib's own templates (lib/storelib-ai/templates) the
 * same way, as their pages are drawn. BEFORE=1 runs with the canvas bridge
 * and Materia's layout as round 73 left them, for the before numbers.
 *
 * Prints one line per offender and the count; exits 1 when there are any.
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
const canvas = args.includes("--canvas")
const native = args.includes("--native")
const root = process.cwd()
fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const bundle = path.join(root, ".wb-probe", `blocks-r74-${process.pid}.mjs`)
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "scripts/check-blocks-r74-sites.ts"), "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${bundle}`], { cwd: root })
const { startSweep, nativePages } = await import(bundle)
fs.rmSync(bundle, { force: true })
if (OUT) fs.mkdirSync(OUT, { recursive: true })

const PRIORITY = ["main-product", "featured-product", "main-product-tb", "featured-product2", "product-info-box", "product-information-tab", "theme-header", "theme-footer", "main-collection-product", "main-collection-heading", "main-cart-items", "heroproduct1", "hero-product2", "hero-product3", "hero-product4", "cart-drawer-live"]
const site = native ? null : await startSweep(template, { canvas })
const withBlocks = native ? [] : site.types.filter((t) => site.blockTypesOf(t).length)
const sections = native ? [] : value("--sections", null)?.split(",") ?? (args.includes("--all") ? withBlocks : PRIORITY.filter((t) => withBlocks.includes(t)))
const WIDTHS = (value("--widths", "1440,390")).split(",").map(Number)

const browser = await chromium.launch()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const STILL = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}.scroll-trigger,[data-aos],motion-element,[data-motion],.reveal,.animate{opacity:1!important;transform:none!important;visibility:visible!important}"

import { measure } from "./check-blocks-measure.mjs"
const results = []
async function open(width, url, sid, label, swapTo, html) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
  const errors = []
  const failedAssets = []
  page.on("pageerror", (e) => errors.push(String(e.message || e).split("\n")[0].slice(0, 160)))
  page.on("response", (r) => { const u = r.url(); if (r.status() >= 400 && /\.(css|js)(\?|$)/.test(u)) failedAssets.push(`${r.status()} ${u.split("/").pop().slice(0, 80)}`) })
  page.on("requestfailed", (r) => { const u = r.url(); if (/\.(css|js)(\?|$)/.test(u)) failedAssets.push(`failed ${u.split("/").pop().slice(0, 80)}`) })
  if (html) {
    /* Storelib's own templates: the page as drawn, its sample pictures answered with a plain one. */
    await page.route(/media\.example\.test/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#56606a"/></svg>' }))
    await page.setContent(html, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => errors.push(`load: ${String(e).slice(0, 100)}`))
  } else await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => errors.push(`load: ${String(e).slice(0, 100)}`))
  if (swapTo) {
    /* The editor adds the blocks: the section drawn again, sent to the canvas bridge, swapped in. */
    const r = await page.evaluate(async ([sid, html]) => {
      const doc = new DOMParser().parseFromString(html, "text/html")
      const fresh = doc.getElementById(`shopify-section-${sid}`)
      const before = document.getElementById(`shopify-section-${sid}`)
      if (!fresh || !before) return { ok: false }
      window.postMessage({ storelib: 1, type: "section", id: sid, html: fresh.outerHTML }, "*")
      for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 100)); if (document.getElementById(`shopify-section-${sid}`) !== before) break }
      return { ok: true, swapped: document.getElementById(`shopify-section-${sid}`) !== before }
    }, [sid, swapTo])
    if (!r.swapped) errors.push("canvas: the section was not swapped")
    await page.waitForLoadState("networkidle").catch(() => {})
    await sleep(800)
  }
  await page.addStyleTag({ content: STILL }).catch(() => {})
  await sleep(400)
  const m = await page.evaluate(measure, sid).catch((e) => ({ missing: true, err: String(e).slice(0, 200) }))
  if (m.missing) errors.push(`section not drawn ${m.err ?? ""}`)
  const offenders = [...(m.offenders ?? []), ...errors.map((e) => ({ kind: "error", at: "-", size: e })), ...[...new Set(failedAssets)].map((a) => ({ kind: "asset", at: "-", size: a }))]
  return { page, m: { ...m, offenders } }
}

let total = 0
const seen = new Set()
const report = (section, mode, width, offenders) => {
  for (const o of offenders) {
    const key = `${section} ${mode.startsWith("alone") ? "alone" : mode} ${width} ${o.kind} ${o.at}`
    if (seen.has(key)) continue
    seen.add(key)
    total++
    results.push({ section, mode, width, ...o })
    console.log(`  ${section.padEnd(24)} ${mode.padEnd(9)} ${String(width).padEnd(5)} ${o.kind.padEnd(9)} ${o.at.padEnd(52)} ${o.size}`)
  }
}

for (const type of sections) {
  const types = site.blockTypesOf(type)
  /* [mode, blocks, canvas: what the section had before the blocks were added (null: its preset's)] */
  const cases = canvas ? [["together", types, null], ["together", types, []]] : [["together", types]]
  if (args.includes("--alone")) for (const t of types) cases.push(["alone", [t], null])
  for (const [mode, list, from] of cases) {
    const section = site.sectionWithBlocks(type, list)
    let url = site.base + site.place(section)
    const sid = section.id
    let swapTo = null
    if (canvas) {
      /* The page as it was before the blocks were added, then the section with them, drawn by the engine and swapped in by the bridge. */
      swapTo = await (await fetch(url)).text()
      url = site.base + site.place(site.sectionWithBlocks(type, from))
    }
    for (const width of WIDTHS) {
      /* Canvas: the same section opened with its blocks from the start, to compare each block's box with the one added live. */
      let fresh = null
      if (canvas) {
        site.place(site.sectionWithBlocks(type, list))
        const f = await open(width, url.replace(/[?#].*$/, ""), sid, "fresh", null)
        fresh = f.m.boxes ?? {}
        await f.page.close()
        site.place(site.sectionWithBlocks(type, from))
      }
      const { page, m } = await open(width, url, sid, `${type} ${mode}`, swapTo)
      if (fresh) for (const [id, [w, h]] of Object.entries(m.boxes ?? {})) {
        const f = fresh[id]
        if (!f) continue
        const dw = Math.abs(w - f[0]), dh = Math.abs(h - f[1])
        if ((dw > 24 && dw > 0.1 * f[0]) || (dh > 24 && dh > 0.1 * f[1])) m.offenders.push({ kind: "differs", at: `${id.replace(/^r74_/, "").replace(/_\d+$/, "")} -`, size: `added live ${w}x${h}, drawn with the page ${f[0]}x${f[1]}` })
      }
      const label = mode === "alone" ? `alone:${list[0]}` : canvas ? `add:${from ? "empty" : "preset"}` : mode
      report(type, label.slice(0, 40), width, m.offenders.map((o) => (mode === "alone" && o.at.startsWith("-") ? { ...o, at: `${list[0]} ${o.at.slice(2)}` } : o)))
      if (OUT && mode === "together" && args.includes("--shots")) await page.screenshot({ path: path.join(OUT, `${template}-${type}-${width}${canvas ? `-canvas-${from ? "empty" : "preset"}` : ""}.png`), fullPage: true }).catch(() => {})
      await page.close()
    }
    if (canvas) site.reset()
  }
}
if (native) {
  const list = nativePages(value("--templates", null)?.split(","))
  for (const n of list) for (const width of WIDTHS) {
    const { page, m } = await open(width, null, n.sid, n.type, null, n.html)
    report(`${n.template}/${n.type.replace(/^ai_[a-z0-9]+_/, "")}`, n.mode, width, m.offenders)
    await page.close()
  }
  sections.push(...list.map((n) => n.type))
}
await browser.close()
site?.close()
if (OUT) fs.writeFileSync(path.join(OUT, `offenders-${native ? "storelib" : template}${canvas ? "-canvas" : ""}.json`), JSON.stringify(results, null, 1))
const by = {}
for (const r of results) by[r.kind] = (by[r.kind] ?? 0) + 1
console.log(`\n${native ? "Storelib templates" : template}${canvas ? " (canvas)" : ""}: ${sections.length} sections, ${total} offenders ${JSON.stringify(by)}`)
process.exit(total ? 1 : 0)
