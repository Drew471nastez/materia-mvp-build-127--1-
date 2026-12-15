/**
 * EVERY PAYOUT, A HUNDRED AT A TIME.
 *
 * Stripe lists at most 100 payouts per read. The Payouts page and its CSV read one page, so a creator with more
 * than 100 payouts saw the latest 100 and the file left out the rest. Now /api/stripe/payouts says whether Stripe
 * has more (`payoutsHasMore`), `?after=po_...` reads the page after a payout, the list fetches the next page when
 * the creator pages past what it holds, and the file reads every page.
 *
 * Pure, so the route, the page and the tests agree.
 */

export interface PayoutRow {
  id: string
  amount: number
  currency: string
  status: string
  arrival_date: number | null
  created: number
  method?: string | null
  type?: string | null
  description: string | null
  destination: string | null
}

/** A Stripe payout id, as `?after=` takes it. Anything else is refused before Stripe is asked. */
export function payoutCursor(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim()
  return /^po_[A-Za-z0-9]{6,64}$/.test(v) ? v : null
}

/** One Stripe payout as the page reads it: the bank as "Name ••••1234", never the whole bank object. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function payoutRowOf(p: any): PayoutRow {
  let destination: string | null = null
  const dest = p?.destination
  if (dest && typeof dest === "object" && dest.last4) {
    const bankName = dest.bank_name || dest.institution_name || null
    destination = bankName ? `${bankName} ••••${dest.last4}` : `Bank account ••••${dest.last4}`
  }
  return {
    id: String(p.id),
    amount: Number(p.amount) || 0,
    currency: String(p.currency || ""),
    status: String(p.status || ""),
    /* arrival_date is a Unix timestamp (seconds) */
    arrival_date: p.arrival_date ?? null,
    created: Number(p.created) || 0,
    method: p.method ?? null,
    type: p.type ?? null,
    description: p.description ?? null,
    destination,
  }
}

/**
 * A refreshed first page put together with the older pages the page already fetched. A refresh every half
 * minute used to be able to throw those away (the list went back to 100 while the creator was on page 14). The
 * fresh page wins for every payout it has (a status that changed); the older ones are kept after it, newest first,
 * and "more" is what the oldest page held said. When the fresh page does not reach back to the kept ones (more
 * than a page of new payouts since), the kept ones are dropped rather than leaving a gap in the middle.
 */
export function mergePayoutPages<T extends { id: string; created: number }>(
  fresh: T[],
  freshHasMore: boolean,
  kept: T[] | null,
  keptHasMore: boolean,
): { rows: T[]; hasMore: boolean } {
  if (!kept?.length || !freshHasMore) return { rows: fresh, hasMore: freshHasMore }
  const seen = new Set(fresh.map((p) => p.id))
  const oldestFresh = fresh.length ? fresh[fresh.length - 1] : null
  /* The fresh page must touch the kept list, or there are payouts between them nobody has read. */
  const touches = !!oldestFresh && kept.some((p) => p.id === oldestFresh.id)
  if (!touches) return { rows: fresh, hasMore: freshHasMore }
  const older = kept.filter((p) => !seen.has(p.id) && p.created <= oldestFresh!.created)
  return older.length ? { rows: [...fresh, ...older], hasMore: keptHasMore } : { rows: fresh, hasMore: freshHasMore }
}

/** The most pages the CSV reads: 200 pages is 20,000 payouts, far past any store, and never an endless loop. */
export const PAYOUT_PAGES_MAX = 200

/**
 * Every payout, page after page, for the file. `page(after)` reads one page (`after` null for the first). Stops
 * when Stripe says there are no more, when a page comes back empty, or at PAYOUT_PAGES_MAX. A page that failed
 * after the first ends the read with what it has and `complete: false`, so the file can say it is partial.
 */
export async function allPayoutPages<T extends { id: string }>(
  page: (after: string | null) => Promise<{ payouts: T[]; hasMore: boolean }>,
): Promise<{ payouts: T[]; complete: boolean }> {
  const out: T[] = []
  let after: string | null = null
  for (let i = 0; i < PAYOUT_PAGES_MAX; i++) {
    let got: { payouts: T[]; hasMore: boolean }
    try {
      got = await page(after)
    } catch (error) {
      if (i === 0) throw error
      return { payouts: out, complete: false }
    }
    out.push(...got.payouts)
    if (!got.hasMore || !got.payouts.length) return { payouts: out, complete: true }
    after = got.payouts[got.payouts.length - 1].id
  }
  return { payouts: out, complete: false }
}
