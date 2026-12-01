/**
 * Round 74: moving between a live theme's pages, and its header menus.
 *
 * The owner filmed his live Materia site (BESTSHOPS, the merch template):
 * a click on HOME showed the page being left and the page arriving on top
 * of each other, a product page faded in over a ghost of the home page, the
 * product photo of one page was a grey camera, and now and then a page
 * loaded itself again. He also found the header's menus hard to use.
 *
 *   ONE PAGE      the live sheet says which snapshot is seen with
 *                 !important, so a theme's own fade (Materia's Page change:
 *                 Fade, 120ms out and in from 80ms) never shows both pages
 *   FIRST SECTION the first section of <main> is laid out at its height as
 *                 the page arrives (a product page's breadcrumb was 600px,
 *                 then 92px: layout shift 0.269), theme file and head fix
 *   PRESS         a header link with a list opens the list when pressed,
 *                 never goes to "#"; a list waits 350ms before closing
 *                 behind the pointer; an open list is not opened again
 *   RELOADS       a cart count never received is no reason to reload; a
 *                 cart that changed is asked for again in place
 *   PICTURES      a sized picture that fails is asked for as its file once
 *                 before the camera
 *
 * Browser half (Chromium, frame by frame, numbers in the round's report):
 *   scripts/check-site-navigation-r74.mjs   (INSTALLED=1: a store's files)
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { VIEW_TRANSITION_CSS } from "../lib/website-builder/live-navigation"
import { FIRST_SECTION_CSS, NAVIGATION_FIX_HEAD, installMenuPress } from "../lib/storelib-theme/compat/navigation-fix"
import { fixThemeJs, themeJsFixMark } from "../lib/storelib-theme/compat/js-fixes"
import { BACK_FORWARD } from "../lib/storelib-theme/compat/shims"
import { personalFillTag } from "../lib/storelib-theme/compat/personal-fill"
import { installMissingImageGuard } from "../lib/media/missing-image"
import { answer } from "../lib/storelib-theme/compat/site"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { materiaLayout } from "./_materia-layout"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), "utf8")
const tick = () => new Promise((r) => setTimeout(r, 0))

async function main() {
  console.log("\nONE PAGE AT A TIME between two live pages")
  check("the old snapshot is hidden and the new one shown, over any theme rule", /html:root:root:not\(\[data-sl-arriving\]\):not\(\[data-mt-wait-pictures\]\)::view-transition-old\(\*\)\{opacity:0!important\}/.test(VIEW_TRANSITION_CSS) && /html:root:root:not\(\[data-sl-arriving\]\):not\(\[data-mt-wait-pictures\]\)::view-transition-new\(\*\)\{opacity:1!important\}/.test(VIEW_TRANSITION_CSS))
  check("  while either hold is on, the page being left stays whole and the next one hidden", /html:root:root:is\(\[data-sl-arriving\],\[data-mt-wait-pictures\]\)::view-transition-old\(\*\)\{opacity:1!important\}/.test(VIEW_TRANSITION_CSS) && /:is\(\[data-sl-arriving\],\[data-mt-wait-pictures\]\)::view-transition-new\(\*\)\{opacity:0!important\}/.test(VIEW_TRANSITION_CSS))
  check("  no snapshot slides between its two places, nothing blended", /::view-transition-group\(\*\)\{animation:none!important\}/.test(VIEW_TRANSITION_CSS) && /mix-blend-mode:normal!important/.test(VIEW_TRANSITION_CSS) && !/plus-lighter/.test(VIEW_TRANSITION_CSS))
  check("  all of it only for visitors who allow motion", VIEW_TRANSITION_CSS.indexOf("!important") > VIEW_TRANSITION_CSS.indexOf("@media (prefers-reduced-motion: no-preference)"))
  check("  the earlier cut and pause are still there", /view-transition-old\(root\)\{animation:sl-page-out 1ms steps\(1,end\) both\}/.test(VIEW_TRANSITION_CSS) && /:root\[data-sl-arriving\]::view-transition-new\(\*\)[^}]*animation-play-state:paused/.test(VIEW_TRANSITION_CSS))

  console.log("\nTHE FIRST SECTION at its own height")
  /* Changed on purpose (r75): the owner's export moved the rule to snippets/head-guards.liquid and starts it at the third section (the first two are on screen as the page opens); still counted in sections, never in main's children. */
  const layout = materiaLayout()
  check("Materia skips the layout of sections after the first section, not after main's first child", /main > \.shopify-section ~ \.shopify-section ~ \.shopify-section:not\(\.has-overlay\)[^{]*\{ content-visibility: auto/.test(layout) && !/main > \.shopify-section:nth-child\(/.test(layout))
  check("for installed files: the first section of main is always laid out", FIRST_SECTION_CSS === "main>.shopify-section:not(.shopify-section~.shopify-section){content-visibility:visible!important;contain-intrinsic-size:none!important}" && NAVIGATION_FIX_HEAD.includes(FIRST_SECTION_CSS))

  const imported = await importTemplate("materia/merch")
  const built = auditSite(imported, "merch", false, { own: true })
  const slug = String(built.site.products[0].settings.slug)
  const page = String((await answer(built.site, { method: "GET", path: `/products/${slug}`, query: new URLSearchParams(), body: null, cart: [] })).body)
  const head = page.slice(0, page.search(/<\/head>/i))
  check("a live product page carries the head fix, once, in its head", (head.match(/data-sl-first-section/g) ?? []).length === 1 && (head.match(/data-sl-menu-press/g) ?? []).length === 1)
  const main = page.slice(page.indexOf('id="MainContent"'))
  const firstChild = main.slice(main.indexOf(">") + 1).trimStart().slice(0, 120)
  check("  (the page it was written for: main does not start with a section)", !/class="shopify-section/.test(firstChild.split(">")[0]), firstChild)

  console.log("\nA PRESS ON A HEADER LINK WITH A LIST")
  type Fake = { [k: string]: unknown }
  const menu = (href: string, redirectOff = false) => {
    const classes = new Set<string>()
    const attrs: Record<string, string> = {}
    const li: Fake = {
      classList: { contains: (c: string) => classes.has(c), add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
      querySelector: (sel: string) => (sel.includes("submenu") ? {} : sel.includes("menu-item > a") ? link : null),
      contains: (n: unknown) => n === li || n === link,
    }
    const link: Fake = {
      getAttribute: (n: string) => (n === "href" ? href : null),
      setAttribute: (n: string, v: string) => { attrs[n] = v },
      classList: { contains: (c: string) => c === "redirect-to-link" && redirectOff },
      closest: (sel: string) => (sel.includes("> menu-item > a") ? link : sel.includes("li.menu-parent") ? li : null),
    }
    return { li, link, classes, attrs }
  }
  const world = (items: ReturnType<typeof menu>[], phone = false) => {
    let onClick: ((e: Fake) => void) | null = null
    const entered: unknown[] = []
    const exited: unknown[] = []
    const w = {
      document: {
        addEventListener: (type: string, fn: (e: Fake) => void) => { if (type === "click") onClick = fn },
        querySelectorAll: () => items.filter((i) => i.classes.has("visible")).map((i) => i.li),
      },
      matchMedia: () => ({ matches: phone }),
      Shopify: { designMode: false },
    } as unknown as Window & typeof globalThis
    ;(globalThis as Record<string, unknown>).BlsMainMenuShopify = {
      menuEnter: (li: Fake) => { entered.push(li); (li.classList as { add: (c: string) => void }).add("visible") },
      menuExit: (li: Fake) => { exited.push(li); (li.classList as { remove: (c: string) => void }).remove("visible") },
    }
    installMenuPress(w)
    const press = (target: Fake) => {
      let prevented = false
      onClick!({ target, button: 0, preventDefault: () => { prevented = true } })
      return prevented
    }
    return { press, entered, exited }
  }
  {
    const more = menu("#")
    const { press, entered, exited } = world([more])
    check("a press on MORE (\"#\") opens its list through the theme's own open, and stays on the page", press(more.link) === true && more.classes.has("visible") && entered.length === 1 && more.attrs["aria-expanded"] === "true")
    check("  a second press closes the list it opened, still without going to \"#\"", press(more.link) === true && !more.classes.has("visible") && exited.length === 1)
    press(more.link)
    const outside: Fake = { closest: () => null }
    press(outside)
    check("  a press anywhere else closes it", !more.classes.has("visible"))
  }
  {
    const shop = menu("/collections/all")
    const { press } = world([shop])
    check("a list whose link goes somewhere: the first press opens it", press(shop.link) === true && shop.classes.has("visible"))
    check("  the second follows the link", press(shop.link) === false)
    const off = menu("/collections/all", true)
    const second = world([off])
    second.press(off.link)
    check("  unless the header says a press never goes to the parent link", second.press(off.link) === true)
  }
  {
    const more = menu("#")
    const { press } = world([more], true)
    check("a phone's drawer is the theme's own: nothing is done there", press(more.link) === false && !more.classes.has("visible"))
  }
  delete (globalThis as Record<string, unknown>).BlsMainMenuShopify

  console.log("\nTHE THEME'S OWN HOVER, in new files and in a store's")
  const themeNow = src("theme-packages/materia/base/assets/theme.js")
  check("a list waits 350ms before closing behind the pointer", themeNow.includes("exitDelay: Math.max(exitTime, 350),"))
  check("  a list already open is left open when the hover settles on it", /clearTimeout\(exitTimer\);\n\s*if \(targetElem\.isActive\) return;/.test(themeNow))
  const installed = src("tests/fixtures/materia-live/assets/theme.js")
  const mended = fixThemeJs("theme.js", installed)
  check("a store's theme.js is mended where it is served, both parts", mended.includes("exitDelay: Math.max(exitTime, 350),") && mended.includes("clearTimeout(exitTimer);\n      if (targetElem.isActive) return;") && !mended.includes("exitDelay: exitTime,"))
  check("  and its address changes, so a browser's copy is not kept", themeJsFixMark(installed) !== "" )
  check("  new files are served as they are", fixThemeJs("theme.js", themeNow) === themeNow)

  console.log("\nNO RELOAD FOR A CART COUNT NEVER RECEIVED")
  const backForward = (S: Record<string, unknown>, cartCount: number) => {
    const out = { reloads: 0, refills: 0, fetched: 0 }
    const listeners: Record<string, ((e?: unknown) => void)[]> = {}
    const ctx = {
      S,
      EDITING: false,
      CART_AT_DRAW: 0,
      fetch: () => { out.fetched++; return Promise.resolve({ ok: true, json: () => Promise.resolve({ item_count: cartCount }) }) },
      location: { reload: () => { out.reloads++ } },
      window: { addEventListener: () => {} },
      document: { prerendering: true, addEventListener: (t: string, f: () => void) => { (listeners[t] ??= []).push(f) } },
      setTimeout: (f: () => void) => { f(); return 1 },
      clearTimeout: () => {},
    }
    vm.runInNewContext(BACK_FORWARD, ctx)
    return { out, show: () => (listeners.prerenderingchange ?? []).forEach((f) => f()) }
  }
  {
    const { out, show } = backForward({ storelibFilling: 1, storelibFillFailed: 1 }, 3)
    show()
    await tick(); await tick(); await tick()
    check("the visitor's part failed: no reload, the cart is not even asked", out.reloads === 0 && out.fetched === 0, out)
  }
  {
    const S: Record<string, unknown> = { storelibCartAtDraw: 3, storelibRefill: () => { S.refilled = 1; return Promise.resolve(true) } }
    const { out, show } = backForward(S, 4)
    show()
    await tick(); await tick(); await tick()
    check("the cart changed since the page was drawn: asked again in place, no reload", out.reloads === 0 && S.refilled === 1, out)
  }
  {
    const { out, show } = backForward({ storelibCartAtDraw: 2 }, 2)
    show()
    await tick(); await tick(); await tick()
    check("the same cart: nothing happens", out.reloads === 0 && out.fetched === 1, out)
  }
  {
    const { out, show } = backForward({ storelibCartAtDraw: 0 }, 1)
    show()
    await tick(); await tick(); await tick()
    check("a page drawn for this visitor alone, which has no part to ask: it loads again, as before", out.reloads === 1, out)
  }

  console.log("\nTHE VISITOR'S PART: asked again, and a failure said")
  {
    const tag = personalFillTag({ sections: ["header"], layout: false })
    const body = tag.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "")
    const events: unknown[] = []
    const run = (cookie: string, fetch: () => Promise<unknown>) => {
      const w: Record<string, unknown> = {}
      const ctx = {
        window: w,
        document: { cookie, readyState: "complete", dispatchEvent: (e: { detail: unknown }) => events.push(e.detail), addEventListener: () => {} },
        location: { search: "", pathname: "/", protocol: "https:" },
        URLSearchParams,
        CustomEvent: class { detail: unknown; constructor(_t: string, o: { detail: unknown }) { this.detail = o.detail } },
        fetch,
      }
      vm.runInNewContext(body, ctx)
      return w.Shopify as Record<string, unknown>
    }
    const stranger = run("", () => Promise.reject(new Error("never asked")))
    check("a stranger's page asks nothing, and can still ask later", stranger.storelibFilling === undefined && typeof stranger.storelibRefill === "function")
    const cut = run("sl_cart_n=3", () => Promise.reject(new Error("cut off")))
    await tick(); await tick(); await tick()
    check("an answer that fails says so: no wait for it, no count compared", cut.storelibFilling === 1 && cut.storelibFillFailed === 1 && events.some((d) => (d as { failed?: boolean }).failed === true))
  }

  console.log("\nA SIZED PICTURE THAT FAILS: its file, then the camera")
  {
    type El = { tagName: string; nodeType: number; attrs: Map<string, string>; currentSrc: string; parentElement: null; closest: () => null; getAttribute: (n: string) => string | null; setAttribute: (n: string, v: string) => void; removeAttribute: (n: string) => void; hasAttribute: (n: string) => boolean }
    const img = (src: string, srcset?: string): El => {
      const attrs = new Map<string, string>([["src", src]])
      if (srcset) attrs.set("srcset", srcset)
      return { tagName: "IMG", nodeType: 1, attrs, currentSrc: src, parentElement: null, closest: () => null, getAttribute: (n) => attrs.get(n) ?? null, setAttribute: (n, v) => { attrs.set(n, v) }, removeAttribute: (n) => { attrs.delete(n) }, hasAttribute: (n) => attrs.has(n) }
    }
    const handlers: Record<string, (e: { target: unknown }) => void> = {}
    const doc = { readyState: "complete", body: null, defaultView: null, addEventListener: (t: string, f: (e: { target: unknown }) => void) => { handlers[t] = f }, removeEventListener: () => {} } as unknown as Document
    installMissingImageGuard(doc, "data:fallback")
    const photo = img("/_next/image?url=https%3A%2F%2Fstorelib.com%2Fmedia%2Fproduct-images%2Fa%2Fb.webp&w=1920&q=75", "/_next/image?url=x&w=640 640w")
    handlers.error({ target: photo })
    check("the optimizer's copy failed: the file itself is asked for, srcset set aside, no camera", photo.attrs.get("src") === "https://storelib.com/media/product-images/a/b.webp" && !photo.attrs.has("srcset") && !photo.attrs.has("data-sl-missing"), [...photo.attrs])
    photo.currentSrc = photo.attrs.get("src")!
    handlers.error({ target: photo })
    check("  the file fails too: the camera", photo.attrs.get("src") === "data:fallback" && photo.attrs.has("data-sl-missing"))
    const sized = img("https://storelib.com/media/a_400x.jpg")
    sized.attrs.set("data-sl-sized", "")
    handlers.error({ target: sized })
    check("a Shopify sized name asked for again by the page: that retry runs first", sized.attrs.get("src") === "https://storelib.com/media/a_400x.jpg" && !sized.attrs.has("data-sl-missing"))
    handlers.error({ target: sized })
    check("  and when it fails, the camera", sized.attrs.get("src") === "data:fallback")
    const plain = img("https://storelib.com/media/gone.webp")
    handlers.error({ target: plain })
    check("a picture that was never sized: the camera at once, as before", plain.attrs.get("src") === "data:fallback")
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => { console.error(e); process.exit(1) })
