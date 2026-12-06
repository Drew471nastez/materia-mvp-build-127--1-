import "server-only"

import { codeDefaultFeeConfig, CODE_FEE_RULE_VERSION } from "./defaults"
import type { StorelibFeeConfig } from "./types"

type Row = {
  id: string
  version_key: string
  status: string
  effective_at: string
  created_at: string
  created_by: string
  config: StorelibFeeConfig
  change_summary: string | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

let cached: { at: number; config: StorelibFeeConfig; source: "database" | "code" } | null = null
const TTL_MS = 30_000

function missingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  const code = String(error?.code ?? "")
  return code === "PGRST205" || /does not exist/i.test(String(error?.message ?? ""))
}

/**
 * WHICH FEE RULES CHECKOUT USES (wave 19: the code is authoritative).
 *
 * The active row of storelib_fee_rule_versions is used ONLY when its
 * version_key is the code's own version (CODE_FEE_RULE_VERSION). Any other
 * active row (the v5 physical-rates version, or anything older) is ignored
 * and the code's rules apply, so an old stored version can never quietly keep
 * old rates after a deploy. Run-now part 478 writes and activates the code's
 * version, after which the row and the code say the same.
 *
 * Even then, the money-shaping parts the code owns are kept from the code:
 * the plan rates, the pass-through flag and the charge currencies. A stored
 * row can only say the same thing, never more.
 */
export function authoritativeFeeConfig(row: { version_key?: string | null; config?: StorelibFeeConfig | null } | null | undefined): { config: StorelibFeeConfig; source: "database" | "code" } {
  const code = codeDefaultFeeConfig()
  if (!row || row.version_key !== CODE_FEE_RULE_VERSION || !row.config) return { config: code, source: "code" }
  return { config: { ...code, versionKey: CODE_FEE_RULE_VERSION }, source: "database" }
}

export async function loadActiveFeeConfig(db: Db): Promise<{ config: StorelibFeeConfig; source: "database" | "code" }> {
  const now = Date.now()
  if (cached && now - cached.at < TTL_MS) return { config: cached.config, source: cached.source }

  try {
    const { data, error } = await db
      .from("storelib_fee_rule_versions")
      .select("id, version_key, status, effective_at, created_at, created_by, config, change_summary")
      .eq("status", "active")
      .maybeSingle()
    if (error && missingTable(error)) return { config: codeDefaultFeeConfig(), source: "code" }
    if (error || !data) return { config: codeDefaultFeeConfig(), source: "code" }
    const chosen = authoritativeFeeConfig(data as Row)
    if (chosen.source === "code" && (data as Row).version_key !== CODE_FEE_RULE_VERSION) {
      console.warn("[fees] The active stored fee version is not the code's; the code's rules apply.", { stored: (data as Row).version_key, code: CODE_FEE_RULE_VERSION })
    }
    cached = { at: now, config: chosen.config, source: chosen.source }
    return chosen
  } catch {
    return { config: codeDefaultFeeConfig(), source: "code" }
  }
}

export function clearActiveFeeConfigCache() {
  cached = null
}

export async function listFeeVersions(db: Db, limit = 20): Promise<Row[] | null> {
  try {
    const { data, error } = await db
      .from("storelib_fee_rule_versions")
      .select("id, version_key, status, effective_at, created_at, created_by, config, change_summary")
      .order("created_at", { ascending: false })
      .limit(limit)
    if (error && missingTable(error)) return null
    if (error) return null
    return (data as Row[]) ?? []
  } catch {
    return null
  }
}

export async function getDraftFeeVersion(db: Db): Promise<Row | null> {
  try {
    const { data, error } = await db
      .from("storelib_fee_rule_versions")
      .select("id, version_key, status, effective_at, created_at, created_by, config, change_summary")
      .eq("status", "draft")
      .maybeSingle()
    if (error && missingTable(error)) return null
    if (error || !data) return null
    return data as Row
  } catch {
    return null
  }
}
