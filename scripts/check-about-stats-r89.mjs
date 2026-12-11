/**
 * ===========================================================================
 *  ROUND 89: A CREATOR'S "SALES", "JOINED" AND "PRODUCTS" CAN BE READ
 * ===========================================================================
 * On the live creator pages (/noah-marceca, /tired-mom-co) the About block's
 * small labels were black at half strength on the page's #f7f7f8: 3.92 to 1,
 * under WCAG's 4.5 for 12px text (scripts/check-live-visual-r89.mjs). The
 * real About block (scripts/render-about-stats-r89.tsx) on every scheme a
 * creator can pick, at 390 and 1280:
 *
 *   CONTRAST  each label's colour, laid over the page, against the page:
 *             at least 4.5 to 1
 *   SHOWN     the three labels are there
 *
 *   PROBE_CSS=source node scripts/check-about-stats-r89.mjs
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { createRequire } from "node:module"
import { appCss } from "./probe-css.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const root = process.cwd()
const css = await appCss(root)
const stubs = join(root, ".about-stats-r89-probe")
mkdirSync(stubs, { recursive: true })
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const SCHEMES = ["default", "blacks", "cream", "sage", "harbor", "clay", "pink", "astrid", "graphite"]

try {
  writeFileSync(join(stubs, "navigation.js"), `export const usePathname = () => location.pathname\nexport const useRouter = () => ({ push() {}, replace() {}, prefetch() {}, back() {}, refresh() {} })\nexport const useSearchParams = () => new URLSearchParams("")\nexport const redirect = () => {}\nexport const notFound = () => {}\n`)
  writeFileSync(join(stubs, "link.jsx"), `import React from "react"\nexport default React.forwardRef(function Link({ href, children, prefetch, replace, scroll, ...rest }, ref) { return React.createElement("a", { href, ref, ...rest }, children) })\n`)
  writeFileSync(join(stubs, "image.jsx"), `import React from "react"\nexport default function Image({ src, alt, fill, sizes, priority, ...rest }) { return React.createElement("img", { src, alt, ...rest }) }\n`)
  const { build } = await import("esbuild")
  await build({
    entryPoints: [join(root, "scripts/render-about-stats-r89.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@": ".", "next/navigation": "./.about-stats-r89-probe/navigation.js", "next/link": "./.about-stats-r89-probe/link.jsx", "next/image": "./.about-stats-r89-probe/image.jsx" },
    banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
    loader: { ".css": "empty" },
    outfile: join(stubs, "app.js"),
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
  })
  const js = readFileSync(join(stubs, "app.js"), "utf8")
  writeFileSync(join(stubs, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif}</style></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`)
  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  for (const scheme of SCHEMES) {
    for (const w of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
      const p = await ctx.newPage()
      await p.goto(`file://${join(stubs, "index.html")}?scheme=${scheme}`)
      await p.waitForSelector("[data-probe-about] h3")
      const m = await p.evaluate(() => {
        const parse = (c) => {
          const v = c.match(/[\d.]+/g).map(Number)
          return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }
        }
        const lum = ({ r, g, b }) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
        const page = parse(getComputedStyle(document.querySelector("[data-storefront-root]")).backgroundColor)
        const labels = [...document.querySelectorAll("[data-probe-about] p.uppercase")]
        return labels.map((el) => {
          const c = parse(getComputedStyle(el).color)
          const f = { r: c.r * c.a + page.r * (1 - c.a), g: c.g * c.a + page.g * (1 - c.a), b: c.b * c.a + page.b * (1 - c.a) }
          const [hi, lo] = [lum(f), lum(page)].sort((a, b) => b - a)
          return { label: el.textContent.trim(), color: getComputedStyle(el).color, ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 }
        })
      })
      console.log(`\n${scheme} @ ${w}`)
      expect(m.map((x) => x.label).join() === "Sales,Joined,Products", "SHOWN: Sales, Joined and Products", m.map((x) => x.label))
      expect(m.every((x) => x.ratio >= 4.5), "CONTRAST: every label at least 4.5 to 1", m.map((x) => `${x.label} ${x.ratio} ${x.color}`))
      await ctx.close()
    }
  }
  await browser.close()
} finally {
  rmSync(stubs, { recursive: true, force: true })
}
if (broken) {
  console.log(`\n${broken} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
