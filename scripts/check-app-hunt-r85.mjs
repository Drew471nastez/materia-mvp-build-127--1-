/**
 * ===========================================================================
 *  ROUND 85: THE CREATOR APP'S SCREENS WITH FAKED DATA, MEASURED
 * ===========================================================================
 * Real client components (scripts/render-app-hunt-r85.tsx) in headless
 * Chromium at 1280 x 900 and on a 390 x 844 phone. For each screen:
 *
 *   ERRORS    no page error while it draws
 *   OVERFLOW  nothing wider than the window (no sideways scroll at 390)
 *   STATE     a read that failed says so with Try again and never shows the
 *             empty words; an empty list shows them; a full list its rows
 *
 *   node scripts/check-app-hunt-r85.mjs          (exit 1 on a failure)
 *   SHOTS_DIR=/tmp/shots node scripts/check-app-hunt-r85.mjs
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { appCss } from "./probe-css.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const root = process.cwd()
const stubs = join(root, ".app-hunt-r85-probe")
mkdirSync(stubs, { recursive: true })
const shots = process.env.SHOTS_DIR || null
if (shots) mkdirSync(shots, { recursive: true })
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const SCREENS = {
  products: { rows: "[data-list] li:not([hidden]), table tbody tr", text: ["Preset pack 1"], not: ["No products yet", "could not be loaded"] },
  "products-empty": { text: ["No products yet", "Create product"], not: ["could not be loaded"] },
  "products-failed": { text: ["Products could not be loaded.", "Try again"], not: ["No products yet", "Add something to sell", "Create product"], alert: true },
  "products-partial": { text: ["Not every product could be loaded.", "Try again", "Preset pack 1"], not: ["No products yet"], alert: true },
  customers: { text: ["Ana Popescu"], not: ["No customers yet", "could not be loaded"] },
  "customers-failed": { text: ["Customers could not be loaded.", "Try again"], not: ["No customers yet"], alert: true },
  "offers-empty": { text: ["No offers yet", "Create bundle"], not: ["could not be loaded"] },
  "coupons-empty": { text: ["No coupons yet", "Create coupon"], not: ["could not be loaded"] },
  "coupons-failed": { text: ["Coupons could not be loaded.", "Try again"], not: ["No coupons yet", "Create coupon"], alert: true },
  "community-empty": { text: ["Start a community", "New community"], not: ["could not be loaded"] },
  "community-failed": { text: ["Your communities could not be loaded.", "Try again"], not: ["Start a community", "New community"], alert: true },
  memberships: { text: ["Monthly studio club", "1284", "Draft club"], not: ["could not be loaded", "No memberships."] },
  "memberships-failed": { text: ["Memberships could not be loaded.", "Try again"], not: ["No memberships."], alert: true },
  "offers-failed": { text: ["Your offers could not be loaded.", "Try again"], not: ["No offers yet", "Create bundle"], alert: true },
}

try {
  const css = await appCss(root)
  writeFileSync(join(stubs, "navigation.js"), `const router = { push() {}, replace() {}, prefetch() {}, back() {}, refresh() { window.__refreshed = (window.__refreshed || 0) + 1 } }
export const usePathname = () => "/app/products"
export const useRouter = () => router
export const useSearchParams = () => new URLSearchParams(location.search)
export const redirect = () => {}
export const notFound = () => {}
`)
  writeFileSync(join(stubs, "link.jsx"), `import React from "react"
export default React.forwardRef(function Link({ href, children, prefetch, ...rest }, ref) { return React.createElement("a", { href, ref, ...rest, onClick: (e) => { rest.onClick && rest.onClick(e); e.preventDefault() } }, children) })
`)
  writeFileSync(join(stubs, "image.jsx"), `import React from "react"
export default function Image({ src, alt, fill, sizes, priority, ...rest }) { return React.createElement("img", { src, alt, ...rest }) }
`)
  const { build } = await import("esbuild")
  await build({
    entryPoints: [join(root, "scripts/render-app-hunt-r85.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: {
      "@": ".",
      "next/navigation": "./.app-hunt-r85-probe/navigation.js",
      "next/link": "./.app-hunt-r85-probe/link.jsx",
      "next/image": "./.app-hunt-r85-probe/image.jsx",
    },
    banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
    loader: { ".css": "empty" },
    outfile: join(stubs, "app.js"),
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
  })
  const js = readFileSync(join(stubs, "app.js"), "utf8")
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#f8f9fa}</style></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  for (const [label, vp] of [
    ["1280", { viewport: { width: 1280, height: 900 } }],
    ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  ]) {
    const ctx = await browser.newContext(vp)
    for (const [which, want] of Object.entries(SCREENS)) {
      console.log(`\n${which} @ ${label}`)
      const p = await ctx.newPage()
      const errors = []
      p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
      await p.route("**/*", (r) => {
        const url = r.request().url()
        if (url.startsWith("https://storelib.test/")) return r.fulfill({ status: 200, contentType: url.includes("/api/") ? "application/json" : "text/html", body: url.includes("/api/") ? "{}" : html })
        return r.abort()
      })
      await p.goto(`https://storelib.test/app?which=${which}`, { waitUntil: "domcontentloaded" })
      await p.waitForSelector(`[data-screen="${which}"]`, { timeout: 15000 }).catch(() => null)
      await sleep(400)
      const seen = await p.evaluate(() => ({ text: document.body.innerText, scrollW: document.documentElement.scrollWidth, w: innerWidth, alerts: document.querySelectorAll('[role="alert"]').length }))
      expect(errors.length === 0, "no page error", errors)
      expect(seen.scrollW <= seen.w, "nothing wider than the window", { scrollWidth: seen.scrollW, width: seen.w })
      for (const t of want.text) expect(seen.text.includes(t), `shows "${t}"`)
      for (const t of want.not) expect(!seen.text.includes(t), `does not show "${t}"`)
      if (want.alert) {
        expect(seen.alerts >= 1, "the failure is an alert", seen.alerts)
        await p.getByRole("button", { name: "Try again" }).first().click()
        expect((await p.evaluate(() => window.__refreshed || 0)) === 1, "Try again asks the page again")
      }
      if (shots) await p.screenshot({ path: join(shots, `${which}-${label}.png`), fullPage: true })
      await p.close()
    }
    await ctx.close()
  }
  await browser.close()
} finally {
  rmSync(stubs, { recursive: true, force: true })
}
console.log(broken ? `\n${broken} failed` : "\nall passed")
process.exit(broken ? 1 : 0)
