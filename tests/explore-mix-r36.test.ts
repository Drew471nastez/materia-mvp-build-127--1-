/**
 * Explore mixes its creators, round 36.
 *
 * The owner: one creator ("Cloverleaf Press") filled whole rows of Explore,
 * six cards in a row all theirs, because they published many products at
 * once and the catalogue is the newest hundred. lib/explore/feed-mix.ts
 * spreads every creator through the list:
 *
 *   WINDOW     no creator twice in any six cards in a row, unless fewer than
 *              six creators have anything left to show
 *   EXPOSURE   nothing is dropped: the forty card creator is spread, not hidden
 *   SEED       the default order varies by day and is the same for one seed,
 *              so the pages cut from it never repeat or skip a card
 *   RANKING    an ordered list (Popular, For you, Most popular) keeps each
 *              creator's own order; a search keeps its order with a short
 *              window; a price order is not mixed
 *   WIRING     Explore, its categories and Most popular use it, mixed before
 *              the pages are cut, with the seed from the server
 *
 * Run with:  npm run test:push
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { FEED_JITTER, MIX_WINDOW, SEARCH_WINDOW, creatorKeyOf, mixCreators, mixFor, mixSeed } from "@/lib/explore/feed-mix"
import { mostPopularIds } from "@/lib/explore/most-popular"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail === undefined ? "" : ` (${typeof detail === "string" ? detail : JSON.stringify(detail)})`}`)
  }
}
const code = (f: string) => readFileSync(join(process.cwd(), f), "utf8")

type P = { id: string; creator_id: string | null; created_at: string; sales_count: number; thumbnail_url: string }

const NOW = Date.parse("2026-12-15T12:00:00Z")
const MIN = 60_000

/**
 * The catalogue from the screenshots: Cloverleaf Press published forty
 * products this morning, so newest first they are the first forty; fourteen
 * other creators have one to three products each, older.
 */
function catalogue(): P[] {
  const out: P[] = []
  for (let i = 0; i < 40; i++) out.push({ id: `clover-${i}`, creator_id: "clover", created_at: new Date(NOW - i * MIN).toISOString(), sales_count: 0, thumbnail_url: "x" })
  const counts = [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3, 2, 1]
  let t = 60
  counts.forEach((n, c) => {
    for (let j = 0; j < n; j++) out.push({ id: `c${c}-${j}`, creator_id: `c${c}`, created_at: new Date(NOW - t++ * 60 * MIN).toISOString(), sales_count: 0, thumbnail_url: "x" })
  })
  return out
}

/** Every place a creator shows twice within `w` cards while `w` or more creators still had something left. */
function windowBreaks(list: readonly P[], w: number): number[] {
  const bad: number[] = []
  for (let j = 0; j < list.length; j++) {
    const left = new Set(list.slice(j).map((p) => p.creator_id))
    if (left.size < w) break
    for (let i = Math.max(0, j - w + 1); i < j; i++) if (list[i].creator_id === list[j].creator_id) bad.push(j)
  }
  return bad
}

const ids = (l: readonly { id: string }[]) => l.map((p) => p.id)
const sameSet = (a: readonly { id: string }[], b: readonly { id: string }[]) => a.length === b.length && [...ids(a)].sort().join() === [...ids(b)].sort().join()

function main() {
  const cat = catalogue()
  const seed = mixSeed(NOW)

  console.log("\nThe seed")
  check("is the UTC day", seed === "2026-12-15", seed)
  check("is the same all day", mixSeed(Date.parse("2026-12-15T23:59:59Z")) === seed && mixSeed(Date.parse("2026-12-15T00:00:00Z")) === seed)
  check("changes the next day", mixSeed(Date.parse("2026-12-16T00:00:00Z")) !== seed)

  console.log("\nForty from one creator, one to three from fourteen others (the default feed)")
  const feed = mixFor(cat, "feed", seed)
  check("every product once, none added or dropped", sameSet(feed, cat) && new Set(ids(feed)).size === cat.length)
  const breaks = windowBreaks(feed, MIX_WINDOW)
  check(`no creator twice in any ${MIX_WINDOW} cards in a row while ${MIX_WINDOW} creators have products left`, breaks.length === 0, breaks)
  const page1 = feed.slice(0, 24)
  const cloverOnPage1 = page1.filter((p) => p.creator_id === "clover").length
  check("the forty card creator is on page one, not hidden", cloverOnPage1 >= 1, cloverOnPage1)
  check("and holds at most one card in six of it", cloverOnPage1 <= 4, cloverOnPage1)
  check("their first card is in the first row or two", feed.findIndex((p) => p.creator_id === "clover") < MIX_WINDOW)
  {
    /* A row is three cards on a computer and six in the screenshot's widest grid. */
    let sameRow = 0
    for (let r = 0; r + 6 <= 24; r += 6) {
      const row = page1.slice(r, r + 6).map((p) => p.creator_id)
      if (new Set(row).size !== row.length) sameRow++
    }
    check("no row of six on page one has one creator twice", sameRow === 0, sameRow)
  }
  {
    /* Spread through the list: the other creators' products are not all pushed to the front of it. */
    const lastOther = feed.map((p) => p.creator_id).lastIndexOf(feed.filter((p) => p.creator_id !== "clover").at(-1)!.creator_id)
    const cloverBeforeTail = feed.slice(0, lastOther + 1).filter((p) => p.creator_id === "clover").length
    check("the forty card creator appears all through the mixed part, about one card in six", cloverBeforeTail >= Math.floor((lastOther + 1) / MIX_WINDOW) - 1, { lastOther, cloverBeforeTail })
  }

  console.log("\nThe same visitor, page after page")
  {
    const again = mixFor(cat, "feed", seed)
    check("the same seed is the same order", ids(again).join() === ids(feed).join())
    const pages = [0, 1, 2].map((n) => mixFor(cat, "feed", seed).slice(n * 24, n * 24 + 24))
    const seen = pages.flat()
    check("pages cut from it never repeat a card", new Set(ids(seen)).size === seen.length)
    check("and never skip one", sameSet(seen, cat))
    const otherDays = ["2026-12-16", "2026-12-17", "2026-12-18"].map((s) => ids(mixFor(cat, "feed", s)).join())
    check("another day is another order", otherDays.some((o) => o !== ids(feed).join()))
    check("and every day keeps the window", ["2026-12-16", "2026-12-17", "2026-12-18", "x"].every((s) => windowBreaks(mixFor(cat, "feed", s), MIX_WINDOW).length === 0))
  }

  console.log("\nThe ranking still decides")
  {
    /* All different creators: nothing to mix, so only the jitter moves a card, and only a few places. */
    const distinct: P[] = Array.from({ length: 60 }, (_, i) => ({ ...cat[0], id: `d${i}`, creator_id: `d${i}` }))
    const moved = mixFor(distinct, "feed", seed)
    const far = Math.max(...moved.map((p, at) => Math.abs(at - Number(p.id.slice(1)))))
    check(`a card moves at most ${FEED_JITTER} places from its rank`, far <= FEED_JITTER, far)
    check("an ordered list of different creators is not moved at all", ids(mixFor(distinct, "ordered", seed)).join() === ids(distinct).join())
    const ordered = mixFor(cat, "ordered", seed)
    const keepsOwnOrder = [...new Set(cat.map((p) => p.creator_id))].every((c) => ids(ordered.filter((p) => p.creator_id === c)).join() === ids(cat.filter((p) => p.creator_id === c)).join())
    check("ordered keeps each creator's own order", keepsOwnOrder)
    check("ordered keeps the window too", windowBreaks(ordered, MIX_WINDOW).length === 0)
    check("ordered starts with the best ranked card", ordered[0].id === cat[0].id)
  }

  console.log("\nA search keeps relevance, lightly mixed")
  {
    const results = [cat[0], cat[1], cat[40], cat[2], cat[41], cat[42], cat[3]]
    const searched = mixFor(results, "search", seed)
    check("every result once", sameSet(searched, results))
    check("the best match stays first", searched[0].id === results[0].id)
    check(`no creator twice in ${SEARCH_WINDOW} while ${SEARCH_WINDOW} creators are left`, windowBreaks(searched, SEARCH_WINDOW).length === 0, ids(searched))
    const already = [cat[0], cat[40], cat[42], cat[1], cat[44]]
    check("results already mixed keep their exact order", ids(mixFor(already, "search", seed)).join() === ids(already).join())
    check("a price order is not mixed", ids(mixFor(cat, "none", seed)).join() === ids(cat).join())
  }

  console.log("\nFew creators")
  {
    const two = cat.slice(0, 10).concat([{ ...cat[40], id: "b1", creator_id: "b" }, { ...cat[40], id: "b2", creator_id: "b" }])
    const m = mixFor(two, "feed", seed)
    check("two creators take turns while both have products", m[1].creator_id !== m[0].creator_id && m[3].creator_id !== m[2].creator_id, ids(m))
    check("and the rest follow, nothing dropped", sameSet(m, two))
    const one = cat.slice(0, 5)
    check("one creator alone keeps its order when the list is ordered", ids(mixFor(one, "ordered", seed)).join() === ids(one).join())
    check("and is all there in a feed", sameSet(mixFor(one, "feed", seed), one))
    check("an empty list is empty", mixCreators([], {}).length === 0)
    const nobody = [0, 1, 2].map((i) => ({ id: `n${i}`, creator_id: null }))
    check("products with no creator are not grouped as one", ids(mixCreators(nobody, { window: 6 })).join() === "n0,n1,n2")
    check("the creator is read from creator_id or the card's creator", creatorKeyOf({ creator: { id: "x" } }) === "x" && creatorKeyOf({ creator_id: "y", creator: { id: "x" } }) === "y")
  }

  console.log("\nMost popular")
  {
    const popular = cat.map((p, i) => ({ ...p, sales_count: p.creator_id === "clover" ? 100 - i : 1 }))
    const top = mostPopularIds(popular, NOW)
    const clover = top.filter((id) => id.startsWith("clover")).length
    check("twelve cards", top.length === 12, top.length)
    check("the best seller is still first", top[0] === "clover-0")
    check("one creator's best sellers hold at most two of the twelve", clover <= 2, top)
  }

  console.log("\nWired into the pages")
  {
    const explore = code("app/(storelib)/(marketing)/explore/page.tsx")
    const category = code("app/(storelib)/(marketing)/explore/[category]/page.tsx")
    check("Explore passes the server's day", /mixSeed=\{mixSeed\(Date\.now\(\)\)\}/.test(explore))
    check("a category passes the server's day", /mixSeed=\{mixSeed\(Date\.now\(\)\)\}/.test(category))
    const client = code("components/explore/explore-page-client.tsx")
    check("Explore holds the seed for the life of the page", /const \[mixSeed\] = useState\(serverMixSeed\)/.test(client))
    const mixAt = client.indexOf("return mixFor(products, mixKind, mixSeed)")
    const pageAt = client.indexOf("recommendedProducts.slice(startIndex, startIndex + PRODUCTS_PER_PAGE)")
    check("Explore mixes the list before cutting its pages", mixAt > 0 && pageAt > mixAt)
    check("Explore leaves a price order alone", /const priceOrder = deferredSort === "price-low" \|\| deferredSort === "price-high"[\s\S]{0,60}= priceOrder\s*\?\s*"none"/.test(client))
    check("a search on Explore is mixed lightly", /searching \|\| urlSearchQuery\.trim\(\)\s*\?\s*"search"/.test(client))
    const cat2 = code("components/explore/category-page-client.tsx")
    check("a category holds the seed for the life of the page", /const \[mixSeed\] = useState\(serverMixSeed\)/.test(cat2))
    const cMix = cat2.indexOf("return mixFor(products, mixKind, mixSeed)")
    const cPage = cat2.indexOf("filteredProducts.slice(start, start + PRODUCTS_PER_PAGE)")
    check("a category mixes its list before cutting its pages", cMix > 0 && cPage > cMix)
    check("Most popular mixes before taking twelve", /mixFor\(ranked, "ordered", ""\)\.slice\(0, count\)/.test(code("lib/explore/most-popular.ts")))
    check("the browser has no clock of its own for the seed", !/mixSeed\(Date\.now\(\)\)/.test(client) && !/mixSeed\(Date\.now\(\)\)/.test(cat2))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main()
