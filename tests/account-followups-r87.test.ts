/**
 * ===========================================================================
 *  ROUND 87 FOLLOW UPS: WHAT A PERSON IS TOLD, AND WHAT IS LEFT AT STRIPE
 * ===========================================================================
 * 1. Deleting an account that Stripe would not stop billing answered
 *    "Failed to delete account. Please contact support." The deletion has
 *    touched nothing and a second press finishes it, so the answer says
 *    that: "Could not stop billing just now. Try again in a minute."
 * 2. Change email's "already used" check read profiles with ilike on the
 *    typed address, where _ and % are wildcards: john_doe@x.com was refused
 *    because johnxdoe@x.com had an account. The address is matched exactly
 *    now (case still ignored).
 * 3. The forgot password limit counted per IP answered "A reset link was
 *    already sent. Check your inbox", to a person on a shared network who
 *    had never been sent one. It says to try again in a few minutes.
 * 4. A buyer's Stripe customer (made by memberships, holding their saved
 *    card) stayed at Stripe after their account was deleted. Once nothing
 *    of theirs still bills, it is deleted; one another account's membership
 *    also uses is left alone.
 */
import { readFileSync } from "node:fs"
import { fakeDb } from "./_fake-db"
import { deleteAccount } from "../lib/account/delete-account"
import { likeExact } from "../lib/site-accounts/account-data"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: string) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label + (detail ? ` (${detail})` : "")); console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ""}`) }
}
const read = (p: string) => readFileSync(p, "utf8")
const BILLING = "Could not stop billing just now. Try again in a minute."

const U = "u0000000-0000-4000-8000-0000000000f1"
const C = "c0000000-0000-4000-8000-0000000000f1"

function withAuth(db: ReturnType<typeof fakeDb>) {
  return {
    ...db,
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ error: null }) }) },
    auth: { admin: { deleteUser: async () => ({ error: null }), updateUserById: async () => ({ error: null }) } },
  }
}
function stripe(calls: { cancelled: string[]; deleted: string[] }, opts: { failCancel?: boolean } = {}) {
  return {
    subscriptions: {
      cancel: async (id: string) => { if (opts.failCancel) throw Object.assign(new Error("down"), { code: "api_connection_error" }); calls.cancelled.push(id); return {} },
      update: async () => ({}),
    },
    customers: { del: async (id: string) => { calls.deleted.push(id); return { id, deleted: true } } },
  }
}

async function main() {
  console.log("\n1. Stripe would not stop billing")
  {
    const db = fakeDb({ creators: [{ id: C, user_id: U }], products: [], subscriptions: [{ id: "s", creator_id: C, status: "active", stripe_subscription_id: "sub_plan" }], profiles: [{ id: U }], account_deletions: [] } as never)
    const out = await deleteAccount(withAuth(db), U, "self", { stripe: stripe({ cancelled: [], deleted: [] }, { failCancel: true }) })
    check("the result says it stopped at billing", out.ok === false && (out as { stoppedAt?: string }).stoppedAt === "billing", JSON.stringify(out))
    const route = read("app/api/auth/delete-account/route.ts")
    check("the route answers that, not contact support", route.includes(BILLING) && /stoppedAt === "billing"/.test(route))
    const form = read("components/app/settings-form-new.tsx")
    check("Settings shows it in the person's language", form.includes(`tt("${BILLING}")`))
    for (const lang of ["de", "es", "fr", "it", "pl", "pt-BR"]) check(`  ${lang} has it`, read(`lib/i18n/catalog/${lang}.ts`).includes(`"${BILLING}":`))
  }

  console.log("\n2. Change email: the address is matched exactly")
  {
    const route = read("app/api/auth/change-email/route.ts")
    check("the taken check escapes the address", /\.ilike\("email", likeExact\(cleanEmail\)\)/.test(route) && !/\.ilike\("email", cleanEmail\)/.test(route))
    check("  _ and % are literal", likeExact("john_doe%@x.com") === "john\\_doe\\%@x.com")
  }

  console.log("\n3. Forgot password: the limit does not claim a link was sent")
  {
    const route = read("app/api/auth/request-password-reset/route.ts")
    check("no 'already sent' on the 429", !/A reset link was already sent/.test(route))
    check("  it says to try again in a few minutes", /Too many tries from here\. Try again in a few minutes\./.test(route))
  }

  console.log("\n4. A deleted buyer's Stripe customer")
  {
    const db = fakeDb({
      creators: [],
      memberships: [
        { id: "m1", buyer_id: U, product_id: "p", status: "active", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_mine" },
        { id: "m2", buyer_id: U, product_id: "p2", status: "expired", stripe_subscription_id: "sub_2", stripe_customer_id: "cus_shared" },
        { id: "m3", buyer_id: "someone-else", product_id: "p3", status: "active", stripe_subscription_id: "sub_3", stripe_customer_id: "cus_shared" },
      ],
      profiles: [{ id: U }], account_deletions: [],
    } as never)
    const calls = { cancelled: [] as string[], deleted: [] as string[] }
    const out = await deleteAccount(withAuth(db), U, "self", { stripe: stripe(calls) })
    check("the deletion is clean", out.ok, out.failures.join("; "))
    check("their own customer and its saved cards go", calls.deleted.includes("cus_mine"), JSON.stringify(calls))
    check("  one another account still bills on stays", !calls.deleted.includes("cus_shared"))
    check("  only after their subscriptions ended", calls.cancelled.includes("sub_1"))
  }
  {
    const db = fakeDb({ creators: [], memberships: [{ id: "m1", buyer_id: U, product_id: "p", status: "active", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_mine" }], profiles: [{ id: U }], account_deletions: [] } as never)
    const calls = { cancelled: [] as string[], deleted: [] as string[] }
    await deleteAccount(withAuth(db), U, "self", { stripe: stripe(calls, { failCancel: true }) })
    check("a subscription Stripe would not end keeps its customer", calls.deleted.length === 0)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) { console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`); process.exit(1) }
}
main()
