/**
 * ===========================================================================
 *  A QUESTION REACHES THE CREATOR ONLY WHEN NOTHING ELSE CAN ANSWER IT
 *  (round 31)
 * ===========================================================================
 * The owner: "the questions it asks are bad". The rule was already written
 * down (./ask.ts, the system prompt: ask only what you cannot read, never
 * about taste), but only two parts of it were held in code: one question a
 * run, and "which product" in a store with one product. Everything else was
 * the model's word. Measured through the real loop before this file
 * (scratchpad r31, bench-questions): of fourteen questions a creator should
 * never see, thirteen were shown and stopped the run, among them "What is
 * your business called?" on a store with a name, "What do you sell?" on a
 * store with three products, "What style do you prefer?" and "Should I go
 * ahead?" with Yes and No under it.
 *
 * So the policy is checked here, as facts about the question:
 *
 *   THE STORE ANSWERS IT   its name, what it sells, what a product costs,
 *                          whether it has reviews, its currency. The refusal
 *                          carries the answer, so the model's next move is
 *                          the work, not another read.
 *   THE PAGE ANSWERS IT    which section, when one is open.
 *   IT IS TASTE            style, tone, colours, fonts, layout. The model
 *                          decides and says what it chose.
 *   IT IS THE BRIEF BACK   "who is your audience", "what is the goal", "what
 *                          should the headline say": the work that was asked
 *                          for, handed back as homework.
 *   IT IS PERMISSION       "Should I go ahead?". Undo exists.
 *   IT IS TWO QUESTIONS    one sentence, one thing.
 *   THE CHOICES ARE NOT    "Other", "Not sure", "You decide" are taken out
 *   CHOICES                (the card has its own "You decide"); a "which
 *                          product" question offers the store's products.
 *
 * What still passes: a fact that is nowhere (a launch date, a booking link),
 * a real fork (inside this section or a new one), a picture only they have,
 * and anything about removing their work. A creator who says "ask me" is
 * asked.
 *
 * A SKIP IS AN ANSWER. The card offers "You decide" under every question
 * (SKIP_ANSWER). The next run reads it as a decision handed over: it does
 * the work with the likeliest choice, says what it chose, and may not ask
 * again in that run.
 *
 * Pure: no database, no provider. tests/ai-questions-r31.test.ts.
 */

/** What "You decide" sends as the creator's message. Shown as their answer in the thread. */
export const SKIP_ANSWER = "You decide"

/** Whether a message is the creator handing the decision back, in the card's words or their own. */
export function isSkipAnswer(message: string): boolean {
  const text = message.replace(/\s+/g, " ").trim().toLowerCase().replace(/[.!]+$/, "")
  if (!text || text.length > 60) return false
  /* The card's own label in the six languages the builder is drawn in (lib/i18n/catalog). */
  if (/^(?:decide tú|à toi de choisir|du entscheidest|você decide|decidi tu|ty zdecyduj)$/.test(text)) return true
  return /^(?:you (?:decide|choose|pick)|your call|up to you|(?:i )?(?:do not|don'?t) (?:mind|care|know)|no preference|whatever (?:you think|works|is best)|either(?: is fine| works)?|surprise me|skip(?: it| this)?|(?:just )?(?:do|pick|choose) (?:what(?:ever)? (?:you think )?(?:is |looks |works )?best|one|any)|any(?: of them)?|not sure)$/.test(text)
}

/** What the model reads when the creator skipped its question. */
export function skippedNote(question: string): string {
  return `THEY SKIPPED YOUR QUESTION ("${question.replace(/\s+/g, " ").trim().slice(0, 160)}"). That is an answer: they do not want to decide it. Choose the likeliest option yourself from the store, the page and the conversation, do the work that was asked for before the question, and say in your reply which choice you made so they can ask for another. Do not ask anything else in this run.`
}

export type QuestionRefusal = "store" | "page" | "taste" | "brief" | "permission" | "compound" | "options" | "product-options"

export interface QuestionFacts {
  /** The creator's own words for this run. */
  prompt: string
  /** The store, when it has been read: null when it could not be. */
  store?: {
    storeName?: string | null
    publishedProducts: number
    currency?: string
    products: { title: string; priceCents: number }[]
    reviews?: { count: number } | null
  } | null
  /** The open section's name, when one is open. */
  selected?: string | null
}

export type QuestionVerdict =
  /** `options` are the choices as they will be shown: filler taken out. */
  | { ok: true; options: string[] }
  | { ok: false; kind: QuestionRefusal; refused: string }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()

/** The creator asked to be asked: every question is theirs to see. */
const WANTS_QUESTIONS = /\b(ask me|let me (?:pick|choose|decide)|give me (?:some |a few )?(?:options|choices)|check with me|i(?:'ll| will) (?:pick|choose))\b/i

/** About taking their work away: always theirs to answer. */
const REMOVAL = /\b(remove|delete|replace|overwrite|discard|get rid of|take (?:it |them )?(?:out|off|down)|keep (?:it |them )?hidden|start over|lose)\b/i

/** A choice that is not one: the card offers "You decide" itself. */
const FILLER = /^(?:others?|something else|anything else|none(?: of (?:these|the above))?|not sure|unsure|n\/?a|skip|you (?:decide|choose|pick)|up to you|your call|surprise me|no preference|i (?:do not|don'?t) know|don'?t know|either|any|whatever|let you decide)\b[\s.!]*$/i

const YES_NO = /^(?:yes|yep|yeah|no|nope|sure|ok(?:ay)?|go ahead|proceed|do it|not now|not yet|cancel|skip|don'?t|stop)\b/i

const NAME =
  /\b(?:business|brand|store|shop|company|studio|label|site|website)(?:'s)?\s+(?:is\s+)?(?:name|named|called)\b|\bname (?:of|for) (?:your|the|this) (?:business|brand|store|shop|company|site|website)\b|\bwhat (?:should|do) (?:i|we) call (?:your|the|this) (?:business|brand|store|shop|site|website)\b/i
const SELLS =
  /\bwhat (?:do|does|are|is) (?:you|your (?:business|brand|store|shop|company)|the (?:business|brand|store|shop)) (?:sell(?:ing)?|offer(?:ing)?|mak(?:e|ing))\b|\bwhat(?:'s| is| are) (?:your|the) (?:main |core |best ?selling )?(?:products?|offers?|offerings?|catalog(?:ue)?|services?)\b|\bwhich products? do you (?:have|sell|offer)\b|\bwhat (?:kind|type|sort) of (?:products?|business|store|shop|things?)\b/i
const PRICE = /\b(?:price[sd]?|pricing|cost[s]?|how much)\b/i
const REVIEWS = /\b(?:reviews?|testimonials?|ratings?|customer quotes?|social proof)\b/i
const HAVE = /\b(?:do you have|have you got|got any|are there|is there|any)\b/i
const CURRENCY = /\bcurrency\b/i
const WHICH_PRODUCT = /\bwhich\b[^?]*\b(?:product|item|pack|course|template|ebook|bundle)\b/i
const WHICH_SECTION = /\bwhich (?:section|part|block|area)\b/i

const TASTE =
  /\b(?:styles?|vibes?|tone(?: of voice)?|moods?|aesthetics?|look and feel|feel|design direction|direction|colou?rs?|colou?r schemes?|palettes?|fonts?|typefaces?|typography|layouts?|animations?|motion|spacing|theme|visual|modern|minimal(?:ist)?|bold|playful)\b/i
const BRIEF_BACK =
  /\b(?:target audience|audience|ideal (?:customer|buyer|client)|who (?:is|are) (?:it|this|that|these|they)(?: \w+)? for|who is the \w+ for|who are you (?:selling|talking) to|main goal|primary goal|goal of|purpose of|objective|key message|main message|what (?:should|would you like|do you want) (?:it|this|the [\w ]{1,30}?) (?:to )?(?:say|read|achieve|do|convey|communicate|focus on|highlight|include|contain)|what (?:would you like|do you want)(?: me)? to (?:improve|change|include|add|highlight|focus on|emphasi[sz]e|see)|what (?:exactly )?(?:do you|did you) (?:mean|have in mind)|any (?:specific|particular)|anything (?:else|specific|in particular)|preferences?|more (?:details?|information|context)|tell me more|describe)\b/i
const PERMISSION = /^(?:should i|shall i|can i|may i|could i|do you want me to|would you like me to|want me to|is it ok(?:ay)?|ok(?:ay)? (?:to|if)|ready (?:for me )?to|am i (?:ok|good) to)\b/i

const money = (cents: number, currency?: string) => (cents === 0 ? "free" : `${(cents / 100).toFixed(2)} ${currency || "USD"}`)

/** The choices without filler ("Other", "Not sure"): the card's own skip says that. */
export function withoutFiller(options: readonly string[]): string[] {
  return options.filter((o) => !FILLER.test(o.trim()))
}

/**
 * The question, held to the policy. `options` come back with the filler taken
 * out; a refusal says what the answer is or whose decision it is, in words
 * the model can act on in its next call.
 */
export function judgeQuestion(question: string, options: readonly string[], facts: QuestionFacts): QuestionVerdict {
  const q = question.replace(/\s+/g, " ").trim()
  const kept = options.filter((o) => !FILLER.test(o.trim()))
  if (WANTS_QUESTIONS.test(facts.prompt)) return kept.length >= 2 ? { ok: true, options: kept } : { ok: true, options: [...options] }

  const removal = REMOVAL.test(q) || options.some((o) => REMOVAL.test(o))
  const store = facts.store ?? null
  const titles = store?.products.map((p) => p.title) ?? []

  /* One sentence, one thing. */
  if ((q.match(/\?/g) ?? []).length > 1 || /\b(?:and|also|plus)\b,? (?:which|what|who|where|when|how|do you|should|would you)\b/i.test(q)) {
    return { ok: false, kind: "compound", refused: "That is two questions in one. Ask only the one whose answer changes most what you build, as one short sentence, and decide the other yourself." }
  }

  if (store) {
    if (NAME.test(q) && store.storeName?.trim()) {
      return { ok: false, kind: "store", refused: `The store answers this: it is called "${store.storeName.trim()}". Use that name and carry on without asking.` }
    }
    if (SELLS.test(q) && titles.length > 0) {
      return { ok: false, kind: "store", refused: `The store answers this. It sells: ${titles.slice(0, 8).join(", ")}${titles.length > 8 ? ` and ${titles.length - 8} more` : ""}. Write for those and carry on without asking.` }
    }
    if (REVIEWS.test(q) && HAVE.test(q)) {
      const n = store.reviews?.count ?? 0
      return {
        ok: false,
        kind: "store",
        refused: n > 0
          ? `The store answers this: it has ${n} published review${n === 1 ? "" : "s"} (read_store lists them). Quote those, names as given, and carry on without asking.`
          : "The store answers this: it has no published reviews. Leave proof out, or add it hidden with placeholders that say what goes there, and say so in your reply. Do not ask.",
      }
    }
    /* The price of something the store sells. What shipping costs, or an hour of their time, is not in the catalogue. */
    const aboutCatalogue = /\b(?:products?|bundles?|packs?|kits?|courses?|templates?|ebooks?|books?|items?|presets?|downloads?|everything|it|this|them|these|each)\b/i.test(q) || titles.some((t) => plain(q).includes(plain(t)))
    if (PRICE.test(q) && aboutCatalogue && !/\b(?:shipping|delivery|postage|hourly|per hour|session|call|consult\w*)\b/i.test(q) && titles.length > 0 && !removal) {
      return {
        ok: false,
        kind: "store",
        refused: `Prices are the store's, never typed or asked for: ${store.products.slice(0, 8).map((p) => `${p.title} ${money(p.priceCents, store.currency)}`).join("; ")}. Bind the product so its price is drawn live. A price the store does not have is left out, and your reply says so.`,
      }
    }
    if (CURRENCY.test(q)) {
      return { ok: false, kind: "store", refused: `The store answers this: prices are in ${store.currency || "USD"}. Carry on without asking.` }
    }
    if (WHICH_PRODUCT.test(q) && titles.length >= 2) {
      const named = kept.filter((o) => titles.some((t) => plain(t) === plain(o) || plain(t).includes(plain(o)) || plain(o).includes(plain(t))))
      if (named.length < 2) {
        return {
          ok: false,
          kind: "product-options",
          refused: `A question about which product offers the store's own products as its choices, by name. They are: ${titles.slice(0, 8).join(", ")}. If one is plainly the one (the request names it, the page already features it, it is the bundle or the newest), use it without asking; otherwise ask again with two to four of those names as the options.`,
        }
      }
    }
  }

  if (facts.selected && WHICH_SECTION.test(q)) {
    return { ok: false, kind: "page", refused: `The page answers this: ${facts.selected} is open, so the request is about that section. Carry on without asking.` }
  }

  if (!removal) {
    if (BRIEF_BACK.test(q)) {
      return {
        ok: false,
        kind: "brief",
        refused: "That hands the work back to the creator. Who it is for, what it should say and what matters most are yours to work out from the store, the page and the request. Decide, do the work, and say in one sentence what you assumed so they can correct it.",
      }
    }
    /* Their brand's own colours are a fact about the business, not a matter of taste (./ask.ts names it as askable). */
    if (TASTE.test(q) && !/\bbrand(?:'s|ed|ing)? colou?rs?\b|\bhex\b/i.test(q)) {
      return {
        ok: false,
        kind: "taste",
        refused: "That is a design decision, and design decisions are yours. The site's colour schemes, fonts and spacing are shown above: choose from them, do the work, and say in your reply what you chose so they can ask for another.",
      }
    }
    if (PERMISSION.test(q) || (options.length > 0 && options.every((o) => YES_NO.test(o.trim())))) {
      return { ok: false, kind: "permission", refused: "Do not ask for permission or a yes or no. Do it: every change can be undone with Undo, and your reply says what you did." }
    }
  }

  if (kept.length < 2) {
    return { ok: false, kind: "options", refused: "Give two to four real choices taken from what you read. \"Other\", \"Not sure\" and \"You decide\" are not choices: the creator can already skip the question and type their own answer." }
  }
  return { ok: true, options: kept }
}
