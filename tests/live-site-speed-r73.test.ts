/**
 * ===========================================================================
 *  A PUBLISHED WEBSITE FROM THE CDN, AND A VIEW THAT COSTS LITTLE (round 73)
 * ===========================================================================
 * The measured half is scripts/check-live-cache-r73.mjs, against a production
 * build. This suite pins what made those numbers:
 *
 *   1. the routes a stranger opens (home, any page, a product, a
 *      collection) stay held by Next and so by the CDN: `revalidate`, an
 *      empty `generateStaticParams`, no request read (cookies, headers,
 *      searchParams) on their draw, no `fetchCache` export;
 *   2. what is a visitor's own (cart, account, wishlist, search, filtered
 *      lists) stays drawn per request;
 *   3. a page view's database cost: the creator and the product are kept
 *      a minute once found, so a busy page's views stop asking for them.
 */
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"

import { FakeSupabase } from "./fake-supabase"
import { collect, type CollectDeps } from "../lib/analytics/collect"
import { marksOwner } from "../lib/analytics/own-marker"
import { clearPropertyCache } from "../lib/analytics/property"

process.env.ANALYTICS_OWN_SECRET = process.env.ANALYTICS_OWN_SECRET || "storelib-tests-own-marker-key"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? ` (${JSON.stringify(detail)})` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
/* Code only: the comments in these files explain at length what they must not do. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")

const SITE = "app/(site)/w/[username]"

console.log("\n1. The pages a stranger opens are held")
{
  const held = [`${SITE}/page.tsx`, `${SITE}/[page]/page.tsx`, `${SITE}/products/[slug]/page.tsx`, `${SITE}/products/page.tsx`, `${SITE}/collections/page.tsx`, `${SITE}/collections/[handle]/page.tsx`, `${SITE}/blogs/page.tsx`, `${SITE}/blogs/[blog]/page.tsx`, `${SITE}/blogs/[blog]/[article]/page.tsx`]
  for (const f of held) {
    const src = code(read(f))
    check(`${f}: revalidate, so Next holds it and sends s-maxage`, /export const revalidate = \d+/.test(src))
    check(`${f}: an empty generateStaticParams, so a name is kept once drawn`, /export function generateStaticParams\(\)\s*\{\s*return \[\]/.test(src))
    check(`${f}: never force-dynamic, never a fetchCache`, !/force-dynamic|export const fetchCache|export const dynamic/.test(src))
    check(`${f}: reads no searchParams`, !/searchParams/.test(src))
  }
  /* What these draws import from the page's own folder must not read the request either. */
  for (const f of [`${SITE}/layout.tsx`, `${SITE}/render-site.tsx`, `${SITE}/render-account.tsx`, `${SITE}/collections/[handle]/collection-page.tsx`, `${SITE}/products/shop-page.tsx`, "app/(site)/layout.tsx"]) {
    const src = code(read(f))
    check(`${f}: no cookies(), headers() or draftMode() on a held draw`, !/from "next\/headers"/.test(src) && !/\b(cookies|headers|draftMode)\(\)/.test(src))
    check(`${f}: does not import the per-visitor helper`, !/from "\.\.?\/(?:\.\.\/)*visitor"/.test(src))
  }
  /* The reviews page is drawn from published reviews only, like the others: held too, and kept once drawn. */
  const reviews = code(read(`${SITE}/reviews/page.tsx`))
  check("reviews: held, with the empty generateStaticParams that keeps it", /export const revalidate = \d+/.test(reviews) && /export function generateStaticParams\(\)\s*\{\s*return \[\]/.test(reviews))
}

console.log("\n2. What is a visitor's own stays per request")
{
  for (const f of [`${SITE}/cart/page.tsx`, `${SITE}/account/page.tsx`, `${SITE}/wishlist/page.tsx`, `${SITE}/search/page.tsx`, `${SITE}/products/~list/page.tsx`, `${SITE}/collections/[handle]/~list/page.tsx`, `${SITE}/password/page.tsx`]) {
    check(`${f}: force-dynamic`, /export const dynamic = "force-dynamic"/.test(code(read(f))))
  }
  const proxy = code(read("proxy.ts"))
  check("proxy: an imported theme's stranger page goes to its own marked address", /strangerPage\(/.test(proxy) && /strangerMarker\(/.test(proxy))
  const anon = code(read("lib/storelib-theme/compat/anonymous-cache.ts"))
  check("imported theme: the CDN rule is s-maxage with stale-while-revalidate", /SHARED_PAGE_CDN = "public, s-maxage=\d+, stale-while-revalidate=\d+"/.test(anon))
  check("imported theme: the tracker's, consent and purchase-device cookies do not make a page private", /sl_asid\|materia_visitor\|materia_session\|storelib_consent/.test(anon))
  const pub = code(read("lib/website-builder/published-site.ts"))
  check("Publish expires the site's tag at once (expire 0) and every rendered page under the name", /revalidateTag\(creatorSiteTag\(creatorId\), \{ expire: 0 \}\)/.test(pub) && /revalidatePath\(`\/w\/\$\{name\}`, "layout"\)/.test(pub))
  check("the measurement script is kept", existsSync(join(process.cwd(), "scripts/check-live-cache-r73.mjs")))
}

console.log("\n3. A page view's database cost")
{
  const CREATOR = "cccccccc-0000-4000-8000-000000000001"
  const USER = "cccccccc-0000-4000-8000-0000000000a1"
  const SITE_ID = "cccccccc-5555-4000-8000-000000000001"
  const PRODUCT = "cccccccc-1111-4000-8000-000000000001"
  const world = () => {
    const db = new FakeSupabase()
    db.clock = Date.parse("2026-11-30T10:00:00Z")
    db.table("profiles", {}, [{ id: USER, username: "cara" }])
    db.table("rate_limit_hits", {}, [])
    db.table("creators", {}, [{ id: CREATOR, user_id: USER, slug: "cara" }])
    db.table("products", {}, [{ id: PRODUCT, creator_id: CREATOR }])
    db.table("store_theme_installs", {}, [{ id: SITE_ID, creator_id: CREATOR, status: "published", sort_order: 0 }])
    db.table("onepages", {}, [])
    db.table("custom_domains", {}, [])
    db.table("analytics_events", { defaults: (d) => ({ id: crypto.randomUUID(), created_at: d.now() }) })
    const reads: string[] = []
    const from = db.from.bind(db)
    db.from = ((name: string) => { reads.push(name); return from(name) }) as typeof db.from
    const rpc = db.rpc.bind(db)
    db.rpc = ((name: string, args?: Record<string, unknown>) => { reads.push(`rpc:${name}`); return rpc(name, args ?? {}) }) as typeof db.rpc
    return { db, reads }
  }
  const deps = (db: FakeSupabase): CollectDeps => ({ db, now: () => db.clock, mainDomain: "storelib.com", isOwnVisit: async () => false, marksOwner, limited: async () => false })
  const view = (db: FakeSupabase, ip: string, productId?: string) =>
    collect(
      { kind: "view", body: { creatorId: CREATOR, productId, href: `https://cara.storelib.com${productId ? "/products/a" : "/"}`, pageUrl: "https://cara.storelib.com/" }, headers: new Headers({ host: "cara.storelib.com", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1", "x-forwarded-for": ip, "sec-fetch-site": "same-origin" }), cookie: () => undefined, cookieNames: [] },
      deps(db),
    )

  clearPropertyCache()
  const { db, reads } = world()
  const first = await view(db, "203.0.113.1", PRODUCT)
  const firstReads = reads.length
  reads.length = 0
  const second = await view(db, "203.0.113.2", PRODUCT)
  const secondReads = [...reads]
  console.log(`    a product page view: first ${firstReads} database calls, the next visitor's ${secondReads.length} (${secondReads.join(", ")})`)
  check("both views are recorded", first.recorded && second.recorded, [first.reason, second.reason])
  check("the next visitor's view asks nothing about the creator or the product", !secondReads.includes("creators") && !secondReads.includes("products"), secondReads)
  check("the next visitor's view: at most 4 calls (session, repeat, row, counter; it was 6)", secondReads.length <= 4, secondReads)

  /* A miss is never kept: a product added a moment after a view of a made up id counts on its first view. */
  clearPropertyCache()
  const w2 = world()
  const NEW = "cccccccc-1111-4000-8000-000000000002"
  const unknown = await view(w2.db, "203.0.113.3", NEW)
  check("a product that is not the creator's is refused", !unknown.recorded && unknown.reason === "unknown_product", unknown.reason)
  w2.db.rows("products").push({ id: NEW, creator_id: CREATOR })
  const now = await view(w2.db, "203.0.113.4", NEW)
  check("and counted once it is theirs, with no minute's wait", now.recorded, now.reason)
  /* Another creator's product is still refused when this one's are kept. */
  const OTHER = "dddddddd-1111-4000-8000-000000000001"
  w2.db.rows("products").push({ id: OTHER, creator_id: "dddddddd-0000-4000-8000-000000000001" })
  const foreign = await view(w2.db, "203.0.113.5", OTHER)
  check("another creator's product is refused", !foreign.recorded && foreign.reason === "unknown_product", foreign.reason)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
