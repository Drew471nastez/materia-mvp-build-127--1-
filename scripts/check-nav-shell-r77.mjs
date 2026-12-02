/**
 * ===========================================================================
 *  ROUND 77: THE SHARED SHELL'S NAVIGATION AND PUBLIC FILES, MEASURED
 * ===========================================================================
 * Three parts. The first needs nothing running; the other two need a
 * production build served at BASE (default http://127.0.0.1:3277):
 *
 *   STORELIB placeholders from CLAUDE.md, then  pnpm build && pnpm exec next start -p 3277
 *   node scripts/check-nav-shell-r77.mjs [--json FILE]
 *
 * LINKS    every <a href="/..."> in the shared shell (the layouts, the
 *          marketing header, footer and hero, components/app, nav,
 *          navigation, platform) that is a page of ours and is not a
 *          download, a new window or an /api call. Each is a whole document
 *          load where a router link is a client move: the white frame, the
 *          shell drawn again, every script asked about again.
 * FILES    Storelib's own public files the landing and the dashboard load
 *          (the hero film, the builder mock's fonts, the hero and theme
 *          pictures, the Sites editor's vendored React and Monaco), asked
 *          for as a visitor whose sl_country cookie is stale: whether the
 *          proxy ran for it (x-request-id), whether the answer carries a
 *          Set-Cookie (a CDN never keeps one that does), and the
 *          Cache-Control the browser and the CDN are given.
 * BROWSER  the landing page in headless Chromium as a stranger: a press on
 *          the hero's "Explore marketplace" and "Start for free", counted as
 *          document loads (a new document) or client moves (same window).
 *
 * SKIP=files,browser leaves a part out. Exit 1 when a check fails.
 */
import { createRequire } from "node:module"
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const BASE = process.env.BASE || "http://127.0.0.1:3277"
const SKIP = new Set((process.env.SKIP || "").split(",").filter(Boolean))
const jsonAt = process.argv.indexOf("--json")
const out = { links: [], files: [], browser: [] }
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got)})`}`)
  if (!ok) broken++
}

/* ── LINKS ─────────────────────────────────────────────────────────────── */
const SHELL = [
  "app/(storelib)/layout.tsx",
  "app/(storelib)/(marketing)/layout.tsx",
  "app/(storelib)/app/layout.tsx",
  "components/marketing",
  "components/app",
  "components/nav",
  "components/navigation",
  "components/platform",
  "components/shared",
]
/*
  Left as documents on purpose: a link whose press is taken over by its own
  handler (the integration listing opens its sheet in place; Terms from the
  payments flow opens in the in-app sheet), and the checkout text link, whose
  #anchor is a place in Settings that only a document load scrolls to.
*/
const KEPT = [
  /components\/app\/integrations\/app-listing\.tsx:\d+ .*\/app\/integrations\?integration=/,
  /components\/app\/settings\/payments-setup-flow\.tsx:\d+ .*\/terms$/,
  /components\/app\/settings\/translation-glossary\.tsx:\d+ .*#checkout-text$/,
]
function tsxUnder(p, acc = []) {
  const s = statSync(p)
  if (s.isDirectory()) for (const f of readdirSync(p)) tsxUnder(join(p, f), acc)
  else if (p.endsWith(".tsx")) acc.push(p)
  return acc
}
console.log("\nLINKS  plain <a> to a page of ours in the shared shell")
const plain = []
for (const file of SHELL.flatMap((p) => tsxUnder(p))) {
  const src = readFileSync(file, "utf8")
  for (const m of src.matchAll(/<a\b([^>]*?)>/gs)) {
    const attrs = m[1]
    const h = attrs.match(/href=(?:"(\/[^"]*)"|\{`(\/[^`]*)`\}|\{"(\/[^"]*)"\})/)
    if (!h) continue
    if (/\bdownload\b|\btarget=|rel="external"/.test(attrs)) continue
    const href = h[1] || h[2] || h[3]
    if (href.startsWith("/api/")) continue
    const where = `${file}:${src.slice(0, m.index).split("\n").length} ${href}`
    if (KEPT.some((k) => k.test(where))) continue
    plain.push(where)
  }
}
for (const p of plain) console.log(`        ${p}`)
out.links = plain
expect(plain.length === 0, "no plain internal <a> left in the shell", `${plain.length} found`)

/* ── FILES ─────────────────────────────────────────────────────────────── */
const FILES = [
  "/marketing/hero/cinematic-1600.mp4",
  "/marketing/hero/cinematic-phone.mp4",
  "/marketing/hero/cinematic-poster-1600.webp",
  "/home/fonts/stz-instrument-500.woff2",
  "/home/fonts/stz-montserrat-400.woff2",
  "/themes/materia/creator.webp",
  "/carriers/" + (() => { try { return readdirSync("public/carriers")[0] } catch { return "x.webp" } })(),
  "/storelib-logo.webp",
  "/sites/vendor/react.js",
  "/sites/monaco/vs/loader.js",
]
if (!SKIP.has("files")) {
  console.log(`\nFILES  ${BASE}, a visitor with a stale sl_country cookie`)
  for (const path of FILES) {
    let r
    try {
      r = await fetch(`${BASE}${path}`, { headers: { cookie: "sl_country=BR", range: "bytes=0-1023" }, redirect: "manual" })
    } catch (e) {
      expect(false, `${path} answers`, String(e))
      continue
    }
    const row = {
      path,
      status: r.status,
      proxy: r.headers.has("x-request-id"),
      setCookie: r.headers.has("set-cookie"),
      cacheControl: r.headers.get("cache-control"),
    }
    await r.arrayBuffer().catch(() => null)
    out.files.push(row)
    const maxAge = Number(/max-age=(\d+)/.exec(row.cacheControl || "")?.[1] || 0)
    console.log(`        ${String(row.status).padEnd(4)} proxy=${row.proxy ? "yes" : "no "} set-cookie=${row.setCookie ? "yes" : "no "} ${row.cacheControl}   ${path}`)
    if (row.status === 404) continue /* a build without the Sites assets (scripts/build-sites-assets.mjs): nothing to judge */
    expect(!row.proxy, `${path}: served without a proxy run`)
    expect(!row.setCookie, `${path}: no Set-Cookie on a shared file`)
    expect(maxAge >= 86400, `${path}: kept by the browser at least a day`, row.cacheControl)
  }
}

/* ── BROWSER ───────────────────────────────────────────────────────────── */
if (!SKIP.has("browser")) {
  console.log(`\nBROWSER  ${BASE}/ as a stranger: the hero's links`)
  /* Playwright is preinstalled globally (NODE_PATH), not a dependency: required, since import ignores NODE_PATH. */
  const { chromium } = createRequire(import.meta.url)("playwright")
  const browser = await chromium.launch()
  for (const [label, selector] of [
    ["Explore marketplace", "a.cinematic-marketplace"],
    ["Start for free", "a.cinematic-desktop-signup"],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 240000 })
    const reject = page.getByRole("button", { name: "Reject all" })
    if (await reject.count()) await reject.first().click().catch(() => {})
    await page.evaluate(() => { window.__sameDocument = true })
    let documents = 0
    page.on("request", (q) => { if (q.resourceType() === "document" && q.frame() === page.mainFrame()) documents++ })
    const link = page.locator(selector).first()
    const href = await link.getAttribute("href")
    const t0 = Date.now()
    await link.click()
    await page.waitForURL((u) => u.pathname === new URL(href, BASE).pathname, { timeout: 60000 }).catch(() => {})
    await page.waitForLoadState("domcontentloaded").catch(() => {})
    const ms = Date.now() - t0
    const same = await page.evaluate(() => window.__sameDocument === true).catch(() => false)
    out.browser.push({ label, href, documents, sameDocument: same, ms })
    expect(same && documents === 0, `"${label}" (${href}) is a client move`, { documents, sameDocument: same, ms })
    await ctx.close()
  }
  await browser.close()
}

if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(out, null, 2))
console.log(broken ? `\n${broken} check(s) failed` : "\nall checks passed")
process.exit(broken ? 1 : 0)
