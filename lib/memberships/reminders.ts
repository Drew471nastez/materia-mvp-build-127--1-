import "server-only"

/**
 * ===========================================================================
 *  WHAT THE SCHEDULED JOB DOES FOR MEMBERSHIPS
 * ===========================================================================
 * /api/cron/memberships, every fifteen minutes:
 *
 *   RENEWAL REMINDERS. A member renewing in the next few days (three for a
 *   month, seven for a year: state.ts reminderLeadDays) is told once for
 *   that period. The key is the membership and the period end, so a run
 *   every fifteen minutes still sends one, and the next period gets its own.
 *   A trial ending is a renewal too: its first payment.
 *
 *   HALF STARTED CHECKOUTS. A membership that never got past its first
 *   payment is left by Stripe to expire after a day. A free trial whose card
 *   was never saved would instead run to its end, so after a day it is
 *   cancelled here, and the row follows. Decided from Stripe as it is now
 *   (state.ts abandonedCheckout): a trial with a card on the subscription
 *   or the customer is never cancelled, only synced.
 *
 *   ACCESS THAT RAN OUT. Access is decided when it is read (grantsAccess), so
 *   nothing needs to run for a page to be right. The products a membership
 *   included are library rows, though, and those are taken back here for a
 *   member whose past due grace has passed while Stripe is still retrying.
 *
 *   UPDATE EMAILS still waiting (lib/memberships/update-email.ts).
 */
import { stripe } from "@/lib/stripe"
import type Stripe from "stripe"
import { abandonedCheckout, grantsAccess, reminderLeadDays, trialNeedsCustomerCheck } from "./state"
import { notice, retrieveSubscription, revokeIncluded, syncSubscription } from "./sync"
import { sendPendingPostEmails } from "./update-email"
import { MEMBERSHIP_COLUMNS, tableMissing, type Db, type MembershipRow } from "./server"

const DAY_MS = 86_400_000

export interface MembershipJobSummary {
  available: boolean
  reminders: number
  abandoned: number
  /** Rows the job found incomplete whose subscription Stripe has as paid, or as a trial with a card: synced, not cancelled. */
  kept: number
  graceEnded: number
  emails: { sent: number; skipped: number; failed: number; left: boolean }
}

/**
 * Whether the customer has a default card Stripe would charge at a trial's
 * end. A customer Stripe deleted has none. A read that fails throws, and the
 * row is left for the next run: never a cancel on a guess.
 */
async function customerDefaultCard(customer: string | Stripe.Customer | Stripe.DeletedCustomer | null): Promise<boolean> {
  if (!customer) return false
  const c = typeof customer === "string" ? await stripe.customers.retrieve(customer) : customer
  if ((c as Stripe.DeletedCustomer).deleted) return false
  const live = c as Stripe.Customer
  return Boolean(live.invoice_settings?.default_payment_method || live.default_source)
}

/**
 * The outbox keys among these that are recorded already (lib/notify/outbox emit, notification_events.event_key),
 * read a hundred at a time. A read that fails counts nothing as recorded: emit's own key still sends each once.
 */
async function recordedKeys(admin: Db, keys: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  for (let i = 0; i < keys.length; i += 100) {
    try {
      const { data, error } = await admin.from("notification_events").select("event_key").in("event_key", keys.slice(i, i + 100))
      if (error) return found
      for (const r of (data as { event_key: string }[] | null) ?? []) found.add(r.event_key)
    } catch {
      return found
    }
  }
  return found
}

export async function runMembershipJobs(admin: Db, opts: { now?: number; budgetMs: number }): Promise<MembershipJobSummary> {
  const now = opts.now ?? Date.now()
  const started = Date.now()
  const summary: MembershipJobSummary = { available: true, reminders: 0, abandoned: 0, kept: 0, graceEnded: 0, emails: { sent: 0, skipped: 0, failed: 0, left: false } }

  /*
    Renewing soon: up to a week ahead covers both leads; each row is checked against its own. The soonest first.
    A MEMBER ALREADY TOLD IS SKIPPED BEFORE ANYTHING IS READ FOR THEM (round 88). Every run used to call notice()
    for every member in the window, told or not: about a dozen reads each (the store's name, brand, words,
    language) and an outbox write its key then dropped, with no look at the clock. A member renewing in three days
    was gone over about 290 times, and with a few hundred in the window the step outlasted the function, so the
    half started checkouts, the past grace removals and the update emails below never ran. The keys already in
    the outbox are read in one go, and the step stops at a third of the budget; what is left is the next run's.
  */
  const { data: renewing, error } = await admin
    .from("memberships")
    .select(MEMBERSHIP_COLUMNS)
    .in("status", ["active", "trialing"])
    .eq("cancel_at_period_end", false)
    .gt("current_period_end", new Date(now).toISOString())
    .lte("current_period_end", new Date(now + 7 * DAY_MS).toISOString())
    .order("current_period_end", { ascending: true })
    .limit(2000)
  if (tableMissing(error)) return { ...summary, available: false }
  const due = ((renewing as MembershipRow[] | null) ?? []).filter((row) => {
    const end = Date.parse(row.current_period_end || "")
    return Number.isFinite(end) && end - now <= reminderLeadDays(row.billing_interval) * DAY_MS
  })
  const reminderKey = (row: MembershipRow) => `membership:${row.id}:renewal:${row.current_period_end}`
  const told = await recordedKeys(admin, due.map(reminderKey))
  for (const row of due) {
    if (Date.now() - started > opts.budgetMs / 3) break
    const key = reminderKey(row)
    if (told.has(key)) continue
    await notice(admin, row, "membership.renewal_upcoming", key, { periodEnd: row.current_period_end })
    summary.reminders++
  }

  /*
    A day old and still waiting for its first payment or card. Our row can
    be behind Stripe (a missed webhook, a sync that failed): the decision is
    made from Stripe's subscription as it is now, with its card and setup
    intent, and for a trial from the customer's default card too
    (state.ts abandonedCheckout). One that is not abandoned is synced, so
    the row catches up and is not looked at again.
  */
  const { data: stale } = await admin
    .from("memberships")
    .select("id, stripe_subscription_id")
    .eq("status", "incomplete")
    .lt("created_at", new Date(now - DAY_MS).toISOString())
    .limit(100)
  for (const row of (stale as { id: string; stripe_subscription_id: string }[] | null) ?? []) {
    if (Date.now() - started > opts.budgetMs / 2) break
    try {
      const sub = await retrieveSubscription(row.stripe_subscription_id)
      const customerHasCard = trialNeedsCustomerCheck(sub as never) ? await customerDefaultCard(sub.customer) : null
      if (abandonedCheckout(sub as never, customerHasCard)) {
        await stripe.subscriptions.cancel(sub.id)
        await syncSubscription(admin, row.stripe_subscription_id)
        summary.abandoned++
      } else {
        await syncSubscription(admin, row.stripe_subscription_id, { subscription: sub })
        summary.kept++
      }
    } catch (e) {
      console.warn("[memberships] a half started checkout was not closed:", e instanceof Error ? e.message : e)
    }
  }

  /* Past due beyond the grace, or cancelled with the period over and Stripe's end not in yet: what the membership included leaves the library. */
  const [{ data: pastDue }, { data: lapsed }] = await Promise.all([
    admin.from("memberships").select(MEMBERSHIP_COLUMNS).eq("status", "past_due").lt("past_due_since", new Date(now - 7 * DAY_MS).toISOString()).limit(500),
    admin.from("memberships").select(MEMBERSHIP_COLUMNS).eq("status", "canceled").lt("current_period_end", new Date(now).toISOString()).limit(500),
  ])
  for (const row of [...((pastDue as MembershipRow[] | null) ?? []), ...((lapsed as MembershipRow[] | null) ?? [])]) {
    if (grantsAccess(row, now)) continue
    try {
      await revokeIncluded(admin, row.id)
      summary.graceEnded++
    } catch {
      /* the next run tries again */
    }
  }

  const left = Math.max(5_000, opts.budgetMs - (Date.now() - started))
  summary.emails = await sendPendingPostEmails(admin, { budgetMs: left })
  return summary
}
