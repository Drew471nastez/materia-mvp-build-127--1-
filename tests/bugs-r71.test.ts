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
 */
import { readFileSync } from "node:fs"
import vm from "node:vm"
import { productObject } from "../lib/storelib-theme/compat/objects"
import { PAGE_SWAP_BOOT } from "../lib/navigation/page-swap-boot"
import { NAVIGATION_HEAD_SCRIPT } from "../lib/website-builder/live-navigation"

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

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
