/**
 * The site for scripts/check-storelib-wiring-r73.mjs: Clothing with the
 * fixture catalogue (scripts/theme-templates/fixtures.ts), its home page
 * holding the round 72 sections that add to the cart with a script
 * (Bundle builder, Custom content's Product and Bundle, Instagram shop),
 * drawn by the compat engine's answer() from this checkout, with Storelib's
 * analytics tracker in the page as the live route puts it there.
 */
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { answer } from "../lib/storelib-theme/compat/site"
import { compatTrackScript } from "../lib/storelib-theme/compat/track-script"

export const CREATOR = "aaaaaaaa-0000-4000-8000-0000000000c1"

export async function startSite() {
  const imported = await importTemplate("materia/clothing")
  const built = auditSite(imported, "clothing", false)
  const site = built.site
  site.creatorId = CREATOR
  const P = site.products
  const theme = built.theme
  const preset = (type: string) => {
    const schema = theme.schemaOf("sections", theme.typeOf(type)) as { presets?: { settings?: Record<string, unknown>; blocks?: { type: string; settings?: Record<string, unknown> }[] }[] }
    const p = schema.presets?.[0] ?? {}
    return { settings: { ...(p.settings ?? {}) }, blocks: (p.blocks ?? []).map((b, j) => ({ id: `b${j}`, type: b.type, settings: { ...(b.settings ?? {}) } })) }
  }
  const bb = preset("bundle-builder")
  bb.blocks = [0, 1, 2].map((i) => ({ id: `item${i}`, type: "product", settings: { product: P[i].id } }))
  bb.settings.show_variants = true
  const cc = preset("custom-content")
  const own = (t: string) => cc.blocks.find((b) => b.type === t)?.settings ?? {}
  cc.blocks = [
    { id: "prod", type: "product", settings: { ...own("product"), product: P[3].id } },
    { id: "set", type: "bundle", settings: { ...own("bundle"), product_1: P[1].id, product_2: P[2].id, product_3: P[4].id } },
  ]
  const chrome = (site.pages.home as unknown as { group?: string }[]).filter((s) => s.group)
  site.pages.home = [
    ...chrome.filter((s) => s.group === "header"),
    { id: "bundle", type: theme.typeOf("bundle-builder"), ...bb },
    { id: "cc", type: theme.typeOf("custom-content"), ...cc },
    ...chrome.filter((s) => s.group !== "header"),
  ] as never
  const tracker = compatTrackScript({ creatorId: CREATOR, mainDomain: "storelib.com" })
  const post = (html: string) => html.replace(/<\/body>/i, `${tracker}</body>`)
  const served = await serve(built, join("scripts", "theme-templates", "products", "clothing"), { post })
  /* The store's own answer to an add, for a cart that starts empty. */
  const add = async (body: unknown) => {
    const out = await answer(site, { method: "POST", path: "/cart/add.js", query: new URLSearchParams(), body: body as never, cart: [], ajax: true })
    return { status: out.status, type: out.type, body: typeof out.body === "string" ? out.body : JSON.stringify(out.body) }
  }
  const variants = P.map((p) => ((p.settings.variants as { id: string; price: string }[] | undefined) ?? []).map((v) => v.id))
  return { add, base: served.base, close: () => served.server.close(), missing: served.missing, variants }
}
