/**
 * ===========================================================================
 *  storelib_reference: WHAT STORELIB IS, READ FROM THE CODE THAT RUNS IT
 * ===========================================================================
 * A model connected from outside knows only what the server tells it. It was
 * told the workflow and the edges, and to find the rest in a guide that
 * answered with the whole developer hub in one call. So it guessed: at what
 * a template can read, at what a setting type is called, at which attribute
 * opens the cart.
 *
 * These are the facts, one short topic each, and every list in them is read
 * from the registry the engine itself uses:
 *
 *   template data     the compiler's own roots (storelib/compile.ts), the
 *                     shop and routes objects (globals.ts), scheme colours
 *   setting types     the control registry (controls/registry.ts)
 *   filters           the template's filter table (storelib/template.ts)
 *   storefront hooks  STOREFRONT_HOOKS (website-builder/storefront-hooks.ts)
 *   liquid objects    built by calling compat/objects.ts on a sample, for a
 *                     theme imported from Shopify
 *   limits            LIMITS (storelib-theme/types.ts)
 *
 * and the task topics are lib/storelib-ai/knowledge.ts, which imports its
 * lists from the compiler too. Nothing here is a second account that could
 * fall behind: a root, a control or a hook added to the engine is in the
 * next answer.
 *
 * NO DESIGN RULES. This says what exists and how it is wired. How a section
 * looks is the agent's to decide.
 *
 * Pure. tests/external-ai-r83.test.ts reads every topic.
 */
import { CONTEXT_ROOTS } from "@/lib/storelib-theme/storelib/compile"
import { FILTER_NAMES, EMBED_ALLOWED } from "@/lib/storelib-theme/storelib/template"
import { CAPABILITIES } from "@/lib/storelib-theme/storelib/script"
import { CONTROLS, CONTROL_TYPES, SHOPIFY_TYPE_ALIASES, UNSUPPORTED_TYPES } from "@/lib/storelib-theme/controls/registry"
import { SCHEME_COLOR_KEYS, SCHEME_CSS_VARS } from "@/lib/storelib-theme/color-schemes"
import { SITE_ROUTES, shopObject } from "@/lib/storelib-theme/globals"
import { LIMITS, MAX_BLOCK_DEPTH } from "@/lib/storelib-theme/types"
import { STOREFRONT_HOOKS } from "@/lib/website-builder/storefront-hooks"
import { collectionObject, linklistObject, productObject, SHOPIFY_ROUTES } from "@/lib/storelib-theme/compat/objects"
import * as knowledge from "@/lib/storelib-ai/knowledge"
import { PAGE_OP_NAMES } from "./page-ops"

export interface ReferenceTopic {
  id: string
  /** One line for the index. */
  about: string
  text: () => string
}

/**
 * What each root a template may read is. Keyed by the compiler's own list:
 * a root it gains shows here as "see storelib_guide" until it is described,
 * and tests/external-ai-r83.test.ts fails on that, so the two stay together.
 */
const ROOT_NOTES: Record<string, string> = {
  settings: "this section's own settings by id, as declared in its <schema>. settings.x and section.settings.x are the same value.",
  blocks: "this section's blocks in order. Loop {% for block in blocks %}; each has block.id, block.type and block.settings.<id>.",
  section: "the instance: section.id (unique on the page, build element ids from it), section.type, section.settings, section.blocks.",
  theme: "Theme settings: theme.logo (.url .width .mobile_url .text), theme.buttons, theme.layout, theme.animation, theme.typography, theme.schemes, theme.settings.<id>.",
  scheme: "the colours of the scheme this section is on, by key (see topic color-schemes).",
  page: "the page being drawn: page.template, page.in_editor (true only in the builder), page.product on a product page, page.collection on a collection page, page.query and page.filters on search and shop pages.",
  products: "the store's published products, shaped like blocks: {% for block in products limit: 8 %} with block.id and block.settings.<field>. storelib_read_data kind \"products\" lists the real ones and every field.",
  product: "the product of a product page (the same fields as page.product). Null on other pages.",
  collections: "the store's collections by handle: collections['summer'].products.",
  collection: "the collection of a collection page: .title, .handle, .description, .image, .url, .products.",
  shop: "the store itself (fields below).",
  routes: "the addresses every Storelib website answers (list below). Print through | url.",
  customer: "the signed-in visitor on the account page, null everywhere else. Never assume one.",
  wishlist: "the visitor's saved products on pages that show them, null on cached pages.",
  creator: "the person or brand behind the store: creator.name, creator.avatar, creator.bio.",
  request: "the request: request.path, request.locale, request.design_mode.",
  reviews: "Storelib Reviews when the store has it on: reviews.here for this product, reviews.all for the store.",
  words: "the storefront's own interface words in the site's language (words.add_to_cart and the like).",
  blog: "the site's blog on any page: blog.articles, blog.recent, blog.featured, blog.categories (topic blog has the fields).",
  article: "the post of a blog post page (topic blog).",
  forloop: "inside a loop: forloop.index, .index0, .first, .last, .length.",
}

function templateData(): string {
  const roots = [...CONTEXT_ROOTS]
  const shop = Object.keys(shopObject({}))
  return [
    "WHAT A SECTION TEMPLATE CAN READ. These are the only root names the compiler accepts; any other name is a compile error with its line.",
    ...roots.map((r) => `- ${r}: ${ROOT_NOTES[r] ?? "see storelib_guide page \"dynamic-values\"."}`),
    "",
    `shop fields: ${shop.join(", ")}. shop.socials is a list of { key, label, url }.`,
    `routes: ${Object.keys(SITE_ROUTES).join(", ")}.`,
    "",
    "Every settings.<id> and block.settings.<id> the template reads must be declared in the <schema> beside it. storelib_compile checks a file without saving it.",
    "Live data for THIS site (products, collections, menus, pages, blog, theme settings, colour schemes) comes from storelib_read_data, each with the template lines that read it.",
  ].join("\n")
}

function settingTypes(): string {
  const lines = CONTROL_TYPES.map((t) => {
    const c = CONTROLS[t]
    const extra = c.accepts.length ? ` Also reads: ${c.accepts.join(", ")}.` : ""
    return `- ${t}: ${c.description.replace(/\s+/g, " ").trim()} Holds ${c.value === "none" ? "no value" : `a ${c.value.replace(/_/g, " ")}`}${c.responsive ? ", per breakpoint with \"responsive\": true" : ""}.${extra} Example: ${JSON.stringify(c.example)}`
  })
  const aliases = Object.entries(SHOPIFY_TYPE_ALIASES).map(([from, to]) => `${from} is read as ${to}`)
  const refused = Object.keys(UNSUPPORTED_TYPES)
  return [
    `SETTING TYPES a <schema> may declare (${CONTROL_TYPES.length}). Each setting is { "type", "id", "label", "default"? } plus what its type reads.`,
    ...lines,
    aliases.length ? `\nNames from the common store theme format that are accepted: ${aliases.join("; ")}.` : "",
    refused.length ? `Not setting types here, and refused: ${refused.join(", ")}. Repeated content is blocks; a colour scheme is picked with color_scheme.` : "",
    `A schema holds at most ${LIMITS.settingsPerSchema} settings.`,
  ]
    .filter(Boolean)
    .join("\n")
}

function hooks(): string {
  const all = Object.values(STOREFRONT_HOOKS)
  return [
    "STOREFRONT HOOKS: attributes the page itself makes work, with no script in the section. Put them on the element named.",
    "Open the built-in drawers: data-storelib-cart (cart), data-storelib-search (search), data-storelib-menu=\"{{ settings.menu.handle }}\" (menu; data-storelib-menu-from left, right or top). data-storelib-cart-count shows the number in the cart.",
    "Add to cart: data-storelib-add-to-cart=\"{{ block.id }}\" on a button inside the products loop (topic own-cart has the data- attributes it reads).",
    "A panel of the section's own (cart, menu, search) replaces the built-in one when it is marked data-storelib-cart-panel, data-storelib-menu-panel or data-storelib-search-panel.",
    "An email box: <form data-storelib-form=\"subscribe\"> with an input named email (topic forms).",
    `Every hook the storefront reads: ${all.join(", ")}.`,
  ].join("\n")
}

function colourSchemes(): string {
  return [
    "COLOUR SCHEMES. A site has named schemes (storelib_read_data kind \"color_schemes\" lists this site's with their colours). A section that offers one declares a color_scheme setting and puts data-scheme=\"{{ settings.color_scheme }}\" on its outermost element.",
    `Each scheme has these colours, read in a template as scheme.<key> and in CSS as the variable beside it:`,
    ...SCHEME_COLOR_KEYS.map((k) => `- ${k}: var(${SCHEME_CSS_VARS[k]})`),
    "A color setting may default to a scheme colour by name (\"default\": \"scheme.heading\"), so it follows the scheme until the creator picks one.",
  ].join("\n")
}

function pageOperations(): string {
  return [
    `PAGE OPERATIONS for storelib_edit_page (${PAGE_OP_NAMES.length}). Section and block ids come from storelib_read_page; ids of new sections and blocks are made by the server and returned.`,
    "- add_section: section_type, index? (0 is the top, after the header), settings?",
    "- update_section: section_id, settings (only the ids you send change)",
    "- move_section: section_id, index",
    "- remove_section: section_id",
    "- rename_section: section_id, name",
    "- set_section_visibility: section_id, hidden",
    "- add_block: section_id, block_type, index?, settings?, parent_block_id? (the path of a block that holds blocks)",
    "- update_block: section_id, block_id, settings. A block inside another is named by its path, outer/inner.",
    "- move_block: section_id, block_id, index",
    "- remove_block: section_id, block_id",
    "- update_theme: settings (Theme settings by id; also menus, color_schemes, default_color_scheme, typography_styles)",
    `A page holds ${LIMITS.sectionsPerTemplate} sections, a section ${LIMITS.blocksPerSection} blocks at every depth together, nested ${MAX_BLOCK_DEPTH} deep at most. The header stays first and the footer last.`,
    "All operations in one call are checked first, each against the page as the ones before it left it. If one is refused nothing is written.",
  ].join("\n")
}

/** Object fields listed from a real object, so the list is what the engine builds. */
function fieldsOf(o: unknown): string {
  return o && typeof o === "object" ? Object.keys(o as Record<string, unknown>).sort().join(", ") : ""
}

function liquidObjects(): string {
  const sample = {
    id: "p1",
    settings: { title: "Sample", price: "$48.00", compare_price: "", currency: "USD", image: "", images: [], url: "/products/sample", slug: "sample", kind: "physical", available: true, tag: "", checkout_url: "/checkout?productId=p1", variants: [{ id: "v1", name: "Small", price: "$48.00", compare_price: "", available: true, checkout_url: "/checkout?productId=p1&variant=v1" }], options: [{ name: "Size", values: ["Small"] }] },
  }
  let product = ""
  let variant = ""
  let collection = ""
  let menu = ""
  let link = ""
  try {
    const p = productObject(sample)
    product = fieldsOf(p)
    variant = fieldsOf((p.variants as unknown[] | undefined)?.[0])
    collection = fieldsOf(collectionObject({ id: "c1", title: "Sample", handle: "sample", products: [sample] }))
    const m = linklistObject("main-menu", "Main menu", [{ title: "Shop", url: "/products", links: [{ title: "New", url: "/collections/new" }] }], "/")
    menu = fieldsOf(m)
    link = fieldsOf((m.links as unknown[] | undefined)?.[0])
  } catch {
    /* A builder that changed its arguments: the topic still answers, without the list it could not make. */
  }
  return [
    "LIQUID OBJECTS ON A THEME IMPORTED FROM SHOPIFY. Its section files start with <template compat=\"shopify\"> and are written in Liquid, with the theme's own objects built from Storelib's data. Money is in cents, printed through | money. A value Storelib does not hold is present and empty, so {% if %} around it reads false.",
    product ? `product: ${product}` : "",
    variant ? `variant (product.variants, product.selected_or_first_available_variant): ${variant}` : "",
    collection ? `collection (collections[handle], the collection page): ${collection}` : "",
    menu ? `linklists[handle]: ${menu}` : "",
    link ? `link (in linklist.links, with link.links for sub links): ${link}` : "",
    `routes: ${Object.keys(SHOPIFY_ROUTES).join(", ")}`,
    "Also read as in any such theme: shop, cart, customer, settings (the theme's own, by id), section.settings, block.settings, request, template, blog and article.",
    "storelib_read_project says whether this site is one (theme.format \"shopify\"). A native Storelib section is topic section-file.",
  ]
    .filter(Boolean)
    .join("\n")
}

function limits(): string {
  return [
    "LIMITS the save and the page tools enforce:",
    `- ${LIMITS.sectionsPerTemplate} sections on a page, ${LIMITS.blocksPerSection} blocks in a section, blocks nested ${MAX_BLOCK_DEPTH} deep`,
    `- ${LIMITS.settingsPerSchema} settings in one schema`,
    `- ${Math.round(LIMITS.scriptBytes / 1024)} KB of script in a section`,
    `- ${LIMITS.filesPerPackage} files in a theme`,
    "- a section or block file name is lower case letters, digits, _ and -, up to 64 characters",
    `Script capabilities a schema may ask for: ${CAPABILITIES.join(", ")}. Embeds the embed filter takes: ${EMBED_ALLOWED.join(", ")}.`,
  ].join("\n")
}

/** The builder's tool names inside the shared topics, as this surface calls them. */
function forOutside(text: string): string {
  return text
    .replace(/read_menus then edit_menu/g, "storelib_read_data kind \"menus\" then an update_theme operation with \"menus\"")
    .replace(/read_blog says what the blog holds/g, "storelib_read_data kind \"blog\" says what the blog holds")
    .replace(/add_block takes parentBlockId/g, "add_block takes parent_block_id")
}

const KNOWLEDGE_ABOUT: Record<string, string> = {
  "site-chrome": "a header or footer of your own, and the live values it keeps (menu, logo, cart, search, account)",
  "own-cart": "add to cart buttons and a cart drawer drawn by the section",
  "store-binding": "showing products and collections from the store, and every field a product card has",
  blog: "showing blog posts, and every field of blog, post and article",
  blocks: "when a section has blocks, and how they are declared and looped",
  "rich-settings": "which setting type fits which kind of content",
  "theme-blocks": "theme blocks (blocks/<type>.storelib), nesting, static blocks and presets",
  "color-scheme": "reading the colour scheme and offering colour settings",
  "theme-globals": "the theme's general settings a section may read (logo, socials, buttons, layout)",
  typography: "the theme's font roles and type scale as CSS variables",
  "css-scoping": "how a section's CSS is scoped",
  responsive: "container queries, since a section is as wide as its column",
  script: "what a section's <script> can and cannot do in its sandbox",
  forms: "the email form the page submits for you",
  embed: "iframes and the embed filter",
  animation: "the theme's entrance animation and the animation setting",
  assets: "images, image_picker and the asset filter",
  "editor-state": "empty states in the builder, and presets",
  "settings-resolution": "how a setting's value is resolved, and what is ignored silently",
  "multi-instance": "a section used twice on a page",
  accessibility: "what interactive markup needs to be reachable",
}

/**
 * The shared platform knowledge worker g3 writes (round 83), when it is
 * there: `storelibKnowledge(opts)` exported from lib/storelib-ai/knowledge.ts.
 * Read through the namespace so this file compiles before and after it lands.
 */
export function sharedKnowledge(): string {
  const fn = (knowledge as unknown as Record<string, unknown>).storelibKnowledge
  if (typeof fn !== "function") return ""
  try {
    const out = (fn as (opts: Record<string, unknown>) => unknown)({ audience: "external", surface: "mcp" })
    /* Round 85: in this surface's tool names, like the topics below (it said read_blog, a tool an outside agent does not have). */
    return typeof out === "string" ? forOutside(out.trim()) : ""
  } catch {
    return ""
  }
}

export function referenceTopics(): ReferenceTopic[] {
  const own: ReferenceTopic[] = [
    { id: "section-file", about: "the .storelib file format, the template language, every filter and setting type by name", text: () => `${knowledge.CORE_FORMAT}\n\nEvery filter: ${FILTER_NAMES.join(", ")}.` },
    { id: "template-data", about: "every name a template can read (settings, products, shop, routes, page and the rest) and what each holds", text: templateData },
    { id: "setting-types", about: "every setting type a schema may declare, what it holds and an example", text: settingTypes },
    { id: "storefront-hooks", about: "the data-storelib-* attributes that open the cart, search and menu, add to cart and collect emails", text: hooks },
    { id: "color-schemes", about: "the colours a scheme has, as template values and CSS variables", text: colourSchemes },
    { id: "page-operations", about: "the operations storelib_edit_page takes, with their arguments", text: pageOperations },
    { id: "liquid-objects", about: "for a theme imported from Shopify: the Liquid objects and their fields", text: liquidObjects },
    { id: "limits", about: "the limits a save enforces, script capabilities and allowed embeds", text: limits },
  ]
  const shared = sharedKnowledge()
  const platform: ReferenceTopic[] = shared ? [{ id: "platform", about: "Storelib as a whole: the shared platform notes", text: () => shared }] : []
  const taken = new Set([...own, ...platform].map((t) => t.id))
  const tasks: ReferenceTopic[] = knowledge.ALL_TOPICS.filter((t) => !taken.has(t.id)).map((t) => ({
    id: t.id,
    about: KNOWLEDGE_ABOUT[t.id] ?? t.text.slice(0, 80),
    text: () => forOutside(t.text),
  }))
  return [...platform, ...own, ...tasks]
}

export function referenceTopicIds(): string[] {
  return referenceTopics().map((t) => t.id)
}

export function referenceIndex(): string {
  return ["Topics for storelib_reference (pass one or more as `topics`):", ...referenceTopics().map((t) => `- ${t.id}: ${t.about}`)].join("\n")
}

/** The topics asked for, in the order asked. An unknown one is named with the list, never dropped quietly. */
export function referenceText(ids: string[]): { ok: true; text: string } | { ok: false; error: string } {
  const all = referenceTopics()
  const unknown = ids.filter((id) => !all.some((t) => t.id === id))
  if (unknown.length) return { ok: false, error: `There is no topic ${unknown.map((u) => `"${u}"`).join(", ")}. The topics are: ${all.map((t) => t.id).join(", ")}.` }
  return { ok: true, text: ids.map((id) => all.find((t) => t.id === id)!.text()).join("\n\n---\n\n") }
}
