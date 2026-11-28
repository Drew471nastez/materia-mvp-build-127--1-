/**
 * Round 71 (t5): the browser half of tests/bugs-r71.test.ts.
 *
 *   VIEW TRANSITION SKIP   A website page with cross document view transitions on links to a
 *                          Storelib page (the checkout) that skips the arriving transition with
 *                          app/(storelib)/layout.tsx's boot script (lib/navigation/page-swap-boot.ts).
 *                          Real Chromium, two pages served here: the old script leaves an uncaught
 *                          "AbortError: Transition was skipped" on the checkout; the new one none,
 *                          and the transition is still skipped.
 *
 *   node scripts/check-bugs-r71.mjs      (exit 1 on a failure)
 */
import { createServer } from "node:http"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require("playwright")) } catch { ({ chromium } = require("/opt/node22/lib/node_modules/playwright")) }

const source = readFileSync(new URL("../lib/navigation/page-swap-boot.ts", import.meta.url), "utf8")
const NEW = source.slice(source.indexOf("PAGE_SWAP_BOOT = `") + 18, source.lastIndexOf("`"))
/* r71-base's script, as it stood in app/(storelib)/layout.tsx. */
const OLD = `try{var _sw=function(){var u=navigator.userAgent||'';return !!((window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform())||/StorelibApp|Capacitor/.test(u))};addEventListener('pageswap',function(e){if(e.viewTransition&&!_sw())e.viewTransition.skipTransition()});addEventListener('pagereveal',function(e){var t=e.viewTransition;if(!t)return;if(!_sw()||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)){t.skipTransition();return}var h=document.documentElement;h.setAttribute('data-page-swap','');t.finished.finally(function(){h.removeAttribute('data-page-swap')})})}catch(e){}`

const site = `<!doctype html><html><head><style>@view-transition{navigation:auto}</style></head><body><a id=go href="/checkout">Checkout</a></body></html>`
const checkout = (boot) => `<!doctype html><html><head><style>@view-transition{navigation:auto}</style><script>window.__skips=0;var o=ViewTransition.prototype.skipTransition;ViewTransition.prototype.skipTransition=function(){window.__skips++;return o.call(this)}</script><script>${boot}</script></head><body><h1>Pay</h1></body></html>`

let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got)})`}`)
  if (!ok) broken++
}

async function run(boot) {
  const server = createServer((req, res) => {
    res.setHeader("content-type", "text/html")
    res.end(req.url.startsWith("/checkout") ? checkout(boot) : site)
  })
  await new Promise((r) => server.listen(0, "127.0.0.1", r))
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  await page.goto(base + "/")
  await Promise.all([page.waitForURL("**/checkout"), page.click("#go")])
  await page.waitForTimeout(800)
  const skips = await page.evaluate(() => window.__skips)
  await browser.close()
  server.close()
  return { errors, skips }
}

console.log("\nA website's link to the checkout, the checkout skipping the transition\n")
const before = await run(OLD)
expect(before.skips >= 1 && before.errors.some((e) => /Transition was skipped/.test(e)), "r71-base's script: skipped, and an uncaught AbortError on the checkout", before)
const after = await run(NEW)
expect(after.skips >= 1, "the new script still skips it", after.skips)
expect(after.errors.length === 0, "and leaves no uncaught error", after.errors)

console.log(broken ? `\n${broken} failed` : "\nall passed")
process.exit(broken ? 1 : 0)
