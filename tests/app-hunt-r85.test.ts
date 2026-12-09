/**
 * ===========================================================================
 *  ROUND 85: WHAT A HUNT THROUGH THE CREATOR APP FOUND, PINNED
 * ===========================================================================
 * The creator app's screens (app/(storelib)/app) drawn with faked data at
 * 390 and 1280, their forms tried with bad input and failing saves. Each
 * thing found wrong, and fixed at its cause, is pinned here.
 *
 * 1. Customers said "No customers yet" when they could not be read. The
 *    page passes null when the customers read fails, and the view drew null
 *    as the empty list: a store with hundreds of buyers was told it had
 *    none, with no way to try again. When the ORDERS read failed the page
 *    drew every customer with 0 orders and nothing spent. Either failing is
 *    now a line that says the customers could not be loaded, with Try again.
 *
 * 2. Products, the same: a failed list read was "No products yet" with
 *    Create product; a failed later page a short list with nothing said.
 *
 * 3. Upsells and bundles, the same ("No offers yet"), and an offer's own
 *    page sent to that empty list as if the offer were gone.
 *
 * 4. Coupons, the same ("No coupons yet"), and a code's page sent to it.
 *
 * 5. Community, the same: a failed read was "Start a community".
 *
 * 6. Twelve routes answered with error.message: whatever the database or
 *    Stripe threw (the tax summary's own "orders read failed: " and the
 *    database's text), which Payouts puts on screen as it came
 *    (payouts-client setError(e.message)). Each now says a sentence of ours
 *    and logs the rest.
 *
 * 7. Memberships (the list a seller who still sells one reaches): a failed
 *    members read drew every membership with 0 members and nothing a
 *    month, and a failed products read sent the seller to Community as if
 *    they sold none.
 *
 * 8. The site agent's two routes (ask and answer) read the site with
 *    getSite, which throws when the read breaks: a 500 with no words, where
 *    every other site route answers 503 "Could not reach this site just
 *    now" through lib/sites/resolve.
 *
 * scripts/check-app-hunt-r85.mjs draws each of these screens failed, empty
 * and full in Chromium at 390 and 1280 (no page error, nothing wider than
 * the window, the alert there and Try again asking the page again).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { CustomersView } from "@/app/(storelib)/app/customers/customers-view"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; failures.push(name); console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 700)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const CATALOGS = ["de", "es", "it", "pl", "fr", "pt-BR"].map((l) => read(`lib/i18n/catalog/${l}.ts`))
const translated = (s: string) => CATALOGS.every((c) => c.includes(`\n ${JSON.stringify(s)}:`))

async function main() {
  console.log("\n1. Customers that could not be read are not 'No customers yet'")
  {
    const failedHtml = renderToStaticMarkup(createElement(CustomersView, { rows: null }))
    check("a failed read does not say there are no customers", !failedHtml.includes("No customers yet"), failedHtml.slice(0, 300))
    check("  it says they could not be loaded, as an alert", failedHtml.includes("Customers could not be loaded.") && failedHtml.includes('role="alert"'))
    check("  with Try again", failedHtml.includes("Try again"))
    const emptyHtml = renderToStaticMarkup(createElement(CustomersView, { rows: [] }))
    check("an empty store still says No customers yet", emptyHtml.includes("No customers yet") && !emptyHtml.includes("could not be loaded"))
    const one = renderToStaticMarkup(createElement(CustomersView, { rows: [{ id: "c1", name: "Ana Pop", email: "ana@example.com", location: null, href: "/app/contacts/open?from=customer&id=c1", lastOrder: null, orders: 2, spent: "$40.00", joined: "Dec 1, 2026" }] }))
    check("a customer is drawn", one.includes("Ana Pop") && one.includes("$40.00"))
    const page = read("app/(storelib)/app/customers/page.tsx")
    check("the page passes null when the orders read fails, not every customer at 0 orders", /orders not read[\s\S]{0,300}return null/.test(page) && /customers && readRows/.test(page))
    check("  the sentence is in every catalog", translated("Customers could not be loaded."))
  }

  console.log("\n2. Products that could not be read are not 'No products yet'")
  {
    /* The list needs the /app language provider, which draws nothing on the server: drawn in Chromium by scripts/check-app-hunt-r85.mjs, read here. */
    const client = read("app/(storelib)/app/products/products-client.tsx")
    check("the empty words are not drawn when the read failed and nothing came", /pageProducts\.length === 0 && !\(readFailed && products\.length === 0\)/.test(client))
    check("  an alert says the products could not be loaded, with Try again", /readFailed \? \(\s*<div role="alert"[\s\S]{0,400}Products could not be loaded\.[\s\S]{0,400}router\.refresh\(\)[\s\S]{0,300}Try again/.test(client))
    const page = read("app/(storelib)/app/products/page.tsx")
    check("the page passes the read's error, for the owner and for a team member", (page.match(/readFailed=\{!!/g) ?? []).length === 2)
    check("  both sentences are in every catalog", translated("Products could not be loaded.") && translated("Not every product could be loaded."))
  }

  console.log("\n3. Offers that could not be read are not 'No offers yet'")
  {
    const { loadOffers } = await import("@/lib/offers/offers-read")
    /* A query chain that answers every step and ends in the given result. */
    const answering = (result: unknown) => {
      const chain: Record<string, unknown> = {}
      const handler: ProxyHandler<Record<string, unknown>> = {
        get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok) : () => proxy),
      }
      const proxy: Record<string, unknown> = new Proxy(chain, handler)
      return { from: () => proxy } as never
    }
    const broke = await loadOffers(answering({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }), "c1")
    check("a read that broke is marked failed", broke.failed === true && broke.offers.length === 0, broke)
    const missing = await loadOffers(answering({ data: null, error: { code: "42P01", message: 'relation "store_offers" does not exist' } }), "c1")
    check("a table not there yet is not a failure (the SQL line says what to run)", !missing.failed && missing.ready === false, missing)
    const fine = await loadOffers(answering({ data: [], error: null }), "c1")
    check("an empty store is not a failure", !fine.failed && fine.ready === true, fine)
    const client = read("app/(storelib)/app/offers/offers-client.tsx")
    check("the list says so with Try again and draws no empty words", /readFailed \? \(\s*<div role="alert"[\s\S]{0,400}Your offers could not be loaded\.[\s\S]{0,400}router\.refresh\(\)/.test(client) && /readFailed && list\.length === 0 \? null/.test(client))
    const screen = read("app/(storelib)/app/offers/offers-screen.tsx")
    check("an offer's own page waits for a read that worked, not a redirect to the list", /if \(opening && !area\.failed\)/.test(screen) && /readFailed=\{area\.failed\}/.test(screen))
    check("  the sentence is in every catalog", translated("Your offers could not be loaded."))
  }

  console.log("\n4. Coupons that could not be read are not 'No coupons yet'")
  {
    const load = read("app/(storelib)/app/coupons/load-coupons.ts")
    check("the loader says when the coupons or products read failed", /failed: !!\(coupons\.error \|\| products\.error\)/.test(load))
    const client = read("app/(storelib)/app/coupons/coupons-client.tsx")
    check("the list says so with Try again and draws no empty words", /readFailed \? \(\s*<div role="alert"[\s\S]{0,400}Coupons could not be loaded\.[\s\S]{0,400}router\.refresh\(\)/.test(client) && /readFailed && coupons\.length === 0 \? null/.test(client))
    const list = read("app/(storelib)/app/coupons/page.tsx")
    const one = read("app/(storelib)/app/coupons/[id]/page.tsx")
    check("both pages pass it, and a code's page is not sent to the list when the read failed", /readFailed=\{load\.failed\}/.test(list) && /if \(load\.failed\)/.test(one) && one.indexOf("if (load.failed)") < one.indexOf('redirect("/app/coupons")', one.indexOf("loadCouponArea(id)")))
    check("  the sentence is in every catalog", translated("Coupons could not be loaded."))
  }

  console.log("\n5. Communities that could not be read are not 'Start a community'")
  {
    const { loadCreatorCommunities } = await import("@/lib/communities/server/creator")
    /* Every table answers empty, except `communities`, which answers what is given. */
    const db = (communities: unknown) => ({
      from: (table: string) => {
        const result = table === "communities" ? communities : { data: table === "creators" ? { id: "c1", subscription_plan_id: null } : [], error: null }
        const proxy: Record<string, unknown> = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(result).then(ok, no) : () => proxy) })
        return proxy
      },
      rpc: () => Promise.resolve({ data: null, error: null }),
    }) as never
    const broke = await loadCreatorCommunities(db({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }), "c1", "u1").catch((e: Error) => ({ threw: e.message }))
    check("a read that broke is marked failed, not an empty list", (broke as { failed?: boolean }).failed === true, broke)
    const fine = await loadCreatorCommunities(db({ data: [], error: null }), "c1", "u1").catch((e: Error) => ({ threw: e.message }))
    check("an account with none is not a failure", (fine as { failed?: boolean }).failed !== true && (fine as { available?: boolean }).available === true, fine)
    const list = read("components/community/creator/community-list.tsx")
    check("the list says so with Try again before any empty words", /failed \? \([\s\S]{0,250}<div role="alert"[\s\S]{0,400}Your communities could not be loaded\.[\s\S]{0,400}router\.refresh\(\)/.test(list))
    const page = read("app/(storelib)/app/community/page.tsx")
    check("the page passes it, for the owner and for a team member", (page.match(/failed=\{list\.failed\}/g) ?? []).length === 2)
    check("  the sentence is in every catalog", translated("Your communities could not be loaded."))
  }

  console.log("\n7. Memberships whose members could not be read do not show 0 members")
  {
    const { loadCreatorMemberships } = await import("@/lib/memberships/creator")
    const broke = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }
    /* products answers one membership; the table named in `failing` answers the error. */
    const db = (failing: string | null) => ({
      from: (table: string) => {
        const result = table === failing ? broke : table === "products" ? { data: [{ id: "m1", title: "Club", status: "published", thumbnail_url: null, created_at: "2026-01-01", community_id: null }], error: null } : { data: [], error: null }
        const proxy: Record<string, unknown> = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(result).then(ok, no) : () => proxy) })
        return proxy
      },
    }) as never
    const members = await loadCreatorMemberships(db("memberships"), "c1").catch((e: Error) => ({ threw: e.message }))
    check("a members read that broke is marked failed, not 0 members and nothing a month", (members as { failed?: boolean }).failed === true, members)
    const products = await loadCreatorMemberships(db("products"), "c1").catch((e: Error) => ({ threw: e.message }))
    check("a products read that broke is marked failed, not 'none', which sends the seller to Community", (products as { failed?: boolean }).failed === true && (products as { available?: boolean }).available === true, products)
    const fine = await loadCreatorMemberships(db(null), "c1").catch((e: Error) => ({ threw: e.message }))
    check("a read that worked is not a failure", (fine as { failed?: boolean }).failed !== true && (fine as { rows?: unknown[] }).rows?.length === 1, fine)
    const list = read("components/memberships/creator-list.tsx")
    check("the list says so with Try again, in place of No memberships.", /failed \? \([\s\S]{0,250}role="alert"[\s\S]{0,400}Memberships could not be loaded\.[\s\S]{0,400}router\.refresh\(\)/.test(list))
    const page = read("app/(storelib)/app/memberships/page.tsx")
    check("the page draws the failure before it sends a seller with none away", /if \(list\.available && list\.failed\)/.test(page) && page.indexOf("list.failed") < page.indexOf("redirect((await"))
    check("  the sentence is in every catalog", translated("Memberships could not be loaded."))
  }

  console.log("\n6. No route hands a database's or Stripe's own error text to the page")
  {
    const { execFileSync } = await import("node:child_process")
    const files = execFileSync("find", ["app/api", "-name", "route.ts", "-not", "-path", "app/api/admin/*", "-not", "-path", "app/api/cron/*"], { encoding: "utf8" }).split("\n").filter(Boolean)
    const raw: string[] = []
    for (const f of files) {
      read(f).split("\n").forEach((line, i) => {
        if (/(error|detail|details|message|reason): ?\(?(error|e|err|dbError|updateError|insertError|stripeError)\??\.message/.test(line) && !/instanceof|console\.|^\s*message: error\?\.message \|\| error,$/.test(line)) raw.push(`${f}:${i + 1}`)
      })
    }
    check("every answer's error is a sentence of ours, not error.message", raw.length === 0, raw)
    const tax = read("app/api/stripe/tax-summary/route.ts")
    check("  a year with too many orders for one summary still says so", /TOO_MANY_ORDERS/.test(tax))
  }

  console.log("\n8. A site read that broke is 503 Try again on every site route, not a 500")
  {
    const { execFileSync } = await import("node:child_process")
    const files = execFileSync("find", ["app/api/sites", "-name", "route.ts"], { encoding: "utf8" }).split("\n").filter(Boolean)
    const direct = files.filter((f) => /\bgetSite\(/.test(read(f)))
    check("no site route calls getSite on its own, so its throw is never a bare 500", direct.length === 0, direct)
    for (const f of ["app/api/sites/[siteId]/agent/route.ts", "app/api/sites/[siteId]/agent/answer/route.ts"]) {
      const src = read(f)
      check(`  ${f.replace("app/api/sites/[siteId]/", "")} asks resolveSite before it reads the body`, /const found = await resolveSite\(siteId\)\s*\n\s*if \(!found\.ok\) return found\.response/.test(src) && src.indexOf("resolveSite(siteId)") < src.indexOf("request.json()"))
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
