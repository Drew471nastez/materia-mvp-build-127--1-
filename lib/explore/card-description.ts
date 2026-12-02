/**
 * A PRODUCT'S DESCRIPTION AS EXPLORE'S BROWSER USES IT (round 77).
 *
 * Explore and its category pages send the whole catalogue to the browser,
 * which never draws a description on a card: it only searches it (the
 * field above the grid, a subcategory's words, lib/explore/subcategory-match)
 * and gives a longer one a small lift in the order. The column is the
 * product page's rich text, so every page carried each product's HTML, its
 * tags, attributes and entities: 41KB of the 180KB payload on storelib.com
 * (scripts/check-explore-community-r77.mjs), for words a search reads.
 *
 * Plain words now, spaces collapsed, at most MAX_CHARS. A search by address
 * (?q=) is answered by the database over the whole column, so nothing a
 * visitor asks the server for is cut; only the in page filter reads this.
 */
export const CARD_DESCRIPTION_MAX_CHARS = 600

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

export function cardDescription(value: unknown, max = CARD_DESCRIPTION_MAX_CHARS): string | null {
  if (typeof value !== "string" || !value) return null
  const text = value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] === "#") {
        const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " "
      }
      return ENTITIES[name.toLowerCase()] ?? whole
    })
    .replace(/\s+/g, " ")
    .trim()
  if (!text) return null
  if (text.length <= max) return text
  /* At a word's end, so a search never matches half a word the cut made. */
  const cut = text.slice(0, max)
  const space = cut.lastIndexOf(" ")
  return space > max * 0.8 ? cut.slice(0, space) : cut
}
