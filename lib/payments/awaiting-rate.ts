import "server-only"

/**
 * ===========================================================================
 *  NEVER TWO CURRENCIES IN ONE BALANCE: AN AMOUNT WITHOUT A RATE WAITS
 * ===========================================================================
 * The balance (seller_ledger) is kept in the wallet's one currency
 * (lib/payments/ledger-currency). A sale, a refund or a dispute charged in
 * another currency is converted at the day's ECB rate before it moves the
 * balance. When no fresh rate could be had, even after asking the bank once
 * more, toLedger hands the amounts back in their own currency, and they were
 * posted as they were: a sale of 100 lei added 100.00 to a dollar balance,
 * its refund took 100.00 off it.
 *
 * NOW such a change is written down but kept off the balance:
 *
 *   held     one ledger_events row under `awaiting-rate:<its key>`, posted
 *            with ledger_post's `record` (no balance moves, nothing added to
 *            the lifetime totals), its event type the real one so every
 *            reader that asks "is this sale, refund or dispute recorded?"
 *            finds it, with no hold date (the hold release never takes it)
 *            and the whole change kept in metadata.awaiting_rate.
 *   posted   postAwaitingRates(), from the daily exchange rate job and the
 *            daily hold release, converts each held change at the rate of
 *            that day and posts it under its own key, as it would have been
 *            posted with a rate. ledger_post's key makes that once, however
 *            many runs or webhook deliveries meet it. The held row is then
 *            removed: it moved nothing, and the posted row says what it was
 *            converted from.
 *
 * A change that comes after one still held for the same sale (a refund of
 * a held sale, a won dispute whose opening is held) waits behind it
 * (`waitFor`), so the balance never gives back what it was never given.
 *
 * Nothing here needs a new column, table or function: the key, the `record`
 * change and metadata are run-now part 64's.
 */
import { postLedger, type LedgerEvent, type LedgerOp, type LedgerResult } from "@/lib/payments/ledger"
import { ledgerCurrency } from "@/lib/payments/ledger-currency"
import { convertMinor, formatMinor, type FxRates } from "@/lib/markets/money"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export const AWAITING_PREFIX = "awaiting-rate:"

/** The key a change waiting for a rate is held under. */
export function awaitingKey(key: string): string {
  return `${AWAITING_PREFIX}${key}`
}

export interface LedgerChange {
  creatorId: string
  key: string
  op: LedgerOp
  amountCents: number
  event: LedgerEvent
}

/** What is kept on the held row, enough to post the change later without the event that made it. */
export interface AwaitingChange {
  key: string
  op: LedgerOp
  amount_cents: number
  event: LedgerEvent
  wait_for: string[]
  since: string
}

export type WalletResult = LedgerResult & { awaiting?: boolean }

const AMOUNT_FIELDS = ["amount_cents", "net_seller_cents", "fee_cents", "add_lifetime_earnings", "add_lifetime_fees", "add_lifetime_refunds"] as const

/** Whether a row under this key is on the ledger. A failed read is "no": ledger_post's own key still holds. */
async function keyExists(db: Db, key: string): Promise<boolean> {
  try {
    const { data, error } = await db.from("ledger_events").select("id").eq("idempotency_key", key).limit(1)
    return !error && Array.isArray(data) && data.length > 0
  } catch {
    return false
  }
}

/** Of these keys, the ones whose change is still held for a rate. */
export async function stillAwaiting(db: Db, keys: string[]): Promise<string[]> {
  const wanted = [...new Set(keys.filter(Boolean))]
  if (wanted.length === 0 || typeof db?.from !== "function") return []
  try {
    const { data, error } = await db.from("ledger_events").select("idempotency_key").in("idempotency_key", wanted.map(awaitingKey))
    if (error || !Array.isArray(data)) return []
    return (data as Array<{ idempotency_key: string }>).map((r) => r.idempotency_key.slice(AWAITING_PREFIX.length))
  } catch {
    return []
  }
}

/**
 * THE CHANGE, ON THE BALANCE OR HELD. Used in place of postLedger wherever
 * the amounts came through toLedger: the wallet's currency is posted as it
 * always was; any other currency, or a change behind one still held, is
 * held. Answers as postLedger does, with `awaiting: true` when held
 * (`applied` then says whether this call is the one that held it).
 */
export async function postInWallet(db: Db, change: LedgerChange, opts: { waitFor?: string[] } = {}): Promise<WalletResult> {
  const wallet = ledgerCurrency()
  const currency = String(change.event.currency || wallet).toLowerCase()
  const behind = currency === wallet ? await stillAwaiting(db, opts.waitFor ?? []) : []
  if (currency === wallet && behind.length === 0) return postLedger(db, change)

  /* Posted already (a delivery that had a rate): nothing to hold. */
  if (await keyExists(db, change.key)) return { unavailable: false, applied: false, awaiting: false }

  const held: AwaitingChange = { key: change.key, op: change.op, amount_cents: Math.max(0, Math.round(change.amountCents || 0)), event: change.event, wait_for: opts.waitFor ?? [], since: new Date().toISOString() }
  const event: LedgerEvent = {
    ...change.event,
    hold_until: null,
    add_lifetime_earnings: 0,
    add_lifetime_fees: 0,
    add_lifetime_refunds: 0,
    description: `${change.event.description ?? ""}${currency === wallet ? "" : ", waiting for an exchange rate"}`.replace(/^, /, ""),
    metadata: { ...(change.event.metadata ?? {}), awaiting_rate: held },
  }
  const posted = await postLedger(db, { creatorId: change.creatorId, key: awaitingKey(change.key), op: "record", amountCents: 0, event })
  if (posted.unavailable) {
    /* Before run-now part 64 there is no key to hold it once under: kept off the balance, and said. */
    console.warn(`[ledger] ${change.key}: ${currency.toUpperCase()} amount kept off the balance, no exchange rate and no ledger_post`)
    return { unavailable: false, applied: true, awaiting: true }
  }
  return { ...posted, awaiting: true }
}

/** The held change in the wallet's currency, or null while there is no fresh rate for it. */
export function convertHeld(held: AwaitingChange, fx: FxRates | null, wallet = ledgerCurrency()): { amountCents: number; event: LedgerEvent } | null {
  const from = String(held.event.currency || wallet).toUpperCase()
  const to = wallet.toUpperCase()
  const conv = (n: unknown): number | null => {
    const v = Math.max(0, Math.round(Number(n) || 0))
    return from === to ? v : convertMinor(v, from, to, fx)
  }
  const e = held.event as LedgerEvent & Record<string, unknown>
  const out: Record<string, unknown> = { ...e }
  for (const f of AMOUNT_FIELDS) {
    if (e[f] === undefined || e[f] === null) continue
    const v = conv(e[f])
    if (v === null) return null
    out[f] = v
  }
  let amountCents = conv(held.amount_cents)
  if (amountCents === null) return null
  /* Kept whole: a net that was the amount less the fee is still exactly that, and so is the change that moved it. */
  const amt = Number(e.amount_cents)
  const fee = Number(e.fee_cents)
  const net = Number(e.net_seller_cents)
  if (Number.isFinite(amt) && Number.isFinite(fee) && Number.isFinite(net) && net === amt - fee) out.net_seller_cents = Math.max(0, (out.amount_cents as number) - (out.fee_cents as number))
  if (held.amount_cents === net) amountCents = out.net_seller_cents as number
  else if (held.amount_cents === amt) amountCents = out.amount_cents as number
  if (from !== to) {
    out.currency = wallet.toLowerCase()
    out.description = `${e.description ?? ""}, added as ${formatMinor(Number(out.amount_cents ?? amountCents), to, "en")}`.replace(/^, /, "")
    out.metadata = { ...((e.metadata as Record<string, unknown>) ?? {}), converted_from: { currency: from.toLowerCase(), amount_cents: Number(e.amount_cents ?? held.amount_cents), rate_day: fx?.asOf ?? null, held_since: held.since } }
  }
  return { amountCents, event: out as unknown as LedgerEvent }
}

export interface AwaitingRun {
  posted: number
  waiting: number
  failed: number
}

/**
 * EVERY HELD CHANGE THAT HAS A RATE NOW, POSTED ONCE, oldest first (a sale
 * before its refund). Safe to run any number of times and two at once:
 * ledger_post posts each key once, and the held row goes only after its
 * change is on the ledger. Never throws.
 */
export async function postAwaitingRates(db: Db, deps: { rates?: () => Promise<FxRates | null>; limit?: number } = {}): Promise<AwaitingRun> {
  const run: AwaitingRun = { posted: 0, waiting: 0, failed: 0 }
  if (typeof db?.from !== "function") return run
  let rows: Array<{ id: string; creator_id: string; idempotency_key: string; metadata: Record<string, unknown> | null; created_at: string | null }>
  try {
    const { data, error } = await db
      .from("ledger_events")
      .select("id, creator_id, idempotency_key, metadata, created_at")
      .like("idempotency_key", `${AWAITING_PREFIX}%`)
      .order("created_at", { ascending: true })
      .limit(deps.limit ?? 500)
    if (error || !Array.isArray(data)) return run
    rows = data
  } catch {
    return run
  }
  if (rows.length === 0) return run
  let fx: FxRates | null = null
  try {
    fx = deps.rates ? await deps.rates() : await (await import("@/lib/markets/fx-server")).latestRates()
  } catch {
    fx = null
  }
  const wallet = ledgerCurrency()
  const open = new Set(rows.map((r) => r.idempotency_key.slice(AWAITING_PREFIX.length)))
  for (const row of rows) {
    const held = row.metadata?.awaiting_rate as AwaitingChange | undefined
    if (!held?.key || !held.op || !held.event) {
      run.failed++
      continue
    }
    if ((held.wait_for ?? []).some((k) => open.has(k))) {
      run.waiting++
      continue
    }
    const change = convertHeld(held, fx, wallet)
    if (!change) {
      run.waiting++
      continue
    }
    try {
      const posted = await postLedger(db, { creatorId: row.creator_id, key: held.key, op: held.op, amountCents: change.amountCents, event: change.event })
      if (posted.unavailable) return run
      if (!posted.unavailable && posted.applied) run.posted++
      await db.from("ledger_events").delete().eq("id", row.id)
      open.delete(held.key)
    } catch (e) {
      run.failed++
      console.error(`[ledger] held ${held.key} not posted:`, e instanceof Error ? e.message : e)
    }
  }
  return run
}

/** What is held for a rate for one creator, by currency, for the balance's own page. Empty on any failure. */
export async function awaitingByCurrency(db: Db, creatorId: string): Promise<Array<{ currency: string; netCents: number }>> {
  try {
    const { data, error } = await db.from("ledger_events").select("event_type, net_seller_cents, currency, metadata").eq("creator_id", creatorId).like("idempotency_key", `${AWAITING_PREFIX}%`).limit(500)
    if (error || !Array.isArray(data)) return []
    const sums = new Map<string, number>()
    for (const r of data as Array<{ event_type: string; net_seller_cents: number | null; currency: string | null; metadata: Record<string, unknown> | null }>) {
      const held = r.metadata?.awaiting_rate as AwaitingChange | undefined
      const cur = String(r.currency || "").toLowerCase()
      if (!held || !cur) continue
      const n = Math.max(0, Number(r.net_seller_cents) || 0)
      const sign = held.op === "sale" || held.op === "credit_available" ? 1 : held.op === "debit_pending_first" || held.op === "debit_available_first" ? -1 : 0
      sums.set(cur, (sums.get(cur) ?? 0) + sign * n)
    }
    return [...sums].filter(([, n]) => n !== 0).map(([currency, netCents]) => ({ currency, netCents }))
  } catch {
    return []
  }
}
