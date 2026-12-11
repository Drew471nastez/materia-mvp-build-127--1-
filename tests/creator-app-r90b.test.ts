/**
 * ===========================================================================
 *  ROUND 90, THE CREATOR APP, FOLLOW UPS: PINNED
 * ===========================================================================
 *   R90-5  Contacts' Paid orders counted each line of a basket as an order
 *          (lib/contacts/identity personOf), where Customers, Analytics and
 *          Orders count one per payment.
 *   R90-6  Emails' overview read its unsubscribes in one request, which
 *          PostgREST stops at 1,000 rows, and asked for both the recipients
 *          and the unsubscribes with every campaign's id in one address,
 *          which a store with a few hundred campaigns made too long.
 *   R90-7  Memberships joined a monthly and a yearly price with an English
 *          " or " and wrote its member counts unformatted (12000); the
 *          website library wrote "21h ago" in English in every language.
 */
import { readFileSync } from "node:fs"
import { readCode } from "./_source"
import { personOf, type SourceRecord } from "@/lib/contacts/identity"
import * as statsServer from "@/lib/email-campaigns/stats-server"
import * as relative from "@/lib/website-builder/relative-time"
import { setCatalog } from "@/lib/i18n/text"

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

async function main() {
  /* ─── R90-5 ───────────────────────────────────────────────────────── */
  console.log("\nR90-5  Contacts counts one paid order per payment")
  {
    const order = (id: string, payment: string | null, paid = true): SourceRecord => ({ kind: "order", id, userId: null, email: "ana@x.com", name: "Ana", at: "2026-11-01T10:00:00Z", paid, payment } as SourceRecord)
    const rows = [order("o1", "s:cs_1"), order("o2", "s:cs_1"), order("o3", "s:cs_1"), order("o4", null), order("o5", "s:cs_2")]
    const p = personOf("e:ana@x.com", rows, new Map())
    check("a basket of three, a single order and another payment: 3 orders", p.orders === 3, p.orders)
    const people = readCode("lib/contacts/people-server.ts")
    check("the orders read carries the payment it belongs to", /stripe_session_id/.test(people) && /payment:/.test(people))
  }

  /* ─── R90-6 ───────────────────────────────────────────────────────── */
  console.log("\nR90-6  Emails' overview reads every unsubscribe, in short requests")
  {
    const campaigns = Array.from({ length: 250 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`)
    const events = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1, campaign_id: campaigns[i % campaigns.length] }))
    const recipients = Array.from({ length: 1800 }, (_, i) => ({ id: i + 1, campaign_id: campaigns[i % 7], opened_at: i % 2 ? "2026-11-01" : null, clicked_at: i % 3 ? null : "2026-11-01", status: "sent" }))
    let widest = 0
    const db = {
      from(table: string) {
        const source: Record<string, unknown>[] = table === "email_events" ? events : recipients
        const f: { ids?: string[]; from: number; to: number; filters: [string, unknown][] } = { from: 0, to: 999, filters: [] }
        const q: Record<string, unknown> = {}
        q.select = () => q
        q.eq = (k: string, v: unknown) => (f.filters.push([k, v]), q)
        q.in = (k: string, v: unknown[]) => {
          if (k === "campaign_id") {
            f.ids = v as string[]
            widest = Math.max(widest, v.length)
          }
          return q
        }
        q.order = () => q
        q.gt = () => q
        q.limit = (n: number) => ((f.to = f.from + n - 1), q)
        q.range = (a: number, b: number) => ((f.from = a), (f.to = b), q)
        q.then = (ok: (v: unknown) => unknown) => {
          const rows = source.filter((r) => (!f.ids || f.ids.includes(String(r.campaign_id))))
          return Promise.resolve({ data: rows.slice(f.from, Math.min(f.to + 1, f.from + 1000)), error: null }).then(ok)
        }
        return q
      },
    }
    const api = statsServer as { unsubscribesByCampaign?: (db: unknown, ids: string[]) => Promise<Record<string, number>>; recipientStatsByCampaign?: (db: unknown, ids: string[], statuses: string[]) => Promise<Record<string, { sent: number; opened: number; clicked: number }>> }
    const unsubs = api.unsubscribesByCampaign ? await api.unsubscribesByCampaign(db, campaigns) : {}
    const total = Object.values(unsubs).reduce((a, b) => a + b, 0)
    check("all 2,500 unsubscribes counted, not the first 1,000", total === 2500, total)
    check("each campaign its own", unsubs[campaigns[0]] === 10 && unsubs[campaigns[249]] === 10, [unsubs[campaigns[0]], unsubs[campaigns[249]]])
    const stats = api.recipientStatsByCampaign ? await api.recipientStatsByCampaign(db, campaigns, ["sent"]) : {}
    const sent = Object.values(stats).reduce((a, s) => a + s.sent, 0)
    check("every recipient row counted", sent === 1800, sent)
    check("no request names more than 100 campaigns", widest > 0 && widest <= 100, widest)
    const route = readCode("app/api/email/stats/route.ts")
    check("the route reads through them", /unsubscribesByCampaign\(/.test(route) && /recipientStatsByCampaign\(/.test(route) && !/\.in\("campaign_id", campaignIds\)/.test(route))
  }

  /* ─── R90-7 ───────────────────────────────────────────────────────── */
  console.log("\nR90-7  memberships and the website library in the dashboard's language")
  {
    const list = readCode("components/memberships/creator-list.tsx")
    /* Read as written: readCode takes tt() away. */
    const listRaw = readFileSync("components/memberships/creator-list.tsx", "utf8")
    check("the two prices are joined by the language's own or", /join\(tt\(" or "\)\)/.test(listRaw) && !/join\(" or "\)/.test(listRaw))
    check("member counts are written as numbers in the language", !/\{r\.stats\.members\}/.test(list))
    const screen = readCode("components/memberships/creator-screen.tsx")
    check("and on a membership's own page", !/String\(screen\.stats\.(members|trialing|pastDue)\)/.test(screen))

    const de = readFileSync("lib/i18n/catalog/de.ts", "utf8")
    const words = JSON.parse(de.slice(de.indexOf("{"), de.lastIndexOf("}") + 1)) as Record<string, string>
    const short = (relative as { shortRelativeTime?: (iso: string, now?: number) => string | null }).shortRelativeTime
    const now = Date.parse("2026-12-11T12:00:00Z")
    setCatalog("de", words)
    const h = short ? short("2026-12-10T15:00:00Z", now) : null
    const mo = short ? short("2026-08-11T12:00:00Z", now) : null
    setCatalog("en", {})
    check("21 hours, in German", h === "vor 21 Std.", h)
    check("months, in German too", typeof mo === "string" && !/mo ago/.test(mo), mo)
    check("in English as before", short?.("2026-12-10T15:00:00Z", now) === "21h ago" && short?.("2026-12-11T11:59:50Z", now) === "just now")
    const client = readCode("app/(storelib)/app/website-builder/website-builder-client.tsx")
    check("the library uses it", /shortRelativeTime\(/.test(client))
    for (const code of ["de", "es", "fr", "it", "pl", "pt-BR"]) {
      const src = readFileSync(`lib/i18n/catalog/${code}.ts`, "utf8")
      check(`${code} has every short time`, ["{mins}m ago", "{hours}h ago", "{days}d ago", "{months}mo ago", "just now"].every((k) => src.includes(`\n "${k}": `)))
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
