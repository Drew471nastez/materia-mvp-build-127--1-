/**
 * ===========================================================================
 *  ROUND 89: THE CREATOR APP'S SCREENS, LONG DATA, MEASURED
 * ===========================================================================
 * Real components (scripts/render-visual-hunt-r89.tsx) in headless Chromium
 * at 375, 390, 768 and 1280 wide, in English and German, with an iPhone's
 * safe area on the phones. For each screen it lists, without judging:
 *
 *   OVERFLOW   the page or its scroller wider than the window
 *   OFFSCREEN  text or a control drawn past the window's edge, not clipped
 *   CLIPPED    text cut by its box with no ellipsis
 *   OVERLAP    two pieces of text drawn over each other
 *   SMALL      a control under 40px tall or wide on a phone
 *   CONTRAST   text under WCAG AA against the colour behind it
 *   HOME BAR   a control under the iPhone home bar
 *
 *   node scripts/check-visual-hunt-r89.mjs [which,...] [--lang=en,de] [--w=375,390]
 *   SHOTS=/dir node scripts/check-visual-hunt-r89.mjs
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { appCss, interFaces } from "./probe-css.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const SHOTS = process.env.SHOTS || ""
const root = process.cwd()
const args = process.argv.slice(2)
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || "").split("=")[1]?.split(",") ?? d
const SCREENS = (args.find((a) => !a.startsWith("--")) || "home,products,products-empty,customers,memberships,onboarding,toasts,home+menu,home+bell,home+account").split(",")
const LANGS = opt("lang", ["en", "de"])
const WIDTHS = opt("w", ["375", "390", "768", "1280"]).map(Number)
const fail = (m) => { console.error(`\n${m}\n`); process.exit(1) }
if (!existsSync(CHROMIUM)) fail(`No browser at ${CHROMIUM}.`)
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

const dir = join(root, ".visual-hunt-r89-probe")
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, "navigation.js"), `export const usePathname = () => "/app"
export const useSearchParams = () => new URLSearchParams()
export const useRouter = () => ({ push() {}, replace() {}, prefetch() {}, refresh() {}, back() {} })
export const useParams = () => ({})
export const redirect = () => {}
export const notFound = () => {}
`)
writeFileSync(join(dir, "link.jsx"), `import React from "react"
export default React.forwardRef(function Link({ href, children, prefetch, replace, scroll, ...rest }, ref) {
  return React.createElement("a", { href: typeof href === "string" ? href : "#", ref, ...rest, onClick: (e) => { e.preventDefault(); rest.onClick && rest.onClick(e) } }, children)
})
export const useLinkStatus = () => ({ pending: false })
`)
writeFileSync(join(dir, "image.jsx"), `import React from "react"
export default function Image({ src, alt, width, height, fill, priority, quality, placeholder, blurDataURL, unoptimized, loader, ...rest }) {
  return React.createElement("img", { src: typeof src === "string" ? src : "", alt, width, height, ...rest })
}
`)
writeFileSync(join(dir, "dynamic.jsx"), `import React from "react"
export default function dynamic(load, opts) {
  return function Dynamic() { return opts && opts.loading ? React.createElement(opts.loading, {}) : null }
}
`)
writeFileSync(join(dir, "supabase.js"), `function chain() {
  const done = { data: [], error: null, count: 0 }
  const p = new Proxy(function () {}, { get(_, k) { if (k === "then") return (res) => Promise.resolve(done).then(res); return () => p }, apply() { return p } })
  return p
}
export function createClient() {
  const channel = { on() { return channel }, subscribe() { return channel } }
  return {
    channel: () => channel, removeChannel() {}, from: () => chain(), rpc: () => chain(),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
    auth: { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({}) },
  }
}
export function isNativePlatform() { return false }
`)
try {
  execFileSync("npx", ["--no-install", "esbuild", join(root, "scripts/render-visual-hunt-r89.tsx"),
    "--bundle", "--format=iife", "--platform=browser", "--jsx=automatic", "--log-level=error", `--outfile=${join(dir, "probe.js")}`,
    '--define:process.env.NODE_ENV="production"', "--define:process.env.NEXT_PUBLIC_MAIN_DOMAIN=undefined",
    "--define:process.env.NEXT_PUBLIC_SUPABASE_URL=undefined", "--define:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY=undefined",
    `--alias:next/navigation=${join(dir, "navigation.js")}`, `--alias:next/link=${join(dir, "link.jsx")}`,
    `--alias:next/image=${join(dir, "image.jsx")}`, `--alias:next/dynamic=${join(dir, "dynamic.jsx")}`,
    `--alias:@/lib/supabase/client=${join(dir, "supabase.js")}`,
    `--alias:@=${root}`, "--loader:.jsx=jsx", "--loader:.css=empty", "--loader:.svg=dataurl", "--loader:.png=dataurl"],
    { stdio: ["ignore", "ignore", "inherit"] })
} catch { rmSync(dir, { recursive: true, force: true }); fail("the probe did not bundle") }
const html = `<!doctype html><html class="app-layout"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` +
  `<style>${interFaces(root)}</style><style>${await appCss(root)}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif}</style>` +
  `</head><body><div id="app"></div><script>window.process={env:{NODE_ENV:"production"}}</script>` +
  `<script>${readFileSync(join(dir, "probe.js"), "utf8").replace(/<\/script/gi, "<\\/script")}</script></body></html>`
rmSync(dir, { recursive: true, force: true })

const server = createServer((_, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(html) })
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${server.address().port}`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/* Everything measured in the page; a function sent with .toString(), so no comments inside. */
function audit(phone) {
  const W = innerWidth, H = innerHeight
  const out = { truncated: [], overflow: [], offscreen: [], clipped: [], overlap: [], small: [], contrast: [], homebar: [] }
  const name = (el) => {
    const t = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || "").trim().replace(/\s+/g, " ").slice(0, 50)
    return `${el.tagName.toLowerCase()}${el.getAttribute("data-slot") ? `[${el.getAttribute("data-slot")}]` : ""} "${t}"`
  }
  const visible = (el) => {
    const s = getComputedStyle(el)
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false
    for (let a = el; a; a = a.parentElement) { const st = getComputedStyle(a); if (st.display === "none" || Number(st.opacity) === 0 || a.hasAttribute("inert") || a.getAttribute("aria-hidden") === "true") return false }
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const clipper = (el) => {
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a)
      if (s.overflowX !== "visible" || s.clipPath !== "none") return a
    }
    return null
  }
  if (document.documentElement.scrollWidth > W + 1) out.overflow.push(`document ${document.documentElement.scrollWidth} > ${W}`)
  for (const el of document.querySelectorAll("*")) {
    const s = getComputedStyle(el)
    if ((s.overflowX === "auto" || s.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1 && (s.overflowY === "auto" || s.overflowY === "scroll") && el.clientHeight > H * 0.5) out.overflow.push(`scroller ${name(el)} ${el.scrollWidth} > ${el.clientWidth}`)
  }
  const texts = []
  for (const el of document.querySelectorAll("body *")) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!own || !visible(el)) continue
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > H) continue
    texts.push(el)
  }
  for (const el of texts) {
    const r = el.getBoundingClientRect()
    if (r.right > W + 1 || r.left < -1) {
      const c = clipper(el)
      const cr = c ? c.getBoundingClientRect() : null
      if (!c || cr.right > W + 1 || cr.left < -1) out.offscreen.push(`${name(el)} x ${Math.round(r.left)}..${Math.round(r.right)}`)
    }
    const s = getComputedStyle(el)
    if (el.clientWidth <= 1) continue
    const label = el.closest("h1, h2, h3, button, [role=tab], [role=menuitem], label, th")
    if (label && s.textOverflow === "ellipsis" && (el.textContent || "").trim().length < 30) {
      const rg = document.createRange()
      rg.selectNodeContents(el)
      const cs = getComputedStyle(el)
      const box = el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth)
      const full = rg.getBoundingClientRect().width
      if (full > box + 0.01) out.truncated.push(`${name(el)} ${full.toFixed(2)} in ${box.toFixed(2)}`)
    }
    if (s.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== "ellipsis" && s.whiteSpace !== "normal") out.clipped.push(`${name(el)} ${el.scrollWidth} in ${el.clientWidth}`)
    if (s.overflow !== "visible" && el.scrollHeight > el.clientHeight + 3 && !(s.webkitLineClamp && s.webkitLineClamp !== "none") && s.overflowY !== "auto" && s.overflowY !== "scroll") out.clipped.push(`${name(el)} height ${el.scrollHeight} in ${el.clientHeight}`)
  }
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j]
      if (a.contains(b) || b.contains(a)) continue
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
      const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
      const y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
      if (x > 4 && y > 4) {
        const ea = document.elementFromPoint(Math.max(ra.left, rb.left) + x / 2, Math.max(ra.top, rb.top) + y / 2)
        out.overlap.push(`${name(a)} / ${name(b)} (${Math.round(x)}x${Math.round(y)}) top: ${ea ? name(ea) : "?"}`)
      }
    }
  }
  if (phone) {
    for (const el of document.querySelectorAll("a[href], button, [role=button], input:not([type=hidden]), select, [role=tab], [role=menuitem], [role=switch], [role=checkbox]")) {
      if (!visible(el) || el.disabled) continue
      const r = el.getBoundingClientRect()
      if (r.bottom < 0 || r.top > H) continue
      if (r.height < 40 || r.width < 40) {
        let pad = 0
        const s = getComputedStyle(el, "::before"), s2 = getComputedStyle(el, "::after")
        for (const p of [s, s2]) if (p.content !== "none" && p.position === "absolute") pad = 1
        out.small.push(`${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}${pad ? " (has a pseudo hit area)" : ""}`)
      }
      const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--probe-sab")) || 0
      let pinned = false
      for (let a = el; a; a = a.parentElement) { const ps = getComputedStyle(a).position; if (ps === "fixed" || ps === "sticky") { pinned = true; break } }
      if (safe && pinned && r.bottom > H - safe + 1 && r.top < H) out.homebar.push(`${name(el)} bottom ${Math.round(r.bottom)} > ${H - safe}`)
    }
  }
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const mix = (top, bot) => [0, 1, 2].map((k) => top[k] * top[3] + bot[k] * (1 - top[3])).concat(1)
  for (const el of texts) {
    const s = getComputedStyle(el)
    let fg = parse(s.color)
    if (!fg) continue
    const layers = []
    let img = false
    for (let a = el; a; a = a.parentElement) {
      const st = getComputedStyle(a)
      if (st.backgroundImage !== "none") { img = true; break }
      const bg = parse(st.backgroundColor)
      if (bg && bg[3] > 0) { layers.push(bg); if (bg[3] >= 1) break }
    }
    if (img) continue
    let bg = [255, 255, 255, 1]
    for (let k = layers.length - 1; k >= 0; k--) bg = mix(layers[k], bg)
    fg = mix([fg[0], fg[1], fg[2], fg[3] * Number(s.opacity)], bg)
    const L1 = lum(fg), L2 = lum(bg)
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
    const size = parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
    if (ratio < need) out.contrast.push(`${name(el)} ${ratio.toFixed(2)} < ${need} (${s.color} on rgb(${bg.slice(0, 3).map(Math.round)}) ${size}px)`)
  }
  return out
}

/*
  --fit: the four round 89 fixes, as pass or fail (exit 1 on a failure). Each
  reads the real page:
    STRIP    Try Grow's strip holds its words and Upgrade inside the page, and the page does not scroll sideways
    METRICS  Home's four figures show their names whole
    TABS     Payouts' Sales and Payouts show their names whole
    HEADING  a list page's title is whole beside its buttons
*/
function fit(which) {
  const bad = []
  const whole = (el) => {
    const rg = document.createRange()
    rg.selectNodeContents(el)
    const cs = getComputedStyle(el)
    const box = el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    return rg.getBoundingClientRect().width <= box + 0.01
  }
  const scroller = document.querySelector(".app-content-scroll")
  if (scroller && scroller.scrollWidth > scroller.clientWidth + 1) bad.push(`STRIP page scrolls sideways ${scroller.scrollWidth} > ${scroller.clientWidth}`)
  for (const strip of document.querySelectorAll("[data-page-strip]")) {
    const sr = strip.getBoundingClientRect()
    if (sr.width === 0) continue
    for (const a of strip.querySelectorAll("a, button")) {
      const r = a.getBoundingClientRect()
      if (r.width && (r.right > sr.right + 0.5 || r.left < sr.left - 0.5)) bad.push(`STRIP "${a.textContent.trim()}" at ${Math.round(r.left)}..${Math.round(r.right)} outside the strip ${Math.round(sr.left)}..${Math.round(sr.right)}`)
    }
    for (const t of [...strip.querySelectorAll("span")].filter((x) => x.parentElement.tagName !== "SPAN")) {
      const r = t.getBoundingClientRect()
      if (r.width && r.right > sr.right + 0.5) bad.push(`STRIP words "${t.textContent.trim().slice(0, 30)}" run to ${Math.round(r.right)} past ${Math.round(sr.right)}`)
    }
  }
  if (which === "home" || which === "analytics") {
    for (const tab of document.querySelectorAll("[role=tablist] [role=tab][data-tab]")) {
      const label = tab.querySelector("span")
      if (label && !whole(label)) bad.push(`METRICS "${label.textContent}" cut`)
    }
  }
  if (which === "payouts") {
    for (const tab of document.querySelectorAll("[data-activity] [role=tab]")) if (!whole(tab)) bad.push(`TABS "${tab.textContent}" cut`)
  }
  const h1 = document.querySelector("h1")
  if (h1 && !whole(h1)) bad.push(`HEADING "${h1.textContent}" cut`)
  return bad
}

const FIT = args.includes("--fit")
let failures = 0
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox"], headless: true })
const report = {}
for (const lang of LANGS) {
  for (const width of WIDTHS) {
    const phone = width < 768
    const page = await browser.newPage()
    await page.setViewport({ width, height: phone ? 812 : width === 768 ? 1024 : 900, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
    await page.evaluateOnNewDocument((l, sab) => {
      try { localStorage.clear(); localStorage.setItem("storelib_language", l) } catch {}
      document.addEventListener("DOMContentLoaded", () => document.documentElement.style.setProperty("--probe-sab", String(sab)))
    }, lang, phone ? 34 : 0)
    const cdp = await page.createCDPSession()
    if (phone) await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, bottom: 34, left: 0, right: 0 } }).catch(() => null)
    for (const which of SCREENS) {
      const errors = []
      const onErr = (e) => errors.push(String(e).slice(0, 160))
      page.on("pageerror", onErr)
      const [screen, act] = which.split("+")
      await page.goto(`${base}/app?which=${screen}`)
      await page.waitForFunction(() => window.__ran && document.querySelector("[data-screen]")?.children.length, { timeout: 15000 }).catch(() => errors.push("did not render"))
      await wait(900)
      if (act) {
        await page.evaluate((a) => {
          const vis = (el) => el.getBoundingClientRect().width > 0
          const pick = {
            menu: () => [...document.querySelectorAll("button[aria-expanded]")].filter(vis).find((b) => b.querySelector("svg") && b.closest("nav, div") && b.getBoundingClientRect().top > innerHeight / 2),
            bell: () => [...document.querySelectorAll("[data-notifications-trigger]")].filter(vis)[0],
            account: () => [...document.querySelectorAll("header button, button")].filter(vis).find((b) => /Maximilian/.test(b.textContent || "")),
          }[a]
          const el = pick && pick()
          if (el) el.click(); else window.__noAct = true
        }, act)
        await wait(900)
      }
      if (which === "toasts") {
        await page.evaluate(() => window.__toast({ title: "Ihre Änderungen konnten nicht gespeichert werden", description: "Die Verbindung zum Server wurde unterbrochen. Bitte überprüfen Sie Ihre Internetverbindung und versuchen Sie es erneut." }))
        await wait(700)
      }
      if (FIT) {
        const bad = await page.evaluate(fit, screen)
        if (errors.length) bad.unshift(...errors.map((e) => `ERROR ${e}`))
        failures += bad.length
        console.log(`  ${bad.length ? "FAIL" : "ok  "}  ${which} @ ${width} ${lang}${bad.length ? `\n        ${bad.join("\n        ")}` : ""}`)
        page.off("pageerror", onErr)
        continue
      }
      const got = await page.evaluate(audit, phone)
      page.off("pageerror", onErr)
      const label = `${which} @ ${width} ${lang}`
      const lines = Object.entries(got).flatMap(([k, v]) => [...new Set(v)].map((x) => `${k.toUpperCase().padEnd(9)} ${x}`))
      if (errors.length) lines.unshift(...errors.map((e) => `ERROR     ${e}`))
      report[label] = lines
      console.log(`\n${label}: ${lines.length ? "" : "clean"}`)
      for (const l of lines.slice(0, 40)) console.log(`  ${l}`)
      if (lines.length > 40) console.log(`  ... ${lines.length - 40} more`)
      if (SHOTS && process.env.SCROLL_TO) await page.evaluate((q) => document.querySelector(q)?.scrollIntoView({ block: "center" }), process.env.SCROLL_TO)
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `${which}-${width}-${lang}.png`) })
    }
    await page.close()
  }
}
await browser.close()
server.close()
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(report, null, 1))
if (FIT) {
  console.log(failures ? `\n${failures} failed` : "\nall fit")
  process.exit(failures ? 1 : 0)
}
