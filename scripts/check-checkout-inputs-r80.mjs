/**
 * ===========================================================================
 *  ROUND 80: THE CHECKOUT'S FIELDS AS SHOPIFY'S, MEASURED
 * ===========================================================================
 * The owner sent screenshots of Shopify's checkout. Drawn by the real
 * components (scripts/render-checkout-inputs-r80.tsx) in headless Chromium at
 * 1280 x 900 and on a 390 x 844 phone, screenshots at 2x into SHOTS_DIR:
 *
 *   FIELDS    48px tall, a 10px corner, a 1px #dedede border, 14px text,
 *             11px in from the left; the placeholder #707070, the value
 *             near black; the focus is the accent's border and a 1px ring
 *             (2px of blue in all); the label inside the box, in the middle
 *             while empty and small at the top once focused or filled
 *   SELECT    Country/Region: the small grey label above the value, the
 *             chevron at the right; empty, the label in the middle
 *   CHECKBOX  18px, a 4px corner, filled in the accent with a white tick
 *   TOOLTIP   Email, the security code and Shipping: a circled question mark
 *             at the right; hover, focus or a tap shows a #1a1a1a bubble
 *             with white 13px text, centred, an 8px corner, 10px by 14px of
 *             padding, at most 230px, above the mark with its arrow on the
 *             mark (under it when there is no room above); Escape closes it,
 *             a second tap or a tap elsewhere closes it; drawn into <body>,
 *             so a panel with overflow: hidden does not cut it, and always
 *             inside the screen
 *   CHECKOUT  Storelib's own checkout: every field 48px, 14px, #dedede, and
 *             Email has its question mark
 *
 * Stripe's iframes are out of reach from the sandbox and are stood in for as
 * in round 78; their Appearance values are the same constants (ui.tsx).
 *
 *   PROBE_CSS=source SHOTS_DIR=/tmp/shots node scripts/check-checkout-inputs-r80.mjs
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
const stubs = join(root, ".checkout-inputs-r80-probe")
mkdirSync(stubs, { recursive: true })
const shots = process.env.SHOTS_DIR || join(mkdtempSync(join(tmpdir(), "storelib-checkout-inputs-r80-")), "shots")
mkdirSync(shots, { recursive: true })
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const near = (a, b, d = 1) => typeof a === "number" && Math.abs(a - b) <= d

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
  writeFileSync(join(stubs, "stripe.jsx"), `import React from "react"
const box = (h, label) => React.createElement("div", { "data-stripe-standin": label, style: { height: h, border: "1px dashed #c9c9c9", borderRadius: 10, display: "grid", placeItems: "center", color: "#9a9a9a", fontSize: 12 } }, label)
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
    entryPoints: [join(root, "scripts/render-checkout-inputs-r80.tsx")],
    bundle: true,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY": '"pk_test_probe"' },
    alias: {
      "@": ".",
      "next/navigation": "./.checkout-inputs-r80-probe/navigation.js",
      "next/link": "./.checkout-inputs-r80-probe/link.jsx",
      "next/image": "./.checkout-inputs-r80-probe/image.jsx",
      "@stripe/react-stripe-js": "./.checkout-inputs-r80-probe/stripe.jsx",
      "@stripe/stripe-js/pure": "./.checkout-inputs-r80-probe/stripe-js.js",
      "@stripe/stripe-js": "./.checkout-inputs-r80-probe/stripe-js.js",
    },
    banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
    loader: { ".css": "empty" },
    outfile: join(stubs, "app.js"),
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
  })
  const js = readFileSync(join(stubs, "app.js"), "utf8")
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#fff}</style></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`

  const browser = await chromium.launch({ args: ["--no-sandbox"] })
  const results = {}
  for (const [label, vp] of [
    ["1280", { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }],
    ["390", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
  ]) {
    const phone = label === "390"
    const ctx = await browser.newContext(vp)
    const open = async (which) => {
      const p = await ctx.newPage()
      const errors = []
      p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
      await p.route("**/*", (r) => {
        const url = r.request().url()
        if (url.startsWith("https://storelib.test/")) return r.fulfill({ status: 200, contentType: url.includes("/api/") ? "application/json" : "text/html", body: url.includes("/api/") ? "{}" : html })
        return r.abort()
      })
      await p.goto(`https://storelib.test/checkout?which=${which}`, { waitUntil: "domcontentloaded" })
      return { p, errors }
    }

    /* ── The parts ─────────────────────────────────────────────────────── */
    console.log(`\nparts @ ${label}`)
    const { p, errors } = await open("parts")
    await p.waitForSelector("#probe-email")
    await sleep(300)
    const fields = await p.evaluate(() => {
      const all = [...document.querySelectorAll("main .ck-input")]
      const cs = (el) => getComputedStyle(el)
      return {
        h: [...new Set(all.map((i) => Math.round(i.getBoundingClientRect().height)))],
        font: [...new Set(all.map((i) => cs(i).fontSize))],
        border: [...new Set(all.map((i) => cs(i).borderTopColor + " " + cs(i).borderTopWidth))],
        radius: [...new Set(all.map((i) => cs(i).borderTopLeftRadius))],
        padLeft: [...new Set(all.map((i) => cs(i).paddingLeft))],
        color: cs(document.querySelector("#probe-address")).color,
        count: all.length,
      }
    })
    expect(fields.count >= 7 && fields.h.join() === "48", "FIELDS: every field 48px", fields.h)
    expect(fields.font.join() === "14px", "FIELDS: 14px text", fields.font)
    expect(fields.border.join() === "rgb(222, 222, 222) 1px", "FIELDS: a 1px #dedede border", fields.border)
    expect(fields.radius.join() === "10px", "FIELDS: a 10px corner", fields.radius)
    expect(fields.padLeft.join() === "11px", "FIELDS: 11px in from the left", fields.padLeft)
    expect(fields.color === "rgb(26, 26, 46)", "FIELDS: the value near black", fields.color)

    /* Empty and unfocused: the label in the middle as the placeholder; focused: the label small at the top and the placeholder grey. */
    const addr = await p.evaluate(async () => {
      const input = document.querySelector("#probe-address")
      const label = input.parentElement.querySelector(".ck-label")
      const ir = () => input.getBoundingClientRect()
      const lr = () => label.getBoundingClientRect()
      const empty = { mid: Math.round((lr().top + lr().height / 2 - ir().top) * 10) / 10, font: Math.round(lr().height * 10) / 10, left: Math.round(lr().left - ir().left) }
      input.focus()
      await new Promise((r) => setTimeout(r, 300))
      const ph = getComputedStyle(input, "::placeholder").color
      const focused = { top: Math.round(lr().top - ir().top), size: getComputedStyle(label).fontSize, border: getComputedStyle(input).borderTopColor, ring: getComputedStyle(input).boxShadow, placeholder: ph }
      input.blur()
      return { empty, focused }
    })
    expect(near(addr.empty.mid, 24, 1), "FIELDS: empty, the label sits on the box's middle line", addr.empty)
    expect(addr.empty.left === 12, "FIELDS: the label 12px in (11px padding and the border)", addr.empty.left)
    expect(addr.focused.top === 6 && addr.focused.size === "12px", "FIELDS: focused, the label small at the top", { top: addr.focused.top, size: addr.focused.size })
    expect(addr.focused.placeholder === "rgb(112, 112, 112)", "FIELDS: the placeholder #707070", addr.focused.placeholder)
    expect(addr.focused.border === "rgb(37, 99, 235)" && /rgb\(37, 99, 235\) 0px 0px 0px 1px/.test(addr.focused.ring), "FIELDS: the focus is the accent's border and a 1px ring", { border: addr.focused.border, ring: addr.focused.ring })

    const selects = await p.evaluate(() => {
      const one = (id) => {
        const s = document.getElementById(id)
        const l = s.parentElement.querySelector(".ck-label")
        const c = s.parentElement.querySelector(".ck-chevron")
        const sr = s.getBoundingClientRect()
        const lr = l.getBoundingClientRect()
        const cr = c.getBoundingClientRect()
        return { labelTop: Math.round(lr.top - sr.top), labelMid: Math.round((lr.top + lr.height / 2 - sr.top) * 10) / 10, labelColor: getComputedStyle(l).color, value: s.selectedOptions[0]?.textContent, textColor: getComputedStyle(s).color, chevronRight: Math.round(sr.right - cr.right), chevronMid: Math.round(cr.top + cr.height / 2 - sr.top) }
      }
      return { filled: one("probe-country"), empty: one("probe-region") }
    })
    expect(selects.filled.labelTop === 6 && selects.filled.labelColor === "rgb(112, 112, 112)" && selects.filled.value === "Romania", "SELECT: Country/Region small and grey above Romania", selects.filled)
    expect(selects.filled.chevronRight === 12 && selects.filled.chevronMid === 24, "SELECT: the chevron at the right, on the middle line", { right: selects.filled.chevronRight, mid: selects.filled.chevronMid })
    expect(near(selects.empty.labelMid, 24, 1) && selects.empty.textColor === "rgba(0, 0, 0, 0)", "SELECT: empty, the label in the middle and the blank option hidden", selects.empty)

    const box = await p.evaluate(() => {
      const fill = document.querySelector("#probe-news").parentElement.querySelector("[data-check-fill]")
      const input = document.querySelector("#probe-news")
      const r = input.getBoundingClientRect()
      return { w: Math.round(r.width), h: Math.round(r.height), radius: getComputedStyle(input).borderTopLeftRadius, fill: getComputedStyle(fill).backgroundColor, opacity: getComputedStyle(fill).opacity, tick: getComputedStyle(input.parentElement.querySelector("svg")).color, label: getComputedStyle(input.closest("label")).fontSize }
    })
    expect(box.w === 18 && box.h === 18 && box.radius === "4px" && box.fill === "rgb(37, 99, 235)" && box.opacity === "1" && box.tick === "rgb(255, 255, 255)" && box.label === "14px", "CHECKBOX: 18px, 4px corner, filled in the accent, white tick, 14px label", box)

    /* The tooltip, opened the way this screen opens it. */
    const tip = async (selector, how) => {
      if (how === "hover") await p.hover(selector)
      else if (how === "tap") await p.tap(selector)
      else await p.focus(selector)
      await sleep(250)
      return p.evaluate((sel) => {
        const b = document.querySelector(sel)
        const bubble = document.querySelector("[data-info-tip-bubble]")
        if (!bubble) return null
        const br = b.getBoundingClientRect()
        const r = bubble.getBoundingClientRect()
        const arrow = bubble.querySelector("svg").getBoundingClientRect()
        const cs = getComputedStyle(bubble)
        const clip = document.querySelector("[data-probe-clip]").getBoundingClientRect()
        return {
          side: bubble.dataset.side,
          inBody: bubble.parentElement === document.body,
          gap: bubble.dataset.side === "below" ? Math.round(r.top - br.bottom) : Math.round(br.top - r.bottom),
          arrowOnMark: Math.round(arrow.left + arrow.width / 2 - (br.left + br.width / 2)),
          /* How far the arrow reaches out of the bubble towards the mark. */
          arrowOut: Math.round((bubble.dataset.side === "below" ? r.top - arrow.top : arrow.bottom - r.bottom) * 10) / 10,
          left: Math.round(r.left),
          right: Math.round(innerWidth - r.right),
          top: Math.round(r.top),
          w: Math.round(r.width),
          bg: cs.backgroundColor,
          color: cs.color,
          font: cs.fontSize,
          align: cs.textAlign,
          radius: cs.borderTopLeftRadius,
          pad: `${cs.paddingTop} ${cs.paddingLeft}`,
          described: document.getElementById(b.getAttribute("aria-describedby"))?.textContent,
          name: b.getAttribute("aria-label"),
          pastClip: Math.round(clip.top - r.top),
        }
      }, selector)
    }
    const how = phone ? "tap" : "hover"
    const cvc = await tip("#native-card-cvc ~ [data-info-tip]", how)
    await p.screenshot({ path: join(shots, `parts-${label}-cvc-tip.png`), fullPage: true })
    expect(!!cvc && cvc.side === "above" && cvc.inBody, `TOOLTIP: the security code's opens on a ${how}, above the mark, drawn into <body>`, cvc && { side: cvc.side, inBody: cvc.inBody })
    if (cvc) {
      expect(cvc.gap >= 6 && cvc.gap <= 10 && Math.abs(cvc.arrowOnMark) <= 1 && cvc.arrowOut >= 5, "TOOLTIP: its arrow points down at the mark", { gap: cvc.gap, arrowOffCentre: cvc.arrowOnMark, arrowOut: cvc.arrowOut })
      expect(cvc.bg === "rgb(26, 26, 26)" && cvc.color === "rgb(255, 255, 255)" && cvc.font === "13px" && cvc.align === "center" && cvc.radius === "8px" && cvc.pad === "10px 14px" && cvc.w <= 230, "TOOLTIP: #1a1a1a, white 13px centred, 8px corner, 10px by 14px, at most 230px", { bg: cvc.bg, color: cvc.color, font: cvc.font, radius: cvc.radius, pad: cvc.pad, w: cvc.w })
      expect(cvc.left >= 8 && cvc.right >= 8, "TOOLTIP: inside the screen, 8px from each edge", { left: cvc.left, right: cvc.right })
      expect(/^The 3 digits on the back of your card\. American Express cards have 4 digits on the front\.$/.test(cvc.described || "") && cvc.name === "More information", "TOOLTIP: a button named More information, described by the sentence", { name: cvc.name, described: cvc.described })
    }
    if (phone) {
      await p.tap("#native-card-cvc ~ [data-info-tip]")
      await sleep(200)
      expect((await p.$("[data-info-tip-bubble]")) === null, "TOOLTIP: a second tap closes it")
      await p.tap("#native-card-cvc ~ [data-info-tip]")
      await sleep(200)
      await p.tap("h1, main", { position: { x: 10, y: 300 } }).catch(() => p.touchscreen.tap(10, 300))
      await sleep(200)
      expect((await p.$("[data-info-tip-bubble]")) === null, "TOOLTIP: a tap elsewhere closes it")
    } else {
      await p.mouse.move(5, 5)
      await sleep(200)
      expect((await p.$("[data-info-tip-bubble]")) === null, "TOOLTIP: the mouse leaving closes it")
    }
    /* By the keyboard: Tab onto it opens it, Escape closes it. */
    await p.focus("#probe-email")
    await p.keyboard.press("Tab")
    await sleep(200)
    const kb = await p.evaluate(() => ({ focused: document.activeElement?.hasAttribute("data-info-tip"), open: !!document.querySelector("[data-info-tip-bubble]") }))
    const email = await tip("#probe-email ~ [data-info-tip]", "focus")
    await p.screenshot({ path: join(shots, `parts-${label}-email-tip.png`) })
    expect(kb.focused && kb.open, "TOOLTIP: Tab from Email lands on its mark and opens it", kb)
    expect(!!email && email.side === "below" && email.top >= 0 && Math.abs(email.arrowOnMark) <= 1, "TOOLTIP: Email at the top of the screen, no room above: under the mark, the arrow still on it", email && { side: email.side, top: email.top, arrowOffCentre: email.arrowOnMark })
    await p.keyboard.press("Escape")
    await sleep(200)
    expect((await p.$("[data-info-tip-bubble]")) === null, "TOOLTIP: Escape closes it")

    /* Shipping inside a panel that clips: the bubble runs past the panel's top and is still drawn whole. */
    await p.evaluate(() => document.querySelector("[data-probe-clip]").scrollIntoView({ block: "center" }))
    await sleep(150)
    const ship = await tip("[data-probe-clip] [data-info-tip]", how)
    await p.screenshot({ path: join(shots, `parts-${label}-shipping-tip.png`) })
    expect(!!ship && ship.inBody && ship.pastClip > 0 && ship.left >= 8 && ship.right >= 8 && Math.abs(ship.arrowOnMark) <= 1, "TOOLTIP: Shipping's, in a panel with overflow hidden, reaches past the panel, inside the screen, arrow on the mark", ship && { pastPanelTop: ship.pastClip, left: ship.left, right: ship.right, arrowOffCentre: ship.arrowOnMark })
    results[label] = { fields, addr, selects, box, cvc, email, ship }
    expect(errors.length === 0, "no page errors", errors)
    await p.close()

    /* ── Storelib's own checkout ──────────────────────────────────────── */
    console.log(`\nproduct checkout @ ${label}`)
    const prod = await open("product")
    await prod.p.waitForSelector("[data-pay]", { timeout: 15000 })
    await sleep(700)
    const real = await prod.p.evaluate(() => {
      const all = [...document.querySelectorAll("main input.ck-input, main select.ck-input")].filter((i) => i.getBoundingClientRect().height > 0)
      const cs = (el) => getComputedStyle(el)
      return {
        count: all.length,
        h: [...new Set(all.map((i) => Math.round(i.getBoundingClientRect().height)))],
        font: [...new Set(all.map((i) => cs(i).fontSize))],
        border: [...new Set(all.map((i) => cs(i).borderTopColor))],
        radius: [...new Set(all.map((i) => cs(i).borderTopLeftRadius))],
        emailTip: !!document.querySelector("[data-checkout-email] ~ [data-info-tip]"),
        scrollW: document.documentElement.scrollWidth,
      }
    })
    expect(real.count > 0 && real.h.join() === "48" && real.font.join() === "14px" && real.border.join() === "rgb(222, 222, 222)" && real.radius.join() === "10px", "CHECKOUT: every field 48px, 14px, #dedede, 10px", real)
    expect(real.emailTip, "CHECKOUT: Email has its question mark")
    expect(real.scrollW <= vp.viewport.width, "CHECKOUT: nothing scrolls sideways", real.scrollW)
    await prod.p.screenshot({ path: join(shots, `product-${label}.png`), fullPage: true })
    await prod.p.evaluate(() => document.querySelector("[data-checkout-email]")?.scrollIntoView({ block: "center" }))
    if (phone) await prod.p.tap("[data-checkout-email] ~ [data-info-tip]")
    else await prod.p.hover("[data-checkout-email] ~ [data-info-tip]")
    await sleep(250)
    await prod.p.screenshot({ path: join(shots, `product-${label}-email-tip.png`) })
    expect(prod.errors.length === 0, "no page errors", prod.errors)
    await prod.p.close()
    await ctx.close()
  }
  await browser.close()
  writeFileSync(join(shots, "numbers.json"), JSON.stringify(results, null, 2))
} finally {
  rmSync(stubs, { recursive: true, force: true })
}
console.log(`\nscreenshots: ${shots}`)
if (broken) {
  console.log(`\n${broken} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
