/**
 * Sites for scripts/check-product-r72.mjs: a Materia template drawn by the
 * compat engine's answer() from this checkout, on a local port, live or as
 * the builder's canvas draws it (request.design_mode, with the canvas
 * bridge the builder puts in every canvas page, lib/storelib-theme/compat/canvas-bridge.ts).
 */
import { join } from "node:path"
import { importTemplate, siteFor, serve } from "./theme-templates/site"
import { SAMPLE_SHOPS } from "./theme-templates/shops"
import { CANVAS_BRIDGE, CANVAS_HEAD } from "../lib/storelib-theme/compat/canvas-bridge"
import { answer } from "../lib/storelib-theme/compat/site"

export async function startSite(id: string, opts: { canvas?: boolean } = {}) {
  const imported = await importTemplate(`materia/${id}`)
  const products = (SAMPLE_SHOPS[id] ?? SAMPLE_SHOPS.default).products
  const built = siteFor(imported, { name: "Shop", products })
  if (opts.canvas) (built.site as { designMode?: boolean }).designMode = true
  const post = opts.canvas
    ? (html: string) => html.replace(/<head([^>]*)>/i, `<head$1>${CANVAS_HEAD}`).replace(/<\/body>/i, `<script>window.__slInspect=false;${CANVAS_BRIDGE}</script></body>`)
    : undefined
  const served = await serve(built, join("scripts", "theme-templates", "products", id), { post })
  const slugs = built.site.products.map((p) => (p as unknown as { settings: { slug: string; options: unknown[] } }).settings)
  /* The store's own answer to an add (the cart drawer's sections included), as answer() gives it for a cart that starts empty. */
  const add = async (body: unknown) => {
    const out = await answer(built.site, { method: "POST", path: "/cart/add.js", query: new URLSearchParams(), body, cart: [], ajax: true } as never)
    return { status: out.status, type: out.type, body: typeof out.body === "string" ? out.body : JSON.stringify(out.body) }
  }
  return { add, base: served.base, close: () => served.server.close(), missing: served.missing, products: slugs, sections: built.site.pages }
}
