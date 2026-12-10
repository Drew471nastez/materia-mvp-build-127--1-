/**
 * ===========================================================================
 *  ROUND 88: WHAT THE EDITOR HUNT FOUND, PINNED
 * ===========================================================================
 * scripts/check-editor-hunt-r88.mjs drives the real editor on Materia
 * templates against a store that keeps every save. Each problem it found,
 * and fixed at its cause, is pinned here.
 *
 * 1. A collection named by its handle. A Shopify theme, and so every
 *    Materia template, stores a section's collection as a handle ("all",
 *    "outerwear"); the pickers matched ids only. The canvas drew the
 *    collection and the sidebar said "A collection that is gone" beside it,
 *    and offered the same collection again as if it were not chosen
 *    (TEMPLATES=outerwear,digistudio ONLY=collection-picker: 5 of 5 pickers
 *    said gone before, 0 after).
 *
 * 2. A product list saved as handles. An imported Shopify theme saves its
 *    product lists as handles (["linen-shirt"]), and the AI's bindings may
 *    be addresses or handles too (lib/ai-builder/agent/validate.ts takes
 *    them); the engine draws them (lib/storelib-theme/resolve.ts lookupIn).
 *    The list control matched ids and addresses only: each row said "A
 *    product that is no longer published", and Add product offered the same
 *    product again, so it could be in the list twice.
 *
 * 3. A menu the template names that the store has not got. A store keeps
 *    one set of menus for all its websites, and a template's own are only
 *    written into a store with none (lib/themes/template-install.ts), so a
 *    second template's footer asks for "footer-help" on a store without it.
 *    An imported theme draws such a menu as the store's Footer menu (or its
 *    Main menu) (lib/storelib-theme/compat/objects.ts typedValue link_list),
 *    and the picker beside it said "the section shows none".
 */
import { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { EditorFieldProvider, type EditorFieldEnv } from "@/components/website-builder/editor/controls/context"
import { CollectionListControl, CollectionPickerControl } from "@/components/website-builder/editor/controls/collection-controls"
import { ProductListControl } from "@/components/website-builder/editor/controls/product-list-control"
import { MenuPickerControl } from "@/components/website-builder/editor/controls/menu-picker-control"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}

const OUTERWEAR = { id: "5d1f6a2e-8c3b-4f7a-9e21-0b4c6d8e9f10", title: "Outerwear coats", image: "", published: true, products_count: 2, url: "/collections/outerwear" }
const SALE = { id: "6e2f7b3f-9d4c-4a8b-8f32-1c5d7e9fa021", title: "Summer sale", image: "", published: true, products_count: 3, url: "/collections/summer-sale" }

function env(over: Partial<EditorFieldEnv> = {}): EditorFieldEnv {
  return { products: [{ id: "p1", title: "Linen shirt", price: "$45.00", image: "", url: "/products/linen-shirt" }], menus: {}, template: "index", collections: [OUTERWEAR, SALE], ...over } as EditorFieldEnv
}
const draw = (e: EditorFieldEnv, node: ReactNode) => renderToStaticMarkup(createElement(EditorFieldProvider, { value: e, children: node }))
const noop = () => {}

function collectionHandles() {
  out("\n1. A collection stored by its handle is named, in both pickers")
  const one = draw(env({ compat: true }), createElement(CollectionPickerControl, { value: "outerwear", onChange: noop }))
  check("picker: \"outerwear\" names Outerwear coats", one.includes("Outerwear coats") && !one.includes("gone"), one.slice(0, 300))
  const path = draw(env(), createElement(CollectionPickerControl, { value: "/collections/Summer-Sale", onChange: noop }))
  check("picker: an address in any case names the collection", path.includes("Summer sale") && !path.includes("gone"), path.slice(0, 300))
  const byId = draw(env(), createElement(CollectionPickerControl, { value: OUTERWEAR.id.toUpperCase(), onChange: noop }))
  check("picker: an id still names it", byId.includes("Outerwear coats") && !byId.includes("gone"))
  const all = draw(env({ compat: true }), createElement(CollectionPickerControl, { value: "all", onChange: noop }))
  check("picker on an imported theme: \"all\" is All products", all.includes("All products") && !all.includes("gone"), all.slice(0, 300))
  const missing = draw(env(), createElement(CollectionPickerControl, { value: "winter", onChange: noop }))
  check("picker: a handle the shop has not got is still said to be missing", missing.includes("gone"))
  const list = draw(env({ compat: true }), createElement(CollectionListControl, { value: ["outerwear", SALE.id, "all"], onChange: noop }))
  check("list: handle, id and all each named", list.includes("Outerwear coats") && list.includes("Summer sale") && list.includes("All products") && !list.includes("gone"), list.slice(0, 400))
}

function productHandles() {
  out("\n2. A product list saved as handles names its products")
  const e = env({ products: [
    { id: "p1", title: "Linen shirt", price: "$45.00", image: "", url: "/products/linen-shirt" },
    { id: "p2", title: "Wool coat", price: "$120.00", image: "", url: "/products/wool-coat" },
  ] })
  const html = draw(e, createElement(ProductListControl, { value: ["linen-shirt", "/products/wool-coat"], onChange: noop }))
  check("both rows named, none said to be unpublished", html.includes("Linen shirt") && html.includes("Wool coat") && !html.includes("no longer published"), html.slice(0, 400))
  const mixed = draw(e, createElement(ProductListControl, { value: ["p1", "gone-product"], onChange: noop }))
  check("an id still named; a handle no product has is still said to be gone", mixed.includes("Linen shirt") && mixed.includes("no longer published"))
}

function menuHandles() {
  out("\n3. A menu the store has not got, on an imported theme, says which menu is drawn")
  const menus = { "main-menu": { title: "Main menu", links: [{ title: "Shop", url: "/collections/all" }] }, footer: { title: "Train", links: [{ title: "Plans", url: "/collections/all" }, { title: "Contact", url: "/pages/contact" }] } }
  const help = draw(env({ compat: true, menus } as never), createElement(MenuPickerControl, { value: "footer-help", onChange: noop }))
  check("footer-help: says the Footer menu is shown, with its links", !help.includes("shows none") && help.includes("shows Train") && help.includes("Plans, Contact"), help.slice(0, 500))
  const mega = draw(env({ compat: true, menus } as never), createElement(MenuPickerControl, { value: "mega-menu", onChange: noop }))
  check("mega-menu: says the Main menu is shown", !mega.includes("shows none") && mega.includes("shows Main menu"), mega.slice(0, 500))
  const own = draw(env({ menus } as never), createElement(MenuPickerControl, { value: "footer-help", onChange: noop }))
  check("on a Storelib theme, which draws none, it still says none", own.includes("shows none"))
}

async function main() {
  collectionHandles()
  productHandles()
  menuHandles()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

void main()
