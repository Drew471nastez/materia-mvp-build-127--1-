import "server-only"

import { randomBytes } from "node:crypto"
import { exploreCatalogueTakenDown } from "@/lib/explore/catalogue-cache"
import { publicPagesChanged, readPublicNames } from "@/lib/delivery/public-pages-purge"

/**
 * ===========================================================================
 *  DELETING AN ACCOUNT WITHOUT TAKING ANYBODY ELSE'S THINGS WITH IT
 * ===========================================================================
 * What deleting used to do: every row under the account, one table after
 * another, each failure ignored, then the sign in account itself. For a
 * creator that deleted every buyer's library entry for their products, the
 * products and files those buyers paid for, the orders, refunds, payouts and
 * the whole balance history. For a buyer it deleted their orders, which are
 * also the seller's sales records. And a step that failed was never known.
 *
 * What it does now, as the big platforms do it:
 *
 *   SETTLE FIRST. A creator with money still on its way, waiting, or owed
 *   (a balance below zero from a refund or a dispute), or a dispute still
 *   open, is told what is left to settle and nothing is deleted
 *   (deletionBlockers). An admin can go ahead regardless; the records are
 *   kept either way.
 *
 *   NOTHING ANYBODY PAID FOR GOES. An account that ever sold, paid out or was
 *   billed is RETIRED, not wiped: the store closes (products archived, the
 *   storefront, website, OnePage, domains and marketing lists gone), the
 *   person's own details are erased (name, photo, handle, email, address),
 *   and the sign in account is closed for good under an address nobody owns,
 *   which frees their real address for a new account. Buyers keep the
 *   products, files and courses they bought; the orders, refunds, payouts,
 *   invoices and balance history stay, because they are also the seller's,
 *   the buyers' and Storelib's financial records.
 *
 *   An account with none of that (a buyer, a creator who never sold) is
 *   REMOVED completely, as before, except that a buyer's orders stay as the
 *   seller's records, with the account detached from them.
 *
 *   EVERY STEP IS COUNTED. A step that fails is named, logged, and written to
 *   public.account_deletions (run-now part 65) with the others, so a
 *   half-done deletion is visible and can be run again: every step can.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

export type DeletionMode = "removed" | "retired"

export interface DeletionResult {
  ok: boolean
  mode: DeletionMode
  failures: string[]
  /** Stopped before anything was deleted because Stripe would not stop billing: pressing again finishes it (round 87). */
  stoppedAt?: "billing"
}

/** A table or column this database does not have: nothing to delete there. */
function absent(error: { code?: string } | null | undefined): boolean {
  const c = String(error?.code ?? "")
  return c === "42P01" || c === "42703" || c === "PGRST205" || c === "PGRST204"
}

function usd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

async function creatorOf(admin: Admin, userId: string): Promise<string | null> {
  const { data } = await admin.from("creators").select("id").eq("user_id", userId).maybeSingle()
  return (data?.id as string | undefined) ?? null
}

async function countOf(admin: Admin, table: string, column: string, value: string | string[]): Promise<number> {
  let q = admin.from(table).select("id", { count: "exact", head: true })
  q = Array.isArray(value) ? q.in(column, value) : q.eq(column, value)
  const { count, error } = await q
  if (error) {
    if (absent(error)) return 0
    throw new Error(`${table} could not be counted: ${error.message}`)
  }
  return count ?? 0
}

/**
 * What stands between this account and being deleted, in words for the
 * person. Empty when nothing does. A read that fails is a blocker too: not
 * knowing is not the same as nothing being owed.
 */
export async function deletionBlockers(admin: Admin, userId: string): Promise<string[]> {
  const creatorId = await creatorOf(admin, userId)
  if (!creatorId) return []
  const out: string[] = []
  try {
    const { data: ledger, error } = await admin
      .from("seller_ledger")
      .select("pending_amount, available_amount, in_transit_amount, negative_balance")
      .eq("creator_id", creatorId)
      .maybeSingle()
    if (error && !absent(error)) throw new Error(error.message)
    const pending = Number(ledger?.pending_amount ?? 0)
    const available = Number(ledger?.available_amount ?? 0)
    const inTransit = Number(ledger?.in_transit_amount ?? 0)
    const negative = Number(ledger?.negative_balance ?? 0)
    if (available > 0) out.push(`You have ${usd(available)} ready to cash out. Cash it out on Payouts first.`)
    if (pending > 0) out.push(`${usd(pending)} from recent sales is still on hold. It moves to your balance in a few days; cash it out then.`)
    if (inTransit > 0) out.push(`A payout of ${usd(inTransit)} is on its way to your bank. Wait until it arrives.`)
    if (negative > 0) out.push(`Your balance is ${usd(negative)} below zero after a refund or a dispute. It has to be covered first.`)

    const { data: products, error: pErr } = await admin.from("products").select("id").eq("creator_id", creatorId)
    if (pErr && !absent(pErr)) throw new Error(pErr.message)
    const ids = ((products ?? []) as Array<{ id: string }>).map((p) => p.id)
    if (ids.length > 0) {
      const { count, error: dErr } = await admin.from("orders").select("id", { count: "exact", head: true }).in("product_id", ids).eq("status", "disputed")
      if (dErr && !absent(dErr)) throw new Error(dErr.message)
      if ((count ?? 0) > 0) out.push(`${count === 1 ? "A payment is" : `${count} payments are`} still disputed. Wait until the dispute is closed.`)
    }
  } catch (e) {
    console.error("[delete-account] could not check the balance:", e instanceof Error ? e.message : e)
    out.push("We could not check your balance just now, so nothing was deleted. Try again in a minute.")
  }
  return out
}

/** Whether anything under this account is somebody's record: a sale, a library entry, a payout, a bill. */
async function hasFinancialRecords(admin: Admin, creatorId: string): Promise<boolean> {
  const { data: products, error } = await admin.from("products").select("id").eq("creator_id", creatorId)
  if (error && !absent(error)) throw new Error(`products could not be read: ${error.message}`)
  const ids = ((products ?? []) as Array<{ id: string }>).map((p) => p.id)
  const counts = await Promise.all([
    ids.length ? countOf(admin, "orders", "product_id", ids) : 0,
    ids.length ? countOf(admin, "entitlements", "product_id", ids) : 0,
    countOf(admin, "ledger_events", "creator_id", creatorId),
    countOf(admin, "payouts", "creator_id", creatorId),
    countOf(admin, "invoices", "creator_id", creatorId),
  ])
  return counts.some((n) => n > 0)
}

/** The two Stripe calls deleting makes. The real client unless a suite hands in its own. */
export interface DeletionStripe {
  subscriptions: {
    cancel(id: string, params?: Record<string, unknown>): Promise<unknown>
    update(id: string, params: Record<string, unknown>): Promise<unknown>
  }
  customers?: { del(id: string): Promise<unknown> }
}

/** A Storelib plan that still bills: anything but ended. */
const PLAN_ENDED = ["canceled", "incomplete_expired"]
/** A membership that renews and has not been told to stop. "canceled" here is one already stopping at its period end. */
const MEMBERSHIP_RENEWS = ["active", "trialing", "past_due"]
/** Stripe calls in flight at once, for a store with many members. */
const AT_ONCE = 8

function goneAtStripe(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === "resource_missing"
}

/*
  ===========================================================================
   NOTHING KEEPS CHARGING AFTER THE ACCOUNT IS GONE (round 87)
  ===========================================================================
  Two subscriptions renew on their own and nothing here used to stop them:

  THE CREATOR'S OWN STORELIB PLAN (public.subscriptions, Grow or Pro).
  Retiring left it alone and removing deleted its row only, so the card was
  charged every month for an account that could no longer sign in to cancel
  it. It ends now, at once, as the person asked for everything to.

  THE MEMBERSHIPS THE STORE SOLD (public.memberships on its products, a
  community's paid plans included). The store closes and nobody can run it
  again, so they stop renewing; each member keeps what they already paid for
  until the end of that period, as a member who cancels does.

  Both happen before anything is deleted. A call Stripe refused stops the
  deletion with the reason, and every call here can be made again, so the
  next attempt finishes it. A subscription Stripe no longer knows is ended.
*/
async function stopStoreBilling(admin: Admin, creatorId: string, productIds: string[], stripeOf: () => Promise<DeletionStripe>): Promise<string[]> {
  const problems: string[] = []
  const { data: plans, error: planError } = await admin.from("subscriptions").select("id, status, stripe_subscription_id").eq("creator_id", creatorId)
  if (planError && !absent(planError)) problems.push(`Storelib plan could not be read: ${planError.message ?? "failed"}`)
  const livePlans = ((plans ?? []) as Array<{ status?: string | null; stripe_subscription_id?: string | null }>).filter(
    (p) => !!p.stripe_subscription_id && !PLAN_ENDED.includes(String(p.status ?? "").toLowerCase()),
  )

  let members: Array<{ stripe_subscription_id: string }> = []
  if (productIds.length) {
    const { data, error } = await admin.from("memberships").select("id, status, stripe_subscription_id").in("product_id", productIds).in("status", MEMBERSHIP_RENEWS)
    if (error && !absent(error)) problems.push(`memberships the store sold could not be read: ${error.message ?? "failed"}`)
    members = ((data ?? []) as Array<{ stripe_subscription_id?: string | null }>).filter((m): m is { stripe_subscription_id: string } => !!m.stripe_subscription_id)
  }
  if (problems.length || (!livePlans.length && !members.length)) return problems

  const stripe = await stripeOf()
  for (const p of livePlans) {
    try {
      await stripe.subscriptions.cancel(p.stripe_subscription_id as string, { prorate: false })
    } catch (e) {
      if (!goneAtStripe(e)) problems.push(`Storelib plan not cancelled: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  for (let i = 0; i < members.length; i += AT_ONCE) {
    await Promise.all(
      members.slice(i, i + AT_ONCE).map(async (m) => {
        try {
          await stripe.subscriptions.update(m.stripe_subscription_id, { cancel_at_period_end: true })
        } catch (e) {
          if (!goneAtStripe(e)) problems.push(`membership ${m.stripe_subscription_id} still renews: ${e instanceof Error ? e.message : String(e)}`)
        }
      }),
    )
  }
  return problems
}

/**
 * Deletes (or retires) one account, as above. `by` names who asked, for the
 * log. The caller has already checked who is asking, and for a person
 * deleting their own account, deletionBlockers.
 */
export async function deleteAccount(admin: Admin, userId: string, by: "self" | "admin" | "spam_purge" | "business_owner", deps: { stripe?: DeletionStripe } = {}): Promise<DeletionResult> {
  const failures: string[] = []
  const stripeOf = async (): Promise<DeletionStripe> => deps.stripe ?? ((await import("@/lib/stripe")).stripe as unknown as DeletionStripe)
  const step = async (name: string, run: () => PromiseLike<{ error?: { code?: string; message?: string } | null } | null | undefined>) => {
    try {
      const res = await run()
      const error = res && typeof res === "object" ? res.error : null
      if (error && !absent(error)) failures.push(`${name}: ${error.message ?? "failed"}`)
    } catch (e) {
      failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const creatorId = await creatorOf(admin, userId)
  /* Every address their public pages answer to, read while the rows are still there, for the purge at the end. */
  const publicNames = await readPublicNames({ creatorId, userId }).catch(() => null)
  let mode: DeletionMode = "removed"
  try {
    if (creatorId && (await hasFinancialRecords(admin, creatorId))) mode = "retired"
  } catch (e) {
    /* Not knowing is treated as having records: retiring keeps everything a wipe would lose. */
    failures.push(`records check: ${e instanceof Error ? e.message : String(e)}`)
    mode = "retired"
  }
  const started = new Date().toISOString()

  const { data: productRows } = creatorId
    ? await admin.from("products").select("id").eq("creator_id", creatorId)
    : { data: [] }
  const productIds = ((productRows ?? []) as Array<{ id: string }>).map((p) => p.id)
  const byProducts = (table: string) => step(`${table} of the store's products`, () => (productIds.length ? admin.from(table).delete().in("product_id", productIds) : Promise.resolve(null)))
  const byCreator = (table: string, column = "creator_id") => step(table, () => (creatorId ? admin.from(table).delete().eq(column, creatorId) : Promise.resolve(null)))
  const byUser = (table: string, column = "user_id") => step(table, () => admin.from(table).delete().eq(column, userId))

  /* Their plan and the memberships their store sold stop billing first; if Stripe would not, nothing is touched yet (round 87). */
  if (creatorId) {
    let billing: string[]
    try {
      billing = await stopStoreBilling(admin, creatorId, productIds, stripeOf)
    } catch (e) {
      billing = [`billing could not be stopped: ${e instanceof Error ? e.message : String(e)}`]
    }
    if (billing.length) {
      failures.push(...billing)
      await step("deletion log", () =>
        admin.from("account_deletions").insert({ user_id: userId, creator_id: creatorId, mode, requested_by: by, started_at: started, finished_at: new Date().toISOString(), failures }),
      )
      const { reportError } = await import("@/lib/observability/report")
      await reportError({ source: "account", where: `account ${mode} (${by}) stopped before billing ended`, error: new Error(failures.join("; ").slice(0, 1500)), context: { userId } })
      return { ok: false, mode, failures, stoppedAt: "billing" }
    }
  }

  /* ── The person's own things, whatever the mode ─────────────────────── */
  const personalBuckets = ["avatars", "covers", "onepage-assets", "store-builder-images", "lead-form-files-v2", "email-images"]
  const storeBuckets = ["product-images", "product-videos", "digital-products"]
  const folders = [userId, creatorId].filter((id): id is string => !!id)
  for (const bucket of mode === "removed" ? [...personalBuckets, ...storeBuckets] : personalBuckets) {
    for (const folder of folders) {
      await step(`storage ${bucket}`, async () => {
        await deleteStorageFolder(admin, bucket, folder)
        return null
      })
    }
  }

  /*
    ROUND AG: A COMMUNITY THEY WERE IN no longer lists them ("Former account @former-account" in a creator's members), and a
    membership they pay for stops at Stripe, so a closed account is never charged again. A community they own stays theirs
    to close (their owner row is kept); deleting the community is its own step.
  */
  await step("community memberships", () => admin.from("community_members").delete().eq("user_id", userId).neq("role", "owner"))
  await step("paid memberships cancelled", async () => {
    const { data, error } = await admin.from("memberships").select("id, stripe_subscription_id").eq("buyer_id", userId).in("status", ["active", "trialing", "past_due", "incomplete"])
    if (error) return { error }
    const live = ((data ?? []) as Array<{ id: string; stripe_subscription_id: string | null }>).filter((m) => !!m.stripe_subscription_id)
    if (!live.length) return null
    const stripe = await stripeOf()
    for (const m of live) {
      try {
        await stripe.subscriptions.cancel(m.stripe_subscription_id as string, { prorate: false })
      } catch (e) {
        const code = (e as { code?: string }).code
        if (code !== "resource_missing") throw e
      }
    }
    return null
  })
  /*
    THEIR STRIPE CUSTOMER, WITH THE CARDS IT SAVED (round 87). A membership
    makes one per buyer on the platform (lib/memberships/billing buyerCustomer)
    and it stayed at Stripe after the account was gone. Deleted only once
    nothing of theirs still bills: the step above threw if any subscription
    would not end, and that throw skips this one too. A customer another
    account's membership also names is left alone.
  */
  if (!failures.some((f) => f.startsWith("paid memberships cancelled"))) {
    await step("saved cards removed", async () => {
      const { data, error } = await admin.from("memberships").select("stripe_customer_id").eq("buyer_id", userId)
      if (error) return { error }
      const ids = [...new Set(((data ?? []) as Array<{ stripe_customer_id?: string | null }>).map((m) => m.stripe_customer_id).filter((id): id is string => typeof id === "string" && id.startsWith("cus_")))]
      if (!ids.length) return null
      const { data: shared, error: sharedError } = await admin.from("memberships").select("stripe_customer_id, buyer_id").in("stripe_customer_id", ids)
      if (sharedError) return { error: sharedError }
      const others = new Set(((shared ?? []) as Array<{ stripe_customer_id: string; buyer_id: string | null }>).filter((m) => m.buyer_id !== userId).map((m) => m.stripe_customer_id))
      const stripe = await stripeOf()
      if (!stripe.customers) return null
      for (const id of ids.filter((c) => !others.has(c))) {
        try {
          await stripe.customers.del(id)
        } catch (e) {
          if (!goneAtStripe(e)) throw e
        }
      }
      return null
    })
  }

  /* What they bought leaves with them; the orders stay as the sellers' records, no longer tied to the account. */
  await byUser("entitlements", "buyer_id")
  await step("orders detached from the buyer", () => admin.from("orders").update({ buyer_id: null }).eq("buyer_id", userId))
  await byUser("course_progress", "buyer_id")
  await byUser("wishlist_items")
  await byUser("community_comments", "author_id")
  await byUser("community_posts", "author_id")
  await byUser("library_items")
  await byUser("push_tokens")
  await byUser("security_events")
  await byUser("verification_codes")
  const { data: onepages } = await admin.from("onepages").select("id").eq("owner_id", userId)
  const onepageIds = ((onepages ?? []) as Array<{ id: string }>).map((p) => p.id)
  if (onepageIds.length) await step("onepage_views", () => admin.from("onepage_views").delete().in("onepage_id", onepageIds))
  await byUser("onepages", "owner_id")

  if (creatorId) {
    /* ── The store's shop window and marketing, whatever the mode ─────── */
    for (const t of ["analytics_events", "analytics_daily_rollups", "product_analytics_daily", "product_views", "product_bundles", "subscriber_digital_products"]) await byProducts(t)
    for (const t of ["subscribers", "flow_execution_log", "scheduled_flow_emails", "email_events", "campaign_recipients", "email_campaigns", "email_segments", "email_flows", "email_usage", "seller_notifications", "customers", "payment_connection_events", "email_templates", "community_posts", "payment_methods", "domain_redirects", "custom_domains", "store_builder_configs", "theme_publish_history", "store_theme_installs"]) await byCreator(t)

    if (mode === "removed") {
      /* ── Nothing anybody paid for: the rest goes too ──────────────────── */
      await byUser("refunds", "buyer_id")
      await byCreator("refunds")
      await byCreator("entitlements")
      await byCreator("reviews")
      await byCreator("onepage_billing", "seller_id")
      await byCreator("invoices")
      await byCreator("subscriptions")
      await byCreator("ledger_events")
      await byCreator("seller_ledger")
      await byCreator("coupons")
      for (const t of ["product_variants", "product_videos", "product_slug_history", "courses"]) await byProducts(t)
      await byCreator("digital_assets")
      await byCreator("products")
      await byCreator("payouts")
      await step("creators", () => admin.from("creators").delete().eq("id", creatorId))
    } else {
      /* ── Retired: the store closes, the records stay ──────────────────── */
      await step("products archived", () => admin.from("products").update({ status: "archived", archived: true }).eq("creator_id", creatorId))
      await step("products archived (older database)", () => admin.from("products").update({ status: "archived" }).eq("creator_id", creatorId).neq("status", "archived"))
      /* Off Explore's shared catalogue now, not in a minute (lib/explore/catalogue-cache.ts). */
      exploreCatalogueTakenDown()
      await step("coupons ended", () => admin.from("coupons").update({ active: false }).eq("creator_id", creatorId))
      await step("store closed", () => admin.from("creators").update({ store_published: false }).eq("id", creatorId))
      await step("store renamed", () =>
        admin
          .from("creators")
          .update({ slug: `closed-${creatorId.slice(0, 8)}`, username: null, display_name: "Closed store", avatar_url: null, bio: null, headline: null })
          .eq("id", creatorId),
      )
      await step("store marked deleted", () => admin.from("creators").update({ deleted_at: new Date().toISOString() }).eq("id", creatorId))
      for (const col of ["cover_url", "instagram_url", "tiktok_url", "twitter_url", "youtube_url", "website_url", "support_email"]) {
        await step(`store ${col} cleared`, () => admin.from("creators").update({ [col]: null }).eq("id", creatorId))
      }
    }
  }

  /* ── The account itself ─────────────────────────────────────────────── */
  const closedAddress = `deleted-${userId}@deleted.storelib.invalid`
  if (mode === "removed") {
    await byUser("digital_assets")
    await step("profiles", () => admin.from("profiles").delete().eq("id", userId))
  } else {
    await step("profile erased", () => admin.from("profiles").update({ email: closedAddress, username: null, display_name: "Former account", avatar_url: null, bio: null }).eq("id", userId))
    for (const col of ["first_name", "last_name", "address_line1", "address_line2", "city", "state", "postal_code", "country", "phone", "cover_url", "timezone"]) {
      await step(`profile ${col} cleared`, () => admin.from("profiles").update({ [col]: null }).eq("id", userId))
    }
  }
  for (const t of ["account_delete_codes", "email_change_codes", "password_reset_requests", "auth_recovery_requests"]) await byUser(t)

  /* Closed, not deleted: its address becomes one nobody owns, so the real one is free for a new account, and it can never sign in again. */
  const closeSignIn = async (): Promise<string | null> => {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email: closedAddress,
      email_confirm: true,
      password: randomBytes(32).toString("hex"),
      ban_duration: "876000h",
      user_metadata: { deleted: true },
    })
    return error ? error.message : null
  }
  /*
    ROUND AG, THE ROOT CAUSE of "This email is already registered" after a deletion: a closed account kept its other sign in
    methods. Its Google identity still carried the real address, and Supabase counts an identity's address as taken, so the
    same person could not sign up again (and Google would have led back to the closed account). The identities other than
    the closed email one go, and the email one carries the closed address (run-now part 217, a function only the server
    may call). Without that part it is named as a failure, so the log says what is left to do.
  */
  const releaseIdentities = async () => {
    if (typeof admin.rpc !== "function") return
    const { error } = await admin.rpc("storelib_release_auth_identities", { p_user: userId })
    if (error) failures.push(`sign in methods released: ${error.message}`)
  }

  let ok = true
  if (mode === "removed") {
    let { error } = await admin.auth.admin.deleteUser(userId)
    if (error) {
      await new Promise((r) => setTimeout(r, 500))
      ;({ error } = await admin.auth.admin.deleteUser(userId))
    }
    if (error) {
      /* Something still points at the sign in account. Closing it frees the address all the same; the failure is logged. */
      failures.push(`sign in account: ${error.message}`)
      const closed = await closeSignIn()
      if (closed) {
        ok = false
        failures.push(`sign in account closed: ${closed}`)
      } else await releaseIdentities()
    }
  } else {
    /* Deleting it would take the store's records with it (they hang off it). */
    const closed = await closeSignIn()
    if (closed) {
      ok = false
      failures.push(`sign in account closed: ${closed}`)
    } else await releaseIdentities()
  }

  await step("deletion log", () =>
    admin.from("account_deletions").insert({
      user_id: userId,
      creator_id: creatorId,
      mode,
      requested_by: by,
      started_at: started,
      finished_at: new Date().toISOString(),
      failures,
    }),
  )
  if (failures.length > 0) {
    const { reportError } = await import("@/lib/observability/report")
    await reportError({ source: "account", where: `account ${mode} (${by})`, error: new Error(`${failures.length} step(s) failed: ${failures.join("; ").slice(0, 1500)}`), context: { userId } })
  }
  /* Their creator page, website and OnePage, taken out of every cache that holds them for everybody (lib/delivery/public-pages-purge). */
  if (publicNames) await publicPagesChanged(publicNames)
  return { ok, mode, failures }
}

async function deleteStorageFolder(admin: Admin, bucket: string, prefix: string, depth = 0): Promise<void> {
  /* The folder and the folders inside it (list() is one level), bounded in depth and pages. */
  if (depth > 4) return
  for (let round = 0; round < 20; round++) {
    const { data: entries, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 })
    if (error) {
      if (/not found/i.test(error.message ?? "")) return
      throw new Error(error.message)
    }
    if (!entries || entries.length === 0) return
    const files: string[] = []
    for (const e of entries as { name: string; id: string | null }[]) {
      if (e.id === null) await deleteStorageFolder(admin, bucket, `${prefix}/${e.name}`, depth + 1)
      else files.push(`${prefix}/${e.name}`)
    }
    if (files.length > 0) {
      const { error: removeError } = await admin.storage.from(bucket).remove(files)
      if (removeError) throw new Error(removeError.message)
    }
    if (files.length === 0 || entries.length < 1000) return
  }
}
