import { redirect } from "next/navigation"

/**
 * Billing is a TAB now, not a page.
 *
 * It used to be this route: a full navigation with a route-level skeleton,
 * arriving with its own copy of the settings tab bar underneath the real
 * one. This stays so that a bookmark, an email link, or a Stripe return URL
 * still lands somewhere sensible — it just lands on the tab.
 *
 * The few parameters a return from Stripe carries come along (wave 19): the
 * checkout's session id, so the tab asks the server what happened
 * (app/api/billing/checkout/status), and the old success / canceled marks.
 * Anything else is dropped.
 */
const CARRIED = ["checkout", "session_id", "success", "canceled", "setup_success"] as const

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams
  const out = new URLSearchParams({ tab: "billing" })
  for (const key of CARRIED) {
    const v = params?.[key]
    const value = Array.isArray(v) ? v[0] : v
    if (typeof value === "string" && value.length <= 300 && /^[A-Za-z0-9_\-]*$/.test(value)) out.set(key, value)
  }
  redirect(`/app/settings?${out.toString()}`)
}
