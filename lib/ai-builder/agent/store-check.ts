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
import { rawSchemaOf, type PlacedPage, type PlacedSection } from "./content-check"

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
    for (const m of [p.price, p.compare_price, ...p.variants.map((v) => v.price)]) for (const n of numbersIn(String(m ?? ""))) prices.add(n)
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

/* ── the whole site: what the store and the request imply (round 31, third pass) ───────── */

/**
 * Measured (scratchpad r31/AI bench-thin): a header, one hero and a footer finished "complete" for a store with
 * three products, and a product list whose binding was refused stayed empty and completed too. The owner asked
 * for "a site with all its pages and all the sections necessary". What follows is that as facts a visitor meets,
 * read from the store's data and the creator's words. No section count, no order, nothing about look.
 *
 *   binding.left_empty   a product list of the site's own with no product in it, or a product
 *                        setting whose binding was refused and never made good
 *   site.home_products   the store sells and home shows none of its products
 *   site.home_buy        home shows them with no way to buy one or reach its page
 *   site.blog_unlinked   the store has posts and neither header nor footer links the blog
 *   site.asked_page      the creator asked for a contact or about page and there is none
 *   site.policy_unlinked the site has a policy page nothing in the header or footer links
 */
const PRODUCT_CONTROLS = new Set(["product_picker", "product_list", "product"])
const filled = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : !!v && typeof v === "object")
const THEME_SHOWS_PRODUCTS = /product|collection|featured|shop|catalog/i
const BUY_WAY = /data-storelib-add-to-cart|checkout_url|\|\s*url\b|\.url\b|routes\.(?:all_products_url|collections_url)|href\s*=\s*["']\/(?:products|collections)\b/
const SHOP_URL = /^\/(?:products|collections|checkout)(?:[/?#]|$)/

/** The product settings a section's schema declares, with whether each holds a product now. */
function productSettings(s: PlacedSection, sources: Record<string, string>): { id: string; set: boolean; list: boolean }[] {
  const path = `sections/${s.type}.storelib`
  const schema = sources[path] ? rawSchemaOf(sources[path], path) : null
  if (!schema) return []
  const out: { id: string; set: boolean; list: boolean }[] = []
  for (const f of schema.settings ?? []) if (f?.id && PRODUCT_CONTROLS.has(String(f.type))) out.push({ id: f.id, list: f.type === "product_list", set: filled(s.settings?.[f.id] ?? (f as { default?: unknown }).default) })
  for (const def of schema.blocks ?? []) {
    for (const f of def.settings ?? []) {
      if (!f?.id || !PRODUCT_CONTROLS.has(String(f.type))) continue
      const mine = (s.blocks ?? []).filter((b) => b.type === def.type)
      const id = f.id
      out.push({ id, list: f.type === "product_list", set: mine.some((b) => filled(b.settings?.[id])) })
    }
  }
  return out
}

const CHROME = new Set(["header", "footer", "overlay"])
const bodyOf = (sections: PlacedSection[]) => sections.filter((s) => !s.hidden && !CHROME.has(String(s.group ?? "")) && s.type !== "header" && s.type !== "footer")

export interface WholeSiteInput extends StoreCheckInput {
  /** Internal addresses the header and footer link to (site-plan.ts chromeLinks). */
  frameLinks: Set<string>
  /** A site on a Storelib template: its menus and its shop pages are the store's and the theme's. */
  materia?: boolean
  /** Product bindings the store refused and the model never made good ("page:sectionId:prop"). */
  refusedBindings?: readonly string[]
}

const ASKED_CONTACT = /\bcontact (?:page|form|us|section)\b|\b(?:a|the) contact\b|\bget in touch page\b/i
const ASKED_ABOUT = /\babout (?:page|me|us|section)\b|\b(?:an|the) about\b|\bour story page\b/i
const ASKED_BLOG = /\b(?:blog|journal|articles?)\b/i
const POLICY_KEY = /polic|terms|privacy|refund|shipping|returns|imprint|legal/i

/** What this store's data and the creator's words ask of the site, as lines the model reads before it plans. */
export function siteNeeds(caps: RuntimeCapabilities | null, prompt: string, pageKeys: readonly string[] = []): string[] {
  const out: string[] = []
  const n = caps?.products?.length ?? 0
  if (n) {
    out.push(`The store sells ${n} product${n === 1 ? "" : "s"}: home shows them (a section bound to real products, or one that lists the store's products), with a way to buy one or open its page. A visitor to home learns what is sold, sees it, and can buy.`)
    out.push("A product list of yours holds real products (bind_data). If a binding is refused, bind again with an id from the store's data: a product list left empty, or a refused binding never made good, does not finish.")
    out.push("The shop (/products), the product page and the collection page work as they are; design them if you want, and link the shop from the header, the footer or home.")
  }
  if ((caps?.blog?.posts ?? 0) > 0) out.push(`The store has ${caps?.blog.posts} blog post${caps?.blog.posts === 1 ? "" : "s"}: the header or footer links the blog.`)
  else if (!ASKED_BLOG.test(prompt)) out.push("No blog posts and none asked for: no blog page or section.")
  if (ASKED_CONTACT.test(prompt)) out.push("The creator asked for contact: a contact page (the contact template or a page of its own), linked from the header or footer.")
  if (ASKED_ABOUT.test(prompt)) out.push("The creator asked for an about page: make it and link it.")
  const policies = pageKeys.filter((k) => POLICY_KEY.test(k))
  if (policies.length) out.push(`The site has policy pages (${policies.join(", ")}): the footer links each.`)
  return out
}

export function wholeSiteIssues(input: WholeSiteInput): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (code: string, message: string, sectionId?: string) => issues.push({ severity: "error", code, message, ...(sectionId ? { sectionId } : {}) })
  const caps = input.caps
  const products = caps?.products?.length ?? 0
  const home = bodyOf(input.pages.find((p) => p.key === "home")?.sections ?? [])
  const template = (type: string) => /<template>([\s\S]*?)<\/template>/.exec(input.sources[`sections/${type}.storelib`] ?? "")?.[1] ?? ""
  const refused = new Set(input.refusedBindings ?? [])
  const lists = (type: string) => /\{%-?\s*for\s+\w+\s+in\s+(?:products|collection\.products|collections)\b/.test(template(type))

  if (products) {
    /* A product section of the site's own with nothing in it draws nothing, on any page. */
    for (const page of input.pages) {
      for (const s of bodyOf(page.sections)) {
        if (!isAiComponentType(s.type)) continue
        const fields = productSettings(s, input.sources)
        /* A product list with nothing in it, or a product setting whose binding was refused and never made good. A picker nobody tried to fill may be an optional button. */
        const empty = fields.filter((f) => !f.set && (f.list || refused.has(`${page.key}:${s.id}:${f.id}`)))
        if (empty.length && !fields.some((f) => f.set)) {
          err("binding.left_empty", `${page.key} › ${s.type.replace(/^ai_/, "").replace(/_/g, " ")} has a product setting ("${empty[0].id}") with no product in it, so it shows nothing to buy. Bind it: bind_data page "${page.key}" sectionId "${s.id}" prop "${empty[0].id}" with an id from the store's data (${caps?.products.slice(0, 4).map((p) => p.id).join(", ")}). If a binding was refused, the id was not one of these. Or take the section off the page.`, s.id)
        }
      }
    }
    const showing = home.filter((s) => (isAiComponentType(s.type) ? productSettings(s, input.sources).some((f) => f.set) || lists(s.type) : THEME_SHOWS_PRODUCTS.test(s.type)))
    if (!showing.length) {
      err("site.home_products", `This store sells ${products} product${products === 1 ? "" : "s"} and home shows none of them: a visitor cannot see what is sold. Put a section on home that is bound to real products (bind_data) or that lists the store's products ({% for product in products %}), with each one's name, price and a way to buy or open it.`)
    } else {
      const urls = home.flatMap((s) => [s.settings, ...(s.blocks ?? []).map((b) => b.settings)]).flatMap((v) => Object.values(v ?? {})).filter((v): v is string => typeof v === "string")
      const way = showing.some((s) => !isAiComponentType(s.type) || BUY_WAY.test(template(s.type))) || urls.some((u) => SHOP_URL.test(u)) || [...input.frameLinks].some((u) => SHOP_URL.test(u))
      if (!way) err("site.home_buy", "Home shows products with no way to buy one or open its page. In that section, link each product (href=\"{{ block.settings.url | url }}\") or add an add to cart button (data-storelib-add-to-cart=\"{{ block.id }}\"), or link the shop (/products) from home or the header.")
    }
  }
  if (input.materia) return issues

  const linked = (test: (path: string) => boolean) => [...input.frameLinks].some(test)
  if ((caps?.blog?.posts ?? 0) > 0 && !linked((u) => /^\/blogs?(?:\/|$)/.test(u))) {
    err("site.blog_unlinked", `The store has ${caps?.blog.posts} blog post${caps?.blog.posts === 1 ? "" : "s"} and neither the header nor the footer links the blog. Add a link to it in the menu your header or footer reads (set_tokens "menus").`)
  }
  const keys = input.pages.filter((p) => bodyOf(p.sections).length > 0).map((p) => p.key)
  if (ASKED_CONTACT.test(input.prompt) && !keys.some((k) => /contact/i.test(k))) {
    err("site.asked_page", "The creator asked for contact and the site has no contact page. Place sections on the contact template (set_page_sections page \"contact\") or add a page for it, and link it from the header or footer.")
  }
  if (ASKED_ABOUT.test(input.prompt) && !keys.some((k) => /about|story/i.test(k))) {
    err("site.asked_page", "The creator asked for an about page and the site has none. Add it (add_page key \"about\"), write it from what they told you, and link it.")
  }
  for (const p of input.pages) {
    if (!POLICY_KEY.test(p.key) || !p.sections.some((s) => !s.hidden)) continue
    if (!input.frameLinks.has(`/${p.key}`) && !input.frameLinks.has(`/pages/${p.key}`)) err("site.policy_unlinked", `The site has a policy page "${p.key}" that neither the header nor the footer links. Add it to the footer's menu (set_tokens "menus") with its address from list_pages.`)
  }
  return issues
}

/** All of them, for a new website. */
export function storeIssues(input: StoreCheckInput): ValidationIssue[] {
  return [...storeFunctionIssues(input), ...inventedFactIssues(input), ...placeholderWordIssues(input.pages)]
}
