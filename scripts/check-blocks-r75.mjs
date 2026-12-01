#!/usr/bin/env node
/**
 * ===========================================================================
 *  EVERY BLOCK ADDED AND EVERY SETTING CHANGED, LIVE IN THE CANVAS (round 75)
 * ===========================================================================
 *   node scripts/check-blocks-r75.mjs [--template merch | --templates all]
 *        [--sections a,b | --all] [--widths 1440,390] [--no-live]
 *        [--no-canvas] [--no-settings] [--native] [--out DIR]
 *   BEFORE=installed | BEFORE=r74   the before numbers (below)
 *
 * The owner, after round 74, on a Materia product page in the editor: a
 * chevron 500px wide, a seal icon 450px wide, the variant select and Add to
 * cart out of their row. "The blocks new that I add or settings or whatever
 * things are bugging, fully fix ... across all themes."
 *
 * Round 74's sweep (check-blocks-r74.mjs) added all of a section's blocks in
 * one swap, with stylesheets a browser keeps for a year. The editor does
 * neither: it adds one block at a time, changes settings one at a time, each
 * drawn again and changed in place (the bridge's restyle and morph) or
 * swapped, and the draft's stylesheets are answered must-revalidate, so
 * every copy of a stylesheet is a request of its own and can be caught
 * while loading. That is what this sweep does, for each section that takes
 * blocks (every section with --all), in Chromium at each width at once:
 *
 *   canvas   the page drawn as the canvas draws it with the section and no
 *            blocks; each block type its schema offers added in turn, with
 *            Add block's defaults, sent to the bridge as the editor sends it
 *            (the new drawing and the one before it); then each of the
 *            section's select, radio and checkbox settings set to each of
 *            its values in turn and back. Measured after every step; and
 *            after the blocks, and again after the settings, each block's
 *            box against the same section opened fresh (differs).
 *   live     each block type alone in the section, on the website's page.
 *
 * Kinds as check-blocks-r74.mjs (scripts/check-blocks-measure.mjs): icon,
 * wide, overflow, tall, sticky, overlap, outline, unstyled, asset, error,
 * differs. A step whose stylesheet never applied shows as asset and, where
 * it sized an icon, as icon.
 *
 * --templates all sweeps every Materia template (theme-packages/materia/
 * templates, each imported as a store imports a theme); the sections are the
 * same files in each, so beyond the first template only the sections its
 * own pages use are swept. --native sweeps Storelib's own templates
 * (lib/storelib-ai/templates) as check-blocks-r74.mjs --native does, every
 * block together and alone, plus each section setting to each value.
 *
 * BEFORE=installed serves Materia's one-live-copy stylesheet script as stores
 * installed it before round 74, BEFORE=r74 as round 74 shipped it, in place
 * of round 75's (lib/storelib-theme/compat/sheet-copies.ts), which every
 * installed theme's pages are now served with.
 *
 * Prints one line per offender and the count; exits 1 when there are any.
 */
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { measure } from "./check-blocks-measure.mjs"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const args = process.argv.slice(2)
const value = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const OUT = value("--out", null)
const WIDTHS = value("--widths", "1440,390").split(",").map(Number)
const BEFORE = process.env.BEFORE === "installed" || process.env.BEFORE === "r74" ? process.env.BEFORE : undefined
const doLive = !args.includes("--no-live")
const doCanvas = !args.includes("--no-canvas")
const doSettings = !args.includes("--no-settings")
const native = args.includes("--native")
/* --twice: a second section of the same type right after it on the page, so the two share their stylesheets. */
const twice = args.includes("--twice")
const root = process.cwd()
fs.mkdirSync(path.join(root, ".wb-probe"), { recursive: true })
const bundle = path.join(root, ".wb-probe", `blocks-r75-${process.pid}.mjs`)
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [path.join(root, "scripts/check-blocks-r74-sites.ts"), "--bundle", "--platform=node", "--format=esm", `--alias:@=${root}`, "--packages=external", "--loader:.css=empty", "--log-level=error", `--outfile=${bundle}`], { cwd: root })
const { startSweep, nativePages, nativeSettingPages } = await import(bundle)
fs.rmSync(bundle, { force: true })
if (OUT) fs.mkdirSync(OUT, { recursive: true })

const allTemplates = fs.readdirSync(path.join(root, "theme-packages/materia/templates")).filter((t) => fs.statSync(path.join(root, "theme-packages/materia/templates", t)).isDirectory()).sort()
const templates = native ? [] : value("--templates", null) === "all" ? ["merch", ...allTemplates.filter((t) => t !== "merch")] : (value("--templates", null)?.split(",") ?? [value("--template", "merch")])

const browser = await chromium.launch()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const STILL = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}.scroll-trigger,[data-aos],motion-element,[data-motion],.reveal,.animate{opacity:1!important;transform:none!important;visibility:visible!important}"

let total = 0
const results = []
const seen = new Set()
const counts = {}
const report = (where, section, step, width, offenders) => {
  for (const o of offenders) {
    const key = `${where} ${section} ${width} ${o.kind} ${o.at}`
    if (seen.has(key)) continue
    seen.add(key)
    total++
    counts[where] ??= {}
    counts[where][o.kind] = (counts[where][o.kind] ?? 0) + 1
    results.push({ where, section, step, width, ...o })
    console.log(`  ${where.padEnd(10)} ${section.padEnd(26)} ${step.slice(0, 34).padEnd(34)} ${String(width).padEnd(5)} ${o.kind.padEnd(9)} ${o.at.slice(0, 48).padEnd(48)} ${o.size}`)
  }
}

/* A page per width, kept open: its script errors and the stylesheets and scripts it could not get. */
async function newPage(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
  page.__errors = []
  page.on("pageerror", (e) => page.__errors.push(`${String(e.message || e).split("\n")[0].slice(0, 160)}${process.env.DEBUG ? ` at ${String(e.stack ?? "").split("\n").slice(1, 4).map((s) => s.trim().replace(/https?:[^ )]*\//g, "")).join(" < ")}` : ""}`))
  page.on("response", (r) => { const u = r.url(); if (r.status() >= 400 && /\.(css|js)(\?|$)/.test(u)) page.__errors.push(`asset ${r.status()} ${u.split("/").pop().slice(0, 80)}`) })
  return page
}
const drain = (page) => page.__errors.splice(0).map((e) => (e.startsWith("asset ") ? { kind: "asset", at: "-", size: e.slice(6) } : { kind: "error", at: "-", size: e }))
async function goto(page, url, html) {
  if (html) {
    await page.route(/media\.example\.test/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#56606a"/></svg>' })).catch(() => {})
    await page.setContent(html, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => page.__errors.push(`load: ${String(e).slice(0, 100)}`))
  } else await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => page.__errors.push(`load: ${String(e).slice(0, 100)}`))
  await page.addStyleTag({ content: STILL }).catch(() => {})
  /* A stylesheet the theme asks for late (popup.css after load) has answered before anything is measured. */
  await settled(page, "")
}
/* Measured once the bridge has drawn what it was sent and every stylesheet the page names has loaded or failed (2.5s at most). */
async function settled(page, sid) {
  await page.waitForFunction((sid) => {
    const sec = document.getElementById(`shopify-section-${sid}`)
    const html = sec ? sec.innerHTML.length : -1
    const busy = [...document.querySelectorAll('link[rel="stylesheet"][href]')].some((l) => !l.sheet && !l.disabled && !l.__r75done)
    const w = window
    if (!w.__r75watch) { w.__r75watch = true; document.addEventListener("load", (e) => { if (e.target.tagName === "LINK") e.target.__r75done = true }, true); document.addEventListener("error", (e) => { if (e.target.tagName === "LINK") e.target.__r75done = true }, true) }
    const same = w.__r75last === html
    w.__r75last = html
    return same && !busy
  }, sid, { polling: 120, timeout: 2500 }).catch(() => {})
  await sleep(80)
}
const shot = async (page, name) => { if (OUT && args.includes("--shots")) await page.screenshot({ path: path.join(OUT, `${name.replace(/[^\w.-]+/g, "-").slice(0, 120)}.png`), fullPage: true }).catch(() => {}) }
const compare = (live, fresh, offenders) => {
  for (const [id, [w, h]] of Object.entries(live.boxes ?? {})) {
    const f = fresh.boxes?.[id]
    if (!f) continue
    const dw = Math.abs(w - f[0]), dh = Math.abs(h - f[1])
    if ((dw > 24 && dw > 0.1 * f[0]) || (dh > 24 && dh > 0.1 * f[1])) offenders.push({ kind: "differs", at: `${id.replace(/^r74_/, "").replace(/_\d+$/, "")} -`, size: `live ${w}x${h}, fresh ${f[0]}x${f[1]}` })
  }
}

/* One section, swept by one worker: its own sites (the engine's page state is per site) and its own page per width. */
async function sweepSection({ canvasSite, liveSite, pages, site }, template, type, si, n) {
  const types = site.blockTypesOf(type)
  process.stderr.write(`  [${si + 1}/${n}] ${type}\n`)
  if (canvasSite) {
    /* The page with the section and no blocks, as the canvas draws it. */
    let state = canvasSite.sectionWithBlocks(type, types.length ? [] : null)
    const placeIt = (x) => (twice ? canvasSite.placeTwice(x) : canvasSite.place(x))
    const urlPath = placeIt(state)
    const sid = state.id
    const sectionHtml = async (s) => { placeIt(s); const r = await fetch(`${canvasSite.base}${urlPath.replace(/[?#].*$/, "")}?section_id=${encodeURIComponent(sid)}`); return r.ok ? r.text() : null }
    let prev = await sectionHtml(state)
    await Promise.all(pages.map((p) => goto(p, canvasSite.base + urlPath)))
    for (const p of pages) drain(p)
    if (process.env.DEBUG) console.log(`    ${type} on ${urlPath}, stylesheets in more than one section: ${await pages[0].evaluate(() => { const by = {}; for (const l of document.querySelectorAll('link[rel="stylesheet"][href]')) { if (l.hasAttribute("data-sl")) continue; const k = l.getAttribute("href").split("/").pop().replace(/\?.*/, ""); (by[k] ??= new Set()).add(l.closest(".shopify-section")?.id.replace("shopify-section-", "") ?? l.parentElement.tagName) } return Object.entries(by).filter(([, n]) => n.size > 1).map(([k, n]) => `${k} [${[...n].join(",")}]`).join("; ") })}`)
    /* One step: the section drawn as `next`, sent to the bridge as the editor sends it, measured at each width. */
    const step = async (label, next) => {
      const t0 = Date.now()
      const html = await sectionHtml(next)
      const t1 = Date.now()
      if (!html) { report(template, type, label, 0, [{ kind: "error", at: "-", size: "section not drawn by the engine" }]); return }
      await Promise.all(pages.map(async (p, i) => {
        try {
          await p.evaluate(([sid, html, prev]) => window.postMessage({ storelib: 1, type: "section", id: sid, html, prev }, "*"), [sid, html, prev])
        } catch (e) {
          /* The tab crashed (out of memory, the machine shared): said, and a new tab opened on the page as it now is. */
          report(template, type, label, WIDTHS[i], [{ kind: "error", at: "-", size: `tab: ${String(e).split("\n")[0].slice(0, 100)}` }])
          await p.close().catch(() => {})
          pages[i] = p = await newPage(WIDTHS[i])
          placeIt(next)
          await goto(p, canvasSite.base + urlPath)
          return
        }
        await settled(p, sid)
        const m = await p.evaluate(measure, sid).catch((e) => ({ missing: true, offenders: [{ kind: "error", at: "-", size: String(e).slice(0, 120) }] }))
        if (m.missing && !m.offenders) m.offenders = [{ kind: "error", at: "-", size: "section gone from the canvas" }]
        report(template, type, label, WIDTHS[i], [...m.offenders, ...drain(p)])
        if (process.env.DEBUG && i === 0) console.log(`    ${label} (draw ${t1 - t0} ms, canvas ${Date.now() - t1} ms): ${await p.evaluate(() => { const by = {}; for (const l of document.querySelectorAll('link[rel="stylesheet"][href]')) { if (l.hasAttribute("data-sl")) continue; const k = l.getAttribute("href").split("/").pop().replace(/\?.*/, ""); by[k] = (by[k] ?? 0) + 1 } return Object.entries(by).filter(([, n]) => n > 1).map(([k, n]) => `${k}x${n}`).join(" ") })}`)
      }))
      prev = html
      state = next
    }
    const freshCompare = async (label) => {
      placeIt(state)
      await Promise.all(pages.map(async (p, i) => {
        const live = await p.evaluate(measure, sid).catch(() => ({}))
        const f = await newPage(WIDTHS[i])
        await goto(f, canvasSite.base + urlPath)
        const fresh = await f.evaluate(measure, sid).catch(() => ({}))
        const out = []
        compare(live, fresh, out)
        report(template, type, label, WIDTHS[i], out)
        await shot(p, `${template}-${type}-${WIDTHS[i]}-${label}`)
        await f.close()
      }))
    }
    /* Each block type added in turn, as Add block adds it. */
    for (let i = 0; i < types.length; i++) await step(`add ${types[i]}`, canvasSite.sectionWithBlocks(type, types.slice(0, i + 1), sid))
    if (types.length) await freshCompare("blocks vs fresh")
    /* Each setting of the section to each of its values, then back. */
    if (doSettings) {
      const choices = canvasSite.settingChoices(type)
      for (const c of choices) for (const v of c.values) await step(`${c.id}=${JSON.stringify(v)}`, { ...state, settings: { ...state.settings, [c.id]: v } })
      if (choices.length) await freshCompare("settings vs fresh")
    }
    canvasSite.reset()
  }
  if (liveSite) {
    /* Each block alone in the section, on the website's page. */
    for (const t of types) {
      const s = liveSite.sectionWithBlocks(type, [t])
      const url = liveSite.base + (twice ? liveSite.placeTwice(s) : liveSite.place(s))
      await Promise.all(pages.map(async (p, i) => {
        await goto(p, url)
        const m = await p.evaluate(measure, s.id).catch((e) => ({ offenders: [{ kind: "error", at: "-", size: String(e).slice(0, 120) }] }))
        if (m.missing) m.offenders = [{ kind: "error", at: "-", size: "section not drawn" }]
        report(template, type, `alone ${t}`, WIDTHS[i], [...m.offenders, ...drain(p)])
      }))
    }
    liveSite.reset()
  }
}

const JOBS = Number(value("--jobs", "3"))
const sitesFor = async (template) => {
  const canvasSite = doCanvas ? await startSweep(template, { canvas: true, draft: true, sheetScript: BEFORE }) : null
  const liveSite = doLive ? await startSweep(template, { draft: true, sheetScript: BEFORE }) : null
  return { canvasSite, liveSite, site: canvasSite ?? liveSite, pages: await Promise.all(WIDTHS.map(newPage)) }
}
for (const [ti, template] of templates.entries()) {
  const first = await sitesFor(template)
  const site = first.site
  const withBlocks = site.types.filter((t) => site.blockTypesOf(t).length)
  const pool = args.includes("--all") ? site.types : withBlocks
  /* Beyond the first template, the same section files: only what its own pages hold. */
  const own = new Set(args.includes("--product-page") ? site.productPageSections() : site.pageSections())
  let sections = value("--sections", null)?.split(",") ?? (ti === 0 && !args.includes("--own") ? pool : pool.filter((t) => own.has(t)))
  /* --from: carry on a sweep from this section (the ones before it were swept). */
  if (value("--from", null) && sections.includes(value("--from", null))) sections = sections.slice(sections.indexOf(value("--from", null)))
  console.log(`\n${template}: ${sections.length} sections${BEFORE ? ` (one-live-copy script as ${BEFORE})` : ""}`)
  /* --jobs workers (3), each sweeping the next section not yet taken, in one browser. */
  const workers = [first]
  for (let j = 1; j < Math.min(JOBS, sections.length); j++) workers.push(await sitesFor(template))
  let next = 0
  await Promise.all(workers.map(async (w) => { while (next < sections.length) { const si = next++; await sweepSection(w, template, sections[si], si, sections.length) } }))
  for (const w of workers) { await Promise.all(w.pages.map((p) => p.close())); w.canvasSite?.close(); w.liveSite?.close() }
}

if (native) {
  const pages = await Promise.all(WIDTHS.map(newPage))
  const list = [...nativePages(value("--native-templates", null)?.split(",")), ...nativeSettingPages(value("--native-templates", null)?.split(","))]
  console.log(`\nStorelib templates: ${list.length} pages`)
  for (const n of list) await Promise.all(pages.map(async (p, i) => {
    await goto(p, null, n.html)
    const m = await p.evaluate(measure, n.sid).catch((e) => ({ offenders: [{ kind: "error", at: "-", size: String(e).slice(0, 120) }] }))
    if (m.missing) m.offenders = [{ kind: "error", at: "-", size: "section not drawn" }]
    report(`storelib/${n.template}`, n.type.replace(/^ai_[a-z0-9]+_/, ""), n.mode, WIDTHS[i], [...m.offenders, ...drain(p)])
  }))
  await Promise.all(pages.map((p) => p.close()))
}
await browser.close()
if (OUT) fs.writeFileSync(path.join(OUT, `offenders-r75${native ? "-storelib" : ""}${BEFORE ? `-before-${BEFORE}` : ""}.json`), JSON.stringify(results, null, 1))
console.log(`\nround 75 sweep${BEFORE ? ` (before: ${BEFORE})` : ""}: ${total} offenders`)
for (const [where, by] of Object.entries(counts)) console.log(`  ${where.padEnd(30)} ${JSON.stringify(by)}`)
process.exit(total ? 1 : 0)
