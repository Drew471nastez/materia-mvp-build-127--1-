/**
 * Round 82: a live Materia page's first visit, its main thread and its CDN.
 *
 * Measured with scripts/check-live-cold-r82.mjs (round 81's probe answered
 * over HTTP/2 as storelib.com answers, a slowed phone, runs alternated with
 * the commit before, medians):
 *
 *   STICKY   the header's controller (snippets/header-sticky-controller)
 *            read the scroll and the marker's place before the page had
 *            loaded, right after writing --height-bar on <html>: each read
 *            restyled the page still arriving, about 100ms a time on the
 *            slowed phone, three times. At the top of a page still loading
 *            neither is needed (the scroll is 0), so they are read once the
 *            page has been scrolled or has loaded; so is the window's width
 *            (the next read in line, which forced the same restyle).
 *   REVEAL   animation.js armed each section of a first report one by one,
 *            reading the screen's height and the section's parts after the
 *            previous one was marked: 17 restyles and 7 layouts on merch's
 *            home. The batch is now read first (the height once, every
 *            section's parts, kinds and zooming pictures), then written.
 *   CDN      a theme file's answer said its year (or its minute) to the
 *            browser only; it now says it to Vercel's CDN as well, as the
 *            shared files do. A draft's private answer never does.
 *
 * Tried and not kept: one stylesheet for each run of adjacent stylesheet
 * links (51 to 36 blocking files on merch's home). Over HTTP/1.1 the last
 * blocking file came 200ms sooner; over HTTP/2 not at all (2394 and 2389ms):
 * the files arrive together and the bytes are what the first paint waits on.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { asLiveDocument } from "../scripts/theme-templates/live-pipeline"
import { listedBlock, movableBlocks } from "@/lib/storelib-theme/compat/theme-blocks"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

async function main() {
  console.log("sticky header: nothing laid out before the page is scrolled or loaded")
  const sticky = read("theme-packages/materia/base/snippets/header-sticky-controller.liquid")
  check("the scroll is read only once measured", sticky.includes("if (measured && scrollY > maxScroll) maxScroll = Math.max(0, html.scrollHeight - innerHeight);") && sticky.includes("const y = measured ? Math.min(Math.max(0, scrollY), maxScroll) : 0;"))
  check("the marker's place is read only once measured", sticky.includes("if (measured && (s.stackTop !== top || s.markerDoc == null)) {"))
  check("the width is read only once measured (reading it restyled the page as the scroll did)", sticky.includes("if (measured && s.vw !== innerWidth) { if (s.vw != null) s.settleUntil = now + 500; s.vw = innerWidth; }"))
  check("the page is measured on its first scroll and at load, as before", sticky.includes("addEventListener('scroll', seen, {passive: true, once: true});") && sticky.includes("addEventListener('load', () => { seen(); schedule(); }, {once: true});"))

  console.log("reveal: a batch of first reports read, then written")
  const anim = read("theme-packages/materia/base/assets/animation.js")
  const armReveal = anim.slice(anim.indexOf("function armReveal(entries)"), anim.indexOf("// A section comes in with its pictures"))
  check("the screen's height is read once per batch", /const fold = window\.innerHeight;/.test(armReveal) && /inFirstScreen\(entry, fold\)/.test(armReveal) && !/innerHeight/.test(anim.slice(anim.indexOf("function inFirstScreen"), anim.indexOf("function armReveal"))))
  const decide = armReveal.slice(0, armReveal.indexOf("return entries.filter"))
  check("the read pass writes nothing (no mark, no arm, no unobserve)", decide.includes("pickParts(el, typeOf(el))") && !/markDone|arm\(|applyParts|unobserve|setAttribute|classList\.(add|remove)/.test(decide), decide)
  const pick = anim.slice(anim.indexOf("function pickParts("), anim.indexOf("function applyParts("))
  check("pickParts only reads", pick.length > 0 && !/setAttribute|setProperty|classList\.add|splitWords\(|__mtParts =/.test(pick), pick)
  check("applyParts writes what pickParts chose", /function applyParts\(section, \{picked, kinds, zooms\}\)/.test(anim) && /zooms\.forEach\(img => img\.setAttribute\('data-reveal-zoom', ''\)\)/.test(anim))
  check("markParts is still the pair (replayInView and arm use it)", /function markParts\(section, type\) \{\n  const plan = pickParts\(section, type\);\n  if \(!plan\) return false;\n  applyParts\(section, plan\);\n  return true;\n\}/.test(anim) && /if \(el\.matches\(FOOTER\) \|\| !markParts\(el, typeOf\(el\)\)\) return false;/.test(anim))
  check("a card's pictures still never zoom, nor a mask or editorial media part's", /img\.closest\(SCROLL_ANIMATION_TRIGGER_CLASSNAME\) !== section \|\| media\.some\(part => part\.contains\(img\)\)/.test(anim))
  check("animation.js parses", (() => { try { new Function(anim); return true } catch { return false } })())

  console.log("the live page names the new controller by its file")
  const imported = await importTemplate("materia/merch")
  const built = auditSite(imported, "merch", false, { own: true })
  const out = await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
  const drawn = String(out.body)
  const block = [...movableBlocks(drawn)].find((b) => b.body.includes("window.StorelibHeaderSticky"))
  check("the drawn controller reads nothing before it is measured", !!block && block.body.includes("if (measured && scrollY > maxScroll)") && block.body.includes("if (measured && s.vw !== innerWidth)") && !block.body.includes("round 82"), block?.body.slice(0, 200))
  check("its bytes are on the theme block list", !!block && listedBlock("js", block.body) !== null)
  const live = asLiveDocument(drawn)
  check("so the live page carries it as a cached file, not inline", !live.includes("if (measured && scrollY > maxScroll)"))

  console.log("CDN: a theme file's answer is kept there as long as the browser keeps it")
  const route = read("app/api/site-theme/assets/[installId]/[version]/[...name]/route.ts")
  check("every answer of a file names it for the CDN", (route.match(/\.\.\.atCdn\(/g) ?? []).length === 3 && /"Cache-Control": hit\.cache, \.\.\.atCdn\(hit\.cache\)/.test(route))
  check("only a public answer: a draft's private one never", /const atCdn = \(control: string\): Record<string, string> => \(\/\^public,\/\.test\(control\) \? \{ "Vercel-CDN-Cache-Control": control \} : \{\}\)/.test(route))
  check("a published file a year immutable, a draft private, another hash a minute", route.includes(`const cache = asked.draft ? "private, max-age=0, must-revalidate" : "public, max-age=31536000, immutable"`) && route.includes(`isContentVersion(version) && current !== version ? "public, max-age=60" : cache`))
  const shared = read("app/api/site-theme/shared/[file]/route.ts")
  check("the shared files say the same to the CDN", /"Cache-Control": cache, "Vercel-CDN-Cache-Control": cache/.test(shared))

  console.log("the probe")
  const probe = read("scripts/check-live-cold-r82.mjs")
  check("answers over HTTP/2 by default, HTTP/1.1 with H2=0", /const H2 = process\.env\.H2 !== "0"/.test(probe) && /createSecureServer\(TLS, front\)/.test(probe))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}
void main()
