/**
 * GET /api/ai/usage: this month's Storelib AI edits for the store the signed
 * in person works in (wave 19, lib/ai-usage/quota.ts): used, the plan's
 * limit, what is left and when it starts again. Read on the server from the
 * same count the AI routes enforce; never "unlimited". The cost cap is not
 * sent: it is a safety ceiling, not an allowance.
 */
import { NextResponse } from "next/server"
import { websiteCaller } from "@/lib/team/website"
import { createAdminClient } from "@/lib/supabase/admin"
import { readAiUsage, type AiDb } from "@/lib/ai-usage/quota"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const site = await websiteCaller({ read: true })
  if (site.error !== null) return NextResponse.json({ error: site.error }, { status: site.status })
  const usage = await readAiUsage(createAdminClient() as unknown as AiDb, site.creatorId)
  if (!usage) return NextResponse.json({ error: "Could not read your AI usage just now." }, { status: 503, headers: { "cache-control": "no-store" } })
  return NextResponse.json(
    {
      editsUsed: usage.editsUsed,
      editsLimit: usage.editsLimit,
      editsLeft: usage.editsLeft,
      resetsAt: usage.resetsAt,
      paused: usage.costCapReached,
    },
    { headers: { "cache-control": "no-store" } },
  )
}
