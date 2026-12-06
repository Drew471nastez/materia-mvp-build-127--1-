/**
 * ===========================================================================
 *  THE STORE'S FACTS AND FUNCTIONS, CHECKED AT FINISH (round 31)
 * ===========================================================================
 * A new website for a store that sells, measured by a scripted run across six
 * stores (scratchpad r31/AI bench-site), finished "complete" with:
 *
 *   - add to cart buttons and no way to open the cart, on a site whose header
 *     is its own (a blank site draws no built-in cart or search)
 *   - "Was £199, now £49", "Free shipping over £60": prices nobody gave
 *   - "Rated 4.9 by 2,000+ customers" on a store with no published review
 *
 * The system prompt already forbids all three; nothing checked them. These are
 * facts, true or false whatever the site looks like, so they sit beside the
 * other finish facts (round 83 took design opinions out of finish, and none
 * is added here).
 *
 *   site.cart_way     the store sells, the header is the site's own, and
 *                     neither it nor the footer opens the cart or links to it
 *   site.search_way   the same for search, from SEARCH_FROM products up
 *   truth.price       a money amount in a section's words that is no price
 *                     of this store and that the creator did not write
 *   copy.placeholder  "Your heading here", lorem ipsum, in a section's own
 *                     settings (items and the drawn page were checked already)
 *   truth.rating      a star rating, review count or count of customers on a
 *                     store with no published review, not in the creator's
 *                     words either
 *
 * Pure: everything it reads is handed to it.
 */
import type { RuntimeCapabilities } from "../runtime-contract"
import { isAiComponentType, type ValidationIssue } from "../types"
import type { PlacedPage, PlacedSection } from "./content-check"

/** From this many published products a visitor needs search to find one. Below it the menu and the shop page do. */
export const SEARCH_FROM = 12

const CHROME_GROUPS = new Set(["header", "footer", "overlay"])
const inFrame = (s: PlacedSection) => !s.hidden && (CHROME_GROUPS.has(String(s.group ?? "")) || s.type === "header" || s.type === "footer")

/** The cart's own hook (data-storelib-cart, not -count, -panel and the rest), the cart's address, or a link to /cart. */
const CART_WAY = /data-storelib-cart(?![\w-])|routes\.cart_url|href\s*=\s*["']\/cart(?:["'/?#])/
const SEARCH_WAY = /data-storelib-search(?![\w-])|routes\.search_url|href\s*=\s*["']\/search(?:["'/?#])|action\s*=\s*["']\/search(?:["'/?#])/

function menuHas(settings: Record<string, unknown>, path: string): boolean {
  const menus = settings.menus && typeof settings.menus === "object" && !Array.isArray(settings.menus) ? (settings.menus as Record<string, { links?: unknown[] }>) : {}
  const walk = (links: unknown[] | undefined): boolean =>
    (links ?? []).some((l) => {
      const link = l as { url?: unknown; links?: unknown[] }
      return (typeof link?.url === "string" && link.url.split(/[?#]/)[0].replace(/\/+$/, "") === path) || walk(link?.links)
    })
  return Object.values(menus).some((m) => walk(m?.links))
}

export interface StoreCheckInput {
  pages: PlacedPage[]
  sources: Record<string, string>
  settings: Record<string, unknown>
  caps: RuntimeCapabilities | null
  /** The creator's own words: a price or a number they wrote is theirs to show. */
  prompt: string
}

/** A selling store's site whose frame is its own: a visitor can open the cart, and find a product in a large catalogue. */
export function storeFunctionIssues(input: StoreCheckInput): ValidationIssue[] {
  const products = input.caps?.products?.length ?? 0
  if (!products) return []
  const home = input.pages.find((p) => p.key === "home")?.sections ?? []
  const frame = home.filter(inFrame)
  /* The theme's own header carries the cart and search. Only a header the site wrote can be missing them. */
  if (!frame.some((s) => s.group === "header" && isAiComponentType(s.type))) return []
  const text = frame.map((s) => input.sources[`sections/${s.type}.storelib`] ?? "").join("\n")
  const urls = frame.flatMap((s) => [s.settings, ...(s.blocks ?? []).map((b) => b.settings)]).flatMap((v) => Object.values(v ?? {})).filter((v): v is string => typeof v === "string")
  const linked = (path: string) => urls.some((u) => u.split(/[?#]/)[0].replace(/\/+$/, "") === path) || menuHas(input.settings, path)
  const issues: ValidationIssue[] = []
  if (!CART_WAY.test(text) && !linked("/cart")) {
    issues.push({
      severity: "error",
      code: "site.cart_way",
      message: `This store sells ${products} product${products === 1 ? "" : "s"} and the site's header is your own, so nothing on it opens the cart: a visitor who adds a product cannot get to checkout. In your header, add a cart button (<button type="button" data-storelib-cart> with a <span data-storelib-cart-count>) or a link to {{ routes.cart_url }}.`,
    })
  }
  if (products >= SEARCH_FROM && !SEARCH_WAY.test(text) && !linked("/search")) {
    issues.push({
      severity: "error",
      code: "site.search_way",
      message: `This store has ${products} products and the site's header is your own, so there is no search: a visitor cannot look one up. In your header, add a search button (<button type="button" data-storelib-search>) or a form that sends to {{ routes.search_url }}.`,
    })
  }
  return issues
}

/* ── facts nobody gave ────────────────────────────────────────────────── */

const SYMBOLS = "$€£¥₹₩₺₴₽₫₱₦฿₪"
const CODES = "USD|EUR|GBP|CAD|AUD|NZD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|BGN|BRL|MXN|JPY|CNY|INR|ZAR|TRY|AED|SAR|SGD|HKD"
const NUM = "\\d{1,3}(?:[ .,\\u00a0]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?"
const MONEY = new RegExp(`(?:[${SYMBOLS}]\\s?(${NUM}))|(?:\\b(${NUM})\\s?(?:[${SYMBOLS}]|(?:${CODES})\\b))|(?:\\b(?:${CODES})\\s?(${NUM}))`, "g")

/** "1,299.00", "1.299,00", "1 299", "85": the amount. */
export function amountOf(raw: string): number | null {
  let t = raw.replace(/[\s ]/g, "")
  const cents = /[.,](\d{1,2})$/.exec(t)
  if (cents) t = `${t.slice(0, cents.index).replace(/[.,]/g, "")}.${cents[1]}`
  else t = t.replace(/[.,]/g, "")
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Every money amount written in a text. */
export function moneyIn(text: string): { raw: string; amount: number }[] {
  const out: { raw: string; amount: number }[] = []
  for (const m of text.matchAll(MONEY)) {
    const amount = amountOf(m[1] ?? m[2] ?? m[3] ?? "")
    if (amount !== null) out.push({ raw: m[0].trim(), amount })
  }
  return out
}

/** Every number in a text, as amounts: "$29", "29", "29.00". */
function numbersIn(text: string): Set<number> {
  const out = new Set<number>()
  for (const m of text.matchAll(new RegExp(NUM, "g"))) {
    const n = amountOf(m[0])
    if (n !== null) out.add(n)
  }
  return out
}

const RATING = /\b[1-5](?:[.,]\d)?\s?(?:\/\s?5|out of (?:5|five)|stars?\b|★)|★{3,}|\brated\s+[1-5](?:[.,]\d)?\b|\b\d[\d.,]*\s?[k+]?\+?\s+(?:five.star\s+|5.star\s+|verified\s+)?(?:reviews?|ratings?)\b/i
const CROWD = /\b(\d[\d.,]*\s?(?:k|m|thousand|million)?\+?)\s+(?:happy\s+|satisfied\s+|paying\s+|active\s+)?(?:customers|clients|students|members|subscribers|buyers|users|creators|producers|readers|downloads|sales|orders)\b/i

const NOT_WORDS = /(color|colour|scheme|font|animation|url$|link$|icon|video|datetime|class|_id$|^id$|embed|code|css|html|alignment|style|position|layout|width|height|ratio|spacing|padding|margin|image|photo|picture|logo)/i
const plain = (v: string) => v.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim()

/** The words a placed section says: its own settings and its items', by setting id. Addresses, colours and pictures are not words. */
function wordsOf(s: PlacedSection): { id: string; text: string; blockId?: string }[] {
  const out: { id: string; text: string; blockId?: string }[] = []
  const read = (settings: Record<string, unknown> | undefined, blockId?: string) => {
    for (const [id, v] of Object.entries(settings ?? {})) {
      if (typeof v !== "string" || NOT_WORDS.test(id)) continue
      const text = plain(v)
      if (text.length < 2 || /^(?:https?:|shopify:|mailto:|tel:|\/|#)/.test(text)) continue
      out.push({ id, text, ...(blockId ? { blockId } : {}) })
    }
  }
  read(s.settings)
  for (const b of s.blocks ?? []) read(b.settings, b.id)
  return out
}

/**
 * Prices, ratings and counts of customers a visitor would read as true, that the store does not have and the
 * creator did not write. Errors: a visitor is told something false about what they pay or who vouches for it.
 */
export function inventedFactIssues(input: StoreCheckInput): ValidationIssue[] {
  const caps = input.caps
  if (!caps) return []
  const issues: ValidationIssue[] = []
  const said = numbersIn(input.prompt)
  const prices = new Set<number>()
  for (const p of caps.products) {
    for (const m of [p.price, ...p.variants.map((v) => v.price)]) for (const n of numbersIn(String(m ?? ""))) prices.add(n)
  }
  const noReviews = !(caps.reviews?.count > 0)
  const creatorSpokeOfProof = /\b(?:review|rating|rated|stars?|testimonial|customers|clients|students|members|subscribers)\b/i.test(input.prompt)
  const seen = new Set<string>()
  for (const page of input.pages) {
    for (const s of page.sections) {
      if (s.hidden) continue
      for (const w of wordsOf(s)) {
        const where = `${page.key} › ${s.type.replace(/^ai_/, "").replace(/_/g, " ")} "${w.id}"`
        const fix = `set_section_settings page "${page.key}" sectionId "${s.id}"${w.blockId ? ` blockId "${w.blockId}"` : ""}`
        const wrong = moneyIn(w.text).filter((m) => m.amount > 0 && !prices.has(m.amount) && !said.has(m.amount))
        if (wrong.length && !seen.has(`p:${s.id}:${w.blockId ?? ""}:${w.id}`)) {
          seen.add(`p:${s.id}:${w.blockId ?? ""}:${w.id}`)
          issues.push({
            severity: "error",
            code: "truth.price",
            sectionId: s.id,
            message: `${where} says ${wrong.slice(0, 3).map((m) => m.raw).join(", ")}. ${caps.products.length ? "No product of this store costs that" : "This store has no published product"} and the creator did not write it, so a visitor is told a price that is not true. Take the figure out (${fix}), or show a real price by binding the product and printing {{ block.settings.price }}.`,
          })
        }
        if (noReviews && !creatorSpokeOfProof) {
          const proof = RATING.exec(w.text)?.[0] ?? CROWD.exec(w.text)?.[0]
          if (proof && !seen.has(`r:${s.id}:${w.blockId ?? ""}:${w.id}`)) {
            seen.add(`r:${s.id}:${w.blockId ?? ""}:${w.id}`)
            issues.push({
              severity: "error",
              code: "truth.rating",
              sectionId: s.id,
              message: `${where} says "${proof.trim().slice(0, 60)}". This store has no published review and the creator gave no such number, so it is invented. Take it out (${fix}) and say something that is true of the store instead.`,
            })
          }
        }
      }
    }
  }
  return issues
}

const PLACEHOLDER = /\blorem ipsum\b|\bdolor sit amet\b|\b(?:your|the) (?:text|title|heading|headline|subheading|tagline|answer|question|description|story|name|brand) (?:goes )?here\b|^(?:add|write|enter|insert|put|type) (?:your |a |an |the |some )?(?:text|title|heading|headline|subheading|description|copy|content|words|tagline|answer|question|story|bio|caption)\b.{0,40}\bhere\b/i

/**
 * Placeholder words in a section's own settings. The item check (./content-check.ts) reads blocks and the browser
 * check reads the drawn page; with no browser, "Your heading here" in a heading shipped (round 31 bench).
 */
export function placeholderWordIssues(pages: PlacedPage[]): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  for (const page of pages) {
    for (const s of page.sections) {
      if (s.hidden) continue
      for (const w of wordsOf(s)) {
        if (w.blockId || !PLACEHOLDER.test(w.text)) continue
        issues.push({ severity: "error", code: "copy.placeholder", sectionId: s.id, message: `${page.key} › ${s.type.replace(/^ai_/, "").replace(/_/g, " ")} "${w.id}" still says "${w.text.slice(0, 60)}", which is placeholder text. Write the real words for this store (set_section_settings page "${page.key}" sectionId "${s.id}"), or clear it.` })
      }
    }
  }
  return issues
}

/** All of them, for a new website. */
export function storeIssues(input: StoreCheckInput): ValidationIssue[] {
  return [...storeFunctionIssues(input), ...inventedFactIssues(input), ...placeholderWordIssues(input.pages)]
}
