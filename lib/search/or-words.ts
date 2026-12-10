/**
 * What somebody typed into a search box, ready to sit inside an ilike
 * pattern in PostgREST's `or=(...)`.
 *
 * There a comma separates two filters and a parenthesis opens a group, so
 * "mara, studio" or "ebook (pdf)" made a filter PostgREST could not read and
 * the search failed (round 86: Explore, Payments' accounts, the sales
 * trigger). Those, a double quote, a backslash and LIKE's own wildcards
 * (`%`, and `*`, which PostgREST reads as `%`) each stand as `_`, LIKE's
 * one character wildcard: the database answers a little more, never less,
 * and a name with the comma in it is still found. Dots, `@` and the rest are
 * kept, so an address or a slug is searched as typed. Bounded, because
 * nobody searches with a paragraph.
 */
export function orSearchWords(raw: string | null | undefined, max = 100): string {
  return (raw ?? "").trim().slice(0, max).replace(/[,()"\\%*]/g, "_")
}
