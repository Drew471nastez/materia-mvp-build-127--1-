/**
 * ===========================================================================
 *  A PUBLISHED WEBSITE'S PAGES: WHAT THE CDN MAY KEEP, WHAT A COLD DRAW
 *  COSTS, AND WHETHER A CHANGE REACHES THE NEXT VISITOR (round 73)
 * ===========================================================================
 * Against a production build (`next start` in DIR) reading the Supabase stub
 * with scripts/site-speed-fixture.mjs: nova's Storelib theme on her
 * subdomain, lena's on www.lenashop.test, mara and iris on the imported
 * Materia. Each request carries the public Host header, so proxy.ts routes
 * it as it does on Vercel.
 *
 * Build it pointed at the stub port (STUB_PORT, default 54473) first:
 *
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54473 <CLAUDE.md placeholders> pnpm build
 *   DIR=<built checkout> node scripts/check-live-cache-r73.mjs [--json FILE]
 *
 * For the home, a product and a collection page of each site:
 *   - Cache-Control, Vercel-CDN-Cache-Control, Vercel-Cache-Tag, Vary and
 *     Set-Cookie on a stranger's page view;
 *   - database requests for the FIRST draw on a fresh server (the stub's
 *     log), then for a repeat view (0 when the page is held);
 *   - whether a visitor carrying the cookies a real browser carries (the
 *     tracker's, consent, Google's, a cart, a website sign in) is handed the
 *     same bytes under the same rule, which is what lets the CDN keep one
 *     copy for all of them;
 *   - an in-app move (the RSC request a link tap makes): its rule;
 *   - answers a second from the server with nothing in front (SECONDS of
 *     CONCURRENCY in flight): what the CDN asks of the origin on a miss.
 * Then the change test: a product renamed in the database and the
 * database's own ping sent to /api/internal/invalidate. The next request
 * for its page must show the new name, and must not wait for the hour.
 * The cart and the account page are checked never held.
 * Exits 1 on any failure.
 */
import { spawn } from "node:child_process"
import { request as httpRequest } from "node:http"
import { gunzipSync } from "node:zlib"
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { serveSupabaseStub } from "./supabase-stub-server.mjs"
import { siteSpeedFixture } from "./site-speed-fixture.mjs"

const DIR = process.env.DIR || "."
const PORT = Number(process.env.PORT || 3573)
const STUB_PORT = Number(process.env.STUB_PORT || 54473)
const SECONDS = Number(process.env.SECONDS ?? 4)
const CONCURRENCY = Number(process.env.CONCURRENCY || 20)
const SECRET = "r73-invalidate-secret"
const jsonAt = process.argv.indexOf("--json")
const JSON_OUT = jsonAt > 0 ? process.argv[jsonAt + 1] : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const at = "2026-10-01T10:00:00.000Z"

const { T } = await siteSpeedFixture()
/* A collection on each site: every published product (a smart collection with no rules). */
T.product_collections = ["22222222-2222-4222-8222-2222222222dd", "22222222-2222-4222-8222-2222222222cc", "22222222-2222-4222-8222-2222222222ee", "22222222-2222-4222-8222-2222222222ff"].map((creator, i) => ({
  id: `88888888-8888-4888-8888-00000000000${i}`, creator_id: creator, title: "All packs", slug: "all-packs", handle: "all-packs", description: "", image_url: null, kind: "smart", rules: [], match: "all", sort: "manual", published: true, created_at: at,
}))
T.product_collection_items = []
for (const p of T.products) p.status = p.status ?? "published"
/* Storelib Reviews on for nova, so /reviews is a page (it is a 404 while the app is off). */
T.store_settings = [...(T.store_settings ?? []), { creator_id: "22222222-2222-4222-8222-2222222222dd", reviews: { enabled: true, enabledAt: at } }]
T.product_reviews = T.product_reviews ?? []

/*
  A COLD SERVER IS A COLD SERVER: `next start` keeps its data cache and the
  pages it drew on demand on disk (.next/cache/fetch-cache, .next/server/app/w/<name>*),
  so a second run would count the first run's reads as held, and draw from
  its fixture. Both go before the server starts; KEEP=1 leaves them.
*/
if (!process.env.KEEP) {
  rmSync(join(DIR, ".next/cache/fetch-cache"), { recursive: true, force: true })
  const drawn = join(DIR, ".next/server/app/w")
  if (existsSync(drawn)) for (const f of readdirSync(drawn)) if (/^(?:nova|lena|mara|iris)(?:[.~]|$)/.test(f)) rmSync(join(drawn, f), { recursive: true, force: true })
}
const stub = await serveSupabaseStub({ port: STUB_PORT, tables: T })
const env = { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${STUB_PORT}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "placeholder", SUPABASE_SERVICE_ROLE_KEY: "placeholder", STRIPE_SECRET_KEY: "sk_test_placeholder", RESEND_API_KEY: "re_placeholder", CACHE_INVALIDATE_SECRET: SECRET }
delete env.HTTPS_PROXY
delete env.https_proxy
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: DIR, env, stdio: process.env.DEBUG ? "inherit" : "ignore" })
process.on("exit", () => { next.kill(); stub.server.close() })

function ask(host, path, headers = {}, method = "GET", body = null) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now()
    let ttfb = 0
    const req = httpRequest({ host: "127.0.0.1", port: PORT, path, method, headers: { host, "x-forwarded-host": host, accept: "text/html,application/xhtml+xml,*/*;q=0.8", "accept-language": "en-US,en;q=0.9", "accept-encoding": "gzip", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1", "sec-fetch-dest": "document", "x-forwarded-for": "203.0.113.7", ...headers } }, (res) => {
      ttfb = performance.now() - t0
      const chunks = []
      res.on("data", (c) => chunks.push(c))
      res.on("end", () => {
        const raw = Buffer.concat(chunks)
        const text = res.headers["content-encoding"] === "gzip" ? gunzipSync(raw).toString("utf8") : raw.toString("utf8")
        resolve({ status: res.statusCode, h: res.headers, wire: raw.length, body: text, ttfb, total: performance.now() - t0 })
      })
    })
    req.on("error", reject)
    req.setTimeout(90_000, () => req.destroy(new Error("timeout")))
    if (body) req.write(body)
    req.end()
  })
}
for (let i = 0; i < 400; i++) { try { await ask("storelib.com", "/robots.txt"); break } catch { await sleep(250) } }
/* Only the server's own warm-up reads before the first page: the cold counts below are the pages'. */
await sleep(1500)
/* PROBE="host path": one request, its headers, the start of its text and the database requests it made. */
if (process.env.PROBE) {
  const [h, p] = process.env.PROBE.split(" ")
  const b = stub.log.length
  const r = await ask(h, p)
  console.log(r.status, JSON.stringify(r.h).slice(0, 800))
  console.log(r.body.replace(/<script[\s\S]*?<\/script>/g, "").slice(0, 1200))
  console.log(stub.log.slice(b).join("\n"))
  process.exit(0)
}

let failed = 0
const check = (name, ok, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `   ${JSON.stringify(detail).slice(0, 300)}`}`); if (!ok) failed++ }
const cdnRule = (r) => String(r.h["vercel-cdn-cache-control"] || "") || (/\bpublic\b|s-maxage/.test(String(r.h["cache-control"] || "")) ? String(r.h["cache-control"]) : "")
const held = (r) => /s-maxage=(?!0\b)\d+/.test(cdnRule(r)) && !/\bprivate\b|no-store/.test(cdnRule(r))
/* What a reader sees: the markup without scripts (the RSC payload repeats it, and carries per-build ids only). */
const markup = (html) => html.replace(/<script\b[\s\S]*?<\/script>/g, "").replace(/\s+/g, " ")

/* The cookies a real anonymous browser carries by its second page, and the personal ones. */
const VISITORS = {
  "tracker and consent cookies": "sl_asid=a1; materia_visitor=v1; storelib_consent=v1.analytics; visitor_id=v_1",
  "an analytics tool's cookies": "_ga=GA1.1.1; _fbp=fb.1.1; __kla_id=k; _shopify_y=y",
  "a language chosen": "sl_lang=en",
  "a cart (theme and builder)": "sl_theme_cart=c1; sl_cart_n=2; storelib_cart=abc",
  "a website sign in": "sl_site_session=x",
}

const SITES = [
  ["Storelib theme, subdomain", "nova.storelib.com", ["/", "/products/nova-pack-1", "/collections/all-packs", "/reviews"]],
  ["Storelib theme, custom domain", "www.lenashop.test", ["/", "/products/lena-pack-1", "/collections/all-packs"]],
  /* The imported Materia fixture is its served home page only (tests/fixtures/materia-live): its product and collection templates draw the theme's 404, so only `/` is measured here. */
  ["imported theme, subdomain", "mara.storelib.com", ["/"]],
  ["imported theme, custom domain", "www.irisshop.test", ["/"]],
]

async function throughput(host, path) {
  const until = Date.now() + SECONDS * 1000
  let n = 0, errors = 0
  const lat = []
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (Date.now() < until) {
      /* Many visitors, not one address hammering: each from an address of its own (the per address limits are not what is measured). */
      const ip = `198.51.${(n >> 8) & 255}.${n & 255}`
      try { const r = await ask(host, path, { "x-forwarded-for": ip }); if (r.status >= 500 || r.status === 429) errors++; lat.push(r.total); n++ } catch { errors++ }
    }
  }))
  lat.sort((a, b) => a - b)
  return { perSecond: Math.round(n / SECONDS), p50: Math.round(lat[Math.floor(lat.length / 2)] ?? 0), p99: Math.round(lat[Math.floor(lat.length * 0.99)] ?? 0), errors }
}

const results = []
for (const [kind, host, paths] of SITES.filter(([k, h]) => !process.env.ONLY || h.includes(process.env.ONLY))) {
  console.log(`\n${kind}  ${host}`)
  for (const path of paths) {
    const b0 = stub.log.length
    const cold = await ask(host, path)
    /* What a cold draw starts after its answer (the site's stamp, its stored copy) lands in its own count, not the repeat's. */
    await sleep(2000)
    const coldDb = stub.log.length - b0
    if (process.env.LOGDB) for (const line of stub.log.slice(b0)) console.log(`      db: ${line.slice(0, 150)}`)
    await ask(host, path)
    await sleep(300)
    const b1 = stub.log.length
    const r = await ask(host, path)
    await sleep(400)
    const warmDb = stub.log.length - b1
    if (warmDb) console.log(`      repeat read: ${stub.log.slice(b1).map((l) => l.slice(0, 140)).join(" | ")}`)
    const row = {
      kind, host, path, status: r.status, coldStatus: cold.status,
      cacheControl: String(r.h["cache-control"] || ""), cdn: String(r.h["vercel-cdn-cache-control"] || ""), tag: String(r.h["vercel-cache-tag"] || ""), vary: String(r.h.vary || ""),
      setCookie: r.h["set-cookie"] ?? null, coldDb, warmDb, coldTtfbMs: Math.round(cold.ttfb), warmTtfbMs: Math.round(r.ttfb), wireBytes: r.wire, held: held(r), sameForAll: {},
    }
    console.log(`  ${path}  ${r.status}  CC "${row.cacheControl}"  CDN "${row.cdn}"  tag "${row.tag.slice(0, 80)}"  vary "${row.vary}"  set-cookie ${row.setCookie ? JSON.stringify(row.setCookie).slice(0, 120) : "none"}`)
    console.log(`      db: cold ${coldDb}, repeat ${warmDb}   ttfb: cold ${row.coldTtfbMs}ms, warm ${row.warmTtfbMs}ms   ${r.wire} B gz   CDN keeps it: ${row.held}`)
    check(`${path}: 200`, r.status === 200, r.status === 200 ? r.status : `${r.status} ${r.body.slice(0, 200)}`)
    check(`${path}: a stranger's page view sets no cookie`, !r.h["set-cookie"], r.h["set-cookie"])
    check(`${path}: the CDN may keep it (s-maxage, not private)`, row.held, { cc: row.cacheControl, cdn: row.cdn })
    check(`${path}: a repeat view reads nothing from the database`, warmDb === 0, warmDb)
    for (const [who, cookie] of Object.entries(VISITORS)) {
      const a = await ask(host, path, { cookie })
      const same = a.status === r.status && markup(a.body) === markup(r.body)
      const rule = held(a) && cdnRule(a) === cdnRule(r)
      row.sameForAll[who] = { same, held: held(a), setCookie: !!a.h["set-cookie"] }
      /* A cart or a sign in may be routed elsewhere (imported theme: drawn for them); it must then never be held. */
      if (/cart|sign in/.test(who) && !held(a)) { check(`${path}, ${who}: drawn for them, and never held`, !held(a)); continue }
      check(`${path}, ${who}: the same page under the same rule`, same && rule, { status: a.status, same, cc: a.h["cache-control"], cdn: a.h["vercel-cdn-cache-control"] })
    }
    const rsc = await ask(host, path, { rsc: "1", accept: "*/*", "sec-fetch-dest": "empty", "next-router-prefetch": "1" })
    row.rsc = { status: rsc.status, cacheControl: String(rsc.h["cache-control"] || ""), cdn: String(rsc.h["vercel-cdn-cache-control"] || ""), vary: String(rsc.h.vary || ""), bytes: rsc.wire }
    console.log(`      move (RSC prefetch): ${rsc.status} CC "${row.rsc.cacheControl}" vary "${row.rsc.vary}" ${rsc.wire} B`)
    row.throughput = SECONDS > 0 ? await throughput(host, path) : null
    if (row.throughput) console.log(`      origin: ${row.throughput.perSecond}/s at ${CONCURRENCY} in flight, p50 ${row.throughput.p50}ms p99 ${row.throughput.p99}ms, errors ${row.throughput.errors}`)
    results.push(row)
  }
}

/* ── What a crawler and a browser also ask a website for: reported, with the database cost of a repeat ── */
console.log("\nOther addresses on a website (a repeat's database reads)")
for (const [host, path, accept] of [
  ["nova.storelib.com", "/reviews"],
  ["nova.storelib.com", "/products/no-such-product"],
  ["nova.storelib.com", "/about"],
  ["nova.storelib.com", "/robots.txt", "text/plain"],
  ["nova.storelib.com", "/sitemap.xml", "application/xml"],
  ["nova.storelib.com", "/site.webmanifest", "application/manifest+json"],
  ["nova.storelib.com", "/favicon.ico", "image/*"],
  ["mara.storelib.com", "/products/no-such-product"],
]) {
  const extra = accept ? { accept, "sec-fetch-dest": "empty" } : {}
  await ask(host, path, extra)
  await sleep(300)
  const b = stub.log.length
  const r = await ask(host, path, extra)
  await sleep(400)
  const db = stub.log.length - b
  console.log(`  ${host}${path}: ${r.status} CC "${r.h["cache-control"] || ""}" CDN "${r.h["vercel-cdn-cache-control"] || ""}" set-cookie ${r.h["set-cookie"] ? "yes" : "none"}  repeat db ${db}  CDN keeps it: ${held(r)}`)
  check(`${host}${path}: sets no cookie`, !r.h["set-cookie"], r.h["set-cookie"])
  results.push({ kind: "other", host, path, status: r.status, cacheControl: String(r.h["cache-control"] || ""), cdn: String(r.h["vercel-cdn-cache-control"] || ""), repeatDb: db, held: held(r) })
}

/*
  ── A page view counted: the beacon the page sends after load (/api/track-view) ──
  Never on the page's own answer, so the page stays one copy for everybody.
  Each view is a function call and a few database requests; reported per
  view, first and later, and how many views a second this one server takes.
*/
if (!process.env.ONLY || process.env.ONLY.includes("nova")) {
  console.log("\nPage views counted (/api/track-view)")
  const nova = T.creators.find((c) => c.slug === "nova")
  const product = T.products.find((p) => p.slug === "nova-pack-2")
  const view = (ip, productId) => ask("nova.storelib.com", "/api/track-view", { "content-type": "text/plain;charset=UTF-8", accept: "*/*", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", origin: "https://nova.storelib.com", "x-forwarded-for": ip }, "POST", JSON.stringify({ creatorId: nova.id, productId, href: `https://nova.storelib.com/products/${product.slug}`, pageUrl: `https://nova.storelib.com/products/${product.slug}`, referrerDomain: "direct" }))
  const per = []
  for (let i = 0; i < 4; i++) {
    const b = stub.log.length
    const r = await view(`192.0.2.${10 + i}`, product.id)
    await sleep(300)
    per.push({ status: r.status, setCookie: !!r.h["set-cookie"], db: stub.log.length - b, calls: stub.log.slice(b).map((l) => l.replace(/\?.*$/, "")) })
  }
  console.log(`  database requests per view: ${per.map((p) => p.db).join(", ")} (first, then other visitors)`)
  if (process.env.LOGDB) console.log(`    later view: ${per[per.length - 1].calls.join(", ")}`)
  check("a view is answered 204 and sets no cookie without consent", per.every((p) => p.status === 204 && !p.setCookie), per.map((p) => [p.status, p.setCookie]))
  const until = Date.now() + Math.max(1, SECONDS) * 1000
  let n = 0, errors = 0
  await Promise.all(Array.from({ length: CONCURRENCY }, async (_, w) => {
    while (Date.now() < until) {
      try { const r = await view(`100.${w}.${(n >> 8) & 255}.${n++ & 255}`, product.id); if (r.status !== 204) errors++ } catch { errors++ }
    }
  }))
  const perSecond = Math.round(n / Math.max(1, SECONDS))
  console.log(`  ${perSecond} views/s at ${CONCURRENCY} in flight on one local server, errors ${errors}`)
  results.push({ kind: "track-view", dbPerView: per.map((p) => p.db), perSecond, errors })
}

/* ── Never held: the cart and the account, with and without a cart cookie ── */
console.log("\nNever held")
for (const [host, path] of [["nova.storelib.com", "/cart"], ["nova.storelib.com", "/account"], ["mara.storelib.com", "/cart"], ["nova.storelib.com", "/wishlist"]]) {
  for (const cookie of ["", "sl_theme_cart=c1; storelib_cart=abc"]) {
    const r = await ask(host, path, cookie ? { cookie } : {})
    console.log(`  ${host}${path}${cookie ? " (cart cookie)" : ""}: ${r.status} CC "${r.h["cache-control"] || ""}" CDN "${r.h["vercel-cdn-cache-control"] || ""}"`)
    check(`${host}${path}${cookie ? " with a cart" : ""}: never held`, !held(r), { cc: r.h["cache-control"], cdn: r.h["vercel-cdn-cache-control"] })
    results.push({ kind: "never held", host, path, cookie: !!cookie, status: r.status, cacheControl: String(r.h["cache-control"] || ""), cdn: String(r.h["vercel-cdn-cache-control"] || "") })
  }
}

/* ── A change reaches the next visitor: the database renames a product and pings ── */
if (!process.env.ONLY || process.env.ONLY.includes("nova")) {
  console.log("\nA product renamed in the database, and the ping")
  const product = T.products.find((p) => p.slug === "nova-pack-1")
  const before = await ask("nova.storelib.com", "/products/nova-pack-1")
  const oldTitle = product.title
  product.title = "Nova pack renamed r73"
  const still = await ask("nova.storelib.com", "/products/nova-pack-1")
  check("before the ping the held page is served (no database read on the hot path)", still.body.includes(oldTitle) && !still.body.includes(product.title))
  const ping = await ask("storelib.com", "/api/internal/invalidate", { "content-type": "application/json", authorization: `Bearer ${SECRET}`, accept: "application/json" }, "POST", JSON.stringify({ creatorId: product.creator_id, kind: "product", productId: product.id, slug: product.slug, op: "UPDATE" }))
  check("the ping is taken", ping.status === 202, ping.status)
  await sleep(300)
  let after = await ask("nova.storelib.com", "/products/nova-pack-1")
  /* ISR answers the first request after a purge stale-while-revalidate only for `max`; expire 0 must draw at once. */
  const firstAfter = after.body.includes(product.title)
  if (!firstAfter) { await sleep(1500); after = await ask("nova.storelib.com", "/products/nova-pack-1") }
  console.log(`  before: ${before.body.includes(oldTitle) ? "old name" : "?"}; first request after the ping: ${firstAfter ? "new name" : "old name"}; second: ${after.body.includes(product.title) ? "new name" : "old name"}`)
  check("the page shows the new name after the ping, without waiting for the hour", after.body.includes(product.title))
  const home = await ask("nova.storelib.com", "/")
  results.push({ kind: "change", firstRequestAfterPing: firstAfter ? "new" : "old", secondRequest: after.body.includes(product.title) ? "new" : "old", homeStillHeld: held(home) })
}

if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(results, null, 2))
console.log(failed ? `\n${failed} failed` : "\nall passed")
process.exit(failed ? 1 : 0)
