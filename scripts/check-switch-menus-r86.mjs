/**
 * ===========================================================================
 *  ROUND 86: A STORE'S MENUS AFTER IT CHANGES TEMPLATE
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-switch-menus-r86.mjs
 *     TEMPLATES=merch,coach   only these (all of template-preview-versions.json by default)
 *     BEFORE=1                as the live site drew them before round 86 (every link kept)
 *
 * Menus are the store's, one set for every website: the first template a
 * store adds writes its own (Shipping, Lookbook, Licence ...) and a template
 * added later never replaces them. For every pair, template A's menus are
 * drawn on template B's website through the compat engine's own answer(),
 * and each link to /pages/<handle> is followed. A link counts as dead when
 * B has no such page: what answers is the theme's plain page template, a
 * heading made from the address over nothing. It also reads whether the
 * dead link is still printed in B's header or footer.
 */
import { readFileSync } from "node:fs"
import { importTemplate, siteFor } from "./theme-templates/site.ts"
import { SAMPLE_SHOPS } from "./theme-templates/shops.ts"
import { CODE_TEMPLATES } from "../lib/themes/marketplace-shared.ts"
import { templateMenus } from "../lib/themes/template-packages.ts"
import { compatMenus } from "../lib/storelib-theme/compat/menus.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"

const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

const linksOf = (menus) => {
  const out = []
  const walk = (list) => { for (const l of list ?? []) { if (typeof l.url === "string") out.push(l); walk(l.links) } }
  for (const m of Object.values(menus ?? {})) walk(m.links)
  return out
}

const built = new Map()
for (const t of TEMPLATES) {
  const imported = await importTemplate(`materia/${t.template}`)
  const shop = SAMPLE_SHOPS[t.template] ?? { name: "Shop", products: [] }
  built.set(t.template, siteFor(imported, shop))
}

let pairs = 0, dead = 0, printed = 0
const examples = []
for (const [a] of built) {
  const menusA = templateMenus(`materia/${a}`)
  if (!menusA) continue
  for (const [b, B] of built) {
    if (a === b) continue
    pairs++
    const site = { ...B.site, menus: compatMenus(menusA, Object.keys(B.site.pages), { onlyPagesItHas: process.env.BEFORE !== "1" }) }
    const home = await answer(site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
    const homeHtml = String(home.body)
    for (const l of linksOf(site.menus)) {
      const m = l.url.match(/^\/pages\/([a-z0-9-]+)$/)
      if (!m || site.pages[m[1]] || m[1] === "wishlist" || m[1] === "reviews") continue
      dead++
      const shown = homeHtml.includes(`href="${l.url}"`)
      if (shown) printed++
      if (examples.length < 6) {
        const r = await answer(site, { method: "GET", path: l.url, query: new URLSearchParams(), body: null, cart: [] })
        const html = String(r.body)
        const main = (html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
        examples.push({ from: a, on: b, link: `${l.title} ${l.url}`, inHomeMarkup: shown, status: r.status, mainText: main.slice(0, 80) })
      }
    }
  }
}
console.log(JSON.stringify({ templates: built.size, pairs, deadLinks: dead, deadLinksPrinted: printed, examples }, null, 1))
