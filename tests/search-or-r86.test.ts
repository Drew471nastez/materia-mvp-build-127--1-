/**
 * ROUND 86: EVERY SEARCH BOX THAT ENDS IN POSTGREST'S `or` READS ITS WORDS ONE WAY
 *
 * A comma in PostgREST's `or=(...)` separates two filters and a parenthesis
 * opens a group, so what somebody types there must never reach it as typed.
 * Explore did that (fixed earlier this round), and so did two admin search
 * boxes: Payments' accounts (lib/admin/payments/accounts.ts) and the sales
 * trigger's creator search (app/api/admin/sales-trigger). Support cases
 * (lib/support/cases-server.ts) took out `%`, `,` and brackets but kept
 * `*` (a wildcard there) and quotes. One helper now, lib/search/or-words.ts
 * orSearchWords, and each of them builds its filter from it.
 *
 * Each filter is read the way PostgREST reads its logic tree (strictly:
 * the journey's stand-in is lenient about a term it cannot read).
 *
 *   node scripts/run-push-tests.mjs (in SUITES)
 */
import { readFileSync } from "node:fs"
import { listPaymentAccounts } from "@/lib/admin/payments/accounts"
import { adminListCases } from "@/lib/support/cases-server"
import { orSearchWords } from "@/lib/search/or-words"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

const OPERATORS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "cs", "cd", "fts", "plfts", "phfts", "wfts"])
function parsesAsPostgrest(expr: string): { ok: boolean; why?: string } {
  const terms: string[] = []
  let cur = ""
  let quoted = false
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i]
    if (c === '"' && expr[i - 1] !== "\\") quoted = !quoted
    if (!quoted && c === ",") {
      terms.push(cur)
      cur = ""
      continue
    }
    cur += c
  }
  terms.push(cur)
  for (const t of terms) {
    const m = /^([a-z_][a-z0-9_]*(?:->>?[a-z_]+)?)\.(not\.)?([a-z]+)\.(.*)$/s.exec(t)
    if (!m) return { ok: false, why: `not column.operator.value: ${JSON.stringify(t)}` }
    if (!OPERATORS.has(m[3])) return { ok: false, why: `unknown operator in ${JSON.stringify(t)}` }
    const value = m[4]
    if (/[()"]/.test(value)) return { ok: false, why: `a parenthesis or quote in an unquoted value: ${JSON.stringify(t)}` }
    if (m[3] === "ilike" && /\*/.test(value.replace(/^\*|\*$/g, ""))) return { ok: false, why: `a typed * read as a wildcard: ${JSON.stringify(t)}` }
  }
  return { ok: true }
}

/* A query builder that keeps what it was asked to `or`, and answers nothing found. */
function recorder() {
  const ors: string[] = []
  const q: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok)
        if (prop === "or") return (s: string) => (ors.push(s), q)
        return () => q
      },
    },
  )
  return { db: { from: () => q }, ors }
}

const TYPED = ["mara, studio", "studio (old)", 'the "best"', "a,b),c", "50%", "half*off"]

async function main() {
  section("Payments' accounts search")
  for (const t of TYPED) {
    const { db, ors } = recorder()
    await listPaymentAccounts(db, t, 1)
    const read = ors[0] ? parsesAsPostgrest(ors[0]) : { ok: false, why: "no or" }
    check(`accounts, "${t}": a filter PostgREST reads`, read.ok, { filter: ors[0], why: read.why })
  }
  {
    const { db, ors } = recorder()
    await listPaymentAccounts(db, "Mara Studio", 1)
    check("  an ordinary name is searched as before", ors[0] === "slug.ilike.%Mara Studio%,display_name.ilike.%Mara Studio%", ors)
    const id = recorder()
    await listPaymentAccounts(id.db, "0a0a0a0a-0000-4000-8000-000000000001", 1)
    check("  an id is still matched whole", id.ors[0] === "id.eq.0a0a0a0a-0000-4000-8000-000000000001,stripe_account_id.eq.0a0a0a0a-0000-4000-8000-000000000001", id.ors)
  }

  section("Support cases search")
  for (const t of TYPED) {
    const { db, ors } = recorder()
    await adminListCases(db, { view: "all", q: t })
    const read = ors[0] ? parsesAsPostgrest(ors[0]) : { ok: false, why: "no or" }
    check(`cases, "${t}": a filter PostgREST reads`, read.ok, { filter: ors[0], why: read.why })
  }
  {
    const { db, ors } = recorder()
    await adminListCases(db, { view: "all", q: "mara@example.com" })
    check("  an address is searched as typed", ors[0] === "buyer_email.ilike.%mara@example.com%,order_ref.ilike.%mara@example.com%", ors)
  }

  section("The sales trigger's creator search")
  {
    const route = readFileSync("app/api/admin/sales-trigger/route.ts", "utf8")
    const raw = /query\.or\(`([^`]*)`\)/.exec(route)?.[1] ?? ""
    const usesHelper = /const words = orSearchWords\(q\)/.test(route) && /query\.or\(`display_name\.ilike\.%\$\{words\}%,slug\.ilike\.%\$\{words\}%`\)/.test(route)
    for (const t of TYPED) {
      const built = usesHelper ? `display_name.ilike.%${orSearchWords(t)}%,slug.ilike.%${orSearchWords(t)}%` : raw.split("${q.trim()}").join(t.trim())
      const read = parsesAsPostgrest(built)
      check(`sales trigger, "${t}": a filter PostgREST reads`, read.ok, { filter: built, why: read.why })
    }
  }

  section("One helper, and the searches that already cleaned their words keep doing so")
  {
    const explore = readFileSync("lib/explore/search-filter.ts", "utf8")
    check("Explore's filter is built from the same helper", /orSearchWords\(query\)/.test(explore))
    const already: [string, RegExp][] = [
      ["lib/admin/views/platform.ts", /const q = searchText\(raw\)/],
      ["app/api/app/reviews/requests/route.ts", /const q = cleanSearch\(p\.get\("q"\)\)/],
      ["lib/site-blog/admin.ts", /const words = searchPattern\(q\.search \?\? ""\)/],
    ]
    for (const [file, re] of already) check(`${file} cleans its words before its or (unchanged)`, re.test(readFileSync(file, "utf8")))
  }

  console.log(`\nsearch-or-r86: ${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
