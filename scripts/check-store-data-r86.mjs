/**
 * ===========================================================================
 *  ROUND 86: EVERY TEMPLATE WITH A REAL STORE'S DATA, READ AS MARKUP
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-store-data-r86.mjs
 *     TEMPLATES=merch,clothing   only these (all of template-preview-versions.json by default)
 *     SHAPES=none,one            only these store shapes
 *
 * Each template is drawn by the compat engine's own answer(), as the live
 * route answers it, for stores shaped as real ones are rather than as the
 * sample shop: no products, one product, two hundred with long titles, none
 * with a picture, all sold out, prices in yen and in euros with a comma, a
 * product with 3 options and 120 variants. On the home page, the catalogue,
 * a product page, search and the cart it reads the markup for what a
 * visitor would see broken: NaN, Infinity, "undefined" or "[object Object]"
 * printed, Liquid errors, a price of nothing, a link to /products/ with no
 * handle, an image with no address, and a page that did not answer 200.
 */
import { readFileSync } from "node:fs"
import { importTemplate } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"

const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

const clone = (x) => JSON.parse(JSON.stringify(x))
/* A store's products, from the sample shop's first one, shaped as `shape` says. */
export function shaped(built, shape) {
  const site = built.site
  const base = site.products[0]
  const make = (i, extra = {}) => {
    const p = clone(base)
    p.id = `00000000-0000-4000-8000-${String(900000 + i).padStart(12, "0")}`
    p.settings.slug = `p-${i}`
    p.settings.url = `/products/p-${i}`
    p.settings.checkout_url = `/checkout/p-${i}`
    Object.assign(p.settings, extra)
    return p
  }
  let products = site.products
  if (shape === "none") products = []
  if (shape === "one") products = [site.products[0]]
  if (shape === "many") products = Array.from({ length: 200 }, (_, i) => make(i, { title: `Product number ${i} with a very long name that keeps going past the end of any card Supercalifragilisticexpialidociousextra` }))
  if (shape === "noimage") products = site.products.map((p) => { const q = clone(p); q.settings.image = ""; q.settings.images = []; q.settings.variants = (q.settings.variants ?? []).map((v) => ({ ...v, image: "" })); return q })
  if (shape === "soldout") products = site.products.map((p) => { const q = clone(p); q.settings.available = false; q.settings.variants = (q.settings.variants ?? []).map((v) => ({ ...v, available: false })); return q })
  if (shape === "yen") { products = site.products.map((p) => { const q = clone(p); q.settings.price = "¥4800"; q.settings.compare_price = ""; q.settings.currency = "JPY"; q.settings.variants = (q.settings.variants ?? []).map((v) => ({ ...v, price: "¥4800", compare_price: "" })); return q }); site.shop = { ...site.shop, currency: "JPY", moneyFormat: "¥{{amount_no_decimals}}" } }
  if (shape === "euro") { products = site.products.map((p) => { const q = clone(p); q.settings.price = "€1,234.50"; q.settings.compare_price = "€1,500.00"; q.settings.currency = "EUR"; q.settings.variants = (q.settings.variants ?? []).map((v) => ({ ...v, price: "€1,234.50", compare_price: "€1,500.00" })); return q }); site.shop = { ...site.shop, currency: "EUR", moneyFormat: "{{amount_with_comma_separator}} €" } }
  if (shape === "variants") {
    const p = clone(site.products[0])
    const a = ["XS", "S", "M", "L", "XL", "XXL"], b = ["Black", "White", "Sand", "Olive", "Navy"], c = ["Cotton", "Wool", "Linen", "Silk"]
    p.settings.options = [{ name: "Size", values: a }, { name: "Colour", values: b }, { name: "Cloth", values: c }]
    p.settings.variants = a.flatMap((x, i) => b.flatMap((y, j) => c.map((z, k) => ({ id: `00000000-0000-4000-8000-7${String(i)}${String(j)}${String(k)}00000000`, name: `${x} / ${y} / ${z}`, options: [x, y, z], price: `$${40 + k}.00`, compare_price: "", available: (i + j + k) % 3 !== 0, image: "" }))))
    products = [p, ...site.products.slice(1)]
  }
  site.products = products
  site.collections = (site.collections ?? []).map((c) => ({ ...c, products: shape === "none" ? [] : products.slice(0, Math.max(1, Math.min(products.length, c.products.length || 3))), products_count: shape === "none" ? 0 : Math.min(products.length, c.products.length || 3) }))
  if (shape === "many") site.collections = [{ id: "all-200", title: "All", handle: "everything", description: "", image: "", url: "/collections/everything", products, products_count: products.length }, ...site.collections]
}

const SHAPES = (process.env.SHAPES ?? "none,one,many,noimage,soldout,yen,euro,variants").split(",")
const CHECKS = [
  ["NaN", (t) => /(?<![A-Za-z])NaN(?![A-Za-z])/.test(t)],
  ["Infinity", (t) => /(?<![A-Za-z])-?Infinity(?![A-Za-z])/.test(t)],
  ["undefined", (t) => /(?<![A-Za-z_$.])undefined(?![A-Za-z_])/.test(t)],
  ["[object Object]", (t) => t.includes("[object Object]")],
  ["Liquid error", (t) => /Liquid (?:syntax )?error/i.test(t)],
]
/* What a visitor reads: the body without scripts, styles, templates, comments or tags. */
const visible = (html) => (html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ")
const around = (text, re) => { const m = re.exec(text); return m ? text.slice(Math.max(0, m.index - 70), m.index + 70) : "" }

const findings = []
const MAIN = process.argv[1]?.endsWith("check-store-data-r86.mjs")
for (const t of MAIN ? TEMPLATES : []) {
  const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
  for (const shape of SHAPES) {
    const built = auditSite(imported, t.template, false, { own: false })
    shaped(built, shape)
    const site = built.site
    const first = site.products[0]
    const paths = ["/", "/collections/all", "/search?q=product", "/cart"]
    if (first) paths.push(String(first.settings.url))
    if (shape === "many") paths.push("/collections/everything", "/collections/everything?page=5")
    const cart = first ? [{ k: first.id, p: first.id, v: first.settings.variants?.[1]?.id ?? null, q: 3 }] : []
    for (const path of paths) {
      const url = new URL(path, "http://x")
      let out
      try { out = await answer(site, { method: "GET", path: url.pathname, query: url.searchParams, body: null, cart: path === "/cart" ? cart : [] }) } catch (e) { findings.push([t.slug, shape, path, "threw", String(e).slice(0, 160)]); continue }
      if (out.status !== 200) findings.push([t.slug, shape, path, `status ${out.status}`, ""])
      const html = String(out.body)
      const text = visible(html)
      for (const [kind, test] of CHECKS) if (test(text)) findings.push([t.slug, shape, path, kind, around(text, new RegExp(kind.replace(/[[\]]/g, "\\$&")))])
      for (const m of html.matchAll(/href="(\/products\/?)(?:[?#"])/g)) findings.push([t.slug, shape, path, "link with no product", m[0]])
      for (const m of html.matchAll(/<img\b[^>]*\bsrc=""[^>]*>/g)) findings.push([t.slug, shape, path, "img with no src", m[0].slice(0, 140)])
      for (const m of html.replace(/<span class="facets-price__currency"[^>]*>[^<]*</g, "").matchAll(/>\s*(?:\$|€|¥)\s*</g)) findings.push([t.slug, shape, path, "currency sign with no amount", m[0]])
    }
  }
  console.error(`${t.slug} done`)
}
const seen = new Map()
for (const f of findings) {
  const key = `${f[1]} | ${f[2].replace(/p-\d+|\/products\/[^?]+/, "/products/x")} | ${f[3]} | ${String(f[4]).slice(0, 90)}`
  const e = seen.get(key) ?? { n: 0, templates: new Set() }
  e.n++; e.templates.add(f[0]); seen.set(key, e)
}
if (MAIN) for (const [k, e] of [...seen].sort((a, b) => b[1].templates.size - a[1].templates.size)) console.log(`${e.templates.size} templates  ${k}  [${[...e.templates].slice(0, 6).join(",")}]`)
if (MAIN) console.log(`\n${findings.length} findings`)
