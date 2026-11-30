/**
 * ===========================================================================
 *  ROUND 72: THE HEADER IS ITS NORMAL HEIGHT AGAIN
 * ===========================================================================
 *   npx tsx scripts/check-header-height-r72.ts
 *     TEMPLATES=creator,rail   which templates (default every Materia template)
 *     WIDTHS=390,768,1440      viewport widths
 *     MODES=pre,installed,base,now
 *     OUT=<dir>                heights.json and heights.md
 *     EXTRA='{...}'            header settings over every template's own (e.g. wide logo sliders:
 *                              '{"logo_width_desktop":300,"logo_width_mobile":200}')
 *
 * The owner, about round 71's "header grows with the logo": "now the
 * headers are too fat for no reason". Every template's header, with its own
 * saved settings, at the top of its home page, measured in Chromium:
 *   pre        the header files of 368a7179a (before round 71), no head fix
 *   installed  the same old files with today's compat head fix
 *              (lib/storelib-theme/compat/header-logo-fix.ts): what a store
 *              installed before round 71 is served
 *   r71        the header files of r72-base (round 71's grow formula), no head fix
 *   now        this worktree's files
 * Each row: the header's height and the drawn logo (width x height).
 */
import { mkdirSync, writeFileSync, readdirSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"

const OUT = process.env.OUT ?? "/tmp/header-height-r72"
mkdirSync(OUT, { recursive: true })
const ROOT = "theme-packages/materia/templates"
const TEMPLATES = process.env.TEMPLATES ? process.env.TEMPLATES.split(",") : readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
const WIDTHS = (process.env.WIDTHS ?? "390,768,1440").split(",").map(Number)
const MODES = (process.env.MODES ?? "pre,installed,r71,now").split(",")
const FILES = ["sections/header.liquid", "assets/header-layout.css", "assets/header-section.css", "assets/header-sticky.css", "assets/live-header.js", "snippets/logo.liquid", "snippets/logo-svg.liquid", "snippets/horizontal-menu.liquid", "snippets/header-sticky-controller.liquid", "snippets/toggle-menu.liquid", "snippets/top-search-header.liquid", "snippets/header-menu-more.liquid"]
const REF: Record<string, string | null> = { pre: "368a7179a", installed: "368a7179a", r71: "r72-base", now: null }

function swapper(ref: string | null) {
  if (!ref) return undefined
  return (files: Map<string, Buffer>) => {
    for (const rel of FILES) {
      const key = [...files.keys()].find((k) => k === rel || k.endsWith("/" + rel))
      if (!key) continue
      try { files.set(key, execFileSync("git", ["show", `${ref}:theme-packages/materia/base/${rel}`], { maxBuffer: 1 << 26 })) } catch { /* the file is new since then */ }
    }
  }
}

const READ = `(() => {
  const h = document.querySelector('header.header');
  if (!h) return null;
  const hb = h.getBoundingClientRect();
  const imgs = [...document.querySelectorAll('header-inner > .header__logo img, header-inner > .header__logo .header__logo-text')].filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0);
  const img = imgs[0];
  let logo = null;
  if (img) {
    const b = img.getBoundingClientRect();
    let pw = b.width, ph = b.height;
    if (img.tagName === 'IMG' && getComputedStyle(img).objectFit === 'contain' && img.naturalWidth) { const r = img.naturalWidth / img.naturalHeight; if (b.width / b.height > r) pw = b.height * r; else ph = b.width / r; }
    logo = { w: Math.round(pw), h: Math.round(ph), box: Math.round(b.width), x: Math.round(b.left) };
  }
  return { h: Math.round(hb.height * 10) / 10, logo, fix: !!document.querySelector('style[data-sl-header-logo]') };
})()`

type Row = { template: string; mode: string; width: number; h: number | null; logo: { w: number; h: number; box: number; x: number } | null; fix: boolean }

void (async () => {
  const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  const rows: Row[] = []
  try {
    for (const t of TEMPLATES) {
      for (const mode of MODES) {
        let imported
        try { imported = await importTemplate(`materia/${t}`, swapper(REF[mode] ?? null)) } catch (e) { console.log(`  ${t} ${mode}: import failed ${String(e).slice(0, 120)}`); continue }
        const b = auditSite(imported, t, false, { own: true })
        if (process.env.EXTRA) for (const p of Object.values(b.site.pages as unknown as Record<string, { type: string; settings?: Record<string, unknown> }[]>)) for (const s of p) if (s.type === "theme-header") s.settings = { ...(s.settings ?? {}), ...JSON.parse(process.env.EXTRA) }
        const { base, server } = await serve(b, join("scripts", "theme-templates", "products", t))
        const page = await browser.newPage()
        try {
          for (const width of WIDTHS) {
            await page.setViewport({ width, height: 900, deviceScaleFactor: 1, isMobile: width < 700, hasTouch: width < 700 })
            await page.goto(base + "/", { waitUntil: "load", timeout: 60000 }).catch(() => {})
            await new Promise((r) => setTimeout(r, 400))
            if (mode === "pre" || mode === "r71") await page.evaluate(() => document.querySelectorAll("style[data-sl-header-logo]").forEach((s) => s.remove()))
            await new Promise((r) => setTimeout(r, 100))
            const r = (await page.evaluate(READ)) as Omit<Row, "template" | "mode" | "width"> | null
            rows.push({ template: t, mode, width, h: r?.h ?? null, logo: r?.logo ?? null, fix: r?.fix ?? false })
          }
        } finally { await page.close(); server.close() }
      }
      const mine = rows.filter((r) => r.template === t)
      console.log(`${t}: ` + WIDTHS.map((w) => `${w} ` + MODES.map((m) => { const r = mine.find((x) => x.mode === m && x.width === w); return `${m}=${r?.h ?? "-"}` }).join(" ")).join(" | "))
    }
  } finally { await browser.close() }
  writeFileSync(join(OUT, "heights.json"), JSON.stringify(rows, null, 1))
  const lines = ["| Template | Width | " + MODES.join(" | ") + " | logo now |", "| --- | --- | " + MODES.map(() => "---").join(" | ") + " | --- |"]
  for (const t of TEMPLATES) for (const w of WIDTHS) {
    const get = (m: string) => rows.find((r) => r.template === t && r.mode === m && r.width === w)
    const now = get("now")
    lines.push(`| ${t} | ${w} | ${MODES.map((m) => String(get(m)?.h ?? "-")).join(" | ")} | ${now?.logo ? `${now.logo.w}x${now.logo.h}` : "-"} |`)
  }
  writeFileSync(join(OUT, "heights.md"), lines.join("\n") + "\n")
  /* Pass: the header is as tall as before round 71 for every template's saved settings, on every width. */
  let bad = 0
  for (const t of TEMPLATES) for (const w of WIDTHS) {
    const pre = rows.find((r) => r.template === t && r.mode === "pre" && r.width === w)?.h
    for (const m of ["installed", "now"]) {
      const v = rows.find((r) => r.template === t && r.mode === m && r.width === w)?.h
      if (pre != null && v != null && MODES.includes(m) && Math.abs(v - pre) > 0.5) { bad++; console.log(`  DIFF ${t} ${w} ${m}: ${v} vs pre ${pre}`) }
    }
  }
  console.log(bad ? `\n${bad} differ from before round 71` : "\nevery header is its height from before round 71")
  process.exit(bad ? 1 : 0)
})()
