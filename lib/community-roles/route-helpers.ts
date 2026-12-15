import "server-only"
import { NextResponse } from "next/server"
import { routeUser } from "@/lib/auth/route-user"
import { authUserById, currentEmailIsVerified, normalisedEmail, type VerifiedEmailDb } from "@/lib/auth/verified-email"
import { createAdminClient } from "@/lib/supabase/admin"
import { platformOrigin } from "@/lib/onepage/return-address"
import { safeBack } from "./oauth-state"

export const NO_STORE = { "Cache-Control": "no-store" }

/** The signed in buyer with their address when it is proven; "anonymous"; or "unavailable" when Auth did not answer. */
export async function buyer(): Promise<{ userId: string; email: string | null } | "anonymous" | "unavailable"> {
  const who = await routeUser({ full: true })
  if (who.kind === "unavailable") return "unavailable"
  if (who.kind !== "user") return "anonymous"
  return buyerOf(who.user as BuyerUser, createAdminClient())
}

type BuyerUser = { id: string; email?: string | null; email_confirmed_at?: string | null; confirmed_at?: string | null }

/**
 * The address finds a guest's membership (lib/community-roles/access) only
 * when this account PROVED it, as the membership pages ask
 * (lib/memberships/viewer provenViewer). Supabase stamps email_confirmed_at
 * at sign up with nothing proven (Confirm email is off), so an account made
 * with somebody else's address read as confirmed and got the Discord role
 * and the Telegram chat of their guest membership (round 90). Any doubt is
 * "not proven": the buyer's own account rows still count.
 */
export async function buyerOf(u: BuyerUser, db: Parameters<typeof authUserById>[0] & VerifiedEmailDb): Promise<{ userId: string; email: string | null }> {
  const email = normalisedEmail(u.email)
  if (!email || !(u.email_confirmed_at || u.confirmed_at)) return { userId: u.id, email: null }
  try {
    const auth = await authUserById(db, u.id)
    const proven = !!auth && normalisedEmail(auth.email) === email && (await currentEmailIsVerified(db, auth))
    return { userId: u.id, email: proven ? email : null }
  } catch {
    return { userId: u.id, email: null }
  }
}

/** Back to a page on Storelib with a word on how it went (`discord=joined`, `telegram=error`). */
export function backTo(path: string | null, key: string, word: string, message?: string): NextResponse {
  const target = new URL(safeBack(path) ?? "/account/library", platformOrigin())
  target.searchParams.set(key, word)
  if (message) target.searchParams.set(`${key}_message`, message.slice(0, 200))
  const res = NextResponse.redirect(target.toString(), 303)
  res.headers.set("Cache-Control", "no-store")
  return res
}

export function signInFirst(request: Request): NextResponse {
  const url = new URL(request.url)
  const next = `${url.pathname}${url.search}`
  const res = NextResponse.redirect(`${platformOrigin()}/login?next=${encodeURIComponent(next)}`, 303)
  res.headers.set("Cache-Control", "no-store")
  return res
}

export const SETTINGS_PATH = (provider: "discord" | "telegram") => `/app/settings?tab=integrations&integration=${provider}`

/**
 * BACK WHERE IT STARTED (round 36, the owner: "when I connect it, it's a sub
 * page separately"). Connect Discord pressed on Discord's own page under
 * /app/integrations comes back to that page; from anywhere else (Settings ›
 * Integrations, or a browser that sends no Referer) to Settings as before.
 * Only this one fixed address is ever chosen, and only for a Referer on one
 * of this site's own origins: nothing from the Referer is copied.
 */
export const INTEGRATIONS_PAGE_PATH = "/app/integrations?integration=discord"
export function discordBackFor(referer: string | null, origins: readonly string[]): string {
  if (!referer) return SETTINGS_PATH("discord")
  try {
    const at = new URL(referer)
    if (origins.includes(at.origin) && at.pathname === "/app/integrations") return INTEGRATIONS_PAGE_PATH
  } catch {
    /* not an address: Settings, as before */
  }
  return SETTINGS_PATH("discord")
}
