import { NextResponse } from "next/server"
import { pushRequestUser } from "@/lib/push/request-user"
import { authUnavailableResponse } from "@/lib/auth/route-user"
import { createAdminClient } from "@/lib/supabase/admin"
import { maskEmail } from "@/lib/privacy/mask-email"

/**
 * POST /api/push/register
 * Saves (or updates) a device push token for the authenticated user.
 *
 * Body: { token: string, platform: "ios" | "android" }
 */
export async function POST(req: Request) {
  console.log("[push/register] Request received")

  /* The cookie, or the app's own access token when the web view's cookie is missing (lib/push/request-user.ts). */
  const { user, via, authError, unavailable } = await pushRequestUser(req)

  console.log("[push/register] Auth user:", user ? `id=${user.id.slice(0, 8)}... email=${maskEmail(user.email)}${via === "bearer" ? " (bearer)" : ""}` : "null", authError ? `authError=${authError}` : "")

  if (!user && unavailable) return authUnavailableResponse()
  if (!user) {
    console.error("[push/register] Unauthorized — no session cookie and no valid bearer token")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const body = await req.json().catch((e: unknown) => {
    console.error("[push/register] Failed to parse JSON body:", e)
    return null
  })
  console.log("[push/register] Request body received, platform:", (body as { platform?: string })?.platform)

  if (!body) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const { token, platform } = body as { token?: string; platform?: string }

  if (!token || typeof token !== "string") {
    return NextResponse.json({ error: "Missing token" }, { status: 400 })
  }
  if (platform !== "ios" && platform !== "android") {
    return NextResponse.json({ error: "platform must be ios or android" }, { status: 400 })
  }

  const admin = createAdminClient()

  console.log(`[push/register] Upserting ${platform} token for user ${user.id.slice(0, 8)}...`)

  const { data: upsertData, error } = await admin
    .from("push_tokens")
    .upsert(
      {
        user_id: user.id,
        token,
        platform,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "token" }
    )
    .select()

  if (error) {
    console.error("[push/register] Insert/upsert failed:", error.message, error.details, error.hint)
    /* Round 85: our words, never the database's (they reached the phone's notification test as they came). The log above keeps them; a missing table (scripts/060_create_push_tokens.sql, run-now 23) is still told apart. */
    const missing = error.code === "42P01" || error.code === "PGRST205"
    return NextResponse.json({ error: missing ? "Phone notifications are not set up on Storelib yet." : "This phone was not saved. Try again." }, { status: missing ? 503 : 500 })
  }

  console.log(`[push/register] Insert/upsert SUCCESS`)
  return NextResponse.json({ ok: true })
}

/**
 * DELETE /api/push/register
 * Log out on this phone (lib/push/unregister.ts, r57): its token leaves the
 * signed in account, so the phone stops getting the account's pushes. Only
 * the session's own row is removed, never another account's.
 *
 * Body: { token: string }
 */
export async function DELETE(req: Request) {
  const { user, unavailable } = await pushRequestUser(req)
  if (!user && unavailable) return authUnavailableResponse()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { token?: unknown; all?: unknown } | null
  /* Log out everywhere: every phone and browser of this account, none of which is signed in any more. */
  const all = body?.all === true
  const token = typeof body?.token === "string" ? body.token : ""
  if (!all && (!token || token.length > 4096)) return NextResponse.json({ error: "Missing token" }, { status: 400 })
  const rows = createAdminClient().from("push_tokens").delete().eq("user_id", user.id)
  const { data, error } = await (all ? rows : rows.eq("token", token)).select("id")
  if (error) {
    console.error("[push/register] delete failed:", error.message)
    return NextResponse.json({ error: "Failed to remove token" }, { status: 500 })
  }
  return NextResponse.json({ ok: true, removed: Array.isArray(data) ? data.length : 0 })
}
