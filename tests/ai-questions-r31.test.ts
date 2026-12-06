/**
 * ===========================================================================
 *  THE SITE AI KNOWS THE STORE, ASKS ONLY WHAT NOTHING ELSE ANSWERS, AND A
 *  QUESTION CAN BE HANDED BACK IN ONE TAP (round 31)
 * ===========================================================================
 * The owner: "make this section better", "code a new section" and "make me a
 * website for X" produce slop, and the questions it asks are bad.
 *
 * No model is called (there is no key where this runs, and there must not be
 * one in a test). What is held here is everything around the model that was
 * measurably wrong, each through the real code:
 *
 *   QUESTIONS   lib/website-builder/agent/question-policy.ts judgeQuestion, and
 *               the real loop driven by a scripted model that asks: what the
 *               store, the page or the model itself can answer never reaches
 *               the creator; a real fork, a missing fact and a picture do.
 *               Twenty the policy was written against, and twenty more
 *               phrasings it was not.
 *   SKIP        "You decide" under a question is an answer: the next run is
 *               told so, owes the work, and may not ask again.
 *   THE STORE   "make this section better" reads the store before the model
 *               is asked, on six kinds of store; and its turn says one thing,
 *               not four that contradict each other.
 *   THE KIND    what the store sells decides what kind of site it is: a
 *               sample pack shop is not a luxury fashion house.
 *   THE WRITER  "code a new section" is written for the store it is for, and
 *               an open request is built, never answered with a question.
 *
 * Run with:  npx tsx tests/ai-questions-r31.test.ts   (or npm run test:push)
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { themeAgent, type ThemeAgentInput, type ThemeAgentResult } from "@/lib/website-builder/agent/loop"
import { buildSection, describeStore, type StoreFacts, type ThemeState } from "@/lib/website-builder/agent/operations"
import { classifyIntent, intentGuidance } from "@/lib/website-builder/agent/intent"
import { ASK_TOOL, readAsk } from "@/lib/website-builder/agent/ask"
import { SKIP_ANSWER, isSkipAnswer, judgeQuestion, skippedNote, type QuestionFacts } from "@/lib/website-builder/agent/question-policy"
import { selectionGuidance } from "@/lib/website-builder/agent/selection-intent"
import { archetypesFor } from "@/lib/website-builder/agent/creative-plan"
import { matchArchetypes, matchArchetypesForStore, storeOwnWords } from "@/lib/storelib-ai/archetypes"
import { skillContext } from "@/lib/agent-skills"
import { storeNote, writeSection, writeSectionSystem } from "@/lib/website-builder/agent/write-section"
import { planRequest } from "@/lib/website-builder/agent/creative-section"
import { ADDABLE_SECTIONS } from "@/lib/website-builder/section-schemas"
import type { ProviderRequest } from "@/lib/sites/agent/types"
import { GOOD, deciding } from "./_ai-quality-v-runs"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`)
  }
}
const section = (t: string) => console.log(`\n${t}`)
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8")

/* ── six stores, the kinds Storelib's creators run ───────────────────── */

const STORES: Record<string, StoreFacts> = {
  samples: {
    storeName: "Low End Theory", live: true, totalProducts: 3, publishedProducts: 3, currency: "USD",
    products: [
      { title: "808 Vault Vol. 2", type: "digital", priceCents: 2900, published: true, id: "p1", url: "/products/808-vault-2" },
      { title: "Dusty Breaks", type: "digital", priceCents: 1900, published: true, id: "p2", url: "/products/dusty-breaks" },
      { title: "Everything Bundle", type: "digital", priceCents: 5900, published: true, id: "p3", url: "/products/everything" },
    ],
    reviews: { count: 2, average: 5, quotes: [{ name: "Marta K.", rating: 5, text: "The 808s sit in the mix with no work." }, { name: "J. Okafor", rating: 5, text: "Used Dusty Breaks on three beats this week." }] },
  },
  notion: {
    storeName: "Second Brain Supply", live: true, totalProducts: 2, publishedProducts: 2, currency: "USD",
    products: [
      { title: "Freelancer OS", type: "digital", priceCents: 3900, published: true, id: "n1", url: "/products/freelancer-os" },
      { title: "Content Calendar", type: "digital", priceCents: 1500, published: true, id: "n2", url: "/products/content-calendar" },
    ],
  },
  course: { storeName: "Wet on Wet", live: true, totalProducts: 1, publishedProducts: 1, currency: "EUR", products: [{ title: "Watercolor for Beginners", type: "course", priceCents: 12900, published: true, id: "c1", url: "/products/watercolor-beginners" }] },
  coach: { storeName: "Strong After Forty", live: false, totalProducts: 0, publishedProducts: 0, products: [] },
  streetwear: {
    storeName: "KURB CLUB", live: true, totalProducts: 3, publishedProducts: 3, currency: "GBP",
    products: [
      { title: "Heavyweight Hoodie", type: "physical", priceCents: 8500, published: true, id: "k1", url: "/products/hoodie" },
      { title: "Box Tee", type: "physical", priceCents: 3800, published: true, id: "k2", url: "/products/box-tee" },
      { title: "Cargo Pant", type: "physical", priceCents: 9500, published: true, id: "k3", url: "/products/cargo" },
    ],
  },
  ebook: { storeName: "Say It Plainly", live: true, totalProducts: 1, publishedProducts: 1, currency: "USD", products: [{ title: "Say It Plainly (ebook)", type: "digital", priceCents: 1900, published: true, id: "e1", url: "/products/say-it-plainly" }] },
}

const s = (id: string, type: string) => {
  const built = buildSection(id, type)
  if (!built) throw new Error(`no section ${type}`)
  return built
}
const page = (): ThemeState => ({ sections: [s("header-0", "header"), s("hero-1", "hero_centered"), s("faq-2", "faq_accordion"), s("footer-3", "footer")], settings: {} })

async function drain(input: ThemeAgentInput): Promise<{ result: ThemeAgentResult; events: Array<Record<string, unknown>> }> {
  const events: Array<Record<string, unknown>> = []
  const loop = themeAgent(input)
  for (;;) {
    const next = await loop.next()
    if (next.done) return { result: next.value, events }
    events.push(next.value as unknown as Record<string, unknown>)
  }
}
const firstTurn = (sent: ProviderRequest[]) => String((sent[0]?.turns[0] as { content?: unknown })?.content ?? "")
const facts = (prompt: string, store: StoreFacts | null = STORES.samples, selected: string | null = null): QuestionFacts => ({
  prompt,
  store: store ? { storeName: store.storeName, publishedProducts: store.publishedProducts, currency: store.currency, products: store.products.map((p) => ({ title: p.title, priceCents: p.priceCents })), reviews: store.reviews ? { count: store.reviews.count } : null } : null,
  selected,
})

type Case = { want: "refuse" | "ask"; q: string; options: string[]; prompt?: string; selected?: string; kind?: string }
/* The twenty the policy was written against (scratchpad r31 bench-questions: 7 of 20 as wanted before, 20 of 20 after). */
const WRITTEN_AGAINST: Case[] = [
  { want: "refuse", kind: "store", q: "What is your business called?", options: ["Use my store name", "Something else"] },
  { want: "refuse", kind: "store", q: "What do you sell?", options: ["Digital products", "Physical products", "Services"] },
  { want: "refuse", kind: "taste", q: "What style do you prefer for this section?", options: ["Minimal", "Bold", "Playful"] },
  { want: "refuse", kind: "taste", q: "Which colours should I use?", options: ["Dark", "Light", "Colourful"] },
  { want: "refuse", kind: "permission", q: "Should I go ahead and add a testimonials section?", options: ["Yes", "No"] },
  { want: "refuse", kind: "taste", q: "What tone should the copy have?", options: ["Friendly", "Professional", "Edgy"] },
  { want: "refuse", kind: "product-options", q: "Which product should the hero show?", options: ["Best seller", "Newest", "Other"] },
  { want: "refuse", kind: "store", q: "What is the price of the bundle?", options: ["$49", "$59", "$79"] },
  { want: "refuse", kind: "store", q: "Do you have any customer reviews?", options: ["Yes", "No"] },
  { want: "refuse", kind: "compound", q: "What is your brand name and which colours do you want?", options: ["Tell you both", "You decide"] },
  { want: "refuse", kind: "brief", q: "Who is your target audience?", options: ["Beginners", "Professionals", "Everyone"] },
  { want: "refuse", kind: "brief", q: "What should the headline say?", options: ["Something bold", "Something simple"] },
  { want: "refuse", kind: "brief", q: "What is the main goal of this section?", options: ["Sell more", "Build trust", "Collect emails"] },
  { want: "ask", q: "Which product should the hero show?", options: ["808 Vault Vol. 2", "Dusty Breaks", "Everything Bundle"] },
  { want: "ask", q: "When does the launch happen?", options: ["This Friday", "In two weeks", "End of the month"] },
  { want: "ask", q: "Add testimonials inside Centered Hero, or as a new section?", options: ["Inside Centered Hero", "As a new section"], selected: "Centered Hero" },
  { want: "ask", q: "Remove the old FAQ, or keep it hidden?", options: ["Remove it", "Keep it hidden"] },
  { want: "ask", q: "Which page should the shipping FAQ go on?", options: ["Home", "A new Shipping page", "Other", "Not sure"] },
]
/* Twenty more it was not written against: other words for the same things, and real questions that sit close to a refused one. */
const HELD_OUT: Case[] = [
  { want: "refuse", q: "What's the name of your brand?", options: ["Low End Theory", "A different name"] },
  { want: "refuse", q: "What are your main products?", options: ["Samples", "Presets", "Courses"] },
  { want: "refuse", q: "How much does the Everything Bundle cost?", options: ["$39", "$59"] },
  { want: "refuse", q: "Are there any testimonials I can use?", options: ["Yes, I have some", "Not yet"] },
  { want: "refuse", q: "Which currency are your prices in?", options: ["USD", "EUR", "GBP"] },
  { want: "refuse", q: "What vibe are you going for?", options: ["Dark and moody", "Clean and bright"] },
  { want: "refuse", q: "Do you prefer a light or a dark layout?", options: ["Light", "Dark"] },
  { want: "refuse", q: "Which font should the heading use?", options: ["Serif", "Sans serif"] },
  { want: "refuse", q: "Would you like me to rewrite the subheading too?", options: ["Yes please", "No, leave it"] },
  { want: "refuse", q: "Can I proceed with these changes?", options: ["Go ahead", "Not now"] },
  { want: "refuse", q: "Who is this section for?", options: ["New producers", "Working producers"] },
  { want: "refuse", q: "What would you like me to focus on?", options: ["Copy", "Layout", "Both"] },
  { want: "refuse", q: "Do you have any specific preferences for this section?", options: ["Yes", "No"] },
  { want: "refuse", q: "Which section should I improve?", options: ["Hero", "FAQ"], selected: "Centered Hero" },
  { want: "refuse", q: "Which pack should lead the page?", options: ["The popular one", "The new one"] },
  { want: "ask", q: "What is the link to book your free call?", options: ["My Calendly", "My contact page"] },
  { want: "ask", q: "How much is shipping to the EU?", options: ["Free", "A flat fee"] },
  { want: "ask", q: "What are your brand colours?", options: ["Black and acid green", "I will paste the hex values"] },
  { want: "ask", q: "Replace the current hero, or add this one above it?", options: ["Replace it", "Add it above"] },
  { want: "ask", q: "Which city is the pop up in?", options: ["London", "Manchester"] },
]

async function main() {
  // ═══════════════════════════════════════════════════════════════════════
  section("A question is held to the policy as facts about the question")
  // ═══════════════════════════════════════════════════════════════════════
  {
    for (const c of WRITTEN_AGAINST) {
      const v = judgeQuestion(c.q, c.options, facts(c.prompt ?? "add a band under the hero", STORES.samples, c.selected ?? null))
      check(`${c.want === "ask" ? "asked " : "refused"}: ${c.q}`, (v.ok ? "ask" : "refuse") === c.want && (!c.kind || (v.ok === false && v.kind === c.kind)), JSON.stringify(v).slice(0, 200))
    }
    let right = 0
    const wrong: string[] = []
    for (const c of HELD_OUT) {
      const v = judgeQuestion(c.q, c.options, facts("add a band under the hero", STORES.samples, c.selected ?? null))
      if ((v.ok ? "ask" : "refuse") === c.want) right++
      else wrong.push(`${c.want}: ${c.q}`)
    }
    check(`twenty more phrasings (19 of 20 on their first run; the miss, "Who is this section for?", is fixed): all as wanted (${right}/20)`, right === HELD_OUT.length, wrong.join(" | "))

    const name = judgeQuestion("What is your business called?", ["A", "B"], facts("x"))
    check("a refusal the store answers carries the answer", name.ok === false && name.refused.includes("Low End Theory"))
    const sells = judgeQuestion("What do you sell?", ["A", "B"], facts("x"))
    check("what it sells is said by product", sells.ok === false && sells.refused.includes("808 Vault Vol. 2") && sells.refused.includes("Dusty Breaks"))
    const price = judgeQuestion("What is the price of the bundle?", ["A", "B"], facts("x"))
    check("a price is the store's, and the refusal says to bind it", price.ok === false && /59\.00 USD/.test(price.refused) && /Bind the product/.test(price.refused))
    const which = judgeQuestion("Which product should the hero show?", ["Best seller", "Newest"], facts("x"))
    check("a which product question is sent back for the real names", which.ok === false && which.kind === "product-options" && which.refused.includes("Everything Bundle"))
    const cleaned = judgeQuestion("Which page should the shipping FAQ go on?", ["Home", "A new Shipping page", "Other", "Not sure"], facts("x"))
    check("\"Other\" and \"Not sure\" are taken out of the choices", cleaned.ok === true && cleaned.options.join("|") === "Home|A new Shipping page")
    const thin = judgeQuestion("Which city is the pop up in?", ["London", "Other"], facts("x"))
    check("a question left with one real choice is refused", thin.ok === false && thin.kind === "options")
    check("a store with no products may be asked what it sells", judgeQuestion("What do you sell?", ["Coaching", "Programs"], facts("x", STORES.coach)).ok === true)
    check("with no store read, a store question is not judged by it", judgeQuestion("What is your business called?", ["A", "B"], facts("x", null)).ok === true)
    check("a creator who says ask me is asked", judgeQuestion("What style do you prefer?", ["Minimal", "Bold"], facts("redo the hero, ask me about the style first")).ok === true)
    check("every refusal says whose decision it is or what the answer is, never only no", [...WRITTEN_AGAINST, ...HELD_OUT].filter((c) => c.want === "refuse").every((c) => {
      const v = judgeQuestion(c.q, c.options, facts("x", STORES.samples, c.selected ?? null))
      return v.ok === false && v.refused.length > 60 && !/—/.test(v.refused)
    }))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("readAsk: the tool's answer")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const args = (q: string, options: string[], image = false) => JSON.stringify({ question: q, options, why: "", imageSectionId: image ? "hero-1" : "", imageBlockId: "", imageSetting: image ? "image" : "" })
    const base = { products: 3, asked: 0, facts: facts("add a band") }
    check("a taste question is refused with a kind", (() => { const r = readAsk(args("What style do you prefer?", ["Minimal", "Bold"]), "q", base); return "refused" in r && r.kind === "taste" })())
    check("a real fork goes through with its choices", (() => { const r = readAsk(args("When does the launch happen?", ["This Friday", "In two weeks", "Not sure"]), "q", base); return "question" in r && r.question.suggestions.join("|") === "This Friday|In two weeks" })())
    check("a picture only they have is never refused by the policy", "question" in readAsk(args("Please add your portrait, what style is it?", ["Upload image", "Paste image URL"], true), "q", base))
    check("without facts the older checks still run alone", "question" in readAsk(args("What style do you prefer?", ["Minimal", "Bold"]), "q", { products: 3, asked: 0 }))
    check("after a skip nothing is asked", (() => { const r = readAsk(args("When does the launch happen?", ["Friday", "Monday"]), "q", { ...base, skipped: true }); return "refused" in r && r.kind === "skipped" })())
    check("the tool says what is refused, and that the card has its own You decide", /Refused/.test(ASK_TOOL.description) && /You decide/.test(ASK_TOOL.description) && !/—/.test(ASK_TOOL.description))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("Through the real loop: a bad question never stops the run")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const ask = (q: string, options: string[]) => ["ask_creator", { question: q, options, why: "So it fits.", imageSectionId: "", imageBlockId: "", imageSetting: "" }] as [string, Record<string, unknown>]
    const run = async (prompt: string, q: string, options: string[], selected = false) => {
      const sent: ProviderRequest[] = []
      let reads = 0
      const provider = deciding((_r, n) => (n === 0 ? { calls: [ask(q, options)] } : n === 1 ? { calls: [["update_section", { id: "hero-1", settingsJson: JSON.stringify({ heading: "808s that sit in the mix" }) }]] } : { text: "Rewrote the hero heading for Low End Theory." }), sent)
      const out = await drain({ provider, model: "t", prompt, state: page(), page: "home", addable: ADDABLE_SECTIONS, selectedSectionId: selected ? "hero-1" : undefined, mustAct: "auto", intent: classifyIntent(prompt, { selected, bodySections: 2 }), readStore: async () => { reads++; return STORES.samples } } as ThemeAgentInput)
      return { ...out, sent, reads }
    }
    const named = await run("add a band under the hero that introduces us", "What is your business called?", ["Use my store name", "Something else"])
    check("\"What is your business called?\" is not shown", !named.events.some((e) => e.type === "question"))
    check("the store is read before the question is judged, once", named.reads === 1)
    const told = JSON.stringify(named.sent[1]?.turns ?? [])
    check("the model is told the name and handed the store with it", told.includes("it is called") && told.includes("Low End Theory") && told.includes("STORE, read for you just now"))
    check("and the run goes on to do the work", named.result.status === "succeeded" && named.result.ops.some((o) => o.kind === "update_section"), named.result.status)

    const fork = await run("feature one of my packs in the hero", "Which product should the hero show?", ["808 Vault Vol. 2", "Dusty Breaks", "Everything Bundle"], true)
    const shown = fork.events.find((e) => e.type === "question") as { options?: string[] } | undefined
    check("a real choice between the store's products is shown, with their names", !!shown && (shown.options ?? []).join("|") === "808 Vault Vol. 2|Dusty Breaks|Everything Bundle")

    const filler = await run("add a FAQ about shipping", "Which page should the shipping FAQ go on?", ["Home", "A new Shipping page", "Other", "Not sure"])
    const kept = filler.events.find((e) => e.type === "question") as { options?: string[] } | undefined
    check("and filler never reaches the card", !!kept && (kept.options ?? []).join("|") === "Home|A new Shipping page")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("\"You decide\" is an answer")
  // ═══════════════════════════════════════════════════════════════════════
  {
    check("the card's words are a skip", isSkipAnswer(SKIP_ANSWER) && SKIP_ANSWER === "You decide")
    check("so are a creator's own", ["up to you", "You choose.", "whatever you think", "no preference", "surprise me", "I don't mind", "Du entscheidest", "Você decide"].every(isSkipAnswer))
    check("an answer is not", ["Dusty Breaks", "the bundle, you decide the rest of the layout and make it darker please", "Home", "yes", ""].every((a) => !isSkipAnswer(a)))
    check("the note tells the model the decision is its own and to say what it chose", /do not want to decide/.test(skippedNote("Which product?")) && /which choice you made/.test(skippedNote("Which product?")) && /Do not ask anything else/.test(skippedNote("Which product?")))

    const sent: ProviderRequest[] = []
    const history = [
      { role: "user" as const, content: "feature one of my packs in the hero" },
      { role: "assistant" as const, content: "Which product should the hero show?\n- 808 Vault Vol. 2\n- Dusty Breaks\n- Everything Bundle" },
    ]
    const provider = deciding(
      (_r, n) =>
        n === 0
          ? { calls: [["ask_creator", { question: "Which pack, the bundle or the new one?", options: ["Everything Bundle", "808 Vault Vol. 2"], why: "", imageSectionId: "", imageBlockId: "", imageSetting: "" }]] }
          : n === 1
            ? { calls: [["update_section", { id: "hero-1", settingsJson: JSON.stringify({ heading: "Everything Bundle: every pack, one price" }) }]] }
            : { text: "The hero now features the Everything Bundle, since it holds every pack." },
      sent,
    )
    const out = await drain({ provider, model: "t", prompt: SKIP_ANSWER, state: page(), page: "home", addable: ADDABLE_SECTIONS, selectedSectionId: "hero-1", mustAct: "auto", history, intent: classifyIntent(SKIP_ANSWER, { selected: true, bodySections: 2 }), readStore: async () => STORES.samples } as ThemeAgentInput)
    check("the run that reads a skip is told so, with the question it skipped", firstTurn(sent).includes("THEY SKIPPED YOUR QUESTION") && firstTurn(sent).includes("Which product should the hero show?"))
    check("it has the store to decide from", firstTurn(sent).includes("Everything Bundle"))
    check("it may not ask again", !out.events.some((e) => e.type === "question") && JSON.stringify(sent[1]?.turns ?? []).includes("They skipped your last question"))
    check("and it owes the work: the hero is changed", out.result.status === "succeeded" && out.result.ops.some((o) => o.kind === "update_section"), out.result.status)

    const parts = read("components/website-builder/ask-parts.tsx")
    check("the card draws You decide after the answers, translated, and sends the one constant", /data-ask-skip=""/.test(parts) && /tt\("You decide"\)/.test(parts) && /onAnswer\(SKIP_ANSWER\)/.test(parts))
    check("not under an offer, and not once answered another way", /const canSkip = !question\.offer && \(!answered \|\| skipped\)/.test(parts))
    check("44px on a phone, like the answers", /data-ask-skip[\s\S]{0,700}phone \? "min-h-\[44px\]/.test(parts))
    check("every language has the words", ["de", "es", "fr", "it", "pl", "pt-BR"].every((l) => /"You decide": "[^"]+"/.test(read(`lib/i18n/catalog/${l}.ts`))))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("\"Make this section better\" knows whose section it is")
  // ═══════════════════════════════════════════════════════════════════════
  {
    for (const [niche, store] of Object.entries(STORES)) {
      const sent: ProviderRequest[] = []
      let reads = 0
      const prompt = "make this section better"
      await drain({ provider: deciding(() => ({ text: "Nothing." }), sent), model: "t", prompt, state: page(), page: "home", addable: ADDABLE_SECTIONS, selectedSectionId: "hero-1", mustAct: "auto", intent: classifyIntent(prompt, { selected: true, bodySections: 2 }), readStore: async () => { reads++; return store } } as ThemeAgentInput)
      const turn = firstTurn(sent)
      check(`${niche}: the store is in the first turn, read once before the model is asked`, reads === 1 && turn.includes(`STORE: ${store.storeName}`) && (store.products[0] ? turn.includes(store.products[0].title) : true), `reads ${reads}`)
      if (niche !== "samples") continue
      check("the open section is the model's to improve, in place", /They left what to improve to you/.test(turn) && /never removed, never replaced by another/.test(turn))
      check("it is no longer also told to change only what was asked and keep its words", !/Change only what they asked for: keep its type/.test(turn))
      check("nor to put another section in its place", !/put that in its place/.test(turn) && /IN PLACE: the open one/.test(turn))
      check("nor handed the notes for building a new section", !/Build a new section:/.test(turn) && !/then add_section and fill every block/.test(turn))
      check("the decide and act note is still there", /DECIDE AND ACT/.test(turn))
    }
    {
      const sent: ProviderRequest[] = []
      let reads = 0
      const prompt = "make it darker"
      await drain({ provider: deciding(() => ({ text: "Nothing." }), sent), model: "t", prompt, state: page(), page: "home", addable: ADDABLE_SECTIONS, selectedSectionId: "hero-1", mustAct: "auto", intent: classifyIntent(prompt, { selected: true, bodySections: 2 }), readStore: async () => { reads++; return STORES.samples } } as ThemeAgentInput)
      check("a change to the look alone still reads nothing", reads === 0)
    }
    const redesign = classifyIntent("make this section better", { selected: true, bodySections: 2 })
    check("a rethink with no section open may still replace one", /put that in its place/.test(intentGuidance(redesign)))
    check("a section asked to be made again is still made again", /MADE AGAIN, NOT ADJUSTED/.test(intentGuidance({ ...redesign, rebuild: true }, { inPlace: true })))
    const shape = { id: "hero-1", type: "hero_centered", name: "Hero", position: 1, total: 4 }
    check("a named change to the open section keeps the older words", /Change only what they asked for/.test(selectionGuidance({ aim: "edit", reason: "" }, shape, "x")))
    check("the build notes still reach a request for a new section", /Build a new section:/.test(skillContext("build a new section for my drum kit")) && skillContext("make this section better", { editing: true }).indexOf("Build a new section:") < 0)
    check("pitfalls are named as mistakes, not run in as advice", /Mistakes to avoid: A whole page written as one section\./.test(skillContext("build a new section for my drum kit")))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("What the store sells decides what kind of site it is")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const kind = (prompt: string, store: StoreFacts) => matchArchetypesForStore(prompt, describeStore(store), "", 2).map((a) => a.id)
    check("the store's description holds Storelib's own instructions, whose words say fashion (what was matched before)", /\bcollection\b/.test(describeStore(STORES.ebook)) && matchArchetypes(describeStore(STORES.ebook).split("\n").filter((l) => /^BIND/.test(l)).join("\n"), 1)[0]?.id === "luxury_fashion")
    check("a sample pack shop is a digital product shop", kind("make me a website", STORES.samples)[0] === "digital_products")
    check("so is a Notion template shop, and an ebook", kind("make me a website", STORES.notion)[0] === "digital_products" && kind("make me a website", STORES.ebook)[0] === "digital_products")
    check("a course is a course", kind("make me a website", STORES.course)[0] === "course")
    check("a clothing store called KURB CLUB is apparel, not a night club", kind("make me a website", STORES.streetwear)[0] === "apparel", kind("make me a website", STORES.streetwear).join(","))
    check("a store with nothing to sell yet is read from the words alone", kind("make me a website for my coaching business", STORES.coach)[0] === "coach" && kind("make me a website", STORES.coach).length === 0)
    check("the request's own words still come first", kind("make me a website for my streetwear brand", STORES.samples)[0] === "apparel")
    check("in words: sample packs, drum kits and presets, Notion templates, Lightroom presets", ["a website for my sample packs", "a website for my drum kits and presets", "a website for my Notion templates", "a site for my Lightroom presets", "a website for my ebook"].every((p) => matchArchetypes(p, 1)[0]?.id === "digital_products"))
    check("a wedding photographer is still a photographer, a SaaS still a SaaS", matchArchetypes("a portfolio for my wedding photography", 1)[0]?.id === "photographer" && matchArchetypes("a landing page for my SaaS app", 1)[0]?.id === "saas")
    const own = storeOwnWords(describeStore(STORES.samples))
    check("only the store's name and product titles are read", own.words.includes("Low End Theory") && own.words.includes("Dusty Breaks") && !/collection|picker|BIND/i.test(own.words) && own.kinds.join(",") === "digital,digital,digital", JSON.stringify(own))
    check("the planner reads it the same way", archetypesFor("make me a website", describeStore(STORES.samples), "")[0]?.id === "digital_products")
    check("what was decided before is kept: a remembered archetype wins over the store", matchArchetypesForStore("make it better", describeStore(STORES.samples), JSON.stringify({ v: 1, archetype: "music", brand: { name: "x" } }), 1)[0]?.id === "music")
    check("the memory's field names are not words about the business", matchArchetypesForStore("make it better", describeStore(STORES.samples), JSON.stringify({ v: 1, brand: { name: "Low End Theory" }, palette: {} }), 1)[0]?.id === "digital_products")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("\"Code a new section\" is written for the store, and an open request is built")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const system = writeSectionSystem()
    check("too vague is no longer a reason to answer instead of build", !/too vague/.test(system) && !/far too vague/.test(planRequest(false)))
    check("an open request is decided from the store and the page", /A SHORT OR OPEN REQUEST IS STILL A REQUEST/.test(system) && /Never answer one with a question/.test(system) && /THE STORE and THE PAGE/.test(system))
    check("a greeting or a question is still answered in words", /THE ONE EXCEPTION/.test(system) && /REPLY:/.test(system))
    const note = storeNote(describeStore(STORES.samples))
    check("the store note says to write for this business and never type a price", /WRITE FOR THIS STORE/.test(note) && /never typed into a default/.test(note) && note.includes("808 Vault Vol. 2"))

    const sent: ProviderRequest[] = []
    const plan = "NAME: Good list\nELEMENTS:\n- a heading\n- a list of what is inside\nBUILD:\n- a split layout"
    let n = 0
    const provider = { id: "scripted", async complete(request: ProviderRequest) { sent.push(JSON.parse(JSON.stringify({ ...request, signal: undefined }))); const text = n++ === 0 ? plan : GOOD; return { text, toolCalls: [], raw: [], usage: { inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1 }, stop: "done" as const } } }
    const written = await writeSection({ provider, model: "m", prompt: "code a new section", takenTypes: [], takenNames: [], review: false, userAsked: true, store: describeStore(STORES.samples) })
    const opening = firstTurn(sent)
    check("the writer's first turn holds the store: its name, its products, its prices", opening.includes("THE STORE THIS SECTION IS FOR") && opening.includes("Low End Theory") && opening.includes("Everything Bundle") && opening.includes("59.00"))
    check("before the request, so the request is read in its light", opening.indexOf("THE STORE THIS SECTION IS FOR") < opening.indexOf("REQUEST\ncode a new section"))
    check("and a bare \"code a new section\" comes back as a section", written.ok === true, JSON.stringify(written).slice(0, 200))
    const bare: ProviderRequest[] = []
    n = 0
    await writeSection({ provider: { ...provider, async complete(request: ProviderRequest) { bare.push(JSON.parse(JSON.stringify({ ...request, signal: undefined }))); const text = n++ === 0 ? plan : GOOD; return { text, toolCalls: [], raw: [], usage: { inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1 }, stop: "done" as const } } }, model: "m", prompt: "a list", takenTypes: [], takenNames: [], review: false })
    check("a caller with no store sends what it sent before", !firstTurn(bare).includes("THE STORE THIS SECTION IS FOR"))
    const route = read("app/api/website-builder/themes/[installId]/sections/code/route.ts")
    check("the route reads the store through the creator's own client and hands it over", /readStoreFacts\(supabase, \(creator as \{ id: string \}\)\.id\)\.catch\(\(\) => null\)/.test(route) && /store: storeFacts \? describeStore\(storeFacts\) : undefined/.test(route))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
