/**
 * Round 70: the header's five mega menu blocks put on a template's header, for
 * tests/mega-menu-r70.test.ts and scripts/check-mega-menu-r70.ts. The template's
 * own files stay as they are: the blocks and the menu links they open from are
 * added to the imported copy only.
 */
import { importTemplate, type ImportedTemplate } from "./site"
import { SAMPLE_SHOPS } from "./shops"

export const MEGA_LINKS = ["Shop", "Collections", "Journal", "Lookbook", "About us"] as const

/** The five blocks, one per top-level link, each with what it needs to draw. */
export function megaBlocks(picture: string, scheme: string, second = picture): Record<string, { type: string; settings: Record<string, unknown> }> {
  return {
    "mm-products": { type: "mega_products", settings: { text: "Shop", collection: "new-in", limit: 4, columns: 4, heading: "New this month", view_all_label: "View all", show_links: true } },
    "mm-collections": { type: "mega_collections", settings: { text: "Collections", collection_list: ["gifts", "new-in", "best-sellers"], columns: 3, heading: "Shop by collection", show_count: true, show_links: false } },
    "mm-blog": { type: "mega_blog", settings: { text: "Journal", limit: 3, columns: 3, show_excerpt: true, own_scheme: true, color_scheme: scheme } },
    "mm-banner": { type: "mega_banner", settings: { text: "Lookbook", image_1: picture, heading_1: "The spring edit", subheading_1: "New season", button_1: "Shop now", link_1: "/collections/new-in", image_2: second, heading_2: "Best sellers", button_2: "See them", link_2: "/collections/best-sellers", text_position: "below", image_ratio: "portrait", columns: 2, show_links: true } },
    "mm-html": { type: "mega_html", settings: { text: "About us", heading: "Visit the studio", custom_html: '<p>Open <strong>Tuesday to Saturday</strong>, 10 to 6.</p><p><a href="/pages/contact">Find us</a></p><script>window.__mmPwned = 1</script><img src="x" onerror="window.__mmPwned = 2">', show_links: false } },
  }
}

/** The main menu: the template's links, then one link per mega menu (Shop and Lookbook with their own sub links). */
export function megaMenu(): { title: string; url: string; links?: { title: string; url: string }[] }[] {
  const subs = (n: string) => [1, 2, 3].map((i) => ({ title: `${n} ${i}`, url: `/collections/${i === 1 ? "gifts" : i === 2 ? "new-in" : "best-sellers"}` }))
  return [
    { title: "Home", url: "/" },
    { title: "Shop", url: "/collections/all", links: subs("Shop") },
    { title: "Collections", url: "/collections" },
    { title: "Journal", url: "/blogs/news" },
    { title: "Lookbook", url: "/collections/new-in", links: subs("Edit") },
    { title: "About us", url: "/pages/about" },
  ]
}

/** The template imported with the five blocks on its header (and its main menu set to main-menu), as a creator would add them in the builder. */
export async function importWithMegaMenus(template: string): Promise<ImportedTemplate> {
  /* Two of the sample shop's own product photographs (scripts/theme-templates/products/<template>/, served at /__product/), for the Banner block. */
  const shop = SAMPLE_SHOPS[template]
  const shots = (shop?.products ?? []).map((p) => p.images?.[0] ?? p.image).filter(Boolean) as string[]
  const picture = shots.length ? `/__product/${shots[0]}` : ""
  const second = shots.length > 1 ? `/__product/${shots[shots.length - 1]}` : picture
  return importTemplate(`materia/${template}`, (files) => {
    const raw = files.get("sections/header-group.json")?.toString("utf8")
    if (!raw) throw new Error(`${template}: no header group`)
    const group = JSON.parse(raw.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, "")) as { sections: Record<string, { type: string; blocks?: Record<string, unknown>; block_order?: string[]; settings?: Record<string, unknown> }> }
    const header = Object.values(group.sections).find((s) => s.type === "header")
    if (!header) throw new Error(`${template}: no header section`)
    /* The template's last colour scheme, for the Blog posts block's own. */
    let scheme = "default"
    try { const s = JSON.parse(files.get("config/settings_data.json")?.toString("utf8") ?? "{}"); const ids = Object.keys(s.current?.color_schemes ?? {}); scheme = ids[ids.length - 1] ?? scheme } catch { /* the default scheme */ }
    const blocks = megaBlocks(picture, scheme, second)
    header.blocks = { ...(header.blocks ?? {}), ...blocks }
    header.block_order = [...(header.block_order ?? []), ...Object.keys(blocks)]
    header.settings = { ...(header.settings ?? {}), mega_menu: "main-menu" }
    files.set("sections/header-group.json", Buffer.from(JSON.stringify(group)))
  })
}
