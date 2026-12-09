import "server-only"

/**
 * A LONG AI JOB TAKES ONE EDIT WHEN IT STARTS (wave 19, lib/ai-usage/quota.ts).
 * Start with AI, an AI edit of a section, Redesign with AI, Start over and
 * Continue each make or revive an ai_site_jobs row whose turns run on the
 * server for minutes. One AI edit is reserved before the row is written, with
 * the press's own key, so the same press sent twice is one edit; its cost is
 * recorded as it grows (recordAiJobCost) and each turn stops once the month's
 * cost cap is reached (jobCostCapStop). A job answered by the creator's own
 * Claude key takes no edit.
 */
import { NextResponse } from "next/server"
import { aiCostCapReached, reserveAiEdit, type AiDb, type AiReservation } from "./quota"
import { reservationRef } from "./job-reservation"
import { resolveForCreator } from "@/lib/sites/agent/provider"
import { aiStaffRequest } from "./staff-server"

/** A job staff started: marked by the server when it made the job (never read from the browser). */
export function isStaffJob(options: unknown): boolean {
  return !!options && typeof options === "object" && (options as { aiStaff?: unknown }).aiStaff === true
}

/** Null when the job may start (an edit is reserved, or it runs on the creator's own key); otherwise the answer to send. */
export async function reserveJobEdit(db: AiDb, creatorId: string, key: string | null, deps: { own?: (creatorId: string) => Promise<boolean>; staff?: () => Promise<boolean>; reserved?: (ref: string | null) => void } = {}): Promise<NextResponse | null> {
  const own = await (deps.own ?? ((id: string) => resolveForCreator(id, { requested: "anthropic", tier: "strong" }).then((r) => !!r.own)))(creatorId).catch(() => false)
  if (own) return null
  /* Wave 20: Storelib staff (the admin session) testing the product are not counted (./staff-server.ts). */
  const staff = await (deps.staff ?? aiStaffRequest)().catch(() => false)
  const reserved = await reserveAiEdit(db, creatorId, { kind: "ai_job", key: key ? `ai-job:${key}` : null, staff })
  /* Round 85: the ledger reference, for the caller to keep on the job (./job-reservation.ts) so a failure that made nothing gives it back. */
  if (reserved.ok) {
    deps.reserved?.(reservationRef(reserved, key))
    return null
  }
  const refused = reserved as Extract<AiReservation, { ok: false }>
  return NextResponse.json({ error: refused.error, code: refused.code, usage: refused.usage }, { status: refused.status })
}

/**
 * Before a job's next turn: the month's cost cap. Reached, the job stops as
 * far as it got (everything made so far is kept) and says why; Continue can
 * take it on again next month or on the creator's own key. Null to go on.
 */
export async function jobCostCapStop(db: AiDb, creatorId: string, job: { options?: unknown; staff?: boolean } = {}): Promise<string | null> {
  /* A job staff started (options.aiStaff, written by the server only), or a request staff sent, is never stopped by the allowance. */
  if (job.staff || isStaffJob(job.options)) return null
  const own = await resolveForCreator(creatorId, { requested: "anthropic", tier: "strong" }).then((r) => !!r.own, () => false)
  if (own) return null
  return aiCostCapReached(db, creatorId)
}
