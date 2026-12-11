/**
 * ===========================================================================
 *  ROUND 89: "DISCOVER COMMUNITIES" FITS A SMALL PHONE
 * ===========================================================================
 * The live /community/ at 320 wide scrolled sideways by 6px and cut the
 * "D" of "Discover" at the left edge (scripts/check-live-visual-r89.mjs).
 * The real ExploreHero (scripts/render-explore-hero-fit-r89.tsx), with the
 * switcher in its chip, at 320, 340, 360, 375 and 390, in Inter:
 *
 *   FITS   the heading's row, "Discover" and the chip, inside the page's
 *          16px side margins, for "communities" and for the widest product
 *          noun the roll reaches (read off the hero's own measuring span)
 *   PAGE   the page does not scroll sideways
 *   SIZE   from 390 up the heading keeps its size (28px for communities,
 *          34px for products): only a phone too narrow for it gets smaller
 *
 *   PROBE_CSS=source node scripts/check-explore-hero-fit-r89.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { createRequire } from "node:module"
import { appCss } from "./probe-css.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const root = process.cwd()
const css = await appCss(root)
const out = join(root, ".explore-hero-fit-r89-probe")
mkdirSync(out, { recursive: true })
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  const { build } = await import("esbuild")
  await build({
    entryPoints: [join(root, "scripts/render-explore-hero-fit-r89.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@": "." },
    banner: { js: "var process={env:{NODE_ENV:'production'}};" },
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
    outfile: join(out, "probe.js"),
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
  })
  writeFileSync(join(out, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{margin:0;background:#f8f9fa;font-family:Inter,sans-serif}</style></head><body><div id="app"></div><script src="probe.js"></script></body></html>`)

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  for (const mode of ["communities", "products"]) {
    for (const w of [320, 340, 360, 375, 390]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 760 }, isMobile: true, hasTouch: true })
      const p = await ctx.newPage()
      await p.goto(`file://${join(out, "index.html")}#${mode}`)
      await p.waitForSelector("#host p")
      await p.evaluate(() => document.fonts.ready)
      await sleep(900)
      const m = await p.evaluate(() => {
        const line = document.querySelector("#host p")
        const row = line.querySelector(":scope > span.inline-flex")
        const discover = row.firstElementChild
        const chip = row.children[1]
        const words = [...line.querySelector(":scope > span.fixed").children].map((s) => ({ w: s.textContent, px: s.getBoundingClientRect().width }))
        const cs = getComputedStyle(chip)
        const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
        const gap = parseFloat(getComputedStyle(row).columnGap) || 0
        const lineCs = getComputedStyle(line)
        const reach = (word) => discover.getBoundingClientRect().width + gap + (words.find((x) => x.w === word)?.px ?? 0) + pad
        const nouns = words.filter((x) => x.w !== "communities")
        return {
          font: lineCs.fontFamily.split(",")[0],
          size: parseFloat(lineCs.fontSize),
          communities: Math.round(reach("communities")),
          widestNoun: Math.round(Math.max(...nouns.map((x) => reach(x.w)))),
          left: Math.round(row.getBoundingClientRect().left),
          right: Math.round(row.getBoundingClientRect().right),
          room: innerWidth - 32,
          scrollW: document.documentElement.scrollWidth,
          W: innerWidth,
        }
      })
      console.log(`\n${mode} @ ${w}  (${m.font} ${m.size}px)`)
      const need = mode === "communities" ? m.communities : m.widestNoun
      expect(need <= m.room, `FITS: the row's widest (${need}px) within ${m.room}px`, m)
      expect(m.scrollW <= m.W, "PAGE: does not scroll sideways", { scrollW: m.scrollW, W: m.W })
      if (w === 390) expect(m.size === (mode === "communities" ? 28 : 34), "SIZE: full size at 390", m.size)
      await ctx.close()
    }
  }
  await browser.close()
} finally {
  rmSync(out, { recursive: true, force: true })
}
if (broken) {
  console.log(`\n${broken} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
