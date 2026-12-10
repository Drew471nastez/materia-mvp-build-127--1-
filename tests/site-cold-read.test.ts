/**
 * A live website's first page on a server that has not drawn it yet.
 *
 * Production's Server-Timing on three imported Materia websites said a cold
 * page spent 3.2 to 4.2 seconds in "read" (secondmarcelwrobe, liam-bailey,
 * andrewrullz.storelib.com, 2026-12-08), against about 10 ms once the
 * server had the site. A Materia theme is about 32 MB of text, kept as 64
 * groups in the data cache (lib/website-builder/site-releases.ts
 * blobGroups), and releaseFiles asked for them eight at a time, each eight
 * waiting for the slowest before the next began: eight cache round trips in
 * a row. Then the units sold, the shop facts and the tax setting were asked
 * only after the files had come: one more.
 *
 *   GATE      createGate runs at most N tasks at once, the rest in order,
 *             and a task that throws frees its place.
 *   AT ONCE   every group is asked of the data cache together: 64 hits
 *             take one round trip, not eight.
 *   DATABASE  groups the cache does not have are read from the database at
 *             most eight at a time per server, as before.
 *   BESIDE    the sold counts, shop facts and taxes are started before the
 *             theme's files are awaited.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createGate } from "../lib/net/gate"
import { blobGroups, sha256Hex, type ReleaseManifest } from "../lib/website-builder/site-releases"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`)
  }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/* ── A data cache that answers after a delay, counting how many are asked at once ── */
const store = new Map<string, unknown>()
let asking = 0
let mostAsking = 0
let lookups = 0
const LOOKUP_MS = 40
;(globalThis as { __PUSH_TEST_NEXT_CACHE__?: unknown }).__PUSH_TEST_NEXT_CACHE__ = {
  unstable_cache:
    <T,>(fn: () => Promise<T>, keys: string[] = []) =>
    async (): Promise<T> => {
      const key = keys.join("|")
      lookups++
      asking++
      mostAsking = Math.max(mostAsking, asking)
      try {
        await wait(LOOKUP_MS)
        if (store.has(key)) return store.get(key) as T
        const v = await fn()
        store.set(key, v)
        return v
      } finally {
        asking--
      }
    },
  revalidateTag: () => {},
  updateTag: () => {},
  revalidatePath: () => {},
}

/* ── The database, behind a fetch that answers theme_file_blobs, counting reads at once ── */
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://placeholder.supabase.co"
process.env.SUPABASE_SERVICE_ROLE_KEY = "placeholder"
const texts = new Map<string, string>()
let reading = 0
let mostReading = 0
let dbReads = 0
const DB_MS = 30
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url)
  if (!url.pathname.endsWith("/rest/v1/theme_file_blobs")) return realFetch(input, init)
  dbReads++
  reading++
  mostReading = Math.max(mostReading, reading)
  try {
    await wait(DB_MS)
    const list = (url.searchParams.get("sha256") ?? "").replace(/^in\.\(/, "").replace(/\)$/, "").split(",").map((s) => s.replace(/"/g, ""))
    const rows = list.filter((s) => texts.has(s)).map((s) => ({ sha256: s, content: texts.get(s) }))
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } })
  } finally {
    reading--
  }
}) as typeof fetch

async function main() {
  console.log("\nGATE: at most N at once, the rest in order")
  {
    const gate = createGate(3)
    let now = 0
    let most = 0
    const order: number[] = []
    const jobs = Array.from({ length: 10 }, (_, i) =>
      gate(async () => {
        now++
        most = Math.max(most, now)
        await wait(5)
        now--
        order.push(i)
        if (i === 4) throw new Error("four")
        return i
      }).catch((e: Error) => e.message),
    )
    const out = await Promise.all(jobs)
    check("never more than three run together", most === 3, most)
    check("every task ran, and each answer is its own", JSON.stringify(out) === JSON.stringify([0, 1, 2, 3, "four", 5, 6, 7, 8, 9]), out)
    check("a task that throws frees its place (all ten finished)", order.length === 10)
    check("a size under one is one", await (async () => {
      const g = createGate(0)
      let n = 0
      let m = 0
      await Promise.all([1, 2, 3].map(() => g(async () => { n++; m = Math.max(m, n); await wait(2); n-- })))
      return m === 1
    })())
    check("a task that throws before its first await is still a rejection", await createGate(1)(() => { throw new Error("sync") }).then(() => false, (e: Error) => e.message === "sync"))
  }

  /* A theme the size of Materia's as releaseFiles sees it: 1,600 files, about 32 MB as the manifest says them, 64 groups. */
  const files = Array.from({ length: 1600 }, (_, i) => {
    const text = `/* file ${i} */ .a${i}{color:red}`
    texts.set(sha256Hex(text), text)
    return { path: `shopify/assets/f${i}.css`, sha256: sha256Hex(text), size: 20_500 }
  })
  const manifest: ReleaseManifest = { v: 1 as ReleaseManifest["v"], settings: {}, pages: [], files }
  const groups = blobGroups(manifest.files)
  check("the stand-in theme is 64 groups, as a Materia theme is", groups.length >= 60, groups.length)
  const { releaseFiles, packHeld, BLOB_DB_READS } = await import("../lib/website-builder/site-releases-server")

  console.log("\nAT ONCE: every group asked of the data cache together")
  {
    store.clear()
    for (const g of groups) {
      const part: Record<string, string> = {}
      for (const s of g.shas) part[s] = texts.get(s)!
      store.set(["theme-blobs", "v2", g.key].join("|"), packHeld(part))
    }
    lookups = 0
    mostAsking = 0
    dbReads = 0
    const t0 = performance.now()
    const got = await releaseFiles(manifest)
    const ms = performance.now() - t0
    check("the files come back whole, each its own text", !!got && Object.keys(got).length === files.length && files.every((f, i) => got[f.path] === `/* file ${i} */ .a${i}{color:red}`))
    check("one lookup per group, all asked together (8 at a time before)", lookups === groups.length && mostAsking === groups.length, { lookups, mostAsking })
    check(`one round trip of the cache, not eight (${Math.round(ms)} ms, a lookup is ${LOOKUP_MS} ms)`, ms < LOOKUP_MS * 3, Math.round(ms))
    check("a hit reads nothing from the database", dbReads === 0, dbReads)
  }

  console.log("\nDATABASE: what the cache does not have, eight groups at a time")
  {
    store.clear()
    dbReads = 0
    mostReading = 0
    const got = await releaseFiles(manifest)
    check("the files come back whole from the database", !!got && Object.keys(got).length === files.length, got ? Object.keys(got).length : null)
    check("each group read once (one request of up to 60 blobs each)", dbReads === groups.reduce((n, g) => n + Math.ceil(g.shas.length / 60), 0), dbReads)
    check(`never more than ${BLOB_DB_READS} database reads at once`, mostReading > 1 && mostReading <= BLOB_DB_READS && BLOB_DB_READS === 8, mostReading)
    check("and each group kept for the next server", groups.every((g) => store.has(["theme-blobs", "v2", g.key].join("|"))))
  }
  {
    /* A group missing from the database: no release files at all, so the page is drawn from the rows (compat-site.ts readFiles). */
    store.clear()
    const gone = files[7].sha256
    const kept = texts.get(gone)!
    texts.delete(gone)
    const origError = console.error
    console.error = () => {}
    const got = await releaseFiles(manifest)
    console.error = origError
    texts.set(gone, kept)
    check("a blob not there: null, never a theme with a file missing", got === null)
  }

  console.log("\nBESIDE: the reads after the files now start before them")
  {
    const compat = read("lib/website-builder/compat-site.ts")
    const at = (s: string) => compat.indexOf(s)
    /* Changed on purpose (round 86): the catalogue read is `catalogRead`, and the products a page names beyond it are added after (picked-products.ts). */
    const all = at("const [pageRows, products, catalogRead, collections, menus, , store, sizeCharts] = await Promise.all([")
    check("the units sold are asked from the products and the catalogue as they come", at("const soldAsked = quiet(") > 0 && at("const soldAsked = quiet(") < all && /Promise\.all\(\[productsAsked, catalogAsked\]\)/.test(compat))
    check("the shop facts and the tax setting are asked before the files are awaited", at("const factsAsked = quiet(") > 0 && at("const factsAsked = quiet(") < all && at("const taxesAsked = quiet(") > 0 && at("const taxesAsked = quiet(") < all)
    check("and awaited where they were", /await Promise\.all\(\[part\("return facts", returnFactsAsked, ""\), factsAsked, taxesAsked\]\)/.test(compat))
    check("the same reads: sold counts, shop facts, taxes under the shop's tag", compat.includes('heldUnless(["compat-sold", creator.creatorId], [creatorShopTag(creator.creatorId)], SHOP_HOLD_S, readSold, (v) => v === null)') && compat.includes('heldUnless(["compat-shop-facts", creator.creatorId], [creatorShopTag(creator.creatorId)], SHOP_HOLD_S, readFacts, () => false)') && compat.includes('heldUnless(["compat-taxes-included", creator.creatorId], [creatorShopTag(creator.creatorId)], SHOP_HOLD_S, readTaxesIncluded, () => false)'))
    const rel = read("lib/website-builder/site-releases-server.ts")
    const fn = rel.slice(rel.indexOf("export async function releaseFiles"), rel.indexOf("export async function liveRelease"))
    check("releaseFiles has no batches of eight left", !/i \+= 8/.test(fn) && /Promise\.all\(groups\.map\(/.test(fn) && /BLOB_DB_GATE\(\(\) => readBlobs\(/.test(fn))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
