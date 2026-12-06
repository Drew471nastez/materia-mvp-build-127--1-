/**
 * ===========================================================================
 *  AFTER A DOWNGRADE: WHICH CODE SITES STAY PUBLISHED (wave 19)
 * ===========================================================================
 * A plan keeps a number of websites (Free 2, Grow 5, Pro 10). Creating more
 * is refused at once; what is ALREADY there is never deleted. Publishing is
 * the one place the limit then applies to what exists, and only to code sites
 * (/app/sites), each of which is live at its own address. The website
 * library has one live website at a time and is never affected.
 *
 * THE POLICY, decided at render time and never by a job that changes rows:
 *
 *   1. Published websites up to the plan's number are served as always. The
 *      library's live website counts as one of them.
 *   2. Over the number, nothing changes for PUBLISH_GRACE_DAYS (14) from the
 *      moment the store was first seen over it (over_since, run-now part
 *      482). The sites list says so, with the date, and lets the owner choose
 *      which sites stay published.
 *   3. After the grace period, the sites the owner chose are served first,
 *      then the most recently updated ones, up to the number. The rest show
 *      a calm "paused" page instead of the site. Their rows, files, versions
 *      and deployments are untouched: re-upgrading, choosing differently or
 *      unpublishing another site serves them again at once.
 *
 * Before part 482 runs there is no over_since: everything stays served (the
 * safe, non-destructive default). Pure: tests and the server read it.
 */

export const PUBLISH_GRACE_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

export interface PublishedCodeSite {
  id: string
  updatedAt: string | null
}

export interface PublishAllowanceInput {
  /** The plan's websites (Free 2, Grow 5, Pro 10). */
  limit: number
  /** Whether the website library has a live website (it takes one of the places). */
  libraryLive: boolean
  /** The creator's published code sites. */
  published: PublishedCodeSite[]
  /** The sites the owner chose to keep published, in their order. */
  keep: string[]
  /** When the store was first seen over the number; null when not recorded (part 482 not run, or never over). */
  overSince: string | null
  now: number
}

export interface PublishAllowance {
  /** How many code sites may be served. */
  allowance: number
  /** True when more code sites are published than the plan allows. */
  over: boolean
  /** True while the grace period runs (everything still served). */
  inGrace: boolean
  /** When the grace period ends; null when not over or not recorded. */
  graceEndsAt: string | null
  /** The code sites served now. */
  served: Set<string>
  /** The code sites paused now (over, after the grace period). */
  paused: Set<string>
}

export function publishAllowance(input: PublishAllowanceInput): PublishAllowance {
  const allowance = Math.max(0, Math.floor(input.limit) - (input.libraryLive ? 1 : 0))
  const all = input.published.map((s) => s.id)
  const over = all.length > allowance
  if (!over) return { allowance, over, inGrace: false, graceEndsAt: null, served: new Set(all), paused: new Set() }
  const since = input.overSince ? Date.parse(input.overSince) : NaN
  if (!Number.isFinite(since)) return { allowance, over, inGrace: true, graceEndsAt: null, served: new Set(all), paused: new Set() }
  const ends = since + PUBLISH_GRACE_DAYS * DAY_MS
  const graceEndsAt = new Date(ends).toISOString()
  if (input.now < ends) return { allowance, over, inGrace: true, graceEndsAt, served: new Set(all), paused: new Set() }
  const published = new Set(all)
  const chosen = input.keep.filter((id, i) => published.has(id) && input.keep.indexOf(id) === i)
  const rest = input.published
    .filter((s) => !chosen.includes(s.id))
    .sort((a, b) => (Date.parse(b.updatedAt ?? "") || 0) - (Date.parse(a.updatedAt ?? "") || 0))
    .map((s) => s.id)
  const order = [...chosen, ...rest]
  const served = new Set(order.slice(0, allowance))
  const paused = new Set(order.slice(allowance))
  return { allowance, over, inGrace: false, graceEndsAt, served, paused }
}
