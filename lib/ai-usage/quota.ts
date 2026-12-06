import "server-only"

/**
 * ===========================================================================
 *  STORELIB AI, COUNTED ONCE AND ON THE SERVER (wave 19)
 * ===========================================================================
 * Each plan includes a number of AI website edits a calendar month (UTC):
 * Free 100, Grow 500, Pro 1000 (lib/billing/plan-config aiEditsPerMonth). One
 * edit is one request to Storelib's AI that changes a website: an Ask AI run
 * in the website builder, an AI edit or redesign job, a Start with AI build,
 * a code site agent run. Runs on the creator's own AI key never count. Never
 * unlimited.
 *
 * AND A COST CEILING. Beside the edits, a safety cap on what Storelib's AI
 * may cost for one creator in a month (aiMonthlyCostCapUsd: Free $1, Grow $8,
 * Pro $40, an owner decision, never advertised). Reached, Storelib AI stops
 * for the month even with edits left, so a few very heavy runs cannot cost
 * more than the plan earns.
 *
 * ATOMIC, BEFORE THE MODEL. Every entry point reserves BEFORE the model is
 * reached (reserveAiEdit) and settles after (settleAiEdit): kept when the run
 * did something, refunded when it failed, released when it turned out to run
 * on the creator's own key. The reservation is one database function under a
 * per-creator lock (ai_usage_reserve, run-now part 483): it counts, checks the
 * limit and the cost cap and writes the reservation in one transaction, so
 * parallel requests cannot both take the last edit, and a retry with the same
 * key gets the same reservation instead of a second one. The cost of every
 * run (refunded ones too) counts toward the cap.
 *
 * BEFORE PART 483 RUNS there is no ledger: the usage is counted from the rows
 * runs already leave (site_agent_runs, storelib_ai_runs, ai_site_jobs) and the
 * same limits are applied. That count is read before the run starts, so a
 * burst inside the same moment can slip past by a few (the per-minute guards
 * in lib/sites/rate-limit.ts bound it); part 483 closes it. A usage that
 * cannot be read starts nothing (503): a run refused for a moment costs a
 * retry, a run let through costs tokens nobody counted.
 */

import { entitledPlanId, PLAN_CONFIG, UPGRADE_PATH, type StoredPlanId } from "@/lib/billing/plan-config"

/* eslint-disable @typescript-eslint/no-explicit-any */
export type AiDb = { from: (table: string) => any; rpc?: (fn: string, args: Record<string, unknown>) => any }
/* eslint-enable @typescript-eslint/no-explicit-any */

export const AI_LEDGER_TABLE = "ai_usage_ledger"

export interface AiUsage {
  plan: StoredPlanId
  /** "2026-12": the calendar month (UTC) the count is for. */
  period: string
  editsUsed: number
  editsLimit: number
  editsLeft: number
  /** What Storelib's AI has cost this month for this creator, in USD (refunded runs included). */
  costUsd: number
  /** The plan's monthly safety cap, in USD. Server side only; never shown as a promise. */
  costCapUsd: number
  costCapReached: boolean
  /** When the count starts again: the first of next month, 00:00 UTC. */
  resetsAt: string
  /** Where the count came from: the ledger (part 483), or the rows runs leave (before it). */
  source: "ledger" | "legacy"
}

/** The month a moment belongs to, and when the next one starts. */
export function aiPeriod(now: Date = new Date()): { period: string; start: string; resetsAt: string } {
  const y = now.getUTCFullYear()
  const m = now.getUTCMonth()
  const start = new Date(Date.UTC(y, m, 1))
  const next = new Date(Date.UTC(y, m + 1, 1))
  return { period: `${y}-${String(m + 1).padStart(2, "0")}`, start: start.toISOString(), resetsAt: next.toISOString() }
}

/** The plan's AI allowance: edits a month and the cost cap. */
export function aiAllowance(plan: StoredPlanId): { editsLimit: number; costCapUsd: number } {
  const c = PLAN_CONFIG[plan]
  return { editsLimit: c.aiEditsPerMonth, costCapUsd: c.aiMonthlyCostCapUsd }
}

/** Usage from the two numbers, with what is left and whether the cap is reached. Pure. */
export function aiUsageFrom(plan: StoredPlanId, editsUsed: number, costUsd: number, now: Date, source: AiUsage["source"]): AiUsage {
  const { editsLimit, costCapUsd } = aiAllowance(plan)
  const { period, resetsAt } = aiPeriod(now)
  const used = Math.max(0, Math.floor(editsUsed))
  const cost = Math.max(0, Math.round(costUsd * 1e6) / 1e6)
  return { plan, period, editsUsed: used, editsLimit, editsLeft: Math.max(0, editsLimit - used), costUsd: cost, costCapUsd, costCapReached: cost >= costCapUsd, resetsAt, source }
}

/** What a refusal says: the usage against the limit, when it starts again, and the way to more. */
export function aiRefusalMessage(usage: AiUsage, reason: "edits" | "cost"): string {
  const reset = new Date(usage.resetsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })
  const own = "or connect your own AI key (Website settings, Connections) to keep going on your account"
  const upgrade = usage.plan === "pro" ? "" : ` You can also upgrade for more (${UPGRADE_PATH}).`
  if (reason === "edits") {
    return `You have used ${usage.editsUsed} of ${usage.editsLimit} AI edits this month on ${PLAN_CONFIG[usage.plan].name}. They start again on ${reset}, ${own}.${upgrade}`
  }
  return `Storelib AI has reached this month's usage limit for your plan, although ${usage.editsLeft} of ${usage.editsLimit} edits are left. It starts again on ${reset}, ${own}.${upgrade}`
}

function missingFunction(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  return ["PGRST202", "42883", "42P01", "PGRST205"].includes(error.code ?? "") || /could not find the function|does not exist|schema cache/i.test(error.message ?? "")
}

/** The plan whose AI allowance applies (creator row, past_due keeps it). Null when it could not be read. */
export async function aiPlanOf(db: AiDb, creatorId: string): Promise<StoredPlanId | null> {
  try {
    const { data, error } = await db.from("creators").select("subscription_plan_id, subscription_status").eq("id", creatorId).maybeSingle()
    if (error) return null
    const row = data as { subscription_plan_id?: string | null; subscription_status?: string | null } | null
    return entitledPlanId(row?.subscription_plan_id, row?.subscription_status)
  } catch {
    return null
  }
}

class Unreadable extends Error {}

async function countRows(db: AiDb, table: string, creatorId: string, since: string, notOwn: boolean): Promise<number> {
  let q = db.from(table).select("id", { count: "exact", head: true }).eq("creator_id", creatorId).gte("created_at", since)
  if (notOwn) q = q.not("provider", "like", "own:%")
  const { count, error } = await q
  if (error) {
    /* A table that is not there yet counts nothing; any other failure is not zero. */
    if (missingFunction(error)) return 0
    throw new Unreadable(error.message || "count failed")
  }
  return count ?? 0
}

async function sumCost(db: AiDb, table: string, creatorId: string, since: string): Promise<number> {
  const { data, error } = await db.from(table).select("cost_usd").eq("creator_id", creatorId).gte("created_at", since)
  if (error) {
    if (missingFunction(error) || /cost_usd/.test(error.message ?? "")) return 0
    throw new Unreadable(error.message || "sum failed")
  }
  return ((data as { cost_usd?: number | string | null }[] | null) ?? []).reduce((s, r) => s + (Number(r.cost_usd) || 0), 0)
}

/** BEFORE PART 483: the month's usage from the rows each kind of run leaves. Throws Unreadable. */
async function legacyUsage(db: AiDb, creatorId: string, now: Date): Promise<{ edits: number; cost: number }> {
  const { start } = aiPeriod(now)
  const [codeRuns, themeRuns, jobs, codeCost, jobCost] = await Promise.all([
    countRows(db, "site_agent_runs", creatorId, start, true),
    countRows(db, "storelib_ai_runs", creatorId, start, true),
    countRows(db, "ai_site_jobs", creatorId, start, false),
    sumCost(db, "site_agent_runs", creatorId, start),
    sumCost(db, "ai_site_jobs", creatorId, start),
  ])
  return { edits: codeRuns + themeRuns + jobs, cost: codeCost + jobCost }
}

/** The month's usage, for the AI screens and the billing page. Null when it could not be read. */
export async function readAiUsage(db: AiDb, creatorId: string, now: Date = new Date()): Promise<AiUsage | null> {
  const plan = await aiPlanOf(db, creatorId)
  if (!plan) return null
  const { period } = aiPeriod(now)
  if (db.rpc) {
    try {
      const { data, error } = await db.rpc("ai_usage_summary", { p_creator: creatorId, p_period: period })
      if (!error && data && typeof data === "object") {
        const d = data as { edits?: number; cost?: number | string }
        return aiUsageFrom(plan, Number(d.edits) || 0, Number(d.cost) || 0, now, "ledger")
      }
      if (error && !missingFunction(error)) return null
    } catch {
      return null
    }
  }
  try {
    const l = await legacyUsage(db, creatorId, now)
    return aiUsageFrom(plan, l.edits, l.cost, now, "legacy")
  } catch {
    return null
  }
}

export type AiReservation =
  | { ok: true; id: string | null; usage: AiUsage }
  | { ok: false; status: 429 | 503; code: "ai_quota" | "ai_cost_cap" | "ai_unavailable"; error: string; usage: AiUsage | null }

export const AI_USAGE_UNREADABLE = "Storelib AI could not check your usage just now, so nothing was started. Try again in a moment."

const unavailable = (usage: AiUsage | null = null): AiReservation => ({ ok: false, status: 503, code: "ai_unavailable", error: AI_USAGE_UNREADABLE, usage })

/**
 * Takes one AI edit for this creator, before the model is reached. `key`
 * makes a retry of the same request the same reservation (never two edits).
 * `kind` says what it was for (theme_agent, code_site, ai_job, ...).
 */
export async function reserveAiEdit(db: AiDb, creatorId: string, opts: { kind: string; key?: string | null; now?: Date }): Promise<AiReservation> {
  const now = opts.now ?? new Date()
  const plan = await aiPlanOf(db, creatorId)
  if (!plan) return unavailable()
  const { editsLimit, costCapUsd } = aiAllowance(plan)
  const { period } = aiPeriod(now)
  if (db.rpc) {
    try {
      const { data, error } = await db.rpc("ai_usage_reserve", {
        p_creator: creatorId,
        p_period: period,
        p_edit_limit: editsLimit,
        p_cost_cap: costCapUsd,
        p_kind: opts.kind.slice(0, 40),
        p_key: opts.key ? String(opts.key).slice(0, 200) : null,
      })
      if (!error && data && typeof data === "object") {
        const d = data as { ok?: boolean; id?: string | null; edits?: number; cost?: number | string; reason?: string }
        const usage = aiUsageFrom(plan, Number(d.edits) || 0, Number(d.cost) || 0, now, "ledger")
        if (d.ok) return { ok: true, id: d.id ?? null, usage }
        const reason = d.reason === "cost" ? "cost" : "edits"
        return { ok: false, status: 429, code: reason === "cost" ? "ai_cost_cap" : "ai_quota", error: aiRefusalMessage(usage, reason), usage }
      }
      if (error && !missingFunction(error)) {
        console.warn("[ai usage] reserve failed, nothing started", { code: error.code })
        return unavailable()
      }
    } catch {
      return unavailable()
    }
  }
  /* Before part 483: the same limits on the rows runs leave. */
  let legacy: { edits: number; cost: number }
  try {
    legacy = await legacyUsage(db, creatorId, now)
  } catch {
    return unavailable()
  }
  const usage = aiUsageFrom(plan, legacy.edits, legacy.cost, now, "legacy")
  if (usage.editsUsed >= usage.editsLimit) return { ok: false, status: 429, code: "ai_quota", error: aiRefusalMessage(usage, "edits"), usage }
  if (usage.costCapReached) return { ok: false, status: 429, code: "ai_cost_cap", error: aiRefusalMessage(usage, "cost"), usage }
  return { ok: true, id: null, usage }
}

/**
 * How a reserved edit ended: `kept` (it ran), `refunded` (it failed and
 * changed nothing; it does not count, its cost still does), `released` (it
 * ran on the creator's own key; neither counts). Never throws; a reservation
 * from before part 483 (id null) has nothing to settle.
 */
export async function settleAiEdit(db: AiDb, creatorId: string, id: string | null, outcome: { result: "kept" | "refunded" | "released"; costUsd?: number }): Promise<void> {
  if (!id || !db.rpc) return
  const status = outcome.result === "kept" ? "settled" : outcome.result
  const cost = outcome.result === "released" ? 0 : Math.max(0, Number(outcome.costUsd) || 0)
  try {
    const { error } = await db.rpc("ai_usage_settle", { p_creator: creatorId, p_ref: id, p_status: status, p_cost: Math.round(cost * 1e6) / 1e6 })
    if (error) console.warn("[ai usage] settle failed", { code: error.code })
  } catch {
    /* The reservation stands as an edit: the conservative answer. */
  }
}

/**
 * The cost so far of a long job (Start with AI, an AI edit or redesign job),
 * recorded as it grows (ai_usage_job_cost, part 483: the creator is read from
 * the job's own row). It counts toward the cost cap, never as an edit (the
 * job's edit was reserved when it started). Never throws.
 */
export async function recordAiJobCost(db: AiDb, jobId: string, costUsd: number): Promise<void> {
  if (!db.rpc || !jobId || !(costUsd > 0)) return
  try {
    await db.rpc("ai_usage_job_cost", { p_job: jobId, p_cost: Math.round(costUsd * 1e6) / 1e6 })
  } catch {
    /* before part 483, or a database hiccup: the job's own cost_usd is still counted by the legacy reading */
  }
}

/** Whether Storelib AI has reached this month's cost cap for this creator (a long job checks before each turn). False when unreadable: the turn's own reservation already passed. */
export async function aiCostCapReached(db: AiDb, creatorId: string, now: Date = new Date()): Promise<string | null> {
  const usage = await readAiUsage(db, creatorId, now)
  return usage?.costCapReached ? aiRefusalMessage(usage, "cost") : null
}
