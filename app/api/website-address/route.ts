import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { effectiveHandle, handleProblem, normalizeHandle } from "@/lib/website-builder/site-address"
import { handleTakenFor, websiteHandleOf } from "@/lib/website-builder/site-address-data"
import { revalidatePublishedSite } from "@/lib/website-builder/published-site"
import { routeUser, signedOutOrRetry } from "@/lib/auth/route-user"
import { actingStoreRead, NO_ACCESS } from "@/lib/team/server"
import { permits } from "@/lib/team/permissions"
import { DOMAIN_READ_AREAS } from "@/lib/custom-domains/owner"

/* Said in English as the route's other answers are. i18n-ignore-start */
const DOMAINS_OWNER_ONLY_ADDRESS = "Only the store's owner can change the website's address."
/* i18n-ignore-end */

/**
 * ===========================================================================
 *  THE WEBSITE'S NAME ON STORELIB: READ IT, CHANGE IT
 * ===========================================================================
 * GET  → { handle, username, own }: the name the website is at, the
 *        creator's username, and whether the name is one they chose.
 * POST { handle } → the same, after the change. The username itself is
 *        allowed, and means "go back to my username".
 *
 * Only the signed-in creator's own website, found from their session and
 * never from the request. The name is checked the way the page checks it
 * (lib/website-builder/site-address) and then checked free; the database's
 * unique index settles two people choosing the same name at once. The name
 * the website had before is kept in the history, still answering for it,
 * so a link already given out keeps working and nobody else can take it.
 */

/*
  WHOSE WEBSITE (round 87). This read the signed in account's own creator row,
  so a team member working in a store saw their own website's address in the
  store's Website settings, and "Change address" renamed their own website.
  Now a member reads the store's address (the store the team cookie names,
  checked against the database), and changing it is the owner's, as
  connecting a domain is (lib/custom-domains/owner).
*/
type Me = { creatorId: string; username: string; member: boolean }

async function owner(): Promise<Me | NextResponse | null> {
  const who = await routeUser({ fresh: true })
  const user = who.kind === "user" ? who.user : null
  if (!user) return null
  const admin = createAdminClient()
  const { acting, failed } = await actingStoreRead(admin, user.id)
  if (failed) return NextResponse.json({ error: "Storelib could not reach your store just now. Try again in a moment." }, { status: 503 })
  if (acting) {
    if (!DOMAIN_READ_AREAS.some((area) => permits(acting.permissions, area))) return NextResponse.json({ error: NO_ACCESS }, { status: 403 })
    const { data: store } = await admin.from("creators").select("id, user_id").eq("id", acting.creatorId).maybeSingle()
    const row = store as { id: string; user_id: string | null } | null
    if (!row?.user_id) return null
    const { data: profile } = await admin.from("profiles").select("username").eq("id", row.user_id).maybeSingle()
    return { creatorId: row.id, username: String((profile as { username?: string } | null)?.username ?? ""), member: true }
  }
  const supabase = await createClient()
  const { data: creator } = await supabase.from("creators").select("id").eq("user_id", user.id).maybeSingle()
  if (!creator) return null
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle()
  return { creatorId: (creator as { id: string }).id, username: String((profile as { username?: string } | null)?.username ?? ""), member: false }
}

export async function GET() {
  const me = await owner()
  if (me instanceof NextResponse) return me
  if (!me) return signedOutOrRetry(NextResponse.json({ error: "Sign in first." }, { status: 401 }))
  const own = await websiteHandleOf(me.creatorId)
  return NextResponse.json({ handle: effectiveHandle(own, me.username), username: me.username, own: Boolean(own) })
}

export async function POST(request: Request) {
  const me = await owner()
  if (me instanceof NextResponse) return me
  if (!me) return signedOutOrRetry(NextResponse.json({ error: "Sign in first." }, { status: 401 }))
  if (me.member) return NextResponse.json({ error: DOMAINS_OWNER_ONLY_ADDRESS }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as { handle?: unknown }
  const wanted = normalizeHandle(typeof body.handle === "string" ? body.handle : "")
  const problem = handleProblem(wanted)
  if (problem) return NextResponse.json({ error: problem }, { status: 400 })

  const admin = createAdminClient()
  const before = await websiteHandleOf(me.creatorId, admin)
  const current = effectiveHandle(before, me.username)
  if (wanted === current) return NextResponse.json({ handle: current, username: me.username, own: Boolean(before) })

  const taken = await handleTakenFor(wanted, me.creatorId, admin)
  if (taken) return NextResponse.json({ error: taken }, { status: 409 })

  /* The name it had keeps answering for this website. */
  if (before) {
    const { error } = await admin.from("website_address_history").upsert({ handle: before, creator_id: me.creatorId, retired_at: new Date().toISOString() }, { onConflict: "handle" })
    if (error && /relation .* does not exist|schema cache/i.test(error.message)) {
      return NextResponse.json({ error: "Changing the website's address is not switched on yet." }, { status: 503 })
    }
  }

  const backToUsername = wanted === me.username.toLowerCase()
  const { error } = backToUsername
    ? await admin.from("website_addresses").delete().eq("creator_id", me.creatorId)
    : await admin.from("website_addresses").upsert({ creator_id: me.creatorId, handle: wanted, updated_at: new Date().toISOString() }, { onConflict: "creator_id" })
  if (error) {
    if (/relation .* does not exist|schema cache/i.test(error.message)) {
      return NextResponse.json({ error: "Changing the website's address is not switched on yet." }, { status: 503 })
    }
    if (error.code === "23505") return NextResponse.json({ error: "That name was just taken." }, { status: 409 })
    return NextResponse.json({ error: "Could not change the address." }, { status: 500 })
  }
  /* A name it is moving back to is its own again, not a retired one. */
  await admin.from("website_address_history").delete().eq("handle", wanted).eq("creator_id", me.creatorId)

  await revalidatePublishedSite(me.creatorId)
  return NextResponse.json({ handle: wanted, username: me.username, own: !backToUsername })
}
