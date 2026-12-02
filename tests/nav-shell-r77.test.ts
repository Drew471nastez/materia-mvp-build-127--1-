/**
 * ===========================================================================
 *  ROUND 77: THE SHARED SHELL MOVES WITHOUT RELOADING, ITS FILES ARE KEPT
 * ===========================================================================
 * scripts/check-nav-shell-r77.mjs measures a production build; this pins
 * what it found:
 *
 *   1. no page of ours is a plain <a> in the shared shell (the layouts, the
 *      marketing header, footer and hero, components/app, nav, navigation,
 *      platform): the hero's Dashboard, Account, Explore marketplace and
 *      Start for free, the landing's Start selling, and the dashboard's
 *      links to Settings, Upgrade and the change log were whole document
 *      loads (a white frame and the shell drawn again);
 *   2. Storelib's own public files that the landing and the Sites editor
 *      load (the hero film, the builder mock's fonts, the vendored React and
 *      Monaco) are not a proxy run each, which could leave with a Set-Cookie
 *      that keeps the CDN from holding them;
 *   3. the pictures, films and fonts under public/ that had no rule (home,
 *      marketing, help, carriers, themes, brand, the logo) are kept a day in
 *      the browser and a week at the CDN instead of asked about every time;
 *   4. two loading screens that showed a spinner on a fast load wait first;
 *   5. what must not change did not: /app, /dashboard and /sell still decide
 *      sign in in the proxy, and signed in pages keep their private headers.
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`)
  }
}
const ROOT = process.cwd()
const read = (p: string) => readFileSync(join(ROOT, p), "utf8")
function tsxUnder(p: string, acc: string[] = []): string[] {
  const full = join(ROOT, p)
  if (statSync(full).isDirectory()) for (const f of readdirSync(full)) tsxUnder(join(p, f), acc)
  else if (p.endsWith(".tsx")) acc.push(p)
  return acc
}

console.log("\n1. No plain <a> to a page of ours in the shared shell")
{
  const SHELL = [
    "app/(storelib)/layout.tsx",
    "app/(storelib)/(marketing)/layout.tsx",
    "app/(storelib)/app/layout.tsx",
    "components/marketing",
    "components/app",
    "components/nav",
    "components/navigation",
    "components/platform",
    "components/shared",
  ]
  /* The same three the check script keeps, for the reasons it gives. */
  const KEPT = [
    /components\/app\/integrations\/app-listing\.tsx:\d+ .*\/app\/integrations\?integration=/,
    /components\/app\/settings\/payments-setup-flow\.tsx:\d+ .*\/terms$/,
    /components\/app\/settings\/translation-glossary\.tsx:\d+ .*#checkout-text$/,
  ]
  const plain: string[] = []
  for (const file of SHELL.flatMap((p) => tsxUnder(p))) {
    const src = read(file)
    for (const m of src.matchAll(/<a\b([^>]*?)>/gs)) {
      const attrs = m[1]
      const h = attrs.match(/href=(?:"(\/[^"]*)"|\{`(\/[^`]*)`\}|\{"(\/[^"]*)"\})/)
      if (!h) continue
      if (/\bdownload\b|\btarget=|rel="external"/.test(attrs)) continue
      const href = h[1] || h[2] || h[3]
      if (href.startsWith("/api/")) continue
      const where = `${file}:${src.slice(0, m.index).split("\n").length} ${href}`
      if (!KEPT.some((k) => k.test(where))) plain.push(where)
    }
  }
  check("none left", plain.length === 0, plain)
  const hero = read("components/marketing/hero-cta.tsx")
  check("the hero's links are router links", /from "next\/link"/.test(hero) && (hero.match(/<Link\b/g) ?? []).length >= 4, hero.match(/<Link\b/g)?.length)
  check("the hero's marketplace search moves on the client (next/form), its no-script GET kept", /from "next\/form"/.test(hero) && /<Form\b[^>]*action="\/explore"/s.test(hero))
  check("Settings links inside Settings switch the section in place (ReadinessLink)", /ReadinessLink href="\/app\/settings\?tab=locations"/.test(read("components/app/settings/store-details-panel.tsx")))
  for (const f of ["components/app/creator-page-share.tsx", "components/app/settings/domains-panel.tsx", "components/app/settings-form-new.tsx"]) {
    check(`${f}: its /app link is an AppLink (fetched ahead, the shell told)`, /from "@\/components\/app\/app-link"/.test(read(f)))
  }
}

console.log("\n2. Storelib's own public files skip the proxy")
{
  const proxy = read("proxy.ts")
  const matcher = proxy.match(/matcher: \["([^"]+)"\]/)?.[1] ?? ""
  const re = new RegExp(`^${matcher.replace(/\\\\/g, "\\")}$`)
  const runs = (p: string) => re.test(p)
  for (const p of ["/marketing/hero/cinematic-1600.mp4", "/home/fonts/stz-instrument-500.woff2", "/sites/vendor/react.js", "/sites/monaco/vs/loader.js"]) {
    check(`${p}: no proxy run`, !runs(p), matcher)
  }
  for (const p of ["/", "/app", "/app/settings", "/sell", "/dashboard", "/help/orders", "/marketing", "/home", "/sites", "/favicon.ico", "/storelib-push-sw.js", "/api/csp-report", "/explore"]) {
    check(`${p}: still through the proxy`, runs(p), matcher)
  }
}

console.log("\n3. Public pictures, films and fonts are kept")
{
  const config = read("next.config.mjs")
  const rule = config.match(/source: '(\/:dir\(home\|marketing\|help\|carriers\|themes\|brand\)[^']*)'[\s\S]{0,200}?Cache-Control', value: '([^']+)'/)
  check("one rule for home, marketing, help, carriers, themes and brand", !!rule, rule?.[1])
  const value = rule?.[2] ?? ""
  check("a day in the browser, a week at the CDN, a week served stale", value === "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800", value)
  check("only files with a picture, film or font extension (never a /help page)", /\.\(\?:[a-z0-9|]+\)\)/.test(rule?.[1] ?? "") && /woff2/.test(rule?.[1] ?? "") && /mp4/.test(rule?.[1] ?? ""), rule?.[1])
  const pathRe = new RegExp(`^/(home|marketing|help|carriers|themes|brand)/(.+\\.(?:${(rule?.[1].match(/\(\?:([a-z0-9|]+)\)/)?.[1]) ?? "x"}))$`)
  check("a /help page is not matched", !pathRe.test("/help/orders-and-payouts"))
  check("a hero picture is matched", pathRe.test("/marketing/hero/slide-editor.webp"))
  const ruleAt = config.indexOf("/:dir(home|marketing|help|carriers|themes|brand)")
  const vRuleAt = config.indexOf("source: '/themes/materia/seo/:path*'")
  check("placed before the year long ?v= rule for themes (the last header of a key wins)", ruleAt > 0 && vRuleAt > ruleAt, { ruleAt, vRuleAt })
  check("the logo at the root is kept the same way", /source: '\/storelib-logo\.webp'/.test(config))
}

console.log("\n4. Loading screens that wait before showing")
{
  check("Sell's spinner waits (its dark ground stays at once)", /skeleton-deferred/.test(read("app/(storelib)/(auth)/sell/loading.tsx")) && /bg-\[#0b0b0f\]/.test(read("app/(storelib)/(auth)/sell/loading.tsx")))
  const err = read("app/(storelib)/auth/auth-code-error/loading.tsx")
  check("the sign in error's loading waits and says nothing", /skeleton-deferred/.test(err) && !/Loading\.\.\./.test(err))
}

console.log("\n5. What must not change")
{
  const proxy = read("proxy.ts")
  check("/app and /dashboard still send a signed out visitor to /login", /guarded && shouldSendToLogin\(current\)/.test(proxy))
  check("/sell still sends a signed out visitor to sign up", /pathname === "\/sell" && shouldSendToLogin\(current\)/.test(proxy))
  check("sign in redirects still private", /SIGNED_OUT_REDIRECT_CACHE = "private, no-store"/.test(proxy))
  const config = read("next.config.mjs")
  check("/u/ and /p/ still private", (config.match(/'private, no-cache, must-revalidate'/g) ?? []).length >= 3)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
