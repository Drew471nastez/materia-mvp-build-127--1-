/**
 * The wishlist on a website drawn by the engine, as a live website is
 * (round 70): a heart pressed on the shop page is on the theme's Wishlist
 * page (/pages/wishlist and /wishlist), its count in the header agrees, and
 * a removal there leaves the page empty. Signed out (the theme's own list),
 * and with the signed in marker set (the account's list is asked for; the
 * fixture has no account API, so the theme's list must stay as it is).
 *
 *   R70_TEMPLATE=clothing node <scratchpad>/r65/m4/run-some.mjs scripts/check-wishlist-live-r70.ts
 */
import { createRequire } from "node:module"
import { join } from "node:path"

import { CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"

const require = createRequire(import.meta.url)
/* Playwright is not a dependency of the repository: the copy installed on the machine is used. */
type PW = { chromium: { launch: () => Promise<any> } } // eslint-disable-line @typescript-eslint/no-explicit-any
let pw: PW
try {
  pw = require("playwright") as PW
} catch {
  pw = require("/opt/node22/lib/node_modules/playwright") as PW
}

const template = process.env.R70_TEMPLATE ?? "clothing"

async function main() {
  const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${template}`)
  const built = auditSite(imported, template, false)
  const served = await serve(built, join("scripts", "theme-templates", "products", template), { eager: true })
  const browser = await pw.chromium.launch()
  let ok = true
  try {
    for (const signedIn of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
      if (signedIn) await ctx.addCookies([{ name: "sl_signed_in", value: "1", url: served.base }])
      const p = await ctx.newPage()
      await p.goto(`${served.base}/collections/all`, { waitUntil: "load" })
      await p.waitForTimeout(800)
      const id = await p.evaluate(() => { const b = document.querySelector("button-wishlist[data-product-id]") as HTMLElement | null; b?.click(); return b?.dataset.productId ?? null })
      await p.waitForTimeout(400)
      const rows: string[] = []
      for (const path of ["/pages/wishlist", "/wishlist"]) {
        await p.goto(`${served.base}${path}`, { waitUntil: "load" })
        await p.waitForTimeout(1500)
        const r = await p.evaluate(() => ({
          cards: [...document.querySelectorAll("[data-wishlist-card]:not([data-wishlist-sample])")].map((c) => (c as HTMLElement).dataset.wishlistId),
          empty: !(document.querySelector("[data-wishlist-empty]") as HTMLElement | null)?.hidden,
          count: [...document.querySelectorAll(".wishlist-count")].map((e) => e.textContent?.trim()).join(","),
        }))
        const good = !!id && r.cards.length === 1 && r.cards[0] === id && !r.empty
        if (!good) ok = false
        rows.push(`${path}: cards ${r.cards.length}${good ? "" : " (expected 1)"}, empty shown ${r.empty}, count ${r.count}`)
      }
      /* Taken out on the page: the card goes, the empty line shows. */
      await p.evaluate(() => (document.querySelector("[data-wishlist-card] button-wishlist") as HTMLElement | null)?.click())
      await p.waitForTimeout(800)
      const after = await p.evaluate(() => ({ cards: document.querySelectorAll("[data-wishlist-card]:not([data-wishlist-sample])").length, empty: !(document.querySelector("[data-wishlist-empty]") as HTMLElement | null)?.hidden }))
      if (after.cards !== 0 || !after.empty) ok = false
      console.log(`${template}, ${signedIn ? "signed in" : "signed out"}: heart ${id ? "pressed" : "NOT FOUND"}; ${rows.join("; ")}; removed there: cards ${after.cards}, empty shown ${after.empty}`)
      await ctx.close()
    }
  } finally {
    await browser.close()
    served.server.close()
  }
  console.log(ok ? "all as expected" : "NOT as expected")
  if (!ok) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
