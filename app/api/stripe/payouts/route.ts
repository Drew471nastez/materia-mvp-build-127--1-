import { moneyCaller } from "@/lib/team/money"
import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { stripe } from "@/lib/stripe"
import type Stripe from "stripe"
import { pickBalance, upcomingByDay } from "@/lib/payments/display-currency"
import { disputedInStore, taxYearsInUsd, type TaxYear } from "@/lib/money/payout-figures"
import { getStorelibPaymentsStatus, statusFactsOf } from "@/lib/payments/stripe/status"
import { payoutsReadKey, readPayoutsKept } from "@/lib/payments/payouts-read-cache"
import { allPages } from "@/lib/payments/paged-read"
import { payoutCursor, payoutRowOf } from "@/lib/payments/payout-pages"

/*
  ONE READ PER PERSON EVERY HALF MINUTE, AND "UNAVAILABLE" IS NOT "NOTHING".
  The answer is kept per person, store and account (lib/payments/payouts-read-cache, MEDIUM-4); a user action asks
  with ?fresh=1. A Stripe read that failed or was slow used to answer as if Stripe had nothing; now the answer names
  the parts that are `unavailable` and the page keeps what it last showed for them (MEDIUM-5).
*/
export async function GET(request?: Request) {
  try {
    const adminSupabase = createAdminClient()

    /* The owner, or a team member who may see the store's payouts (round 42, lib/team/money): the store's own Stripe account, never the member's. */
    const who = await moneyCaller("payouts", "view")
    if (!who.ok) return who.response

    // Strict isolation — only this user's creator row
    const { data: creator } = await adminSupabase
      .from("creators")
      .select("id, stripe_account_id, default_currency, stripe_connected_at")
      .eq("id", who.creatorId)
      .single()

    if (!creator) return NextResponse.json({ error: "Creator not found" }, { status: 404 })

    const stripeAccountId = creator.stripe_account_id
    if (!stripeAccountId) {
      return NextResponse.json({ payouts: [], balance: null, balanceCurrency: null, upcoming: [] })
    }

    /* The page after a payout (lib/payments/payout-pages): only the list, read straight from Stripe, never kept. */
    const params = request ? new URL(request.url).searchParams : null
    if (params?.has("after")) {
      const after = payoutCursor(params.get("after"))
      if (!after) return NextResponse.json({ error: "Not a payout." }, { status: 400 })
      const page = await stripe.payouts.list({ limit: 100, starting_after: after, expand: ["data.destination"] }, { stripeAccount: stripeAccountId })
      return NextResponse.json({ payouts: page.data.map(payoutRowOf), hasMore: page.has_more === true }, { headers: { "Cache-Control": "no-store" } })
    }

    /* Per person, per store, per account: a team member's answer is theirs, and a new account is a new key. */
    const fresh = params?.get("fresh") === "1"
    const { body, cached } = await readPayoutsKept(payoutsReadKey(who.userId, creator.id, stripeAccountId), () => readPayouts(adminSupabase, creator), { fresh })
    if (cached) return NextResponse.json({ ...body, cached: true })
    return NextResponse.json(body)
  } catch (error: any) {
    console.error("[Stripe Payouts Error]", error)
    return NextResponse.json(
      { error: "Payouts could not be loaded. Try again in a moment." },
      { status: 500 }
    )
  }
}

async function readPayouts(
  adminSupabase: ReturnType<typeof createAdminClient>,
  creator: { id: string; stripe_account_id: string; stripe_connected_at?: string | null },
): Promise<Record<string, unknown>> {
  const stripeAccountId = creator.stripe_account_id

  /*
    STRIPE'S OWN FIGURES, IN STRIPE'S OWN CURRENCY. This used to convert
    the balance to dollars with a market rate and, when Stripe showed
    nothing, stand in Storelib's ledger or the creator's all time order
    totals for it. Every one of those was a number that was never going
    to reach the bank. Now the balance is Stripe's, in the currency Stripe
    holds it in (lib/payments/display-currency), and "Arriving soon" is
    Stripe's pending transactions with the day each becomes available.
  */
  /*
    STRIPE AND THE DATABASE AT ONCE. The dispute and tax figures need only
    the creator row, so they are read while Stripe answers instead of after
    it (lib below: storelibFigures). And no Stripe read holds the page past
    STRIPE_WAIT_MS: a slow one is marked unavailable (below), and the
    page keeps what it showed for that part until its next tick.
  */
  const figuresRead = storelibFigures(adminSupabase, creator.id)
  const missed: Record<string, true> = {}
  const [payoutsResult, balanceResult, accountResult, pendingResult] = await Promise.all([
    inTime(stripe.payouts.list(
      { limit: 100, expand: ["data.destination"] },
      { stripeAccount: stripeAccountId }
    ), { data: [] as Stripe.Payout[] }, () => (missed.payouts = true)),
    inTime(stripe.balance.retrieve(
      {},
      { stripeAccount: stripeAccountId }
    ), null, () => (missed.balance = true)),
    inTime(stripe.accounts.retrieve(stripeAccountId), null, () => (missed.account = true)),
    inTime(stripe.balanceTransactions.list(
      { limit: 100 },
      { stripeAccount: stripeAccountId }
    ), { data: [] as Stripe.BalanceTransaction[] }, () => (missed.pending = true)),
  ])

  // The payout schedule Stripe keeps for the account (payouts stay manual: Cash out)
  const schedule = (accountResult as any)?.settings?.payouts?.schedule
  const payoutScheduleInterval: string | null = schedule?.interval || null
  const payoutScheduleDelay: number | null = schedule?.delay_days ?? null

  const picked = pickBalance(balanceResult, (accountResult as any)?.default_currency ?? null)
  const balanceCurrency = picked?.currency ?? ((accountResult as any)?.default_currency || null)
  const upcoming = balanceCurrency ? upcomingByDay(pendingResult.data as any[], balanceCurrency) : []

  const payouts = payoutsResult.data.map(payoutRowOf)
  /* More than one page: the list fetches the rest as it is paged, the file reads them all (lib/payments/payout-pages). */
  const payoutsHasMore = (payoutsResult as { has_more?: boolean }).has_more === true

  const balance = balanceResult
    ? {
        available: balanceResult.available.map((b) => ({ amount: b.amount, currency: b.currency })),
        pending: balanceResult.pending.map((b) => ({ amount: b.amount, currency: b.currency })),
      }
    : null

  // Include account status for the client state machine
  const accountStatus = accountResult ? {
    charges_enabled: (accountResult as any).charges_enabled || false,
    payouts_enabled: (accountResult as any).payouts_enabled || false,
    details_submitted: (accountResult as any).details_submitted || false,
    requirements: {
      currently_due: (accountResult as any).requirements?.currently_due || [],
      eventually_due: (accountResult as any).requirements?.eventually_due || [],
      past_due: (accountResult as any).requirements?.past_due || [],
      disabled_reason: (accountResult as any).requirements?.disabled_reason || null,
    },
  } : null

  /* The same status the payments card shows, from the same account read. */
  const banks = (accountResult as any)?.external_accounts?.data as Array<{ object?: string; status?: string | null }> | undefined
  const paymentsStatus = accountResult
    ? getStorelibPaymentsStatus(
        statusFactsOf(
          accountResult as any,
          banks ? banks.filter((b) => b.object === "bank_account") : (accountResult as any).payouts_enabled ? [{ status: "new" }] : [],
          {
            everActive: !!(creator as { stripe_connected_at?: string | null }).stripe_connected_at,
            lastPayoutFailed: (payoutsResult.data[0] as { status?: string } | undefined)?.status === "failed",
          },
        ),
      )
    : null

  const { disputeData, taxData } = await figuresRead

  /* Only present when a Stripe read fell back: which parts the page should keep from before rather than show as empty. */
  const unavailable = Object.keys(missed).length ? missed : undefined
  return { payouts, payoutsHasMore, balance, balanceCurrency, upcoming, payoutScheduleInterval, payoutScheduleDelay, accountStatus, paymentsStatus, disputeData, taxData, ...(unavailable ? { unavailable } : {}) }
}

/** The longest one Stripe read may hold this answer. */
const STRIPE_WAIT_MS = 6_000

/** A Stripe read, or `fallback` if it fails or takes longer than STRIPE_WAIT_MS; `missed` is told when it fell back. */
function inTime<T, F>(read: Promise<T>, fallback: F, missed: () => void = () => {}): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    read.catch(() => {
      missed()
      return fallback
    }),
    new Promise<F>((resolve) => {
      timer = setTimeout(() => {
        missed()
        resolve(fallback)
      }, STRIPE_WAIT_MS)
    }),
  ]).finally(() => clearTimeout(timer))
}


/**
 * Storelib's own figures for the page: the negative balance and open
 * disputes, and the 1099-K totals for this year and last. One read of the
 * product ids, then the ledger and both order reads together. A failed read
 * leaves its figures at nothing rather than failing the answer.
 */
async function storelibFigures(admin: ReturnType<typeof createAdminClient>, creatorId: string) {
  const currentYear = new Date().getFullYear()
  const previousYear = currentYear - 1
  const disputeData = { negativeBalance: 0, activeDisputes: 0, totalDisputedAmount: 0, hasActiveDisputes: false }
  const taxData: { currentYear: TaxYear; previousYear: TaxYear; stripeExpressDashboardUrl: string | null } = {
    currentYear: { year: currentYear, grossCents: 0, transactionCount: 0, isEligible: false },
    previousYear: { year: previousYear, grossCents: 0, transactionCount: 0, isEligible: false },
    /* Tax forms stay in email. The Express dashboard is not opened from here. */
    stripeExpressDashboardUrl: null,
  }
  try {
    const [ledgerRead, productsRead] = await Promise.all([
      admin.from("seller_ledger").select("negative_balance").eq("creator_id", creatorId).maybeSingle(),
      admin.from("products").select("id").eq("creator_id", creatorId),
    ])
    disputeData.negativeBalance = (ledgerRead.data as { negative_balance?: number | null } | null)?.negative_balance || 0
    const ids = ((productsRead.data as { id: string }[] | null) || []).map((p) => p.id)
    if (ids.length > 0) {
      /* Every page (lib/payments/paged-read): a read stops at 1,000 rows, and these are figures. */
      const [disputedRead, taxRead] = await Promise.all([
        allPages((from, to) => admin.from("orders").select("id, amount_cents, created_at, currency").in("product_id", ids).eq("status", "disputed").order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to)),
        allPages((from, to) =>
          admin
            .from("orders")
            .select("id, amount_cents, created_at, status, currency")
            .in("product_id", ids)
            .in("status", ["completed", "refunded", "disputed"])
            .gte("created_at", `${previousYear}-01-01T00:00:00Z`)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        ),
      ])
      /* Disputes in the store's currency; the 1099-K years in US dollars, each sale at its own day's rate (lib/money/payout-figures). */
      const [disputed, years] = await Promise.all([
        disputedInStore(admin, creatorId, (disputedRead.data as { amount_cents: number | null; created_at: string; currency: string | null }[] | null) || []),
        taxYearsInUsd(admin, creatorId, (taxRead.data as { amount_cents: number | null; created_at: string; currency: string | null }[] | null) || [], currentYear),
      ])
      disputeData.activeDisputes = disputed.count
      disputeData.totalDisputedAmount = disputed.amountCents
      taxData.currentYear = years.currentYear
      taxData.previousYear = years.previousYear
    }
    disputeData.hasActiveDisputes = disputeData.activeDisputes > 0
  } catch {
    /* non-fatal */
  }
  return { disputeData, taxData }
}
