import "server-only"

/**
 * WHO IS ASKING, READ FROM THE SESSION ON THE SERVER.
 *
 * Every domains route starts here. The user comes from the session cookie
 * (supabase.auth.getUser, which asks Supabase rather than trusting the
 * cookie), the creator row from that user, and only then the service role
 * client that writes. Nothing a browser sends names whose domains these are.
 *
 * A TEAM MEMBER WORKING IN A STORE (round 87). This read the signed in
 * account's own creator row whatever store they worked in, so a member with
 * Website saw their own account's domains in the store's Publish panel and
 * Website settings, and "Add domain" there connected the domain to their own
 * account. Now a member reads the store's domains (the store the team cookie
 * names, checked against the database by lib/team/server actingStore), and
 * connecting, moving, removing or checking one stays the owner's: refused,
 * never done on the member's own account in its place.
 */
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { authUnavailableResponse, routeUser } from "@/lib/auth/route-user"
import { createAdminClient } from "@/lib/supabase/admin"
import { permits, type TeamPermission } from "@/lib/team/permissions"
import { actingStoreRead, NO_ACCESS, type ActingStore } from "@/lib/team/server"

export type Owner = {
  /** The account the store belongs to: its creator page and its public names are this account's. */
  userId: string
  creatorId: string
  username: string | null
  admin: ReturnType<typeof createAdminClient>
  /** The signed in person, the owner or a member working in the store. Rate limits count this one. */
  actorId: string
  /** A member working in the store: they read its domains, and only the owner changes them. */
  ownerOnly: boolean
}

/** The areas whose screens show a member the store's domains. */
export const DOMAIN_READ_AREAS: readonly TeamPermission[] = ["website", "creator_pages", "onepage", "community", "settings"]

/* Said in English as the routes' other answers are. i18n-ignore-start */
export const DOMAINS_OWNER_ONLY = "Only the store's owner can connect or change its domains."
const UNREACHABLE = "Storelib could not reach your store just now. Try again in a moment."
/* i18n-ignore-end */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export type DomainStore =
  | { kind: "store"; userId: string; creatorId: string; username: string | null }
  | { kind: "denied"; error: string }
  | { kind: "none" }
  | { kind: "unreachable" }

/** The database half, for the suite: the store a member works in, for a read; any change is refused. */
export async function memberDomainStore(admin: Db, acting: ActingStore, opts: { read?: boolean }): Promise<DomainStore> {
  if (!opts.read) return { kind: "denied", error: DOMAINS_OWNER_ONLY }
  if (!DOMAIN_READ_AREAS.some((area) => permits(acting.permissions, area))) return { kind: "denied", error: NO_ACCESS }
  const { data, error } = await admin.from("creators").select("id, user_id").eq("id", acting.creatorId).maybeSingle()
  if (error) return { kind: "unreachable" }
  const row = data as { id: string; user_id: string | null } | null
  if (!row?.user_id) return { kind: "none" }
  const { data: profile } = await admin.from("profiles").select("username").eq("id", row.user_id).maybeSingle()
  return { kind: "store", userId: row.user_id, creatorId: row.id, username: (profile as { username?: string | null } | null)?.username ?? null }
}

export async function domainOwner(opts: { read?: boolean } = {}): Promise<Owner | NextResponse> {
  /* Bounded, retried with backoff; a 503 with Try again when Supabase Auth did not answer, a 401 only for its nobody (lib/auth/route-user). A read-only GET passes read: true (round 49). */
  const who = await routeUser()
  if (who.kind === "unavailable") return authUnavailableResponse()
  if (who.kind !== "user") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const user = who.user
  const admin = createAdminClient()

  /* Which store: the membership read failing is a 503, never the member's own account's domains in the store's place. */
  const { acting, failed } = await actingStoreRead(admin, user.id)
  if (failed) return NextResponse.json({ error: UNREACHABLE }, { status: 503 })
  if (acting) {
    const found = await memberDomainStore(admin, acting, opts)
    if (found.kind === "denied") return NextResponse.json({ error: found.error }, { status: 403 })
    if (found.kind === "unreachable") return NextResponse.json({ error: UNREACHABLE }, { status: 503 })
    if (found.kind === "none") return NextResponse.json({ error: "Creator not found" }, { status: 404 })
    return { userId: found.userId, creatorId: found.creatorId, username: found.username, admin, actorId: user.id, ownerOnly: true }
  }

  const supabase = await createClient()
  const [{ data: creator }, { data: profile }] = await Promise.all([
    supabase.from("creators").select("id").eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("username").eq("id", user.id).maybeSingle(),
  ])
  if (!creator) return NextResponse.json({ error: "Creator not found" }, { status: 404 })

  return {
    userId: user.id,
    creatorId: (creator as { id: string }).id,
    username: (profile as { username?: string | null } | null)?.username ?? null,
    admin,
    actorId: user.id,
    ownerOnly: false,
  }
}
