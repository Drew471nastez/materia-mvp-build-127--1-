/**
 * EXPLORE'S MOST POPULAR, ORDERED ON THE SERVER (round 77).
 *
 * The order leans on how new a product is (three times for the last 48
 * hours, one and a half for the week), and it was worked out in the browser
 * from Date.now() during render. Explore's HTML is one copy the CDN holds and
 * may serve for a day while it is drawn again (next.config.mjs EDGE_PAGE), so
 * the server's "now" and the browser's could be a day apart: a product that
 * crossed the 48 hour line came out in another place, React's hydration did
 * not match, and the section was drawn again with its pictures swapped.
 *
 * The server orders them once, with its own clock, and hands the browser their
 * ids: the products themselves are the array the grid already has, so the
 * page's payload carries each one once.
 */
import { mixFor } from "./feed-mix"

export const MOST_POPULAR_COUNT = 12

type Rankable = {
  id?: string
  creator_id?: string | null
  creator?: { id?: string | null } | null
  thumbnail_url?: string | null
  created_at?: string | null
  sales_count?: number | null
  reviews_count?: number | null
  reviews_average?: number | null
  view_count?: number | null
}

const HOUR = 60 * 60 * 1000

export function mostPopularScore(p: Rankable, now: number): number {
  const createdAt = p.created_at ? new Date(p.created_at).getTime() : 0
  /* Purchases weigh heaviest, then reviews, a good rating, then views. */
  const base =
    (p.sales_count || 0) * 5 +
    (p.reviews_count || 0) * 3 +
    ((p.reviews_average || 0) >= 4 ? (p.reviews_average || 0) * 2 : 0) +
    (p.view_count || 0) * 0.1
  const recency = createdAt > now - 48 * HOUR ? 3 : createdAt > now - 7 * 24 * HOUR ? 1.5 : 1
  return base * recency
}

export function mostPopular<T extends Rankable>(products: readonly T[], now: number, count = MOST_POPULAR_COUNT): T[] {
  const ranked = products
    .filter((p) => p.thumbnail_url)
    .map((p, i) => ({ p, i, score: mostPopularScore(p, now) }))
    /* Equal scores keep the catalogue's own order, the same on every server. */
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.p)
  /* Creators take turns, in the ranking's order and with no jitter, so one shop's best sellers do not fill the section (lib/explore/feed-mix). */
  return mixFor(ranked, "ordered", "").slice(0, count)
}

/** The ids of mostPopular, in order, for components/explore/most-popular-section. */
export function mostPopularIds(products: readonly (Rankable & { id: string })[], now: number, count = MOST_POPULAR_COUNT): string[] {
  return mostPopular(products, now, count).map((p) => p.id)
}
