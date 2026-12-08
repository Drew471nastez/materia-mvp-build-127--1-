/**
 * ===========================================================================
 *  ROUND 73: SETTINGS > PLAN, MEASURED
 * ===========================================================================
 * The owner: in Settings > Plan the third plan card was cut on the right, a
 * sideways scroll bar showed under the cards and at some widths a card was
 * cut on the left. The cards must fit the column at every width, with no
 * scroller, and the overview (Current plan, Payment method) and Billing
 * history must line up with the cards, left and right.
 *
 * The real Settings (components/app/settings-form-new.tsx) in the real sheet
 * (components/app/settings-sheet.tsx), opened on Plan, drawn by
 * scripts/render-billing-plan-r60.tsx over a stand in for the app's shell.
 * The billing overview is stubbed here: somebody on Grow (a card on file,
 * two invoices), and somebody on Free (no card, no invoices, the longest
 * button label, "Upgrade to Grow", on the purple button). In headless
 * Chromium, at 1920, 1440, 1280, 1200, 1154, 1153, 1114, 1024, 768, 390 and 320
 * wide (1154 is the narrowest window with three across, 800px of row since the owner, 2026-12, when "Upgrade to Grow" was cut at 760; 1153
 * the widest with one under another),
 * it measures:
 *
 *   PAGE       document scrollWidth against innerWidth, and the sheet's own
 *              scroller's scrollWidth against its clientWidth
 *   ROW        the cards' row is not a scroller (scrollWidth == clientWidth,
 *              overflow-x not auto or scroll)
 *   CARDS      every card inside the billing column, and every element in
 *              a card inside that card (nothing cut), no button label cut
 *              off, the price on one line
 *   EDGES      the overview's and the history's left and right against the
 *              card row's (within half a pixel)
 *
 *   node scripts/check-plans-layout-r73.mjs        (WIDTHS=1280,390 for some)
 * Prints a table and a JSON report; exits 1 when anything fails.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { appCss, interFaces } from "./probe-css.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const root = process.cwd()
const WIDTHS = (process.env.WIDTHS || "1920,1440,1280,1200,1154,1153,1114,1024,768,390,320").split(",").map(Number)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}

const stubs = mkdtempSync(join(tmpdir(), "storelib-plans-r73-"))
const shots = process.env.SHOTS_DIR || join(stubs, "shots")
mkdirSync(shots, { recursive: true })

writeFileSync(join(stubs, "navigation.js"), `const router = { push: (h) => (window.__nav ||= []).push(h), replace: (h) => (window.__nav ||= []).push(h), prefetch() {}, back() {}, refresh() {} }
export const useRouter = () => router
export const usePathname = () => location.pathname
export const useSearchParams = () => new URLSearchParams(location.search)
export const useParams = () => ({})
export const redirect = () => {}
export const notFound = () => {}
`)
writeFileSync(join(stubs, "link.jsx"), `import React from "react"
export default React.forwardRef(function Link({ href, children, prefetch, scroll, replace, ...rest }, ref) {
  return React.createElement("a", { href: typeof href === "string" ? href : "#", ref, ...rest, onClick: (e) => { rest.onClick && rest.onClick(e); e.preventDefault() } }, children)
})
`)
writeFileSync(join(stubs, "image.jsx"), `import React from "react"
export default function Image({ src, alt, fill, sizes, priority, quality, placeholder, blurDataURL, unoptimized, loader, ...rest }) { const s = typeof src === "object" && src ? src.src : src; return React.createElement("img", { src: s, alt, style: fill ? { position: "absolute", inset: 0, width: "100%", height: "100%" } : undefined, ...rest }) }
`)
writeFileSync(join(stubs, "supabase.js"), `const q = new Proxy(function () {}, { get: (_, k) => k === "then" ? (r) => r({ data: null, error: null }) : q, apply: () => q })
export function createClient() { return { auth: { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) }, from: () => q, storage: { from: () => q }, channel: () => ({ on() { return this }, subscribe() { return this } }), removeChannel() {} } }
export function isNativePlatform() { return false }
`)

const { build } = await import("esbuild")
const compiled = (p) => join(root, "node_modules/next/dist/compiled", p)
await build({
  entryPoints: [join(root, "scripts/render-billing-plan-r60.tsx")],
  bundle: true,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: {
    "@": ".",
    react: compiled("react"),
    "react-dom": compiled("react-dom"),
    "next/navigation": join(stubs, "navigation.js"),
    "@/lib/supabase/client": join(stubs, "supabase.js"),
    "next/link": join(stubs, "link.jsx"),
    "next/image": join(stubs, "image.jsx"),
  },
  banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
  loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".webp": "dataurl", ".jpg": "dataurl" },
  outfile: join(stubs, "app.js"),
  logLevel: "error",
  absWorkingDir: root,
  nodePaths: [join(root, "node_modules")],
})
const js = readFileSync(join(stubs, "app.js"), "utf8")
const css = await appCss(root)
const inter = interFaces(root).replace(/url\(file:\/\//g, "url(http://probe.test/__file")
if (!inter) console.log("note  no Inter build found: text is measured in the system's Inter where it is installed (fc-list), else the fallback face")
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${inter}</style><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif}</style></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`

/* Somebody on Grow, a card on file, two invoices. */
const PLANS = [
  { id: "free", name: "Free", price_cents: 0, billing_period: null, features: [] },
  { id: "growth", name: "Grow", price_cents: 1900, billing_period: "month", features: [] },
  { id: "pro", name: "Pro", price_cents: 9900, billing_period: "month", features: [] },
]
const invoice = (n, day) => ({ id: `in_${n}`, stripe_invoice_id: `in_${n}`, amount_cents: 1900, status: "paid", invoice_pdf_url: null, hosted_invoice_url: null, period_start: `2026-${day}T00:00:00Z`, period_end: null, created_at: `2026-${day}T00:00:00Z`, description: "Grow" })
const ON_GROW = {
  plans: PLANS,
  currentPlan: PLANS[1],
  subscription: { id: "sub_1", status: "active", plan_id: "growth", cancel_at_period_end: false, current_period_end: "2026-12-23T00:00:00Z", pending_plan_id: null },
  invoices: [invoice(1, "10-23"), invoice(2, "11-23")],
  paymentMethod: { stripe_payment_method_id: "pm_1", card_brand: "visa", card_last4: "4242", card_exp_month: 4, card_exp_year: 2029, is_default: true },
  canManage: true,
}
const ON_FREE = { ...ON_GROW, currentPlan: PLANS[0], subscription: null, invoices: [], paymentMethod: null }
let OVERVIEW = ON_GROW

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--font-render-hinting=none"] })

async function open(viewport) {
  const phone = viewport.width < 768
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
  const page = await context.newPage()
  await page.route("**/*", (route) => {
    const u = route.request().url()
    if (u.startsWith("http://probe.test/__file")) return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(decodeURIComponent(u.slice("http://probe.test/__file".length))) })
    if (u.startsWith("http://probe.test/api/billing/overview")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(OVERVIEW) })
    if (u.startsWith("http://probe.test/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    if (u.startsWith("http://probe.test/")) {
      const pub = join(root, "public", decodeURIComponent(new URL(u).pathname))
      if (/\.(png|svg|webp|jpg|ico)$/.test(pub) && existsSync(pub)) return route.fulfill({ status: 200, body: readFileSync(pub) })
      return route.fulfill({ status: 200, contentType: "text/html", body: html })
    }
    if (u.startsWith("data:")) return route.continue()
    return route.fulfill({ status: 404, body: "" })
  })
  await page.goto("http://probe.test/app/settings?tab=billing", { waitUntil: "load" })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForSelector("[data-billing-history]", { timeout: 10000 }).catch(() => {})
  await sleep(900)
  return { page, context }
}

const MEASURE = () => {
  const box = (el) => {
    const b = el.getBoundingClientRect()
    return { left: Math.round(b.left * 10) / 10, right: Math.round(b.right * 10) / 10, top: b.top, bottom: b.bottom, w: Math.round(b.width * 10) / 10 }
  }
  const row = document.querySelector("[data-billing-plans] [data-plan-cards]")
  const column = document.querySelector("[data-billing-column]")
  const cards = [...document.querySelectorAll("[data-billing-plans] [data-plan-card]")]
  const cardBoxes = cards.map(box)
  const rowEdges = cardBoxes.length ? { left: Math.min(...cardBoxes.map((c) => c.left)), right: Math.max(...cardBoxes.map((c) => c.right)) } : null
  const col = column ? box(column) : null
  /* Anything in a card that pokes out of it, measured on what is laid out (a TextSwap's resting copy is drawn at opacity 0 but sits in the same cell). */
  const cut = []
  cards.forEach((card, i) => {
    const cb = card.getBoundingClientRect()
    for (const el of card.querySelectorAll("*")) {
      const b = el.getBoundingClientRect()
      if (b.width === 0 || b.height === 0) continue
      if (b.left < cb.left - 0.5 || b.right > cb.right + 0.5) cut.push({ card: card.getAttribute("data-plan-card"), el: el.tagName.toLowerCase() + (el.getAttribute("data-plan-pill") !== null ? "[pill]" : ""), left: Math.round(b.left), right: Math.round(b.right), cardLeft: Math.round(cb.left), cardRight: Math.round(cb.right) })
    }
    if (col && (cb.left < col.left - 0.5 || cb.right > col.right + 0.5)) cut.push({ card: card.getAttribute("data-plan-card"), outOfColumn: true, left: cb.left, right: cb.right, col })
    if (cb.left < -0.5 || cb.right > innerWidth + 0.5) cut.push({ card: card.getAttribute("data-plan-card"), outOfWindow: true, left: cb.left, right: cb.right })
  })
  const labels = [...document.querySelectorAll("[data-billing-plans] [data-plan-action]")]
    .filter((b) => b.getBoundingClientRect().width > 0)
    .map((b) => {
      const span = b.querySelector("span.truncate") || b
      return { text: span.textContent.trim(), cut: span.scrollWidth > span.clientWidth + 0.5 }
    })
  const prices = [...document.querySelectorAll("[data-billing-plans] [data-plan-price]")].map((p) => {
    const b = p.getBoundingClientRect()
    return Math.round(b.height)
  })
  const overview = document.querySelector("[data-billing-overview]")
  const history = document.querySelector("[data-billing-history]")
  const sc = document.querySelector("[data-settings-sheet-scroll]")
  const rs = row ? getComputedStyle(row) : null
  return {
    doc: { scroll: document.documentElement.scrollWidth, win: innerWidth },
    sheet: sc ? { scroll: sc.scrollWidth, client: sc.clientWidth } : null,
    row: row ? { scroll: row.scrollWidth, client: row.clientWidth, overflowX: rs.overflowX, columns: rs.gridTemplateColumns.split(" ").length, display: rs.display } : null,
    column: col ? { left: col.left, right: col.right, w: col.w } : null,
    cards: cardBoxes.map((c) => c.w),
    rowEdges,
    overview: overview ? box(overview) : null,
    history: history ? box(history) : null,
    cut,
    labels,
    priceHeights: prices,
  }
}

const report = {}
const table = []
for (const [who, overview] of [["grow", ON_GROW], ["free", ON_FREE]]) for (const width of WIDTHS) {
  OVERVIEW = overview
  const phone = width < 768
  const vp = { width, height: phone ? 800 : width <= 1024 ? 1000 : 900 }
  console.log(`\n── ${width}px, on ${who} ──`)
  const { page, context } = await open(vp)
  const m = await page.evaluate(MEASURE)
  report[`${who}-${width}`] = m
  if (process.env.SHOTS_DIR) {
    await page.evaluate(() => {
      const sc = document.querySelector("[data-settings-sheet-scroll]")
      const h = document.querySelector("[data-billing-plans]")
      if (sc && h) sc.scrollTop += h.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8
    })
    await sleep(300)
    await page.screenshot({ path: join(shots, `plans-${who}-${width}.png`), fullPage: false })
    await page.evaluate(() => {
      const sc = document.querySelector("[data-settings-sheet-scroll]")
      const h = document.querySelector("[data-billing-overview]")
      if (sc && h) sc.scrollTop += h.getBoundingClientRect().top - sc.getBoundingClientRect().top - 240
    })
    await sleep(300)
    await page.screenshot({ path: join(shots, `plans-${who}-${width}-overview.png`), fullPage: false })
  }
  await context.close()

  expect(m.doc.scroll <= m.doc.win, "no sideways page scroll (document)", m.doc)
  expect(!m.sheet || m.sheet.scroll <= m.sheet.client, "no sideways scroll in the settings sheet", m.sheet)
  expect(!!m.row && m.row.scroll <= m.row.client && m.row.overflowX !== "auto" && m.row.overflowX !== "scroll", "the cards' row is not a scroller", m.row)
  expect(m.cards.length === 3, "three plan cards", m.cards)
  expect(m.cut.length === 0, "nothing in a card is cut: every card inside the column and the window, every element inside its card", m.cut.slice(0, 4))
  expect(m.labels.every((l) => !l.cut), "no button label cut off", m.labels)
  const oneLine = Math.max(...m.priceHeights) - Math.min(...m.priceHeights) <= 1
  expect(oneLine, "every price on one line, the same height on all three", m.priceHeights)
  const eq = (a, b) => a && b && Math.abs(a.left - b.left) <= 0.5 && Math.abs(a.right - b.right) <= 0.5
  expect(eq(m.overview, m.rowEdges), "the overview's left and right are the card row's", { overview: m.overview && [m.overview.left, m.overview.right], row: m.rowEdges && [m.rowEdges.left, m.rowEdges.right] })
  expect(eq(m.history, m.rowEdges), "the history's left and right are the card row's", { history: m.history && [m.history.left, m.history.right], row: m.rowEdges && [m.rowEdges.left, m.rowEdges.right] })
  table.push({
    who,
    width,
    docScroll: `${m.doc.scroll}/${m.doc.win}`,
    rowScroll: m.row ? `${m.row.scroll}/${m.row.client}` : "-",
    columns: m.row?.columns,
    cards: m.cards.join(", "),
    row: m.rowEdges ? `${m.rowEdges.left}..${m.rowEdges.right}` : "-",
    overview: m.overview ? `${m.overview.left}..${m.overview.right}` : "-",
    history: m.history ? `${m.history.left}..${m.history.right}` : "-",
    cut: m.cut.length,
  })
}

await browser.close()
rmSync(stubs, { recursive: true, force: true })
console.log("")
console.table(table)
if (process.env.JSON) console.log(JSON.stringify(report, null, 1))
if (broken) {
  console.log(`\n${broken} expectation(s) failed`)
  process.exit(1)
}
console.log("\nall expectations met")
