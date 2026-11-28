/**
 * ===========================================================================
 *  ROUND 71 (t5): BUGS FOUND ON THE LIVE SITE AND IN THE CODE, EACH PINNED
 * ===========================================================================
 * Every check here failed on r71-base and passes with the fix beside it.
 *
 *   1. LONE "UNTITLED" VARIANT   A product with one variant and no options
 *      whose variant name says nothing ("Untitled", blank, "Option") drew an
 *      "Option: Untitled" picker on a published website's product page and
 *      a select in the cart's upsell (liam-bailey.storelib.com, The Skinny To
 *      Strong Programme). storelib.com's own page shows no picker for a lone
 *      variant. lib/storelib-theme/compat/objects.ts productObject.
 *
 *   2. "TRANSITION WAS SKIPPED" ON THE CHECKOUT   Every checkout opened from a
 *      website's cart logged an uncaught "AbortError: Transition was skipped"
 *      (seen on liam-bailey.storelib.com in Chromium): app/(storelib)/
 *      layout.tsx's boot script skips the arriving view transition and never
 *      handled the `ready` promise a skip rejects, so the error beacon
 *      (lib/perf/beacon-client.ts) recorded it on every checkout. Same for a
 *      press during a website's own fade (lib/website-builder/live-navigation.ts).
 *      Browser half: scripts/check-bugs-r71.mjs.
 *
 *   3. "UNTITLED" UNDER THE PRODUCT AT CHECKOUT   The same lone variant's
 *      name was printed under the line on the website's checkout ("The
 *      Skinny To Strong Programme / Untitled"). lib/checkout/site-quote-server.ts
 *      variantNames now leaves out a name that says nothing
 *      (lib/products/variant-name.ts), as the product page does. The same on
 *      storelib.com's own checkout for that product (app/(storelib)/checkout/
 *      parts/order-summary.tsx LineItem printed the lone variant's name), on
 *      the receipt page (lib/receipts/load.ts) and in the seller's sale email
 *      (lib/email.tsx saleEmailData). What the order stores is unchanged.
 */
import { readFileSync } from "node:fs"
import vm from "node:vm"
import { productObject } from "../lib/storelib-theme/compat/objects"
import { PAGE_SWAP_BOOT } from "../lib/navigation/page-swap-boot"
import { NAVIGATION_HEAD_SCRIPT } from "../lib/website-builder/live-navigation"
import { siteQuote } from "../lib/checkout/site-quote-server"
import { variantNameSaysNothing } from "../lib/products/variant-name"
import { FakeSupabase } from "./fake-supabase"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { LineItem } from "../app/(storelib)/checkout/parts/order-summary"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `   (${JSON.stringify(detail)})`}`)
  }
}

type O = Record<string, unknown>

/* ------------------------------------------------------------------------ */
console.log("\n1. A lone variant whose name says nothing is the default variant")
{
  const lone = (name: string) => ({
    id: "prod-1",
    settings: {
      title: "The Skinny To Strong Programme", slug: "skinny", url: "/products/skinny", price: "£0.00", compare_price: "", image: "", images: [],
      kind: "digital", available: true,
      variants: [{ id: "var-1", name, price: "£0.00", compare_price: "", available: true }],
    },
  })
  for (const name of ["Untitled", "", "Option", "Default", "Default Title"]) {
    const p = productObject(lone(name) as never) as O
    const variants = p.variants as O[]
    check(`"${name}": has_only_default_variant, no picker`, p.has_only_default_variant === true, p.has_only_default_variant)
    check(`"${name}": one variant called Default Title`, variants.length === 1 && variants[0].title === "Default Title", variants.map((v) => v.title))
    check(`"${name}": still bought by the variant's own id`, variants[0]?.id === "var-1", variants[0]?.id)
  }
  /* A name the seller chose is theirs: still drawn. */
  const named = productObject(lone("PDF edition") as never) as O
  check("a lone variant with a real name keeps its picker", named.has_only_default_variant === false && (named.variants as O[])[0].title === "PDF edition", (named.variants as O[])[0].title)
  /* Two variants, one untitled: the editor refuses that save; whatever arrives is drawn as it is. */
  const two = lone("Untitled")
  two.settings.variants.push({ id: "var-2", name: "Deluxe", price: "£5.00", compare_price: "", available: true })
  check("two variants keep their picker", (productObject(two as never) as O).has_only_default_variant === false)
}

/* ------------------------------------------------------------------------ */
console.log("\n2. A skipped view transition's ready promise is handled before the skip")
{
  /* A transition as Chromium gives it: skipTransition() rejects `ready`; whether anybody listened is recorded. */
  const transition = () => {
    const seen = { skipped: false, handledBeforeSkip: false, handlers: 0 }
    const ready = {
      catch(fn: () => void) { seen.handlers++; void fn; return ready },
      then() { return ready },
    }
    return {
      seen,
      t: {
        ready,
        finished: { finally() {}, then() {} },
        skipTransition() { seen.skipped = true; seen.handledBeforeSkip = seen.handlers > 0 },
      },
    }
  }
  const boot = (ua: string) => {
    const listeners: Record<string, ((e: unknown) => void)[]> = {}
    const ctx: Record<string, unknown> = {
      navigator: { userAgent: ua },
      document: { documentElement: { setAttribute() {}, removeAttribute() {} } },
      matchMedia: () => ({ matches: false }),
      addEventListener: (n: string, f: (e: unknown) => void) => { (listeners[n] ??= []).push(f) },
    }
    ctx.window = ctx
    vm.runInNewContext(PAGE_SWAP_BOOT, ctx)
    return listeners
  }
  const browser = boot("Mozilla/5.0 (Macintosh) Chrome/141.0")
  const arriving = transition()
  browser.pagereveal?.forEach((f) => f({ viewTransition: arriving.t }))
  check("a browser arriving on a Storelib page: the transition is skipped", arriving.seen.skipped)
  check("  and its ready promise was handled first", arriving.seen.handledBeforeSkip, arriving.seen)
  const leaving = transition()
  browser.pageswap?.forEach((f) => f({ viewTransition: leaving.t }))
  check("a browser leaving: skipped, ready handled first", leaving.seen.skipped && leaving.seen.handledBeforeSkip, leaving.seen)
  const app = boot("Mozilla/5.0 (iPhone) StorelibApp")
  const inApp = transition()
  app.pagereveal?.forEach((f) => f({ viewTransition: inApp.t }))
  check("Storelib's app keeps its crossfade (not skipped)", !inApp.seen.skipped)
  /* A transition without a ready promise (an older engine, a test double) is still skipped. */
  let bare = false
  browser.pagereveal?.forEach((f) => f({ viewTransition: { skipTransition() { bare = true }, finished: { finally() {} } } }))
  check("a transition with no ready promise is still skipped", bare)

  const layout = readFileSync("app/(storelib)/layout.tsx", "utf8")
  check("the layout draws the boot script from lib/navigation/page-swap-boot", /__html: PAGE_SWAP_BOOT/.test(layout) && !/e\.viewTransition\.skipTransition\(\)/.test(layout))

  /* A website's own fade, ended by a press. */
  const docListeners: Record<string, ((e: unknown) => void)[]> = {}
  const listeners: Record<string, ((e: unknown) => void)[]> = {}
  const ctx: Record<string, unknown> = {
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/141.0 Mobile", hardwareConcurrency: 8, deviceMemory: 8 },
    document: {
      getElementById: () => null, documentElement: { setAttribute() {}, removeAttribute() {} }, head: { appendChild() {} }, createElement: () => ({ setAttribute() {} }),
      addEventListener: (n: string, f: (e: unknown) => void) => { (docListeners[n] ??= []).push(f) },
    },
    navigation: { activation: { from: {}, navigationType: "push" } },
    matchMedia: () => ({ matches: false }),
    performance: { now: () => 100 },
    setTimeout: () => 0,
    requestAnimationFrame: (f: () => void) => f(),
    addEventListener: (n: string, f: (e: unknown) => void) => { (listeners[n] ??= []).push(f) },
  }
  ctx.window = ctx
  vm.runInNewContext(NAVIGATION_HEAD_SCRIPT, ctx)
  const fade = transition()
  listeners.pagereveal?.forEach((f) => f({ viewTransition: fade.t }))
  docListeners.pointerdown?.forEach((f) => f({}))
  check("a press during a website's fade skips it, ready handled first", fade.seen.skipped && fade.seen.handledBeforeSkip, fade.seen)
}

/* ------------------------------------------------------------------------ */
console.log("\n3. The checkout line says no name that says nothing")
{
  for (const n of ["Untitled", " untitled ", "", "Option", "Default Title", null]) check(`"${n}" says nothing`, variantNameSaysNothing(n))
  for (const n of ["Basic", "Pro", "PDF edition", "Untitled Goose Print"]) check(`"${n}" is a real name`, !variantNameSaysNothing(n))
  const uuid = (n: number) => `${String(n).padStart(8, "0")}-7171-4171-8171-717171717171`
  const SHOP = uuid(100), FREE = uuid(1), PACK = uuid(2), LONE = uuid(11), PRO = uuid(21)
  const product = (id: string, title: string, price: number) => ({ id, title, slug: title.toLowerCase(), price_cents: price, pay_what_you_want: false, pwyw_min_price_cents: null, thumbnail_url: null, type: "digital", status: "published", creator_id: SHOP })
  const variant = (id: string, productId: string, name: string, price: number) => ({ id, product_id: productId, name, price_cents: price, pay_what_you_want: false, pwyw_min_price_cents: null, max_purchases: null })
  const db = new FakeSupabase()
    .table("products", {}, [product(FREE, "Skinny To Strong", 0), product(PACK, "Pack", 0)])
    .table("product_variants", {}, [variant(LONE, FREE, "Untitled", 0), variant(PRO, PACK, "Pro", 3000)])
  const quote = await siteQuote(db as never, SHOP, { items: [{ productId: FREE, variantId: LONE }, { productId: PACK, variantId: PRO }] })
  const lines = quote.ok ? quote.quote.lines : []
  check("the quote prices both lines", quote.ok && lines.length === 2, quote)
  check("the lone Untitled variant's line has no variant name", lines.find((l) => l.productId === FREE)?.variantName === null, lines.map((l) => l.variantName))
  check("  and is still that variant", lines.find((l) => l.productId === FREE)?.variantId === LONE)
  check("a real option keeps its name", lines.find((l) => l.productId === PACK)?.variantName === "Pro")

  /* storelib.com's own checkout, one product with its lone variant. */
  const line = (name: string) => {
    const v = { id: "v1", name, description: null, priceCents: 0 }
    return renderToStaticMarkup(createElement(LineItem, { product: { title: "The Skinny To Strong Programme", thumbnail_url: null }, variant: v, variants: [v], onVariant: () => {}, priceCents: 0 }))
  }
  check("storelib.com's checkout: no Untitled under the product", !/Untitled/.test(line("Untitled")) && /Skinny/.test(line("Untitled")), line("Untitled").slice(0, 400))
  check("  a lone variant with a real name is still said", />PDF edition</.test(line("PDF edition")))

  /* The seller's sale email, one order of that product. */
  process.env.SITE_URL = "https://storelib.test"
  const { saleEmailData } = await import("../lib/email")
  const order = (variantName: string) => new FakeSupabase()
    .table("products", {}, [{ id: FREE, title: "Skinny To Strong", creator_id: SHOP }])
    .table("orders", {}, [{ id: "o-1", product_id: FREE, amount_cents: 0, tip_cents: 0, fee_cents: 0, currency: "gbp", status: "completed", created_at: "2026-11-28T10:00:00.000Z", stripe_session_id: null, buyer_email: "a@b.test", buyer_first_name: "A", buyer_last_name: "B", variant_name: variantName, seller_notified_at: null }])
    .table("creators", {}, [{ id: SHOP, user_id: "u1", slug: "shop" }])
    .table("profiles", {}, [{ id: "u1", email: "s@b.test" }])
  const sale = (variantName: string) => saleEmailData(order(variantName) as never, { orderId: "o-1", creatorId: SHOP, sellerEmail: "s@b.test", productTitle: "Skinny To Strong", buyerFirstName: "A", buyerLastName: "B", buyerEmail: "a@b.test", amountCents: 0, feeCents: 0, variantName } as never)
  const lineOf = async (n: string) => ((await sale(n)).data as { lines: { variantName: string | null }[] }).lines[0]?.variantName
  check("the sale email says no Untitled", (await lineOf("Untitled")) === null, await lineOf("Untitled"))
  check("  and still names a real option", (await lineOf("Pro")) === "Pro", await lineOf("Pro"))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
