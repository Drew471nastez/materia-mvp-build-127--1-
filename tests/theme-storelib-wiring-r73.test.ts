/**
 * ===========================================================================
 *  ROUND 73: THE OWNER'S MATERIA EXPORT, WIRED TO STORELIB
 * ===========================================================================
 *   node scripts/run-push-tests.mjs (or the runner) tests/theme-storelib-wiring-r73.test.ts
 *
 * Round 72 merged the owner's Materia 1.3.2.3 export. This draws the
 * sections and blocks it added on a Storelib website (Clothing, the
 * fixture shop of scripts/theme-templates/fixtures.ts: products with sizes
 * and their own variant ids, collections, a blog) through the live site's
 * own handler, answer(), and checks what a buyer or a creator meets:
 *
 *   cart       Bundle builder, Custom content, Exit offer and Shop the look
 *              show Storelib's prices and send Storelib's own variant ids to
 *              /cart/add.js, and the cart takes them at those prices
 *              (materia-blocks.js sent every uuid through Number(), so each
 *              add was refused); the product add-on block and the stock
 *              pulse notice read uuids as they are; an installed theme's
 *              scripts are mended where they are served (js-fixes.ts)
 *   analytics  an add made by a theme's script, with no form, counts as
 *              add to cart like one from the product form
 *   offers     the theme blocks' Buy buttons on main-product-tb draw the
 *              store's Storelib bundles, quantity breaks and upsells
 *   email      Scratch card, Custom content's newsletter, the Journal
 *              blog's sidebar sign up and Ask a question send to Storelib's
 *              subscribers and messages with the visitor's address
 *   dates      the countdown bars' Store time is UTC on Storelib, and the
 *              editor says so instead of "each visitor's own time"
 *   recently   the Recently viewed card asked by product id and by
 *   viewed     /products/<handle>?section_id=rv-card
 *   shopify    Shopify only lists (product grouped, more colours) stay off
 *              the live page and their editor note names Storelib's way
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer, type SiteData, type SiteRequest } from "../lib/storelib-theme/compat/site"
import { fixThemeJs } from "../lib/storelib-theme/compat/js-fixes"
import { compatTrackScript } from "../lib/storelib-theme/compat/track-script"
import { countdownGroup, deadlineSentence, deadlineWords, readCountdown, type CountdownFieldLike } from "../lib/storelib-theme/countdown"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

const BASE = "theme-packages/materia/base"
const read = (p: string) => readFileSync(join(BASE, p), "utf8")
const CREATOR = "aaaaaaaa-0000-4000-8000-0000000000c1"

type StoredBlock = { id: string; type: string; settings: Record<string, unknown>; static?: boolean; blocks?: StoredBlock[] }
type Stored = { id: string; type: string; settings: Record<string, unknown>; blocks?: StoredBlock[]; group?: string }
type Card = SiteData["products"][number]
const variantsOf = (p: Card) => (p.settings.variants as { id: string; name: string; price: string; available: boolean }[] | undefined) ?? []

const req = (path: string, init: Partial<SiteRequest> = {}): SiteRequest => {
  const u = new URL(path, "http://x")
  return { method: "GET", path: u.pathname, query: u.searchParams, body: null, cart: [], ...init }
}
/** What a page says once its scripts, styles and hidden parts are left out. */
const visible = (html: string) =>
  html
    .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<([a-z][\w-]*)\b[^>]*\shidden(?:=""|\s|>)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
const attr = (tag: string, name: string) => new RegExp(`\\s${name}=(["'])(.*?)\\1`, "i").exec(tag)?.[2]?.replace(/&amp;/g, "&") ?? null

/** The section's own markup on a drawn page. */
function sectionHtml(html: string, id: string): string {
  const at = html.indexOf(`id="shopify-section-${id}"`)
  if (at < 0) return ""
  const next = html.indexOf('id="shopify-section-', at + 30)
  return html.slice(at, next < 0 ? undefined : next)
}

/** How the browser half of materia-blocks.js turns an id from the page into the one it posts. */
function blocksScriptId(src: string): (v: string) => unknown {
  const m = /const toId = (v => \([^;]+\));/.exec(src)
  if (m) return runInNewContext(m[1]) as (v: string) => unknown
  /* The export as it came: Number(id). */
  return /id: Number\(id\)/.test(src) ? (v: string) => Number(v) : (v: string) => v
}

async function main() {
  const imported = await importTemplate("materia/clothing")
  const built = auditSite(imported, "clothing", false)
  const site = built.site
  site.creatorId = CREATOR
  const P = site.products
  /* The second product's Medium costs more than its Small: the bundle must show and charge the size picked. */
  const merino = variantsOf(P[1])
  merino[1].price = "$151.00"
  const theme = built.theme

  /** One page with these sections in place of its own, its header, footer and popups kept. */
  const place = (key: string, sections: Stored[]) => {
    const chrome = (site.pages[key] as unknown as Stored[]).filter((s) => s.group)
    site.pages[key] = [...chrome.filter((s) => s.group === "header"), ...sections, ...chrome.filter((s) => s.group !== "header")] as never
  }
  const preset = (type: string, i = 0) => {
    const schema = theme.schemaOf("sections", theme.typeOf(type)) as { presets?: { settings?: Record<string, unknown>; blocks?: { type: string; settings?: Record<string, unknown> }[] }[] }
    const p = schema.presets?.[i] ?? {}
    return { settings: { ...(p.settings ?? {}) }, blocks: (p.blocks ?? []).map((b, j) => ({ id: `b${j}`, type: b.type, settings: { ...(b.settings ?? {}) } })) }
  }
  const get = async (path: string, init: Partial<SiteRequest> = {}) => {
    const out = await answer(site, req(path, init))
    return { status: out.status, html: typeof out.body === "string" ? out.body : "" }
  }
  const addToCart = async (items: { id: unknown; quantity: number }[]) => {
    /* As the browser sends JSON.stringify(body): NaN goes as null. */
    const body = JSON.parse(JSON.stringify({ items })) as Record<string, unknown>
    const out = await answer(site, req("/cart/add.js", { method: "POST", body, ajax: true }))
    let json: { items?: { variant_id?: unknown; price?: number; product_title?: string }[]; status?: number; description?: string } = {}
    try { json = JSON.parse(String(out.body)) } catch { /* not JSON */ }
    return { status: out.status, json, cart: out.cart ?? [] }
  }
  const cents = (money: string) => Math.round(parseFloat(money.replace(/[^0-9.]/g, "")) * 100)

  /* ───────────────────────────── cart ───────────────────────────── */
  section("Cart: the new sections add Storelib's own variants, at Storelib's prices")
  const blocksJs = read("assets/materia-blocks.js")
  const toId = blocksScriptId(blocksJs)
  {
    const bb = preset("bundle-builder")
    bb.blocks = [0, 1, 2].map((i) => ({ id: `item${i}`, type: "product", settings: { product: P[i].id } }))
    bb.settings.show_variants = true
    place("home", [{ id: "bundle", type: theme.typeOf("bundle-builder"), ...bb }])
    const { html } = await get("/")
    const sec = sectionHtml(html, "bundle")
    const rows = [...sec.matchAll(/<li class="ms-bundle__row"[\s\S]*?<\/li>/g)].map((m) => m[0])
    const picked = rows.map((r) => /<option value="([^"]+)"[^>]*\sselected/.exec(r)?.[1] ?? attr(/<input type="hidden" data-bundle-variant[^>]*>/.exec(r)?.[0] ?? "", "value"))
    const want = [0, 1, 2].map((i) => variantsOf(P[i]).find((v) => v.available)?.id)
    check("Bundle builder: each row is the Storelib product's own first variant on sale (a buyer adds what the row says)", rows.length === 3 && JSON.stringify(picked) === JSON.stringify(want), { picked, want })
    const shown = rows.map((r) => visible(/<span class="ms-bundle__price"[\s\S]*?<\/span>/.exec(r)?.[0] ?? "").trim())
    check("  each row's price is Storelib's price in the store's money, not blank or $0.00", shown.every((s, i) => s.endsWith(variantsOf(P[i])[0].price)), shown)
    const options = [...(rows[1] ?? "").matchAll(/<option value="([^"]+)" data-cents="(\d+)"/g)].map((m) => ({ id: m[1], cents: Number(m[2]) }))
    check("  the size list carries each variant's own price (Medium of the half zip is $151.00)", options.find((o) => o.id === merino[1].id)?.cents === 15100, options)
    const total = cents(visible(/<span data-bundle-total>[\s\S]*?<\/span>/.exec(sec)?.[0] ?? ""))
    check("  the total is the three prices added up", total === want.reduce((sum, id, i) => sum + cents(variantsOf(P[i]).find((v) => v.id === id)!.price), 0), total)
    check("  the button is <mt-buy>'s [data-buy] and the page loads materia-blocks.js and materia-sections.js", /<mt-buy class="ms-bundle"/.test(sec) && /data-buy[\s>]/.test(sec) && /materia-blocks\.js/.test(html) && /materia-sections\.js/.test(html))

    /* materia-sections.js keeps data-items as the ticked rows' ids; materia-blocks.js posts them. */
    const items = [want[0]!, merino[1].id, want[2]!].map((id) => ({ id: toId(id), quantity: 1 }))
    check("materia-blocks.js sends a Storelib id as it is, never through Number() (NaN, sent as null)", items.every((x, i) => x.id === [want[0], merino[1].id, want[2]][i]), items)
    const added = await addToCart(items)
    const lines = added.json.items ?? []
    check("  Add all to cart: the cart takes the three variants (the buyer is not told it could not be added)", added.status === 200 && lines.length === 3 && added.cart.length === 3, { status: added.status, json: added.json })
    check("  at Storelib's prices, the Medium at $151.00", lines.map((l) => l.price).join(",") === [variantsOf(P[0])[0].price, "$151.00", variantsOf(P[2])[0].price].map(cents).join(","), lines.map((l) => l.price))
    const old = await addToCart([want[0]!].map((id) => ({ id: Number(id), quantity: 1 })))
    check("  (what the export's Number() sent is refused: the fix is what makes it work)", old.status >= 400 && !old.cart.length, old.status)
  }
  {
    const cc = preset("custom-content")
    const keep = (cc.blocks ?? []).filter((b) => ["product", "bundle", "newsletter", "countdown"].includes(b.type))
    cc.blocks = [
      { id: "prod", type: "product", settings: { ...(keep.find((b) => b.type === "product")?.settings ?? {}), product: P[0].id } },
      { id: "set", type: "bundle", settings: { ...(keep.find((b) => b.type === "bundle")?.settings ?? {}), product_1: P[1].id, product_2: P[2].id, product_3: P[3].id } },
      { id: "nl", type: "newsletter", settings: { ...(keep.find((b) => b.type === "newsletter")?.settings ?? {}) } },
    ]
    place("home", [{ id: "cc", type: theme.typeOf("custom-content"), ...cc }])
    const { html } = await get("/")
    const sec = sectionHtml(html, "cc")
    const buys = [...sec.matchAll(/<mt-buy\b([^>]*)>([\s\S]*?)<\/mt-buy>/g)]
    const single = buys.find((b) => !/data-items=/.test(b[1]))
    const setOf = buys.find((b) => /data-items=/.test(b[1]))
    const singleId = single ? (/<option value="([^"]+)"[^>]*selected/.exec(single[2])?.[1] ?? attr(/<input type="hidden" data-variant[^>]*>/.exec(single[2])?.[0] ?? "", "value")) : null
    check("Custom content, Product: Add to cart holds the Storelib variant, priced as Storelib prices it", !!single && variantsOf(P[0]).some((v) => v.id === singleId) && visible(single[2]).includes(variantsOf(P[0])[0].price), { singleId, text: single ? visible(single[2]).slice(0, 200) : null })
    const setIds = setOf ? (attr(`<x ${setOf[1]}>`, "data-items") ?? "").split(",").filter(Boolean) : []
    check("Custom content, Bundle: Add all names each product's Storelib variant", setIds.length >= 3 && setIds.slice(0, 3).every((id, i) => variantsOf(P[i + 1]).some((v) => v.id === id)) && setIds.every((id) => P.some((p) => variantsOf(p).some((v) => v.id === id))), setIds)
    const added = await addToCart([singleId ?? "", ...setIds].map((id) => ({ id: toId(id), quantity: 1 })))
    check("  both add: a line for each in the cart", added.status === 200 && added.cart.length === new Set([singleId, ...setIds]).size, { status: added.status, d: added.json.description })
  }
  {
    /* Exit offer adds a product that has no sizes to choose; one with sizes links to its page. */
    const kept = [4, 5].map((i) => ({ variants: P[i].settings.variants, options: P[i].settings.options }))
    for (const i of [4, 5]) Object.assign(P[i].settings, { variants: [], options: [] })
    const eo = preset("exit-offer-popup")
    eo.settings.show_on = "all"
    const products = eo.blocks.find((b) => b.type === "products")
    if (products) Object.assign(products.settings, { products: [P[4].id, P[5].id], source: "products" })
    else eo.blocks.push({ id: "pp", type: "products", settings: { products: [P[4].id, P[5].id] } })
    place("home", [])
    const chrome = site.pages.home as unknown as Stored[]
    chrome.push({ id: "exit", type: theme.typeOf("exit-offer-popup"), group: "overlay", ...eo })
    const { html } = await get("/")
    const sec = sectionHtml(html, "exit")
    const buys = [...sec.matchAll(/<mt-buy\b[^>]*>([\s\S]*?)<\/mt-buy>/g)].map((m) => attr(/data-variant[^>]*>/.exec(m[1])?.[0] ? `<x ${/<(?:input|select)[^>]*data-variant[^>]*>/.exec(m[1])?.[0] ?? ""}>` : "", "value") ?? /<option value="([^"]+)"[^>]*selected/.exec(m[1])?.[1] ?? /<option value="([^"]+)"/.exec(m[1])?.[1] ?? null)
    check("Exit offer, Products: each Add to cart holds the Storelib product picked", buys.length === 2 && buys.every((id, i) => id === P[i + 4].id), buys)
    check("  priced from Storelib", [4, 5].every((i) => visible(sec).includes(String(P[i].settings.price))), visible(sec).slice(0, 300))
    const added = await addToCart(buys.map((id) => ({ id: toId(String(id)), quantity: 1 })))
    check("  both add to the cart", added.status === 200 && added.cart.length === 2 && (added.json.items ?? []).every((l, i) => l.price === cents(String(P[i + 4].settings.price))), { status: added.status, items: added.json.items?.map((l) => l.price) })
    kept.forEach((k, j) => Object.assign(P[4 + j].settings, k))
    const none = eo.blocks.find((b) => b.type === "products") ?? eo.blocks[eo.blocks.length - 1]
    none.settings = { ...none.settings, products: [], collection: "" }
    chrome[chrome.length - 1] = { id: "exit", type: theme.typeOf("exit-offer-popup"), group: "overlay", ...eo }
    const empty = sectionHtml((await get("/")).html, "exit")
    check("  with no product picked, a buyer sees no made up product (Example product title at $19.99 was drawn live)", empty.length > 0 && !/is-sample|Example product title|19\.99/.test(empty), visible(empty).slice(0, 200))
    chrome.pop()
  }
  {
    const ig = preset("instagram-shop")
    ig.blocks = ig.blocks.slice(0, 2).map((b, i) => ({ ...b, settings: { ...b.settings, product_1: P[i].id, product: P[i].id, products: [P[i].id] } }))
    place("home", [{ id: "ig", type: theme.typeOf("instagram-shop"), ...ig }])
    const { html } = await get("/")
    const sec = sectionHtml(html, "ig")
    const ids = [...sec.matchAll(/<(?:input|select)\b[^>]*data-variant[^>]*>(?:[\s\S]*?<option value="([^"]+)")?/g)].map((m) => attr(m[0], "value") ?? m[1])
    check("Shop the look (Instagram shop): its product cards hold Storelib variants", ids.length > 0 && ids.every((id) => P.some((p) => variantsOf(p).some((v) => v.id === id))), ids.slice(0, 4))
    const added = await addToCart(ids.slice(0, 1).map((id) => ({ id: toId(String(id)), quantity: 1 })))
    check("  and its Add to cart adds", added.status === 200 && added.cart.length === 1, added.status)
  }
  {
    const addon = read("assets/pib-addon.js")
    check("Product add-on (theme block): the add-on's variant and product id stay as the page wrote them (Number() sent \"NaN\")", !/Number\(__variantRaw\)|Number\(__pidRaw\)/.test(addon) && /var __variant = __variantRaw \|\| null;/.test(addon))
    const pulse = read("snippets/product-info-blocks.liquid")
    const one = read("snippets/pib-one.liquid")
    check("Stock pulse notice: the current variant is written as JSON (a bare uuid broke JSON.parse, so a size change never updated it)", pulse.includes('"currentVariantId": {{ current_variant.id | default: "" | json }}') && one.includes('"currentVariantId": {{ current_variant.id | default: "" | json }}'))
    const sold = read("assets/pib-sold-now.js")
    check("  and its script looks a size up by its uuid, not parseInt()", !/parseInt\((?:cfg\.currentVariantId|this\.value)/.test(sold) && /updateFromCurrentVariant\(String\(this\.value\)\)/.test(sold))
  }
  {
    /* A website installed with round 72's Materia keeps its files: the scripts are mended where they are served. */
    const shipped = blocksJs.replace(/  \/\* A variant id as the store gives it[^\n]*\n  const toId = [^\n]*\n/, "").replace(/id: toId\(id\)/, "id: Number(id)").replace(/id: toId\(v\.value\)/, "id: Number(v.value)")
    const served = fixThemeJs("materia-blocks.js", shipped)
    const run = (src: string) => {
      const body = /if \(this\.dataset\.items\) items = ([^;]+);/.exec(src)?.[1] ?? ""
      return runInNewContext(`(function(){ var items; var self = { dataset: { items: ${JSON.stringify(merino[0].id + "," + merino[1].id)} } }; items = ${body.replace(/this\./g, "self.")}; return items })()`) as { id: unknown }[]
    }
    check("an installed round 72 materia-blocks.js is served mended: the bundle's uuids are posted as they are", run(shipped)[0].id !== merino[0].id && run(served).map((x) => x.id).join(",") === `${merino[0].id},${merino[1].id}`, run(served))
    check("  and its single Add to cart", served.includes("items = [{ id: /^\\d+$/.test(v.value) ? Number(v.value) : v.value, quantity: 1 }]"))
    const oldAddon = read("assets/pib-addon.js").replace("  var __variant = __variantRaw || null;\n  var __pid = __pidRaw || null;", "  var __variant = __variantRaw ? Number(__variantRaw) : null;\n  var __pid = __pidRaw ? Number(__pidRaw) : null;")
    check("  so is an installed pib-addon.js", !fixThemeJs("pib-addon.js", oldAddon).includes("Number(__variantRaw)"))
  }

  /* ─────────────────────────── analytics ─────────────────────────── */
  section("Analytics: an add made by a theme's script counts as add to cart")
  {
    const sent: { path: string; body: Record<string, unknown> }[] = []
    const listeners = new Map<string, ((e: unknown) => void)[]>()
    const store = new Map<string, string>()
    const location = { href: "https://shop.example/", host: "shop.example", hostname: "shop.example", pathname: "/", search: "", hash: "" }
    const cartCalls: string[] = []
    const win: Record<string, unknown> = {
      location,
      history: { pushState: () => {}, replaceState: () => {} },
      document: { cookie: "", referrer: "", title: "Shop", readyState: "complete", visibilityState: "visible", prerendering: false, addEventListener: (t: string, f: (e: unknown) => void) => listeners.set(t, [...(listeners.get(t) ?? []), f]) },
      navigator: { webdriver: false, language: "en", sendBeacon: (path: string, blob: { text?: string }) => { sent.push({ path, body: JSON.parse(String((blob as unknown as { __t: string }).__t)) }); return true } },
      Blob: class { __t: string; constructor(parts: string[]) { this.__t = parts.join("") } },
      screen: { width: 1280, height: 800 },
      innerWidth: 1280,
      sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
      requestIdleCallback: () => 1,
      setTimeout: () => 1,
      clearTimeout: () => {},
      addEventListener: () => {},
      fetch: (path: string, init?: { method?: string; body?: string }) => {
        if (String(path).startsWith("/api/")) sent.push({ path: String(path), body: JSON.parse(String(init?.body ?? "{}")) })
        else cartCalls.push(`${init?.method ?? "GET"} ${path}`)
        return Promise.resolve({ ok: true })
      },
      URLSearchParams, URL, JSON, Date, Math, String, Number, Object, Array, RegExp, encodeURIComponent, decodeURIComponent,
    }
    win.window = win
    win.self = win
    win.top = win
    const script = compatTrackScript({ creatorId: CREATOR, mainDomain: "storelib.com" }).replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "")
    runInNewContext(script, win)
    const fetchNow = win.fetch as (p: string, i?: { method?: string; body?: string }) => Promise<unknown>
    await fetchNow("/cart.js")
    check("reading the cart is not an add", !sent.some((s) => s.body.eventType === "buy_click"))
    await fetchNow("/cart/add.js", { method: "POST", body: JSON.stringify({ items: [{ id: merino[0].id, quantity: 1 }] }) })
    const clicks = sent.filter((s) => s.body.eventType === "buy_click")
    check("Bundle builder's Add all (a POST to /cart/add.js, no form): one add to cart for this store in Analytics", clicks.length === 1 && clicks[0].path === "/api/track-event" && clicks[0].body.creatorId === CREATOR, sent.map((s) => s.body.eventType))
    check("  and the request itself still goes to the cart", cartCalls.includes("POST /cart/add.js"), cartCalls)
    await fetchNow("/cart/add.js", { method: "POST", body: "{}" })
    check("  counted once per page, as the product form's add is", sent.filter((s) => s.body.eventType === "buy_click").length === 1)
    /* Changed on purpose (r75): the owner's pib-addon.js posts to the store's root (Shopify.routes.root, "/" on Storelib) + 'cart/add.js', the same /cart/add.js. */
    /* Every new section that adds does it one of the ways the tracker counts: a form to /cart/add, or a POST to /cart/add.js. */
    const adders: [string, string][] = [["assets/materia-blocks.js", "addUrl()"], ["assets/try-the-look.js", "cart_add_url"], ["assets/section-boutique-rail.js", "cart_add_url"], ["assets/pib-addon.js", "'cart/add.js'"], ["sections/hanging-rail.liquid", "/cart/add"]]
    const off = adders.filter(([f, mark]) => !read(f).includes(mark) || !/method: ?'POST'|method="post"|action="/.test(read(f)))
    check("Try the look, Boutique rail, Hanging rail and the add-on post to /cart/add as the tracker sees it", off.length === 0, off)
  }

  /* ───────────────────────────── offers ───────────────────────────── */
  section("Offers: Storelib's bundles, breaks and upsells on the theme blocks' product page")
  {
    type JsonBlock = { type: string; static?: boolean; settings?: Record<string, unknown>; blocks?: Record<string, JsonBlock>; block_order?: string[] }
    const tpl = JSON.parse(read("templates/product.blocks-test.json").replace(/\/\*[\s\S]*?\*\//g, "")) as { sections: Record<string, { type: string; settings: Record<string, unknown>; blocks?: Record<string, JsonBlock>; block_order?: string[] }> }
    const main = tpl.sections.main
    /* Changed on purpose (r75): the owner's export puts main-product-tb's product blocks in its static Product details block, so they are read with their children. */
    const blocksOf = (holder: { blocks?: Record<string, JsonBlock>; block_order?: string[] }): StoredBlock[] => (holder.block_order ?? Object.keys(holder.blocks ?? {})).map((k) => ({ id: k, type: holder.blocks![k].type, settings: holder.blocks![k].settings ?? {}, ...(holder.blocks![k].static ? { static: true } : {}), ...(holder.blocks![k].blocks ? { blocks: blocksOf(holder.blocks![k]) } : {}) }))
    const mainSection: Stored = { id: "main", type: "main-product-tb", settings: main.settings, blocks: blocksOf(main) }
    const everyBlock = (list: StoredBlock[]): StoredBlock[] => list.flatMap((b) => [b, ...everyBlock(b.blocks ?? [])])
    /* Quantity offer set to the store's own break (Tier quantities and discounts: Storelib), as a creator who made one picks. */
    for (const b of everyBlock(mainSection.blocks ?? [])) if (b.type === "quantity_offer") b.settings = { ...b.settings, tier_source: "store" }
    place("product", [mainSection])
    const P0 = P[0]
    const item = (p: Card) => ({ id: p.id, title: String(p.settings.title), imageUrl: null, priceCents: cents(String(p.settings.price)), variants: variantsOf(p).map((v) => ({ id: v.id, name: v.name, priceCents: cents(v.price) })) })
    P0.settings.storelib_offers = {
      bundles: [{ offerId: "o-b", title: "Coat and tee", label: "Save 10%", discountType: "percentage", discountValue: 10, items: [item(P0), item(P[4])] }],
      quantityBreaks: [{ offerId: "o-q", title: "More for less", tiers: [{ quantity: 1, freeQuantity: 0, discountType: "none", discountValue: 0, label: "One", badge: "" }, { quantity: 2, freeQuantity: 0, discountType: "percentage", discountValue: 10, label: "Two", badge: "Popular" }] }],
      checkoutOffers: [{ offerId: "o-u", title: "Add a tee", label: "Add a tee", discountType: "percentage", discountValue: 20, product: item(P[4]) }],
    }
    const { status, html } = await get(`/products/${P0.settings.slug}`)
    const sec = sectionHtml(html, "main")
    const kinds = [...sec.matchAll(/<storelib-product-offers\b[^>]*data-kind="([^"]+)"/g)].map((m) => m[1])
    check("main-product-tb draws with the product's Storelib offers", status === 200 && sec.length > 1000 && !/Liquid (syntax )?error/.test(sec))
    check("  Buy buttons (a theme block) shows the store's bundle and upsell, Quantity offer its break", ["bundle", "upsell_pro", "quantity_offer"].every((k) => kinds.includes(k)), kinds)
    const form = /<form\b[^>]*action="\/cart\/add"[^>]*id="product-form-main"[^>]*>|<form\b[^>]*id="product-form-main"[^>]*action="\/cart\/add"[^>]*>/.exec(sec)?.[0] ?? ""
    const idInput = /<input[^>]*name="id"[^>]*value="([^"]+)"|<select[^>]*name="id"[\s\S]*?<option[^>]*value="([^"]+)"[^>]*selected/.exec(sec)
    check("  the buy form posts to Storelib's /cart/add with a Storelib variant and an Add button the tracker counts", !!form && variantsOf(P0).some((v) => v.id === (idInput?.[1] ?? idInput?.[2])) && /<button[^>]*name="add"/.test(sec), { form: form.slice(0, 120), id: idInput?.[1] ?? idInput?.[2] })
    delete P0.settings.storelib_offers
  }

  /* ───────────────────────────── email ───────────────────────────── */
  section("Email collection: the new sign ups and questions reach Storelib")
  {
    const sc = preset("scratch-card-popup")
    sc.settings.discount_code = "THANKS10"
    const cc = preset("custom-content")
    cc.blocks = cc.blocks.filter((b) => b.type === "newsletter").slice(0, 1)
    if (!cc.blocks.length) cc.blocks = [{ id: "nl", type: "newsletter", settings: {} }]
    place("home", [{ id: "cc", type: theme.typeOf("custom-content"), ...cc }])
    ;(site.pages.home as unknown as Stored[]).push({ id: "scratch", type: theme.typeOf("scratch-card-popup"), group: "overlay", ...sc })
    const tpl = JSON.parse(read("templates/blog.json").replace(/\/\*[\s\S]*?\*\//g, "")) as { sections: Record<string, { type: string; settings?: Record<string, unknown>; blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>; block_order?: string[] }> }
    const blogSections: Stored[] = Object.entries(tpl.sections).map(([id, s]) => ({ id, type: theme.typeOf(s.type), settings: s.settings ?? {}, blocks: (s.block_order ?? Object.keys(s.blocks ?? {})).map((k) => ({ id: k, type: s.blocks![k].type, settings: s.blocks![k].settings ?? {} })) }))
    const journal = blogSections.find((x) => x.type === "main-blog-journal")
    journal?.blocks?.push({ id: "signup", type: "text", settings: { heading: "Letters", show_newsletter: true } })
    place("blog", blogSections)
    const ask = { id: "main", type: "main-product-tb", settings: {}, blocks: [{ id: "t", type: "title", settings: {} }, { id: "ask", type: "ask_question", settings: {} }] }
    place("product", [ask])
    const pages: [string, string, RegExp][] = [
      ["/", "Scratch card popup", /id="ScratchForm-scratch"|data-scp-form/],
      ["/", "Custom content, Newsletter", /cc-nl__form/],
      ["/blogs/news", "Blog posts page: Journal, the sidebar sign up", /mtb-news/],
      [`/products/${P[0].settings.slug}`, "Ask a question (product block)", /paq__form/],
    ]
    for (const [path, name, which] of pages) {
      const { status, html } = await get(path)
      const form = [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].find((m) => which.test(m[0]))
      if (!form) {
        check(`${name}: on the page`, false, { path, status })
        continue
      }
      const action = attr(form[1], "action") ?? ""
      const fields: Record<string, string> = {}
      for (const m of form[2].matchAll(/<(input|textarea|select)\b([^>]*)>/gi)) {
        const n = attr(m[2], "name")
        if (!n) continue
        const type = (attr(m[2], "type") ?? "text").toLowerCase()
        if (["submit", "button"].includes(type)) continue
        if ((type === "checkbox" || type === "radio") && !/\schecked\b|\srequired\b/.test(m[2])) continue
        const v = attr(m[2], "value") ?? ""
        fields[n] = type === "email" || /email/i.test(n) ? "visitor@example.com" : /company|honeypot/i.test(n) && type !== "hidden" ? "" : /body|message|question/i.test(n) || m[1] === "textarea" ? v || "Does it run large?" : /name/i.test(n) && type !== "hidden" ? v || "Sam" : v || (type === "checkbox" ? "on" : v)
      }
      const sent: { kind: string; payload: Record<string, unknown> }[] = []
      const out = await answer(site, req(new URL(action, "http://x").pathname, { method: "POST", body: fields, referer: path, submit: async (kind, payload) => { sent.push({ kind, payload: payload as Record<string, unknown> }); return { ok: true, status: 200 } } }))
      const want = fields.form_type === "customer" ? "subscribe" : "contact"
      check(`${name}: posts to Storelib (${action.split("#")[0]}) and the address lands in ${want === "subscribe" ? "the store's subscribers" : "the store's messages"}`, sent.length === 1 && sent[0].kind === want && sent[0].payload.email === "visitor@example.com" && sent[0].payload.creator_id === CREATOR && out.status === 303, { action, type: fields.form_type, sent, status: out.status })
      if (name.startsWith("Ask")) check("  the question names the product it was asked about", JSON.stringify(sent[0]?.payload ?? {}).includes(String(P[0].settings.title)), sent[0]?.payload)
      if (name.startsWith("Scratch")) {
        const back = await get(out.status === 303 ? "/?customer_posted=true" : "/")
        check("  back on the page, the card opens on the code to copy", /data-mt-form-posted/.test(sectionHtml(back.html, "scratch")) && sectionHtml(back.html, "scratch").includes("THANKS10"))
        check("  and Apply goes to Storelib's /discount/<code>, which holds the code for checkout", /href="\/discount\/THANKS10\?redirect=/.test(sectionHtml(back.html, "scratch")))
        const link = await answer(site, req("/discount/THANKS10", { query: new URLSearchParams("redirect=/collections/all") }))
        check("  /discount/THANKS10 answers by going on to the shop with the code kept", link.status >= 300 && link.status < 400 && (link as { discountCode?: string }).discountCode === "THANKS10", { status: link.status, code: (link as { discountCode?: string }).discountCode })
      }
    }
    ;(site.pages.home as unknown as Stored[]).pop()
  }

  /* ───────────────────────────── dates ───────────────────────────── */
  section("Dates: a countdown bar ends when the editor says it does")
  {
    /* Round 75: the owner's new Purple swirl bar draws the same countdown-bar snippet. */
    for (const type of ["countdown-bar-bold", "countdown-flash", "countdown-holiday", "countdown-minimal", "countdown-neon", "countdown-spooky", "countdown-bar-seasonal", "countdown-purple"]) {
      const schema = theme.schemaOf("sections", theme.typeOf(type)) as { settings?: CountdownFieldLike[] }
      const fields = (schema.settings ?? []).filter((f) => f.id) as CountdownFieldLike[]
      const group = countdownGroup(fields)
      const settings = { end_date: "2027-01-15", end_time: "18:00", timezone: "store", timer_mode: "date" }
      const state = group ? readCountdown(group, fields, settings) : null
      const words = state ? deadlineWords(state, Date.UTC(2026, 10, 30)) : null
      place("home", [{ id: "cd", type: theme.typeOf(type), settings, blocks: [] }])
      const { html } = await get("/")
      const bar = /<[a-z-]+\b[^>]*data-end="(\d+)"[^>]*>/.exec(sectionHtml(html, "cd"))?.[0] ?? ""
      const end = Number(attr(bar, "data-end")) * 1000
      const ok = !!state && state.zone === "store" && state.offset === 0 && end === Date.UTC(2027, 0, 15, 18, 0) && attr(bar, "data-tz") === "store" && attr(bar, "data-tz-off") === "0" && !!words && deadlineSentence(words).endsWith("UTC")
      check(`${type}: Store time ends at 18:00 UTC on the page, and the editor says "${words ? deadlineSentence(words) : "nothing"}" (it said each visitor's own time)`, ok, { zone: state?.zone, end: new Date(end).toISOString(), tz: attr(bar, "data-tz"), off: attr(bar, "data-tz-off") })
      if (type === "countdown-bar-bold") {
        const vis = readCountdown(group!, fields, { ...settings, timezone: "visitor" })
        check("  Visitor time stays each visitor's own clock", vis.zone === "visitor" && vis.offset === null)
        const opt = (fields.find((f) => f.id === "timezone")?.options ?? []).find((o) => o.value === "store")
        check("  the choice reads Store (UTC)", opt?.label === "Store (UTC)", opt)
      }
    }
  }

  /* ─────────────────────────── recently viewed ─────────────────────────── */
  section("Recently viewed: the cards a visitor's browser asks for")
  {
    const one = await get(`/products/${P[2].settings.slug}`, { query: new URLSearchParams("section_id=rv-card") })
    check("/products/<handle>?section_id=rv-card: the one card, with its Storelib price", one.status === 200 && one.html.includes(`data-rv-id="${P[2].id}"`) && visible(one.html).includes(String(P[2].settings.price)) && !/<html/i.test(one.html), { status: one.status, len: one.html.length })
    const q = `id:${P[1].id} OR id:${P[3].id}`
    const list = await get("/search", { query: new URLSearchParams({ q, type: "product", section_id: "recently-viewed" }) })
    check("/search?q=id:<uuid> OR id:<uuid>&section_id=recently-viewed: both products' cards", list.status === 200 && list.html.includes(String(P[1].settings.title).replace(/,/g, ",")) && list.html.includes(String(P[3].settings.title)), { status: list.status, len: list.html.length })
  }

  /* ─────────────────────────── search ─────────────────────────── */
  section("The header's new search bar: live results from Storelib's catalogue")
  {
    const term = String(P[3].settings.title).split(" ")[0]
    const q = new URLSearchParams({ q: term, "resources[type]": "product,collection,page,query", "resources[limit]": "6", "resources[limit_scope]": "each", "resources[options][prefix]": "last", section_id: "search-centered-results" })
    const out = await get("/search/suggest", { query: q })
    const list = /id="shopify-section-search-centered-results"/.test(out.html) ? out.html : ""
    check(`typing "${term}" asks /search/suggest for the results section and gets the matching product, linked to its page`, out.status === 200 && list.includes(`/products/${P[3].settings.slug}`), { status: out.status, len: out.html.length })
    check("  the search bar asks that address and that section", read("snippets/search-bar.liquid").includes('data-suggest-url="{{ routes.predictive_search_url }}"') && read("snippets/search-bar.liquid").includes('data-section="search-centered-results"'))
  }

  /* ─────────────────────────── Shopify only ─────────────────────────── */
  section("Shopify only: lists Storelib products do not have")
  {
    const pib = read("snippets/product-info-blocks.liquid")
    check("Product grouped and More colors: nothing on the live page (no list), and the editor note names no Shopify metafield", /\{%- elsif request\.design_mode -%\}\s*<p class="pib-note"[^>]*>Product grouped:/.test(pib) && !/Give the product the metafield custom\.(product_grouped|more_colors)/.test(pib) && !/Give the product the metafield/.test(read("snippets/pib-one.liquid")))
    check("Model size: the note says to add a custom field called Model size on the product", /Model size: add a custom field named Model size/.test(pib))
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
