/**
 * ===========================================================================
 *  ROUND 78: THE CHECKOUT IN SHOPIFY'S SHAPE, MEASURED
 * ===========================================================================
 * Storelib's own checkout and a membership's (scripts/render-checkout-r78.tsx),
 * drawn by their real components in headless Chromium at 1440 x 900 and on a
 * 390 x 844 phone, with a screenshot of each into SHOTS_DIR:
 *
 *   SPLIT     the form on white at the left, at most 520px wide; the order on
 *             a #f5f5f5 panel at the right that runs the page's full height
 *             behind a hairline; on a phone a "Show order summary" bar with
 *             the total, folded, and the form the full width
 *   BAR       a white bar on one hairline, the store at the left, the bag at
 *             the right
 *   FIELDS    56px, an 8px corner, a 1px #d9d9d9 border; the label inside the
 *             box, in the middle while it is empty and small at the top once
 *             it is focused; the focus ring in the accent blue
 *   SECTIONS  headings 20px; "All transactions are secure and encrypted."
 *   PAY       64px, an 8px corner, the accent blue
 *   ORDER     a 64px picture with the quantity badge on its corner; the code
 *             field with Apply inside it, greyed until something is typed;
 *             Total with the currency code before the amount
 *   PAGE      nothing scrolls sideways; the layout shift while it arrives
 *             (CLS) stays under 0.02
 *
 * Stripe's own iframes are out of reach from the sandbox: @stripe/react-stripe-js
 * and @stripe/stripe-js are stood in for by plain boxes (.checkout-r78-probe),
 * so their insides (the Appearance API's fields) are not measured here.
 *
 *   PROBE_CSS=source SHOTS_DIR=/tmp/shots node scripts/check-checkout-r78.mjs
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
const stubs = join(root, ".checkout-r78-probe")
mkdirSync(stubs, { recursive: true })
const shots = process.env.SHOTS_DIR || join(mkdtempSync(join(tmpdir(), "storelib-checkout-r78-")), "shots")
mkdirSync(shots, { recursive: true })
const TAG = process.env.TAG || "after"
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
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
  /* Stripe's elements as plain boxes at the sizes Stripe draws them, each saying it is ready. */
  writeFileSync(join(stubs, "stripe.jsx"), `import React from "react"
const box = (h, label, extra) => React.createElement("div", { "data-stripe-standin": label, style: { height: h, border: "1px dashed #c9c9c9", borderRadius: 8, display: "grid", placeItems: "center", color: "#9a9a9a", fontSize: 12, ...extra } }, label)
export const Elements = ({ children }) => children
export const useStripe = () => ({})
export const useElements = () => ({ submit: async () => ({}) })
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
    entryPoints: [join(root, "scripts/render-checkout-r78.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY": '"pk_test_probe"' },
    alias: {
      "@": ".",
      "next/navigation": "./.checkout-r78-probe/navigation.js",
      "next/link": "./.checkout-r78-probe/link.jsx",
      "next/image": "./.checkout-r78-probe/image.jsx",
      "@stripe/react-stripe-js": "./.checkout-r78-probe/stripe.jsx",
      "@stripe/stripe-js/pure": "./.checkout-r78-probe/stripe-js.js",
      "@stripe/stripe-js": "./.checkout-r78-probe/stripe-js.js",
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

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  for (const which of ["product", "membership"]) {
    for (const [label, vp] of [
      ["1440", { viewport: { width: 1440, height: 900 } }],
      ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
    ]) {
      console.log(`\n${which} @ ${label}`)
      const ctx = await browser.newContext(vp)
      const p = await ctx.newPage()
      const errors = []
      p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
      await p.addInitScript(() => {
        window.__cls = 0
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value
        }).observe({ type: "layout-shift", buffered: true })
      })
      await p.route("**/*", (r) => {
        const url = r.request().url()
        if (url.startsWith("https://storelib.test/checkout")) return r.fulfill({ status: 200, contentType: "text/html", body: html })
        if (url.startsWith("https://storelib.test/api/")) return r.fulfill({ status: 200, contentType: "application/json", body: "{}" })
        return r.abort()
      })
      await p.goto(`https://storelib.test/checkout?which=${which}`, { waitUntil: "domcontentloaded" })
      await p.waitForSelector("[data-pay]", { timeout: 15000 })
      await sleep(900)
      const m = await p.evaluate(() => {
        const px = (el, prop) => (el ? parseFloat(getComputedStyle(el)[prop]) : null)
        const rect = (el) => (el ? el.getBoundingClientRect() : null)
        const aside = document.querySelector("[data-summary]")
        const main = document.querySelector("[data-checkout-split] main")
        const form = main?.firstElementChild
        const inputs = [...document.querySelectorAll("main input.ck-input, main select.ck-input")].filter((i) => i.getBoundingClientRect().height > 0)
        const bar = document.querySelector("[data-checkout-bar], header")
        const pay = document.querySelector("[data-pay]")
        const h2 = document.querySelector("main h2")
        const toggle = document.querySelector("[data-summary-toggle]")
        return {
          scrollW: document.documentElement.scrollWidth,
          innerW: innerWidth,
          asideBg: aside && getComputedStyle(aside).backgroundColor,
          asideBorderL: aside && getComputedStyle(aside).borderLeftWidth + " " + getComputedStyle(aside).borderLeftColor,
          asideX: Math.round(rect(aside)?.left ?? -1),
          asideTop: Math.round(rect(aside)?.top ?? -1),
          asideBottom: Math.round(rect(aside)?.bottom ?? -1),
          docH: document.documentElement.scrollHeight,
          viewH: innerHeight,
          mainX: Math.round(rect(main)?.left ?? -1),
          formW: Math.round(rect(form)?.width ?? -1),
          formX: Math.round(rect(form)?.left ?? -1),
          inputH: [...new Set(inputs.map((i) => Math.round(i.getBoundingClientRect().height)))],
          inputR: [...new Set(inputs.map((i) => getComputedStyle(i).borderTopLeftRadius))],
          inputBorder: [...new Set(inputs.map((i) => getComputedStyle(i).borderTopColor + " " + getComputedStyle(i).borderTopWidth))],
          inputs: inputs.length,
          barBorder: bar && getComputedStyle(bar).borderBottomWidth + " " + getComputedStyle(bar).borderBottomColor,
          barShadow: bar && getComputedStyle(bar).boxShadow,
          bag: !!document.querySelector("[data-checkout-bar] [data-continue] svg, header [data-continue] svg"),
          payH: Math.round(rect(pay)?.height ?? -1),
          payR: pay && getComputedStyle(pay).borderTopLeftRadius,
          payBg: pay && getComputedStyle(pay).backgroundColor,
          h2: px(h2, "fontSize"),
          secure: document.querySelector("[data-secure-line]")?.textContent ?? null,
          toggleShown: !!toggle && toggle.getBoundingClientRect().height > 0,
          toggleText: toggle?.textContent ?? null,
          orderOpen: document.querySelector("#checkout-order")?.hasAttribute("data-open") ?? null,
          picture: Math.round(rect(document.querySelector("[data-line-picture]"))?.width ?? -1),
          badge: document.querySelector("[data-qty-badge]") ? getComputedStyle(document.querySelector("[data-qty-badge]")).backgroundColor : null,
          apply: document.querySelector("[data-promo-apply]") ? { disabled: document.querySelector("[data-promo-apply]").disabled } : null,
          totalCurrency: document.querySelector("[data-total-currency]")?.textContent ?? null,
          or: !!document.querySelector("[data-or]"),
          expressHeading: document.querySelector("[data-express-heading]")?.textContent ?? null,
          cls: Math.round(window.__cls * 1000) / 1000,
          wideOnes: [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > 391).slice(0, 4).map((el) => el.tagName + "." + String(el.className).slice(0, 80) + " " + Math.round(el.getBoundingClientRect().right)),
        }
      })
      const wide = label === "1440"
      expect(m.scrollW <= m.innerW && m.innerW === vp.viewport.width, "PAGE: nothing scrolls sideways, and the page is the screen's width", { scrollW: m.scrollW, innerW: m.innerW, wider: label === "390" ? m.wideOnes : undefined })
      expect(m.cls < 0.02, "PAGE: CLS while it arrives under 0.02", m.cls)
      expect(m.asideBg === "rgb(245, 245, 245)", "SPLIT: the order on #f5f5f5", m.asideBg)
      if (wide) {
        expect(m.asideX === 720 && m.mainX === 0, "SPLIT: the form at the left, the order from the middle to the right", { asideX: m.asideX, mainX: m.mainX })
        expect(m.asideBorderL.startsWith("1px"), "SPLIT: a hairline between the halves", m.asideBorderL)
        expect(m.asideBottom >= m.viewH - 1, "SPLIT: the grey panel runs the full height", { bottom: m.asideBottom, viewH: m.viewH })
        expect(m.formW === 520 && m.formX + m.formW === 720 - 38, "SPLIT: the form 520px wide, 38px from the middle", { formW: m.formW, formX: m.formX })
        expect(!m.toggleShown, "SPLIT: no Show order summary bar on a computer", m.toggleShown)
      } else {
        /* A membership with a monthly and a yearly price keeps its order open: the choice between them is in it.
           Changed on purpose (round 79): Storelib's own checkout is open too as the page arrives, as before round 78 (the tip and the code are in it); the bar still folds it. */
        if (which === "membership" || which === "product") expect(m.toggleShown && /Hide order summary/.test(m.toggleText || "") && m.orderOpen === true, "SPLIT: a membership with a billing choice shows its order open, with Hide order summary", m.toggleText)
        else expect(m.toggleShown && /Show order summary/.test(m.toggleText || "") && m.orderOpen === false, "SPLIT: a phone folds the order into Show order summary, with the total", m.toggleText)
        expect(m.formW === m.innerW - 40, "SPLIT: the form takes the phone's width less 20px each side", { formW: m.formW, innerW: m.innerW })
      }
      expect(m.barBorder?.startsWith("1px") && m.barShadow === "none", "BAR: a hairline, no shadow", { border: m.barBorder, shadow: m.barShadow })
      if (which === "product") expect(m.bag, "BAR: the bag at the right")
      /* Changed on purpose (round 80): Shopify's field, 48px, a 10px corner, #dedede (scripts/check-checkout-inputs-r80.mjs). */
      expect(m.inputs > 0 && m.inputH.length === 1 && m.inputH[0] === 48, "FIELDS: 48px", m.inputH)
      expect(m.inputR.join() === "10px", "FIELDS: a 10px corner", m.inputR)
      expect(m.inputBorder.join() === "rgb(222, 222, 222) 1px", "FIELDS: a 1px #dedede border", m.inputBorder)
      expect(m.payH === 64 && m.payR === "8px" && m.payBg === "rgb(37, 99, 235)", "PAY: 64px, 8px corner, blue", { h: m.payH, r: m.payR, bg: m.payBg })
      expect(m.h2 === 20, "SECTIONS: headings 20px", m.h2)
      if (which === "product") {
        expect(m.secure === "All transactions are secure and encrypted.", "SECTIONS: the secure line under Payment", m.secure)
        expect(m.or && m.expressHeading === "Express checkout", "EXPRESS: the heading, the row, OR", { or: m.or, heading: m.expressHeading })
        if (wide) {
          expect(m.picture === 64 && m.badge === "rgb(26, 26, 26)", "ORDER: a 64px picture with the dark quantity badge", { picture: m.picture, badge: m.badge })
          expect(m.apply?.disabled === true, "ORDER: Apply sits in the code field, greyed until a code is typed", m.apply)
          expect(/^[A-Z]{3}$/.test(m.totalCurrency || ""), "ORDER: the currency code before the total", m.totalCurrency)
        }
      }
      /* The label inside the field: in the middle while empty, small at the top once focused. */
      const float = await p.evaluate(async () => {
        const input = document.querySelector("main .ck-field > input.ck-input")
        const label = input?.parentElement.querySelector(".ck-label")
        if (!input || !label) return null
        const at = () => Math.round(label.getBoundingClientRect().top - input.getBoundingClientRect().top)
        const size = () => Math.round(label.getBoundingClientRect().height)
        const empty = { top: at(), h: size() }
        input.focus()
        await new Promise((r) => setTimeout(r, 300))
        const focused = { top: at(), h: size(), ring: getComputedStyle(input).boxShadow, border: getComputedStyle(input).borderTopColor }
        input.blur()
        return { empty, focused }
      })
      expect(!!float && float.empty.top > float.focused.top && float.focused.top <= 10, "FIELDS: the label floats from the middle to the top on focus", float && { empty: float.empty, focused: { top: float.focused.top, h: float.focused.h } })
      expect(!!float && float.focused.border === "rgb(37, 99, 235)" && /rgb\(37, 99, 235\)/.test(float.focused.ring), "FIELDS: the focus ring is blue", float && { border: float.focused.border, ring: float.focused.ring })
      if (!wide) {
        await p.click("[data-summary-toggle]")
        await sleep(500)
        const open = await p.evaluate(() => ({ open: document.querySelector("#checkout-order")?.hasAttribute("data-open"), text: document.querySelector("[data-summary-toggle]")?.textContent }))
        const wasOpen = which === "membership" || which === "product"
        expect(open.open === !wasOpen && (wasOpen ? /Show order summary/ : /Hide order summary/).test(open.text || ""), "SPLIT: the bar opens and folds the order", open)
        await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}-summary-open.png`), fullPage: true })
        await p.click("[data-summary-toggle]")
        await sleep(450)
      }
      await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}.png`), fullPage: true })
      expect(errors.length === 0, "no page errors", errors)
      await ctx.close()
    }
  }
  await browser.close()
} finally {
  rmSync(stubs, { recursive: true, force: true })
}
console.log(`\nscreenshots: ${shots}`)
if (broken) {
  console.log(`\n${broken} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
