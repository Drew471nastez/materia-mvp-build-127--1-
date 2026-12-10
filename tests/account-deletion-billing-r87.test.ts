/**
 * ===========================================================================
 *  DELETING AN ACCOUNT STOPS WHAT STRIPE WOULD STILL CHARGE (round 87)
 * ===========================================================================
 * lib/account/delete-account cancelled the subscriptions the person PAID as
 * a buyer, and nothing else that renews:
 *
 *   THEIR OWN STORELIB PLAN (Grow or Pro, a row in public.subscriptions
 *   with its Stripe subscription). Retiring left it alone and removing
 *   deleted the row only, so the card kept being charged every month for an
 *   account that could no longer sign in to cancel it.
 *
 *   THE MEMBERSHIPS THEIR STORE SOLD (public.memberships on the store's
 *   products, a community's paid plans included). The store was closed and
 *   its products archived, and every member kept being billed for a store
 *   nobody could open or run, with no owner left to close the community.
 *
 * Now the plan ends at once, and every membership the store sold stops
 * renewing at the end of the period its member already paid for. Both are
 * asked of Stripe before anything is deleted: a plan Stripe would not
 * cancel stops the deletion, so a second attempt can finish it rather than
 * leaving a charge behind an account nobody can reach.
 */
import { fakeDb } from "./_fake-db"
import { deleteAccount } from "../lib/account/delete-account"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: string) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label + (detail ? ` (${detail})` : "")); console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ""}`) }
}

const C = "c0000000-0000-4000-8000-000000000087"
const U = "u0000000-0000-4000-8000-000000000087"
const B = "b0000000-0000-4000-8000-000000000087"
const P = "p0000000-0000-4000-8000-000000000087"
const M = "m0000000-0000-4000-8000-000000000087"

type Calls = { cancelled: string[]; updated: Array<{ id: string; params: Record<string, unknown> }> }
function fakeStripe(calls: Calls, opts: { failCancel?: boolean; missing?: string[] } = {}) {
  return {
    subscriptions: {
      cancel: async (id: string) => {
        if (opts.missing?.includes(id)) throw Object.assign(new Error("No such subscription"), { code: "resource_missing" })
        if (opts.failCancel) throw Object.assign(new Error("Stripe is down"), { code: "api_connection_error" })
        calls.cancelled.push(id)
        return { id, status: "canceled" }
      },
      update: async (id: string, params: Record<string, unknown>) => {
        if (opts.missing?.includes(id)) throw Object.assign(new Error("No such subscription"), { code: "resource_missing" })
        calls.updated.push({ id, params })
        return { id, cancel_at_period_end: true }
      },
    },
  }
}

function withAuth(db: ReturnType<typeof fakeDb>, auth: { deleted: string[]; closed: string[] }) {
  return {
    ...db,
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ error: null }) }) },
    auth: { admin: {
      deleteUser: async (id: string) => { auth.deleted.push(id); return { error: null } },
      updateUserById: async (id: string) => { auth.closed.push(id); return { error: null } },
    } },
  }
}

function store(extra: Record<string, unknown[]> = {}) {
  return fakeDb({
    creators: [{ id: C, user_id: U, slug: "maria", store_published: true }],
    products: [{ id: P, creator_id: C, status: "published", type: "membership" }],
    orders: [{ id: "o1", product_id: P, buyer_id: B, status: "completed" }],
    entitlements: [{ id: "e1", product_id: P, buyer_id: B, creator_id: C }],
    ledger_events: [{ id: "l1", creator_id: C, event_type: "sale" }],
    payouts: [], invoices: [],
    seller_ledger: [{ creator_id: C, pending_amount: 0, available_amount: 0, in_transit_amount: 0, negative_balance: 0 }],
    subscriptions: [{ id: "s1", creator_id: C, plan_id: "growth", status: "active", stripe_subscription_id: "sub_plan_grow" }],
    memberships: [
      { id: M, product_id: P, buyer_id: B, status: "active", stripe_subscription_id: "sub_member_1" },
      { id: "m2", product_id: P, buyer_id: "b2", status: "trialing", stripe_subscription_id: "sub_member_2" },
      { id: "m3", product_id: P, buyer_id: "b3", status: "canceled", stripe_subscription_id: "sub_member_3" },
      { id: "m4", product_id: "someone-elses", buyer_id: "b4", status: "active", stripe_subscription_id: "sub_other_store" },
    ],
    profiles: [{ id: U, email: "maria@x.com", username: "maria" }],
    account_deletions: [],
    ...extra,
  } as never)
}

async function main() {
  console.log("\nA creator who sold, on Grow, with members, deletes their account")
  {
    const db = store()
    const calls: Calls = { cancelled: [], updated: [] }
    const auth = { deleted: [] as string[], closed: [] as string[] }
    const out = await deleteAccount(withAuth(db, auth), U, "self", { stripe: fakeStripe(calls) })
    check("the account is retired", out.mode === "retired" && out.ok, out.failures.join("; "))
    check("their Storelib plan is cancelled at Stripe, now", calls.cancelled.includes("sub_plan_grow"), JSON.stringify(calls))
    const stopped = calls.updated.filter((u) => u.params.cancel_at_period_end === true).map((u) => u.id).sort()
    check("each live membership their store sold stops renewing", stopped.includes("sub_member_1") && stopped.includes("sub_member_2"), JSON.stringify(calls.updated))
    check("  at the end of the period the member paid for, not today", !calls.cancelled.includes("sub_member_1") && !calls.cancelled.includes("sub_member_2"))
    check("  one already cancelled is not asked again", !stopped.includes("sub_member_3"))
    check("  another store's members are untouched", !stopped.includes("sub_other_store") && !calls.cancelled.includes("sub_other_store"))
    check("the members keep what they paid for until then", db.tables.memberships.length === 4 && db.tables.entitlements.length === 1)
  }

  console.log("\nA creator who never sold, on Pro, deletes their account")
  {
    const db = fakeDb({
      creators: [{ id: C, user_id: U }], products: [], orders: [], entitlements: [], ledger_events: [], payouts: [], invoices: [],
      subscriptions: [{ id: "s2", creator_id: C, plan_id: "pro", status: "trialing", stripe_subscription_id: "sub_plan_pro" }],
      profiles: [{ id: U, email: "p@x.com" }], account_deletions: [],
    } as never)
    const calls: Calls = { cancelled: [], updated: [] }
    const auth = { deleted: [] as string[], closed: [] as string[] }
    const out = await deleteAccount(withAuth(db, auth), U, "self", { stripe: fakeStripe(calls) })
    check("the account is removed", out.mode === "removed" && out.ok && auth.deleted[0] === U, out.failures.join("; "))
    check("the plan is cancelled at Stripe before its row goes", calls.cancelled.includes("sub_plan_pro") && db.tables.subscriptions.length === 0, JSON.stringify(calls))
  }

  console.log("\nA plan already gone at Stripe, or one already ended")
  {
    const db = store({ subscriptions: [{ id: "s3", creator_id: C, status: "canceled", stripe_subscription_id: "sub_old" }, { id: "s4", creator_id: C, status: "active", stripe_subscription_id: "sub_gone" }] })
    const calls: Calls = { cancelled: [], updated: [] }
    const out = await deleteAccount(withAuth(db, { deleted: [], closed: [] }), U, "self", { stripe: fakeStripe(calls, { missing: ["sub_gone"] }) })
    check("Stripe not knowing it is the same as cancelled", out.ok, out.failures.join("; "))
    check("an ended plan is not asked again", !calls.cancelled.includes("sub_old"))
  }

  console.log("\nStripe does not answer")
  {
    const db = store()
    const calls: Calls = { cancelled: [], updated: [] }
    const auth = { deleted: [] as string[], closed: [] as string[] }
    const out = await deleteAccount(withAuth(db, auth), U, "self", { stripe: fakeStripe(calls, { failCancel: true }) })
    check("the deletion stops and says so", out.ok === false && out.failures.some((f) => /plan/.test(f)), out.failures.join("; "))
    check("  before the account is closed or the store is touched", auth.closed.length === 0 && auth.deleted.length === 0 && db.tables.creators[0].store_published === true && db.tables.profiles[0].email === "maria@x.com")
  }

  console.log("\nA buyer with no store")
  {
    const db = fakeDb({
      creators: [], memberships: [{ id: "mb", product_id: P, buyer_id: U, status: "active", stripe_subscription_id: "sub_bought" }],
      profiles: [{ id: U, email: "b@x.com" }], account_deletions: [],
    } as never)
    const calls: Calls = { cancelled: [], updated: [] }
    const out = await deleteAccount(withAuth(db, { deleted: [], closed: [] }), U, "self", { stripe: fakeStripe(calls) })
    check("what they paid for themselves still ends, as before", out.ok && calls.cancelled.includes("sub_bought"), JSON.stringify(calls))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) { console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`); process.exit(1) }
}
main()
