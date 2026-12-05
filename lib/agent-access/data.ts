/**
 * ===========================================================================
 *  storelib_read_data: THIS SITE'S LIVE DATA, AND HOW A TEMPLATE READS IT
 * ===========================================================================
 * A section that shows products loops `products`. An agent that has never
 * seen this store's products, collections or menus writes placeholders, or
 * guesses a handle. So each kind is listed here as it is on this site, a
 * page at a time, beside the template lines that read it:
 *
 *   products        the published ones a visitor sees, and every field
 *   collections     with their handles
 *   menus           the store's menus as trees, by handle
 *   pages           every page and how many sections it has
 *   blog            the blog's address, categories and newest posts
 *   color_schemes   this site's schemes with their colours
 *   theme_settings  Theme settings: the groups, then one group's controls
 *                   with what each takes and its value now
 *
 * SCOPE. Every read is keyed on the connection's install and creator
 * (./tokens.ts). Nothing private is here: no orders, buyers, subscribers or
 * unpublished products, the same edge ./site-brief.ts keeps.
 *
 * Reads only. `listCollections` is called with `fresh`, so a store with no
 * collections is told so rather than given the default ones by a read.
 */
import "server-only"

import type { AgentIdentity } from "./tokens"
import type { OpResult } from "./operations"
import { fieldViews } from "./catalogue"
import { pageKeysOf, readPageRow, readTheme, schemasFor } from "./project"
import { shopProducts } from "@/lib/website-builder/shop-products"
import { listCollections } from "@/lib/physical/collections-server"
import { themeColorSchemes, defaultSchemeKey } from "@/lib/storelib-theme"
import { themeSettingsGroupsFor } from "@/lib/storelib-theme/theme-config"
import { installContextFor } from "@/lib/website-builder/agent/schemas"
import { pageTitleFromKey } from "@/lib/website-builder/site-pages"
import type { Menu, MenuLink } from "@/lib/storelib-theme/values"
import { DATA_KINDS, type DataKind } from "./data-kinds"

type Db = { from: (table: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export { DATA_KINDS, type DataKind }

const PAGE = 20
const MAX = 50

function paging(args: { offset?: unknown; limit?: unknown }) {
  const offset = typeof args.offset === "number" && args.offset > 0 ? Math.floor(args.offset) : 0
  const limit = typeof args.limit === "number" && args.limit > 0 ? Math.min(Math.floor(args.limit), MAX) : PAGE
  return { offset, limit }
}

function page<T>(all: T[], args: { offset?: unknown; limit?: unknown }) {
  const { offset, limit } = paging(args)
  const items = all.slice(offset, offset + limit)
  return { total: all.length, offset, returned: items.length, next_offset: offset + items.length < all.length ? offset + items.length : null, items }
}

const cut = (v: unknown, n = 200): string => {
  const s = typeof v === "string" ? v : ""
  return s.length > n ? `${s.slice(0, n - 3)}...` : s
}

function linkTree(links: MenuLink[] | undefined, depth = 0): unknown[] {
  return (links ?? []).slice(0, 40).map((l) => ({ title: l.title, url: l.url, ...(l.links?.length && depth < 3 ? { links: linkTree(l.links, depth + 1) } : {}) }))
}

export async function readData(db: Db, who: AgentIdentity, args: Record<string, unknown>): Promise<OpResult<Record<string, unknown>>> {
  const kind = args.kind as DataKind
  const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : ""

  switch (kind) {
    case "products": {
      const cards = await shopProducts(db, who.creatorId)
      const wanted = query ? cards.filter((c) => `${c.settings.title} ${c.settings.kind} ${c.settings.category ?? ""} ${(c.settings.tags ?? []).join(" ")}`.toLowerCase().includes(query)) : cards
      const p = page(wanted, args)
      return {
        ok: true,
        value: {
          kind,
          ...p,
          items: p.items.map((c) => {
            const s = c.settings
            return {
              id: c.id,
              title: s.title,
              price: s.price,
              ...(s.compare_price ? { compare_price: s.compare_price } : {}),
              currency: s.currency,
              kind: s.kind,
              available: s.available !== false,
              ...(s.tag ? { tag: s.tag } : {}),
              url: s.url,
              checkout_url: s.checkout_url,
              has_image: !!s.image,
              ...(s.category ? { category: s.category } : {}),
              ...(s.options?.length ? { options: s.options } : {}),
              ...(s.variants?.length ? { variants: s.variants.slice(0, 12).map((v) => ({ id: v.id, name: v.name, price: v.price, available: v.available })), ...(s.variants.length > 12 ? { more_variants: s.variants.length - 12 } : {}) } : {}),
            }
          }),
          fields: cards[0] ? Object.keys(cards[0].settings).sort() : [],
          in_a_template: [
            "Every published product: {% for block in products limit: 8 %}{{ block.settings.title }} {{ block.settings.price }}{% endfor %}. Each field above is block.settings.<field>; block.id is the product's id.",
            "Chosen in the sidebar: a product_picker setting (settings.product.title), a product_list ({% for block in settings.chosen %}), or a collection_picker ({% for block in settings.collection.products %}).",
            "Link a card with {{ block.settings.url | url }} and a buy button with {{ block.settings.checkout_url | url }}. On a product page the product is page.product.",
            "A price is printed, never computed or typed. storelib_reference topic store-binding has the rest.",
          ],
          ...(cards.length === 0 ? { note: "This store has no published products. A section that loops products draws nothing for a visitor; keep its empty state behind {% if page.in_editor %}." } : {}),
        },
      }
    }

    case "collections": {
      const all = (await listCollections(db, who.creatorId, true)).filter((c) => c.published)
      const wanted = query ? all.filter((c) => `${c.title} ${c.slug}`.toLowerCase().includes(query)) : all
      const p = page(wanted, args)
      return {
        ok: true,
        value: {
          kind,
          ...p,
          items: p.items.map((c) => ({ handle: c.slug, title: c.title, kind: c.kind, products: c.productIds.length, url: `/collections/${c.slug}`, ...(c.description ? { description: cut(c.description) } : {}), has_image: !!c.imageUrl })),
          in_a_template: [
            "One the creator picks: a collection_picker setting, then {% for block in settings.collection.products %} with the product fields, and settings.collection.title, .url, .image, .description.",
            "By handle: collections['<handle>'].products. Several: a collection_list setting. On a collection page, `collection` is the page's own.",
          ],
          ...(all.length === 0 ? { note: "This store has no published collections yet." } : {}),
        },
      }
    }

    case "menus": {
      const { settings } = await readTheme(db, who.installId, who.creatorId)
      const menus = (settings.menus && typeof settings.menus === "object" ? settings.menus : {}) as Record<string, Menu>
      return {
        ok: true,
        value: {
          kind,
          total: Object.keys(menus).length,
          items: Object.entries(menus).map(([handle, m]) => ({ handle, title: m?.title ?? handle, links: linkTree(m?.links) })),
          in_a_template: [
            "A section shows a menu through one link_list setting: { \"type\": \"link_list\", \"id\": \"menu\", \"label\": \"Menu\", \"default\": \"main-menu\" }.",
            "{% for link in settings.menu.links %}<a href=\"{{ link.url | url }}\">{{ link.title }}</a>{% for child in link.links %}...{% endfor %}{% endfor %}",
          ],
          change: "Menus belong to the store and every theme shares them. Send the whole `menus` object back with the change made: storelib_update_settings with scope \"theme\" and settings { \"menus\": { \"<handle>\": { \"title\", \"links\": [{ \"title\", \"url\", \"links\"? }] } } }.",
        },
      }
    }

    case "pages": {
      const keys = await pageKeysOf(db, who.installId)
      const p = page(keys, args)
      const rows = await Promise.all(p.items.map((k) => readPageRow(db, who.installId, k)))
      return {
        ok: true,
        value: {
          kind,
          ...p,
          items: p.items.map((key, i) => ({ key, title: pageTitleFromKey(key), url: key === "home" ? "/" : `/${key}`, sections: rows[i].sections.length })),
          next: "storelib_read_page with a key for its sections.",
        },
      }
    }

    case "blog": {
      let text: string | null = null
      try {
        const [{ blogFor }, { describeBlog }] = await Promise.all([import("@/lib/site-blog/public-read"), import("@/lib/website-builder/blog-page")])
        text = describeBlog(await blogFor(who.creatorId).catch(() => null))
      } catch {
        text = null
      }
      return {
        ok: true,
        value: {
          kind,
          blog: text ?? "This site has no blog with a published post yet. Posts are written in Website Settings, Blog.",
          in_a_template: text ? ["{% for post in blog.recent limit: 3 %}{{ post.title }} {{ post.url | url }}{% endfor %}. storelib_reference topic blog has every field."] : [],
        },
      }
    }

    case "color_schemes": {
      const { settings } = await readTheme(db, who.installId, who.creatorId)
      const schemes = themeColorSchemes(settings)
      return {
        ok: true,
        value: {
          kind,
          default: defaultSchemeKey(settings, schemes),
          total: Object.keys(schemes).length,
          items: Object.entries(schemes).map(([key, c]) => ({ key, ...(c as unknown as Record<string, unknown>) })),
          in_a_template: [
            "A section offers one with a color_scheme setting and data-scheme=\"{{ settings.color_scheme }}\" on its outermost element, then reads scheme.<colour> or the CSS variables in storelib_reference topic color-schemes.",
          ],
          change: "storelib_update_settings with scope \"theme\" and settings { \"color_schemes\": { \"<key>\": { ...colours } } } or { \"default_color_scheme\": \"<key>\" }. A section's own scheme is its color_scheme setting.",
        },
      }
    }

    case "theme_settings": {
      const [{ settings }, { schemas }] = await Promise.all([readTheme(db, who.installId, who.creatorId), schemasFor(db, who.installId)])
      const install = installContextFor(schemas)
      if (install.compat) {
        return {
          ok: true,
          value: {
            kind,
            note: "This site runs a theme imported from Shopify. Its theme settings are its own: read config/settings_schema.json and config/settings_data.json with storelib_read_file.",
          },
        }
      }
      const groups = themeSettingsGroupsFor(install.themeSchemaText)
      const wanted = typeof args.group === "string" ? args.group.trim().toLowerCase() : ""
      if (!wanted) {
        return {
          ok: true,
          value: {
            kind,
            groups: groups.map((g) => ({ group: g.id, label: g.label, settings: fieldViews(g.fields).map((f) => f.id) })),
            next: "Pass `group` for one group's controls with what each takes and its value now.",
            change: "storelib_update_settings with scope \"theme\" and the ids to change.",
          },
        }
      }
      const group = groups.find((g) => g.id.toLowerCase() === wanted || g.label.toLowerCase() === wanted)
      if (!group) return { ok: false, status: 404, error: `There is no theme settings group "${String(args.group)}". The groups are: ${groups.map((g) => g.id).join(", ")}.` }
      return {
        ok: true,
        value: {
          kind,
          group: group.id,
          label: group.label,
          settings: fieldViews(group.fields).map((f) => ({ ...f, value: settings[f.id] === undefined ? (f.default ?? null) : typeof settings[f.id] === "string" ? cut(settings[f.id], 400) : settings[f.id] })),
          change: "storelib_update_settings with scope \"theme\" and the ids to change. In a template a theme setting is theme.settings.<id>.",
        },
      }
    }

    default:
      return { ok: false, status: 400, error: `kind is one of: ${DATA_KINDS.join(", ")}.` }
  }
}
