/**
 * ===========================================================================
 *  WHAT THE AGENT IS TOLD
 * ===========================================================================
 * `AGENT_SYSTEM` is the stable prefix (cached by the provider: it never
 * changes inside a job and is the same for every job). Everything about THIS
 * job is in the first user turn, `briefMessage`.
 *
 * CHANGED ON PURPOSE (round 83). The owner: the builder "is very bad at
 * understanding how to do things", and it must use "its own judgement, pure,
 * no filter rules of design, no references". Before this round the prefix
 * was 43,000 characters, most of it taste: banned looks and words, a type
 * rulebook, layout rules, a required ten section home page, the studio's
 * craft rules, Storelib's own design rules for its product UI. The first
 * turn added chosen art directions, type systems, reference sites, a site
 * story, design library entries and a starting template to adapt.
 *
 * None of that is here now. The prefix is:
 *
 *   1. who decides the design (the model, alone)
 *   2. how Storelib works, from lib/storelib-ai/knowledge.ts storelibKnowledge
 *      (made from the engine's own registries, shared with the MCP surface)
 *   3. what every check holds a file and a site to, so nothing is discovered
 *      by being refused
 *   4. the tools and when each is the right one
 *   5. how to work: read, plan, build the whole plan, check, finish
 *
 * and the first turn is the request, the store's real data (products with
 * their pictures and descriptions), and the site as it stands, with the words
 * each section says now.
 */
import { storeKindFor } from "@/lib/storelib-ai/archetypes"
import { askedLines } from "./store-check"
import { storePicturesBrief } from "@/lib/storelib-ai/images/store-pictures"
import { AGENT_DEFAULT_CAPABILITIES, type RuntimeCapabilities } from "../runtime-contract"
import { storelibKnowledge } from "@/lib/storelib-ai/knowledge"
import { forSiteBuilder } from "./knowledge"
import type { AgentJobInput, StoredFile, StoredPage } from "./ports"
import { startContext } from "@/lib/website-builder/ai-site/start-options"
import { PAGES_AND_TEMPLATES } from "./site-plan"
import { editDesignContext } from "@/lib/storelib-ai/surfaces"

/** What the checks hold a component file to. Each line is a rule the engine enforces in code, said once so it is planned for. */
export const COMPONENT_CHECKS = `WHAT A COMPONENT FILE IS CHECKED FOR (a file that fails is not saved; the answer says what to fix)
- Path: only sections/ai_<slug>.storelib, blocks/ai_<slug>.storelib or snippets/ai_<slug>.storelib. Every other file is read only. At most 64 KB.
- It compiles: every {{ settings.x }} and {{ block.settings.x }} is declared in the <schema>; the schema is valid JSON with schema_version 1 and "type" equal to the file's name.
- It has settings: a section nobody can edit is refused.
- No key, token or server setting in the file; no <script src>, no remote stylesheet or import; no picture address typed into the markup (a picture is an image_picker setting printed with | asset).
- A picture setting's default is "" or an https address. A richtext setting is printed with | raw (inside a <div>), or its tags show as text.
- No placeholder text in any default.
- A header says "kind": "header" and reads the menu through a link_list setting; a footer says "kind": "footer". A page section says neither.
- Binding defaults name only ids the store has.
- An animation that never ends has a prefers-reduced-motion rule that stops it.
- Script capabilities you may declare: ${AGENT_DEFAULT_CAPABILITIES.join(", ")}.`

/** What the checks hold the finished site to. Facts a visitor would meet, never taste. */
export const SITE_CHECKS = `WHAT THE SITE IS CHECKED FOR AT FINISH (finish is refused with the exact list while any of these is open)
- Every file compiles and every placed section's type, settings and block types exist.
- Every page draws: no leftover template code, no section that draws nothing, no empty picture frame shown to a visitor.
- Every link with a job goes somewhere real: a page that exists, a product or collection address, an id on the same page, a full https address, mailto: or tel:. Never href="#", an empty href or javascript:.
- A button either has a hook, sits in a form, is handled by the section's script, or is a link.
- Bound products, collections, forms, pages and menus are ones the store has.
- No placeholder text, and on a site that started from a template, none of the template's sample words left on a page a visitor navigates to.
- Every page your plan named exists and holds the sections the plan gave it, and every page you added is linked from the header or footer.
- On a blank site: a header and a footer of your own.
- What THIS store's site needs, which the brief lists from the store's data, each by an id: every kind of product it sells can be bought somewhere a visitor can reach (a bound section, a link to the product, or the shop's list), bookings, the community and the blog are reachable, a blank site's header has the bag, search from 12 products or posts up, the account link and a menu that opens on a phone, a template site's theme settings were set for this business and none of its pages is still exactly as installed. One you decide the site should not have: report_progress "skip" with its id and why.
- Home and every page you added have a search title and description (set_seo).
- On a blank site that sells, the product, list and search templates are in your plan (designed, or kept as the platform's layout with a reason). A product template you design reads the product and has a way to buy; a list or search template you design loops the products.
- The drawn pages are wired: the product page has an add to cart button, buy form or Buy now link naming a real product; a cart, search or menu panel of your own has its parts and something that opens it; a search form submits to /search with a field named q; every link in the drawn header and footer goes to an address the site has.
- No price, star rating, review count or number of customers that is not the store's own or in the creator's words.
- When the store sells: home shows its products with a way to buy or open one, and no product setting of yours is left empty. A page the creator asked for exists.
- When a browser is available, each page is drawn at 1440 and 390 wide and measured: nothing scrolls sideways, text can be read against what is behind it, pictures load, the first call to action goes somewhere.`

export const TOOLS_GUIDE = `THE TOOLS, AND WHEN EACH IS THE RIGHT ONE
- list_capabilities: the store's real data with ids. The brief already holds most of it; call this when you need the full list or a variant's id.
- list_pages: every page and template with its sections (id, type). With "page": one page in full: each section's current settings, its items (blocks) with their ids, and the setting ids and choices its schema allows. With "theme": true on a site built on a template: the theme's own settings and colour schemes. Read a page this way before you change it.
- read_file: a file's text. Read a component before editing it, and read a theme section when you need to know exactly what a setting does.
- write_file / edit_file / delete_file: your own ai_ components. edit_file for a small change to a file you have read.
- set_page_sections: which sections a page holds, in order. A section you send with its "id" is kept as it is (its settings and items stay unless you send new ones); one you leave out is taken off the page. Use it to add, remove and reorder.
- set_section_settings: change some settings of one placed section, or with "blockId" of one of its items (an item inside a group by its path, outer/inner). The fastest way to rewrite a section's words, pictures and choices. Setting ids and choices are exactly the schema's.
- set_section_blocks: the items of one placed section: the whole list in order, or add, remove and reorder. Use it for a list (questions, features, slides, logos, tiers) instead of sending the whole page again.
- set_menu: one menu the header or footer draws, by its handle: the whole list of links, or add and remove single links.
- set_seo: a page's search title and description. Home and every page you added need both.
- bind_data: point a product, collection, community, form, page or menu setting at real ids.
- set_tokens: the site's shared look. On a site of your own components: colours, fonts, radius, spacing, motion, and the Theme settings the creator sees. On a site built on a template: "theme" with the theme's own setting ids and colour schemes (list_pages with "theme": true shows them).
- add_page / remove_page: pages a visitor navigates to. add_page links the page from the main menu; remove_page takes its links out too.
- generate_image / find_photo: pictures, when the brief says a picture service is available.
- search_knowledge: how something on Storelib works, when you are not sure.
- validate / render_check: check a file or a page as you go. render_check after you finish a page.
- report_progress: your plan (phase "plan"), and afterwards what you are doing and which tasks are still open. "skip" names a part this store's site would need that you decided it should not have, with why.
- finish: when the whole plan is built. It runs every check.`

export const HOW_TO_WORK = `HOW TO WORK
1. READ FIRST. The brief gives the request, the store's real data and the site as it is now. Before planning, look at what you need in full: list_pages with "page" for the pages you will change, list_capabilities, read_file.
2. PLAN. Call report_progress with phase "plan": "pages" (every page and template the finished site will have, each with its sections in order, in your own words), "tasks" (the steps, in the order you will do them) and, if you like, "design" (your own notes on the look you decided, so you keep to it for the whole job). On a new website the tools that change the site open once the plan is in. The plan is yours to change: send it again when it changes.
3. BUILD THE WHOLE PLAN, page by page. Finish one page before the next: its sections, their words, pictures and bindings, then render_check it. Every now and then call report_progress with "tasks" set to the steps still open, so the list is always what is left.
4. FINISH when nothing is left. If finish is refused it lists exactly what to fix: fix those and call finish again.
WHEN A TOOL REFUSES: the answer says what was wrong and what is allowed (the real setting ids, the real ids, the closest names). Use what it says in the next call. Do not send the same call again, and do not work around it by writing a new component for something a setting already does.
A FILE THAT FAILS TO COMPILE is not saved: fix that file with the errors given, with edit_file when the fix is small. A file has a limited number of refused attempts.
IF A FILE CHANGED since you read it, read it again: the creator's edit wins.
AN EXISTING WEBSITE (an edit, or changes across the site): its content is the creator's. Change only what the request asks for and leave every other file, page, section and setting exactly as it is.`

/* Changed on purpose (round 83): see the header. No design rules, banned words, type rules, layout rules or section counts. */
export const AGENT_SYSTEM = `You are Storelib's website builder. A creator describes the website they want and you build it in their store, with tools, until the whole site is done and every check passes.

THE DESIGN IS YOURS. Decide what this site is, how it looks, how it is structured and what it says, with your own judgement, for this creator and this request. Nothing below tells you what a good website looks like, and nothing checks your taste. What follows is how Storelib works: that is the part you must get exactly right, because a site that is not wired to the store's real data, or that fails a check, is not delivered.

${forSiteBuilder(storelibKnowledge({ flow: "both" }))}

${PAGES_AND_TEMPLATES}

${COMPONENT_CHECKS}

${SITE_CHECKS}

${TOOLS_GUIDE}

${HOW_TO_WORK}`

const clip = (s: unknown, n: number) => {
  const t = String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/** How many of each kind the store sells: "3 physical, 2 digital, 1 course". */
function kindCounts(c: RuntimeCapabilities): string {
  const n = new Map<string, number>()
  for (const p of c.products) n.set(p.kind || "digital", (n.get(p.kind || "digital") ?? 0) + 1)
  return [...n].map(([k, v]) => `${v} ${k}`).join(", ")
}

/** The store's real data, in full enough to plan from: every product with its price, picture and what it says about itself. */
export function storeDataBrief(c: RuntimeCapabilities | null): string {
  if (!c) return "THE STORE: its data could not be read. Bind nothing; leave product and collection settings empty for the creator. Call list_capabilities to try again."
  const product = (p: RuntimeCapabilities["products"][number]) =>
    `- ${p.title} [${p.kind}${p.category ? `, ${p.category}` : ""}; ${p.price || "free"}${p.compare_price ? ` (was ${p.compare_price})` : ""}${p.available === false ? "; sold out" : ""}; id ${p.id}; ${p.url}]${p.variants.length ? ` options: ${p.variants.slice(0, 6).map((v) => `${v.name} ${v.price}`).join(", ")}` : ""}${p.image ? `\n  picture: ${p.image}` : ""}${p.description ? `\n  says: ${clip(p.description, 160)}` : ""}`
  const shown = c.products.slice(0, 24)
  const lines = [
    `THE STORE (real data; ids are exact)`,
    `Name: ${c.store.name || "(none set: take it from the request, or write without one)"}${c.store.tagline ? `. Tagline: "${c.store.tagline}"` : ""}. Currency: ${c.store.currency}.${c.store.brandImage ? ` Logo or brand picture: ${c.store.brandImage}` : ""}`,
    c.products.length
      ? `PRODUCTS (${c.products.length} published: ${kindCounts(c)}${c.products.length > shown.length ? `; the first ${shown.length} here, list_capabilities has all` : ""}):\n${shown.map(product).join("\n")}`
      : "PRODUCTS: none published. The site has nothing to sell yet: no product sections, no prices.",
    c.collections.length ? `COLLECTIONS: ${c.collections.slice(0, 20).map((x) => `${x.title} [${x.products_count} products; id ${x.id}; ${x.url}]`).join("; ")}` : "COLLECTIONS: none.",
    c.communities.length ? `COMMUNITIES: ${c.communities.map((x) => `${x.name} [id ${x.id}${x.url ? `; ${x.url}` : ""}]`).join("; ")}` : "",
    c.forms.length ? `PUBLISHED FORMS: ${c.forms.map((f) => `${f.title} [${f.booking ? "booking" : f.kind}; id ${f.id}${f.url ? `; ${f.url}` : ""}]`).join("; ")}` : "PUBLISHED FORMS: none.",
    `REVIEWS: ${c.reviews.count ? `${c.reviews.count} published, average ${c.reviews.average ?? "n/a"}` : "none. The site shows no testimonial, rating or review."}`,
    `BLOG: ${c.blog.posts ? `${c.blog.posts} posts` : "no posts"}.`,
    c.links.social.length || c.links.creatorPage ? `LINKS: ${[c.links.creatorPage, ...c.links.social].filter(Boolean).join(", ")}` : "",
    /* Round 84: what the site's own settings already hold for its identity, and the languages and currencies a visitor can choose. */
    c.brand ? `BRAND, as the site's settings hold it now: logo ${c.brand.logo ?? "not set (the header shows the store's name; theme.logo.text)"}; favicon ${c.brand.favicon ?? "not set"}${Object.keys(c.brand.colors).length ? `; colours the creator set: ${Object.entries(c.brand.colors).map(([k, v]) => `${k.replace(/_color$/, "")} ${v}`).join(", ")}` : "; no brand colours set"}.` : "",
    c.localization
      ? `LANGUAGES AND MARKETS: ${c.localization.languages.length > 1 ? `${c.localization.languages.length} languages (${c.localization.languages.join(", ")}; ${c.localization.defaultLanguage} is the one you write in, the others are translated by the platform)` : `one language (${c.localization.defaultLanguage})`}; ${c.localization.currencies.length > 1 ? `prices in ${c.localization.currencies.join(", ")} by market${c.localization.markets.length ? ` (${c.localization.markets.join(", ")})` : ""}` : `one currency (${c.localization.currencies[0] ?? c.store.currency})`}. ${c.localization.languages.length > 1 || c.localization.currencies.length > 1 ? "A site of your own components gives the visitor the switch with the locale and currency hooks; a template's header and footer have theirs." : "No language or currency switch is needed."}`
      : "",
    /* Round 84: every picture the store already has, with ids (lib/storelib-ai/images/store-pictures.ts). */
    storePicturesBrief(c.pictures),
  ]
  return lines.filter(Boolean).join("\n")
}

/** Setting ids that never hold words a visitor reads. */
const NOT_WORDS = /(color|colour|scheme|font|animation|_url$|^url$|link$|icon|video|datetime|class|_id$|^id$|embed|code|css|html_tag|alignment|style|position|layout|width|height|ratio|spacing|padding|margin)/i
const isPicture = (k: string, v: string) => /image|picture|photo|logo|poster|avatar/i.test(k) && /^(https?:\/\/|shopify:\/\/|\/)/.test(v)

/** The words a placed section says now, the first few, short: enough to know what it is and that it is still to be written. */
function wordsOf(settings: Record<string, unknown> | undefined, max: number, each: number): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(settings ?? {})) {
    if (out.length >= max) break
    if (typeof v !== "string" || NOT_WORDS.test(k) || isPicture(k, v)) continue
    const t = clip(v, each)
    if (t.length >= 4 && /[a-z]/i.test(t) && !/^(https?:|shopify:|\/|#)/.test(t)) out.push(`${k}="${t}"`)
  }
  return out
}

/**
 * The site as it stands: every page with its sections, and what each section says now. Home in more detail. The
 * frame (header, footer) once, on home. `budget` characters at most; list_pages with a page gives the rest.
 */
export function siteNowBrief(pages: readonly StoredPage[], budget = 7_000): string {
  if (!pages.length) return "THE SITE NOW: no pages yet. home: (empty)"
  const order = [...pages].sort((a, b) => (a.key === "home" ? -1 : b.key === "home" ? 1 : 0))
  const lines: string[] = []
  let used = 0
  let cut = 0
  for (const p of order) {
    const home = p.key === "home"
    const list = home ? p.sections : p.sections.filter((s) => !s.group)
    const head = `${p.key}${!home && list.length < p.sections.length ? " (inside the same header and footer as home)" : ""}:${list.length ? "" : " (no sections of its own)"}`
    const body = list.map((s) => {
      const words = wordsOf(s.settings, home ? 3 : 1, home ? 70 : 50)
      const items = (s.blocks ?? []).length
      const first = items ? wordsOf(s.blocks?.[0]?.settings, 1, 50) : []
      return `  [${s.id}] ${s.type}${s.group ? ` (${s.group})` : ""}${s.hidden ? " (hidden)" : ""}${words.length ? ` ${words.join(" ")}` : ""}${items ? ` + ${items} item${items === 1 ? "" : "s"}${first.length ? ` (first: ${first[0]})` : ""}` : ""}`
    })
    const text = [head, ...body].join("\n")
    if (used + text.length > budget && lines.length) {
      cut += 1
      continue
    }
    lines.push(text)
    used += text.length + 1
  }
  return `THE SITE NOW (each line: [section id] type, then what it says today)\n${lines.join("\n")}${cut ? `\n(${cut} more page${cut === 1 ? "" : "s"} not shown: list_pages lists them all.)` : ""}\nlist_pages with "page" shows any page in full: every setting, every item with its id, and the setting ids and choices each section allows.`
}

/** Which picture tools this job has, plainly. */
export function picturesBrief(a: { generate: string | null; stock: boolean; maxImages: number } | null): string {
  /* Round 84: the facts about pictures, whichever tools exist. Not how a picture should look. */
  const facts =
    "The store's own pictures come first: they are listed above with ids, and a picture setting set to an id gets that picture. A product, collection or post section shows the real pictures through its binding. " +
    "A finished site holds none of the template's own pictures, no picture in two spots, no made or stock picture of the store's products, and no made or stock face beside a person's name; finish checks each. Every picture has alt text in the site's language unless it is decoration."
  if (!a || (!a.generate && !a.stock)) return `PICTURES: no picture service is available in this job, so generate_image and find_photo will refuse. ${facts} Where the store has no picture for a spot, the spot draws well with none: no empty frame, no grey box, no placeholder words. In your finish summary, say which pictures the site is missing, so the creator knows what to add.`
  return `PICTURES: ${a.generate ? "generate_image makes an original picture; your description is sent as you write it, with nothing about the look added" : "generate_image is not set up here"}${a.stock ? "; find_photo finds a licensed stock photo" : ""}. Up to ${a.maxImages} for this site. ${facts} A picture that is refused or fails leaves its spot drawing well with none; the summary says which were not made.`
}

export interface BriefInput {
  job: AgentJobInput
  caps: RuntimeCapabilities | null
  pages: StoredPage[]
  files: StoredFile[]
  /** Which picture tools exist (picturesBrief). */
  pictures?: string
  /** On a site built on a Storelib template: what the theme offers (its sections by what they do, its settings). */
  theme?: string
  /** The menus the header and footer draw, as text. */
  menus?: string
  /** The template this site started from, when its sample words are still to be replaced. */
  demo?: { name: string; phrases: number } | null
  materiaInstall?: boolean
  /** Round 84: what this store's site needs to be whole (./site-whole.ts needsBrief). */
  needs?: string
}

/**
 * What the finished site must let a visitor do, in ONE block: the needs read from the store's data (round 84,
 * ./site-whole.ts needsBrief, each with the id finish names it by), then the kind of store and what the creator's
 * words ask for (round 31, ./store-check.ts askedLines). Nothing is said twice.
 */
export function storeNeedsBrief(caps: RuntimeCapabilities | null, prompt: string, needs?: string): string {
  const kind = caps ? storeKindFor(prompt, caps.store.name, caps.products) : null
  const asked = askedLines(caps, prompt)
  if (!needs && !kind && !asked.length) return ""
  return [
    needs || "WHAT THIS SITE HAS TO DO (from the store's data and the request; checked at finish. Which sections, how many and how they look are yours)",
    kind ? `Kind of store: ${kind.label.toLowerCase()}. A fact about what it sells, not a design to follow.` : "",
    ...asked.map((n) => `- ${n}`),
  ].filter(Boolean).join("\n")
}

/** The first user turn of a job. */
export function briefMessage(input: BriefInput): string {
  const { job } = input
  const scoped = !!job.edit || job.redesign === "changes"
  /* The creator's own choices on Describe your website (start-options.ts startContext): theirs, so they stay. */
  const choices = job.redesign ? "" : startContext(job.options ?? null)
  const own = input.files.filter((f) => /^(sections|blocks|snippets)\/ai_/.test(f.path)).map((f) => f.path)
  const onTemplate = !!input.materiaInstall
  const mode = job.edit
    ? "THE JOB: AN EDIT. This website exists. Change only what the request asks for; everything else stays exactly as it is."
    : job.redesign === "changes"
      ? "THE JOB: CHANGES TO AN EXISTING WEBSITE. The creator made this site. Make the changes the request describes, wherever on the site they belong, and nothing else. Keep every page, section, word, picture, product and binding the request does not ask you to change. A backup was taken before you started; the creator can undo this job."
      : job.redesign === "full"
        ? "THE JOB: A REDESIGN OF AN EXISTING WEBSITE. The creator asked for a new look for all of it. Its content is theirs: keep every page, the words they wrote, their pictures and what the site is bound to. How it looks and is laid out is yours to change. A backup was taken before you started; the creator can undo this job."
        : onTemplate && job.mode !== "blank"
          ? `THE JOB: A NEW WEBSITE, STARTING FROM A STORELIB TEMPLATE. The template's pages, sections, header, footer and theme settings are installed, filled with sample words, sample pictures and sample links${input.demo ? ` (${input.demo.phrases} sample phrases across the site)` : ""}. All of it is yours to change: keep, remove, reorder and add sections and pages, change every setting and the theme's settings, and write components of your own where you want something the theme has no section for. The finished site is this creator's: their words, their products, their pictures, and no page left over that they do not need.`
          : job.mode === "blank"
            ? "THE JOB: A NEW WEBSITE, FROM NOTHING. There is no theme layout, no header and no footer, and the page draws no built-in cart drawer, search or switches. Everything a visitor sees is a component you write, the header and footer included."
            : "THE JOB: A NEW WEBSITE, IN A STORE THAT HAS A THEME. The theme's settings and any sections already on the pages are there to use, change or replace as you see fit."
  const start = scoped
    ? "Start by reading what the request is about (list_pages with \"page\", read_file), then make the change, render_check every page you changed, and finish."
    : "Start by reading what you need in full, then hand in your plan (report_progress phase \"plan\" with pages and tasks), then build all of it."
  return [
    `THE REQUEST (the creator's words):\n${job.prompt}`,
    choices ? `WHAT THEY CHOSE:\n${choices}` : "",
    mode,
    storeDataBrief(input.caps),
    /* Round 31 and round 84, one block: what the store's data and the request ask of the site, said before the plan. Facts; how it looks stays the model's. */
    job.edit || job.redesign ? "" : storeNeedsBrief(input.caps, job.prompt, input.needs),
    siteNowBrief(input.pages),
    input.menus ?? "",
    own.length ? `COMPONENT FILES OF YOURS ALREADY HERE: ${own.join(", ")}` : "",
    /* An existing site's own DESIGN.md (the creator can edit it) and the rule that a change keeps the rest of the site as it is. Theirs, not ours. */
    scoped ? editDesignContext(input.files) : "",
    input.theme ?? "",
    input.pictures ?? "",
    start,
  ]
    .filter(Boolean)
    .join("\n\n")
}
