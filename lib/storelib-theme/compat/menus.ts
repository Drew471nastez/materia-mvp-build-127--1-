/**
 * ===========================================================================
 *  THE MENUS AN IMPORTED THEME READS
 * ===========================================================================
 * A Shopify theme asks for its menus by Shopify's handles: `main-menu` for
 * the header, `footer` for the footer. The store's own menus are used under
 * those names (the first one standing in where a name is missing), and a
 * store with none gets a first menu from the pages the site has, so a
 * theme's navigation is never drawn empty.
 *
 * One rule for the live site (lib/website-builder/compat-site.ts) and the
 * builder's canvas: a header that showed its links on the website and none
 * in the builder was the canvas reading the store's menus without this.
 */
import type { MenuLinkLike } from "./objects"

export type CompatMenus = Record<string, { title?: string; links: MenuLinkLike[] }>

/*
  A LINK TO A PAGE THIS WEBSITE DOES NOT HAVE (round 86, scripts/check-switch-menus-r86.mjs).
  Menus are the store's, one set for every website, written by the first template a store adds;
  a template added later keeps them. Merch's footer links /pages/shipping, Clothing's header
  /pages/lookbook, and a Coach website has neither: the link drew the theme's plain page, a
  heading made from the address over nothing (25 such links in 12 pairs of 4 templates).
  `onlyPagesItHas` leaves out a /pages/<handle> link whose page the website lacks, as Shopify
  takes a deleted page out of its menus. The wishlist and the reviews page Storelib draws itself
  (site.ts), so those stay. Nothing stored changes: the link is back once the page exists.
*/
const DRAWN_WITHOUT_A_PAGE = new Set(["wishlist", "reviews"])
function withPagesItHas(links: MenuLinkLike[], pages: ReadonlySet<string>): MenuLinkLike[] {
  const out: MenuLinkLike[] = []
  for (const l of links) {
    const handle = typeof l.url === "string" ? l.url.match(/^\/pages\/([a-z0-9-]+)\/?(?:[?#].*)?$/)?.[1] : undefined
    if (handle && !pages.has(handle) && !DRAWN_WITHOUT_A_PAGE.has(handle)) continue
    out.push(Array.isArray(l.links) ? { ...l, links: withPagesItHas(l.links, pages) } : l)
  }
  return out
}

export function compatMenus(stored: CompatMenus | null | undefined, pages: readonly string[], opts: { onlyPagesItHas?: boolean } = {}): CompatMenus {
  const has = new Set(pages)
  const kept = stored && opts.onlyPagesItHas && pages.length ? Object.fromEntries(Object.entries(stored).map(([k, m]) => [k, m && Array.isArray(m.links) ? { ...m, links: withPagesItHas(m.links, has) } : m])) : stored
  const own = kept ? Object.fromEntries(Object.entries(kept).filter(([, m]) => m && Array.isArray(m.links) && m.links.length > 0)) : {}
  if (Object.keys(own).length) {
    const out: CompatMenus = { ...own }
    const first = Object.values(own)[0]
    if (!out["main-menu"] && first) out["main-menu"] = first
    if (!out.footer && first) out.footer = first
    return out
  }
  const links: MenuLinkLike[] = [{ title: "Home", url: "/" }, { title: "Shop", url: "/collections/all" }]
  if (pages.includes("contact")) links.push({ title: "Contact", url: "/pages/contact" })
  return { "main-menu": { title: "Main menu", links }, footer: { title: "Footer", links: [{ title: "Search", url: "/search" }] } }
}
