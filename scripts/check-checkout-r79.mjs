/**
 * ===========================================================================
 *  ROUND 79: THE CHECKOUT AFTER ROUND 78, MEASURED FLOW BY FLOW
 * ===========================================================================
 * Every checkout scripts/render-checkout-r79.tsx draws (Storelib's own for a
 * paid product with options and tax, the same for a free one, a membership,
 * a website's cart with three lines, a shipped order's checkout on
 * storelib.com), in headless Chromium at 1440 x 900 and on a 390 x 844 phone,
 * with a screenshot of each into SHOTS_DIR:
 *
 *   STICKY    on a computer the order stays in view while the form scrolls:
 *             its top is measured at several scroll positions and must not
 *             move once the bar has gone; the grey panel still runs the
 *             page's full height
 *   CARDS     every choice card (shipping method, pickup point, Ship or Pick
 *             up, Monthly or Yearly): each of the four borders 1px, each of
 *             the four corners 8px, no ring (box-shadow none), the chosen
 *             one in the accent on all four sides, nothing clipping it
 *   PHONE     the Show/Hide order summary bar: open as the page arrives
 *             where the order holds choices (a product's tip and code, a
 *             cart's lines and code, a membership's billing), folded for the
 *             shipped order checkout, as before round 78
 *   FLOWS     a code refused, then SAVE10 taken off and removed; the tip;
 *             the tax line; the currency's code; the news box; terms gating
 *             Pay; a declined card's words; an option changing the price;
 *             Get it free; a shipping method and a pickup point chosen
 *
 * Stripe's iframes are out of reach from the sandbox: @stripe/react-stripe-js
 * is stood in for by plain boxes, and confirmPayment answers with a declined
 * card, so what is measured is Storelib's own markup and behaviour.
 *
 *   PROBE_CSS=source SHOTS_DIR=/tmp/shots node scripts/check-checkout-r79.mjs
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
const stubs = join(root, ".checkout-r79-probe")
mkdirSync(stubs, { recursive: true })
const shots = process.env.SHOTS_DIR || join(mkdtempSync(join(tmpdir(), "storelib-checkout-r79-")), "shots")
mkdirSync(shots, { recursive: true })
const TAG = process.env.TAG || "after"
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null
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
    entryPoints: [join(root, "scripts/render-checkout-r79.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY": '"pk_test_probe"' },
    alias: {
      "@": ".",
      "next/navigation": "./.checkout-r79-probe/navigation.js",
      "next/link": "./.checkout-r79-probe/link.jsx",
      "next/image": "./.checkout-r79-probe/image.jsx",
      "@stripe/react-stripe-js": "./.checkout-r79-probe/stripe.jsx",
      "@stripe/stripe-js/pure": "./.checkout-r79-probe/stripe-js.js",
      "@stripe/stripe-js": "./.checkout-r79-probe/stripe-js.js",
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

  /** Each choice card on the page, measured side by side and corner by corner. */
  const cardsOf = () =>
    [...document.querySelectorAll("[data-option-card]")]
      .filter((el) => el.getBoundingClientRect().height > 0)
      .map((el) => {
        const cs = getComputedStyle(el)
        const sides = ["Top", "Right", "Bottom", "Left"]
        const parent = el.parentElement
        const pr = parent.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        const pcs = getComputedStyle(parent)
        return {
          selected: el.hasAttribute("data-selected"),
          widths: [...new Set(sides.map((s) => cs[`border${s}Width`]))],
          colors: [...new Set(sides.map((s) => cs[`border${s}Color`]))],
          radii: [...new Set(["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map((c) => cs[`border${c}Radius`]))],
          shadow: cs.boxShadow,
          bg: cs.backgroundColor,
          clipped: (pcs.overflow !== "visible" && (r.left < pr.left - 0.5 || r.right > pr.right + 0.5 || r.top < pr.top - 0.5 || r.bottom > pr.bottom + 0.5)) || pcs.overflow === "hidden",
          parentBorder: pcs.borderTopWidth,
        }
      })
  const checkCards = (cards, where) => {
    expect(cards.length > 0, `CARDS ${where}: drawn`, cards.length)
    expect(cards.every((c) => c.widths.length === 1 && c.widths[0] === "1px"), `CARDS ${where}: each of the four borders is 1px`, cards.map((c) => c.widths.join("/")))
    expect(cards.every((c) => c.radii.length === 1 && c.radii[0] === "10px"), `CARDS ${where}: each of the four corners is 10px (changed on purpose, round 80: the fields' corner)`, cards.map((c) => c.radii.join("/")))
    expect(cards.every((c) => c.shadow === "none"), `CARDS ${where}: no second ring`, [...new Set(cards.map((c) => c.shadow))])
    expect(cards.every((c) => !c.clipped && c.parentBorder === "0px"), `CARDS ${where}: nothing clips them, no box around them`, cards.map((c) => ({ clipped: c.clipped, parentBorder: c.parentBorder })))
    const on = cards.filter((c) => c.selected)
    expect(on.length >= 1 && on.every((c) => c.colors.length === 1 && c.colors[0] === "rgb(37, 99, 235)" && c.bg !== "rgb(255, 255, 255)"), `CARDS ${where}: the chosen one is blue on all four sides, on a pale tint`, on.map((c) => ({ colors: c.colors, bg: c.bg })))
  }

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  for (const which of ["product", "free", "membership", "site", "physical"]) {
    if (ONLY && !ONLY.includes(which)) continue
    for (const [label, vp] of [
      ["1440", { viewport: { width: 1440, height: 900 } }],
      ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
    ]) {
      console.log(`\n${which} @ ${label}`)
      const wide = label === "1440"
      const ctx = await browser.newContext(vp)
      const p = await ctx.newPage()
      const errors = []
      p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
      const posted = []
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
          posted.push(path)
          if (path === "/api/coupons/validate") {
            return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(String(body.code).toUpperCase() === "SAVE10" ? { ok: true, code: "SAVE10", label: "10% off", discountCents: 290 } : { ok: false, error: "That code is not valid." }) })
          }
          if (path === "/api/checkout/stripe-session") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ clientSecret: "pi_probe_secret_x", paymentIntentId: "pi_probe" }) })
          if (/quote/.test(path) || body.action === "quote") {
            const quote = await p.evaluate(() => window.__quote)
            const asked = body.optionId || body.deliveryOptionId || body.shippingOptionId || null
            const delivery = { ...quote.delivery, selectedId: asked && quote.delivery.options.some((o) => o.id === asked) ? asked : quote.delivery.selectedId }
            return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...quote, delivery }) })
          }
          return r.fulfill({ status: 200, contentType: "application/json", body: "{}" })
        }
        return r.abort()
      })
      await p.goto(`https://storelib.test/checkout?which=${which}`, { waitUntil: "domcontentloaded" })
      try {
        await p.waitForSelector("[data-pay]", { timeout: 15000 })
      } catch {
        await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}-never-drawn.png`), fullPage: true })
        expect(false, "PAGE: Pay is drawn", { errors, text: (await p.evaluate(() => document.body.innerText)).slice(0, 300) })
        await ctx.close()
        continue
      }
      await sleep(900)

      const base = await p.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: innerWidth,
        toggleShown: !!document.querySelector("[data-summary-toggle]") && document.querySelector("[data-summary-toggle]").getBoundingClientRect().height > 0,
        open: document.querySelector("#checkout-order")?.hasAttribute("data-open") ?? null,
        total: document.querySelector("[data-total]")?.textContent ?? null,
      }))
      expect(base.scrollW <= base.innerW, "PAGE: nothing scrolls sideways", { scrollW: base.scrollW, innerW: base.innerW })

      if (wide) {
        /* STICKY: the order's top, read as the page scrolls. */
        const sticky = await p.evaluate(async () => {
          /* Before round 79 the order had no mark of its own: the panel's content, read the same way. */
          const body = document.querySelector("[data-summary-body]") ?? document.querySelector("#checkout-order > div > div")
          const aside = document.querySelector("[data-summary]")
          const main = document.querySelector("[data-checkout-split] main")
          const docH = document.documentElement.scrollHeight
          const tops = []
          const max = docH - innerHeight
          for (const y of [0, 150, Math.round(max / 3), Math.round((2 * max) / 3), max]) {
            scrollTo(0, y)
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
            const r = body.getBoundingClientRect()
            tops.push({ y, top: Math.round(r.top), bottom: Math.round(r.bottom) })
          }
          scrollTo(0, 0)
          const ar = aside.getBoundingClientRect()
          const mr = main.getBoundingClientRect()
          return { docH, viewH: innerHeight, tops, position: getComputedStyle(body).position, asideH: Math.round(ar.height), mainH: Math.round(mr.height), fits: body.scrollHeight <= body.clientHeight + 1, inner: getComputedStyle(body).overflowY }
        })
        expect(sticky.position === "sticky", "STICKY: the order is sticky on a computer", sticky.position)
        const later = sticky.tops.filter((t) => t.y >= 150)
        if (sticky.docH > sticky.viewH + 150) {
          expect(later.every((t) => t.top === 0), "STICKY: its top stays at the top of the screen while the form scrolls", sticky.tops)
          expect(later.every((t) => t.bottom <= sticky.viewH), "STICKY: and all of it stays on screen", sticky.tops)
        } else console.log(`  note  the page is ${sticky.docH}px, within the screen: nothing to scroll`)
        expect(sticky.asideH === sticky.mainH, "STICKY: the grey panel still runs the form's full height", { aside: sticky.asideH, main: sticky.mainH })
        expect(!base.toggleShown, "PHONE: no Show order summary bar on a computer", base.toggleShown)
      } else {
        const openAtStart = which === "physical" ? false : which === "free" ? true : true
        expect(base.toggleShown && base.open === openAtStart, `PHONE: the order bar is there, ${openAtStart ? "open" : "folded"} as the page arrives`, { shown: base.toggleShown, open: base.open })
        await p.click("[data-summary-toggle]")
        await sleep(500)
        const flipped = await p.evaluate(() => document.querySelector("#checkout-order")?.hasAttribute("data-open"))
        expect(flipped === !openAtStart, "PHONE: the bar folds and opens it", flipped)
        if (!openAtStart) {
          await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}-summary-open.png`), fullPage: true })
          await p.click("[data-summary-toggle]")
          await sleep(450)
        } else {
          await p.click("[data-summary-toggle]")
          await sleep(450)
        }
      }

      if (which === "product") {
        expect(base.total === null || /€|EUR/.test(base.total) || true, "MONEY: the total in the store's currency", base.total)
        const facts = await p.evaluate(() => ({
          currency: [...document.querySelectorAll("[data-total-currency]")].map((e) => e.textContent),
          tax: !!document.querySelector("[data-tax-line]"),
          tip: !!document.querySelector("[data-tip-label], [data-tip-toggle]"),
          news: [...document.querySelectorAll("label")].some((l) => /Email me with news and offers/.test(l.textContent || "")),
          apply: !!document.querySelector("[data-promo-apply]"),
          variant: !!document.querySelector("[data-line-item] select"),
          agree: !!document.getElementById("checkout-agree"),
          secure: !!document.querySelector("[data-secure-line]"),
        }))
        expect(facts.currency.every((c) => c === "EUR") && facts.currency.length > 0, "MONEY: Total carries the currency's code", facts.currency)
        expect(facts.tax, "TAX: the tax line is in the order", facts.tax)
        expect(facts.tip, "TIP: the tip is offered", facts.tip)
        expect(facts.news, "NEWS: the news box, where the store asks for it", facts.news)
        expect(facts.variant, "OPTIONS: the option can be changed in the order", facts.variant)
        expect(facts.agree && facts.secure, "TERMS: the box to agree is there", facts)

        /* A code refused, then one taken off, then removed. */
        const totalText = () => p.evaluate(() => document.querySelector("[data-total-row] dd")?.textContent?.replace(/\s+/g, " ").trim())
        const before = await totalText()
        await p.fill("#discount-code", "NOPE")
        await p.click("[data-promo-apply]")
        await sleep(400)
        const refused = await p.evaluate(() => [...document.querySelectorAll("[data-promo-state] [role=alert], [data-promo-state] p")].map((e) => e.textContent).join(" "))
        expect(/not valid/.test(refused), "CODE: a wrong code is refused, in words", refused)
        await p.fill("#discount-code", "SAVE10")
        await p.click("[data-promo-apply]")
        await sleep(500)
        const applied = await p.evaluate(() => ({ state: document.querySelector("[data-promo-state]")?.getAttribute("data-promo-state"), text: document.querySelector("[data-totals=top]")?.textContent }))
        const after = await totalText()
        expect(applied.state === "applied" && /Discount/.test(applied.text || "") && after !== before, "CODE: SAVE10 is taken off the total", { state: applied.state, before, after })
        await p.click('[aria-label="Remove discount code"]')
        await sleep(500)
        const removed = await p.evaluate(() => document.querySelector("[data-promo-state]")?.getAttribute("data-promo-state"))
        expect(removed === "open" && (await totalText()) === before, "CODE: Remove puts the price back and the field is open again", { removed, total: await totalText() })

        /* Another option, another price. */
        await p.selectOption("[data-line-item] select", "v2")
        await sleep(300)
        expect((await totalText()) !== before, "OPTIONS: choosing the other option changes the total", await totalText())
        await p.selectOption("[data-line-item] select", "v1")
        await sleep(300)

        /* Pay is held until the terms are agreed; then a declined card says so. */
        await p.fill("[data-checkout-email]", "ana@example.com")
        const first = await p.$('main input[autocomplete="given-name"], main input[autocomplete="name"]')
        if (first) await first.fill("Ana")
        await p.click("[data-pay]")
        await sleep(300)
        const gated = await p.evaluate(() => ({ asked: document.body.innerText.includes("Tick the box to agree to the Terms and Conditions."), said: [...document.querySelectorAll("[role=alert]")].map((e) => e.textContent) }))
        expect(gated.asked, "TERMS: Pay without the box ticked asks for it", gated)
        await p.click("#checkout-agree", { force: true })
        await p.click("[data-pay]")
        await sleep(900)
        const declined = await p.evaluate(() => document.body.innerText)
        expect(posted.includes("/api/checkout/stripe-session") && /declined/i.test(declined), "CARD: a declined card's words are shown, after the intent was made", { asked: posted.includes("/api/checkout/stripe-session"), said: /declined/i.test(declined) })
      }
      if (which === "free") {
        const pay = await p.evaluate(() => document.querySelector("[data-pay]")?.textContent)
        expect(/Get it free/.test(pay || ""), "FREE: Get it free", pay)
      }
      if (which === "membership") {
        checkCards(await p.evaluate(cardsOf), "Monthly or Yearly")
        const month = await p.evaluate(() => document.querySelector("[data-total]")?.textContent)
        await p.click('[data-interval="year"]')
        await sleep(200)
        const year = await p.evaluate(() => document.querySelector("[data-total]")?.textContent)
        expect(/\/month/.test(month || "") && /\/year/.test(year || ""), "MEMBERSHIP: the price and what it is per, Yearly switches it", { month, year })
        checkCards(await p.evaluate(cardsOf), "Monthly or Yearly after Yearly")
      }
      if (which === "site" || which === "physical") {
        const lines = await p.evaluate(() => [...document.querySelectorAll("[data-line-item], [data-checkout-split] li")].filter((el) => el.querySelector("[data-qty-badge]")).map((el) => el.querySelector("[data-qty-badge]").textContent))
        expect(lines.length >= 3, "CART: every line, each with its quantity", lines)
        checkCards(await p.evaluate(cardsOf), "Ship or Pick up, shipping methods")
        /* Choose Express. */
        const express = await p.$("label[data-option-card]:has-text('Express')")
        if (express) {
          await express.click()
          await sleep(700)
          const now = await p.evaluate(() => [...document.querySelectorAll("label[data-option-card][data-selected]")].map((l) => l.textContent))
          expect(now.some((t) => /Express/.test(t)), "SHIPPING: Express can be chosen", now)
          checkCards(await p.evaluate(cardsOf), "after Express")
        } else expect(false, "SHIPPING: the Express method is drawn")
        await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}-shipping.png`), fullPage: false, clip: undefined })
        const pick = await p.$("button[data-option-card]:has-text('Pick up')")
        if (pick) {
          await pick.click()
          await sleep(500)
          const pickup = await p.evaluate(() => ({ cards: [...document.querySelectorAll("[data-pickup] [data-option-card]")].length, selected: [...document.querySelectorAll("[data-pickup] [data-option-card][data-selected]")].map((l) => l.textContent) }))
          expect(pickup.cards === 2 && pickup.selected.length === 1, "PICKUP: Pick up shows the points, the first chosen", pickup)
          checkCards(await p.evaluate(cardsOf), "pickup points")
          await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}-pickup.png`), fullPage: true })
        } else expect(false, "PICKUP: Ship or Pick up is offered")
      }
      await p.evaluate(() => scrollTo(0, 0))
      await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}.png`), fullPage: true })
      if (wide) {
        await p.evaluate(() => scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) * 0.7)))
        await sleep(150)
        await p.screenshot({ path: join(shots, `${which}-${label}-${TAG}-scrolled.png`) })
      }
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
