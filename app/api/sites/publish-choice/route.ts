/**
 * POST /api/sites/publish-choice { keep: string[] }: after a downgrade, the
 * code sites the owner wants to stay published (wave 19,
 * lib/sites/publish-allowance.ts). Only the owner's own published sites, at
 * most as many as the plan serves. It changes nothing on a site: it is the
 * order the public route serves them in once the grace period ends.
 */
import { type NextRequest, NextResponse } from "next/server"
import { routeCreatorId } from "@/lib/creators/current"
import { authUnavailableResponse, routeUser } from "@/lib/auth/route-user"
import { createAdminClient } from "@/lib/supabase/admin"
import { creatorPublishAllowance, forgetPublishAllowance, GRACE_TABLE } from "@/lib/sites/publish-allowance-server"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  const who = await routeUser()
  if (who.kind === "unavailable") return authUnavailableResponse()
  const creatorId = who.kind === "user" ? await routeCreatorId(who.user.id) : null
  if (creatorId === "unavailable") return authUnavailableResponse()
  if (!creatorId) return NextResponse.json({ error: "Only creators have sites." }, { status: 403 })

  const body = (await request.json().catch(() => null)) as { keep?: unknown } | null
  const asked = Array.isArray(body?.keep) ? body!.keep.filter((v): v is string => typeof v === "string" && UUID.test(v)) : null
  if (!asked) return NextResponse.json({ error: "Choose the sites to keep published." }, { status: 400 })

  const admin = createAdminClient()
  const now = await creatorPublishAllowance(admin, creatorId)
  if (!now) return NextResponse.json({ error: "Could not read your sites just now. Try again." }, { status: 503 })
  if (!now.tracked) return NextResponse.json({ error: "Choosing which sites stay published needs a database update (run-now part 482). Nothing is paused until then." }, { status: 409 })
  if (!now.over) return NextResponse.json({ ok: true, over: false })
  const published = new Set([...now.served, ...now.paused])
  /* Only the owner's own published sites, each once, at most as many as the plan serves. */
  const keep = [...new Set(asked.map((id) => id.toLowerCase()))].filter((id) => published.has(id)).slice(0, now.allowance)
  const { error } = await admin.from(GRACE_TABLE).update({ keep_site_ids: keep, updated_at: new Date().toISOString() }).eq("creator_id", creatorId)
  if (error) return NextResponse.json({ error: "Could not save your choice. Try again." }, { status: 500 })
  forgetPublishAllowance(creatorId)
  return NextResponse.json({ ok: true, keep, allowance: now.allowance, graceEndsAt: now.graceEndsAt })
}
