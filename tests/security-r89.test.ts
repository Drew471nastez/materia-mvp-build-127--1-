/**
 * ===========================================================================
 *  ROUND 89, SECURITY: WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * Each block is one finding: the path from a real caller to the wrong
 * result, shown with the real functions, and what stops it coming back.
 *
 *   R89-1  a translation saved as plain words kept a tag that never closes
 *          (`<img src=x onerror=…//`). The website's rich text sections
 *          draw a translation as markup, on the live site and in the
 *          builder's canvas on storelib.com, so it ran there. The `rich`
 *          flag that chose the cleaner was the browser's to send.
 *   R89-2  /api/community-roles/discord/join and telegram/join took
 *          ?back=/<tab>/evil.com: the check refused "//" and newlines but
 *          not a tab, and the URL parser drops a tab, so the redirect went
 *          to https://evil.com from a storelib.com link, signed in or not.
 *   R89-3  checkout's Back took ?from=/<tab>/evil.com the same way: a link
 *          to a real Storelib checkout whose Back button, and the arrow's
 *          href, went to https://evil.com.
 */
import { existsSync } from "node:fs"
import { saveTranslations } from "@/lib/markets/server"
import { localizeSections, translationMap, valueFor, sourceHash, MAX_TRANSLATION_LENGTH, type TranslationRow } from "@/lib/markets/translate"
import type { SectionInstance } from "@/lib/website-builder/types"
import { safeBack } from "@/lib/community-roles/oauth-state"
import * as returnUrl from "@/lib/checkout/return-url"
import { readCode } from "./_source"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 500)}`}`)
  }
}

/** A "<" a browser reads as the start of a tag: a letter, "/", "!" or "?" after it. */
const OPENS_TAG = /<[A-Za-z/!?]/
/** Every "<" that opens a tag has a ">" after it. */
const allClosed = (html: string) => {
  const end = html.lastIndexOf(">")
  return !OPENS_TAG.test(html.slice(end + 1))
}

function fakeDb() {
  const written: Record<string, unknown>[] = []
  const db = {
    from: () => {
      const q: Record<string, unknown> = {}
      for (const m of ["select", "eq", "in", "delete"]) q[m] = () => q
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok)
      q.upsert = (rows: Record<string, unknown>[]) => {
        written.push(...rows)
        return Promise.resolve({ error: null })
      }
      return q
    },
  }
  return { db, written }
}

const PAYLOAD = "<img src=x onerror=window.__r89=1//"
/** Where a rich text section draws its body: React writes the markup between its own tags. */
const drawn = (value: string) => `<div data-rich-text="">${value}</div><p id="after">after</p>`

const browserProofs: { name: string; html: string; runs: boolean }[] = []

/* ── R89-1 ───────────────────────────────────────────────────────────────── */

async function translationsNeverOpenATag() {
  console.log("\nR89-1. A translation is never a tag left open")

  const plain = fakeDb()
  /* PUT /api/store/translations takes `rich` from the request body (app/api/store/translations/route.ts). */
  await saveTranslations(plain.db as never, "store-a", "fr", [{ key: "section:s1:body", value: PAYLOAD, source: "<p>Linen, by hand.</p>", approved: true, rich: false }], "member-1")
  const stored = String(plain.written[0]?.value ?? "")
  check("saved as plain words, a tag that never closes is not kept as one", stored !== "" && allClosed(stored), stored)
  check("  and the words are kept", /img src=x/.test(stored), stored)
  browserProofs.push({ name: "R89-1 the stored value drawn as a rich text body", html: drawn(stored), runs: false })

  const tidy = fakeDb()
  await saveTranslations(tidy.db as never, "store-a", "fr", [{ key: "section:s1:heading", value: "5 < 10 and a<3, then <b>bold</b>", source: "5 < 10", approved: true }], "member-1")
  check("ordinary words with a < in them are kept as written", String(tidy.written[0]?.value) === "5 < 10 and a<3, then bold", tidy.written[0]?.value)

  const long = fakeDb()
  const tail = `<a href="https://example.com/a-long-address">read on</a></p>`
  const big = `<p>${"a".repeat(MAX_TRANSLATION_LENGTH - 20)}${tail}`
  await saveTranslations(long.db as never, "store-a", "fr", [{ key: "section:s1:body", value: big, source: "<p>Long</p>", approved: true, rich: true }], "member-1")
  const cut = String(long.written[0]?.value ?? "")
  check("rich text cut to length is never cut inside a tag", cut.length > 0 && cut.length <= MAX_TRANSLATION_LENGTH && allClosed(cut), cut.slice(-80))

  /* A row saved before this round, drawn now: the live site and the canvas read rows through translationMap. */
  const row: TranslationRow = { key: "section:s1:body", value: PAYLOAD, sourceHash: sourceHash("<p>Linen, by hand.</p>"), status: "approved", source: "manual" }
  const map = translationMap([row])
  const shown = valueFor(map, "section:s1:body", { approvedOnly: true, fresh: true }, "<p>Linen, by hand.</p>") ?? ""
  check("a row saved before is read without the open tag", shown !== "" && allClosed(shown), shown)
  const section = { id: "s1", type: "rich_text", settings: { body: "<p>Linen, by hand.</p>" } } as unknown as SectionInstance
  const [laid] = localizeSections([section], map, () => [{ id: "body", type: "richtext", label: "Body" }] as never, () => undefined, { approvedOnly: true, fresh: true })
  const body = String((laid.settings as Record<string, unknown>).body)
  check("  and the section the canvas draws carries no open tag", body !== "<p>Linen, by hand.</p>" && allClosed(body), body)
  browserProofs.push({ name: "R89-1 a row saved before, drawn through the canvas's lay over", html: drawn(body), runs: false })
  browserProofs.push({ name: "R89-1 control: the value as it was stored before this round runs", html: drawn(PAYLOAD), runs: true })

  const rich = translationMap([{ ...row, value: `<p>Fait <a href="https://example.com/">main</a>.</p>` }])
  check("a clean rich translation is laid over unchanged", valueFor(rich, "section:s1:body") === `<p>Fait <a href="https://example.com/">main</a>.</p>`)
}

/* ── R89-2 ───────────────────────────────────────────────────────────────── */

function joinBackStaysOnStorelib() {
  console.log("\nR89-2. Join Discord or Telegram goes back to a page of Storelib only")
  /* lib/community-roles/route-helpers.ts backTo: new URL(safeBack(path) ?? "/account/library", platformOrigin()). */
  const landing = (raw: string) => new URL(safeBack(raw) ?? "/account/library", "https://storelib.com")
  for (const raw of ["/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/\t\t/evil.com/login", "/\u0000/evil.com", " /x"]) {
    const to = landing(raw)
    check(`back=${JSON.stringify(raw)} lands on storelib.com`, to.host === "storelib.com", to.toString())
  }
  check("a page of Storelib is kept", safeBack("/account/library?tab=courses") === "/account/library?tab=courses")
  check("  //, a backslash and an address elsewhere are refused as before", safeBack("//evil.com") === null && safeBack("/\\evil.com") === null && safeBack("https://evil.com") === null)
  const helpers = readCode("lib/community-roles/route-helpers.ts")
  check("backTo still reads every back through safeBack", /new URL\(safeBack\(path\) \?\? "\/account\/library"/.test(helpers))
}

/* ── R89-3 ───────────────────────────────────────────────────────────────── */

const BAD_FROM = ["/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/\t\t/evil.com/login", "/\u0000/evil.com", "/\\evil.com", "//evil.com", "https://evil.com"]

function checkoutBackStaysHere() {
  console.log("\nR89-3. Checkout's Back with ?from= goes to a page of Storelib only")
  const fromPath = (returnUrl as Record<string, unknown>).checkoutFromPath as ((raw: string | null) => string | null) | undefined
  check("lib/checkout/return-url.ts has checkoutFromPath", typeof fromPath === "function")
  if (typeof fromPath === "function") {
    for (const raw of BAD_FROM) {
      const kept = fromPath(raw)
      const to = new URL(kept ?? "/u/maker/p/thing", "https://storelib.com")
      check(`from=${JSON.stringify(raw)} lands on storelib.com`, kept === null && to.host === "storelib.com", { kept, to: to.toString() })
    }
    check("a product page on Storelib is kept", fromPath("/u/maker/p/thing?ref=home") === "/u/maker/p/thing?ref=home")
    check("no from is no from", fromPath(null) === null && fromPath("") === null)
  }
  const client = readCode("app/(storelib)/checkout/checkout-client.tsx")
  check("checkout-client reads ?from= through checkoutFromPath", /checkoutFromPath\(searchParams\.get\("from"\)\)/.test(client))
  check("  and nowhere with the old inline check", !/from\.startsWith\("\/"\) && !from\.startsWith\("\/\/"\)/.test(client))
}

/* ── In a real browser ───────────────────────────────────────────────────── */

async function inChromium() {
  const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
  const exe = existsSync(CHROMIUM) ? CHROMIUM : [`${CHROMIUM}/chrome-linux/chrome`, "/usr/bin/chromium"].find((p) => existsSync(p))
  if (!exe) {
    console.log("\n(no Chromium here: the browser proofs are skipped)")
    return
  }
  console.log("\nIn Chromium: each value drawn where the page draws it")
  const puppeteer = (await import("puppeteer-core")).default
  const browser = await puppeteer.launch({ executablePath: exe, args: ["--no-sandbox", "--disable-gpu"] })
  try {
    const page = await browser.newPage()
    for (const p of browserProofs) {
      await page.setContent(`<!doctype html><meta charset="utf-8"><body>${p.html}</body>`, { waitUntil: "load" })
      await new Promise((r) => setTimeout(r, 150))
      const ran = await page.evaluate(() => (window as unknown as { __r89?: number }).__r89 === 1)
      check(`${p.name}: ${p.runs ? "runs" : "runs nothing"}`, ran === p.runs, { ran })
    }
    /* What the browser does with the old rule's pick: location.replace("/<tab>/evil.com") from a Storelib page. */
    const asked: string[] = []
    await page.setRequestInterception(true)
    page.on("request", (req) => {
      asked.push(req.url())
      if (new URL(req.url()).host === "storelib.test") req.respond({ status: 200, contentType: "text/html", body: "<!doctype html><title>checkout</title>" })
      else req.respond({ status: 200, contentType: "text/html", body: "<!doctype html><title>elsewhere</title>" })
    })
    await page.goto("https://storelib.test/checkout?productId=1", { waitUntil: "load" })
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.evaluate(() => window.location.replace("/\t/evil.com"))])
    check("control: the old rule's pick, /<tab>/evil.com, leaves for evil.com in a browser", new URL(page.url()).host === "evil.com", { url: page.url(), asked })
  } finally {
    await browser.close()
  }
}

async function main() {
  await translationsNeverOpenATag()
  joinBackStaysOnStorelib()
  checkoutBackStaysHere()
  await inChromium()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    for (const f of failures) console.log(`  - ${f}`)
    process.exit(1)
  }
}

main()
