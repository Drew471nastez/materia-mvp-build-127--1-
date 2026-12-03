/**
 * ===========================================================================
 *  A COLLECTION'S FIRST CARDS LOAD WITH THE PAGE (round 81)
 * ===========================================================================
 * Materia's product card (snippets/product-item.liquid) loads the pictures
 * of a collection's first four cards with the page: eager, and shown the
 * moment they arrive instead of held at opacity 0.01 until global.js runs
 * (`lazy_load: pi_first_row`, snippets/responsive-image.liquid). Only some of
 * the card's ways of drawing its picture passed that on. The usual one (a
 * card with its second picture on hover) did not, so on every Materia
 * template a collection page opened with its first cards lazy, sized
 * "auto", held invisible behind a skeleton, and never chosen for the
 * picture preload (./lcp-hint.ts skips a lazy picture). Measured on a
 * throttled phone (scripts/check-live-cold-r81.mjs): the first card was
 * asked for some 450ms after the first paint and the largest paint came
 * about 2s after it.
 *
 * A website keeps the theme files it was installed with, so the main
 * collection grid (and the search results grid, the same cards) of a page
 * an installed Materia draws gets what the card meant: its first FIRST_CARDS
 * card pictures eager, without the "auto" in their sizes (an eager picture
 * reads the list after it, as the theme writes it for one), without the
 * opacity hold, and the first one asked for at high priority. The theme's
 * own card now passes it on too, so a newer install is sent as it is. A
 * picture already eager, a hover picture, a page of another theme: as they
 * were.
 */
import { attr, readTag } from "./first-load"

/** The cards on a phone's or a desktop's first screen: the theme's own count (product-item.liquid, indexFor <= 4). */
export const FIRST_CARDS = 4
/** How far into the grid section the first cards are looked for. */
const LOOK_CHARS = 200_000

/*
  The grid of Materia's main collection section (sections/main-collection-product.liquid)
  or of its search results (main-search.liquid): the page's one id="product-grid". The
  section's own id is the template's name for it ("products", "main"), not its type.
*/
const GRID_SECTION = /<div\b[^>]*\sid="product-grid"[^>]*>/i

const hasClass = (raw: string, name: string) => new RegExp(`(?:^|\\s)${name}(?:\\s|$)`).test(attr(raw, "class") ?? "")
const withoutClass = (raw: string, name: string) => raw.replace(/(\sclass\s*=\s*")([^"]*)(")/i, (_m, a: string, v: string, b: string) => a + v.split(/\s+/).filter((c) => c && c !== name).join(" ") + b)

/** A Materia collection page with its first card pictures loading with the page; unchanged when there are none to change. */
export function withEagerFirstCards(html: string): { html: string; cards: number } {
  const grid = GRID_SECTION.exec(html)
  if (!grid) return { html, cards: 0 }
  const from = grid.index + grid[0].length
  const next = html.slice(from, from + LOOK_CHARS).search(/<(?:div|section)\b[^>]*\bid="shopify-section-/i)
  const to = next < 0 ? Math.min(html.length, from + LOOK_CHARS) : from + next
  const re = /<img\b/gi
  re.lastIndex = from
  let out = ""
  let last = 0
  let seen = 0
  let changed = 0
  let m: RegExpExecArray | null
  while (seen < FIRST_CARDS && (m = re.exec(html)) && m.index < to) {
    const tag = readTag(html, m.index)
    if (!tag) continue
    /* A card's own picture (Materia's "product-image first-image"), never its hover picture. */
    if (!hasClass(tag.raw, "first-image") || !hasClass(tag.raw, "product-image") || hasClass(tag.raw, "secondary-image")) continue
    seen++
    if ((attr(tag.raw, "loading") ?? "").toLowerCase() !== "lazy") continue
    let raw = tag.raw.replace(/(\sloading\s*=\s*)"lazy"/i, '$1"eager"')
    raw = raw.replace(/(\ssizes\s*=\s*")\s*auto\s*,\s*/i, "$1")
    raw = withoutClass(raw, "bls-loading-image")
    if (seen === 1) {
      const p = attr(raw, "fetchpriority")
      if (p === null) raw = raw.replace(/^<img\b/i, '<img fetchpriority="high"')
      else if (p.toLowerCase() === "auto") raw = raw.replace(/(\sfetchpriority\s*=\s*)"auto"/i, '$1"high"')
    }
    /* Held with it: the zoom wrapper Materia puts around a card picture carries the same class. */
    const wrapAt = html.lastIndexOf("<motion-element", tag.start)
    if (wrapAt >= Math.max(last, from) && html.lastIndexOf("</motion-element", tag.start) < wrapAt) {
      const wrap = readTag(html, wrapAt)
      if (wrap && hasClass(wrap.raw, "bls-loading-image")) {
        out += html.slice(last, wrap.start) + withoutClass(wrap.raw, "bls-loading-image")
        last = wrap.end
      }
    }
    out += html.slice(last, tag.start) + raw
    last = tag.end
    changed++
  }
  if (!changed) return { html, cards: 0 }
  return { html: out + html.slice(last), cards: changed }
}
