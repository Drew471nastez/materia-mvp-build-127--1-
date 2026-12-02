/**
 * ===========================================================================
 *  THE FIRST VISIT AFTER A PUBLISH (round 76)
 * ===========================================================================
 * The owner: "sometimes after I just hit publish and I click view website or
 * I go to it, it takes too much to load the website, around 10 seconds."
 *
 * Measured through the real publish route and the real live site route
 * (app/api/site-theme/site), supabase-js and every helper under them, over
 * the stand-in Supabase of tests/_r65-rest-world.ts (25 ms a round trip, one
 * 25 MB/s database link shared by every answer in flight) and Next's data
 * cache as Next 16 keeps it (scripts/speed18/shims/next-cache.ts, each
 * answer CACHE_RTT ms), on the real Materia clothing template stored by the
 * marketplace's own storeImportedTheme (about a thousand files, 29 MB).
 *
 * A publish, then the home page asked as the owner asks it by pressing View
 * website: a second after the answer, while the work after the answer runs
 * as Next runs it (every `after` at once, the editor's quiet window
 * included). Then a second visitor, and the release's own moment.
 *
 * Each scenario prints R76 <name>: <numbers>.
 */
process.env.CACHE_RTT = process.env.CACHE_RTT ?? "8"
process.env.NEXT_PUBLIC_MAIN_DOMAIN = "storelib.com"
process.env.SITE_SEAL_SECRET = process.env.SITE_SEAL_SECRET ?? "r76-seal-secret-for-tests-only-0123456789"

import { readFileSync } from "node:fs"
import { join } from "node:path"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 600)}` : ""}`) }
}
const report = (name: string, line: string) => out(`  R76 ${name}: ${line}`)
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
const quietConsole = () => {
  console.warn = () => {}
  console.error = () => {}
  console.info = () => {}
}
quietConsole()
const MB = (n: number) => `${(n / 1e6).toFixed(2)} MB`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const W = await import("./_r65-rest-world")
  const { world, net, seedStore, resetCounts, installFetch, holdRequest, table, CREATOR_ID, USER_ID } = W
  const nextCache = await import("../scripts/speed18/shims/next-cache")
  ;(globalThis as { __PUSH_TEST_NEXT_CACHE__?: unknown }).__PUSH_TEST_NEXT_CACHE__ = nextCache
  const afterTasks: Promise<unknown>[] = []
  /* Next runs every `after` once the answer has gone, all at once: so here, as each is scheduled. */
  let afterStarted = false
  const queued: (() => unknown)[] = []
  ;(globalThis as Record<string, unknown>).__PUSH_TEST_AFTER__ = (task: () => unknown) => {
    if (afterStarted) afterTasks.push(Promise.resolve().then(task).catch(() => {}))
    else queued.push(task)
  }
  const startAfter = () => {
    afterStarted = true
    for (const t of queued.splice(0)) afterTasks.push(Promise.resolve().then(t).catch(() => {}))
  }

  const { composeTemplateFiles } = await import("@/lib/themes/template-packages")
  const { convertTemplateFiles } = await import("@/lib/themes/template-install")
  const { storeImportedTheme } = await import("@/lib/themes/imported-theme-store")
  const { createAdminClient } = await import("@/lib/supabase/admin")
  const { forgetSigningKeys } = await import("@/lib/auth/verify-token")
  const { POST: publishPost } = await import("@/app/api/website-builder/themes/[installId]/publish/route")
  const site = await import("@/app/api/site-theme/site/[username]/[[...path]]/route")
  const { sealSite } = await import("@/lib/storelib-theme/compat/site-seal")
  const { strangerMarker } = await import("@/lib/storelib-theme/compat/anonymous-cache")
  const { resetReleasesMissing } = await import("@/lib/website-builder/site-releases-server")
  const { forgetHeldBlobs } = await import("@/lib/website-builder/theme-file-refs")
  const { NextRequest } = await import("next/server")

  const HOST = "shop.storelib.com"
  let INSTALL = ""

  async function app(path: string, init?: RequestInit): Promise<Response> {
    holdRequest()
    const req = new Request(`https://storelib.com${path}`, init)
    const id = path.split("/")[4]?.split("?")[0] ?? ""
    const params = { params: Promise.resolve({ installId: id }) }
    if (path.split("?")[0] === `/api/website-builder/themes/${id}/publish`) return (await publishPost(req, params)) as Response
    return new Response("{}", { status: 404 })
  }
  installFetch(app)
  /*
    THE PROXY AND THE SITE'S PUBLIC HOST: a request to https://shop.storelib.com
    (the warm after a Publish) is marked for the country its cookie chose,
    else the warm's own connection's, sealed and sent to the site route, as
    proxy.ts sends it. The stranger hold stands in for the CDN's copy.
  */
  const rest = globalThis.fetch
  const warmed: { path: string; country: string; at: number; ms: number; held: string | null }[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    if (href.startsWith(`https://${HOST}/`)) {
      const u = new URL(href)
      if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/cdn/")) return new Response("", { status: 200 })
      const chosen = /(?:^|;\s*)sl_country=\d+\.([A-Z]{2})/.exec(new Headers(init?.headers).get("cookie") ?? "")?.[1] ?? "DE"
      const at = performance.now()
      const r = await visitPage(u.pathname, chosen)
      warmed.push({ path: u.pathname, country: chosen, at, ms: r.ms, held: r.held })
      return new Response(r.body, { status: r.status, headers: { "content-type": "text/html", "x-storelib-held": r.held ?? "" } })
    }
    return rest(input, init)
  }) as typeof fetch

  /* A stranger's page as the proxy sends it to the site route: marked, sealed, opened as a document. */
  async function visitPage(path = "/", country = "US"): Promise<{ status: number; ms: number; timing: string; held: string | null; partial: string | null; body: string; log: NonNullable<typeof world.log> }> {
    const segs = [strangerMarker({ host: HOST, country, locale: null, market: null })!, ...path.split("/").filter(Boolean)]
    const headers: Record<string, string> = { host: HOST, "x-forwarded-host": HOST, accept: "text/html", "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "x-storelib-site-country": country }
    const seal = await sealSite("shop", HOST)
    if (seal) headers["x-storelib-theme-site"] = seal
    const mine: NonNullable<typeof world.log> = []
    const t0 = performance.now()
    world.log = world.log ?? []
    const start = world.log.length
    const res = (await site.GET(new NextRequest(`https://${HOST}/api/site-theme/site/shop/${segs.join("/")}`, { headers }), { params: Promise.resolve({ username: "shop", path: segs }) })) as Response
    const body = await res.text()
    const ms = Math.round(performance.now() - t0)
    mine.push(...world.log.slice(start).map((l) => ({ ...l, at: l.at - t0, end: l.end - t0 })))
    return { status: res.status, ms, timing: res.headers.get("server-timing") ?? "", held: res.headers.get("x-storelib-held"), partial: res.headers.get("x-storelib-partial"), body, log: mine }
  }

  /* What a page's database time went on: each table, its asks and its share of the page's wall time. */
  const byTable = (log: NonNullable<typeof world.log>) => {
    const m = new Map<string, { n: number; bytes: number; first: number; last: number }>()
    for (const l of log) {
      const e = m.get(l.table) ?? { n: 0, bytes: 0, first: l.at, last: l.end }
      e.n++
      e.bytes += l.bytes
      e.first = Math.min(e.first, l.at)
      e.last = Math.max(e.last, l.end)
      m.set(l.table, e)
    }
    return [...m].sort((a, b) => b[1].last - b[1].first - (a[1].last - a[1].first)).slice(0, 6).map(([t, e]) => `${t} ${e.n}x ${MB(e.bytes)} ${Math.round(e.first)}-${Math.round(e.last)}ms`).join("; ")
  }

  /* publish_theme_install (SQL part 130) as the database runs it, with part 180's trigger: any live change lets go of the pointer and counts rev up once per transaction. */
  const installRpc = () =>
    world.rpc.set("publish_theme_install", (b) => {
      const id = String(b.p_install)
      let changed = false
      const st = table("store_theme_settings").find((r) => r.install_id === id)
      if (b.p_settings && st) {
        if (JSON.stringify(st.settings) !== JSON.stringify(b.p_settings)) changed = true
        st.settings = b.p_settings
        if (JSON.stringify(st.draft_settings) === JSON.stringify(b.p_settings_draft)) st.draft_settings = null
      }
      for (const p of (b.p_pages ?? []) as { id: string; sections: unknown; draft: unknown }[]) {
        const row = table("store_theme_pages").find((r) => r.id === p.id && r.install_id === id)
        if (!row) continue
        if (JSON.stringify(row.sections) !== JSON.stringify(p.sections)) changed = true
        row.sections = p.sections
        if (JSON.stringify(row.draft_sections) === JSON.stringify(p.draft)) row.draft_sections = null
      }
      const moved: { path: string; content: string }[] = []
      for (const f of table("store_theme_custom_files")) {
        if (f.install_id !== id || f.draft_content === null || f.draft_content === undefined) continue
        if (f.content !== f.draft_content) changed = true
        f.content = f.draft_content
        f.draft_content = null
        f.blob_sha256 = null
        f.updated_at = new Date().toISOString()
        moved.push({ path: String(f.path), content: String(f.content) })
      }
      for (const i of table("store_theme_installs")) if (i.creator_id === b.p_creator && i.status === "published" && i.id !== id) i.status = "unpublished"
      const inst = table("store_theme_installs").find((r) => r.id === id)!
      if (inst.status !== "published") changed = true
      inst.status = "published"
      inst.published_at = new Date().toISOString()
      if (changed) for (const p of table("site_live_releases")) if (p.install_id === id) Object.assign(p, { release_id: null, rev: Number(p.rev ?? 0) + 1, updated_at: new Date().toISOString() })
      /* Another transaction landing in the same moment (a test sets it). */
      duringPublish?.()
      duringPublish = null
      return { status: 200, body: { was_live: [], files: moved } }
    })

  let duringPublish: (() => void) | null = null
  /** What a release written from the live rows now would say (site-releases.ts buildManifest), references resolved. */
  const { buildManifest } = await import("@/lib/website-builder/site-releases")
  const canonical = (v: unknown): string => (v === null || typeof v !== "object" ? JSON.stringify(v ?? null) : Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : `{${Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`)
  const liveManifest = () => {
    const st = table("store_theme_settings").find((r) => r.install_id === INSTALL)
    const pages = table("store_theme_pages").filter((p) => p.install_id === INSTALL).map((p) => ({ page_key: String(p.page_key), sections: p.sections }))
    const blobs = new Map(table("theme_file_blobs").map((b) => [String(b.sha256), String(b.content)]))
    const fs: Record<string, string> = {}
    for (const f of table("store_theme_custom_files")) {
      if (f.install_id !== INSTALL) continue
      const text = (f.content === "" || f.content == null) && typeof f.blob_sha256 === "string" ? blobs.get(f.blob_sha256) : f.content
      if (typeof text === "string" && text !== "") fs[String(f.path)] = text
    }
    return buildManifest({ settings: st?.settings ?? null, pages, files: fs }).manifest
  }
  const pointedManifest = () => {
    const p = table("site_live_releases").find((r) => r.install_id === INSTALL)
    return table("site_releases").find((r) => r.id === p?.release_id)?.manifest ?? null
  }

  /** A publish as the editor sends it. Its `after` work starts as the answer goes, as on Vercel; the promise of that work is handed back. */
  async function publish(): Promise<{ status: number; answerMs: number; after: Promise<number>; at: number }> {
    afterStarted = false
    afterTasks.length = 0
    holdRequest()
    const t0 = performance.now()
    /* Pressed by the owner from the same place they open the site from (the warm draws for their country first). */
    const r = await fetch(`/api/website-builder/themes/${INSTALL}/publish`, { method: "POST", headers: { "content-type": "application/json", "x-vercel-ip-country": "US" }, body: JSON.stringify({ action: "publish" }) })
    await r.text()
    const answerMs = Math.round(performance.now() - t0)
    const at = performance.now()
    startAfter()
    const after = (async () => {
      /* Tasks scheduled by tasks (none today) are waited for too. */
      let n = 0
      while (n !== afterTasks.length) {
        n = afterTasks.length
        await Promise.all(afterTasks)
      }
      return Math.round(performance.now() - at)
    })()
    return { status: r.status, answerMs, after, at }
  }

  /* When the website is pointed at the release this publish writes: watched on the pointer row. */
  const pointedAt = (since: number) =>
    new Promise<number | null>((resolve) => {
      const t = setInterval(() => {
        const p = table("site_live_releases").find((r) => r.install_id === INSTALL)
        if (p?.release_id) {
          clearInterval(t)
          resolve(Math.round(performance.now() - since))
        }
      }, 5)
      setTimeout(() => { clearInterval(t); resolve(null) }, 60_000)
    })

  forgetSigningKeys()
  seedStore()
  world.rpc.clear()
  installRpc()
  resetReleasesMissing()

  out("\n1. The owner's store: an imported Materia template, published once and visited")
  const converted = await convertTemplateFiles(composeTemplateFiles("materia/clothing"), "Clothing")
  holdRequest()
  net.rttMs = 0
  net.mbps = 1e6
  const stored = await storeImportedTheme(createAdminClient(), { userId: USER_ID, creatorId: CREATOR_ID }, converted!.theme, converted!.report, { name: "Clothing" })
  check("the template is stored", stored.ok === true, stored)
  if (!stored.ok) return
  INSTALL = stored.installId
  const files = () => table("store_theme_custom_files").filter((f) => f.install_id === INSTALL)
  report("template", `${files().length} files, ${MB(files().reduce((a, f) => a + String(f.content).length, 0))} of text, ${table("store_theme_pages").filter((p) => p.install_id === INSTALL).length} pages`)

  /* First publish, its work done, and the site visited: the state the owner is in before pressing Publish again. */
  ;(globalThis as { __PUSH_TEST_QUIET_MS__?: number }).__PUSH_TEST_QUIET_MS__ = 0
  const p0 = await publish()
  await p0.after
  check("the first publish goes live", p0.status === 200, p0.status)
  check("and is pointed at its release", !!table("site_live_releases").find((r) => r.install_id === INSTALL)?.release_id)
  const warm1 = await visitPage("/")
  const warm2 = await visitPage("/")
  check("the site answers", warm1.status === 200 && /<html/i.test(warm1.body), { status: warm1.status, partial: warm1.partial })

  net.rttMs = 25
  net.mbps = 25
  net.shared = true
  delete (globalThis as { __PUSH_TEST_QUIET_MS__?: number }).__PUSH_TEST_QUIET_MS__
  const steady = await visitPage("/")
  report("before publish", `a page already held: ${steady.ms} ms (${steady.held}); drawn on a warm server before: ${warm2.ms} ms`)

  /*
    2. Publish again with a change, and open the home page a second after the
    answer, as the owner does with View website.
  */
  type Run = { label: string; answerMs: number; afterMs: number; pointedMs: number | null; first: Awaited<ReturnType<typeof visitPage>>; second: Awaited<ReturnType<typeof visitPage>>; firstAt: number }
  const runs: Run[] = []
  async function scenario(label: string, opts: { clickAfterMs: number; freshServer: boolean; marker: string; carried?: boolean; before?: () => void; during?: () => void }): Promise<Run> {
    out(`\n${label}`)
    const home = table("store_theme_pages").find((p) => p.install_id === INSTALL && p.page_key === "home")!
    const sections = [...(home.sections as Record<string, unknown>[])]
    /* A visible change: the home page's product grid and newsletter headed with a word only this publish has. */
    home.draft_sections = sections.map((s) => (s.type === "products-grid" || s.type === "newsletter" ? { ...s, settings: { ...(s.settings as Record<string, unknown> | undefined), heading: opts.marker } } : s))
    if (opts.freshServer) forgetHeldBlobs()
    opts.before?.()
    duringPublish = opts.during ?? null
    const releasesBefore = table("site_releases").length
    warmed.length = 0
    const pub = await publish()
    check(`${label}: it publishes`, pub.status === 200, pub.status)
    const pointed = pointedAt(pub.at)
    const wait = opts.clickAfterMs - (performance.now() - pub.at)
    if (wait > 0) await sleep(wait)
    const firstAt = Math.round(performance.now() - pub.at)
    const first = await visitPage("/")
    const second = await visitPage("/")
    const afterMs = await pub.after
    const pointedMs = await pointed
    const run = { label, answerMs: pub.answerMs, afterMs, pointedMs, first, second, firstAt }
    runs.push(run)
    report(label, `publish answer ${pub.answerMs} ms | after-publish work ${afterMs} ms, release pointed at +${pointedMs} ms | first home at +${firstAt} ms: ${first.status} in ${first.ms} ms (${first.timing}) partial=${first.partial ?? "-"} | second ${second.ms} ms (${second.held})`)
    report(`${label}, first home's database`, byTable(first.log))
    report(`${label}, warm`, warmed.filter((w) => w.path === "/").map((w) => `${w.country} / +${Math.round(w.at - pub.at)} ms, ${w.ms} ms (${w.held})`).join("; ") || "none")
    check(`${label}: the first visitor gets the new home page`, first.status === 200 && first.body.includes(opts.marker), { status: first.status, partial: first.partial })
    check(`${label}: never a page drawn without a part`, first.partial === null, first.partial)
    const carried = pointedMs !== null && pointedMs < 50
    check(`${label}: ${opts.carried === false ? "not carried (the full release after the answer, as before)" : "the release is carried and pointed at before the answer"}`, carried === (opts.carried !== false), { pointedMs })
    check(`${label}: the release the website is drawn from is exactly its live rows`, canonical(pointedManifest()) === canonical(liveManifest()))
    report(`${label}, releases written`, String(table("site_releases").length - releasesBefore))
    return run
  }

  await scenario("2. Publish, View website a second later (the same server)", { clickAfterMs: 1000, freshServer: false, marker: "R76-ONE" })
  await scenario("3. Publish, View website a second later (a server that never drew it)", { clickAfterMs: 1000, freshServer: true, marker: "R76-TWO" })
  await scenario("4. Publish, the site opened at once", { clickAfterMs: 0, freshServer: false, marker: "R76-THREE" })
  /* A busy database, as production's logs show it on a slow day ("theme files: no answer in 2499ms"): a quarter of the speed. */
  net.mbps = 6
  await scenario("5. Publish, View website a second later, the database at 6 MB/s", { clickAfterMs: 1000, freshServer: true, marker: "R76-FOUR" })
  net.mbps = 25

  /* A section file's code published with the page: its new text kept as a blob, the rest carried. */
  const section = files().find((f) => /^shopify\/assets\/[a-z-]*section[a-z-]*\.css$/.test(String(f.path)) && typeof f.content === "string" && f.content.length > 2000)
  check("6: the template has a section stylesheet", !!section)
  const blobsBefore = table("theme_file_blobs").length
  await scenario("6. Publish with a section file's code changed", { clickAfterMs: 1000, freshServer: false, marker: "R76-FIVE", before: () => { if (section) section.draft_content = `${section.content}\n/* r76 */` } })
  check("6: the section file's new text is kept, once", table("theme_file_blobs").length === blobsBefore + 1, table("theme_file_blobs").length - blobsBefore)

  /* A live file deleted in the code editor before the Publish: part 180's trigger let go of the pointer, so nothing is carried. */
  const doomed = files().find((f) => f.path === "shopify/assets/print.css")
  check("7: the template has the file", !!doomed)
  await scenario("7. A live file deleted before the Publish", {
    clickAfterMs: 1000, freshServer: false, marker: "R76-SIX", carried: false,
    before: () => {
      W.world.tables.set("store_theme_custom_files", table("store_theme_custom_files").filter((f) => f !== doomed))
      for (const p of table("site_live_releases")) if (p.install_id === INSTALL) Object.assign(p, { release_id: null, rev: Number(p.rev) + 1 })
    },
  })
  check("7: the deleted file is not in the release", !(pointedManifest() as { files: { path: string }[] } | null)?.files.some((f) => f.path === doomed?.path))

  /* Another change lands while the Publish runs: counted twice, so nothing is carried, and the release after the answer holds both. */
  const other = files().find((f) => /^shopify\/assets\/footer[a-z-]*\.css$/.test(String(f.path)) && typeof f.content === "string" && f.content.length > 500)
  check("8: the template has a footer stylesheet", !!other)
  await scenario("8. Another change lands during the Publish", {
    clickAfterMs: 1000, freshServer: false, marker: "R76-SEVEN", carried: false,
    during: () => {
      if (other) Object.assign(other, { content: `${other.content}\n/* elsewhere */`, blob_sha256: null })
      for (const p of table("site_live_releases")) if (p.install_id === INSTALL) Object.assign(p, { release_id: null, rev: Number(p.rev) + 1 })
    },
  })
  check("8: the other change is in the release", (pointedManifest() as { files: { path: string; sha256: string }[] } | null)?.files.find((f) => f.path === other?.path)?.sha256 === (liveManifest().files.find((f) => f.path === other?.path)?.sha256 ?? "none"))

  /*
    A NEW PAGE SAVED AS A DRAFT IN THE EDITOR before the Publish (the sections
    route inserts it with live sections [] and the draft beside them). Part
    180's trigger counts any page INSERT, so today it lets go of the pointer:
    the website is drawn from its rows from that save on, and the Publish
    cannot carry. With the trigger skipping an empty page (the SQL in the
    round 76 report), the pointer stays and the Publish carries, page and all.
  */
  const newPage = (key: string) => {
    const home = table("store_theme_pages").find((p) => p.install_id === INSTALL && p.page_key === "home")!
    const one = (home.sections as Record<string, unknown>[]).filter((x) => x.type === "newsletter")
    table("store_theme_pages").push({ id: crypto.randomUUID(), install_id: INSTALL, page_key: key, sections: [], draft_sections: one, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
  }
  await scenario("9. A new page saved as a draft before the Publish (part 180's trigger as it is)", {
    clickAfterMs: 1000, freshServer: false, marker: "R76-EIGHT", carried: false,
    before: () => {
      newPage("r76-draft-a")
      for (const p of table("site_live_releases")) if (p.install_id === INSTALL) Object.assign(p, { release_id: null, rev: Number(p.rev) + 1 })
    },
  })
  await scenario("10. The same, with the trigger skipping an empty page (proposed SQL)", { clickAfterMs: 1000, freshServer: false, marker: "R76-NINE", before: () => newPage("r76-draft-b") })
  check("10: the new page is in the carried release", (pointedManifest() as { pages: { page_key: string; sections: unknown[] }[] } | null)?.pages.find((p) => p.page_key === "r76-draft-b")?.sections.length === 1)

  out("\nSummary")
  for (const r of runs) report("row", `${r.label} | answer ${r.answerMs} | after ${r.afterMs} | pointed +${r.pointedMs} | first ${r.first.ms} | second ${r.second.ms}`)
  void code
  void resetCounts
}

main()
  .catch((e) => {
    failed++
    failures.push(`threw: ${e instanceof Error ? e.stack : String(e)}`)
  })
  .finally(() => {
    out(`\n${passed} passed, ${failed} failed`)
    if (failed) {
      for (const f of failures) out(`  - ${f}`)
      process.exit(1)
    }
    process.exit(0)
  })
