/**
 * ROUND 81: A CART'S DISCOUNT CODE AND NOTE OUTLIVE A PAGE LOAD
 *
 * The cart keeps its code and note beside its lines (lib/website-builder/
 * cart-extras): a /discount/<code> link writes the code there and goes on to
 * the shop, the cart page writes what was applied, and the cart page reads it
 * back. The provider (components/website-builder/site-cart.tsx) threw it away
 * on every page load: its write effect ran in the same commit as its read,
 * still holding the empty first render, so it wrote an empty cart for a
 * moment and, the cart being empty, removed the code and note. A buyer who
 * followed a discount link, or applied a code on /cart and went back to the
 * shop, reached checkout paying full price.
 *
 * Run in headless Chromium with the real provider (tests/_headless/
 * site-cart-probe.tsx): localStorage as a browser keeps it, the page loaded,
 * and what is left read back.
 *
 *   npx tsx tests/site-cart-extras-r81.test.ts
 */
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { cartExtrasKey } from "../lib/website-builder/cart-extras"
import { cartStorageKey } from "../lib/website-builder/cart"
import { stripComments } from "./_source"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`)
}

const root = process.cwd()
const SHOP = "5b1c0000-0000-4000-8000-0000000000f1"
const ORIGIN = "https://shop.example.test"
const LINE = { productId: "5b1c0000-0000-4000-8000-0000000000a1", variantId: null, title: "Guide", variantName: null, priceCents: 2500, thumbnailUrl: null, slug: "guide", digital: true, quantity: 1, currency: "USD" }
const EXTRAS = JSON.stringify({ code: "SPRING10", note: "Gift, please" })
const LINK_ONLY = JSON.stringify({ code: "SPRING10", note: "" })

type Cart = { add: (l: unknown) => void; remove: (k: string) => void }
type Probe = Window & { __cart: Cart; __writes: string[] }

async function main() {
  console.log("\n1. the pieces that end a cart forget its code too")
  {
    const src = (p: string) => stripComments(readFileSync(join(root, p), "utf8"))
    check("the website checkout's thank you page clears the code with the lines", /forgetCart\(shopId\)/.test(src("app/(storelib)/checkout/site/thanks/[token]/clear-cart.tsx")))
    check("the website checkout, paid for the whole cart, clears both", /forgetCart\(shopId\)/.test(src("app/(storelib)/checkout/site/site-checkout.tsx")))
    check("a free or cash on delivery order from the cart clears both", /forgetCart\(shopId\)/.test(src("app/(storelib)/checkout/physical/physical-checkout.tsx")))
  }

  console.log("\n2. in Chromium, with the real provider")
  const chrome = process.env.CHROME ?? "/opt/pw-browsers/chromium"
  if (!existsSync(chrome)) {
    console.log("  --    no Chromium here: unverified in a browser")
    return
  }
  const out = join(root, ".site-cart-r81-probe")
  mkdirSync(out, { recursive: true })
  try {
    const { build } = await import("esbuild")
    await build({
      entryPoints: [join(root, "tests/_headless/site-cart-probe.tsx")],
      bundle: true,
      format: "iife",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      alias: { "@": "." },
      banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
      loader: { ".css": "empty" },
      outfile: join(out, "app.js"),
      logLevel: "error",
      absWorkingDir: root,
      nodePaths: [join(root, "node_modules")],
    })
    const js = readFileSync(join(out, "app.js"), "utf8")
    const htmlFor = (page: string) => `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="app"></div><script>window.__SHOP__=${JSON.stringify(SHOP)};window.__PAGE__=${JSON.stringify(page)}</script><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`
    /* What /api/coupons/validate answers: the code's minimum is 30.00, so it applies once the basket has two guides. */
    let validations = 0
    const validate = (body: string | undefined) => {
      validations++
      const items = (JSON.parse(body || "{}").items ?? []) as unknown[]
      return items.length >= 2
        ? { ok: true, code: "SPRING10", label: "10% off", discountCents: 500, offerCents: 0, subtotalCents: 5000, totalCents: 4500 }
        : { ok: false, error: "Spend 30.00 to use this code." }
    }

    const puppeteer = (await import("puppeteer-core")).default
    const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] })
    try {
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
      const page = await browser.newPage()
      const errors: string[] = []
      page.on("pageerror", (e) => errors.push(String((e as Error).message || e)))
      await page.setRequestInterception(true)
      page.on("request", (r) => {
        if (r.isNavigationRequest()) return void r.respond({ status: 200, contentType: "text/html", body: htmlFor(new URL(r.url()).pathname === "/cart" ? "cart" : "shop") })
        if (r.url().endsWith("/api/coupons/validate")) return void r.respond({ status: 200, contentType: "application/json", body: JSON.stringify(validate(r.postData())) })
        return void r.respond({ status: 204, body: "" })
      })
      /* Every write to storage, in order, as the page made it. */
      await page.evaluateOnNewDocument(() => {
        const log: string[] = []
        ;(window as unknown as { __writes: string[] }).__writes = log
        const set = Storage.prototype.setItem
        const del = Storage.prototype.removeItem
        Storage.prototype.setItem = function (k: string, v: string) {
          log.push(`set ${k} ${v}`)
          return set.call(this, k, v)
        }
        Storage.prototype.removeItem = function (k: string) {
          log.push(`remove ${k}`)
          return del.call(this, k)
        }
      })
      const load = async (lines: unknown[] | null, extras: string | null) => {
        await page.goto(`${ORIGIN}/`, { waitUntil: "load" })
        await page.waitForSelector("[data-ready='1']", { timeout: 5000 })
        await page.evaluate(
          (k, e, l, x) => {
            localStorage.clear()
            if (l) localStorage.setItem(k, l)
            if (x) localStorage.setItem(e, x)
          },
          cartStorageKey(SHOP),
          cartExtrasKey(SHOP),
          lines ? JSON.stringify(lines) : null,
          extras,
        )
        await page.reload({ waitUntil: "load" })
        await page.waitForSelector("[data-ready='1']", { timeout: 5000 })
        await sleep(150)
        return page.evaluate(
          (k, e) => ({ lines: localStorage.getItem(k), extras: localStorage.getItem(e), count: document.querySelector("[data-count]")?.getAttribute("data-count"), writes: (window as unknown as Probe).__writes }),
          cartStorageKey(SHOP),
          cartExtrasKey(SHOP),
        )
      }

      const withLine = await load([LINE], EXTRAS)
      check("a cart with a line and a code: the code and note are still there after the page loads", withLine.extras === EXTRAS, withLine)
      check("  and the line, shown in the bag", withLine.count === "1" && (withLine.lines ?? "").includes(LINE.productId), withLine)
      check("  and the cart was never written empty on the way", !withLine.writes.includes(`set ${cartStorageKey(SHOP)} []`), withLine.writes)

      const fromLink = await load(null, LINK_ONLY)
      check("a discount link's code, on a cart with nothing in it yet, waits for the first line", fromLink.extras === LINK_ONLY, fromLink)

      /* Then something is added and taken out again: a cart emptied here starts the next one without the code. */
      await page.evaluate((line) => (window as unknown as Probe).__cart.add(line), LINE)
      await page.waitForSelector("[data-count='1']", { timeout: 3000 })
      await sleep(100)
      const added = await page.evaluate((e) => localStorage.getItem(e), cartExtrasKey(SHOP))
      check("adding the first line keeps the code to apply", added === LINK_ONLY, added)
      await page.evaluate((k) => (window as unknown as Probe).__cart.remove(k), `${LINE.productId}::`)
      await page.waitForSelector("[data-count='0']", { timeout: 3000 })
      await sleep(100)
      const emptied = await page.evaluate((e) => localStorage.getItem(e), cartExtrasKey(SHOP))
      check("a cart emptied by the buyer forgets its code and note", emptied === null, emptied)

      console.log("\n3. the /cart page keeps a code the basket does not reach yet")
      {
        await page.goto(`${ORIGIN}/`, { waitUntil: "load" })
        await page.waitForSelector("[data-ready='1']", { timeout: 5000 })
        await page.evaluate(
          (k, e, l, x) => {
            localStorage.clear()
            localStorage.setItem(k, l)
            localStorage.setItem(e, x)
          },
          cartStorageKey(SHOP),
          cartExtrasKey(SHOP),
          JSON.stringify([LINE]),
          LINK_ONLY,
        )
        await page.goto(`${ORIGIN}/cart`, { waitUntil: "load" })
        await page.waitForSelector("[data-ready='1']", { timeout: 5000 })
        for (let i = 0; i < 40 && validations < 1; i++) await sleep(100)
        await sleep(200)
        const kept = await page.evaluate((e) => localStorage.getItem(e), cartExtrasKey(SHOP))
        check("the code was checked against the basket", validations === 1, { validations, count: await page.evaluate(() => document.querySelector("[data-count]")?.getAttribute("data-count")), text: await page.evaluate(() => document.body.innerText.slice(0, 300)) })
        check("a code under its minimum stays with the cart, not written away", kept === LINK_ONLY, kept)
        await page.evaluate((line) => (window as unknown as Probe).__cart.add(line), { ...LINE, productId: "5b1c0000-0000-4000-8000-0000000000a2", slug: "guide-2" })
        await page.reload({ waitUntil: "load" })
        await page.waitForSelector("[data-ready='1']", { timeout: 5000 })
        for (let i = 0; i < 40 && validations < 2; i++) await sleep(100)
        await sleep(300)
        const applied = await page.evaluate((e) => localStorage.getItem(e), cartExtrasKey(SHOP))
        const shown = await page.evaluate(() => document.body.innerText)
        check("with the line that reaches it, the held code applies on the next visit to the cart", validations === 2 && applied === LINK_ONLY && /SPRING10/.test(shown), { validations, applied })
      }
      check("no page errors", errors.length === 0, errors)
    } finally {
      await browser.close()
    }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

main()
  .catch((e) => {
    failed++
    console.error(e)
  })
  .finally(() => {
    console.log(`\n${passed} passed, ${failed} failed`)
    if (failed > 0) process.exit(1)
  })
