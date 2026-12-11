/**
 * ===========================================================================
 *  ROUND 90: PAID ACCESS THAT WAS NOT PAID FOR, PINNED
 * ===========================================================================
 * 1. An address that was never proven opened a stranger's guest membership's
 *    Discord role and Telegram chat. Supabase stamps email_confirmed_at at
 *    sign up with nothing proven (Confirm email is off), so an account made
 *    with somebody else's address read as "confirmed" in
 *    lib/community-roles/route-helpers buyer(), and lib/community-roles/
 *    access hasAccess() then found that person's guest membership by its
 *    email. The membership pages already asked which address was proven
 *    (lib/memberships/viewer provenViewer); the roles now ask the same.
 *
 * 2. A library row a membership gave kept opening the Discord role, the
 *    Telegram chat, a community tier and a community library item after the
 *    membership stopped giving access. The download door, the library and
 *    courses ask the membership behind such a row (lib/memberships/standing,
 *    round 86); these three readers did not.
 *
 * 3. A guest's membership was written onto whichever account's profile had
 *    its address, when that profile was not marked unverified (an empty mark
 *    counted as verified) and without asking whether the account's CURRENT
 *    address is the proven one (lib/memberships/sync buyerAccountOf). The
 *    account then held the membership: its posts, its included products and
 *    its community. Guest orders already join only a proven account
 *    (lib/orders/attach-guest-orders verifiedAccountForEmail); memberships
 *    now use that same check.
 */
import assert from "node:assert/strict"

import { buyerOf } from "../lib/community-roles/route-helpers"
import { hasAccess } from "../lib/community-roles/access"
import { buyerAccountOf } from "../lib/memberships/sync"
import { ownedProductIds } from "../lib/communities/server/membership"
import { ownedProducts } from "../lib/communities/server/library"

let passed = 0
const failures: string[] = []
const tests: [string, () => unknown][] = []
const check = (name: string, fn: () => unknown) => tests.push([name, fn])

/* ── A small in-memory Supabase, with the auth admin API ────────────────── */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>
type AuthUser = { id: string; email: string; app_metadata?: Record<string, unknown>; identities?: unknown[] }

class FakeDb {
  tables: Record<string, Row[]> = {}
  users = new Map<string, AuthUser>()
  auth = {
    admin: {
      getUserById: async (id: string) => ({ data: { user: this.users.get(id) ?? null }, error: null }),
      updateUserById: async () => ({ error: null }),
    },
  }
  from(table: string) {
    return new Q(this, table)
  }
}
class Q {
  private filters: ((r: Row) => boolean)[] = []
  private op: "select" | "update" = "select"
  private patch: Row | null = null
  private n = Infinity
  private mode: "many" | "maybe" = "many"
  constructor(
    private db: FakeDb,
    private table: string,
  ) {}
  select() {
    return this
  }
  eq(k: string, v: unknown) {
    this.filters.push((r) => r[k] !== undefined && r[k] !== null && String(r[k]) === String(v))
    return this
  }
  in(k: string, v: unknown[]) {
    this.filters.push((r) => v.map(String).includes(String(r[k])))
    return this
  }
  is(k: string, v: null) {
    this.filters.push((r) => (r[k] ?? null) === v)
    return this
  }
  not(k: string, _op: string, v: null) {
    this.filters.push((r) => (r[k] ?? null) !== v)
    return this
  }
  order() {
    return this
  }
  limit(n: number) {
    this.n = n
    return this
  }
  update(patch: Row) {
    this.op = "update"
    this.patch = patch
    return this
  }
  maybeSingle() {
    this.mode = "maybe"
    return this
  }
  then(resolve: (v: { data: unknown; error: null }) => unknown) {
    const rows = (this.db.tables[this.table] ??= [])
    const hit = rows.filter((r) => this.filters.every((f) => f(r)))
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, this.patch)
      return Promise.resolve(resolve({ data: null, error: null }))
    }
    const out = hit.slice(0, this.n).map((r) => ({ ...r }))
    return Promise.resolve(resolve({ data: this.mode === "maybe" ? (out[0] ?? null) : out, error: null }))
  }
}

const DAY = 86_400_000
const PRODUCT = "00000000-0000-4000-8000-000000000001"
const MEMBERSHIP_PRODUCT = "00000000-0000-4000-8000-000000000002"
const VICTIM_EMAIL = "mara@example.com"
const ATTACKER = "00000000-0000-4000-8000-00000000000a"
const OWNER = "00000000-0000-4000-8000-00000000000b"

/** A guest's running membership, paid with mara@example.com before any account. */
function guestMembership(db: FakeDb) {
  const m = { id: "00000000-0000-4000-8000-000000000100", product_id: MEMBERSHIP_PRODUCT, creator_id: "c1", buyer_id: null, buyer_email: VICTIM_EMAIL, status: "active", current_period_end: new Date(Date.now() + 20 * DAY).toISOString(), past_due_since: null }
  ;(db.tables.memberships ??= []).push(m)
  return m
}

/* ── 1. The roles ask which address was proven ─────────────────────────── */

check("an account made with somebody else's address (stamped confirmed, never proven) does not open their guest membership's Discord or Telegram", async () => {
  const db = new FakeDb()
  guestMembership(db)
  /* What Supabase hands the route for a sign up with Confirm email off. */
  db.users.set(ATTACKER, { id: ATTACKER, email: VICTIM_EMAIL, app_metadata: {}, identities: [{ provider: "email", identity_data: { email: VICTIM_EMAIL } }] })
  const who = await buyerOf({ id: ATTACKER, email: VICTIM_EMAIL, email_confirmed_at: new Date().toISOString() }, db)
  assert.equal(who.email, null, "an address nobody proved is not the account's for matching a guest's membership")
  assert.equal(await hasAccess(db, who, MEMBERSHIP_PRODUCT), false)
})

check("the account that proved the address still finds its guest membership", async () => {
  const db = new FakeDb()
  guestMembership(db)
  db.users.set(OWNER, { id: OWNER, email: VICTIM_EMAIL, app_metadata: { verified_email: VICTIM_EMAIL } })
  const who = await buyerOf({ id: OWNER, email: VICTIM_EMAIL, email_confirmed_at: new Date().toISOString() }, db)
  assert.equal(who.email, VICTIM_EMAIL)
  assert.equal(await hasAccess(db, who, MEMBERSHIP_PRODUCT), true)
})

check("an address proven once and then changed to somebody else's is not proven", async () => {
  const db = new FakeDb()
  guestMembership(db)
  db.users.set(ATTACKER, { id: ATTACKER, email: VICTIM_EMAIL, app_metadata: { verified_email: "own@example.com" } })
  const who = await buyerOf({ id: ATTACKER, email: VICTIM_EMAIL, email_confirmed_at: new Date().toISOString() }, db)
  assert.equal(who.email, null)
  assert.equal(await hasAccess(db, who, MEMBERSHIP_PRODUCT), false)
})

/* ── 2. A membership's library row stands while the membership does ────── */

function lapsedIncluded(db: FakeDb) {
  const lapsed = { id: "00000000-0000-4000-8000-000000000200", product_id: MEMBERSHIP_PRODUCT, buyer_id: OWNER, buyer_email: VICTIM_EMAIL, status: "past_due", current_period_end: new Date(Date.now() - 30 * DAY).toISOString(), past_due_since: new Date(Date.now() - 20 * DAY).toISOString() }
  db.tables.memberships = [lapsed]
  db.tables.entitlements = [{ id: "e1", buyer_id: OWNER, product_id: PRODUCT, membership_id: lapsed.id }]
  return lapsed
}

check("roles: a product a lapsed membership included no longer opens the Discord role or Telegram chat", async () => {
  const db = new FakeDb()
  lapsedIncluded(db)
  assert.equal(await hasAccess(db, { userId: OWNER, email: null }, PRODUCT), false)
})

check("communities: a product a lapsed membership included no longer counts as owned for a tier", async () => {
  const db = new FakeDb()
  lapsedIncluded(db)
  assert.deepEqual(await ownedProductIds(db as never, OWNER, [PRODUCT]), [])
})

check("community library: an item a lapsed membership included is locked again", async () => {
  const db = new FakeDb()
  lapsedIncluded(db)
  assert.equal((await ownedProducts(db as never, OWNER, [PRODUCT])).has(PRODUCT), false)
})

check("a purchase (no membership behind it) and a running membership's row still open all three", async () => {
  const db = new FakeDb()
  const running = { id: "00000000-0000-4000-8000-000000000300", product_id: MEMBERSHIP_PRODUCT, buyer_id: OWNER, status: "active", current_period_end: new Date(Date.now() + 20 * DAY).toISOString(), past_due_since: null }
  const OTHER = "00000000-0000-4000-8000-000000000003"
  db.tables.memberships = [running]
  db.tables.entitlements = [
    { id: "e1", buyer_id: OWNER, product_id: PRODUCT, membership_id: running.id },
    { id: "e2", buyer_id: OWNER, product_id: OTHER, membership_id: null },
  ]
  assert.equal(await hasAccess(db, { userId: OWNER, email: null }, PRODUCT), true)
  assert.equal(await hasAccess(db, { userId: OWNER, email: null }, OTHER), true)
  assert.deepEqual((await ownedProductIds(db as never, OWNER, [PRODUCT, OTHER])).sort(), [PRODUCT, OTHER].sort())
  assert.equal((await ownedProducts(db as never, OWNER, [PRODUCT, OTHER])).size, 2)
})

/* ── 3. A guest's membership joins only a proven account ───────────────── */

check("a guest's membership is not written onto a profile whose verified mark is empty and whose address nobody proved", async () => {
  const db = new FakeDb()
  const m = guestMembership(db)
  db.tables.profiles = [{ id: ATTACKER, email: VICTIM_EMAIL, email_verified: null }]
  db.users.set(ATTACKER, { id: ATTACKER, email: VICTIM_EMAIL, app_metadata: {} })
  assert.equal(await buyerAccountOf(db as never, m), null)
  assert.equal(db.tables.memberships[0].buyer_id, null, "the membership stays the guest's")
})

check("nor onto an account that proved its own mailbox and then took the buyer's address", async () => {
  const db = new FakeDb()
  const m = guestMembership(db)
  db.tables.profiles = [{ id: ATTACKER, email: VICTIM_EMAIL, email_verified: true }]
  db.users.set(ATTACKER, { id: ATTACKER, email: VICTIM_EMAIL, app_metadata: { verified_email: "own@example.com" } })
  assert.equal(await buyerAccountOf(db as never, m), null)
  assert.equal(db.tables.memberships[0].buyer_id, null)
})

check("the account that proved the address gets the membership", async () => {
  const db = new FakeDb()
  const m = guestMembership(db)
  db.tables.profiles = [{ id: OWNER, email: VICTIM_EMAIL, email_verified: true }]
  db.users.set(OWNER, { id: OWNER, email: VICTIM_EMAIL, app_metadata: { verified_email: VICTIM_EMAIL } })
  assert.equal(await buyerAccountOf(db as never, m), OWNER)
  assert.equal(db.tables.memberships[0].buyer_id, OWNER)
})

check("a membership with an account keeps it", async () => {
  const db = new FakeDb()
  assert.equal(await buyerAccountOf(db as never, { id: "m", buyer_id: OWNER, buyer_email: VICTIM_EMAIL } as never), OWNER)
})

;(async () => {
  for (const [name, fn] of tests) {
    try {
      await fn()
      passed++
      console.log(`  ok  ${name}`)
    } catch (e) {
      failures.push(name)
      console.log(`  FAIL ${name}\n       ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  console.log(`\npaid-access-r90: ${passed} passed, ${failures.length} failed`)
  if (failures.length) process.exit(1)
})()
