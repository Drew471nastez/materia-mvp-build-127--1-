/**
 * What Explore's products read sends as its `or` for a search: the title or
 * the description, without case, holding the words.
 *
 * The words are what a visitor typed, and in PostgREST's `or` a comma
 * separates two filters and a parenthesis opens a group, so "planner,
 * notion" or "ebook (pdf)" made a filter it could not read: the read failed
 * and Explore said the products did not load (round 86). Those characters,
 * a double quote, a backslash and LIKE's own wildcards stand as a one
 * character wildcard instead, as a website's own search does
 * (app/api/website-builder/search): the database answers a little more,
 * never less, and "planner, notion" still finds a title with the comma.
 */
export function exploreSearchFilter(query: string): string | null {
  const words = query.trim().slice(0, 100).replace(/[,()"\\%*]/g, "_")
  if (!words) return null
  return `title.ilike.%${words}%,description.ilike.%${words}%`
}
