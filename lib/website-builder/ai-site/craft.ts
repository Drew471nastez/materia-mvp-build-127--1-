/**
 * Text a writer leaves when it did not finish: lorem ipsum, TODO, square bracket slots, "Your heading here".
 * Round AQ: any "... goes here" slot and "Write your ... here" too ("Your class times go here", "Your story goes
 * here"), which the agent engine's fixtures had shown a model it may write. A missing fact is left out, never a slot.
 */
export const PLACEHOLDER_COPY = /(lorem ipsum|dolor sit amet|\bTODO\b|\bTBD\b|\bFIXME\b|\[(?:your|insert|add|company|brand|name|title|image|heading|text)[^\]]{0,40}\]|\{\{\s*placeholder|\byour (?:heading|title|text|tagline|company name|brand name) here\b|\b(?:goes|go) here\b|\b(?:write|add|insert|put|enter) (?:your|the) [a-z' ]{1,40} here\b|\bplaceholder text\b|\bexample\.com\b)/i

/** The first placeholder in `text`, or null. */
export function placeholderIn(text: string): string | null {
  const m = PLACEHOLDER_COPY.exec(text.replace(/<[^>]*>/g, " "))
  return m ? m[0] : null
}
