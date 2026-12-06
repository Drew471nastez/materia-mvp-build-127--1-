/**
 * GET /api/entitlements: what the signed in person's store may do on its plan
 * now (wave 19), for the settings screens that show a switch or a limit:
 * the plan, whether it may remove Storelib branding, connect a domain, show
 * the paid membership badge, and the website limit. Decided on the server
 * from the creator row (past_due keeps the paid plan; canceled and expired
 * read as Free); a screen only DRAWS from this, every route decides again.
 */
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { routeUser, authUnavailableResponse } from "@/lib/auth/route-user"
import { PLAN_CONFIG, UPGRADE_PATH } from "@/lib/billing/plan-config"
import { websitePlanOf } from "@/lib/website-builder/library-limit"
import { areaStore } from "@/lib/team/areas"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const who = await routeUser()
  if (who.kind === "unavailable") return authUnavailableResponse()
  if (who.kind !== "user") return NextResponse.json({ error: "Sign in" }, { status: 401 })
  const own = await createClient()
  /* Whose store: the person's own, or the store a team member works in (website area). */
  const found = await areaStore(own, who.user.id, "website")
  if (found.kind !== "store") return NextResponse.json({ error: "No store" }, { status: found.kind === "unreachable" ? 503 : 404 })
  const plan = await websitePlanOf(createAdminClient(), found.creatorId)
  if (!plan) return NextResponse.json({ error: "Could not read your plan just now." }, { status: 503 })
  const c = PLAN_CONFIG[plan]
  return NextResponse.json(
    {
      plan: c.publicId,
      planName: c.name,
      removeBranding: c.removeBranding,
      customDomain: c.customDomain,
      paidBadge: c.paidBadge,
      maxSites: c.maxSites,
      upgradeUrl: plan === "pro" ? null : UPGRADE_PATH,
    },
    { headers: { "cache-control": "no-store" } },
  )
}
