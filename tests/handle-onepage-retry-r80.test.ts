/**
 * Round 80: "Save again to retry" really moves a OnePage that stayed behind.
 *
 * A store's handle is three addresses (lib/profile/move-handle.ts). When the
 * OnePage could not follow, /app Settings said "Save again to retry". The
 * retry never reached the OnePage: Settings only asks the server when the
 * name differs from the one it saved, and the server returned before the
 * OnePage step for the name the account already had. storelib.me/<new name>
 * stayed a 404 with the page still at the old one.
 */
import { readFileSync } from "node:fs"
import { moveStoreHandle } from "@/lib/profile/move-handle"
import { stripComments } from "./_source"

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`)
  }
}

type Row = Record<string, any>
type Filter = (r: Row) => boolean
function makeDb(tables: Record<string, Row[]>, opts: { failUpdate?: Record<string, string> } = {}) {
  const writes: { table: string; op: string; values: Row }[] = []
  const like = (pattern: string, v: unknown) => typeof v === "string" && v.toLowerCase() === String(pattern).toLowerCase()
  function query(table: string) {
    const filters: Filter[] = []
    let op: "select" | "update" | "insert" = "select"
    let values: Row = {}
    let lim = Infinity
    let single = false
    const rows = () => (tables[table] ??= [])
    const run = () => {
      if (op === "insert") {
        writes.push({ table, op, values })
        rows().push({ ...values })
        return { data: null, error: null }
      }
      const hit = rows().filter((r) => filters.every((f) => f(r)))
      if (op === "update") {
        if (opts.failUpdate?.[table] && Object.prototype.hasOwnProperty.call(values, opts.failUpdate[table])) return { data: null, error: { code: "XX000", message: "refused" } }
        for (const r of hit) Object.assign(r, values)
        writes.push({ table, op, values })
        return { data: hit, error: null }
      }
      const out = hit.slice(0, lim)
      return single ? { data: out[0] ?? null, error: null } : { data: out, error: null }
    }
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
      ilike: (c: string, v: string) => (filters.push((r) => like(v, r[c])), q),
      limit: (n: number) => ((lim = n), q),
      maybeSingle: () => ((single = true), q),
      update: (v: Row) => ((op = "update"), (values = v), q),
      insert: (v: Row) => ((op = "insert"), (values = v), q),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    }
    return q
  }
  return { tables, writes, opts, from: (t: string) => query(t), rpc: async () => ({ data: false, error: null }) }
}

const ME = "11111111-1111-4111-8111-111111111111"

async function main() {
  console.log("\nThe server: a retry with the name already saved brings the OnePage over")
  {
    const db = makeDb(
      {
        profiles: [{ id: ME, username: "mara" }],
        creators: [{ id: "c-me", user_id: ME, slug: "mara" }],
        onepages: [{ id: "p-me", owner_id: ME, slug: "mara" }],
        username_history: [],
      },
      { failUpdate: { onepages: "slug" } },
    )
    const first = await moveStoreHandle(db, ME, "mara-studio")
    check("the first move reports the OnePage behind", first.ok === true && first.onepageMoved === false, first)
    check("the OnePage is still at the old address", db.tables.onepages[0].slug === "mara")

    db.opts.failUpdate = {}
    const retry = await moveStoreHandle(db, ME, "mara-studio")
    check("the retry answers moved", retry.ok === true && retry.onepageMoved === true && retry.username === "mara-studio", retry)
    check("the OnePage is at the new address now", db.tables.onepages[0].slug === "mara-studio", db.tables.onepages)
    check("the retry is not a second rename in the history", db.tables.username_history.length === 1 && retry.previous === null, db.tables.username_history)
  }

  console.log("\nThe server: the same name with everything in line writes nothing")
  {
    const db = makeDb({
      profiles: [{ id: ME, username: "mara" }],
      creators: [{ id: "c-me", user_id: ME, slug: "mara" }],
      onepages: [{ id: "p-me", owner_id: ME, slug: "mara" }],
      username_history: [],
    })
    const r = await moveStoreHandle(db, ME, "mara")
    check("answers ok with nothing moved", r.ok === true && r.onepageMoved === true && r.previous === null, r)
    check("no write at all", db.writes.length === 0, db.writes)
  }

  console.log("\nSettings: Save asks the server again while the OnePage is behind")
  {
    const settings = stripComments(readFileSync("components/app/settings-form-new.tsx", "utf8"))
    const ask = settings.slice(settings.indexOf("let onepageWarning"), settings.indexOf('"/api/profile/username"', settings.indexOf("let onepageWarning")))
    check("the move is asked when the OnePage was left behind", /onepageBehind\.current\)\s*\{/.test(ask), ask.slice(0, 300))
    check("the answer sets and clears it", /onepageBehind\.current = moved\.onepageMoved === false/.test(settings))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
