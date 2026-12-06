/**
 * ===========================================================================
 *  A PAGE'S LINK, IN THE MENU THE SITE'S HEADER REALLY DRAWS (round 26)
 * ===========================================================================
 * add_page puts a new page in the Main menu, and remove_page takes its links
 * out. WHICH menu depends on the site:
 *
 *   a Storelib site    the theme's own `menus` setting (settings.menus), at
 *                      /<key>, as before;
 *   a Materia site     (a template start, or a redesign of one) the STORE's
 *                      menus (store_menus), which its header and footer draw
 *                      (lib/storelib-theme/compat/menus.ts compatMenus, the
 *                      same data the template import writes), at
 *                      /pages/<key>, Shopify's address for a page. Written to
 *                      settings.menus, the link would never be drawn.
 *
 * A store with no menus yet starts from what its Materia header draws today
 * (compatMenus' first menu), so adding a page never takes Home and Shop away.
 * Pure helpers; the tools do the reads and writes (./tools-impl.ts).
 */
import { compatMenus } from "@/lib/storelib-theme/compat/menus"
import { pagePath } from "@/lib/website-builder/site-pages"
import type { StoreMenu } from "./ports"

export type Menus = Record<string, StoreMenu>
type Link = StoreMenu["links"][number]

/** Where a page of a Materia site is: Shopify's /pages/<handle>. */
export const materiaPagePath = (key: string): string => `/pages/${key}`

/** Every address a page of this key may be linked by, on either kind of site. */
export function pageAddresses(key: string): string[] {
  return [materiaPagePath(key), pagePath(key)]
}

const norm = (url: string) => url.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase() || "/"

/** The menus with a link to `url` in `handle` (made when missing), unless one is there already. */
export function withPageLink(menus: Menus, handle: string, title: string, url: string): Menus {
  const menu = menus[handle] ?? { title: handle === "main-menu" ? "Main menu" : handle, links: [] }
  const has = (links: Link[]): boolean => links.some((l) => norm(l.url) === norm(url) || has(l.links ?? []))
  if (has(menu.links)) return menus
  return { ...menus, [handle]: { ...menu, links: [...menu.links, { title, url }] } }
}

/** The menus with every link to any of `urls` taken out, in every menu and at every depth, and how many went. */
export function withoutPageLinks(menus: Menus, urls: readonly string[]): { menus: Menus; removed: number } {
  const gone = new Set(urls.map(norm))
  let removed = 0
  const prune = (links: Link[]): Link[] =>
    links.flatMap((l) => {
      if (gone.has(norm(l.url))) {
        removed++
        return []
      }
      return [{ ...l, ...(l.links ? { links: prune(l.links) } : {}) }]
    })
  const out: Menus = {}
  for (const [handle, m] of Object.entries(menus)) out[handle] = { ...m, links: prune(m.links) }
  return { menus: out, removed }
}

/** A Materia site's menus to start from: the store's own, or, with none yet, what its header draws today. */
export function materiaMenusToStart(stored: Menus | null, pageKeys: readonly string[]): Menus {
  if (stored && Object.keys(stored).length) return stored
  return compatMenus(null, pageKeys) as unknown as Menus
}

/* ── round 83: the menus as the agent reads and writes them ───────────── */

const linkWords = (links: Link[], depth = 0): string =>
  links
    .slice(0, 14)
    .map((l) => `${l.title} → ${l.url}${l.links?.length && depth < 2 ? ` (${linkWords(l.links, depth + 1)})` : ""}`)
    .join(", ")

/** The menus as text for the brief: each menu by its handle, with every link and where it goes. */
export function menusText(menus: Menus | null | undefined): string {
  const list = Object.entries(menus ?? {}).filter(([, m]) => m && Array.isArray(m.links))
  if (!list.length) return ""
  return `MENUS (data the header and footer draw; a link_list setting names one by its handle; change one with set_menu { "handle", "links": [{ "title", "url", "links"? }] }, or "add" / "remove" for single links)\n${list
    .slice(0, 8)
    .map(([handle, m]) => `- ${handle}: ${linkWords(m.links) || "(empty)"}`)
    .join("\n")}`
}

const MAX_MENU_LINKS = 60

/**
 * A menu's links as a model sent them, read into the stored shape, with what is wrong with each. `broken`
 * answers the address a link goes to when the site does not have it (./validate.ts brokenRoute), else null.
 */
export function readMenuLinks(raw: unknown, broken: (url: string) => string | null, where: string): { links: Link[]; problems: string[] } {
  const problems: string[] = []
  let count = 0
  const read = (list: unknown, at: string, depth: number): Link[] => {
    if (!Array.isArray(list)) {
      problems.push(`${at}: a list of links, each { "title": "Shop", "url": "/products" }.`)
      return []
    }
    const out: Link[] = []
    for (const [i, l] of list.entries()) {
      if (++count > MAX_MENU_LINKS) break
      const o = l && typeof l === "object" ? (l as Record<string, unknown>) : null
      const title = typeof o?.title === "string" ? o.title.replace(/\s+/g, " ").trim().slice(0, 80) : ""
      const url = typeof o?.url === "string" ? o.url.trim().slice(0, 300) : ""
      if (!title || !url) {
        problems.push(`${at} #${i + 1}: needs a title and a url.`)
        continue
      }
      if (!/^(\/(?!\/)|https:\/\/|mailto:|tel:|#)/i.test(url)) {
        problems.push(`${at} "${title}": "${url}" is not an address a menu can hold. Use a path on this site (/, a page, a product or collection address), a full https address, mailto: or tel:.`)
        continue
      }
      const gone = broken(url)
      if (gone) {
        problems.push(`${at} "${title}": ${gone} is not an address this site has.`)
        continue
      }
      const sub = o?.links !== undefined && depth < 2 ? read(o.links, `${at} › ${title}`, depth + 1) : []
      out.push({ title, url, ...(sub.length ? { links: sub } : {}) })
    }
    return out
  }
  return { links: read(raw, where, 0), problems }
}

/** Every link in the menus that goes to an address the site does not have: "main-menu › Programs → /collections/programs". */
export function brokenMenuLinks(menus: Menus | null | undefined, broken: (url: string) => string | null): string[] {
  const out: string[] = []
  const walk = (links: Link[], at: string) => {
    for (const l of links ?? []) {
      if (typeof l?.url === "string" && broken(l.url)) out.push(`${at} › ${l.title} → ${l.url}`)
      if (l?.links?.length) walk(l.links, `${at} › ${l.title}`)
    }
  }
  for (const [handle, m] of Object.entries(menus ?? {})) walk(m?.links ?? [], handle)
  return out
}
