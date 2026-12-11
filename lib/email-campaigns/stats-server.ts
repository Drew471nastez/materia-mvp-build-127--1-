/**
 * EMAILS' OVERVIEW, READ IN SHORT REQUESTS (round 90). app/api/email/stats
 * asked for the recipients and the unsubscribes with every campaign's id in
 * one address, which a store with a few hundred campaigns made longer than a
 * server takes, and read the unsubscribes in one request, which PostgREST
 * stops at 1,000 rows. Now the ids go a hundred at a time and each hundred
 * is read a thousand rows at a time, by id, until it runs out.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

const IDS_PER_REQUEST = 100
const PAGE = 1000
/** A ceiling per hundred campaigns, so a runaway read still ends. */
const MAX_ROWS = 200_000

async function eachRow<T extends { id: unknown }>(campaignIds: string[], page: (ids: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error?: unknown }>, onRow: (row: T) => void): Promise<void> {
  for (let i = 0; i < campaignIds.length; i += IDS_PER_REQUEST) {
    const ids = campaignIds.slice(i, i + IDS_PER_REQUEST)
    for (let from = 0; from < MAX_ROWS; from += PAGE) {
      const { data, error } = await page(ids, from, from + PAGE - 1)
      if (error) throw error
      for (const row of data ?? []) onRow(row)
      if (!data || data.length < PAGE) break
    }
  }
}

/** Each campaign's recipient rows in `statuses`, and how many of them opened and clicked. */
export async function recipientStatsByCampaign(db: Db, campaignIds: string[], statuses: string[]): Promise<Record<string, { sent: number; opened: number; clicked: number }>> {
  const out: Record<string, { sent: number; opened: number; clicked: number }> = {}
  await eachRow<{ id: unknown; campaign_id: string; opened_at: string | null; clicked_at: string | null }>(
    campaignIds,
    (ids, from, to) => db.from("campaign_recipients").select("id, campaign_id, opened_at, clicked_at").in("campaign_id", ids).in("status", statuses).order("id", { ascending: true }).range(from, to),
    (r) => {
      const s = (out[r.campaign_id] ??= { sent: 0, opened: 0, clicked: 0 })
      s.sent++
      if (r.opened_at) s.opened++
      if (r.clicked_at) s.clicked++
    },
  )
  return out
}

/** Each campaign's unsubscribes (email_events). */
export async function unsubscribesByCampaign(db: Db, campaignIds: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  await eachRow<{ id: unknown; campaign_id: string | null }>(
    campaignIds,
    (ids, from, to) => db.from("email_events").select("id, campaign_id").in("campaign_id", ids).eq("event_type", "unsubscribed").order("id", { ascending: true }).range(from, to),
    (e) => {
      if (e.campaign_id) out[e.campaign_id] = (out[e.campaign_id] ?? 0) + 1
    },
  )
  return out
}
