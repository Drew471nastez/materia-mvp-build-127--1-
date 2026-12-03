/**
 * ===========================================================================
 *  ROUND 81: TWO TABS ON ONE PAGE NO LONGER WRITE OVER EACH OTHER
 * ===========================================================================
 * The website builder's draft saves were last write wins: two tabs, or a
 * phone and a laptop, on the same page each saved their whole copy, and the
 * second silently threw the first one's work away.
 *
 * Driven through the real route handlers (PUT/GET .../sections, PUT
 * .../settings, PUT .../sections/sync-global) with supabase-js over a
 * stand-in PostgREST that keeps updated_at the way the stp_updated_at and
 * sts_updated_at triggers do and honours `updated_at=eq.` on a PATCH. Then
 * the editor's side (lib/website-builder/draft-versions-client.ts), the
 * publish check (staleDraft), and the editor's wiring, read from its source.
 *
 * Against the code before this round, section 1 fails: base_version is
 * stripped by the schema, both saves answer 200, and the second wins.
 */
import { createHmac } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { GET as sectionsGet, PUT as sectionsPut } from "@/app/api/website-builder/themes/[installId]/sections/route"
import { PUT as settingsPut } from "@/app/api/website-builder/themes/[installId]/settings/route"
import { PUT as syncPut } from "@/app/api/website-builder/themes/[installId]/sections/sync-global/route"
import * as versionLib from "@/lib/website-builder/draft-version"
import * as clientLib from "@/lib/website-builder/draft-versions-client"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}
console.warn = () => {}
console.error = () => {}
console.info = () => {}

/* ── The stand-in Supabase ─────────────────────────────────────────────── */
const URL_ = "https://abcd.supabase.co"
const SECRET = "test-secret-only-for-this-suite-0123456789abcdef"
process.env.NEXT_PUBLIC_SUPABASE_URL = URL_
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon"
process.env.SUPABASE_SERVICE_ROLE_KEY = "service"
process.env.SUPABASE_JWT_SECRET = SECRET
const nowS = () => Math.floor(Date.now() / 1000)
const b64url = (s: string) => Buffer.from(s).toString("base64url")
const hs256 = (p: Record<string, unknown>) => {
  const h = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const b = b64url(JSON.stringify(p))
  return `${h}.${b}.${createHmac("sha256", SECRET).update(`${h}.${b}`).digest("base64url")}`
}
const person = { id: "u1", aud: "authenticated", role: "authenticated", email: "a@example.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" }
const token = hs256({ sub: "u1", aud: "authenticated", role: "authenticated", iss: `${URL_}/auth/v1`, exp: nowS() + 3600, iat: nowS(), email: "a@example.test", session_id: "s1" })
const COOKIE = "sb-abcd-auth-token"
const cookie = "base64-" + Buffer.from(JSON.stringify({ access_token: token, refresh_token: "rt", token_type: "bearer", expires_in: 3600, expires_at: nowS() + 3600, user: person })).toString("base64url")
const INSTALL = "11111111-1111-4111-8111-111111111111"

type Page = { id: string; install_id: string; page_key: string; sections: unknown[]; draft_sections: unknown[] | null; updated_at: string }
type Settings = { id: string; install_id: string; settings: Record<string, unknown>; draft_settings: Record<string, unknown> | null; updated_at: string }
let tick = 0
/* The trigger's now(): a new timestamp for every write. */
const stamp = () => new Date(Date.UTC(2026, 11, 3, 10, 0, 0) + ++tick).toISOString()
const world = {
  /** Whose store the website belongs to. */
  owner: "c1",
  /** How long a PATCH takes, so two saves can both read before either writes. */
  patchMs: 15,
  pages: [] as Page[],
  settings: [] as Settings[],
  patches: 0,
}
const hero = (title: string) => ({ id: "hero-1", type: "rich_text", name: "Hero", settings: { heading: title } })
const header = (text: string) => ({ id: "header-1", type: "header", name: "Header", group: "header", settings: { logo_text: text } })
function resetWorld() {
  world.owner = "c1"
  world.patchMs = 15
  world.patches = 0
  world.pages = [
    { id: "p0", install_id: INSTALL, page_key: "home", sections: [], draft_sections: [header("Shop"), hero("Hello")], updated_at: stamp() },
    { id: "p1", install_id: INSTALL, page_key: "about", sections: [], draft_sections: [header("Shop"), hero("About us")], updated_at: stamp() },
  ]
  world.settings = [{ id: "s1", install_id: INSTALL, settings: {}, draft_settings: { color: "blue" }, updated_at: stamp() }]
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
const later = <T>(ms: number, f: () => T) => new Promise<T>((res, rej) => setTimeout(() => { try { res(f()) } catch (e) { rej(e) } }, ms))
function eqParam(url: URL, col: string): string | null {
  const v = url.searchParams.get(col)
  return v && v.startsWith("eq.") ? v.slice(3) : null
}

function restAnswer(url: URL, method: string, accept: string, body: unknown): Response {
  const table = url.pathname.slice("/rest/v1/".length)
  const one = accept.includes("vnd.pgrst.object")
  const rows = (list: unknown[]) => (one ? (list.length ? json(200, list[0]) : json(406, { code: "PGRST116", message: "no rows" })) : json(200, list))
  if (table === "rate_limit_hits") {
    if (method === "HEAD" || method === "GET") return new Response(method === "HEAD" ? null : "[]", { status: 200, headers: { "content-range": "*/0", "content-type": "application/json" } })
    return json(201, [])
  }
  if (table === "creators") return rows([{ id: "c1", user_id: "u1", slug: "shop", display_name: "Shop" }])
  if (table === "profiles") return rows([{ id: "u1", username: "shop" }])
  if (table === "store_theme_installs") {
    const by = eqParam(url, "creator_id")
    if (by && by !== world.owner) return rows([])
    return rows([{ id: INSTALL, creator_id: world.owner, name: "Shop", theme_id: "t1", status: "draft" }])
  }
  if (table === "store_theme_pages") {
    const key = eqParam(url, "page_key")
    const notKey = url.searchParams.get("page_key")?.startsWith("neq.") ? url.searchParams.get("page_key")!.slice(4) : null
    const id = eqParam(url, "id")
    const at = eqParam(url, "updated_at")
    const hit = () => world.pages.filter((p) => (!key || p.page_key === key) && (!notKey || p.page_key !== notKey) && (!id || p.id === id) && (!at || p.updated_at === at))
    if (method === "GET") return rows(hit().map((p) => structuredClone(p)))
    if (method === "POST") {
      const r = body as Page
      if (world.pages.some((p) => p.page_key === r.page_key)) return json(409, { code: "23505", message: "duplicate key value violates unique constraint" })
      const made = { ...r, id: `n${world.pages.length}`, updated_at: stamp() }
      world.pages.push(made)
      return one ? json(201, made) : json(201, [made])
    }
    if (method === "PATCH") {
      world.patches++
      const list = hit()
      for (const p of list) Object.assign(p, body as object, { updated_at: stamp() })
      return rows(list.map((p) => structuredClone(p)))
    }
  }
  if (table === "store_theme_settings") {
    const at = eqParam(url, "updated_at")
    const hit = () => world.settings.filter((s) => !at || s.updated_at === at)
    if (method === "GET") return rows(hit().map((s) => structuredClone(s)))
    if (method === "POST") {
      if (world.settings.length) return json(409, { code: "23505", message: "duplicate key value violates unique constraint" })
      const made = { id: "s-new", ...(body as object), updated_at: stamp() } as Settings
      world.settings.push(made)
      return one ? json(201, made) : json(201, [made])
    }
    if (method === "PATCH") {
      world.patches++
      const list = hit()
      for (const s of list) Object.assign(s, body as object, { updated_at: stamp() })
      return rows(list.map((s) => structuredClone(s)))
    }
  }
  return method === "GET" || method === "HEAD" ? rows([]) : json(201, [])
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : null
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  const url = new URL(href)
  const method = (init?.method ?? req?.method ?? "GET").toUpperCase()
  if (url.pathname.endsWith("/jwks.json")) return json(200, { keys: [] })
  if (url.pathname === "/auth/v1/user") return later(5, () => json(200, person))
  if (url.pathname.startsWith("/rest/v1/")) {
    const accept = new Headers(init?.headers ?? req?.headers).get("accept") ?? ""
    const raw = init?.body ?? null
    const body = typeof raw === "string" && raw ? JSON.parse(raw) : null
    /* The answer is decided when the request lands, as the database decides it. */
    return later(method === "PATCH" ? world.patchMs : 5, () => restAnswer(url, method, accept, body))
  }
  return json(404, {})
}) as typeof fetch

function holdRequest() {
  const jar = new Map([[COOKIE, cookie]])
  const store = {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n) } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
  }
  const headers = new Headers({ host: "storelib.com" })
  ;(globalThis as Record<string, unknown>).__PUSH_TEST_NEXT_HEADERS__ = { cookies: () => store, headers: () => headers }
}
const params = { params: Promise.resolve({ installId: INSTALL }) }
const base = `https://storelib.com/api/website-builder/themes/${INSTALL}`
const put = (fn: (r: Request, p: typeof params) => Promise<Response>, path: string, body: unknown) => {
  holdRequest()
  return fn(new Request(`${base}${path}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), params) as Promise<Response>
}
const savePage = (body: unknown) => put(sectionsPut as never, "/sections", body)
const saveSettings = (body: unknown) => put(settingsPut as never, "/settings", body)
async function readPage(key: string): Promise<{ version?: string; sections?: { settings?: { heading?: string } }[] }> {
  holdRequest()
  const r = (await sectionsGet(new Request(`${base}/sections?page=${key}`), params)) as Response
  return r.json()
}
const homeDraft = () => world.pages.find((p) => p.page_key === "home")!.draft_sections as { id: string; settings: { heading?: string; logo_text?: string } }[]
const heading = () => homeDraft().find((s) => s.id === "hero-1")?.settings.heading

async function main() {
  /* ────────────────────────────────────────────────────────────────────── */
  out("\n1. Two tabs save the same page, made from the same version, at the same moment")
  resetWorld()
  {
    const loaded = await readPage("home")
    check("a page read carries its version", typeof loaded.version === "string" && loaded.version.startsWith("v1:"), loaded.version)
    world.patchMs = 120
    const [a, b] = await Promise.all([
      savePage({ page_key: "home", sections: [header("Shop"), hero("Laptop's words")], mode: "draft", base_version: loaded.version }),
      savePage({ page_key: "home", sections: [header("Shop"), hero("Phone's words")], mode: "draft", base_version: loaded.version }),
    ])
    const statuses = [a.status, b.status].sort()
    check("one save lands, the other is answered 409", statuses[0] === 200 && statuses[1] === 409, [a.status, b.status])
    const lost = a.status === 409 ? a : b
    const won = a.status === 409 ? "Phone's words" : "Laptop's words"
    const body = (await lost.json()) as { conflict?: string; version?: string; sections?: { id: string; settings: { heading?: string } }[] }
    check("  the 409 carries the draft that is there and its version", body.conflict === "page" && body.sections?.find((s) => s.id === "hero-1")?.settings.heading === won && typeof body.version === "string", body)
    check("  the stored draft is the one that landed, whole", heading() === won, heading())
  }

  out("\n2. One after another: the second tab's save is refused; Keep mine saves over the newer version")
  resetWorld()
  {
    const loaded = await readPage("home")
    const first = await savePage({ page_key: "home", sections: [header("Shop"), hero("Laptop")], mode: "draft", base_version: loaded.version })
    const firstBody = (await first.json()) as { version?: string }
    check("the first save lands and answers its new version", first.status === 200 && typeof firstBody.version === "string" && firstBody.version !== loaded.version, [first.status, firstBody.version])
    const second = await savePage({ page_key: "home", sections: [header("Shop"), hero("Phone")], mode: "draft", base_version: loaded.version })
    const secondBody = (await second.json()) as { version?: string }
    check("the second, made from the old version, is answered 409", second.status === 409, second.status)
    check("  and nothing of it was written", heading() === "Laptop", heading())
    check("  its version is the first save's", secondBody.version === firstBody.version, [secondBody.version, firstBody.version])
    const keep = await savePage({ page_key: "home", sections: [header("Shop"), hero("Phone")], mode: "draft", base_version: secondBody.version })
    check("Keep mine (made from the version the 409 gave) lands", keep.status === 200 && heading() === "Phone", [keep.status, heading()])
  }

  out("\n3. The same save sent again after its answer was lost is saved, not a conflict")
  resetWorld()
  {
    const loaded = await readPage("home")
    const body = { page_key: "home", sections: [header("Shop"), hero("Once")], mode: "draft", base_version: loaded.version }
    const a = await savePage(body)
    const b = await savePage(body)
    check("both answer 200", a.status === 200 && b.status === 200, [a.status, b.status])
  }

  out("\n4. A save that sends no version is written as before")
  resetWorld()
  {
    await savePage({ page_key: "home", sections: [header("Shop"), hero("Tab A")], mode: "draft" })
    const b = await savePage({ page_key: "home", sections: [header("Shop"), hero("Tab B")], mode: "draft" })
    check("no base_version: last write wins, as an older editor expects", b.status === 200 && heading() === "Tab B", [b.status, heading()])
  }

  out("\n5. A page made by another tab first")
  resetWorld()
  {
    const made = await savePage({ page_key: "size-guide", sections: [hero("Theirs")], mode: "draft" })
    check("(the other tab makes it)", made.status === 200, made.status)
    const mine = await savePage({ page_key: "size-guide", sections: [hero("Mine")], mode: "draft", base_version: versionLib.NO_ROW })
    check("a save made from \"no page yet\" is answered 409, not written over theirs", mine.status === 409 && (world.pages.find((p) => p.page_key === "size-guide")!.draft_sections as { settings: { heading: string } }[])[0].settings.heading === "Theirs", mine.status)
  }

  out("\n6. The theme settings, two saves from the same version at once")
  resetWorld()
  {
    const v = versionLib.settingsVersion(world.settings[0])
    world.patchMs = 120
    const [a, b] = await Promise.all([
      saveSettings({ draft_settings: { color: "red" }, base_version: v }),
      saveSettings({ draft_settings: { color: "green" }, base_version: v }),
    ])
    const statuses = [a.status, b.status].sort()
    check("one lands, the other is answered 409", statuses[0] === 200 && statuses[1] === 409, [a.status, b.status])
    const lost = (await (a.status === 409 ? a : b).json()) as { conflict?: string; settings?: { color?: string } }
    check("  with the settings that are there", lost.conflict === "settings" && lost.settings?.color === world.settings[0].draft_settings?.color, lost)
  }

  out("\n7. The ownership check is unchanged")
  resetWorld()
  {
    world.owner = "c2"
    const loaded = versionLib.pageVersion(world.pages[0])
    const r = await savePage({ page_key: "home", sections: [hero("Not yours")], mode: "draft", base_version: loaded })
    const s = await saveSettings({ draft_settings: { color: "black" }, base_version: versionLib.settingsVersion(world.settings[0]) })
    check("another store's website: 404 on a page save, with or without a version", r.status === 404, r.status)
    check("  and on a settings save", s.status === 404, s.status)
    check("  nothing written", world.patches === 0 && heading() === "Hello", [world.patches, heading()])
  }

  out("\n8. The header and footer copied to other pages")
  resetWorld()
  {
    /* Once, so the page wears the header exactly as the route cleans and labels it. */
    await put(syncPut as never, "/sections/sync-global", { header: null, footer: null, header_group: [header("Shop")], footer_group: null, overlay_group: null, current_page: "home", mode: "draft" })
    world.patches = 0
    const aboutBefore = versionLib.pageVersion(world.pages[1])
    const same = await put(syncPut as never, "/sections/sync-global", { header: null, footer: null, header_group: [header("Shop")], footer_group: null, overlay_group: null, current_page: "home", mode: "draft" })
    const sameBody = (await same.json()) as { versions?: unknown[] }
    check("a page that already wears this header is not written (its version does not move)", same.status === 200 && world.patches === 0 && versionLib.pageVersion(world.pages[1]) === aboutBefore, [same.status, world.patches])
    check("  and none is reported", Array.isArray(sameBody.versions) && sameBody.versions.length === 0, sameBody)
    const changed = await put(syncPut as never, "/sections/sync-global", { header: null, footer: null, header_group: [header("New name")], footer_group: null, overlay_group: null, current_page: "home", mode: "draft" })
    const changedBody = (await changed.json()) as { versions?: { page_key: string; from: string; to: string }[] }
    const about = world.pages[1].draft_sections as { id: string; settings: { heading?: string; logo_text?: string } }[]
    check("a new header reaches the page, its own sections kept", about.find((s) => s.id === "header-1")?.settings.logo_text === "New name" && about.find((s) => s.id === "hero-1")?.settings.heading === "About us")
    check("  answered with the page's version before and after", changedBody.versions?.[0]?.page_key === "about" && changedBody.versions[0].from === aboutBefore && changedBody.versions[0].to === versionLib.pageVersion(world.pages[1]), changedBody)
  }

  out("\n9. Publish publishes what the creator sees")
  resetWorld()
  {
    const pages = world.pages
    const held = { settings: versionLib.settingsVersion(world.settings[0]), pages: { home: versionLib.pageVersion(pages[0]) } }
    check("the versions the editor holds: nothing stale", versionLib.staleDraft(held, world.settings[0], pages) === null)
    check("a page another tab saved since: that page", versionLib.staleDraft({ pages: { home: "v1:older" } }, world.settings[0], pages) === "home")
    check("settings another tab saved since: the settings", versionLib.staleDraft({ settings: "v1:older" }, world.settings[0], pages) === "settings")
    check("no expect (an older editor): nothing checked", versionLib.staleDraft(undefined, world.settings[0], pages) === null)
    const published = { ...pages[0], sections: pages[0].draft_sections as unknown[], draft_sections: null }
    check("a publish (draft moved to live) does not change a page's version", versionLib.pageVersion(published) === versionLib.pageVersion(pages[0]))
    const route = readFileSync(join(process.cwd(), "app/api/website-builder/themes/[installId]/publish/route.ts"), "utf8")
    const at = route.indexOf("staleDraft(body?.expect")
    check("the publish route checks before it promotes anything, answering 409", at > 0 && at < route.indexOf("publishWithOneRetry(") && /status: 409/.test(route.slice(at, at + 800)))
  }

  out("\n10. The editor's side")
  {
    const v = clientLib.newDraftVersions()
    v.pages.set("home", "v1:a")
    v.pages.set("about", "v1:b")
    v.settings = "v1:s"
    check("a peer tab's own message is ignored", clientLib.peerAction({ kind: "saved", tab: "me", page: "home", version: "v1:z" }, "me", v, "home", false).act === "ignore")
    check("the same version: nothing to do", clientLib.peerAction({ kind: "saved", tab: "t2", page: "home", version: "v1:a" }, "me", v, "home", true).act === "ignore")
    check("the page on screen saved elsewhere, nothing unsaved here: read it again", clientLib.peerAction({ kind: "saved", tab: "t2", page: "home", version: "v1:z" }, "me", v, "home", false).act === "reload")
    const c = clientLib.peerAction({ kind: "saved", tab: "t2", page: "home", version: "v1:z" }, "me", v, "home", true)
    check("  under an unsaved edit: the conflict line now", c.act === "conflict" && c.conflict.target === "page", c)
    check("another page saved elsewhere: forget its copy", clientLib.peerAction({ kind: "saved", tab: "t2", page: "about", version: "v1:z" }, "me", v, "home", true).act === "forget")
    check("the settings saved elsewhere under an unsaved edit: conflict", clientLib.peerAction({ kind: "saved", tab: "t2", settings: "v1:t" }, "me", v, "home", true).act === "conflict")
    const conflict = clientLib.conflictOf(409, { conflict: "page", page_key: "home", version: "v1:new" }, "home")
    check("a 409 is read as a conflict; any other status is not", conflict?.target === "page" && clientLib.conflictOf(500, {}, "home") === null)
    clientLib.keepMine(v, conflict!)
    check("Keep mine: the next save is made from the server's version", v.pages.get("home") === "v1:new")
    clientLib.adoptSynced(v, [{ page_key: "about", from: "v1:b", to: "v1:b2" }, { page_key: "home", from: "v1:other", to: "v1:x" }])
    check("the header copy: a page held at `from` takes `to`; one held at another version keeps it", v.pages.get("about") === "v1:b2" && v.pages.get("home") === "v1:new")
  }

  out("\n11. The editor's wiring")
  {
    const editor = readFileSync(join(process.cwd(), "app/(storelib)/website-builder/editor/[installId]/page.tsx"), "utf8")
    check("a save sends the version it was made from", /base_version: pageBase/.test(editor) && /base_version: settingsBase/.test(editor))
    const saveDraftAt = editor.indexOf("const saveDraft = async")
    const conflictBranch = editor.slice(saveDraftAt, saveDraftAt + 1200)
    check("a 409 is the conflict line, and is not tried again by itself", /if \(result\.conflict\) \{\s*showDraftConflict\(result\.conflict\)\s*return false/.test(conflictBranch) && conflictBranch.indexOf("showDraftConflict") < conflictBranch.indexOf("scheduleRetry"))
    check("autosave waits while the conflict line is up", /if \(!isDirty \|\| saving \|\| publishing \|\| loading \|\| syncConflict\) return/.test(editor))
    const take = editor.slice(editor.indexOf("const takeGitHubVersion = async"), editor.indexOf("function showDraftConflict"))
    check("Load newer keeps the history: what is on screen becomes one Undo step", /if \(fromTab\) pushUndo\(\)/.test(take) && /if \(!fromTab\) clearHistory\(\)/.test(take))
    check("other tabs of the site hear of a save", /openDraftChannel\(installId/.test(editor) && /draftChannel\.current\?\.post\(/.test(editor))
    check("publish sends the versions on screen and a 409 shows the conflict line", /\.\.\.\(expect \? \{ expect \} : \{\}\)/.test(editor) && /outcome\.status === 409\) showDraftConflict/.test(editor))
    const mine = ["lib/website-builder/draft-version.ts", "lib/website-builder/draft-versions-client.ts"].map((f) => readFileSync(join(process.cwd(), f), "utf8")).join("\n")
    const copy = mine + take
    check("no em dash and no banned word in this round's files", !/—/.test(copy) && !/\b(unlock\w*|elevate|seamless|powerful|effortless(ly)?|supercharge|transform\w*)\b/i.test(copy))
  }

  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main().catch((e) => {
  console.log(e)
  process.exit(1)
})
