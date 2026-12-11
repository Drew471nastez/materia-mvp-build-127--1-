/**
 * ===========================================================================
 *  ROUND 89: WHAT A BUYER SEES WITH LONG, REAL DATA, MEASURED
 * ===========================================================================
 * Every checkout scripts/render-checkout-r89.tsx draws (a paid product with
 * nine options, a free one, a membership, a website's cart, a shipped order)
 * with German titles, a word with no place to break, a long shop name, 99 of
 * a line and prices in the millions, in euros and yen, at 320, 375, 390, 768
 * and 1280 wide, in headless Chromium:
 *
 *   SIDEWAYS  the page never scrolls sideways
 *   EDGES     no text box, button or field reaches past the screen's edge
 *   CLIPPED   no text is cut off by its own box without an ellipsis
 *   PAY       the Pay button sits inside the screen's width
 *
 *   PROBE_CSS=source ONLY=site WIDTHS=320 node scripts/check-buyer-visual-r89.mjs
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { appCss } from "./probe-css.mjs"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const root = process.cwd()
const css = await appCss(root)
const stubs = join(root, ".buyer-visual-r89-probe")
mkdirSync(stubs, { recursive: true })
const shots = process.env.SHOTS_DIR || join(mkdtempSync(join(tmpdir(), "storelib-buyer-r89-")), "shots")
mkdirSync(shots, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(",").map(Number) : [320, 375, 390, 768, 1280]
const CURS = process.env.CURS ? process.env.CURS.split(",") : ["EUR", "JPY"]
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined || ok ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  writeFileSync(join(stubs, "navigation.js"), `const router = { push() {}, replace() {}, prefetch() {}, back() {}, refresh() {} }
export const usePathname = () => "/checkout"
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
  /* Stripe's elements as plain boxes; a card that is declined when confirmed. */
  writeFileSync(join(stubs, "stripe.jsx"), `import React from "react"
const box = (h, label) => React.createElement("div", { "data-stripe-standin": label, style: { height: h, border: "1px dashed #c9c9c9", borderRadius: 8, display: "grid", placeItems: "center", color: "#9a9a9a", fontSize: 12 } }, label)
const declined = { type: "card_error", code: "card_declined", decline_code: "generic_decline", message: "Your card was declined." }
const stripe = {
  confirmPayment: async () => ({ error: declined }),
  confirmSetup: async () => ({ error: declined }),
  retrievePaymentIntent: async () => ({ paymentIntent: { status: "requires_payment_method" } }),
}
export const Elements = ({ children }) => children
export const useStripe = () => stripe
export const useElements = () => ({ submit: async () => ({}), getElement: () => null })
export function ExpressCheckoutElement({ onReady }) {
  React.useEffect(() => { onReady && onReady({ availablePaymentMethods: { googlePay: true, applePay: true } }) }, [])
  return React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 } }, box(55, "Stripe wallet button"), box(55, "Stripe wallet button"))
}
export function PaymentElement({ onReady }) {
  React.useEffect(() => { onReady && onReady() }, [])
  return box(260, "Stripe Payment Element (tiles and card fields)")
}
export const CardElement = () => box(20, "card")
export const EmbeddedCheckout = () => null
export const EmbeddedCheckoutProvider = ({ children }) => children
`)
  writeFileSync(join(stubs, "stripe-js.js"), `export const loadStripe = () => Promise.resolve({})\n`)
  const { build } = await import("esbuild")
  await build({
    entryPoints: [join(root, "scripts/render-checkout-r89.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY": '"pk_test_probe"' },
    alias: {
      "@": ".",
      "next/navigation": "./.buyer-visual-r89-probe/navigation.js",
      "next/link": "./.buyer-visual-r89-probe/link.jsx",
      "next/image": "./.buyer-visual-r89-probe/image.jsx",
      "@stripe/react-stripe-js": "./.buyer-visual-r89-probe/stripe.jsx",
      "@stripe/stripe-js/pure": "./.buyer-visual-r89-probe/stripe-js.js",
      "@stripe/stripe-js": "./.buyer-visual-r89-probe/stripe-js.js",
    },
    banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
    loader: { ".css": "empty" },
    outfile: join(stubs, "app.js"),
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
  })
  const js = readFileSync(join(stubs, "app.js"), "utf8")
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif}</style></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`

  /* What sticks out or is cut off: text-bearing leaves, buttons, fields and pictures. */
  const measure = () => {
    const W = document.documentElement.clientWidth
    const seen = (el) => {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return false
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a)
        if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false
        if (a !== el && /(auto|scroll)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth) return false
        if (a !== el && cs.position === "fixed" && a.getBoundingClientRect().right <= 0) return false
      }
      return true
    }
    const name = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} "${(el.innerText || el.value || el.getAttribute("aria-label") || "").trim().slice(0, 40)}"`
    const all = [...document.querySelectorAll("main *, aside *, header *, [data-checkout-split] *, body > div *")]
    const cands = all.filter((el) => {
      if (/^(svg|path|g|circle|rect|line|polyline|polygon|use|defs|clippath|lineargradient|stop|mask)$/i.test(el.tagName)) return false
      if (el.closest("[data-stripe-standin]")) return false
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      return own || /^(BUTTON|INPUT|SELECT|TEXTAREA|IMG|A)$/.test(el.tagName)
    })
    const out = []
    const clipped = []
    for (const el of new Set(cands)) {
      if (!seen(el)) continue
      const r = el.getBoundingClientRect()
      if ((r.right > W + 1 || r.left < -1) && !el.parentElement.closest("[class*=truncate]")) out.push({ el: name(el), left: Math.round(r.left), right: Math.round(r.right), W })
      const cs = getComputedStyle(el)
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (own && el.clientWidth > 2 && cs.textOverflow !== "ellipsis" && !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
        let clip = null
        for (let a = el; a && a !== document.body; a = a.parentElement) {
          const acs = getComputedStyle(a)
          if (acs.textOverflow === "ellipsis" || acs.webkitLineClamp !== "none") { clip = null; break }
          if (/(hidden|clip)/.test(acs.overflowX)) {
            const ar = a.getBoundingClientRect()
            if (r.right > ar.right + 1 || r.left < ar.left - 1) clip = { by: name(a), boxRight: Math.round(ar.right), textRight: Math.round(r.right) }
            break
          }
        }
        if (clip) clipped.push({ el: name(el), ...clip })
        if (el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(cs.overflowX) && cs.webkitLineClamp === "none") clipped.push({ el: name(el), scrollW: el.scrollWidth, clientW: el.clientWidth })
      }
    }
    const pay = document.querySelector("[data-pay]")
    const pr = pay?.getBoundingClientRect()
    return { scrollW: document.documentElement.scrollWidth, W, out: out.slice(0, 8), outN: out.length, clipped: clipped.slice(0, 8), clippedN: clipped.length, pay: pr ? { left: Math.round(pr.left), right: Math.round(pr.right) } : null }
  }

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  const summary = []
  for (const which of ["product", "free", "membership", "site", "physical"]) {
    if (ONLY && !ONLY.includes(which)) continue
    for (const cur of which === "membership" || which === "free" ? [CURS[0]] : CURS) {
      for (const w of WIDTHS) {
        const label = `${which} ${cur} @ ${w}`
        console.log(`\n${label}`)
        const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 760 : 900 }, ...(w < 700 ? { isMobile: true, hasTouch: true } : {}) })
        const p = await ctx.newPage()
        const errors = []
        p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
        await p.route("**/*", async (r) => {
          const req = r.request()
          const url = req.url()
          if (url.startsWith("https://storelib.test/checkout")) return r.fulfill({ status: 200, contentType: "text/html", body: html })
          if (url.startsWith("https://storelib.test/api/")) {
            const path = new URL(url).pathname
            let body = {}
            try {
              body = JSON.parse(req.postData() || "{}")
            } catch {}
            if (path === "/api/checkout/stripe-session") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ clientSecret: "pi_probe_secret_x", paymentIntentId: "pi_probe" }) })
            if (/quote/.test(path) || body.action === "quote") {
              const quote = await p.evaluate(() => window.__quote)
              return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(quote) })
            }
            return r.fulfill({ status: 200, contentType: "application/json", body: "{}" })
          }
          return r.abort()
        })
        await p.goto(`https://storelib.test/checkout?which=${which}&cur=${cur}${process.env.WORD ? "&word=" + encodeURIComponent(process.env.WORD) : ""}`, { waitUntil: "domcontentloaded" })
        try {
          await p.waitForSelector("[data-pay]", { timeout: 15000 })
        } catch {
          expect(false, "PAGE: Pay is drawn", { errors })
          await ctx.close()
          continue
        }
        await sleep(700)
        /* Open the order summary on a phone, so its lines are measured too. */
        await p.evaluate(() => {
          const t = document.querySelector("[data-summary-toggle]")
          const o = document.querySelector("#checkout-order")
          if (t && t.getBoundingClientRect().height > 0 && o && !o.hasAttribute("data-open")) t.click()
        })
        await sleep(500)
        const m = await p.evaluate(measure)
        if (process.env.FIND) console.log(await p.evaluate(`(${process.env.FIND})()`))
        await p.screenshot({ path: join(shots, `${which}-${cur}-${w}.png`), fullPage: true })
        expect(m.scrollW <= m.W, `SIDEWAYS: the page does not scroll sideways`, { scrollW: m.scrollW, W: m.W })
        expect(m.outN === 0, `EDGES: nothing past the screen's edge`, m.out)
        expect(m.clippedN === 0, `CLIPPED: no text cut off without an ellipsis`, m.clipped)
        expect(!!m.pay && m.pay.left >= 0 && m.pay.right <= m.W, `PAY: inside the screen`, m.pay)
        expect(errors.length === 0, "no page errors", errors)
        summary.push({ label, sideways: m.scrollW - m.W, out: m.outN, clipped: m.clippedN })
        await ctx.close()
      }
    }
  }
  await browser.close()
  console.log("\n" + summary.map((s) => `${s.label.padEnd(26)} sideways ${s.sideways}  out ${s.out}  clipped ${s.clipped}`).join("\n"))
} finally {
  rmSync(stubs, { recursive: true, force: true })
}
console.log(`\nscreenshots: ${shots}`)
if (broken) {
  console.log(`\n${broken} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
