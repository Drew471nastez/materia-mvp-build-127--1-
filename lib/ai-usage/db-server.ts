import "server-only"

/**
 * The AI usage ledger's client (wave 19, lib/ai-usage/quota.ts). The ledger
 * and its functions (run-now part 483) are the service role's only, so the
 * reservation is written with it; a route that reads the creator's own rows
 * (their store, their products) keeps using the creator's own client for
 * those, and never this one.
 */
import { createAdminClient } from "@/lib/supabase/admin"
import type { AiDb } from "./quota"

export function aiUsageDb(): AiDb {
  return createAdminClient() as unknown as AiDb
}
