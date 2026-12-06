import "server-only"

/**
 * STORELIB STAFF ARE NOT COUNTED (wave 20). The one admin check there is
 * (the signed admin session cookie, lib/admin-blog-auth.ts, the same one
 * every /api/admin route asks for): a request that carries it is the owner or
 * staff testing the product, and the month's AI allowance neither counts nor
 * stops it. Read on the server only; nothing the browser sends but that
 * signed cookie can say it. A job started that way is marked (options.aiStaff,
 * never read from the browser) so its later turns, which run without a
 * cookie, are not stopped either.
 */
import { isAdminAuthenticated } from "@/lib/admin-blog-auth"

export async function aiStaffRequest(): Promise<boolean> {
  try {
    return await isAdminAuthenticated()
  } catch {
    return false
  }
}
