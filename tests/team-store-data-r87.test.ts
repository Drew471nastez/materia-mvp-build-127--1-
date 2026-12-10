/**
 * Round 87: a team member working in a store is shown, and changes, that
 * store, never their own account in its place.
 *
 *   Domains    lib/custom-domains/owner domainOwner read the signed in
 *              account's own creator row whatever store the member worked
 *              in: the store's Publish panel and Website settings listed the
 *              member's own domains, and "Add domain" connected the domain
 *              to the member's own account. Now a member reads the store's
 *              domains, and connecting or changing one is the owner's.
 *   Address    app/api/website-address the same: "Change address" in the
 *              store's Website settings renamed the member's own website.
 *   Payouts    app/api/payments/disputes listed the member's own account's
 *              disputes on the store's Payouts screen, and a sale's payout
 *              timeline (app/api/stripe/order-timeline) said "Creator not
 *              found" or "Forbidden" for every sale of the store.
 *
 *   node <run-some.mjs> tests/team-store-data-r87.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fakeDb } from "./_fake-db"
import type { ActingStore } from "@/lib/team/server"
import type { TeamPermission } from "@/lib/team/permissions"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`)
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
/* The code without its comments, so a comment that names a function never passes for a call. */
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")

const OWNER = "11111111-1111-4111-8111-111111111111"
const ANA = "22222222-2222-4222-8222-222222222222"
const STORE = "44444444-4444-4444-8444-444444444444"
const ANA_STORE = "66666666-6666-4666-8666-666666666666"

const acting = (permissions: TeamPermission[]): ActingStore => ({ creatorId: STORE, name: "Shop", ownerUserId: OWNER, role: "staff", permissions, memberId: "55555555-5555-4555-8555-555555555555" })
const world = () =>
  fakeDb({
    creators: [
      { id: STORE, user_id: OWNER },
      { id: ANA_STORE, user_id: ANA },
    ],
    profiles: [
      { id: OWNER, username: "shop" },
      { id: ANA, username: "ana" },
    ],
  })

async function main() {
  console.log("\nDomains: the store's, read by a member; changed by the owner")
  {
    const owner = code("lib/custom-domains/owner.ts")
    check("domainOwner asks which store the member works in before reading an account's own row", /actingStoreRead\(/.test(owner) && owner.indexOf("actingStoreRead(") < owner.indexOf('.eq("user_id", user.id)'), null)
    check("  a membership read that failed is a 503, never the member's own domains", /if \(failed\) return NextResponse\.json\([^)]*status: 503/.test(owner))
    let mod: Record<string, any> | null = null
    try {
      mod = await import("@/lib/custom-domains/owner")
    } catch (e) {
      check("lib/custom-domains/owner loads", false, String(e))
    }
    const memberDomainStore = mod?.memberDomainStore as undefined | ((db: unknown, a: ActingStore, o: { read?: boolean }) => Promise<any>)
    check("memberDomainStore is there for the suite", typeof memberDomainStore === "function")
    if (memberDomainStore) {
      const listed = await memberDomainStore(world(), acting(["website"]), { read: true })
      check("a member with Website reads the store's domains, by the store owner's account", listed.kind === "store" && listed.creatorId === STORE && listed.userId === OWNER && listed.username === "shop", listed)
      check("  never the member's own store", listed.creatorId !== ANA_STORE)
      const change = await memberDomainStore(world(), acting(["website"]), {})
      check("connecting, moving or removing a domain is refused for a member, with words that say why", change.kind === "denied" && /owner/.test(change.error), change)
      const none = await memberDomainStore(world(), acting(["orders"]), { read: true })
      check("a member with nothing that shows domains is refused", none.kind === "denied", none)
      const gone = await memberDomainStore(fakeDb({ creators: [] }), acting(["website"]), { read: true })
      check("a store that is gone answers nothing", gone.kind === "none", gone)
    }
    for (const route of ["app/api/domains/route.ts", "app/api/domains/verify/route.ts"]) {
      check(`${route}: rate limits count the person asking (actorId), not the store's owner`, /subjects: \[`user:\$\{actorId\}`/.test(code(route)))
    }
    const panel = code("components/website-builder/publish-domain.tsx")
    check("the Publish panel hides Add domain when the list says it is the owner's", /ownerOnly/.test(panel) && /ownerOnly/.test(code("components/website-builder/publish-panel.tsx")))
    check("GET /api/domains says so", /ownerOnly:/.test(code("app/api/domains/route.ts")))
  }

  console.log("\nThe website's address: the store's")
  {
    const route = code("app/api/website-address/route.ts")
    check("the route asks which store the member works in", /actingStoreRead\(|websiteCaller\(/.test(route))
    check("  and never reads an account's own creator row before it", !/\.from\("creators"\)\.select\("id"\)\.eq\("user_id", user\.id\)/.test(route) || route.indexOf("actingStoreRead(") > -1 && route.indexOf("actingStoreRead(") < route.indexOf('.eq("user_id", user.id)'))
    check("  a member's change is refused, never made on their own website", /DOMAINS_OWNER_ONLY|owner can change/.test(route))
  }

  console.log("\nPayouts: the store's disputes and payout steps")
  {
    const disputes = code("app/api/payments/disputes/route.ts")
    check("disputes are read for the store the member works in (moneyCaller)", /moneyCaller\("payouts", "view"/.test(disputes) && !/\.eq\("user_id", user\.id\)/.test(disputes))
    check("  adding evidence needs Change payouts", /moneyCaller\("payouts", "manage"/.test(disputes))
    const timeline = code("app/api/stripe/order-timeline/route.ts")
    check("a sale's payout steps are read for the store (moneyCaller)", /moneyCaller\("payouts", "view"/.test(timeline) && !/\.eq\("user_id", user\.id\)/.test(timeline))
    const invoice = code("app/api/stripe/invoice/route.ts")
    check("a sale's invoice is the store's (moneyCaller), never refused for a member with Payouts", /moneyCaller\("payouts", "view"/.test(invoice) && /\.eq\("id", caller\.creatorId\)/.test(invoice) && !/\.eq\("user_id", user\.id\)/.test(invoice))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
