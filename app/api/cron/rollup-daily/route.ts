import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { requireBearerSecret } from "@/lib/api/require-secret"
import { ROLLUP } from "@/lib/analytics/events"
import { recordCronRun } from "@/lib/observability/report"
import { rollupFailures, statusForFailures } from "@/lib/observability/step-failures"
import { rollupAndScorePerfDay, type DailyPerfResult } from "@/lib/perf/daily"
import { rollupPendingSiteDays } from "@/lib/website-builder/web-performance-read"

/**
 * CRON: Refresh daily analytics rollups for yesterday.
 * Schedule: Run at 01:00 UTC daily (vercel.json).
 *
 * Two rollups, each a Postgres function that deletes the day's rows and
 * counts them again from the raw events, so a day can be run again at any
 * time and ends the same:
 *
 *   refresh_daily_rollup(date)             analytics_daily_rollups: views and
 *                                          orders per creator and product
 *                                          (supabase/migrations/20260225_daily_rollups.sql)
 *   analytics_refresh_property_day(date)   analytics_property_daily: visitors,
 *                                          sessions, page views, clicks and
 *                                          the breakdowns per creator,
 *                                          property and UTC day, and the day
 *                                          noted in analytics_rollup_days
 *                                          (supabase/sql/run-now part 61;
 *                                          docs/analytics/events.md)
 *
 * `?date=YYYY-MM-DD` runs one day, `?date=today` today so far, and
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD` every day from one to the other
 * inclusive, at most 92 a call, which is how the past is filled in the
 * first time. Today is never read from the property rollup, whatever is in
 * it: a day is complete only once it is over.
 *
 * ===========================================================================
 *  IT ANSWERS GET, BECAUSE THAT IS WHAT A CRON SENDS
 * ===========================================================================
 * This exported POST and nothing else, while vercel.json has scheduled it
 * daily since it was written. A Vercel cron issues a GET, so the schedule was
 * answered 405 every day and the rollup has never run — which, unlike a
 * crash, produces no error anywhere. It looks exactly like a table that
 * happens to be empty.
 *
 * (It was also being redirected before it got that far; see the note about
 * /api in proxy.ts. Two independent reasons the same job never ran.)
 *
 * POST stays, for a refresh asked for by hand.
 *
 * ===========================================================================
 *  THE PAST FILLS ITSELF
 * ===========================================================================
 * The reports read a finished day from the property rollup when it has been
 * rolled up, and count it from the raw events when it has not
 * (analytics_report, supabase/sql/run-now part 61). The figures are the
 * same either way; the rollup only makes a long period quick. So a plain
 * run also rolls up the most recent days of the last 400 that were
 * never rolled up (as many as BACKFILL_BUDGET_MS allows), so the first night
 * after the part runs fills the year, without anybody running `?from=`.
 */
/* Every run written down, and a failure reported (lib/observability/report, run-now part 68). */
export async function GET(request: Request) {
  return recordCronRun("/api/cron/rollup-daily", request, () => POST(request), { maxDurationS: maxDuration })
}

/* As long as the other crons may run: the first night after part 61 fills a year of days. */
export const maxDuration = 300

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 92
/*
  Days never rolled up, filled on each plain run: the newest first, and never
  past the budget. Every missing day of the window, not sixty: a day takes
  about 50 ms at a million page views (measured), and until a day is rolled
  up a long period counts it from the raw events, which for a year of a busy
  store is a report of many seconds (19 s measured, against 0.7 s rolled up).
  Each day is its own call and its own transaction, so a run stopped by the
  budget keeps every day it finished.
*/
const BACKFILL_WINDOW_DAYS = 400
const BACKFILL_PER_RUN = BACKFILL_WINDOW_DAYS
const BACKFILL_BUDGET_MS = 240_000
/** Days before yesterday whose views and orders rollup each plain run counts again (see below). */
const REFILL_DAYS = 6

/** The most recent days of the window that analytics_rollup_days does not name, newest first. */
async function missingDays(admin: ReturnType<typeof createAdminClient>, before: string): Promise<string[]> {
  const from = new Date(Date.parse(`${before}T00:00:00Z`) - BACKFILL_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10)
  const { data, error } = await admin.from(ROLLUP.daysTable).select("day").gte("day", from).lt("day", before)
  if (error) return []
  const rolled = new Set(((data ?? []) as Array<{ day: string }>).map((r) => String(r.day).slice(0, 10)))
  const out: string[] = []
  for (let t = Date.parse(`${before}T00:00:00Z`) - 86_400_000; out.length < BACKFILL_PER_RUN && t >= Date.parse(`${from}T00:00:00Z`); t -= 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10)
    if (!rolled.has(d)) out.push(d)
  }
  return out
}

function daysBetween(from: string, to: string): string[] | null {
  if (!DAY.test(from) || !DAY.test(to)) return null
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  const days: string[] = []
  for (let t = start; t <= end && days.length <= MAX_DAYS; t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10))
  return days.length > MAX_DAYS ? null : days
}

export async function POST(request: Request) {
  try {
    const denied = requireBearerSecret(request, "CRON_SECRET")
    if (denied) return denied

    const { searchParams } = new URL(request.url)
    const dateParam = searchParams.get("date")
    const from = searchParams.get("from")
    const to = searchParams.get("to")

    const admin = createAdminClient()

    // Determine target date(s)
    let dates: string[]
    if (from || to) {
      const range = daysBetween(from ?? "", to ?? "")
      if (!range) return NextResponse.json({ error: `from and to are YYYY-MM-DD, in order, at most ${MAX_DAYS} days` }, { status: 400 })
      dates = range
    } else if (dateParam === "today") {
      // Incremental rollup for current day (partial data)
      dates = [new Date().toISOString().slice(0, 10)]
    } else if (dateParam) {
      if (!DAY.test(dateParam)) return NextResponse.json({ error: "date is YYYY-MM-DD or today" }, { status: 400 })
      dates = [dateParam]
    } else {
      // Default: yesterday
      dates = [new Date(Date.now() - 86400000).toISOString().slice(0, 10)]
    }
    const started = Date.now()
    /* A plain run also fills a few days the property rollup never had (see above). */
    const backfill = !from && !to && !dateParam ? await missingDays(admin, dates[0]) : []

    const results: Array<{ date: string; rows: number | null; error?: string; properties: number | null; propertiesError?: string; backfill?: boolean }> = []

    for (const date of dates) {
      const { data, error } = await admin.rpc("refresh_daily_rollup", {
        target_date: date,
      })
      /* One day at a time, so a long range never holds one long transaction. */
      const property = await admin.rpc(ROLLUP.refresh, { p_day: date })

      results.push({
        date,
        rows: error ? null : (data as number),
        error: error?.message,
        properties: property.error ? null : (property.data as number),
        propertiesError: property.error?.message,
      })
    }

    /* Storelib's own speed: the day's samples rolled up and its official Health Index written (lib/perf/daily.ts, part 126). */
    const perf: DailyPerfResult[] = []
    for (const date of dates) perf.push(await rollupAndScorePerfDay(date).catch((e) => ({ day: date, rolledUp: null, score: null, error: String(e) })))

    /*
      Published websites' own speed (Website settings › Performance, part 210):
      every finished day with page views and no rollup yet, then the
      retention sweep. A minute at most; what is left is done the next night
      or when the page is read.
    */
    const sites = await rollupPendingSiteDays(admin, Date.now(), 60_000).catch((e) => ({ days: 0, rows: 0, left: -1, cleaned: null, error: String(e) }))

    /*
      THE WEEK BEFORE YESTERDAY COUNTED AGAIN (round 88). analytics_daily_rollups (views and orders per product,
      which the creators' notifications read for "views but no sales") was only ever counted for yesterday, so a
      night the job did not run, or failed, left that day out of it for good. Counting a day again deletes its rows
      and counts them from the raw events, which are kept (only an account's deletion removes any), so each plain
      run counts the REFILL_DAYS before yesterday again: a missed night is filled the night after, within a week.
    */
    if (!from && !to && !dateParam) {
      const yesterday = Date.parse(`${dates[0]}T00:00:00Z`)
      for (let n = 1; n <= REFILL_DAYS; n++) {
        if (Date.now() - started > BACKFILL_BUDGET_MS) break
        const date = new Date(yesterday - n * 86_400_000).toISOString().slice(0, 10)
        const { data, error } = await admin.rpc("refresh_daily_rollup", { target_date: date })
        results.push({ date, rows: error ? null : (data as number), error: error?.message, properties: null, backfill: true })
      }
    }

    for (const date of backfill) {
      if (Date.now() - started > BACKFILL_BUDGET_MS) break
      const property = await admin.rpc(ROLLUP.refresh, { p_day: date })
      results.push({ date, rows: null, properties: property.error ? null : (property.data as number), propertiesError: property.error?.message, backfill: true })
    }

    /* A step that failed makes the run fail (500), so recordCronRun records it and alerts (lib/observability/step-failures.ts). */
    const failed = rollupFailures(results, perf, sites)
    if (failed.length) console.error(`[cron/rollup-daily] ${failed.length} steps failed: ${failed.slice(0, 5).join("; ")}`)
    return NextResponse.json({ success: failed.length === 0, failed, results, perf, sites }, { status: statusForFailures(failed) })
  } catch (error) {
    console.error("[cron/rollup-daily] Error:", error)
    return NextResponse.json(
      { error: "Rollup refresh failed" },
      { status: 500 },
    )
  }
}
