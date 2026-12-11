/**
 * ===========================================================================
 *  A NEW WEBSITE DOMAIN TAKES OVER ONLY ONCE IT WORKS
 * ===========================================================================
 * Round 91. Replacing the website's domain (Website settings › Domains, the
 * Publish panel) took the old domain off at once and sent its visitors on to
 * the new one with a 301, before anybody had added the new one's DNS records.
 * Visitors were sent to an address that did not answer yet, and a 301 is
 * kept by their browsers.
 *
 * Now it goes the way Shopify does it:
 *
 *   ASKED      the new domain is added beside the old one, not primary. The
 *              old one stays the primary and keeps serving the website.
 *              What is to happen later is written down as a redirect row for
 *              the old domain with reason "replacing". The live site never
 *              reads that row while the old domain is still connected
 *              (proxy.ts reads domain_redirects only for a domain that is
 *              not), so it changes nothing yet.
 *   VERIFIED   when the new domain answers over HTTPS (app/api/domains/
 *              verify, markLive), the old row goes, its redirect row becomes
 *              a real one for 30 days from then, and the new domain is made
 *              the primary.
 *   REMOVED    a new domain removed before that takes its plan with it.
 *
 * No column was added: the plan is the redirect it will become.
 */

export const REPLACING = "replacing"
const GRACE_DAYS = 30

/* The few query shapes these use, so a suite can hand in a table of its own. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

type Answer<T = unknown> = { data?: T | null; error?: { message?: string; code?: string } | null }

export function graceUntil(now: number): string {
  return new Date(now + GRACE_DAYS * 86_400_000).toISOString()
}

/*
  How long a plan waits for the new domain's DNS. app/api/domains/cleanup drops
  redirect rows past keep_until, and a plan dropped before the verify would
  leave the new domain beside the old one, never taking over.
*/
const PLAN_DAYS = 365

/** A domain that serves, or has served, visitors: the same test the DELETE route uses before it writes a redirect. */
export function isLive(row: { status?: string | null; verified_at?: string | null }): boolean {
  return Boolean(row.verified_at) || row.status === "active" || row.status === "ssl_provisioning"
}

/** The address a domain's redirect names: https and the host it is served at. */
export type ServedAt = (domain: string) => string

/** Written when the replacement is asked for. The old domains keep serving. */
export async function planReplacement(
  db: Db,
  input: { creatorId: string; olds: readonly { domain: string }[]; to: string; servedAt: ServedAt; now?: number },
): Promise<void> {
  const keep_until = new Date((input.now ?? Date.now()) + PLAN_DAYS * 86_400_000).toISOString()
  for (const old of input.olds) {
    await db.from("domain_redirects").upsert(
      { domain: old.domain, creator_id: input.creatorId, redirect_to: `https://${input.servedAt(input.to)}`, http_code: 301, reason: REPLACING, keep_until },
      { onConflict: "domain" },
    )
  }
}

/**
 * The new domain works: the domains it replaces go, their visitors are sent
 * to it for 30 days from now, and it is the primary. Returns the domains
 * that were replaced; none when nothing was waiting for this one.
 */
export async function finishReplacement(
  db: Db,
  input: { creatorId: string; row: { id: string; domain: string; purpose?: string | null }; servedAt: ServedAt; now?: number },
): Promise<string[]> {
  const to = `https://${input.servedAt(input.row.domain)}`
  const waiting = (await db.from("domain_redirects").select("domain").eq("creator_id", input.creatorId).eq("reason", REPLACING).eq("redirect_to", to)) as Answer<{ domain: string }[]>
  const olds = (waiting.data ?? []).map((r) => r.domain).filter((d) => d !== input.row.domain)
  if (waiting.error || olds.length === 0) return []
  const keep_until = graceUntil(input.now ?? Date.now())
  const replaced: string[] = []
  for (const domain of olds) {
    const gone = (await db.from("custom_domains").delete().eq("domain", domain).eq("creator_id", input.creatorId)) as Answer
    if (gone.error) continue
    await db.from("domain_redirects").update({ reason: "changed", keep_until }).eq("domain", domain).eq("creator_id", input.creatorId)
    replaced.push(domain)
  }
  /* One primary per purpose (custom_domains_one_primary): the others step down first. */
  const purpose = input.row.purpose ?? "website"
  await db.from("custom_domains").update({ is_primary: false }).eq("creator_id", input.creatorId).eq("purpose", purpose).neq("id", input.row.id)
  await db.from("custom_domains").update({ is_primary: true }).eq("id", input.row.id).eq("creator_id", input.creatorId)
  return replaced
}

/** The new domain removed before it worked: the old ones stay, with nothing waiting to send them on. */
export async function cancelReplacement(db: Db, input: { creatorId: string; domain: string; servedAt: ServedAt }): Promise<void> {
  await db.from("domain_redirects").delete().eq("creator_id", input.creatorId).eq("reason", REPLACING).eq("redirect_to", `https://${input.servedAt(input.domain)}`)
}

/** A panel's list once the verify answered that `id` took over from `replaced`: those go, and it is the primary. */
export function afterTakeOver<T extends { id: string; domain: string; is_primary?: boolean | null }>(rows: readonly T[], id: string, replaced: readonly string[] | undefined): T[] {
  if (!replaced?.length) return [...rows]
  return rows.filter((r) => !replaced.includes(r.domain)).map((r) => (r.id === id ? { ...r, is_primary: true } : r))
}
