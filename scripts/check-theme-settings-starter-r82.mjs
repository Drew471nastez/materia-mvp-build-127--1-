/**
 * ROUND 82: STARTER CONTENT, ITS OWN TAB ABOVE GENERAL, IN CHROMIUM.
 *
 * Mounts components/website-builder/compat/compat-theme-settings.tsx (the
 * round 74 probe, scripts/render-theme-settings-panel-r74.tsx) with two
 * panels made by the import's own buildSettingsPanel:
 *
 *   now     Materia's settings_schema.json as it ships
 *   older   the same file as a website made before round 72 keeps it: the
 *           demo pictures switch in General under a Starter content heading
 *
 * Both must list Starter content first and General second, Starter content
 * must open on the switch alone, and General must no longer show it. Pictures
 * at the editor's sidebar width on a 1280 window and at a 390 phone.
 *
 *   node scripts/check-theme-settings-starter-r82.mjs [out-dir]
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { appCss } from "./probe-css.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const root = process.cwd()
const shots = process.argv[2] || join(tmpdir(), "theme-settings-starter-r82")
mkdirSync(shots, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), "storelib-ts-starter-"))

const made = execFileSync("npx", ["--no-install", "tsx", "-e", `
  import { readFileSync } from "node:fs"
  import { buildSettingsPanel } from "@/lib/storelib-theme/compat/schema-sync"
  const data = readFileSync("theme-packages/materia/base/config/settings_data.json", "utf8")
  const values = JSON.parse(data.slice(data.indexOf("{"))).current
  const text = readFileSync("theme-packages/materia/base/config/settings_schema.json", "utf8")
  const tr = (v, f) => (typeof v === "string" ? v : f)
  const now = buildSettingsPanel(text, values, tr)
  /* Before round 72: no Starter content group; its switch in General, under its own heading, after the favicon. */
  const schema = JSON.parse(text)
  const at = schema.findIndex((g) => g.name === "Starter content")
  const [starter] = schema.splice(at, 1)
  const general = schema.find((g) => g.name === "General")
  general.settings.splice(3, 0, { type: "header", content: "Starter content" }, ...starter.settings)
  const older = buildSettingsPanel(JSON.stringify(schema), values, tr)
  process.stdout.write(JSON.stringify({ now: now.ok ? now.panel : "[]", older: older.ok ? older.panel : "[]", values }))
`], { encoding: "utf8", maxBuffer: 64 << 20 })
const { now, older, values } = JSON.parse(made)

writeFileSync(join(dir, "compat-files.js"), `export const loadCompatFiles = async () => window.__FILES\nexport const compatFilesChanged = () => {}\n`)
const { build } = require("esbuild")
await build({
  entryPoints: [join(root, "scripts/render-theme-settings-panel-r74.tsx")],
  bundle: true, format: "iife", platform: "browser", jsx: "automatic", logLevel: "error", outfile: join(dir, "probe.js"),
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": root },
  loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
  plugins: [{ name: "files", setup(b) { b.onResolve({ filter: /\/compat-files$/ }, () => ({ path: join(dir, "compat-files.js") })) } }],
})
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${await appCss(root)}</style>` +
  `<style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#f8f9fa}</style></head><body><div id="app"></div>` +
  `<script>window.process={env:{NODE_ENV:"production"}}</script><script>${readFileSync(join(dir, "probe.js"), "utf8")}</script></body></html>`
writeFileSync(join(dir, "index.html"), html)

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log(`  ok    ${name}`) } else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `   (${JSON.stringify(detail).slice(0, 400)})`}`) }
}

const browser = await chromium.launch()
try {
  /* The editor's sidebar is 288px wide by default (page.tsx sidebarWidth); a phone's sheet is the whole width. */
  for (const [label, width, height, panelWidth] of [["1280", 1280, 900, 288], ["390", 390, 844, 390]]) {
    for (const [which, panel] of [["now", now], ["older", older]]) {
      for (const open of [null, "Starter content", "General"]) {
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
        const page = await context.newPage()
        await page.addInitScript(([files, vals, o, w]) => { window.__FILES = files; window.__VALUES = vals; window.__OPEN = o; const set = () => document.documentElement.style.setProperty("--w", `${w}px`); set(); document.addEventListener("DOMContentLoaded", set) }, [{ "shopify/config/settings_panel.json": panel }, values, open, panelWidth])
        await page.goto("file://" + join(dir, "index.html"))
        /* The panel's width, on the probe's own root (the sidebar on a 1280 window, the whole sheet on a phone). */
        await page.evaluate((w) => { const el = document.querySelector("#app > div"); if (el) el.style.width = `${w}px` }, panelWidth)
        await page.waitForTimeout(300)
        const tag = `${label} ${which}`
        if (!open) {
          const rows = await page.$$eval("button span.truncate", (els) => els.map((e) => e.textContent))
          check(`${tag}: Starter content is the first row, General the second`, rows[0] === "Starter content" && rows[1] === "General", rows.slice(0, 3))
          check(`${tag}: one Starter content row`, rows.filter((r) => r === "Starter content").length === 1)
          const box = await page.$eval("button:has(span.truncate)", (el) => { const r = el.getBoundingClientRect(); return { h: r.height, w: r.width } })
          check(`${tag}: the row is a full row of the ${panelWidth}px list (${box.h}px tall)`, box.h >= 44 && box.w >= panelWidth - 24 && box.w <= panelWidth, box)
        } else {
          const ids = await page.$$eval(`[data-compat-theme-group="${open}"] [data-compat-setting]`, (els) => els.map((e) => e.getAttribute("data-compat-setting")))
          const text = (await page.textContent(`[data-compat-theme-group="${open}"]`)) ?? ""
          if (open === "Starter content") {
            check(`${tag}: Starter content opens on the demo pictures switch alone`, JSON.stringify(ids) === JSON.stringify(["show_demo_pictures"]), ids)
          } else {
            check(`${tag}: General no longer holds the switch or its heading`, !ids.includes("show_demo_pictures") && !/Starter content/.test(text) && ids.includes("favicon"), ids.slice(0, 6))
          }
        }
        const file = join(shots, `starter-${label}-${which}-${open ? open.toLowerCase().replace(/ /g, "-") : "list"}.png`)
        await page.screenshot({ path: file, fullPage: false })
        console.log(`        ${file}`)
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
