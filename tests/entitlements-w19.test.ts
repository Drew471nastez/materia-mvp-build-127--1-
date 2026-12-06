/**
 * WAVE 19, ENTITLEMENTS: WHAT EACH PLAN MAY DO, ENFORCED ON THE SERVER.
 *
 * Websites Free 2 / Grow 5 / Pro 10 (every door, two at once included),
 * pages unlimited (the hidden 500 ceiling only), storage 5/10/25 GB with the
 * grandfather rule and the real size checked after a signed upload, Storelib
 * AI counted atomically with a monthly cost cap, custom domains Grow and Pro
 * only (kept, not served, after a downgrade), Storelib branding and the paid
 * membership badge decided at render time, and a downgrade that never deletes
 * anything. Every database is a fake; nothing real is called.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { entitledPlanId, PAGES_PER_SITE_ABUSE_CEILING, PLAN_CONFIG, publicPlans, UPGRADE_PATH } from "@/lib/billing/plan-config"
import { siteCountGate, siteLimits, sitePageGate, websiteLimitDetail, websiteLimitMessage } from "@/lib/sites/plan"
import { isLibraryFullError, keptWithinLimit, librarySlotsLeft, librarySpace, websiteLimitFor, websitesUsed } from "@/lib/website-builder/library-limit"
import { THEME_INSTALL_LIMIT } from "@/lib/website-builder/theme-registry"
import { checkUploadAllowed, creatorStorageEntitlement, getCreatorTotalStorageUsage, overQuotaAfterReserve, storageFullMessage } from "@/lib/storage/quota"
import { aiPeriod, aiRefusalMessage, aiUsageFrom, readAiUsage, reserveAiEdit, settleAiEdit, type AiReservation } from "@/lib/ai-usage/quota"
import { aiRequestKey } from "@/lib/ai-usage/request-key"
import { domainServedForPlan, downgradedRedirect, storelibAddressFor } from "@/lib/custom-domains/plan-gate"
import { poweredByShown } from "@/lib/storelib-theme/compat/powered-by"
import { PAID_BADGE_FALLBACK, paidBadgeLabel } from "@/lib/billing/paid-badge"
import { verifiedBadgeLabels } from "@/lib/store-builder/defaults"
import { publishAllowance, PUBLISH_GRACE_DAYS } from "@/lib/sites/publish-allowance"
import { aiUsageWords } from "@/components/website-builder/ai-usage-line"
import { libraryFullSentence } from "@/app/(storelib)/app/website-builder/library-full-dialog"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`)
  }
}
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")
const GB = 1024 ** 3

/* ── a small fake of the Supabase query builder: tables of rows, filters, counts, writes ── */
type Row = Record<string, unknown>
interface FakeOpts {
  fail?: Record<string, { code?: string; message: string }>
  rpc?: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
}
function fakeDb(tables: Record<string, Row[]>, opts: FakeOpts = {}) {
  const log: string[] = []
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select"
    let head = false
    let payload: Row | Row[] | null = null
    let single: "one" | "maybe" | null = null
    const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)))
    const run = async () => {
      const failure = opts.fail?.[`${table}.${op}`]
      if (failure) return { data: null, error: failure, count: null }
      if (!(table in tables) && op === "select") return { data: null, error: { code: "42P01", message: `relation "${table}" does not exist` }, count: null }
      if (op === "select") {
        const out = rows()
        if (head) return { data: null, error: null, count: out.length }
        if (single) return { data: out[0] ?? null, error: null }
        return { data: out, error: null }
      }
      if (op === "delete") {
        const gone = rows()
        tables[table] = (tables[table] ?? []).filter((r) => !gone.includes(r))
        log.push(`delete ${table} ${gone.length}`)
        return { data: null, error: null }
      }
      if (op === "update") {
        for (const r of rows()) Object.assign(r, payload as Row)
        log.push(`update ${table}`)
        return { data: rows(), error: null }
      }
      const list = (Array.isArray(payload) ? payload : [payload]) as Row[]
      tables[table] = [...(tables[table] ?? []), ...list.map((r) => ({ id: `${table}-${(tables[table]?.length ?? 0) + 1}`, ...r }))]
      log.push(`${op} ${table}`)
      return { data: single ? list[0] : list, error: null }
    }
    const q: Record<string, unknown> = {
      select(_c?: string, o?: { head?: boolean }) {
        if (op === "select") head = !!o?.head
        return q
      },
      insert(p: Row | Row[]) {
        op = "insert"
        payload = p
        return q
      },
      upsert(p: Row | Row[]) {
        op = "upsert"
        payload = p
        return q
      },
      update(p: Row) {
        op = "update"
        payload = p
        return q
      },
      delete() {
        op = "delete"
        return q
      },
      eq(k: string, v: unknown) {
        filters.push((r) => r[k] === v)
        return q
      },
      neq(k: string, v: unknown) {
        filters.push((r) => r[k] !== v)
        return q
      },
      in(k: string, vs: unknown[]) {
        filters.push((r) => vs.includes(r[k]))
        return q
      },
      gte(k: string, v: string) {
        filters.push((r) => String(r[k] ?? "") >= v)
        return q
      },
      not(k: string, _o: string, v: string) {
        const prefix = v.replace(/%$/, "")
        filters.push((r) => !String(r[k] ?? "").startsWith(prefix))
        return q
      },
      order() {
        return q
      },
      limit() {
        return q
      },
      maybeSingle() {
        single = "maybe"
        return run()
      },
      single() {
        single = "one"
        return run()
      },
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        return run().then(res, rej)
      },
    }
    return q
  }
  return { from, log, tables, ...(opts.rpc ? { rpc: opts.rpc } : {}) } as unknown as { from: (t: string) => never; log: string[]; tables: Record<string, Row[]>; rpc?: FakeOpts["rpc"] }
}

const creator = (plan: string, status: string | null = "active") => ({ id: "c1", user_id: "u1", subscription_plan_id: plan, subscription_status: status })
const installs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, creator_id: "c1", status: i === 0 ? "published" : "draft" }))
/* The refusal half of a reservation, or null when it started. */
const refused = (r: AiReservation) => (r.ok ? null : (r as Extract<AiReservation, { ok: false }>))
const codeSites = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, creator_id: "c1", status: "draft" }))

async function main() {
  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nThe effective plan")
  check("past_due keeps the paid plan's features (Stripe is retrying)", entitledPlanId("growth", "past_due") === "growth" && entitledPlanId("pro", "past_due") === "pro")
  check("canceled, unpaid, incomplete_expired read as Free", ["canceled", "unpaid", "incomplete_expired", "incomplete"].every((s) => entitledPlanId("pro", s) === "free"))
  check("an empty status is active (an admin's plan, an old row)", entitledPlanId("grow", null) === "growth" && entitledPlanId("pro", "") === "pro")
  check("creatorSitePlan reads that rule, never a plan from the browser", /ENTITLING_STATUSES as readonly string\[\]\)\.includes\(status\)/.test(read("lib/sites/plan-server.ts")))

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nWebsites: Free 2, Grow 5, Pro 10")
  check("the limits", websiteLimitFor("free") === 2 && websiteLimitFor("growth") === 5 && websiteLimitFor("grow") === 5 && websiteLimitFor("pro") === 10)
  check("the library's drawn ceiling is the largest plan's", THEME_INSTALL_LIMIT === PLAN_CONFIG.pro.maxSites)
  check("a refusal says usage against the limit and the upgrade", websiteLimitMessage("free", 2) === "You have 2 of 2 websites on Free. Remove one, or upgrade to Grow for up to 5 websites.", websiteLimitMessage("free", 2))
  check("  Pro has nothing to upgrade to", !/upgrade/i.test(websiteLimitMessage("pro", 10)))
  check("  the machine half links the upgrade page", websiteLimitDetail("growth", 5).upgradeUrl === UPGRADE_PATH && websiteLimitDetail("pro", 10).upgradeUrl === null && websiteLimitDetail("free", 2).limit === 2)
  check("siteCountGate refuses at the limit, allows under it", siteCountGate("free", 2) !== null && siteCountGate("free", 1) === null && siteCountGate("pro", 9) === null)

  {
    const db = fakeDb({ creators: [creator("free")], store_theme_installs: installs(1), sites: codeSites(1) })
    check("code sites and library websites count together", (await websitesUsed(db, "c1")) === 2)
    check("  Free with 2 has no room", (await librarySlotsLeft(db as never, "c1")) === 0)
    const space = await librarySpace(db, "c1")
    check("  and the refusal names 2 of 2 on Free", space.message.startsWith("You have 2 of 2 websites on Free") && space.limit === 2 && space.used === 2, space)
  }
  {
    const db = fakeDb({ creators: [creator("growth", "past_due")], store_theme_installs: installs(4), sites: [] })
    check("Grow past_due with 4 has one more", (await librarySlotsLeft(db as never, "c1")) === 1)
  }
  {
    const db = fakeDb({ creators: [creator("pro", "canceled")], store_theme_installs: installs(3), sites: [] })
    check("a canceled Pro is Free: 3 kept, none more", (await librarySlotsLeft(db as never, "c1")) === 0 && db.tables.store_theme_installs.length === 3)
  }
  {
    const db = fakeDb({ creators: [creator("pro")], store_theme_installs: installs(2) }, { fail: { "creators.select": { message: "timeout" } } })
    check("a plan that cannot be read is full, never Free's or Pro's number", (await librarySlotsLeft(db as never, "c1")) === 0)
  }
  {
    /* Two requests at once: both counted 1 (one left on Free), both inserted; each counts again after its own insert. */
    const db = fakeDb({ creators: [creator("free")], store_theme_installs: installs(1), sites: [] })
    const before = await Promise.all([librarySlotsLeft(db as never, "c1"), librarySlotsLeft(db as never, "c1")])
    db.tables.store_theme_installs.push({ id: "newA", creator_id: "c1" }, { id: "newB", creator_id: "c1" })
    const keptB = await keptWithinLimit(db as never, "c1", "newB")
    const keptA = await keptWithinLimit(db as never, "c1", "newA")
    check("concurrency: both passed the count before the insert", before[0] === 1 && before[1] === 1)
    check("  the recount backs the later one out and the limit holds", !keptB && keptA && db.tables.store_theme_installs.length === 2, db.tables.store_theme_installs.map((r) => r.id))
    check("  and it removes only its own new row, never an existing website", db.tables.store_theme_installs.some((r) => r.id === "i0") && db.tables.store_theme_installs.some((r) => r.id === "newA"))
  }
  {
    /* A downgrade: Pro with 6 websites is now Free. Nothing is removed by reading or refusing. */
    const db = fakeDb({ creators: [creator("pro", "canceled")], store_theme_installs: installs(6), sites: [] })
    const space = await librarySpace(db, "c1")
    check("over the limit after a downgrade: new ones refused, all 6 kept", space.left === 0 && space.used === 6 && db.tables.store_theme_installs.length === 6 && !db.log.some((l) => l.startsWith("delete")))
  }
  check("the database's refusal is read", isLibraryFullError({ message: "library_full" }))
  {
    const sql = read("supabase/sql/run-now/481_w19_website_limits.sql")
    const nums = /WHEN v_plan IN \('pro', 'professional'\) THEN (\d+) WHEN v_plan IN \('growth', 'grow'\) THEN (\d+) ELSE (\d+)/.exec(sql)
    check("part 481: the SQL numbers are plan-config's", !!nums && Number(nums[1]) === PLAN_CONFIG.pro.maxSites && Number(nums[2]) === PLAN_CONFIG.growth.maxSites && Number(nums[3]) === PLAN_CONFIG.free.maxSites, nums?.slice(1))
    check("  past_due keeps the plan in SQL too", /NOT IN \('active', 'trialing', 'past_due'\)/.test(sql))
    check("  one lock per creator shared by both tables, before the count", (sql.match(/hashtextextended\('storelib_websites:' \|\| new\.creator_id::text, 0\)/g) ?? []).length === 2)
    check("  both tables counted, triggers on both", /FROM public\.store_theme_installs WHERE creator_id/.test(sql) && /FROM public\.sites WHERE creator_id/.test(sql) && /CREATE TRIGGER sites_website_limit BEFORE INSERT ON public\.sites/.test(sql) && /CREATE TRIGGER store_theme_installs_library_limit BEFORE INSERT/.test(sql))
    check("  only inserts: nothing deleted or updated", !/\bDELETE FROM\b|\bUPDATE public\./i.test(sql))
  }
  {
    const projects = read("lib/sites/projects.ts")
    check("a code site counts every website and recounts after its insert", /websitesUsed\(supabase, creatorId\)/.test(projects) && /const after = await websitesUsed/.test(projects) && /from\("sites"\)\.delete\(\)\.eq\("id", site\.id\)/.test(projects))
    const doors: [string, RegExp][] = [
      ["app/api/website-builder/themes/[installId]/duplicate/route.ts", /keptWithinLimit\(admin, creator\.id/],
      ["app/api/website-builder/themes/add/route.ts", /keptWithinLimit\(admin, creator\.id/],
      ["app/api/website-builder/themes/import/route.ts", /librarySlotsLeft\(supabase, creator\.id\)/],
      ["app/api/themes/marketplace/add/route.ts", /librarySlotsLeft\(supabase, creator\.id\)/],
      ["lib/website-builder/create-website.ts", /keptWithinLimit\(admin, creatorId, installId\)/],
      ["lib/themes/imported-theme-store.ts", /keptWithinLimit\(admin, creatorId/],
      ["lib/themes/theme-update.ts", /keptWithinLimit\(db, creatorId, copyId\)/],
    ]
    for (const [file, re] of doors) check(`  the door ${file.split("/").slice(-2).join("/")} asks the plan's limit`, re.test(read(file)))
    check("  duplicate, add and import answer with usage vs limit", /libraryRefusalBody\(await librarySpace\(/.test(read("app/api/website-builder/themes/[installId]/duplicate/route.ts")))
    check("  an AI-generated website goes through the same door (Start with AI uses createStartWebsite)", /createStartWebsite\(/.test(read("app/api/website-builder/themes/create/route.ts")))
    check("the library sheet says usage, plan and upgrade", /You have 2 of 2 websites on Free/.test(libraryFullSentence("create", { limit: 2, used: 2, planName: "Free", upgradeUrl: UPGRADE_PATH })))
  }

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nPages: unlimited, a hidden ceiling only")
  check("no plan has a page limit", Object.values(PLAN_CONFIG).every((p) => p.maxPagesPerSite === null) && publicPlans().every((p) => p.pagesUnlimited === true))
  check("a page is never refused under the ceiling, on any plan", sitePageGate("free", 499) === null && sitePageGate("free", 60) === null && siteLimits("free").maxPages === PAGES_PER_SITE_ABUSE_CEILING)
  check("the ceiling refusal never names a plan", sitePageGate("free", 500) !== null && !/plan|upgrade/i.test(sitePageGate("free", 500) ?? ""))
  check("the agents' page caps are the abuse ceiling, not 60", /MAX_PAGES = PAGES_PER_SITE_ABUSE_CEILING/.test(read("lib/website-builder/agent/page-builder-server.ts")) && /existing\.length >= PAGES_PER_SITE_ABUSE_CEILING/.test(read("lib/agent-access/project.ts")))

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nStorage: 5 / 10 / 25 GB, grandfathered 25 / 100")
  const storageDb = (plan: string, status: string | null, opts: { snapshot?: Row[] | null; sub?: string | null; files?: number[]; videos?: number[] } = {}) =>
    fakeDb({
      creators: [creator(plan, status)],
      ...(opts.snapshot === null ? {} : { storage_grandfather: opts.snapshot ?? [] }),
      subscriptions: [{ creator_id: "c1", stripe_subscription_id: opts.sub ?? "sub_1" }],
      digital_assets: (opts.files ?? []).map((size, i) => ({ id: `a${i}`, file_size: size, upload_status: "completed", product: { creator_id: "c1" }, "product.creator_id": "c1" })),
      media_videos: (opts.videos ?? []).map((size, i) => ({ id: `v${i}`, creator_id: "c1", provider: "storage", status: "ready", size_bytes: size })),
      products: [],
    })
  check("Free 5 GB", (await creatorStorageEntitlement(storageDb("free", "active"), "c1")).limits.storageQuotaBytes === 5 * GB)
  check("a new Grow subscriber 10 GB", (await creatorStorageEntitlement(storageDb("growth", "active"), "c1")).limits.storageQuotaBytes === 10 * GB)
  check("a new Pro subscriber 25 GB", (await creatorStorageEntitlement(storageDb("pro", "active"), "c1")).limits.storageQuotaBytes === 25 * GB)
  {
    const snap = [{ creator_id: "c1", plan_id: "growth", stripe_subscription_id: "sub_1" }]
    const e = await creatorStorageEntitlement(storageDb("growth", "active", { snapshot: snap }), "c1")
    check("a Grow subscriber from before keeps 25 GB on the same subscription", e.limits.storageQuotaBytes === 25 * GB && e.grandfathered)
    check("  and while past_due", (await creatorStorageEntitlement(storageDb("growth", "past_due", { snapshot: snap }), "c1")).limits.storageQuotaBytes === 25 * GB)
    check("  but not on a new subscription", (await creatorStorageEntitlement(storageDb("growth", "active", { snapshot: snap, sub: "sub_2" }), "c1")).limits.storageQuotaBytes === 10 * GB)
    check("  and not once canceled (Free, 5 GB)", (await creatorStorageEntitlement(storageDb("growth", "canceled", { snapshot: snap }), "c1")).limits.storageQuotaBytes === 5 * GB)
    const pro = [{ creator_id: "c1", plan_id: "pro", stripe_subscription_id: "sub_1" }]
    check("a Pro subscriber from before keeps 100 GB", (await creatorStorageEntitlement(storageDb("pro", "active", { snapshot: pro }), "c1")).limits.storageQuotaBytes === 100 * GB)
  }
  check("before part 478 (no snapshot table) a paying plan is never cut", (await creatorStorageEntitlement(storageDb("growth", "active", { snapshot: null }), "c1")).limits.storageQuotaBytes === 25 * GB)
  check("a canceled Pro is measured against Free, not Pro (the old reading had no status)", (await creatorStorageEntitlement(storageDb("pro", "canceled"), "c1")).planId === "free")
  {
    const db = storageDb("free", "active", { videos: [2 * GB], files: [] })
    check("one usage number: community videos count with product files", (await getCreatorTotalStorageUsage(db, "c1")) === 2 * GB)
    const refused = await checkUploadAllowed(db as never, "c1", 3.5 * GB)
    check("an upload over the quota is refused with usage against the limit", refused.allowed === false && /You are using 2 GB of 5 GB on Free/.test((refused as { reason: string }).reason) && /nothing already uploaded is affected/.test((refused as { reason: string }).reason), refused)
    check("an upload that fits is allowed", (await checkUploadAllowed(db as never, "c1", 1 * GB)).allowed === true)
    check("a declared size of zero or NaN is refused", (await checkUploadAllowed(db as never, "c1", 0)).allowed === false && (await checkUploadAllowed(db as never, "c1", Number.NaN)).allowed === false)
  }
  {
    /* Two reservations at once: both passed before either was written; counted again with both written, over. */
    const db = storageDb("free", "active", { videos: [3 * GB, 2.5 * GB] })
    check("concurrent reservations: the recount after writing finds it over", (await overQuotaAfterReserve(db as never, "c1")) !== null)
    check("  under the quota the recount lets it go", (await overQuotaAfterReserve(storageDb("free", "active", { videos: [1 * GB] }) as never, "c1")) === null)
  }
  {
    const full = storageDb("free", "active", { videos: [6 * GB] })
    const msg = await storageFullMessage(full as never, "c1")
    check("over the quota after a downgrade: no new uploads anywhere, nothing deleted", !!msg && /new uploads are paused/.test(msg!) && /nothing already uploaded is affected/.test(msg!) && full.tables.media_videos.length === 1)
  }
  {
    const prepare = read("app/api/v2/upload/prepare/route.ts")
    check("prepare: checked before the signed URL, the reservation counted again after it is written", prepare.indexOf("checkUploadAllowed(admin, creator.id, fileSize)") < prepare.indexOf("createSignedUploadUrl(filePath)") && prepare.indexOf("overQuotaAfterReserve(admin, creator.id)") < prepare.indexOf("createSignedUploadUrl(filePath)"))
    check("  and backs out only its own pending row", /from\("digital_assets"\)\.delete\(\)\.eq\("id", asset\.id\)\.eq\("upload_status", "pending"\)/.test(prepare))
    const complete = read("app/api/v2/upload/complete/route.ts")
    check("complete: the stored object's real size, not the declared one, against the quota", /storedObjectSize\(admin, bucket, pending\.file_path\)/.test(complete) && /checkUploadAllowed\(admin, creator\.id, extra\)/.test(complete))
    check("  over it, only that upload's object is removed", /remove\(\[pending\.file_path\]\)/.test(complete))
    const courses = read("lib/courses/manage.ts")
    check("courses: the same quota, and the real size checked on completion (a replaced video counts only what it adds)", /courseQuotaRefusal\(db, o\.creatorId, size\)/.test(courses) && /courseQuotaRefusal\(db, o\.creatorId, size - replacing\)/.test(courses))
    const videos = read("lib/communities/server/videos.ts")
    check("community videos: the same quota, reserved, recounted and checked on completion", /creatorStorageEntitlement/.test(videos) && /overQuotaAfterReserve/.test(videos) && /const extra = size - \(Number\(video\.size_bytes\) \|\| 0\)/.test(videos))
    check("product videos and link page files: no new upload over the quota", /storageFullMessageForUser/.test(read("app/api/storage/upload-video/route.ts")) && /storageFullMessage\(adminSupabase, creator\.id\)/.test(read("app/api/onepage/signed-upload-url/route.ts")))
  }

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nStorelib AI: counted atomically, with a monthly cost cap")
  check("the allowances are plan-config's, never unlimited", PLAN_CONFIG.free.aiEditsPerMonth === 100 && PLAN_CONFIG.growth.aiEditsPerMonth === 500 && PLAN_CONFIG.pro.aiEditsPerMonth === 1000)
  /* Changed on purpose (wave 20): $1 / $8 / $40 stopped Start with AI (one build is about $14.50 of model calls); every plan can now build the websites it keeps (tests/ai-generation-w20.test.ts). */
  check("the cost caps: Free $35, Grow $75, Pro $200", PLAN_CONFIG.free.aiMonthlyCostCapUsd === 35 && PLAN_CONFIG.growth.aiMonthlyCostCapUsd === 75 && PLAN_CONFIG.pro.aiMonthlyCostCapUsd === 200)
  check("  and the cap is never in the public projection", publicPlans().every((p) => !("aiMonthlyCostCapUsd" in p)))
  check("the month is a calendar month, UTC", aiPeriod(new Date("2026-12-31T23:59:00Z")).period === "2026-12" && aiPeriod(new Date("2026-12-31T23:59:00Z")).resetsAt === "2027-01-01T00:00:00.000Z")
  {
    /* A ledger fake with the SQL function's semantics: one call at a time (the advisory lock), count, check, insert. */
    const ledger: { id: string; creator: string; status: string; counts: boolean; cost: number; key: string | null }[] = []
    let chain = Promise.resolve()
    const rpc = (fn: string, a: Record<string, unknown>) => {
      const work = async () => {
        if (fn === "ai_usage_reserve") {
          const mine = ledger.filter((r) => r.creator === a.p_creator)
          const existing = a.p_key ? mine.find((r) => r.key === a.p_key) : undefined
          const edits = mine.filter((r) => r.counts && (r.status === "reserved" || r.status === "settled")).length
          const cost = mine.reduce((s, r) => s + r.cost, 0)
          if (existing) return { data: { ok: true, id: existing.id, repeat: true, edits, cost }, error: null }
          if (edits >= Number(a.p_edit_limit)) return { data: { ok: false, reason: "edits", edits, cost }, error: null }
          if (cost >= Number(a.p_cost_cap)) return { data: { ok: false, reason: "cost", edits, cost }, error: null }
          const id = `r${ledger.length + 1}`
          ledger.push({ id, creator: String(a.p_creator), status: "reserved", counts: true, cost: 0, key: (a.p_key as string) ?? null })
          return { data: { ok: true, id, edits: edits + 1, cost }, error: null }
        }
        if (fn === "ai_usage_settle") {
          const r = ledger.find((x) => x.id === a.p_ref || x.key === a.p_ref)
          if (r && r.status === "reserved") {
            r.status = String(a.p_status)
            r.counts = a.p_status === "settled"
            r.cost = a.p_status === "released" ? 0 : Math.max(r.cost, Number(a.p_cost) || 0)
          }
          return { data: null, error: null }
        }
        if (fn === "ai_usage_summary") {
          const mine = ledger.filter((r) => r.creator === a.p_creator)
          return { data: { edits: mine.filter((r) => r.counts && (r.status === "reserved" || r.status === "settled")).length, cost: mine.reduce((s, r) => s + r.cost, 0) }, error: null }
        }
        return { data: null, error: { code: "PGRST202", message: "could not find the function" } }
      }
      const next = chain.then(work)
      chain = next.then(() => undefined, () => undefined)
      return next
    }
    const free = creator("free")
    for (let i = 0; i < 98; i++) ledger.push({ id: `old${i}`, creator: "c1", status: "settled", counts: true, cost: 0.001, key: null })
    const db = fakeDb({ creators: [free] }, { rpc })
    const burst = await Promise.all(Array.from({ length: 6 }, () => reserveAiEdit(db as never, "c1", { kind: "theme_agent" })))
    const took = burst.filter((r) => r.ok).length
    check("six parallel requests with 2 edits left: exactly 2 start", took === 2, burst.map((r) => r.ok))
    /* Changed on purpose (wave 20): the refusal reads "You've used this month's AI edits on Free (100 of 100). Upgrade to Grow ... or wait until ...". */
    check("  the others are 429 with usage and when it starts again, never unlimited", burst.map(refused).filter(Boolean).every((r) => r!.status === 429 && r!.code === "ai_quota" && /AI edits on Free \(100 of 100\)/.test(r!.error) && !/unlimited/i.test(r!.error)))
    const first = burst.find((r) => r.ok) as { ok: true; id: string }
    await settleAiEdit(db as never, "c1", first.id, { result: "refunded", costUsd: 0.02 })
    const again = await reserveAiEdit(db as never, "c1", { kind: "theme_agent", key: "req:retry-123456" })
    check("a failed run is refunded: its edit is free again", again.ok)
    const retry = await reserveAiEdit(db as never, "c1", { kind: "theme_agent", key: "req:retry-123456" })
    check("  a retry with the same key is the same reservation, not a second edit", retry.ok && again.ok && (retry as { id: string }).id === (again as { id: string }).id)
    const used = await readAiUsage(db as never, "c1")
    check("  usage and remaining read from the ledger", used?.source === "ledger" && used.editsUsed === 100 && used.editsLeft === 0, used)
    check("  a refunded run's cost still counts toward the cap", (used?.costUsd ?? 0) >= 0.02)
  }
  {
    /* The cost cap: Grow with edits left but $8 spent. */
    const rpc = async (fn: string) => (fn === "ai_usage_reserve" ? { data: { ok: false, reason: "cost", edits: 40, cost: 8.2 }, error: null } : { data: null, error: null })
    const r = await reserveAiEdit(fakeDb({ creators: [creator("growth")] }, { rpc }) as never, "c1", { kind: "code_site" })
    check("the cost cap stops Storelib AI even with edits left", refused(r)?.status === 429 && refused(r)?.code === "ai_cost_cap" && /460 of 500 edits are left/.test(refused(r)?.error ?? ""), r)
  }
  {
    /* Before part 483: the rows runs leave, the same limits. */
    const rpc = async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function public.ai_usage_reserve" } })
    const month = aiPeriod(new Date()).start
    const db = fakeDb(
      {
        creators: [creator("free")],
        site_agent_runs: Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, creator_id: "c1", created_at: month, provider: i < 5 ? "own:openai" : "openai", cost_usd: 0.001 })),
        storelib_ai_runs: Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, creator_id: "c1", created_at: month, provider: "anthropic" })),
        ai_site_jobs: [],
      },
      { rpc },
    )
    const r = await reserveAiEdit(db as never, "c1", { kind: "theme_agent" })
    check("before part 483: 55 code runs (own key left out) + 50 theme runs is over Free's 100", refused(r)?.code === "ai_quota" && refused(r)?.usage?.editsUsed === 105, refused(r)?.usage)
    const fresh = fakeDb({ creators: [creator("free")], site_agent_runs: [], storelib_ai_runs: [], ai_site_jobs: [] }, { rpc })
    const ok = await reserveAiEdit(fresh as never, "c1", { kind: "theme_agent" })
    check("  and a fresh month starts with no reservation id to settle", ok.ok && ok.id === null && ok.usage.source === "legacy")
  }
  {
    const r = await reserveAiEdit(fakeDb({ creators: [creator("pro")] }, { fail: { "creators.select": { message: "timeout" } } }) as never, "c1", { kind: "theme_agent" })
    /* Changed on purpose (wave 20): AI keeps working when the fault is ours. A usage that cannot be read lets the run go, uncounted and logged; a ledger that answered with an error counts the rows instead (tests/ai-generation-w20.test.ts). */
    check("a usage that cannot be read lets the run go, uncounted", r.ok && r.uncounted === "unreadable")
    const broken = await reserveAiEdit(fakeDb({ creators: [creator("pro")] }, { rpc: async () => ({ data: null, error: { code: "57014", message: "statement timeout" } }) }) as never, "c1", { kind: "theme_agent" })
    check("  a ledger that answered with an error counts from the rows instead", broken.ok && broken.usage?.source === "legacy")
  }
  check("request keys are plain ids only", aiRequestKey("abc12345") === "req:abc12345" && aiRequestKey("bad key!") === null && aiRequestKey(42) === null)
  check("the usage line never says unlimited", !/unlimited/i.test(aiUsageWords({ editsUsed: 37, editsLimit: 100, editsLeft: 63, resetsAt: "2027-01-01T00:00:00Z" })) && /37 of 100 AI edits used this month · 63 left/.test(aiUsageWords({ editsUsed: 37, editsLimit: 100, editsLeft: 63, resetsAt: "2027-01-01T00:00:00Z" })))
  check("the refusal for the cost cap names edits left", /3 of 100 edits are left/.test(aiRefusalMessage(aiUsageFrom("free", 97, 1.2, new Date(), "ledger"), "cost")))
  {
    const theme = read("app/api/website-builder/themes/[installId]/agent/route.ts")
    check("Ask AI reserves before the stream and the model, settles in finally", theme.indexOf("reserveAiEdit(aiDb") < theme.indexOf("new ReadableStream") && /settleAiEdit\(aiDb, creatorId, aiReserved\.id/.test(theme) && /aiRun\.own \? "released"/.test(theme))
    const code = read("app/api/sites/[siteId]/agent/route.ts")
    check("the code site agent reserves before its stream and skips the older count", code.indexOf("reserveAiEdit(aiDb") < code.indexOf("new ReadableStream") && /quotaReserved: true/.test(code))
    for (const f of ["app/api/website-builder/themes/create/route.ts", "app/api/website-builder/themes/[installId]/ai-edit/route.ts", "app/api/website-builder/themes/[installId]/redesign/route.ts", "app/api/website-builder/ai-jobs/[jobId]/continue/route.ts"]) {
      check(`  the AI job door ${f.split("/").slice(-2).join("/")} takes an edit first`, /reserveJobEdit\(/.test(read(f)))
    }
    /* Changed on purpose (wave 20): the job's options go along (a job staff started is not stopped), and an agent job stops inside its runner with the allowance's own code. */
    check("  a long job stops at the cost cap before its next turn", /jobCostCapStop\(admin as never, job\.creatorId, job\)/.test(read("lib/website-builder/ai-site/runner.ts")))
    const sql = read("supabase/sql/run-now/483_w19_ai_usage_ledger.sql")
    check("part 483: one lock per creator and month, count, cap and insert in one function", /pg_advisory_xact_lock\(hashtextextended\('ai_usage:'/.test(sql) && sql.indexOf("pg_advisory_xact_lock") < sql.indexOf("INSERT INTO public.ai_usage_ledger (creator_id, period, kind, status, counts_as_edit, idem_key)"))
    check("  server only", /REVOKE ALL ON public\.ai_usage_ledger FROM PUBLIC, anon, authenticated/.test(sql) && /ENABLE ROW LEVEL SECURITY/.test(sql))
  }

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nCustom domains: Grow and Pro; kept, not served, after a downgrade")
  check("Free does not serve a custom domain; Grow and Pro do", !domainServedForPlan({ subscription_plan_id: "free" }) && domainServedForPlan({ subscription_plan_id: "growth", subscription_status: "active" }) && domainServedForPlan({ subscription_plan_id: "pro", subscription_status: "trialing" }))
  check("  past_due keeps serving; canceled stops", domainServedForPlan({ subscription_plan_id: "pro", subscription_status: "past_due" }) && !domainServedForPlan({ subscription_plan_id: "pro", subscription_status: "canceled" }))
  check("  an owner that was not read keeps serving (a database blink)", domainServedForPlan(undefined))
  check("a downgraded website domain goes to the Storelib address, path and query kept", downgradedRedirect(storelibAddressFor({ purpose: "website", username: "ana", mainDomain: "storelib.com" })!, "/shop", "?a=1") === "https://ana.storelib.com/shop?a=1")
  check("  a creator page domain to storelib.com/<name>", downgradedRedirect(storelibAddressFor({ purpose: "creator_page", username: "ana", mainDomain: "storelib.com" })!, "/", "") === "https://storelib.com/ana")
  check("  a community domain to its community page", downgradedRedirect(storelibAddressFor({ purpose: "community", username: "", communitySlug: "club", mainDomain: "storelib.com" })!, "/about", "") === "https://storelib.com/community/club/about")
  {
    const proxy = read("proxy.ts")
    check("the proxy sends a downgraded domain on with a 302 and no-store, never a 301", /connected\?\.notServed && !isApiCall/.test(proxy) && /downgradedRedirect\(connected\.notServed, pathname, search\), \{ status: 302 \}/.test(proxy))
    check("  reads the owner's plan with the domain, in the same lookup", /creator:creators \( user_id, subscription_plan_id, subscription_status \)/.test(proxy))
    check("  and the Storelib address stops sending visitors to that domain", /if \(!ownerErr && !domainServedForPlan\(/.test(proxy))
    check("connecting and verifying are refused on Free", /siteGate\(await creatorSitePlan\(creatorId\), "customDomain"\)/.test(read("app/api/domains/route.ts")) && /siteGate\(plan, "customDomain"\)/.test(read("app/api/domains/verify/route.ts")))
    check("canonicals name the Storelib address while the plan does not serve the domain", /domainServedForPlan/.test(read("lib/custom-domains/store.ts")))
    check("nothing about a domain is deleted on a downgrade", !/from\("custom_domains"\)\.delete/.test(read("lib/custom-domains/plan-gate.ts")))
  }

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nStorelib branding: Free always, Grow and Pro may turn it off")
  check("Free shows it whatever the setting says", poweredByShown({ storelib_show_badge: false }, siteLimits("free").removeBranding))
  check("Grow and Pro hide it only when asked", !poweredByShown({ storelib_show_badge: false }, siteLimits("growth").removeBranding) && poweredByShown({}, siteLimits("pro").removeBranding))
  check("a downgrade brings it back by itself (decided at render, not stored)", poweredByShown({ storelib_show_badge: false }, siteLimits(entitledPlanId("growth", "canceled")).removeBranding))
  check("a plan that could not be read shows it", poweredByShown({ storelib_show_badge: false }, null))
  check("websites on the native engine draw it too, from the owner's plan", /siteBadgeHtml\(site\.creatorId, site\.themeSettings/.test(read("app/(site)/w/[username]/render-site.tsx")) && /* Changed on purpose (wave 19 integration): the plan is read only when the owner asks to hide the line, and held with the published site, so a page view costs no extra round trip (tests/live-speed-v). */ /if \(!hideAsked\(settings\)\) return poweredByLine\(\)/.test(read("app/(site)/w/[username]/site-badge.ts")) && /siteLimits\(await creatorSitePlan\(creatorId\)\)\.removeBranding/.test(read("app/(site)/w/[username]/site-badge.ts")) && /heldRemoveBranding\(creatorId\)\.catch\(\(\) => false\)/.test(read("app/(site)/w/[username]/site-badge.ts")))
  {
    const page = read("app/(storelib)/(marketing)/u/[username]/page.tsx")
    check("the creator page hides it only on the owner's toggle AND a plan that may", /hideStorelibBranding === true && ownerPlan !== null && siteLimits\(ownerPlan\)\.removeBranding/.test(page) && /poweredBy=\{showPoweredBy\}/.test(page))
    check("the toggles exist in website settings and creator page settings", /ctx\.onSettingChange\("storelib_show_badge", on\)/.test(read("components/website-builder/website-settings/general.tsx")) && /hideStorelibBranding: !checked/.test(read("components/store-builder/sections-sidebar.tsx")))
  }

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nThe paid membership badge, never 'verified'")
  check("Grow member, Pro member, none on Free", paidBadgeLabel("growth") === "Grow member" && paidBadgeLabel("grow") === "Grow member" && paidBadgeLabel("pro") === "Pro member" && paidBadgeLabel("free") === null)
  check("no label calls it verified", !/verif/i.test(PAID_BADGE_FALLBACK) && Object.values(verifiedBadgeLabels).every((l) => !/verif|official/i.test(l)))
  {
    const onepage = read("components/onepage/public-onepage.tsx")
    check("the OnePage badge says the plan", /badgeType === "plan_growth" \? "Grow member" : badgeType === "plan_pro" \? "Pro member" : PAID_BADGE_FALLBACK/.test(onepage) && !/"Verified Creator"|"Verified Business"/.test(onepage))
    check("  set by the server from the owner's plan", /verified_badge_type: `plan_\$\{paidPlanId\}`/.test(read("lib/onepage/published-page.ts")))
    check("the creator page badge only while the plan pays for it", /verifiedBadgeEnabled: chosenGlobalSettings\.verifiedBadgeEnabled === true && planBadge !== null/.test(read("app/(storelib)/(marketing)/u/[username]/page.tsx")))
    check("the editors name it a membership badge", /tt\("Membership badge"\)/.test(read("components/onepage/tabs/settings-tab.tsx")) && /Membership badge/.test(read("components/store-builder/sections-sidebar.tsx")) && !/Verified badge/.test(read("lib/billing/plans.ts")))
    check("identity verification badges are untouched", read("lib/creators/badges.ts").length > 0)
  }

  /* ─────────────────────────────────────────────────────────────── */
  console.log("\nA downgrade keeps everything")
  const at = (d: string) => Date.parse(d)
  const published = [
    { id: "a", updatedAt: "2026-10-01T00:00:00Z" },
    { id: "b", updatedAt: "2026-12-01T00:00:00Z" },
    { id: "c", updatedAt: "2026-11-01T00:00:00Z" },
  ]
  {
    const within = publishAllowance({ limit: 5, libraryLive: true, published, keep: [], overSince: null, now: at("2026-12-06T00:00:00Z") })
    check("within the plan: every site served", !within.over && within.served.size === 3 && within.paused.size === 0)
    const noClock = publishAllowance({ limit: 2, libraryLive: true, published, keep: [], overSince: null, now: at("2026-12-06T00:00:00Z") })
    check("over, before part 482 (no clock): every site still served", noClock.over && noClock.inGrace && noClock.paused.size === 0)
    const grace = publishAllowance({ limit: 2, libraryLive: true, published, keep: [], overSince: "2026-12-01T00:00:00Z", now: at("2026-12-10T00:00:00Z") })
    check(`over, inside the ${PUBLISH_GRACE_DAYS} day grace: every site still served, with the date`, grace.inGrace && grace.paused.size === 0 && grace.graceEndsAt === "2026-12-15T00:00:00.000Z")
    const after = publishAllowance({ limit: 2, libraryLive: true, published, keep: [], overSince: "2026-12-01T00:00:00Z", now: at("2026-12-20T00:00:00Z") })
    check("after the grace: the most recently updated stays, the oldest-updated pause", after.allowance === 1 && after.served.has("b") && after.paused.has("a") && after.paused.has("c"))
    const chosen = publishAllowance({ limit: 2, libraryLive: true, published, keep: ["a"], overSince: "2026-12-01T00:00:00Z", now: at("2026-12-20T00:00:00Z") })
    check("  the owner's choice comes first", chosen.served.has("a") && chosen.paused.has("b"))
    const back = publishAllowance({ limit: 10, libraryLive: true, published, keep: ["a"], overSince: "2026-12-01T00:00:00Z", now: at("2026-12-20T00:00:00Z") })
    check("  re-upgrading serves them all again", !back.over && back.served.size === 3)
    const sql = read("supabase/sql/run-now/482_w19_website_publish_grace.sql")
    check("part 482 deletes and unpublishes nothing", !/\bDELETE FROM\b|\bUPDATE public\.sites\b|unpublished'/i.test(sql.split("*/")[1] ?? sql))
    check("the public route shows a paused page, it never changes the site's row", /return pausedSite\(\)/.test(read("app/(sites)/site/[slug]/[[...path]]/route.ts")) && !/from\("sites"\)\.update/.test(read("lib/sites/publish-allowance-server.ts")))
    check("the sites list lets the owner choose which stay published", /<PublishChoice/.test(read("app/(storelib)/app/sites/page.tsx")) && /keep_site_ids: keep/.test(read("app/api/sites/publish-choice/route.ts")))
  }
  check("purchases, orders and buyer access never read the plan's limits", !/library-limit|publish-allowance|ai-usage/.test(read("lib/storage/download.ts")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
