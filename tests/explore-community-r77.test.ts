/**
 * ===========================================================================
 *  EXPLORE AND COMMUNITY PAGES, ROUND 77: LESS TO SEND, NOTHING PAINTED TWICE
 * ===========================================================================
 * Measured first on storelib.com by scripts/check-explore-community-r77.mjs
 * (headless Chromium, a phone on 4G with a 4x slower CPU and a desktop):
 *
 *   DESCRIPTIONS   every Explore page carried each product's description as
 *                  the product page's HTML, 41KB of a 180KB payload, for an
 *                  in page search that reads words. Plain words now, at most
 *                  600 characters (lib/explore/card-description).
 *   MOST POPULAR   its first three covers were preloaded at high priority
 *                  under twenty cards of grid, taking the line from the
 *                  grid's own visible pictures, at a 25vw size for a three
 *                  across grid; and its order came from Date.now() in the
 *                  browser while the HTML is a CDN copy up to a day old. Lazy
 *                  now, at the grid's size, ordered on the server
 *                  (lib/explore/most-popular), the products passed once.
 *   GREY CARDS     the CDN keeps the streamed HTML, loading screen first, so
 *                  every visit painted the loading screen's grey cards and
 *                  then replaced them (1.2s on a slow phone in communities
 *                  mode, on a cache HIT). The cards are drawn only when the
 *                  browser renders the loading screen itself, on a move
 *                  inside the site (lib/ui/drawn-by-server).
 *   CATEGORY READS a category page's catalogue asked six reads one after
 *                  another on a miss; they start together now.
 *
 * And what must not change: a signed in person's answers stay out of every
 * shared cache.
 *
 * Run with:  npm run test:push
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToString } from "react-dom/server"

import { cardDescription, CARD_DESCRIPTION_MAX_CHARS } from "@/lib/explore/card-description"
import { mostPopular, mostPopularIds, MOST_POPULAR_COUNT } from "@/lib/explore/most-popular"
import { useRenderedInBrowser } from "@/lib/ui/drawn-by-server"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    const d = detail === undefined ? "" : ` (${typeof detail === "string" ? detail : JSON.stringify(detail)})`
    failures.push(label + d)
    console.log(`  FAIL  ${label}${d}`)
  }
}
const code = (f: string) => readFileSync(join(process.cwd(), f), "utf8")
const EXPLORE = "app/(storelib)/(marketing)/explore/page.tsx"
const CATEGORY = "app/(storelib)/(marketing)/explore/[category]/page.tsx"

async function main() {
  console.log("\nA description as Explore's browser reads it")
  check("tags go, words stay", cardDescription("<h2>Resume Kit 📄</h2><p><strong>A polished resume.</strong> A stronger first impression.</p>") === "Resume Kit 📄 A polished resume. A stronger first impression.")
  check("entities are their characters", cardDescription("Fish &amp; chips&nbsp;&#8364;5 &#x27;hot&#x27; &lt;3") === "Fish & chips €5 'hot' <3")
  check("a script or style says nothing", cardDescription("<style>.a{color:red}</style><script>alert(1)</script><p>Hello</p>") === "Hello")
  check("nothing, or only markup, is null", cardDescription(null) === null && cardDescription("") === null && cardDescription("<p> </p>") === null && cardDescription(42) === null)
  {
    const long = cardDescription("<p>" + "planner ".repeat(400) + "</p>")!
    check(`at most ${CARD_DESCRIPTION_MAX_CHARS} characters`, long.length <= CARD_DESCRIPTION_MAX_CHARS, long.length)
    check("cut at a word's end", long.endsWith("planner"), long.slice(-12))
  }
  check("a short plain one is itself", cardDescription("Step by step single line drawing") === "Step by step single line drawing")
  check("Explore's catalogue sends it", /description: cardDescription\(product\.description\)/.test(code(EXPLORE)))
  check("the category catalogue sends it", /description: cardDescription\(product\.description\)/.test(code(CATEGORY)))
  /* Changed on purpose (round 86): the words are cleaned in lib/explore/search-filter.ts first, so a comma or bracket is searched, not read as filter syntax. */
  check("the search by address still reads the whole column in the database", /exploreSearchFilter\(searchQuery\)/.test(code(EXPLORE)) && /title\.ilike\.%\$\{words\}%,description\.ilike\.%\$\{words\}%/.test(readFileSync("lib/explore/search-filter.ts", "utf8")))

  console.log("\nMost popular, ordered on the server")
  {
    const now = Date.parse("2026-12-02T12:00:00Z")
    const day = 24 * 60 * 60 * 1000
    const at = (ms: number) => new Date(now - ms).toISOString()
    const products = [
      { id: "old-big", thumbnail_url: "x", created_at: at(30 * day), sales_count: 10 },
      { id: "new-small", thumbnail_url: "x", created_at: at(1 * day), sales_count: 4 },
      { id: "week", thumbnail_url: "x", created_at: at(5 * day), sales_count: 6 },
      { id: "no-cover", thumbnail_url: null, created_at: at(1 * day), sales_count: 99 },
      { id: "tie-a", thumbnail_url: "x", created_at: at(60 * day), sales_count: 0 },
      { id: "tie-b", thumbnail_url: "x", created_at: at(60 * day), sales_count: 0 },
    ]
    const ids = mostPopularIds(products, now)
    check("the last 48 hours count three times, the week one and a half", ids.slice(0, 3).join() === "new-small,old-big,week", ids)
    check("a product with no cover is left out", !ids.includes("no-cover"))
    check("equal scores keep the catalogue's order", ids.indexOf("tie-a") < ids.indexOf("tie-b"))
    check("the same clock, the same order, every time", mostPopularIds(products, now).join() === ids.join())
    check("the products themselves, never copies", mostPopular(products, now)[0] === products.find((p) => p.id === mostPopular(products, now)[0].id))
    check(`at most ${MOST_POPULAR_COUNT}`, mostPopularIds(Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, thumbnail_url: "x", created_at: at(i * day) })), now).length === MOST_POPULAR_COUNT)
  }
  {
    const section = code("components/explore/most-popular-section.tsx")
    check("the section has no clock of its own", !/Date\.now\(\)|new Date\(/.test(section))
    check("the section asks nothing first: no priority, no preload", !/priority=\{/.test(section))
    check("its pictures at the size its grid draws them", /sizes=\{GRID_SIZES\}/.test(section))
    check("the page orders it with the server's clock and passes the catalogue once", /<MostPopularSection products=\{productsWithCreators\} order=\{mostPopularIds\(productsWithCreators, Date\.now\(\)\)\} \/>/.test(code(EXPLORE)))
    check("the grid still asks for its first picture first", /priority=\{index === 0\}/.test(code("components/explore/explore-page-client.tsx")))
  }

  console.log("\nThe loading screen in the HTML draws no grey cards")
  {
    const Probe = () => createElement("i", null, useRenderedInBrowser() ? "browser" : "server")
    check("on the server it says so", renderToString(createElement(Probe)) === "<i>server</i>")
    for (const f of ["components/explore/explore-skeleton.tsx", "components/explore/category-skeleton.tsx"]) {
      const src = code(f)
      check(`${f}: the cards only when the browser draws it`, /const inBrowser = useRenderedInBrowser\(\)/.test(src) && /\{inBrowser && Array\.from\(\{ length: cards \}\)/.test(src))
      check(`${f}: the hero and the pills still paint at once`, /data-skeleton-grid=""/.test(src) && /aria-busy="true"/.test(src))
    }
    check("Explore's loading screen keeps its 200ms deferral for a move inside the site", /gridClassName="skeleton-deferred"/.test(code("app/(storelib)/(marketing)/explore/loading.tsx")))
  }

  console.log("\nA category's catalogue, its reads together")
  {
    const src = code(CATEGORY)
    const body = src.slice(src.indexOf("async function readCategoryCatalogue"), src.indexOf("export default async function CategoryPage"))
    check("one Promise.all after the products", /await Promise\.all\(\[\s*\/\*[^]*?offChannelAmong\([^]*?creatorsPromise,\s*profilesPromise,[^]*?planIntervals\([^]*?salesStandings\([^]*?marketplacePricer\(/.test(body))
    check("no read awaited on its own after the products", !/await (offChannelAmong|salesStandings|marketplacePricer|intervalsPromise)\b/.test(body) && !/await supabase\s*\.from\("(creators|profiles)"\)/.test(body.replace(/async \(creators\) => \{[^]*?\}\)/, "")))
    check("a product taken off Explore is still left out", /catalogue\.filter\(\(p\) => !offExplore\.has\(p\.id\)\)/.test(body))
    check("still read as a stranger and held", /cachedExploreCatalogue\(\(\) => readCategoryCatalogue\(createPublicReadClient\(\)/.test(src))
  }

  console.log("\nWhat stays out of every shared cache")
  {
    const config = code("next.config.mjs")
    check("Explore is one CDN copy, never a client side move's payload", /edgeRule\('\/explore\/:path\*', 'explore'\)/.test(config) && /type: 'header', key: 'rsc'/.test(config))
    check("a community page is held only for a request with no sign in cookie", /\['\/community\/:slug', '\/community\/:slug\/about'\]\.map[^]*?missing: strangerOnly\(\)/.test(config))
    check("For you is private and never stored", /"Cache-Control": "private, no-store", "Vercel-CDN-Cache-Control": "no-store"/.test(code("app/api/explore/interests/route.ts")))
    check("communities: a search is never stored, a list is shared briefly", /q \? "no-store" : "public, s-maxage=30, stale-while-revalidate=120"/.test(code("app/api/explore/communities/route.ts")))
    check("Explore's render still asks nobody who is looking", !/currentUserForRequest|cookies\(\)|createClient\(\)/.test(code(EXPLORE)))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) {
    console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`)
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
