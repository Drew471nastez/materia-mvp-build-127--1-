/**
 * ROUND 74: THE THEME SETTINGS LIST, AS THE EDITOR DRAWS IT, IN CHROMIUM.
 *
 * Mounts components/website-builder/compat/compat-theme-settings.tsx with
 * Materia's panel made from its settings_schema.json (the import's own
 * buildSettingsPanel), reads the rows it draws and writes pictures of the
 * list and of the Search group open, at the sidebar's width and a phone's.
 *
 *   node scripts/check-theme-settings-panel-r74.mjs [out-dir]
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
const shots = process.argv[2] || join(tmpdir(), "theme-settings-panel-r74")
mkdirSync(shots, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), "storelib-ts-panel-"))

/* The panel file as the import writes it, and the theme's values. */
const made = execFileSync("npx", ["--no-install", "tsx", "-e", `
  import { readFileSync } from "node:fs"
  import { buildSettingsPanel } from "@/lib/storelib-theme/compat/schema-sync"
  const data = readFileSync("theme-packages/materia/base/config/settings_data.json", "utf8")
  const values = JSON.parse(data.slice(data.indexOf("{"))).current
  const built = buildSettingsPanel(readFileSync("theme-packages/materia/base/config/settings_schema.json", "utf8"), values, (v, f) => (typeof v === "string" ? v : f))
  process.stdout.write(JSON.stringify({ panel: built.ok ? built.panel : "[]", values }))
`], { encoding: "utf8", maxBuffer: 64 << 20 })
const { panel, values } = JSON.parse(made)
const want = JSON.parse(panel).map((g) => g.name)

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
  for (const [label, width, height] of [["sidebar", 320, 1400], ["phone", 390, 1400]]) {
    for (const open of [null, "Search"]) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
      const page = await context.newPage()
      await page.addInitScript(([files, vals, o, w]) => { window.__FILES = files; window.__VALUES = vals; window.__OPEN = o; document.documentElement.style.setProperty("--w", `${w}px`) }, [{ "shopify/config/settings_panel.json": panel }, values, open, width])
      await page.goto("file://" + join(dir, "index.html"))
      await page.waitForTimeout(400)
      if (!open) {
        const rows = await page.$$eval("button span.truncate", (els) => els.map((e) => e.textContent))
        check(`${label}: one row per group, in the file's order, Starter content first`, JSON.stringify(rows) === JSON.stringify(want) && rows[0] === "Starter content", rows)
      } else {
        const text = await page.textContent(`[data-compat-theme-group="${open}"]`)
        check(`${label}: Search holds the centred popup`, /Centered popup/i.test(text ?? "") && /Products before typing/.test(text ?? ""))
      }
      const file = join(shots, `theme-settings-${open ? open.toLowerCase() : "list"}-${label}.png`)
      await page.screenshot({ path: file, fullPage: true })
      console.log(`        ${file}`)
      await context.close()
    }
  }
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
