/**
 * ===========================================================================
 *  ROUND 91 FOLLOW-UP: A NEW DOMAIN TAKES OVER ONCE IT WORKS, AND THREE MORE
 * ===========================================================================
 *   F1  Replacing the website's domain took the old one off at once and sent
 *       its visitors on with a 301 to a domain whose DNS was not set yet.
 *       Now the old one keeps serving until the new one verifies
 *       (lib/custom-domains/replace.ts), as Shopify does it.
 *   F2  Deleting a page left links to it in an old-style header's own nav
 *       links (a header that does not read a menu draws them).
 *   F3  The verify route answered "Domain not found" when the domain list
 *       could not be read; now it is a 503 to try again.
 *   F4  The sections GET said has_draft: true for a page with no stored row.
 */
import { readFileSync } from "node:fs"
import { readCode } from "./_source"
import * as replace from "@/lib/custom-domains/replace"
import * as navLinks from "@/lib/website-builder/nav-links"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 500)}`}`)
  }
}

/* A table store that answers the chained calls the helpers make, with the one-primary index. */
type Row = Record<string, unknown>
function fakeDb(tables: Record<string, Row[]>) {
  const from = (name: string) => {
    const rows = (tables[name] ??= [])
    const filters: ((r: Row) => boolean)[] = []
    let op: { kind: "select" } | { kind: "delete" } | { kind: "update"; patch: Row } = { kind: "select" }
    const run = () => {
      const hit = rows.filter((r) => filters.every((f) => f(r)))
      if (op.kind === "delete") {
        for (const r of hit) rows.splice(rows.indexOf(r), 1)
        return { data: hit, error: null }
      }
      if (op.kind === "update") {
        const patch = op.patch
        if (name === "custom_domains" && patch.is_primary === true) {
          for (const r of hit) {
            if (rows.some((o) => o !== r && o.is_primary && o.creator_id === r.creator_id && o.purpose === r.purpose)) return { data: null, error: { code: "23505" } }
          }
        }
        for (const r of hit) Object.assign(r, patch)
        return { data: hit, error: null }
      }
      return { data: hit, error: null }
    }
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
      delete: () => ((op = { kind: "delete" }), q),
      update: (patch: Row) => ((op = { kind: "update", patch }), q),
      upsert: (row: Row, o: { onConflict: string }) => {
        const at = rows.findIndex((r) => r[o.onConflict] === row[o.onConflict])
        if (at >= 0) rows[at] = { ...rows[at], ...row }
        else rows.push({ ...row })
        return Promise.resolve({ data: null, error: null })
      },
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    }
    return q
  }
  return { from, tables }
}
const servedAt = (d: string) => `www.${d}`

/* ─── F1 ─────────────────────────────────────────────────────────── */
console.log("\nF1  the old domain serves until the new one verifies")
{
  const plan = (replace as { planReplacement?: Function }).planReplacement
  const finish = (replace as { finishReplacement?: Function }).finishReplacement
  const cancel = (replace as { cancelReplacement?: Function }).cancelReplacement
  check("the replacement helpers exist", !!plan && !!finish && !!cancel)
  if (plan && finish && cancel) {
    const db = fakeDb({
      custom_domains: [
        { id: "d1", creator_id: "c1", purpose: "website", domain: "old.com", is_primary: true, status: "active" },
        { id: "d2", creator_id: "c1", purpose: "website", domain: "new.com", is_primary: false, status: "pending" },
      ],
      domain_redirects: [],
    })
    const now = Date.parse("2026-12-11T12:00:00Z")
    await plan(db, { creatorId: "c1", olds: [{ domain: "old.com" }], to: "new.com", servedAt, now })
    const asked = db.tables.custom_domains.find((r) => r.domain === "old.com")
    const marker = db.tables.domain_redirects[0]
    check("asked: the old domain is still connected and still the primary", asked?.is_primary === true)
    check("and what is to happen is written as a redirect the proxy does not read while it is connected", marker?.reason === "replacing" && marker.redirect_to === "https://www.new.com" && marker.http_code === 301, marker)

    const later = now + 2 * 86_400_000
    const done = await finish(db, { creatorId: "c1", row: { id: "d2", domain: "new.com", purpose: "website" }, servedAt, now: later })
    const left = db.tables.custom_domains
    const red = db.tables.domain_redirects[0]
    check("verified: the old row goes and the new one is the one primary", left.length === 1 && left[0].domain === "new.com" && left[0].is_primary === true, left)
    check("the old domain now redirects, for 30 days from the verify", red?.reason === "changed" && red.keep_until === new Date(later + 30 * 86_400_000).toISOString(), red)
    check("and the domains replaced are named", Array.isArray(done) && done.join() === "old.com", done)

    const none = await finish(db, { creatorId: "c1", row: { id: "d2", domain: "new.com", purpose: "website" }, servedAt, now: later })
    check("a domain nothing waits for changes nothing", Array.isArray(none) && none.length === 0 && db.tables.custom_domains.length === 1)

    const db2 = fakeDb({ custom_domains: [{ id: "d1", creator_id: "c1", purpose: "website", domain: "old.com", is_primary: true }], domain_redirects: [] })
    await plan(db2, { creatorId: "c1", olds: [{ domain: "old.com" }], to: "new.com", servedAt, now })
    await cancel(db2, { creatorId: "c1", domain: "new.com", servedAt })
    check("the new one removed first: the plan goes, the old one stays", db2.tables.domain_redirects.length === 0 && db2.tables.custom_domains.length === 1)
  }

  const route = readCode("app/api/domains/route.ts")
  const post = route.slice(route.indexOf("export async function POST"), route.indexOf("export async function PATCH"))
  const replacing = post.slice(post.indexOf("    if (replacing) {"), post.indexOf("// The records Vercel recommends"))
  check("POST plans the replacement for the live old domains instead of taking them off", /planReplacement\(admin, \{ creatorId, olds: live,/.test(replacing) && /if \(live\.includes\(old\)\) continue[\s\S]*\.delete\(\)\.eq\("id", old\.id\)/.test(replacing), replacing.slice(0, 300))
  check("only an old domain that never served is taken off at once", /samePurpose\.filter\(isLive\)/.test(replacing) && (replace as { isLive?: Function }).isLive?.({ status: "active" }) === true && (replace as { isLive?: Function }).isLive?.({ status: "pending" }) === false)
  const del = route.slice(route.indexOf("export async function DELETE"))
  check("DELETE of a new domain cancels its plan", /cancelReplacement\(admin,/.test(del))
  const verify = readCode("app/api/domains/verify/route.ts")
  const live = verify.slice(verify.indexOf("const takeOver"), verify.indexOf("// Fast path"))
  check("verify finishes the replacement once the domain is live", /finishReplacement\(admin,/.test(live) && /const markLive[\s\S]*replaced = await takeOver\(\)/.test(live))
  check("and tells the panel which domains it took over from", (verify.match(/live with HTTPS\.", records, warnings, issues(, checks, fixes)?, replaced \}/g) ?? []).length === 2)
  const after = (replace as { afterTakeOver?: Function }).afterTakeOver?.([{ id: "o", domain: "old.com", is_primary: true }, { id: "n", domain: "new.com", is_primary: false }], "n", ["old.com"])
  check("the panel's list drops the old one and names the new one primary", JSON.stringify(after) === JSON.stringify([{ id: "n", domain: "new.com", is_primary: true }]), after)

  for (const f of ["components/website-builder/website-settings/domains.tsx", "components/website-builder/publish-domain.tsx"]) {
    const ui = readFileSync(f, "utf8")
    check(`${f}: the confirm says the old one keeps serving until the new one is connected`, /keeps showing your website until \{clean\} is connected/.test(ui) && !/For 30 days \{domain2\} sends its visitors on to \{clean\}, then it stops/.test(ui))
    check(`${f}: the old domain stays in the list after Replace`, !/current \? \[added\]/.test(ui))
  }
  const key = "{domain} keeps showing your website until {clean} is connected. Then {domain2} sends its visitors to {clean2} for 30 days. Press Replace to go ahead."
  for (const lang of ["de", "es", "fr", "it", "pl", "pt-BR"]) {
    check(`${lang} has the new confirm`, readFileSync(`lib/i18n/catalog/${lang}.ts`, "utf8").includes(JSON.stringify(key)))
  }
}

/* ─── F2 ─────────────────────────────────────────────────────────── */
console.log("\nF2  a deleted page leaves the header's own links")
{
  const fn = (navLinks as { headerWithoutPage?: Function }).headerWithoutPage
  check("headerWithoutPage exists", !!fn)
  if (fn) {
    const header = {
      id: "h", type: "header", settings: {},
      blocks: [
        { id: "a", type: "nav_link", settings: { label: "Home", url: "/" } },
        { id: "b", type: "nav_link", settings: { label: "Promo", url: "/promo" } },
        { id: "c", type: "nav_link", settings: { label: "Promo page", link_type: "page", target_id: "promo" } },
        { id: "d", type: "nav_link", settings: { label: "More", url: "/promo#faq" } },
        { id: "e", type: "nav_link", settings: { label: "Sub", url: "/about", parent_id: "d" } },
        { id: "f", type: "logo", settings: {} },
      ],
    }
    const next = fn(header, "/promo")
    const ids = (next.blocks as { id: string }[]).map((b) => b.id)
    check("links to the page go, by address and by page pick", !ids.includes("b") && !ids.includes("c"), ids)
    check("a link that holds sub-links keeps them and opens them", ids.includes("d") && ids.includes("e") && (next.blocks as { id: string; settings: Record<string, unknown> }[]).find((b) => b.id === "d")?.settings.url === "#")
    check("other blocks and links stay", ids.includes("a") && ids.includes("f"))
    check("the same header when nothing links to it", fn(header, "/nowhere") === header)
  }
  const editor = readCode("app/(storelib)/website-builder/editor/[installId]/page.tsx")
  const del = editor.slice(editor.indexOf("const handleDeletePage = useCallback"), editor.indexOf("// Keyboard shortcuts for undo/redo"))
  check("the editor cleans the header's links after the delete answered", /if \(!res\.ok\) throw[\s\S]*headerWithoutPage\(/.test(del))
}

/* ─── F3 ─────────────────────────────────────────────────────────── */
console.log("\nF3  verify: a list that could not be read is try again")
{
  const verify = readCode("app/api/domains/verify/route.ts")
  const at = verify.indexOf("await listCreatorDomains(admin, creatorId)")
  const near = verify.slice(at - 80, at + 400)
  check("the list read's error is a 503 before Domain not found", /error: listError \} = await listCreatorDomains/.test(near) && /if \(listError && listError !== "missing_table"\)[\s\S]{0,200}status: 503/.test(near), near)
}

/* ─── F4 ─────────────────────────────────────────────────────────── */
console.log("\nF4  no stored row, no draft")
{
  const route = readCode("app/api/website-builder/themes/[installId]/sections/route.ts")
  check("has_draft is only for a row that has a draft", /has_draft: !!data && data\.draft_sections !== null/.test(route) && !/has_draft: data\?\.draft_sections !== null/.test(route))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) {
  console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
