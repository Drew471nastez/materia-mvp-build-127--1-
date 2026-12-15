/**
 * Integrations, round 36. Three things the owner asked for on an
 * integration's own page under /app/integrations:
 *
 *   back      "that back icon, back to integrations, as I scroll down in the
 *             sub page of an integration, how it was before": the floating
 *             Back (r24) came in only where the page also had an Install
 *             to watch. Courier tracking, with nothing to install, never
 *             brought it in. It now needs only its own mark.
 *   media     "it loads the page and then it loads the media or the YouTube
 *             video": the first frame's thumbnail or picture is preloaded
 *             with the page at the width either layout draws it, and asked
 *             for first; YouTube's player is no longer fetched with the page
 *             (its thumbnail and YouTube's play button are, and the press
 *             puts the player in, playing); a hover on a card in the list
 *             fetches the page's first frame ahead.
 *   connect   "all connections and all integrations work with Storelib":
 *             every integration in the directory reaches a handler that
 *             exists, with the method the page sends; Discord's own sign in
 *             comes back to the page it was started from.
 *
 * scripts/check-integrations-r36.mjs measures the same in Chromium: the
 * floating Back on every page at 1440 and 390, the media's priority and
 * timing, and a pixel and a Printful token connected and disconnected with
 * no reload.
 *
 * Run with:  npm run test:push
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { readCode } from "./_source"
import { INTEGRATIONS, integrationById, type Integration } from "@/lib/integrations/catalog"
import { installMode, mediaFor, OAUTH_START } from "@/lib/integrations/listing"
import { providerInfo } from "@/lib/physical/providers"
import { AppMediaGallery, FIRST_FRAME_SIZES, fetchAppMediaAhead, slidesOf } from "@/components/app/integrations/app-media"
import { INTEGRATIONS_PAGE_PATH, SETTINGS_PATH, discordBackFor } from "@/lib/community-roles/route-helpers"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`)
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

/* ------------------------------------------------------------------------ */
console.log("\nBack to integrations, while scrolling\n")
{
  const detail = readCode("components/app/settings/integration-detail.tsx")
  const hook = detail.slice(detail.indexOf("function usePageBar("), detail.indexOf("function TrackerInstall("))
  check("the floating Back is still on the page's own flag where there is a way back", /\{onBack \? <FloatingBack shown=\{barShown\} onBack=\{onBack\} \/> : null\}/.test(detail))
  check("the observer starts from the Back's mark, or the action where there is no Back", /const first = mark \?\? act/.test(hook) && /if \(!on \|\| !first \|\| typeof IntersectionObserver === "undefined"\)/.test(hook))
  check("  it no longer gives up when the page has no action of its own", !/!act \|\|/.test(hook) && /if \(act\) io\.observe\(act\)/.test(hook) && /if \(mark\) io\.observe\(mark\)/.test(hook))
  check("  with no action, the action is simply out of play (false), the Back still follows its mark", /const action = act \? \(out\.get\(act\) \?\? false\) : false/.test(hook) && /const bar = mark \? \(out\.get\(mark\) \?\? false\) : action/.test(hook))
  check("  its scroller is found from whichever it observes", /const root = first\.closest<HTMLElement>\("\[data-integrations-scroll\], \[data-settings-sheet-scroll\], \.app-content-scroll"\)/.test(hook))
  check("  observed again when the listing's own action comes or goes", /usePageBar\(onBack \? backMark : null, actionsRef, barOn, listing \? mode\.kind : "page"\)/.test(detail) && /\}, \[back, actions, on, drawn\]\)/.test(hook))
  /* Why it mattered: listings with nothing to install exist, and before this their Back never floated. */
  const noAction = INTEGRATIONS.filter((i) => {
    const notifyOnly = i.kind === "listed" || (i.kind === "commerce" && !!i.comingSoon) || !!i.paused
    return installMode(i, notifyOnly).kind === "none"
  }).map((i) => i.id)
  check("  Courier tracking is one listing with nothing to install (the page that lost its Back)", noAction.includes("courier-tracking"), noAction)
  const back = read("components/app/integrations/floating-back.tsx")
  check("  the floating Back itself is unchanged: sticky, no height, faded on the compositor, a 44px Back", /sticky top-\[var\(--pin-lift\)\] z-20 h-0/.test(back) && /transition-\[opacity,translate,scale\]/.test(back) && /h-11/.test(back) && /aria-label=\{tt\("Back to integrations"\)\}/.test(back))
}

/* ------------------------------------------------------------------------ */
console.log("\nMedia with the page\n")
{
  const printful = integrationById("printful")!
  const html = renderToStaticMarkup(React.createElement(AppMediaGallery, { item: printful, media: mediaFor(printful), color: "#2c2c2c" }))
  check("no YouTube player in the page before Play, and nothing from youtube.com", !/<iframe/.test(html) && !/www\.youtube\.com/.test(html) && !/youtube-nocookie/.test(html))
  const plays = html.match(/<button[^>]*data-app-video-play=""[^>]*>/g) ?? []
  check("  a Play over the thumbnail in each layout, named for the video", plays.length === 2 && plays.every((b) => /aria-label="Play What Is Printful/.test(b)), plays)
  const thumbs = html.match(/<img[^>]*i\.ytimg\.com[^>]*>/g) ?? []
  check("  the thumbnail is asked for with the page (eager), sized, the first frame's at high priority", thumbs.length >= 2 && thumbs.every((t) => /loading="eager"/.test(t) && /width="1280"/.test(t) && /height="720"/.test(t)) && thumbs.filter((t) => /fetchpriority="high"/i.test(t)).length === 2, thumbs)
  const pictures = html.match(/<img[^>]*data-app-shot=""[^>]*>/g) ?? []
  check("  Storelib's pictures stay lazy (a layout that is not shown fetches none), with a srcset", pictures.length > 0 && pictures.every((t) => /loading="lazy"/.test(t) && /srcSet="[^"]+640w/.test(t)), pictures[0])
  check("  every frame keeps its 16:9 box before anything is in it", /aspect-video/.test(html))
  const media = readCode("components/app/integrations/app-media.tsx")
  check("the press puts youtube-nocookie's player in, playing; the thumbnail stays under it while it loads", /youtubeEmbedUrl\(id, true\)/.test(media) && /onClick=\{\(\) => setPlaying\(true\)\}/.test(media) && /<Thumb item=\{item\} id=\{id\} title=\{title\} color=\{color\} priority=\{priority\} \/>\s*\{playing \?/.test(media))
  check("  a pointer, a focus or a finger on Play opens the way to the player first", /const warm = \(\) => preconnect\(YOUTUBE_PLAYER\)/.test(media) && /onPointerEnter=\{warm\}/.test(media) && /onFocus=\{warm\}/.test(media) && /onTouchStart=\{warm\}/.test(media))
  check("  the video's tile still plays it at once (the large frame mounts it playing)", /const \[playing, setPlaying\] = React\.useState\(autoplay\)/.test(media) && /autoplay=\{chosen\}/.test(media))
  check("the gallery preloads its first frame as it is drawn", /warmAppMedia\(item, media\)/.test(media) && /preload\(src, \{ as: "image", fetchPriority: priority, referrerPolicy: "no-referrer" \}\)/.test(media) && /preconnect\(YOUTUBE_IMAGES\)/.test(media))

  /* A browser's sizes, for the widths an /app page is seen at: the first matching condition, else the last length. */
  const evalSizes = (sizes: string, vw: number): number => {
    for (const part of sizes.split(",").map((s) => s.trim())) {
      const m = part.match(/^\(min-width: (\d+)px\) (.+)$/)
      const len = m ? m[2] : part
      if (m && vw < Number(m[1])) continue
      return len.endsWith("vw") ? (vw * Number(len.slice(0, -2))) / 100 : Number(len.replace("px", ""))
    }
    return NaN
  }
  const large = media.match(/<Shot s=\{s\} sizes="([^"]+)" priority=\{i === 0\} \/>\s*\) : \(\s*large\(s, i\)/)?.[1]
  const row = media.match(/<Shot s=\{s\} sizes="([^"]+)" priority=\{i === 0\} \/>\s*\) : \(\s*<SceneFrame item=\{item\} frame=\{s\.frame\} large \/>/)?.[1]
  const widths = [320, 360, 390, 430, 600, 639, 640, 768, 1023, 1024, 1280, 1439, 1440, 1920, 2560]
  const off = widths.filter((w) => evalSizes(FIRST_FRAME_SIZES, w) !== evalSizes(w >= 1024 ? large! : row!, w))
  check("  the preload's sizes are the drawn picture's own at every width, so the same file is fetched once", !!large && !!row && off.length === 0, { large, row, off })

  /* A hover on a card fetches the page's first frame, quietly and once. */
  const made: { src: string; srcset: string; sizes: string }[] = []
  const g = globalThis as unknown as { window?: unknown; Image?: unknown }
  const had = { window: g.window, Image: g.Image }
  g.window = {}
  g.Image = class {
    decoding = ""
    referrerPolicy = ""
    sizes = ""
    srcset = ""
    set src(v: string) {
      made.push({ src: v, srcset: this.srcset, sizes: this.sizes })
    }
  }
  fetchAppMediaAhead(printful, mediaFor(printful))
  fetchAppMediaAhead(printful, mediaFor(printful))
  const mc = integrationById("mailchimp")!
  fetchAppMediaAhead(mc, { ...mediaFor(mc), video: null })
  fetchAppMediaAhead(integrationById("telegram")!, mediaFor(integrationById("telegram")!))
  g.window = had.window
  g.Image = had.Image
  check("  a card's hover fetches its page's first frame once: the video's thumbnail", made.length === 2 && made[0].src === "https://i.ytimg.com/vi/u04owj7jiM4/maxresdefault.jpg", made)
  check("  a picture at the width its frame is drawn at, through the same sizes", made[1]?.src.startsWith("/integrations/shots/mailchimp-") && made[1].sizes === FIRST_FRAME_SIZES && /640w/.test(made[1].srcset), made[1])
  check("  drawn scenes have nothing to fetch", slidesOf(integrationById("telegram")!, mediaFor(integrationById("telegram")!)).every((s) => s.kind === "scene"))
  const dir = readCode("components/app/settings/integrations-directory.tsx")
  check("  the directory's cards call it on a hover, a focus and a touch, for a listing only", /onPointerEnter=\{\(\) => warmEntry\(e\.item\)\} onFocus=\{\(\) => warmEntry\(e\.item\)\} onTouchStart=\{\(\) => warmEntry\(e\.item\)\}/.test(dir) && /if \(!installed\(item\)\) fetchAppMediaAhead\(item, mediaFor\(item\)\)/.test(dir))
}

/* ------------------------------------------------------------------------ */
console.log("\nEvery integration reaches a handler that exists\n")
{
  const routeOf = (api: string) => join("app", api, "route.ts")
  const exportsMethod = (api: string, method: string) => existsSync(routeOf(api)) && new RegExp(`export (async function|const) ${method}\\b`).test(read(routeOf(api)))
  /* What each kind of integration's own panel sends, and with which method (components/app/settings/integration-detail.tsx panel). */
  const handlers = (i: Integration): [string, string][] => {
    if (i.kind === "tracker" && (i.trackerId === "klaviyo" || i.trackerId === "omnisend")) return [["api/store/integrations", "PUT"], ["api/store/integrations/marketing", "POST"]]
    if (i.kind === "tracker") return [["api/store/integrations", "PUT"]]
    if (i.kind === "commerce") return [["api/physical/integrations/[provider]", "PUT"], ["api/physical/integrations", "GET"]]
    switch (i.appId) {
      case "storelib_reviews": return [["api/store/reviews-app", "PUT"]]
      case "marketing_sync": return [["api/store/integrations/marketing", "POST"]]
      case "discord_roles": return [["api/community-roles/discord/connect", "GET"], ["api/community-roles/discord/callback", "GET"], ["api/community-roles/status", "GET"]]
      case "telegram_access": return [["api/community-roles/setup", "POST"], ["api/community-roles/status", "GET"]]
      case "booking_sync": return [["api/bookings/external", "GET"]]
      case "onepage_signups": return [["api/onepage/integrations", "GET"]]
      case "courier_tracking": return [["api/store/tracking-app", "GET"]]
      case "analytics_destinations": return [["api/analytics/destinations", "GET"]]
    }
    return []
  }
  const missing: string[] = []
  const unhandled: string[] = []
  for (const i of INTEGRATIONS) {
    const notifyOnly = i.kind === "listed" || (i.kind === "commerce" && !!i.comingSoon) || !!i.paused
    const mode = installMode(i, notifyOnly)
    if (mode.kind === "notify") {
      if (!exportsMethod("api/store/integrations/request", "POST")) missing.push(`${i.id}: request`)
      continue
    }
    if (i.kind === "commerce" && !providerInfo(i.providerId!)) unhandled.push(`${i.id}: no provider card`)
    const hs = handlers(i)
    if (hs.length === 0) unhandled.push(`${i.id}: no panel`)
    for (const [api, method] of hs) if (!exportsMethod(api, method)) missing.push(`${i.id}: ${method} /${api}`)
  }
  check("every integration in the directory has a panel of its own", unhandled.length === 0, unhandled)
  check("  and every route its panel sends to exists, with the method it is sent", missing.length === 0, missing)
  check("  Discord, the one OAuth, starts at a route that exists", OAUTH_START.discord === "/api/community-roles/discord/connect" && exportsMethod("api/community-roles/discord/connect", "GET"))
  const marketing = readCode("components/app/settings/integration-detail.tsx")
  check("  what the page sends changes what it shows at once, without a reload", /call\.path === "\/api\/store\/integrations" && r\.data\.tracking\) onTracking\(r\.data\.tracking\)/.test(marketing) && /call\.path\.startsWith\("\/api\/physical\/integrations"\) && r\.data\.integrations\) onStates\(r\.data\.integrations\)/.test(marketing) && /call\.path\.startsWith\("\/api\/store\/integrations\/marketing"\) && r\.data\.marketing\) onMarketing\(r\.data\.marketing\)/.test(marketing))

  console.log("\n  Discord's sign in comes back where it started\n")
  const origins = ["https://storelib.com"]
  check("from Discord's page under /app/integrations: back to that page", discordBackFor("https://storelib.com/app/integrations?integration=discord", origins) === INTEGRATIONS_PAGE_PATH && INTEGRATIONS_PAGE_PATH === "/app/integrations?integration=discord")
  check("  from Settings, or with no Referer: Settings, as before", discordBackFor("https://storelib.com/app/settings?tab=integrations&integration=discord", origins) === SETTINGS_PATH("discord") && discordBackFor(null, origins) === SETTINGS_PATH("discord"))
  check("  another site's Referer, or a lookalike path, is never taken", discordBackFor("https://evil.example/app/integrations", origins) === SETTINGS_PATH("discord") && discordBackFor("https://storelib.com/app/integrations-x", origins) === SETTINGS_PATH("discord") && discordBackFor("not a url", origins) === SETTINGS_PATH("discord"))
  const connect = readCode("app/api/community-roles/discord/connect/route.ts")
  check("  the connect route signs the chosen page into its state, and says not available there too", /const back = discordBackFor\(request\.headers\.get\("referer"\), \[new URL\(request\.url\)\.origin, platformOrigin\(\)\]\)/.test(connect) && /backTo\(back, "discord", "not_available"\)/.test(connect) && /makeState\(\{ kind: "install", userId: c\.userId, productId: null, back \}\)/.test(connect))
  check("  a route file exports only what Next allows", !/export (const|function) (?!GET|runtime|dynamic)/.test(connect))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
