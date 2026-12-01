/**
 * Round 75: a live theme's page change, on a phone's connection.
 *
 * The owner: "sometimes the live website is too slow to navigate between
 * pages... in between page transitions or page loads, it flashes and
 * glitches and stutters the scrolling bar". Measured on the merch template
 * (his BESTSHOPS) with scripts/check-live-speed-r75.mjs: the page being
 * left stayed frozen on screen 0.6 to 1.3s after the next page could be
 * drawn, because Materia's picture hold (data-mt-wait-pictures) only began
 * once every script of the arriving page had run; and a first visit's page
 * stepped 15px sideways when its scrollbar came in.
 *
 *   PICTURE HOLD  ends when the arriving page's first screen has been read
 *                 and its pictures are in, or PICTURE_HOLD_MS after it was
 *                 read, never later than PAGE_HOLD_MS after the page could
 *                 be drawn; it does not wait for the page's scripts
 *   SCROLLBAR     the scrollbar is there while a live page arrives, not
 *                 while a theme's drawer pads the page itself, and left to
 *                 the page once it has loaded
 *
 * Browser half (Chromium, a phone's connection, frame by frame):
 *   scripts/check-live-speed-r75.mjs   (WITHOUT=r75: the same pages before)
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { ARRIVING_ROOM, NAVIGATION_HEAD_SCRIPT, PAGE_END_ID, PAGE_HOLD_MS, PICTURE_HOLD_MS, VIEW_TRANSITION_CSS, liveNavigationMarkup } from "../lib/website-builder/live-navigation"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

/*
  A page arriving through a view transition, with a clock and frames the
  test moves by hand. Materia's snippet sets data-mt-wait-pictures in its
  own pagereveal listener; DOMContentLoaded never comes unless the test
  sends it (the theme's scripts still running).
*/
type Img = { complete: boolean; naturalWidth: number; top: number; listeners: Record<string, () => void> }
function arriving(opts: { images?: Img[]; mainRead?: boolean; endRead?: boolean }) {
  let now = 1000
  const attrs = new Set<string>()
  const frames: (() => void)[] = []
  const win: Record<string, ((e: unknown) => void)[]> = {}
  const doc: Record<string, ((e: unknown) => void)[]> = {}
  /* The live sheet (ours) and a theme's sheet with the same selector, which must be left alone. */
  type Rule = { selectorText: string }
  const sheet = (own: boolean, rules: Rule[]) => ({ ownerNode: { hasAttribute: (n: string) => own && n === "data-storelib-navigation" }, cssRules: rules, deleteRule(i: number) { rules.splice(i, 1) } })
  const ours = sheet(true, [{ selectorText: "::view-transition" }, { selectorText: ARRIVING_ROOM }])
  const theirs = sheet(false, [{ selectorText: ARRIVING_ROOM }])
  const state = { mainBottom: opts.mainRead === false ? 400 : 2000, end: opts.endRead !== false, main: true }
  const images = opts.images ?? []
  const root = {
    setAttribute: (n: string) => { attrs.add(n) },
    removeAttribute: (n: string) => { attrs.delete(n) },
    hasAttribute: (n: string) => attrs.has(n),
  }
  const document = {
    documentElement: root,
    head: { appendChild() {} },
    styleSheets: [ours, theirs],
    readyState: "loading",
    images,
    getElementById: (id: string) => (id === "sl-render-blocker" ? { remove() {} } : id === PAGE_END_ID && state.end ? {} : id === "MainContent" && state.main ? { nextElementSibling: state.end ? {} : null, getBoundingClientRect: () => ({ bottom: state.mainBottom }) } : null),
    querySelector: () => null,
    createElement: () => { const el = { attrs: {} as Record<string, string>, textContent: "", setAttribute(n: string, v: string) { el.attrs[n] = v } }; return el },
    addEventListener: (n: string, f: (e: unknown) => void) => { (doc[n] ??= []).push(f) },
  }
  for (const img of images) Object.assign(img, {
    getBoundingClientRect: () => ({ width: 300, top: img.top, bottom: img.top + 300 }),
    addEventListener: (n: string, f: () => void) => { img.listeners[n] = f },
  })
  const ctx: Record<string, unknown> = {
    navigator: { userAgent: "Mozilla/5.0 Chrome/141", hardwareConcurrency: 8, deviceMemory: 8 },
    document,
    innerHeight: 800,
    navigation: { activation: { from: {}, navigationType: "push" } },
    matchMedia: () => ({ matches: false }),
    performance: { now: () => now, getEntriesByType: () => [{ responseStart: 900 }] },
    setTimeout: () => 0,
    requestAnimationFrame: (f: () => void) => { frames.push(f) },
    addEventListener: (n: string, f: (e: unknown) => void) => { (win[n] ??= []).push(f) },
  }
  ctx.window = ctx
  vm.runInNewContext(NAVIGATION_HEAD_SCRIPT, ctx)
  /* The theme's listener, after Storelib's: the hold is read at the next frame, once every listener has run. */
  ;(win.pagereveal ??= []).push(() => { attrs.add("data-mt-wait-pictures") })
  const t = { finished: { then() {} }, ready: { catch() {} }, skipTransition() {} }
  for (const f of win.pagereveal) f({ viewTransition: t })
  return {
    held: () => attrs.has("data-mt-wait-pictures"),
    /* One frame, `ms` after the last. */
    frame(ms: number) { now += ms; const run = frames.splice(0); for (const f of run) f() },
    elapsed: () => now - 1000,
    state,
    ours: ours.cssRules,
    theirs: theirs.cssRules,
    load: () => { for (const f of win.load ?? []) f({}) },
  }
}
const img = (top: number, complete = false): Img => ({ complete, naturalWidth: complete ? 100 : 0, top, listeners: {} })

console.log("\nTHE THEME'S PICTURE HOLD, counted from when the page can be drawn")
{
  check("short: a third of a second for the pictures, at most 0.9s in all", PICTURE_HOLD_MS > 0 && PICTURE_HOLD_MS <= 300 && PAGE_HOLD_MS <= 900 && PAGE_HOLD_MS > PICTURE_HOLD_MS)

  const none = arriving({ images: [img(100, true), img(1600)] })
  none.frame(16)
  check("first screen read and its pictures in: the next page is shown at its first frame, its scripts still running", !none.held())

  const one = arriving({ images: [img(100), img(1600)] })
  one.frame(16)
  check("a picture in the first screen still coming: the page being left stays", one.held())
  one.frame(100)
  check("  still, 116ms on", one.held())
  const below = arriving({ images: [img(1600)] })
  below.frame(16)
  check("a picture below the first screen is never waited for", !below.held())
  const imgs = [img(100), img(1600)]
  const arrives = arriving({ images: imgs })
  arrives.frame(16)
  imgs[0].complete = true
  imgs[0].naturalWidth = 100
  arrives.frame(16)
  check("  the picture comes: shown at the next frame", !arrives.held())

  const slow = arriving({ images: [img(100)] })
  let shownAt = -1
  for (let i = 0; i < 80 && shownAt < 0; i++) { slow.frame(16); if (!slow.held()) shownAt = slow.elapsed() }
  check(`a picture that does not come: shown ${PICTURE_HOLD_MS}ms after the first screen was read, not at the theme's 900ms`, shownAt >= PICTURE_HOLD_MS && shownAt <= PICTURE_HOLD_MS + 20, shownAt)

  const unread = arriving({ images: [], mainRead: false, endRead: false })
  unread.frame(16)
  unread.frame(200)
  check("a page not yet read past its first screen: the page being left stays (no header over an empty window)", unread.held())
  unread.state.mainBottom = 1200
  unread.frame(16)
  check("  read past it: shown", !unread.held())

  const never = arriving({ images: [img(100)], mainRead: false, endRead: false })
  let gone = -1
  for (let i = 0; i < 120 && gone < 0; i++) { never.frame(16); if (!never.held()) gone = never.elapsed() }
  check(`never longer than ${PAGE_HOLD_MS}ms after the page could be drawn`, gone >= PAGE_HOLD_MS && gone <= PAGE_HOLD_MS + 20, gone)

  check("followed each frame, not by a timer the theme's scripts hold up", /requestAnimationFrame\(look\)/.test(NAVIGATION_HEAD_SCRIPT) && !/setTimeout\(end/.test(NAVIGATION_HEAD_SCRIPT))
  check("the cut still hides the page arriving while either hold is on", /:is\(\[data-sl-arriving\],\[data-mt-wait-pictures\]\)::view-transition-new\(\*\)\{opacity:0!important\}/.test(VIEW_TRANSITION_CSS))
  const snippet = read("theme-packages/materia/base/snippets/speed-optimization.liquid")
  check("(the theme's own hold, which this ends for every store's copy, is still the one described)", /root\.setAttribute\('data-mt-wait-pictures', ''\)/.test(snippet) && /setTimeout\(go, 900\)/.test(snippet))
}

console.log("\nTHE SCROLLBAR is there while a page arrives")
{
  check("a live page shows its scrollbar from the first frame", VIEW_TRANSITION_CSS.includes(`${ARRIVING_ROOM}{overflow-y:scroll}`))
  check("  not while a theme's drawer or popup holds the page (it pads the page itself)", ARRIVING_ROOM === "html:not(.open-popup):not(.open-drawer):not(.nav-open)")
  check("  for every visitor, not only those who allow motion (it is no motion)", VIEW_TRANSITION_CSS.lastIndexOf("overflow-y:scroll") > VIEW_TRANSITION_CSS.lastIndexOf("}}"))
  check("  in the imported theme's live head", liveNavigationMarkup().includes(`${ARRIVING_ROOM}{overflow-y:scroll}`))
  check("  and the Storelib theme's, in a sheet the head script can find", /<style data-storelib-navigation dangerouslySetInnerHTML=\{\{ __html: VIEW_TRANSITION_CSS \}\}/.test(read("app/(site)/layout.tsx")))
  check("  not scrollbar-gutter, which kept no room on Materia's clipped <html>", !/scrollbar-gutter/.test(VIEW_TRANSITION_CSS))
  const page = arriving({ images: [] })
  check("nothing takes it away before the page has loaded", page.ours.length === 2)
  page.load()
  check("once loaded, the rule leaves the live sheet (nothing written on <html>, which React hydrates)", page.ours.length === 1 && page.ours[0].selectorText === "::view-transition", page.ours)
  check("  and a theme's own rule is left alone", page.theirs.length === 1)
}

console.log(`\n${passed} passed, ${failed} failed\n`)
if (failed) process.exit(1)
