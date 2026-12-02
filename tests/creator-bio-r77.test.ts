/**
 * ===========================================================================
 *  ROUND 77: A CREATOR PAGE COME BACK TO IS THE PAGE IT WAS
 * ===========================================================================
 * scripts/check-creator-bio-r77.mjs opens storelib.com/<handle>, a product
 * from it and Back, and storelib.me/<handle>, in Chromium against a
 * production build. What it found, before this round:
 *
 *   - no reload, no router.refresh, no hydration error, no empty loading
 *     screen, no layout shift above 0.002 and every picture in a box sized
 *     before it arrives, on the creator page, the product page and the link
 *     in bio page. Kept as they are.
 *   - Back to the creator page drew it from the router at once, but for its
 *     owner WITHOUT Edit profile, which popped in after a request: the
 *     viewer provider started every mount from "a stranger".
 *
 * What this suite pins:
 *
 *   1. The provider starts a page mounted inside the app from the answer this
 *      tab was last given for that creator, and still asks again.
 *   2. That answer lives in this tab's memory only, needs a session cookie,
 *      and the server (no document) always draws a stranger's page, so the
 *      HTML a CDN keeps is unchanged and hydration matches.
 *   3. The page's CDN rules and the private viewer route are as they were.
 */
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { stripComments } from "./_source"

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
const code = (p: string) => stripComments(read(p))

const CREATOR = "22222222-2222-4222-8222-222222222222"
const OTHER = "33333333-3333-4333-8333-333333333333"

async function main() {
  const viewer = await import("@/components/storefront/creator-page-viewer")
  const { askViewer, keptAnswer, CreatorPageViewerProvider, useCreatorPageOwner, useContactShown } = viewer
  const Probe = () => createElement("i", null, `owner=${useCreatorPageOwner()} contact=${useContactShown()}`)
  const draw = (creatorId: string) => renderToString(createElement(CreatorPageViewerProvider, { creatorId, children: createElement(Probe) }))

  console.log("\n1. The server always draws a stranger's page")
  check("no answer kept yet: a stranger", draw(CREATOR).includes("owner=false contact=false"))

  /* A browser with a session cookie, and a viewer route that says "the owner, a buyer". */
  const g = globalThis as unknown as { document?: unknown; fetch: typeof fetch }
  const realFetch = g.fetch
  let asks = 0
  g.fetch = (async (url: string) => {
    asks++
    check("  the question goes to the private viewer route for this creator", String(url) === `/api/creator-page/viewer?creator=${CREATOR}`, url)
    return { ok: true, json: async () => ({ owner: true, bought: true, contactEmail: "me@example.com", totalSales: 4 }) }
  }) as unknown as typeof fetch
  g.document = { cookie: "sb-abcd-auth-token=xyz" }
  try {
    const answer = await askViewer(CREATOR)
    await new Promise((r) => setTimeout(r, 5))
    check("the route's answer is read", answer.owner && answer.bought && answer.totalSales === 4 && asks === 1, answer)

    console.log("\n2. A page mounted again in this tab starts from that answer")
    check("kept for this creator", keptAnswer(CREATOR).owner === true && keptAnswer(CREATOR).bought === true)
    check("  never for another creator", keptAnswer(OTHER).owner === false && keptAnswer(OTHER).bought === false)
    check("  a mount in the browser draws the owner's controls at once (Back no longer pops them in)", draw(CREATOR).includes("owner=true contact=true"), draw(CREATOR))

    g.document = { cookie: "storelib_consent=1" }
    check("no session cookie (signed out since): nothing kept is used", keptAnswer(CREATOR).owner === false && draw(CREATOR).includes("owner=false contact=false"))

    delete g.document
    check("on the server (no document) a stranger, whatever a module kept", keptAnswer(CREATOR).owner === false && draw(CREATOR).includes("owner=false contact=false"))
  } finally {
    g.fetch = realFetch
    delete g.document
  }

  const src = code("components/storefront/creator-page-viewer.tsx")
  check("the provider's first state is the kept answer, and it still asks again on every mount", /useState<CreatorPageViewer>\(\(\) => keptAnswer\(creatorId\)\)/.test(src) && /if \(!mayBeSignedIn\(\)\) return[\s\S]{0,120}askViewer\(creatorId\)/.test(src))
  check("  the kept answer is memory only: no storage, no cookie written", !/localStorage|sessionStorage|indexedDB|document\.cookie\s*=/.test(src))
  check("  kept only behind the session cookie hint", /mayBeSignedIn\(\) && lastAnswer\.get\(creatorId\)/.test(src))

  console.log("\n3. Everything else as it was")
  const route = code("app/api/creator-page/viewer/route.ts")
  check("the viewer route stays private and never stored", /"Cache-Control": "private, no-store", "Vercel-CDN-Cache-Control": "no-store"/.test(route))
  const config = read("next.config.mjs")
  check("the creator page and its products: one copy for everybody at the CDN, never an RSC request, the canvas or a scheme preview", /edgeRule\(`\/:handle\(\$\{HANDLE_SEGMENT\}\)`, 'creator-page-:handle'\)/.test(config) && /const NEVER_HELD = \[\s*\{ type: 'header', key: 'rsc' \},\s*\{ type: 'query', key: 'embedded' \},\s*\{ type: 'query', key: 'scheme' \},/.test(config))
  check("  storelib.me/<name> the same, by its own tag", /value: 'storelib\\\\.me'[\s\S]{0,200}'onepage-:name'/.test(config))
  check("the browser measure is kept beside the other checks", existsSync(join(ROOT, "scripts/check-creator-bio-r77.mjs")) && /ownerControlsAtOnceOnBack/.test(read("scripts/check-creator-bio-r77.mjs")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
