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
 *
 * 4. The same footer on the live site. Every one of those columns drew the
 *    store's Footer menu, so a second template's footer showed one list of
 *    links two or three times. A template added to a store that has menus
 *    now writes in the template's menus whose handle the store lacks, and
 *    never changes one the store has (store-menus-server.ts addStoreMenus).
 *    Their links to pages a website lacks are left out where they are drawn
 *    (compat/menus.ts onlyPagesItHas, round 86), as every menu's are.
 */
import { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { EditorFieldProvider, type EditorFieldEnv } from "@/components/website-builder/editor/controls/context"
import { CollectionListControl, CollectionPickerControl } from "@/components/website-builder/editor/controls/collection-controls"
import { ProductListControl } from "@/components/website-builder/editor/controls/product-list-control"
import { MenuPickerControl } from "@/components/website-builder/editor/controls/menu-picker-control"
import * as storeMenus from "@/lib/website-builder/store-menus-server"
import { templateMenus } from "@/lib/themes/template-packages"
import { compatMenus } from "@/lib/storelib-theme/compat/menus"
import { readFileSync } from "node:fs"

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
  check("picker on a Storelib theme, which draws nothing for it: a handle the shop has not got is said to be missing", missing.includes("gone"))
  /*
    5. An imported theme draws a collection the shop has not got as the
    shop's products, titled from its handle (compat/objects.ts
    collectionByHandle), on the canvas and the live site alike. The picker
    said it was gone; it now says what is drawn.
  */
  const unknown = draw(env({ compat: true }), createElement(CollectionPickerControl, { value: "home-and-life", onChange: noop }))
  check("picker on an imported theme: a handle the shop has not got says all products show under its name", unknown.includes("Home and life") && unknown.includes("Not in your shop, so all your products show") && !unknown.includes("gone"), unknown.slice(0, 400))
  const none = draw(env({ compat: true, products: [] }), createElement(CollectionPickerControl, { value: "home-and-life", onChange: noop }))
  check("  with no products to show it is said to be missing, as nothing is drawn", none.includes("gone"))
  const emptyAll = draw(env({ compat: true, products: [] }), createElement(CollectionPickerControl, { value: "all", onChange: noop }))
  check("  \"all\" is All products even in a shop with none yet (Shopify's own collection)", emptyAll.includes("All products") && !emptyAll.includes("gone"))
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

/** store_menus, one row per creator, as PostgREST answers the calls addStoreMenus makes. */
function menusDb(row: { menus: Record<string, unknown>; updated_at: string } | null, opts: { bumpOnce?: boolean } = {}) {
  const state = { row, writes: 0, refused: 0 }
  let bump = !!opts.bumpOnce
  const db = {
    from: () => {
      const filters: Record<string, unknown> = {}
      let op: "select" | "update" | "insert" = "select"
      let payload: Record<string, unknown> | null = null
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => { filters[k] = v; return q },
        maybeSingle: async () => ({ data: state.row ? structuredClone(state.row) : null, error: null }),
        update: (v: Record<string, unknown>) => { op = "update"; payload = v; return q },
        insert: async (v: Record<string, unknown>) => {
          if (state.row) return { error: { code: "23505", message: "duplicate" } }
          state.row = { menus: v.menus as Record<string, unknown>, updated_at: String(v.updated_at) }
          state.writes++
          return { error: null }
        },
        then: (ok: (v: unknown) => void) => {
          if (op !== "update" || !payload) return ok({ data: [], error: null })
          /* Another save landed between the read and this write, once. */
          if (bump && state.row) { bump = false; state.row = { menus: { ...state.row.menus, extra: { title: "Extra", links: [] } }, updated_at: "2026-12-10T00:00:09Z" } }
          if (!state.row || ("updated_at" in filters && filters.updated_at !== state.row.updated_at)) { state.refused++; return ok({ data: [], error: null }) }
          state.row = { menus: payload.menus as Record<string, unknown>, updated_at: String(payload.updated_at) }
          state.writes++
          return ok({ data: [{ creator_id: "c" }], error: null })
        },
      }
      return q
    },
  }
  return { db, state }
}

async function templateMenusAdded() {
  out("\n4. A template's menus the store lacks are written in; the store's own are never changed")
  const add = (storeMenus as unknown as { addStoreMenus?: (db: unknown, creatorId: string, menus: unknown) => Promise<{ added: string[] } | null> }).addStoreMenus
  check("store-menus-server has addStoreMenus", typeof add === "function")
  if (typeof add !== "function") return
  const coach = templateMenus("materia/coach") as Record<string, { title: string; links: { url: string }[] }>
  const mine = { "main-menu": { title: "Main menu", links: [{ title: "Mine", url: "/pages/mine" }] }, footer: { title: "My footer", links: [{ title: "Shop", url: "/collections/all" }] } }
  const a = menusDb({ menus: structuredClone(mine), updated_at: "2026-12-10T00:00:00Z" })
  const r = await add(a.db, "c", coach)
  const after = a.state.row!.menus as Record<string, { title: string; links: unknown[] }>
  check("the store's own main-menu and footer are exactly as they were", JSON.stringify(after["main-menu"]) === JSON.stringify(mine["main-menu"]) && JSON.stringify(after.footer) === JSON.stringify(mine.footer), after)
  check("footer-help and footer-hello are added from the template", !!after["footer-help"] && after["footer-help"].links.length === coach["footer-help"].links.length && !!after["footer-hello"], r)
  check("  and said to be the ones added", JSON.stringify(r?.added?.slice().sort()) === JSON.stringify(["footer-hello", "footer-help"]))
  const again = await add(a.db, "c", coach)
  check("adding the same template again writes nothing", again?.added?.length === 0 && a.state.writes === 1)

  const raced = menusDb({ menus: structuredClone(mine), updated_at: "2026-12-10T00:00:00Z" }, { bumpOnce: true })
  await add(raced.db, "c", coach)
  const rm = raced.state.row!.menus as Record<string, unknown>
  check("a menu saved meanwhile is kept: the write is over what was read, and read again", raced.state.refused === 1 && !!rm.extra && !!rm["footer-help"], rm)

  const empty = menusDb(null)
  await add(empty.db, "c", coach)
  check("a store with none is given all of the template's", Object.keys(empty.state.row?.menus ?? {}).length === Object.keys(coach).length)

  const full = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`menu-${i}`, { title: `M${i}`, links: [] }]))
  const f = menusDb({ menus: structuredClone(full), updated_at: "2026-12-10T00:00:00Z" })
  await add(f.db, "c", coach)
  const fm = Object.keys(f.state.row!.menus)
  check("never past the twelve menus a store keeps, and none of the store's dropped", fm.length === 12 && Object.keys(full).every((k) => fm.includes(k)), fm)

  /* Drawn on a website without a FAQ page: the added menu's link to it is left out, as round 86 leaves out every such link. */
  const drawn = compatMenus(after as never, ["home", "contact", "book", "about"], { onlyPagesItHas: true }) as Record<string, { links: { url: string }[] }>
  const help = drawn["footer-help"]?.links.map((l) => l.url) ?? []
  check("an added menu's link to a page the website lacks is not drawn", !help.includes("/pages/faqs") && help.includes("/pages/contact"), help)

  const install = readFileSync("lib/themes/template-install.ts", "utf8")
  const marketplace = readFileSync("app/api/themes/marketplace/add/route.ts", "utf8")
  check("both ways a template is added use it", /addStoreMenus\(/.test(install) && /addStoreMenus\(/.test(marketplace))
}

async function main() {
  collectionHandles()
  productHandles()
  menuHandles()
  await templateMenusAdded()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

void main()
