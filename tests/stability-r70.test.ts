/**
 * Round 70: the wishlist in a template's preview, and the theme's stability.
 *
 *   WISHLIST   the marketplace draws each next page of a preview in a new
 *              frame, and a new frame's window.name (where the preview's
 *              shim keeps its storage) starts empty: a heart pressed on one
 *              page was gone on the Wishlist page, which showed 0. The page
 *              on show now tells the marketplace what it saved, each new
 *              frame is given it as its name, and a frame drawn ahead is
 *              sent it as it changes. The cart's shim tells it too.
 *   GALLERY    a product gallery drawn again by the builder let go of
 *              nothing: its two Swipers kept their document and window
 *              listeners. Theme file and, for installed themes, a head fix.
 *   SCRIPTS    contact.js and main-product.js declared the same class at the
 *              top level: on one page the second script stopped at once.
 *
 * Browser halves (Chromium, numbers in the round's report):
 *   scripts/check-stability-r70.mjs      wishlist across frames, listeners
 *                                        left by redraws, variants and prices
 *   scripts/check-section-settings-r70.ts every section setting changed and
 *                                        the section drawn again
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { TEMPLATE_PREVIEW_STATE, TEMPLATE_PREVIEW_STATE_MAX, templatePreviewState } from "../lib/themes/marketplace-shared"
import { THEME_STABILITY_FIX_HEAD, installGalleryRelease } from "../lib/storelib-theme/compat/theme-stability-fix"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}

const ROOT = process.cwd()
const BASE = join(ROOT, "theme-packages", "materia", "base")
const src = (p: string) => readFileSync(join(ROOT, p), "utf8")

console.log("\nWISHLIST IN THE PREVIEW: what one frame saved, the next frame has")
const shimName = JSON.stringify({ slpv: {}, slls: { localStorage: { "materia__wishlist-items": '["a"]' } } })
check("the shim's saved state is taken", templatePreviewState({ type: TEMPLATE_PREVIEW_STATE, name: shimName }) === shimName)
check("  nothing else: another message, a name not the shim's, not JSON, too long", [
  { type: "other", name: shimName },
  { type: TEMPLATE_PREVIEW_STATE, name: JSON.stringify({ x: 1 }) },
  { type: TEMPLATE_PREVIEW_STATE, name: "not json" },
  { type: TEMPLATE_PREVIEW_STATE, name: JSON.stringify({ slpv: {}, pad: "x".repeat(TEMPLATE_PREVIEW_STATE_MAX) }) },
  { type: TEMPLATE_PREVIEW_STATE, name: 5 },
  null,
].every((d) => templatePreviewState(d) === null))

const build = src("scripts/build-template-previews.ts")
const startAt = build.indexOf("function wn(")
const endAt = build.indexOf("var ROOT=", startAt)
const piece = startAt > 0 && endAt > startAt ? build.slice(startAt, endAt) : ""
check("the shim's storage part is found", !!piece && !/\$\{/.test(piece))
type Frame = { W: Record<string, unknown> & { name: string; localStorage: Storage }; posted: unknown[]; heard: string[]; deliver: (data: unknown) => void }
const frame = (name: string): Frame => {
  const posted: unknown[] = []
  const heard: string[] = []
  const listeners: Record<string, ((e: unknown) => void)[]> = {}
  const parent = { postMessage: (d: unknown) => posted.push(d) }
  const W = {
    name,
    parent,
    addEventListener: (t: string, f: (e: unknown) => void) => (listeners[t] ??= []).push(f),
    dispatchEvent: (e: { type: string }) => { heard.push(e.type); (listeners[e.type] ?? []).forEach((f) => f(e)) },
  } as unknown as Frame["W"]
  class StorageEvent { type: string; key: unknown; constructor(t: string, o: { key?: unknown }) { this.type = t; this.key = o?.key } }
  vm.runInNewContext(`(function(){var W=window,D=document;${piece}})()`, { window: W, document: {}, JSON, Object, String, StorageEvent })
  return { W, posted, heard, deliver: (data) => (listeners.message ?? []).forEach((f) => f({ source: parent, data })) }
}
if (piece) {
  const one = frame("")
  one.W.localStorage.setItem("materia__wishlist-items", JSON.stringify(["p1"]))
  const told = one.posted.at(-1) as { type?: string; name?: string } | undefined
  check("a heart pressed tells the marketplace the frame's state", told?.type === TEMPLATE_PREVIEW_STATE && told?.name === one.W.name, one.posted)
  check("  the marketplace takes that state", templatePreviewState(told) === one.W.name)
  const two = frame(templatePreviewState(told) ?? "")
  check("a new frame given it as its name has the heart (the Wishlist page shows 1, not 0)", two.W.localStorage.getItem("materia__wishlist-items") === JSON.stringify(["p1"]))
  const ahead = frame("")
  ahead.deliver({ type: TEMPLATE_PREVIEW_STATE, name: one.W.name })
  check("a frame drawn ahead, sent the state, reads it at once", ahead.W.localStorage.getItem("materia__wishlist-items") === JSON.stringify(["p1"]))
  check("  and its scripts hear it as another tab's change (storage event)", ahead.heard.includes("storage"))
  const stray = frame("")
  stray.deliver({ type: TEMPLATE_PREVIEW_STATE, name: JSON.stringify({ evil: 1 }) })
  check("  a message not in the shim's shape changes nothing", stray.W.localStorage.getItem("materia__wishlist-items") === null && stray.W.name === "")
  const top = frame("")
  ;(top.W as unknown as { parent: unknown }).parent = top.W
  top.W.localStorage.setItem("k", "v")
  check("a preview opened in a tab of its own posts nothing", top.posted.length === 0)
}
const cart = src("scripts/theme-templates/preview-cart.ts")
check("the preview's cart tells it too, and a frame drawn ahead takes a newer cart", /W\.name=JSON\.stringify\(n\);tellState\(\)/.test(cart) && /function cartReload\(\)\{[^}]*c\.t<=BAG\.t\)return/.test(cart) && /typeof cartReload==="function"\)cartReload\(\)/.test(build))

const preview = src("app/(storelib)/app/website-builder/themes/theme-preview.tsx")
check("the marketplace keeps the state only from the page on show", /const state = key === frontRef\.current \? templatePreviewState\(data\) : null/.test(preview))
check("  sends it to every other frame (one drawn ahead)", /for \(const \[k, el\] of frames\.current\) if \(k !== key\) el\.contentWindow\?\.postMessage\(\{ type: TEMPLATE_PREVIEW_STATE, name: state \}, "\*"\)/.test(preview))
check("  and gives each new frame (drawn ahead or asked for) it as its name", (preview.match(/\{ key: k, src: href(?:, parked: true)? \}\]\.map\(\(p\) => \(p\.key === k \? withState\(p\) : p\)\)/g) ?? []).length === 2 && /name=\{page\.state\}/.test(preview) && /\{ key: p\.key, src: p\.src, state: p\.state \}/.test(preview))

console.log("\nGALLERY: drawn again, the old one lets go")
const theme = readFileSync(join(BASE, "assets", "theme.js"), "utf8")
const swt = theme.slice(theme.indexOf("class SlideWithThumbs"), theme.indexOf('customElements.define("slide-with-thumbs"'))
check("slide-with-thumbs destroys both sliders a frame after it leaves the page", /disconnectedCallback\(\) \{\s*requestAnimationFrame\(\(\) => \{\s*if \(this\.isConnected\) return;[\s\S]*?\["thumbnailSlide", "globalSlide"\][\s\S]*?slider\.destroy\(true, false\)[\s\S]*?this\._stopped = true;/.test(swt))
check("  and builds again when put back", /connectedCallback\(\) \{\s*\/\/[^\n]*\n\s*if \(this\._stopped\) \{\s*this\._stopped = false;\s*this\.init\(\);/.test(swt))
type Proto = { connectedCallback?: () => void; disconnectedCallback?: () => void }
const fakeWindow = () => {
  const defined: Record<string, { prototype: Proto }> = {}
  const frames: (() => void)[] = []
  const w = { customElements: { define: (n: string, c: { prototype: Proto }) => { defined[n] = c } }, requestAnimationFrame: (f: () => void) => frames.push(f) }
  return { w, defined, frames }
}
{
  const { w, defined, frames } = fakeWindow()
  installGalleryRelease(w as unknown as Window & typeof globalThis)
  installGalleryRelease(w as unknown as Window & typeof globalThis)
  let inits = 0
  class Old { globalSlide: { destroyed: boolean; destroy: () => void } | null = null; thumbnailSlide: { destroyed: boolean; destroy: () => void } | null = null; isConnected = true; init() { inits++ } connectedCallback() {} }
  w.customElements.define("slide-with-thumbs", Old as unknown as CustomElementConstructor)
  const proto = defined["slide-with-thumbs"]?.prototype
  check("an installed theme's old gallery is given the callback before it is defined", typeof proto?.disconnectedCallback === "function")
  const el = new Old()
  let destroyed = 0
  el.globalSlide = { destroyed: false, destroy: () => { destroyed++ } }
  el.thumbnailSlide = { destroyed: false, destroy: () => { destroyed++ } }
  el.isConnected = false
  proto?.disconnectedCallback?.call(el)
  frames.forEach((f) => f())
  check("  gone from the page, both its sliders are destroyed", destroyed === 2 && el.globalSlide === null && el.thumbnailSlide === null)
  el.isConnected = true
  proto?.connectedCallback?.call(el)
  check("  put back, it is built again", inits === 1)
  class New { disconnectedCallback() { return "own" } }
  w.customElements.define("slide-with-thumbs-2", New as unknown as CustomElementConstructor)
  class Own { disconnectedCallback() { return "own" } }
  const { w: w2, defined: d2 } = fakeWindow()
  installGalleryRelease(w2 as unknown as Window & typeof globalThis)
  w2.customElements.define("slide-with-thumbs", Own as unknown as CustomElementConstructor)
  check("  a theme with its own (round 70 files) keeps its own", (d2["slide-with-thumbs"]?.prototype.disconnectedCallback as () => string)?.() === "own")
}
const engine = src("lib/storelib-theme/compat/theme.ts")
check("the head fix is in every page an installed theme draws (both paths)", (engine.match(/\$\{THEME_STABILITY_FIX_HEAD\}/g) ?? []).length === 3 && THEME_STABILITY_FIX_HEAD.startsWith("<script data-sl-gallery-release>"))

console.log("\nSCRIPTS: one page, two files, no clash")
const contact = readFileSync(join(BASE, "assets", "contact.js"), "utf8")
const ctx = vm.createContext({ PopupBase: class {}, customElements: { defined: {} as Record<string, unknown>, get(n: string) { return (this.defined as Record<string, unknown>)[n] }, define(n: string, c: unknown) { if ((this.defined as Record<string, unknown>)[n]) throw new Error("already defined"); (this.defined as Record<string, unknown>)[n] = c } } })
let clash: unknown = null
try {
  new vm.Script(contact).runInContext(ctx)
  new vm.Script("class ProductAddons extends PopupBase {}\nif (!customElements.get('product-addons')) customElements.define('product-addons', ProductAddons);").runInContext(ctx)
} catch (e) { clash = String(e) }
check("contact.js then main-product.js's class: both run (was: Identifier 'ProductAddons' has already been declared)", clash === null, clash)
check("  main-product.js defines product-addons only once", /if \(!customElements\.get\("product-addons"\)\) customElements\.define\("product-addons", ProductAddons\);/.test(readFileSync(join(BASE, "assets", "main-product.js"), "utf8")))
const social = readFileSync(join(BASE, "assets", "live-social-dividers-runtime.js"), "utf8")
check("Social Shop Grid's listeners go with a grid the builder drew again", /if \(!root\.isConnected\) \{ reduced\.removeEventListener\('change', sync\); document\.removeEventListener\('visibilitychange', sync\); if \(io\) io\.disconnect\(\); return; \}/.test(social))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
