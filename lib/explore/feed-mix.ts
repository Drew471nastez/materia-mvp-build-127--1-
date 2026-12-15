/**
 * ===========================================================================
 *  EXPLORE MIXES ITS CREATORS (round 36)
 * ===========================================================================
 * The owner: "if a user added more products, make sure that Explore always
 * shows a variety ... instead of showing all the products of that person."
 * The catalogue is the newest hundred products, so a creator who published
 * forty in an afternoon filled whole rows of Explore and of their category,
 * six cards of one shop side by side.
 *
 * The rule, applied to an order that has already been ranked:
 *
 *   - No creator twice in any MIX_WINDOW consecutive cards (fewer when fewer
 *     creators are in the list). When nobody else is left, the one whose last
 *     card is furthest back goes next: nothing is ever dropped, so a creator
 *     with many products is spread out, never hidden.
 *   - Each creator's own products keep the order the ranking gave them, and
 *     the next card is the best ranked one among the creators allowed there,
 *     so the ranking still decides who comes first.
 *   - A feed (Explore's default order, a category's default order) is first
 *     loosened by a seeded jitter of a few places, so it is not the same page
 *     every day. The seed is the UTC day, chosen on the server and handed to
 *     the browser in the page's props (mixSeed), so the HTML the CDN holds and
 *     the hydrated page draw the same order, and one visitor's page two is
 *     the rest of the very list page one came from.
 *   - A search keeps its order and only gets a short window (SEARCH_WINDOW),
 *     and an explicit price order is not mixed at all: the order is the point.
 *
 * Pure and deterministic: the same list and seed give the same order on every
 * server and every browser.
 */

export const MIX_WINDOW = 6
export const SEARCH_WINDOW = 3
/** How far a feed's seeded jitter can move a card from where the ranking put it, at most. */
export const FEED_JITTER = 6

type Mixable = { id?: string | null; creator_id?: string | null; creator?: { id?: string | null } | null }

/** Today in UTC, the seed a feed is mixed with: it changes once a day, the same on every server. */
export function mixSeed(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}

/** FNV-1a over the text, folded to [0, 1). */
function unit(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  /* One more mix, so ids that differ only at the end still spread. */
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

/** Whose product this is: the creator's public id, or nobody (then it counts as a creator of its own). */
export function creatorKeyOf(p: Mixable): string | null {
  return (typeof p.creator_id === "string" && p.creator_id) || (typeof p.creator?.id === "string" && p.creator.id) || null
}

export interface MixOptions {
  /** Cards apart before a creator may appear again; capped at the number of creators. */
  window?: number
  /** Places a card may move from its ranked place before mixing; 0 keeps the ranking exactly. */
  jitter?: number
  /** Varies the jitter; the same seed is the same order. */
  seed?: string
}

/** The kinds of order Explore draws, and how much each one is mixed. */
export type MixKind = "feed" | "ordered" | "search" | "none"

export function mixOptionsFor(kind: MixKind, seed: string): MixOptions | null {
  switch (kind) {
    case "feed":
      return { window: MIX_WINDOW, jitter: FEED_JITTER, seed }
    case "ordered":
      return { window: MIX_WINDOW, jitter: 0 }
    case "search":
      return { window: SEARCH_WINDOW, jitter: 0 }
    default:
      return null
  }
}

/**
 * The same items, every one of them once, in an order where creators take
 * turns. `items` is the ranked order; the answer is a new array.
 */
export function mixCreators<T extends Mixable>(items: readonly T[], options: MixOptions = {}): T[] {
  const n = items.length
  if (n < 2) return items.slice()
  const jitter = Math.max(0, options.jitter ?? 0)
  const seed = options.seed ?? ""

  /* The ranked order loosened by a few places at most; ties keep the ranking. */
  const ranked = items.map((item, i) => ({
    item,
    key: jitter > 0 ? i + unit(`${seed}:${item.id ?? i}`) * jitter : i,
    i,
  }))
  if (jitter > 0) ranked.sort((a, b) => a.key - b.key || a.i - b.i)

  /* Each creator's products in that order, a queue each. */
  const queues = new Map<string, number[]>()
  const order: string[] = []
  ranked.forEach((r, pos) => {
    const who = creatorKeyOf(r.item) ?? `\u0000solo:${r.i}`
    let q = queues.get(who)
    if (!q) {
      q = []
      queues.set(who, q)
      order.push(who)
    }
    q.push(pos)
  })

  const window = Math.max(1, Math.min(options.window ?? MIX_WINDOW, queues.size))
  if (window === 1) return ranked.map((r) => r.item)

  const heads = new Map<string, number>(order.map((who) => [who, 0]))
  const lastAt = new Map<string, number>()
  const out: T[] = []
  for (let k = 0; k < n; k++) {
    let pick: string | null = null
    let pickHead = Infinity
    /* The best ranked next card among the creators allowed here. */
    for (const who of order) {
      const q = queues.get(who)!
      const h = heads.get(who)!
      if (h >= q.length) continue
      const last = lastAt.get(who)
      if (last !== undefined && k - last < window) continue
      if (q[h] < pickHead) {
        pick = who
        pickHead = q[h]
      }
    }
    /* Nobody is allowed: the creator seen longest ago goes, best ranked first among equals. */
    if (pick === null) {
      let oldest = Infinity
      for (const who of order) {
        const q = queues.get(who)!
        const h = heads.get(who)!
        if (h >= q.length) continue
        const last = lastAt.get(who) ?? -Infinity
        if (last < oldest || (last === oldest && q[h] < pickHead)) {
          pick = who
          oldest = last
          pickHead = q[h]
        }
      }
    }
    const who = pick!
    const h = heads.get(who)!
    out.push(ranked[queues.get(who)![h]].item)
    heads.set(who, h + 1)
    lastAt.set(who, k)
  }
  return out
}

/** mixCreators for one of Explore's kinds of order; "none" hands back the order as it was. */
export function mixFor<T extends Mixable>(items: readonly T[], kind: MixKind, seed: string): T[] {
  const options = mixOptionsFor(kind, seed)
  return options ? mixCreators(items, options) : items.slice()
}
