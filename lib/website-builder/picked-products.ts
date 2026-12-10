/**
 * ===========================================================================
 *  THE PRODUCTS A PAGE NAMES (round 86)
 * ===========================================================================
 * A featured product, a product list, a gift wrap in the theme settings: a
 * section names products by id (`product_list`), by address
 * (`/products/<slug>`, the builder's product picker) or by handle (an
 * imported theme's `product` setting). The catalogue they are resolved
 * against is the shop's newest MAX_CATALOG_PRODUCTS, so these say which
 * named products it does not hold, and lib/website-builder/shop-products.ts
 * pickedCards reads exactly those.
 *
 * Read from the values alone, without the schemas: every id-shaped value
 * anywhere (a collection's id read as a product's matches nothing, and the
 * read is this creator's published products only), every product address,
 * and a handle-shaped value under a key that says product.
 */
import { MAX_PICKED_PRODUCTS, PRODUCT_UUID, type ProductRefs } from "@/lib/website-builder/shop-products"

const ADDRESS = /^(?:shopify:\/\/products\/|(?:https?:\/\/[^/]+)?\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?products\/)([\w.%-]{1,200})\/?(?:[?#].*)?$/i
const HANDLE = /^[a-z0-9][a-z0-9._-]{0,199}$/i

export function productRefsOf(...values: unknown[]): ProductRefs {
  const ids = new Set<string>()
  const slugs = new Set<string>()
  const full = () => ids.size >= MAX_PICKED_PRODUCTS && slugs.size >= MAX_PICKED_PRODUCTS
  const take = (v: string, productKey: boolean) => {
    const s = v.trim()
    if (PRODUCT_UUID.test(s)) {
      if (ids.size < MAX_PICKED_PRODUCTS) ids.add(s.toLowerCase())
      return
    }
    const address = s.match(ADDRESS)
    if (address) {
      let slug = address[1]
      try { slug = decodeURIComponent(slug) } catch { /* kept */ }
      if (slugs.size < MAX_PICKED_PRODUCTS) slugs.add(slug)
      return
    }
    if (productKey && s !== "@current" && HANDLE.test(s) && slugs.size < MAX_PICKED_PRODUCTS) slugs.add(s)
  }
  const walk = (value: unknown, productKey: boolean, depth: number) => {
    if (depth > 8 || full()) return
    if (typeof value === "string") take(value, productKey)
    else if (Array.isArray(value)) for (const v of value) walk(v, productKey, depth + 1)
    else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, /product/i.test(k), depth + 1)
    }
  }
  for (const v of values) walk(v, false, 0)
  return { ids: [...ids], slugs: [...slugs] }
}

type Card = { id: string; settings: Record<string, unknown> }

/** The refs no card in `cards` answers to (by id, slug or address). */
export function refsMissingFrom(refs: ProductRefs, cards: readonly Card[]): ProductRefs {
  const ids = new Set(cards.map((c) => c.id.toLowerCase()))
  const slugs = new Set<string>()
  for (const c of cards) {
    if (typeof c.settings.slug === "string") slugs.add(c.settings.slug)
    const url = typeof c.settings.url === "string" ? c.settings.url.match(ADDRESS) : null
    if (url) slugs.add(url[1])
  }
  return { ids: refs.ids.filter((x) => !ids.has(x)), slugs: refs.slugs.filter((x) => !slugs.has(x)) }
}

/** `cards` with `more` after them, none twice. */
export function withPickedCards<T extends Card>(cards: T[], more: readonly T[]): T[] {
  if (more.length === 0) return cards
  const have = new Set(cards.map((c) => c.id))
  const added = more.filter((c) => !have.has(c.id))
  return added.length ? [...cards, ...added] : cards
}

/** For a cache key: the refs, sorted, as one short string. */
export function refsKey(refs: ProductRefs): string {
  return `${[...refs.ids].sort().join(",")}|${[...refs.slugs].sort().join(",")}`
}
