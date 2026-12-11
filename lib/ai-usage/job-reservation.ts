/**
 * Round 85: THE EDIT A LONG JOB RESERVED, GIVEN BACK WHEN IT FAILS HAVING MADE NOTHING.
 *
 * A long AI job (Start with AI, an AI edit, Redesign, Continue) reserves one AI edit before its row is written
 * (./jobs-server.ts reserveJobEdit). The reservation was never settled, so a job that failed without changing
 * anything still used one of the month's edits. Its ledger reference is now kept on the job row, and when the
 * runner ends the job as failed with nothing made, the edit is settled as refunded (./quota.ts settleAiEdit: it no
 * longer counts as an edit; the job's cost still counts toward the cost cap through its own job-cost row).
 *
 * The reference lives in ai_site_jobs.ai_reservation, a nullable column added by SQL that has to be run by hand:
 *
 *   ALTER TABLE public.ai_site_jobs ADD COLUMN IF NOT EXISTS ai_reservation text;
 *   notify pgrst, 'reload schema';
 *
 * Until it exists both functions here do nothing: the write is refused by the database and ignored, the read
 * answers an error and nothing is settled. Neither ever throws.
 */
import { settleAiEdit, type AiDb, type AiReservation } from "./quota"

export const JOB_RESERVATION_COLUMN = "ai_reservation"
const JOBS = "ai_site_jobs"

/** What ai_usage_settle finds the reservation by: its ledger id, else the key it was reserved under. Null when nothing was counted. */
export function reservationRef(reserved: AiReservation, key: string | null): string | null {
  if (!reserved.ok || reserved.uncounted) return null
  return reserved.id ?? (key ? `ai-job:${key}` : null)
}

/** Keeps the reservation's reference on the job. Does nothing before the column exists. */
export async function rememberJobReservation(db: AiDb, jobId: string, ref: string | null): Promise<void> {
  if (!ref || !jobId) return
  try {
    await db.from(JOBS).update({ [JOB_RESERVATION_COLUMN]: ref }).eq("id", jobId)
  } catch {
    /* the column is not there yet, or a hiccup: the edit stays counted, as before */
  }
}

/** Settles the job's reserved edit as refunded. Does nothing before the column exists, or for a job with no reference. */
export async function refundJobEdit(db: AiDb, jobId: string): Promise<void> {
  try {
    const { data, error } = await db.from(JOBS).select(`creator_id, ${JOB_RESERVATION_COLUMN}`).eq("id", jobId).maybeSingle()
    const row = data as { creator_id?: string; ai_reservation?: string | null } | null
    if (error || !row?.creator_id || !row.ai_reservation) return
    await settleAiEdit(db, row.creator_id, row.ai_reservation, { result: "refunded", costUsd: 0 })
  } catch {
    /* the edit stays counted: the conservative answer */
  }
}

/**
 * Round 89: an edit reserved for a job whose row never went in (the website already has a live job, or the insert
 * failed) is given back at once. Only for a reservation under a key the server made for this press alone: a key the
 * browser sends again would find the refunded reservation and run free. Never throws.
 */
export async function releaseUnstartedEdit(db: AiDb, creatorId: string, ref: string | null): Promise<void> {
  if (!ref) return
  await settleAiEdit(db, creatorId, ref, { result: "refunded", costUsd: 0 })
}
