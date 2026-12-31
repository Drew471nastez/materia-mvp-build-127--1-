/**
 * ===========================================================================
 *  WHERE A SELLER SHIPS FROM, SET IN A BROWSER (round 37)
 * ===========================================================================
 * A seller wrote that they could not set their shipping address in /app.
 * This drives every place it is set, in the real components
 * (scripts/render-ship-from-r37.tsx), at 1440x900 and at 390x844 under a
 * stand in for the phone's bottom bar, against a server that answers like
 * /api with the real checks (readLocation, checkBusiness, regionCode) and
 * keeps what is saved:
 *
 *   ADD         Locations › Add location, typed key by key
 *   EDIT        a location made by the first question, with no address yet
 *   AUTOFILL    the browser filling the form the way Chrome does (value set,
 *               input and change events), once with every field, once with
 *               the state select left as it was
 *   QUICK       Shipping › Quick setup › Ships from › Add address
 *   FIRST       the first question (I ship orders myself), then Quick setup
 *   BUSINESS    Store details › Business details
 *   DEFAULT     Store details › Where orders ship from, two locations and no
 *               default yet
 *
 * for a United States, United Kingdom, Ireland (no Eircode), Germany,
 * Canada and Japan address. Each save: the button can be pressed, the body
 * carries the address (the state as its code, the country as its code), a
 * refusal from the server is shown in words, nothing scrolls sideways, and
 * the button can be scrolled clear of the phone's bottom bar.
 *
 *   node scripts/check-ship-from-r37.mjs
 *   SHOTS=/some/dir node scripts/check-ship-from-r37.mjs     screenshots
 *   ONLY=US,GB node scripts/check-ship-from-r37.mjs          fewer countries
 *   CHROMIUM=/path/to/chrome                                 another browser
 *
 * Exits 1 when any check fails, and prints a summary line per area.
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import puppeteer from "puppeteer-core"
import { appCss, interFaces } from "./probe-css.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const SHOTS = process.env.SHOTS
const root = process.cwd()
const fail = (m) => { console.error(`\n${m}\n`); process.exit(1) }
if (!existsSync(CHROMIUM)) fail(`No browser at ${CHROMIUM}.`)
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

/* ── the page and the server's checks, bundled ── */
const dir = join(root, ".ship-from-probe")
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, "navigation.js"), `export const usePathname = () => "/app/settings"
export const useSearchParams = () => new URLSearchParams(location.search)
export const useRouter = () => ({ push() {}, replace() {}, prefetch() {}, refresh() {}, back() {} })
export const useParams = () => ({})
export const redirect = () => {}
export const notFound = () => {}
`)
writeFileSync(join(dir, "link.jsx"), `import React from "react"
export default function Link({ href, children, prefetch, ...rest }) { return React.createElement("a", { href: typeof href === "string" ? href : "#", ...rest }, children) }
export const useLinkStatus = () => ({ pending: false })
`)
writeFileSync(join(dir, "server-only.js"), "export {}\n")
writeFileSync(join(dir, "checks.ts"), `export { readLocation, locationFromRow } from "@/lib/physical/config-server"
export { checkBusiness } from "@/lib/checkout/business"
export { regionCode } from "@/lib/physical/regions"
`)
const esbuild = (args) => execFileSync("pnpm", ["exec", "esbuild", ...args, "--log-level=error"], { stdio: ["ignore", "ignore", "inherit"] })
let checks
try {
  esbuild([join(root, "scripts/render-ship-from-r37.tsx"), "--bundle", "--format=iife", "--platform=browser", "--jsx=automatic", `--outfile=${join(dir, "probe.js")}`,
    '--define:process.env.NODE_ENV="production"', `--alias:next/navigation=${join(dir, "navigation.js")}`, `--alias:next/link=${join(dir, "link.jsx")}`,
    `--alias:@=${root}`, "--loader:.jsx=jsx", "--loader:.css=empty", "--loader:.svg=dataurl", "--loader:.png=dataurl"])
  esbuild([join(dir, "checks.ts"), "--bundle", "--format=esm", "--platform=node", "--packages=external", `--outfile=${join(dir, "checks.mjs")}`, `--alias:@=${root}`, `--alias:server-only=${join(dir, "server-only.js")}`])
  checks = await import(pathToFileURL(join(dir, "checks.mjs")))
} catch (e) { rmSync(dir, { recursive: true, force: true }); fail(`the probe did not bundle: ${e?.message ?? e}`) }
let fonts = ""
try { fonts = interFaces(root) } catch { /* the fallback face */ }
const html = `<!doctype html><html class="app-layout"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<style>${fonts}</style><style>${await appCss(root)}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#f8f9fa}</style>` +
  `</head><body><div id="app"></div><script>window.process={env:{NODE_ENV:"production"}}</script><script>${readFileSync(join(dir, "probe.js"), "utf8")}</script></body></html>`

/* ── the addresses ── */
const ADDRESSES = {
  US: { name: "Brooklyn studio", line1: "350 Fifth Avenue", line2: "Suite 4100", city: "New York", region: { pick: "NY", autofill: "NY" }, code: "NY", postal: "10118", currency: "USD", tax: "" },
  GB: { name: "London studio", line1: "221B Baker Street", line2: "Flat 2", city: "London", region: null, code: null, postal: "NW1 6XE", currency: "GBP", tax: "GB123456789" },
  IE: { name: "Dublin studio", line1: "12 Merrion Square", line2: "", city: "Dublin", region: { text: "Co. Dublin" }, code: "Co. Dublin", postal: "", currency: "EUR", tax: "" },
  DE: { name: "Berlin Lager", line1: "Friedrichstraße 43", line2: "4. OG", city: "Berlin", region: null, code: null, postal: "10117", currency: "EUR", tax: "DE123456789" },
  CA: { name: "Toronto studio", line1: "290 Bremner Blvd", line2: "Suite 400", city: "Toronto", region: { pick: "ON", autofill: "ON" }, code: "ON", postal: "M5V 3L9", currency: "CAD", tax: "" },
  JP: { name: "Tokyo studio", line1: "1-1 Chiyoda", line2: "", city: "Chiyoda-ku", region: { text: "Tokyo" }, code: "Tokyo", postal: "100-0001", currency: "JPY", tax: "" },
}
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : Object.keys(ADDRESSES)

/* ── the server ── */
const LOC = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const LOC2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const REFUSAL = "The probe's server refused this save."
let state
let posted = []
let unmocked = []
let refuse = false
let nextId = 1
const emptyLocation = (id, name) => checks.locationFromRow({ id, name, kind: "home", active: true, fulfills_orders: true, holds_inventory: true, forwarding: "none", pickup_ready: "24h" })
const freshState = (country, { onboarded = true, locations = 1, defaultLocation = true } = {}) => ({
  physical: {
    settings: { fulfillmentModel: onboarded ? "self" : null, defaultLocationId: onboarded && locations && defaultLocation ? LOC : null, defaultPackageId: null, unitSystem: "metric", returnsEnabled: true, returnWindowDays: 30, taxMode: "none", pricesIncludeTax: false, taxOnShipping: false, lowStockDefault: 5, lowStockAlerts: true, onboardedAt: onboarded ? "2026-12-30T09:00:00Z" : null },
    locations: onboarded ? [emptyLocation(LOC, "Home"), ...(locations > 1 ? [emptyLocation(LOC2, "Warehouse")] : [])].slice(0, locations) : [],
    profiles: onboarded ? [{ id: "p1", name: "General", isDefault: true, zones: [] }] : [],
    packages: [],
    taxRates: [],
    carrierApps: [],
    origin: { country, address: null },
    shippingProducts: [],
  },
  store: { settings: { storeName: "Ana Studio", phone: null, phoneCountry: null, defaultCountry: country, checkout: {}, defaultSalesChannelId: null, logoUrl: null, legal: null, ready: true }, detectedCountry: country, supportEmail: "ana@example.com" },
})
const readiness = () => ({ physical: 1, live: 0, items: [], blocking: 0, recommended: 0, ready: true, signature: "" })

const server = createServer((req, res) => {
  if (!req.url.startsWith("/api/")) {
    const file = join(root, "public", decodeURIComponent(req.url.split("?")[0]))
    if (req.url !== "/" && !req.url.startsWith("/?") && !req.url.includes("..") && existsSync(file) && !file.endsWith("/public/")) {
      res.writeHead(200, { "content-type": file.endsWith(".svg") ? "image/svg+xml" : "application/octet-stream" })
      res.end(readFileSync(file))
      return
    }
    res.writeHead(200, { "content-type": "text/html" })
    res.end(html)
    return
  }
  let raw = ""
  req.on("data", (c) => { raw += c })
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {}
    const u = req.url.split("?")[0]
    const m = req.method
    if (m !== "GET") posted.push({ url: u, method: m, body })
    let out = {}
    let status = 200
    const p = state.physical
    if (m !== "GET" && refuse) { status = 400; out = { error: REFUSAL } }
    else if (u === "/api/physical/settings" && m === "GET") out = p
    else if (u === "/api/physical/settings") { p.settings = { ...p.settings, ...body }; out = { settings: p.settings } }
    else if (u === "/api/physical/readiness") out = readiness()
    else if (u === "/api/store/physical-status") out = { hasPhysicalProducts: true }
    else if (u === "/api/physical/shipping/profiles") out = { profiles: p.profiles }
    else if (u === "/api/physical/onboarding") {
      p.settings = { ...p.settings, fulfillmentModel: body.model, onboardedAt: new Date().toISOString(), defaultLocationId: LOC }
      p.locations = [emptyLocation(LOC, "Home")]
      p.profiles = [{ id: "p1", name: "General", isDefault: true, zones: [] }]
      out = { settings: p.settings }
    } else if (u === "/api/physical/locations" && m === "POST") {
      const read = checks.readLocation(body)
      if (!read.ok) { status = 400; out = { error: read.error } }
      else { const l = checks.locationFromRow({ ...read.row, id: `cccccccc-cccc-4ccc-8ccc-${String(nextId++).padStart(12, "0")}` }); p.locations.push(l); out = { location: l } }
    } else if (u.startsWith("/api/physical/locations/") && m === "PATCH") {
      const id = u.split("/").pop()
      const read = checks.readLocation(body)
      if (!read.ok) { status = 400; out = { error: read.error } }
      else { const l = checks.locationFromRow({ ...read.row, id }); p.locations = p.locations.map((x) => (x.id === id ? l : x)); out = { location: l } }
    } else if (u === "/api/physical/shipping/quick-setup") {
      const zone = { id: "z1", profileId: "p1", name: body.country, countries: [body.country], regions: [], restOfWorld: false, rates: [{ id: "r1", zoneId: "z1", name: "Standard", kind: "flat", priceCents: body.home.priceCents, minValue: null, maxValue: null, tiers: [], freeOverCents: null, minDays: null, maxDays: null, active: true, position: 0 }] }
      p.profiles = [{ ...p.profiles[0], zones: [zone] }]
      const f = body.shipFrom
      if (f) {
        const country = f.country || body.country
        p.locations = p.locations.map((l, i) => (i === 0 ? { ...l, addressLine1: f.addressLine1, addressLine2: f.addressLine2 || null, city: f.city, region: checks.regionCode(country, f.region) ?? (f.region || null), postalCode: f.postalCode || null, country } : l))
      }
      out = { profiles: p.profiles, settings: p.settings, locations: p.locations, made: 1 }
    } else if (u === "/api/store/settings" && m === "GET") out = state.store
    else if (u === "/api/store/settings" && m === "PUT") {
      if ("legal" in body && body.legal) {
        const checked = checks.checkBusiness(body.legal)
        if (!checked.ok) { status = 400; out = { error: checked.error } }
        else { state.store.settings.legal = checked.value; out = { settings: state.store.settings } }
      } else out = { settings: state.store.settings }
    } else { status = 404; out = { error: "Not found." }; unmocked.push(`${m} ${u}`) }
    setTimeout(() => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(out)) }, 60)
  })
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${server.address().port}`

/* ── checks ── */
const tally = new Map()
let broken = 0
const expect = (area, ok, what, got = "") => {
  const t = tally.get(area) ?? { pass: 0, fail: 0 }
  ok ? t.pass++ : t.fail++
  tally.set(area, t)
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${ok ? "" : `   ${String(got).slice(0, 500)}`}`)
  if (!ok) broken++
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }) }
const clickText = (page, re, scope = "body") => page.evaluate((src, s) => { const b = [...document.querySelectorAll(`${s} button`)].find((x) => new RegExp(src).test(x.innerText.trim()) || new RegExp(src).test(x.getAttribute("aria-label") ?? "")); if (b) { b.scrollIntoView({ block: "center" }); b.click() } return !!b }, re.source, scope)

/** A person typing: the field cleared, focused, then each key. */
async function typeInto(page, sel, value) {
  await page.evaluate((s) => { const i = document.querySelector(s); i.scrollIntoView({ block: "center" }); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ""); i.dispatchEvent(new Event("input", { bubbles: true })) }, sel)
  if (value) { await page.focus(sel); await page.keyboard.type(value, { delay: 2 }) }
}
async function pick(page, sel, value) {
  await page.select(sel, value)
}
/**
 * The browser's autofill, as Chrome does it: field after field in the
 * page's order, the value set past React's tracker, then input and change.
 * Each field is looked up when its turn comes, as Chrome's refill does when
 * a field changes under it. A select gets the option whose value or words
 * match, as Chrome matches a state.
 */
async function autofill(page, fields) {
  for (const [sel, value] of fields) {
    await page.evaluate((s, v) => {
      const el = document.querySelector(s)
      if (!el) return
      if (el.tagName === "SELECT") {
        const opt = [...el.options].find((o) => o.value === v || o.text === v)
        if (!opt) return
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, opt.value)
      } else Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v)
      el.dispatchEvent(new Event("input", { bubbles: true }))
      el.dispatchEvent(new Event("change", { bubbles: true }))
    }, sel, value)
    await wait(20)
  }
}
async function layout(page, area, label, saveSel) {
  const geo = await page.evaluate((s) => {
    const sideways = Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
    const wide = [...document.querySelectorAll("#app *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 0.5 && getComputedStyle(e).position !== "fixed" }).slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)}`)
    const nav = document.querySelector("[data-probe-nav]")
    const bar = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().height : 0
    const btn = s ? document.querySelector(s) : null
    let clear = true
    let room = null
    if (btn) {
      /* In whatever scrolls it (the app scrolls in .app-content-scroll, not the document): at the end of that scroll, is the button above the bar? */
      let sc = btn.parentElement
      while (sc && sc !== document.body && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement
      const doc = !sc || sc === document.body
      const box = doc ? { top: 0 } : sc.getBoundingClientRect()
      const el = doc ? document.scrollingElement : sc
      const r = btn.getBoundingClientRect()
      const bottom = r.bottom - box.top + el.scrollTop
      room = Math.round(el.scrollHeight - el.clientHeight + window.innerHeight - bar - box.top - bottom)
      clear = room >= 0
      if (!clear) room = `${room} (in ${doc ? "the document" : `${sc.tagName}.${String(sc.className).slice(0, 60)}`}, ${el.scrollHeight}/${el.clientHeight}, button ${Math.round(r.top)}..${Math.round(r.bottom)}, ${btn.innerText.trim()})`
    }
    return { sideways, wide, bar, clear, room }
  }, saveSel)
  expect(area, geo.sideways === 0 && geo.wide.length === 0, `${label}: nothing runs off the side`, JSON.stringify(geo))
  if (saveSel) expect(area, geo.clear, `${label}: the save button scrolls clear of the bottom bar (${geo.bar}px bar, ${geo.room}px to spare)`, JSON.stringify(geo))
}
const lastPost = (re) => [...posted].reverse().find((p) => re.test(p.url))
const alertText = (page, scope) => page.evaluate((s) => [...document.querySelectorAll(`${s} [role="alert"], ${s} .text-\\[\\#b42318\\], ${s} [data-notice]`)].map((e) => e.innerText).join(" | ") || (document.querySelector(s)?.innerText ?? ""), scope)

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox"], headless: true })
const VIEWPORTS = [
  ["1440", { width: 1440, height: 900, deviceScaleFactor: 1 }],
  ["390", { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]
async function open(viewport, view, currency) {
  const page = await browser.newPage()
  await page.setViewport(viewport)
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  page.on("dialog", (d) => d.accept())
  await page.goto(`${base}/?view=${view}&currency=${currency}`)
  await wait(900)
  return { page, errors }
}

const FORM = "[data-location-form]"
const F = {
  name: `${FORM} > div:first-child input:not([autocomplete])`,
  country: `${FORM} select[autocomplete="country"]`,
  line1: `${FORM} input[autocomplete="address-line1"]`,
  line2: `${FORM} input[autocomplete="address-line2"]`,
  city: `${FORM} input[autocomplete="address-level2"]`,
  region: `${FORM} [autocomplete="address-level1"]`,
  postal: `${FORM} input[autocomplete="postal-code"]`,
  save: `${FORM} [data-location-save]`,
}
/** What a saved location should carry for this address. */
function sameAddress(body, cc, a) {
  const want = { country: cc, addressLine1: a.line1, city: a.city, postalCode: a.postal }
  const bad = Object.entries(want).filter(([k, v]) => (body?.[k] ?? "") !== v).map(([k, v]) => `${k}: ${JSON.stringify(body?.[k])} != ${JSON.stringify(v)}`)
  if ((body?.region || null) !== (a.code || null)) bad.push(`region: ${JSON.stringify(body?.region)} != ${JSON.stringify(a.code)}`)
  return bad
}
async function typeLocation(page, cc, a, { name = true, country = true } = {}) {
  if (name) await typeInto(page, F.name, a.name)
  if (country) await pick(page, F.country, cc)
  await wait(50)
  await typeInto(page, F.line1, a.line1)
  await typeInto(page, F.line2, a.line2)
  await typeInto(page, F.city, a.city)
  if (a.region?.pick) await pick(page, F.region, a.region.pick)
  if (a.region?.text) await typeInto(page, F.region, a.region.text)
  await typeInto(page, F.postal, a.postal)
}

try {
  for (const cc of ONLY) {
    const a = ADDRESSES[cc]
    for (const [label, viewport] of VIEWPORTS) {
      const tag = `${cc} ${label}px`

      /* ── ADD ── */
      console.log(`\nLocations › Add location, ${tag}`)
      state = freshState(cc)
      posted = []
      refuse = false
      let { page, errors } = await open(viewport, "locations", a.currency)
      expect("add", await clickText(page, /^Add location$/), `${tag}: Add location opens the form`)
      await wait(200)
      const startCountry = await page.$eval(F.country, (s) => s.value).catch(() => null)
      expect("add", startCountry === cc, `${tag}: the country starts as the store's`, startCountry)
      await typeLocation(page, cc, a)
      await layout(page, "add", tag, F.save)
      await shot(page, `add-${cc}-${label}`)
      refuse = true
      expect("add", await page.$eval(F.save, (b) => !b.disabled), `${tag}: Add location can be pressed`)
      await page.click(F.save)
      await wait(400)
      const refused = await alertText(page, FORM)
      expect("add", refused.includes(REFUSAL) && (await page.$eval(F.save, (b) => !b.disabled)), `${tag}: a refusal is shown in words and the button works again`, refused)
      refuse = false
      posted = []
      await page.click(F.save)
      await wait(600)
      const added = lastPost(/^\/api\/physical\/locations$/)
      const bad = sameAddress(added?.body, cc, a)
      expect("add", !!added && bad.length === 0 && added.body.name === a.name && added.body.addressLine2 === a.line2, `${tag}: the body carries the address (country ${cc}${a.code ? `, region ${a.code}` : ""})`, bad.join("; ") || JSON.stringify(added?.body))
      const kept = state.physical.locations.find((l) => l.name === a.name)
      expect("add", !!kept && kept.country === cc && (kept.region ?? null) === (a.code ?? null), `${tag}: the server kept it as sent`, JSON.stringify(kept))
      const listed = await page.evaluate((n) => !document.querySelector("[data-location-form]") && [...document.querySelectorAll("[data-location]")].some((li) => li.innerText.includes(n)), a.name)
      expect("add", listed, `${tag}: the form closes on the new row`)
      expect("add", errors.length === 0, `${tag}: no page errors`, errors.join(" "))
      await page.close()

      /* ── EDIT ── */
      console.log(`\nLocations › edit Home (no address yet), ${tag}`)
      state = freshState(cc)
      posted = []
      ;({ page, errors } = await open(viewport, "locations", a.currency))
      expect("edit", await clickText(page, /^Edit Home$/), `${tag}: the pencil opens Home`)
      await wait(200)
      expect("edit", await page.$eval(F.save, (b) => b.disabled), `${tag}: Save location waits for a change`)
      await typeLocation(page, cc, a, { name: false })
      expect("edit", await page.$eval(F.save, (b) => !b.disabled), `${tag}: Save location can be pressed once the address is typed`)
      await layout(page, "edit", tag, F.save)
      await page.click(F.save)
      await wait(600)
      const edited = lastPost(/^\/api\/physical\/locations\//)
      const badEdit = sameAddress(edited?.body, cc, a)
      expect("edit", !!edited && edited.method === "PATCH" && badEdit.length === 0, `${tag}: PATCH carries the address`, badEdit.join("; ") || JSON.stringify(edited?.body))
      const row = await page.evaluate(() => document.querySelector('[data-location="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]')?.innerText ?? "")
      expect("edit", row.includes(a.city), `${tag}: the row shows the city at once`, row)
      expect("edit", errors.length === 0, `${tag}: no page errors`, errors.join(" "))
      await shot(page, `edit-${cc}-${label}`)
      await page.close()

      /* ── AUTOFILL ── */
      console.log(`\nLocations › Add location, browser autofill, ${tag}`)
      state = freshState("")
      posted = []
      ;({ page, errors } = await open(viewport, "locations", a.currency))
      await clickText(page, /^Add location$/)
      await wait(200)
      /* Every field, the country with them, in the page's order; the state as a name where the field is a list. */
      await typeInto(page, F.name, a.name)
      const full = [[F.country, cc], [F.line1, a.line1], [F.line2, a.line2], [F.city, a.city], [F.region, a.region ? (a.region.autofill ?? a.region.text) : ""], [F.postal, a.postal]]
      await autofill(page, full.filter(([, v]) => v !== ""))
      await wait(150)
      expect("autofill", await page.$eval(F.save, (b) => !b.disabled), `${tag}: Add location can be pressed after autofill`)
      await page.click(F.save)
      await wait(600)
      const filled = lastPost(/^\/api\/physical\/locations$/)
      const badFill = sameAddress(filled?.body, cc, a)
      expect("autofill", !!filled && badFill.length === 0, `${tag}: autofilled address arrives whole`, badFill.join("; ") || JSON.stringify(filled?.body ?? (await alertText(page, FORM))))
      await page.close()

      /* The region typed into the text field before the country, then the country picked (Chrome fills in page order, but a person may fill in theirs). */
      if (a.region) {
        state = freshState("")
        posted = []
        ;({ page, errors } = await open(viewport, "locations", a.currency))
        await clickText(page, /^Add location$/)
        await wait(200)
        await typeInto(page, F.name, a.name)
        await autofill(page, [[F.line1, a.line1], [F.city, a.city], [F.region, a.region.autofill === "NY" ? "New York" : a.region.autofill === "ON" ? "Ontario" : a.region.text], [F.postal, a.postal], [F.country, cc]])
        await wait(150)
        await page.click(F.save)
        await wait(600)
        const late = lastPost(/^\/api\/physical\/locations$/)
        const badLate = sameAddress(late?.body, cc, a)
        expect("autofill", !!late && badLate.length === 0, `${tag}: a state typed before the country is kept, as its code`, badLate.join("; ") || JSON.stringify(late?.body ?? (await alertText(page, FORM))))
        await page.close()
      }

      /* The country already the store's, the state select left as it was: say what is missing, send nothing. */
      if (a.region?.pick) {
        state = freshState(cc)
        posted = []
        ;({ page, errors } = await open(viewport, "locations", a.currency))
        await clickText(page, /^Add location$/)
        await wait(200)
        await typeInto(page, F.name, a.name)
        await autofill(page, [[F.line1, a.line1], [F.city, a.city], [F.postal, a.postal]])
        await wait(150)
        expect("autofill", await page.$eval(F.save, (b) => !b.disabled), `${tag}: state left empty, Add location can still be pressed`)
        await page.click(F.save)
        await wait(500)
        const said = await alertText(page, FORM)
        const sent = lastPost(/^\/api\/physical\/locations$/)
        expect("autofill", !sent && /state|province/i.test(said), `${tag}: state left empty, the form asks for it and sends nothing`, `${said} sent=${JSON.stringify(sent?.body ?? null)}`)
        if (!sent) {
          await pick(page, F.region, a.region.pick)
          await page.click(F.save)
          await wait(600)
          const after = lastPost(/^\/api\/physical\/locations$/)
          expect("autofill", !!after && sameAddress(after.body, cc, a).length === 0, `${tag}: with the state chosen, it saves`, JSON.stringify(after?.body))
        }
        await page.close()
      }

      /* ── QUICK ── */
      console.log(`\nShipping › Quick setup › Ships from, ${tag}`)
      state = freshState(cc)
      posted = []
      ;({ page, errors } = await open(viewport, "delivery", a.currency))
      const hasCard = await page.evaluate(() => document.querySelector("[data-quick-setup]")?.getAttribute("data-quick-setup"))
      expect("quick", hasCard === cc, `${tag}: Quick setup is for ${cc}`, hasCard)
      expect("quick", await clickText(page, /^Add address$/, '[data-setup-part="from"]'), `${tag}: Ships from › Add address opens the fields`)
      await wait(150)
      const Q = '[data-setup-part="from"]'
      await typeInto(page, `${Q} input[autocomplete="address-line1"]`, a.line1)
      await typeInto(page, `${Q} input[autocomplete="address-level2"]`, a.city)
      if (a.region?.pick) await pick(page, `${Q} select[autocomplete="address-level1"]`, a.region.pick)
      if (a.region?.text) await typeInto(page, `${Q} input[autocomplete="address-level1"]`, a.region.text)
      await typeInto(page, `${Q} input[autocomplete="postal-code"]`, a.postal)
      await typeInto(page, '[data-setup-price="home"]', "5")
      const abroad = await page.$('[data-setup-price="abroad"]')
      if (abroad) await typeInto(page, '[data-setup-price="abroad"]', "15")
      await layout(page, "quick", tag, "[data-setup-save]")
      await shot(page, `quick-${cc}-${label}`)
      refuse = true
      await page.click("[data-setup-save]")
      await wait(400)
      const qRefused = await page.evaluate(() => document.querySelector("[data-quick-setup]")?.innerText ?? "")
      expect("quick", qRefused.includes(REFUSAL) && (await page.$eval("[data-setup-save]", (b) => !b.disabled)), `${tag}: a refusal is shown and Use this setup works again`, qRefused.slice(-300))
      refuse = false
      posted = []
      await page.click("[data-setup-save]")
      await wait(700)
      const q = lastPost(/quick-setup/)
      const f = q?.body?.shipFrom
      const badQ = f ? sameAddress({ ...f, country: f.country || q.body.country, region: checks.regionCode(f.country || q.body.country, f.region) ?? (f.region || null) }, cc, a) : ["no shipFrom"]
      expect("quick", !!q && q.body.country === cc && badQ.length === 0 && (!f.region || f.region === (a.code ?? "")), `${tag}: shipFrom carries the address`, badQ.join("; ") || JSON.stringify(q?.body))
      const home = state.physical.locations[0]
      expect("quick", home.addressLine1 === a.line1 && home.country === cc, `${tag}: the default location now has it`, JSON.stringify(home))
      expect("quick", errors.length === 0, `${tag}: no page errors`, errors.join(" "))
      await page.close()

      /* ── BUSINESS ── */
      console.log(`\nStore details › Business details, ${tag}`)
      state = freshState(cc)
      posted = []
      ;({ page, errors } = await open(viewport, "store", a.currency))
      expect("business", await clickText(page, /^Add business details$/), `${tag}: Add business details opens the form`)
      await wait(150)
      await typeInto(page, "#legal-name", `${a.name} Ltd`)
      expect("business", (await page.$eval("#legal-country", (s) => s.value)) === cc, `${tag}: the country starts as the store's`)
      await typeInto(page, "#legal-line1", a.line1)
      await typeInto(page, "#legal-line2", a.line2)
      await typeInto(page, "#legal-city", a.city)
      await typeInto(page, "#legal-postal", a.postal)
      const regionTag = await page.$eval("#legal-region", (e) => e.tagName).catch(() => null)
      if (a.region?.pick) {
        if (regionTag === "SELECT") await pick(page, "#legal-region", a.region.pick)
        else await typeInto(page, "#legal-region", a.region.pick)
      }
      if (a.region?.text) await typeInto(page, "#legal-region", a.region.text)
      if (a.tax) await typeInto(page, "#legal-tax-id", a.tax)
      const B = "[data-business-details]"
      const bSave = `${B} [data-save-state]`
      await layout(page, "business", tag, bSave)
      await shot(page, `business-${cc}-${label}`)
      refuse = true
      expect("business", await page.$eval(bSave, (b) => !b.disabled), `${tag}: Save can be pressed`)
      await page.click(bSave)
      await wait(400)
      const bRefused = await page.evaluate((s) => document.querySelector(s)?.innerText ?? "", B)
      expect("business", bRefused.includes(REFUSAL), `${tag}: a refusal is shown in words`, bRefused.slice(-200))
      refuse = false
      posted = []
      await page.click(bSave)
      await wait(600)
      const legal = lastPost(/\/api\/store\/settings/)?.body?.legal
      const badB = legal ? sameAddress({ country: legal.country, addressLine1: legal.line1, city: legal.city, postalCode: legal.postalCode, region: legal.region }, cc, a) : ["no legal"]
      expect("business", badB.length === 0, `${tag}: the body carries the business address`, badB.join("; ") || JSON.stringify(legal))
      const keptLegal = state.store.settings.legal
      const bText = await page.evaluate((s) => document.querySelector(s)?.innerText ?? "", B)
      expect("business", !!keptLegal && keptLegal.line1 === a.line1 && !/Enter|Check/.test(bText.split("Save")[0].slice(-200)), `${tag}: the server's own check accepts it`, `${JSON.stringify(keptLegal)} ${bText.slice(-200)}`)
      expect("business", errors.length === 0, `${tag}: no page errors`, errors.join(" "))
      await page.close()
    }
  }

  /* ── FIRST ── */
  for (const [label, viewport] of VIEWPORTS) {
    console.log(`\nThe first question, ${label}px`)
    state = freshState("US", { onboarded: false })
    posted = []
    const { page, errors } = await open(viewport, "delivery", "USD")
    const save = "[data-fulfil-choice] ~ [data-form-actions] [data-save-state], [data-form-actions] [data-save-state]"
    expect("first", await page.$eval(save, (b) => b.disabled), `${label}px: Continue waits for an answer`)
    await page.click('[data-fulfil-model="self"]')
    await layout(page, "first", `${label}px`, save)
    refuse = true
    await page.click(save)
    await wait(400)
    const said = await page.evaluate(() => document.querySelector("[data-shipping-settings]")?.innerText ?? "")
    expect("first", said.includes(REFUSAL) && (await page.$eval(save, (b) => !b.disabled)), `${label}px: a refusal is shown and Continue works again`, said.slice(0, 300))
    refuse = false
    posted = []
    await page.click(save)
    await wait(900)
    const ob = lastPost(/onboarding/)
    expect("first", ob?.body?.model === "self", `${label}px: Continue sends the answer`, JSON.stringify(ob?.body))
    const quick = await page.evaluate(() => !!document.querySelector('[data-quick-setup] [data-setup-part="from"]'))
    expect("first", quick, `${label}px: Quick setup follows, with Ships from`)
    expect("first", errors.length === 0, `${label}px: no page errors`, errors.join(" "))
    await page.close()
  }

  /* ── DEFAULT ── */
  for (const [label, viewport] of VIEWPORTS) {
    console.log(`\nStore details › Where orders ship from, two locations, no default, ${label}px`)
    state = freshState("US", { locations: 2, defaultLocation: false })
    posted = []
    const { page, errors } = await open(viewport, "store", "USD")
    await wait(600)
    const shown = await page.$eval("#store-location", (s) => s.value).catch(() => null)
    const button = await page.evaluate(() => { const s = document.querySelector("#store-location"); return !!s?.closest("section")?.querySelector("[data-save-state]") })
    expect("default", shown !== null && button, `${label}px: the first location shown can be saved as the default`, `select=${shown} save=${button}`)
    if (button) {
      await page.evaluate(() => document.querySelector("#store-location").closest("section").querySelector("[data-save-state]").click())
      await wait(500)
      const put = lastPost(/\/api\/physical\/settings/)
      expect("default", put?.body?.defaultLocationId === shown, `${label}px: Save sends that location`, JSON.stringify(put?.body))
    }
    expect("default", errors.length === 0, `${label}px: no page errors`, errors.join(" "))
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
  rmSync(dir, { recursive: true, force: true })
}
if (unmocked.length) console.log(`\n(not answered by the probe's server: ${[...new Set(unmocked)].join(", ")})`)
console.log("\nSummary")
for (const [area, t] of tally) console.log(`  shipfrom-ui ${area.padEnd(9)} ${t.pass} passed, ${t.fail} failed`)
console.log(broken ? `\n${broken} check(s) failed\n` : "\nall checks passed\n")
process.exit(broken ? 1 : 0)
