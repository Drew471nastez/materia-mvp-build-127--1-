/**
 * Round 92: a published website's page waits for each read only once.
 *
 *   1  An imported theme's page put in its languages and market asks the
 *      rates, the translations and the products shown in their own words
 *      side by side, not one after another (measured live: 190 to 370 ms of
 *      "localize" in every drawn page). What it draws is the same, read for
 *      read, and STORELIB_SITE_SPEED_OFF=1 asks them in a row again.
 *   2  A release's theme files that are late are still asked while the rows
 *      are read, and the first with files is drawn; the rows' failure is
 *      thrown as soon as it comes, so no page waits longer than before.
 *
 * Stubs stand in for the data cache: each read answers after a set delay.
 *
 *   node scripts/run-push-tests.mjs (registered there)
 */
import { readCode } from "./_source"
import { CompatTheme, wrapCompatTemplate } from "@/lib/storelib-theme/compat/theme"
import type { SiteData } from "@/lib/storelib-theme/compat/site"
import { localizeCompatSite, localizeReads } from "@/lib/markets/compat"
import type { SiteLanguages } from "@/lib/markets/live"
import { sourceHash, type TranslationRow } from "@/lib/markets/translate"
import { firstFiles, siteSpeedOff } from "@/lib/website-builder/site-speed"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`)
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const section = (type: string, markup: string, settings: unknown[] = []) => `${wrapCompatTemplate(markup)}\n\n<schema>\n${JSON.stringify({ type, name: type, settings })}\n</schema>\n`

const PRODUCT = "11111111-2222-3333-4444-555555555555"
const files: Record<string, string> = {
  "layout/theme.storelib": wrapCompatTemplate(`<html><body>{{ content_for_layout }}</body></html>`),
  "sections/hdr.storelib": section("hdr", `<h1>{{ section.settings.heading }}</h1>`, [{ id: "heading", type: "text", label: "Heading" }]),
  "locales/en.default.json": JSON.stringify({ header: { welcome: "Welcome" } }),
}

function siteOf(): SiteData {
  return {
    creatorId: "c1",
    theme: new CompatTheme(files, {}, { assetUrl: (n) => `/a/${n}` }),
    pages: { home: [{ id: "h", type: "hdr", settings: { heading: "Handmade mugs" } }] },
    products: [{ id: PRODUCT, settings: { title: "Mug", price: "40", currency: "RON", slug: "mug" } }] as never,
    collections: [],
    menus: {},
    shop: { name: "Mugs", currency: "RON", moneyFormat: "{{amount}} lei" },
    host: "mugs.storelib.com",
  }
}

const LANGS: SiteLanguages = {
  saved: true,
  defaultLanguage: "en",
  others: ["fr"],
  markets: [{ id: "eu", name: "Europe", countries: ["FR", "DE"], currency: "EUR", primary: false, rounding: "none", adjustBps: 0, rate: 0.2 } as never],
  homeCountry: "RO",
}
const ROWS: TranslationRow[] = [{ key: "section:h:heading", value: "Tasses faites main", sourceHash: sourceHash("Handmade mugs"), status: "approved", source: "manual" }]

/** The data cache, stubbed: each read answers after `ms`, and is counted. */
function stubReads(ms: number) {
  const asked: string[] = []
  localizeReads.rates = async () => {
    asked.push("rates")
    await wait(ms)
    return { asOf: "2026-12-14", rates: { EUR: 1, RON: 5 } }
  }
  localizeReads.translations = async (_c: string, locale: string) => {
    asked.push(`translations:${locale}`)
    await wait(ms)
    return locale === "fr" ? ROWS : []
  }
  localizeReads.originals = async () => {
    asked.push("originals")
    await wait(ms)
    return []
  }
  return asked
}

async function timedLocalize(locale: string | null, market: string | null, country: string | null) {
  const t0 = performance.now()
  const out = await localizeCompatSite(siteOf(), locale, market, country, Promise.resolve(LANGS))
  return { out, ms: performance.now() - t0 }
}

/** What a draw reads from the localized site, as plain data. */
function shape(s: SiteData) {
  return JSON.stringify({ i18n: s.i18n, pages: s.pages, products: s.products, shop: s.shop, extra: s.extraBodyEnd })
}

async function main() {
  console.log("\n1  AN IMPORTED THEME'S LANGUAGES AND MARKET, READ SIDE BY SIDE\n")
  const MS = 60
  for (const [label, locale, market, country] of [
    ["in French, in the euro market", "fr", "eu", "FR"],
    ["in the website's own language, in the euro market", null, "eu", "DE"],
    ["in French, at the store's own prices", "fr", null, "RO"],
  ] as const) {
    process.env.STORELIB_SITE_SPEED_OFF = "1"
    const serialAsked = stubReads(MS)
    const serial = await timedLocalize(locale, market, country)
    delete process.env.STORELIB_SITE_SPEED_OFF
    const sideAsked = stubReads(MS)
    const side = await timedLocalize(locale, market, country)
    console.log(`     ${label}: one after another ${Math.round(serial.ms)} ms (${serialAsked.length} reads), side by side ${Math.round(side.ms)} ms (${sideAsked.length} reads)`)
    check(`${label}: the same site either way`, shape(serial.out) === shape(side.out), { serial: shape(serial.out).slice(0, 200), side: shape(side.out).slice(0, 200) })
    check(`  side by side waits about one read, not one per read`, side.ms < MS * 1.9, Math.round(side.ms))
    check(`  one after another waited for each (the old way, kept behind the switch)`, serial.ms >= MS * 2.5, Math.round(serial.ms))
    check(`  the rates read once, not once for the market and again for the selector`, sideAsked.filter((a) => a === "rates").length === 1, sideAsked)
  }
  {
    stubReads(MS)
    const { out } = await timedLocalize("fr", "eu", "FR")
    const html = JSON.stringify(out.pages)
    check("the translation is laid over", html.includes("Tasses faites main"), html)
    check("  and the price shown in the market's currency", out.shop.currency === "EUR" || /EUR|€/.test(JSON.stringify(out.shop)), out.shop)
  }
  {
    /* A store that never saved Markets and languages asks nothing more than before. */
    const asked = stubReads(MS)
    const t0 = performance.now()
    const out = await localizeCompatSite(siteOf(), null, null, null, Promise.resolve({ saved: false, defaultLanguage: "en", others: [], markets: [] }))
    check("a store without languages asks no translation, rate or original", asked.length === 0 && performance.now() - t0 < MS, asked)
    check("  and is drawn in its theme's own language", out.i18n?.locale === out.theme.language, out.i18n)
  }
  {
    /* A read that fails is what it was before: no translation, and the market's own rate where it has one. */
    const failing = () => {
      stubReads(MS)
      localizeReads.translations = async () => {
        throw new Error("down")
      }
      localizeReads.rates = async () => {
        throw new Error("down")
      }
    }
    process.env.STORELIB_SITE_SPEED_OFF = "1"
    failing()
    const before = await timedLocalize("fr", "eu", "FR")
    delete process.env.STORELIB_SITE_SPEED_OFF
    failing()
    const now = await timedLocalize("fr", "eu", "FR")
    check("failed translations and rates reads draw what they drew before", shape(before.out) === shape(now.out), { before: shape(before.out).slice(0, 200), now: shape(now.out).slice(0, 200) })
    check("  the words as written", JSON.stringify(now.out.pages).includes("Handmade mugs"))
  }

  {
    const route = readCode("app/api/site-theme/site/[username]/[[...path]]/route.ts")
    check("Server-Timing says the language reads apart from the work (localize_reads)", /timing\.push\(`localize_reads;dur=\$\{Math\.round\(localizeReads\)\}`\)/.test(route) && /mark\("localize"\)/.test(route))
  }

  console.log("\n2  A LATE RELEASE IS STILL ASKED WHILE THE ROWS ARE READ\n")
  {
    const later = <T,>(ms: number, v: T) => wait(ms).then(() => v)
    const fail = (ms: number) => wait(ms).then(() => Promise.reject(new Error("theme files: no answer in 2451ms")))
    const t0 = performance.now()
    const a = await firstFiles(later(30, { from: "release" }), later(200, { from: "rows" }))
    check("the release's files, arriving first, are drawn", a.from === "release" && performance.now() - t0 < 150, { a, ms: performance.now() - t0 })
    const b = await firstFiles(later(200, { from: "release" }), later(30, { from: "rows" }))
    check("  the rows', arriving first, are drawn", b.from === "rows", b)
    const c = await firstFiles(later(80, { from: "release" }), fail(30)).catch((e: Error) => e)
    check("  the rows failing first is thrown at once, the release not waited for past it", c instanceof Error && /no answer/.test(c.message), c)
    const d = await firstFiles(later(10, null), later(40, { from: "rows" }))
    check("  a release with no files leaves the rows to answer", d.from === "rows", d)
    const e = await firstFiles(Promise.reject(new Error("x")), fail(20)).catch((x: Error) => x)
    check("  both failing is the rows' error, as before", e instanceof Error && /no answer/.test(e.message), e)
    const f = await firstFiles(later(10, { from: "release" }), fail(40))
    check("  a release that answers before the rows fail is drawn (the page production lost)", f.from === "release", f)
  }
  {
    const site = readCode("lib/website-builder/compat-site.ts")
    check("compat-site races the late release and the rows", /return firstFiles\(blobs, liveFiles\(admin, row\.id, rowsKey, siteTags, patient\)\)/.test(site))
    check("  only when the release was late, and not with the switch off", /if \(!first\.late \|\| siteSpeedOff\(\)\) return liveFiles\(/.test(site))
    check("  a release on time is drawn as before", /if \(first\.value\) return first\.value/.test(site))
    check("the switch reads STORELIB_SITE_SPEED_OFF=1 only", siteSpeedOff({ STORELIB_SITE_SPEED_OFF: "1" }) && !siteSpeedOff({}) && !siteSpeedOff({ STORELIB_SITE_SPEED_OFF: "0" }))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
