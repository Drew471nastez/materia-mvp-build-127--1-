/**
 * ===========================================================================
 *  WHAT STORELIB ACTUALLY IS, IN A FORM THAT SURVIVES A DEPLOY
 * ===========================================================================
 * The real documentation is docs/theme/00-16, and it is the authority. It is
 * also seventeen markdown files that nothing imports, which means Next never
 * traces them into the serverless bundle: a `readFileSync` against them works
 * on a laptop and throws on Vercel. Documentation the runtime cannot open is
 * documentation the model does not have.
 *
 * So the facts a model needs at runtime live here, as a module, the way
 * lib/storelib-theme/controls/storelib-controls.json already does. Anything
 * that can be derived from the engine is IMPORTED from the engine rather than
 * retyped, so the control list, the filter list and the capability list
 * cannot drift from the compiler that enforces them. What is left is prose,
 * kept short and checked by tests/storelib-ai.test.ts against the same
 * sources.
 *
 * RETRIEVAL, NOT A DUMP. Everything here at once is thousands of tokens on
 * every request, most of it irrelevant. `knowledgeFor` picks the topics the
 * request is actually about and returns those. The core facts, which are
 * short and always needed by anything authoring a file, go in the stable
 * prefix; retrieved topics go in the turn, because a prefix that changes per
 * request is a prefix nobody caches.
 */

import { CONTROL_TYPES } from "@/lib/storelib-theme/controls/registry"
import { EMBED_ALLOWED, FILTER_NAMES } from "@/lib/storelib-theme/storelib/template"
import { CAPABILITIES } from "@/lib/storelib-theme/storelib/script"
import { SCHEME_COLOR_KEYS } from "@/lib/storelib-theme/color-schemes"
import { TYPE_STYLE_KEYS, FONT_ROLES } from "@/lib/storelib-theme/typography"
/* Round 83: the storefront hooks and the motion islands, read from their registries for storelibKnowledge below. */
import { HEADLESS_HOOK_GUIDE, STORELIB_HOOKS } from "@/lib/ai-builder/runtime-contract"
import { MAX_GL_ISLANDS, MOTION_ISLANDS, MOTION_ISLAND_KINDS, type ParamSpec } from "@/lib/storelib-theme/motion-islands"
/* Round 84: the schema written out from the registries, and one whole file for where each part goes. */
import { formatExampleText, sectionSchemaSpec } from "./section-format"

export interface Topic {
  id: string
  /** Words in a request that mean this topic is worth including. */
  triggers: RegExp
  text: string
}

/**
 * THE FORMAT ITSELF, always sent to anything that writes a file.
 *
 * Short on purpose. It is the part that cannot be looked up, because getting
 * it wrong produces a file that does not compile rather than a file that is
 * merely worse.
 */
export const CORE_FORMAT = `A Storelib section is ONE file with four blocks, each tag on its own line:
  <template> markup </template>
  <style> CSS </style>
  <script> optional; runs in a sandbox against a copy of this section </script>
  <schema> JSON </schema>

THE TEMPLATE LANGUAGE IS NOT VUE, REACT OR JSX. v-if, @click, :class and JSX braces are refused by the compiler. It is:
  {{ settings.heading }}            print a value, HTML-escaped
  {% if x %} … {% elsif y %} … {% else %} … {% endif %}
  {% for block in blocks %} … {% else %} … {% endfor %}
  {# a comment, which never reaches the page #}
It can read: settings, blocks, section (.id .type .settings .blocks), theme (and theme.logo), scheme, page (.template, .in_editor), products, shop (.name .socials), and forloop inside a loop. settings and section.settings are the same thing.

THE TYPE IS WHAT THE VALUE IS: a picture image_picker, a link url, a menu link_list, a colour color defaulting to "scheme.<name>".

EVERY NAME MUST BE DECLARED. {{ settings.foo }} compiles only when the schema declares a setting with id "foo". The same for block settings. The compiler checks every path the template reads against the schema beside it, so a typo is an error with a line number, not a blank space on the page.

FILTERS, after a pipe, argument after a colon:
  ${FILTER_NAMES.join(" ")}
  url on every href. raw only on a richtext setting. asset on images.

SETTING TYPES:
  ${CONTROL_TYPES.join(" ")}`

const TOPICS: Topic[] = [
  /* First, so a request about the header never loses the live values under the topic cap. */
  {
    id: "site-chrome",
    triggers: /header|navbar|nav ?bar|navigation|menu ?bar|top ?bar|footer|sticky|mega ?menu/i,
    text: `A HEADER AND A FOOTER ARE DESIGNED FREELY. Layout, icons, buttons, type, motion and logo size are yours. Write sections/<name>.storelib with "kind": "header" or "kind": "footer" and it replaces the built-in one on every page. sections/header.storelib and sections/footer.storelib are reserved names. Do not copy the built-in header's setting list. WHAT STAYS LIVE, like a shop platform: the menu is one link_list (default "main-menu"), looped {% for link in settings.menu.links %} with {% for child in link.links %} for sub links, and a change to that menu is read_menus then edit_menu; the logo is theme.logo.url (theme.logo.width, theme.logo.mobile_url, theme.logo.text) or an image_picker, and size and colour are settings the creator can change; data-storelib-menu="{{ settings.menu.handle }}" opens the menu drawer (data-storelib-menu-from left, right or top), data-storelib-cart opens the cart drawer, data-storelib-cart-count shows the count, data-storelib-search opens search; account is routes.account_url (sign in and sign up are the same page); a buy button is the product's checkout_url; products and prices come from products; an email box is data-storelib-form="subscribe"; shop.email is the support address when the section asks for it. An announcement bar above the header says "enabled_on": { "groups": ["header"] } or has category "announcement". One kind per theme.`,
  },
  {
    /*
      A CART OF THE SECTION'S OWN (lib/website-builder/storefront-hooks.ts). The owner: "I should not be tied to
      native drawers, cart, search: I might want to build my own." Second, so a cart request keeps it under the cap.
    */
    id: "own-cart",
    triggers: /\bcart|bag|basket|add to (?:cart|bag)|mini ?cart|side ?cart|cart drawer|slide.?out cart|checkout|product card|quick ?add|shop the look/i,
    text: `A CART, ADD BUTTONS AND A CART DRAWER CAN BE THE SECTION'S OWN DESIGN, on the site's one cart (priced again on the server at checkout, so nothing typed can change a charge). ADD: <button type="button" data-storelib-add-to-cart="{{ block.id }}" data-title="{{ block.settings.title }}" data-price="{{ block.settings.price }}" data-image="{{ block.settings.image }}" data-url="{{ block.settings.url }}" data-kind="{{ block.settings.kind }}"> inside {% for block in products %}, behind {% if block.settings.available %}; for an option add data-variant-id="{{ variant.id }}" data-variant-name="{{ variant.name }}". OWN DRAWER: an element marked data-storelib-cart-panel (styled by its data-open="true|false"; it is inert while shut) opens on the section's data-storelib-cart button and on every add, instead of the built-in drawer. Inside it: a list marked data-storelib-cart-lines holding ONE element marked data-storelib-cart-line hidden (not a <template>, which is the file's own delimiter), copied per line, with data-line-title, data-line-variant, data-line-price, data-line-qty, img data-line-image, a data-line-url, and buttons data-line-inc, data-line-dec, data-line-remove; data-storelib-cart-subtotal; data-storelib-cart-empty and data-storelib-cart-filled (shown and hidden for you); a data-storelib-checkout button (straight to checkout, as the built-in drawer does) and a data-storelib-cart-close button. Escape closes it. Without a panel, data-storelib-cart opens the built-in drawer. Never a price, stock level or shipping cost typed by hand.`,
  },
  {
    /*
      PRODUCTS AND COLLECTIONS ARE READ FROM THE STORE, NEVER TYPED. "Make me
      a product grid like a Shopify theme" was answered with blocks holding a
      typed name, price and photo: products the shop does not have. The shop
      is the source, as in a Shopify theme, and the sidebar chooses which.
      The checker refuses the rest (lib/storelib-ai/integration.ts,
      integration-products and integration-product-typed).
    */
    id: "store-binding",
    triggers: /product|\bshop\b|\bstore\b|catalog|collection|merch|\bprices?\b|best ?sell|new ?(?:in|arrivals?|drops?)\b|featured|recommend|\bbuy\b|for sale|lookbook|apparel|cloth/i,
    text: `PRODUCTS COME FROM THE STORE, NEVER FROM TYPING. Never write a product's name, price, photo or "Sold out" into markup, a default, a block or a preset, and never give a product a price setting. No text boxes or image_pickers to describe a product: a product block holds a product_picker.
  WHICH PRODUCTS, chosen in the sidebar like any store theme's section: a select "source" with "shop" ({% for block in products limit: settings.product_count %}), "collection" (a collection_picker "collection": {% for block in settings.collection.products limit: settings.product_count %}) and "chosen" (a product_list "chosen", "limit": 12: {% for block in settings.chosen %}), each picker shown with "visible_if": "{{ section.settings.source == 'collection' }}"; default and preset "shop"; product_count a range. One product: a product_picker "product", printed as settings.product.title, .price, .compare_price, .image, .url, .checkout_url (on the product page set it to @current; page.product is there too). Several collections: a collection_list. On a collection page, collection is the page's own.
  EVERY CARD reads block.settings.title, .price (formatted: print it, never compute), .compare_price, .image (| asset, with width, height and alt), .images, .url (| url), .tag ("Sold out" or ""), .available, .kind, .checkout_url, .variants (each id, name, price, available, checkout_url), .options and .fields (the product's custom fields by name: block.settings.fields.material). Add to cart is data-storelib-add-to-cart behind {% if block.settings.available %}. A card may change a word from its product, {{ block.settings.title | default: block.settings.product.title }}, never its price.
  EMPTY: {% else %} in the loop with {% if page.in_editor %}<p>Your published products appear here</p>{% endif %}: nothing invented, nothing shown to a visitor. Filtering and sorting are the shop page's (page.filters), not a script's.`,
  },
  {
    /*
      THE BLOG IS READ FROM THE BLOG MANAGER, NEVER TYPED (lib/website-builder/blog-page.ts). A creator's posts are
      written in Website Settings › Blog; a section shows them the way a product section shows products.
    */
    id: "blog",
    triggers: /\bblog|\barticles?\b|\bposts?\b|journal/i,
    text: `POSTS COME FROM THE BLOG, NEVER FROM TYPING. A post's title, words, picture or date are never written into markup, a default, a block or a preset: they are written in Website Settings › Blog, and read_blog says what the blog holds.
  blog (every page that shows posts): blog.title, .handle, .url (/blogs/<handle>), .description, .articles (the posts this list shows), .articles_count, .recent (the newest live posts, on any page), .featured (the ones marked featured), .all_tags, .categories (each .name, .handle, .url, .count, .active, .posts), .tags (each .name, .url, .active), .current_tag, .current_category (.name, .url, .description), .pagination (.page, .pages, .total, .previous_url, .next_url, .parts: each .label, .url, .current, .gap), .sample (true only for the builder's sample posts).
  EVERY POST in those lists: post.title, .url (| url), .excerpt, .summary_html (| raw), .image (| asset), .image_alt, .date (already in the page's language), .published_at (for <time datetime>), .reading_minutes, .featured, .category (.name, .url) or null, .tags (each .name, .url), .author (.name, .role, .bio, .avatar, .links) or null.
  article (a post's own page only): every field above, and .content (the post's cleaned markup: {{ article.content | raw }}), .related (posts like it), .previous and .next (or null), .share (.url, .x, .facebook, .linkedin, .email).
  WHICH POSTS on another page: a select "source" with "latest" ({% for post in blog.recent limit: settings.post_count %}), "featured" (blog.featured) and "category" (a url setting "category_url": {% for c in blog.categories %}{% if c.url == settings.category_url or settings.category_url contains c.url %}{% for post in c.posts limit: settings.post_count %}…). The built-in ones are main_blog (the Blog template, page "blogs"), main_article (the Blog post template, page "article") and blog_featured (any page).
  EMPTY: {% if blog %} around the whole section, with {% elsif page.in_editor %}<p>Your posts appear here</p>{% endif %}: a site with no blog shows nothing to a visitor.`,
  },
  {
    id: "blocks",
    triggers: /block|repeat|item|entry|question|tier|testimonial|logo|slide|card|list|faq|accordion|gallery/i,
    text: `BLOCKS ONLY FOR A LIST THE CREATOR GROWS (questions, testimonials, slides, logos, tiers): declare the type, loop over \`blocks\`, data-block-id="{{ block.id }}" on each, preset 2 or 3, never question_1 / question_2. One of each thing (a hero, a banner, a call to action) is plain settings, NO blocks; no @theme blocks unless asked. Motion is the section's own CSS. A select with the id animation can follow or override the theme's entrance; it is optional.`,
  },
  {
    /*
      RICH SETTINGS, the way a Shopify theme's schema reads. The format
      lists every control by name (CORE_FORMAT); this says which one fits
      what, so a section is not all text and range boxes.
    */
    id: "rich-settings",
    triggers: /setting|option|configur|customi[sz]|schema|editable|control|flexib|shopify|let (?:me|them|the creator|creators) (?:change|pick|choose|edit)/i,
    text: `SETTINGS A CREATOR CAN USE. A heading or title is inline_richtext (never text), printed | raw in the h2; a paragraph is richtext (never textarea), default in <p>…</p>, printed | raw in a <div>; a button label stays text. Also: image_picker plus focal_point, image_gallery, video_url, icon_picker, url for a link, product_picker/product_list, collection_picker/collection_list, link_list for a menu, datetime, alignment, color_background, select or radio. Group with "header" settings (Content, Layout, Style), "visible_if": "{{ section.settings.layout == 'split' }}" for one mode's options, "responsive": true on phone sizes.`,
  },
  {
    id: "theme-blocks",
    triggers: /theme block|@theme|content_for|nested|group|blocks? inside|static block|preset|layout of blocks|build(?:ing)? blocks|heading block|image block|button block/i,
    text: `THEME BLOCKS work as in the common store theme format. A file blocks/<type>.storelib has <template>, <style> and <schema> (name, settings, optional "blocks": [{"type":"@theme"}] to hold blocks, max_blocks, presets, tag, class), and no <script>. The theme ships heading, text, button, image, video, spacer and group. A section takes them with "blocks": [{ "type": "@theme" }] (or names them: [{ "type": "image" }]) and draws them with {% content_for "blocks" %}; it does not also declare blocks of its own. Each is wrapped in <div class="sl-block" data-block-id data-block-type>, so style a row with .row > .sl-block { flex: 1 1 0 }. Inside a block file, read block.settings.<id> (or settings.<id>), block.blocks, and section.settings.<id> for the section it sits in; prefix classes. A colour a block draws is a color setting whose default names a scheme colour ("default": "scheme.heading"), which follows the section's scheme until the creator picks one; write it into an inline custom property, style="--heading-color: {{ block.settings.color | default: scheme.heading }};", and read it in the block's one rule with the section's --s-* property as the fallback: color: var(--heading-color, var(--s-heading)). The shipped heading and text have a text color, button a fill, text and hover pair per style (shown by visible_if on style), and group an optional background ("" for none) and a corner radius. A static block is placed by the template: {% content_for "block", type: "heading", id: "title" %}. Presets are written keyed by id: "blocks": { "title": { "type": "heading", "static": true, "settings": {…} }, "row": { "type": "group", "settings": {"direction":"row"}, "blocks": {…}, "block_order": […] } }, "block_order": ["row"]. Every non-static key is in block_order. A file whose name starts with _ is private: only a section that names it can hold it. On a page, add_block takes parentBlockId to add inside a group, and a nested block's id is its path, outer/inner.`,
  },
  {
    id: "color-scheme",
    triggers: /colou?r|scheme|background|dark|light|contrast|palette|brand|theme/i,
    text: `COLOURS MAY FOLLOW THE SCHEME, AND THE CREATOR MAY OVERWRITE THEM. A color_scheme setting and a color setting per element (default "scheme.heading", "scheme.text", "scheme.primary_button_background") let the sidebar change one colour. Scheme keys: ${SCHEME_COLOR_KEYS.join(", ")}. The aliases bg, paragraph, primary_btn_bg and primary_btn_text still resolve. Built-in schemes: white, light, dark, black and highlight (Light, Soft, Dark, Brand, Accent). A fixed colour is allowed. Print a color setting on the root, --s-heading: {{ settings.heading_color }}, and paint with var(--s-heading), when the sidebar should own it.`,
  },
  {
    id: "theme-globals",
    triggers: /logo|brand|social|instagram|store name|site name|theme setting|global|button style|animation|favicon/i,
    text: `THE THEME'S GENERAL SETTINGS ARE READ, NOT RETYPED. A section may read: theme.logo.url, .width, .mobile_url, .mobile_width and .text (the store name, for no picture); shop.name, shop.tagline, shop.logo; shop.socials, each { key, label, url }, looped {% for link in shop.socials %}; theme.buttons; theme.layout; theme.animation; theme.typography; theme.schemes; and theme.settings. Logo size and colour are settings the section may offer; theme.logo.width is a starting width, not a fixed size. Motion is the section's own CSS. A select with the id animation and the values theme, none, fade, fade_up and zoom is optional: "theme" follows Theme settings, anything else overrides it.`,
  },
  {
    id: "typography",
    triggers: /font|type|heading|text size|typograph|weight|uppercase|letter|headline/i,
    text: `TYPE MAY COME FROM THE THEME. The theme carries font roles (${FONT_ROLES.join(", ")}) and a type scale (${TYPE_STYLE_KEYS.join(", ")}), each with its own desktop, tablet and mobile size. A section that should match the rest of the site leaves its h1, h2, h3, p and buttons unstyled for font family, weight and size, or styles them with var(--type-h2-font), var(--type-h2-size), var(--type-h2-weight), var(--type-body-size) and the like, so a change in Theme settings, Typography reaches it. A select with the id heading_size (h1, h2, h3) lets the creator pick which theme style the heading takes. A section may still set its own type when the design asks for it; naming a font is allowed.`,
  },
  {
    id: "css-scoping",
    triggers: /css|style|class|scope|global|leak|selector/i,
    text: `A SECTION'S CSS IS SCOPED AUTOMATICALLY, to that section's instances and nothing else. You do not write the scope and you cannot escape it. html, body and :root are rewritten to point at the section root, so a rule written against them does not do what it looks like it does; do not write them. The CSS may read settings with {{ }} the same way the template does.`,
  },
  {
    id: "responsive",
    triggers: /mobile|phone|tablet|desktop|responsive|breakpoint|stack|column|width|overflow|wrap/i,
    text: `RESPONSIVE IS WRITTEN WITH CONTAINER QUERIES, NOT MEDIA QUERIES. A section is as wide as the column it is in, which in the builder's phone preview is not the width of the window, so @media asks the wrong question and a section built on it looks correct in the preview and wrong in the editor. Put container-type: inline-size on the outermost element, write the phone layout as the base rules, then @container (min-width: 640px) and @container (min-width: 1024px) for wider ones.`,
  },
  {
    id: "script",
    triggers: /script|javascript|js|slider|carousel|autoplay|interval|timer|animate|animation|click|toggle|drag|scroll|tab|modal|popup|menu|open|close/i,
    text: `A SECTION'S <script> RUNS IN A SANDBOX, against a copy of the section's own markup. root is that copy: query inside it, add listeners, toggle classes, set styles and text, and the page mirrors each change. It cannot add or remove elements (show and hide what the template drew, with hidden or a class), cannot measure layout, and cannot set src, href or on* attributes. Scroll with storelib.scrollTo(el, { left, behavior: "smooth" }); storelib.inEditor is true in the builder.
  PREFER HTML AND CSS where they do it alone, because they work before any script loads: <details> accordions (a shared name="{{ section.id }}-faq" keeps one open), radio :checked tabs, scroll-snap carousels, popovertarget pop-ups, CSS transitions stopped under prefers-reduced-motion. Use script for what they cannot: autoplay, counters, a slider's dots.
  window, document, fetch, localStorage, eval and Function are refused by name. Timers need the "timers" capability. Capabilities: ${CAPABILITIES.join(", ")}.`,
  },
  {
    id: "forms",
    triggers: /form|e-?mail|sign ?up|subscri|newsletter|join|mailing|waitlist|lead|capture|contact|input|notify/i,
    text: `AN EMAIL BOX COLLECTS EMAILS FOR THE SITE'S CREATOR. The page submits <form data-storelib-form="subscribe"> with <input type="email" name="email"> (and name="name" if asked) into the creator's Subscribers: no script, no action, and never ask the creator for a URL. It carries data-state="sending", "done" or "error" for the CSS, and an element marked data-storelib-success hidden replaces it on success. Give the input a <label>. For another mailing service, set its action and data-storelib-form="native".`,
  },
  {
    id: "embed",
    triggers: /video|youtube|vimeo|spotify|soundcloud|embed|iframe|player|podcast|music|playlist/i,
    text: `AN <iframe> NEEDS PERMISSION AND AN ADDRESS FROM THE embed FILTER. Declare "capabilities": ["embed"] in the schema and write <iframe src="{{ settings.video_url | embed }}" title="…" loading="lazy" allowfullscreen></iframe>. Any other iframe, or an iframe whose src comes from anywhere else, is refused when the file is saved. The filter accepts ${EMBED_ALLOWED.join(", ")}, turns what people paste (a youtu.be link, a watch?v= link) into the player's address, and returns "" for everything else, so put the frame inside {% if settings.video_url != "" %}. Size it with aspect-ratio: 16 / 9 and width: 100% in the CSS.`,
  },
  {
    id: "animation",
    triggers: /anim|transition|smooth|fade|slide|ease|motion|hover|open|close|expand|collapse/i,
    text: `MOTION IS THE SECTION'S OWN. Write the animation the design needs, in CSS. The theme can also fade a section in (Theme settings, Animations). A select with the id animation (theme, none, fade, fade_up, zoom) is optional and overrides that fade; CSS of the section's own does too. prefers-reduced-motion is a courtesy for a visitor who asked for less movement, not a reason to refuse the file, and not a limit on what may move. @media for that query is about the visitor, not about width.`,
  },
  {
    id: "assets",
    triggers: /image|picture|photo|asset|logo|icon|svg|video|media/i,
    text: `IMAGES come from an image_picker setting and are printed through the asset filter, never from a text or url setting holding an address: the editor draws an image_picker as the picker with an address box under it, so the creator can choose a file or paste a link, and a text setting only as a text box. The site's logo is theme.logo.url. Give every img a width, a height and an alt, and set object-fit where the crop matters. A section that renders an empty image box when nothing has been chosen looks broken; put the placeholder behind {% if %}.`,
  },
  {
    id: "editor-state",
    triggers: /empty|placeholder|preset|default|new section|first/i,
    text: `AN EMPTY STATE BELONGS BEHIND {% if page.in_editor %}, so it prompts the creator in the builder and never reaches a visitor. The schema's preset is what a section arrives with: fill it, so adding the section produces something finished rather than a shell.`,
  },
  {
    id: "settings-resolution",
    triggers: /setting|control|schema|option|default|toggle|range|select/i,
    text: `A SETTING'S VALUE is the creator's choice if they made one, otherwise the schema's default. A field id that does not exist, and a value the control cannot take, are both ignored silently by the renderer, so a change written against either looks like it worked and does nothing. Padding and spacing belong in range settings with a px unit rather than fixed numbers in the CSS.`,
  },
  {
    id: "multi-instance",
    triggers: /twice|two|multiple|instance|duplicate|id=|anchor/i,
    text: `A SECTION CAN BE ON A PAGE MORE THAN ONCE. Nothing in it may assume it is alone: no literal id="..." in the markup, because two instances would then share one id. Build ids from {{ section.id }}, and have the script query inside root rather than the document.`,
  },
  {
    id: "accessibility",
    triggers: /accessib|a11y|screen reader|aria|keyboard|focus|label|contrast|alt/i,
    text: `INTERACTIVE THINGS MUST BE REACHABLE. A control that can be clicked is a button or a link, not a div with a handler. <details>/<summary> is keyboard-accessible for free. Anything that opens says so with aria-expanded, every image has alt text, and text keeps at least 4.5:1 against what is behind it. Headings go in order and describe the section.`,
  },
]

/**
 * The topics this request is about, most relevant first, capped.
 *
 * A cap rather than a relevance score: the triggers are deliberately loose, a
 * long request matches half of them, and four topics is already more Storelib
 * detail than most changes need. Order is the order they are declared in,
 * which puts format before taste.
 */
export function knowledgeFor(request: string, opts: { limit?: number } = {}): Topic[] {
  const limit = opts.limit ?? 4
  const text = request.slice(0, 4_000)
  return TOPICS.filter((t) => t.triggers.test(text)).slice(0, limit)
}

/** The retrieved topics as one block, or "" when nothing matched. */
export function knowledgeBlock(request: string, opts: { limit?: number } = {}): string {
  const topics = knowledgeFor(request, opts)
  if (!topics.length) return ""
  return `STORELIB REFERENCE, for what you are about to do:\n\n${topics.map((t) => t.text).join("\n\n")}`
}

/**
 * Named topics, in the order asked for.
 *
 * Writing a WHOLE section from nothing needs some of these every time rather
 * than when a word happens to match: a new file has to decide whether it has
 * blocks at all (most single-purpose sections do not), always takes a colour
 * scheme, always has to be responsive, and arrives with the theme's motion. Composing them from the
 * same array is what stops the authoring prompt and the retrieved reference
 * drifting into two different accounts of the same format.
 */
export function topicsById(ids: string[]): string {
  return ids
    .map((id) => TOPICS.find((t) => t.id === id)?.text ?? "")
    .filter(Boolean)
    .join("\n\n")
}

/** What every new section needs, whatever it is a section of. */
export const AUTHORING_ESSENTIALS = topicsById([
  "blocks",
  "rich-settings",
  "color-scheme",
  "responsive",
  "css-scoping",
  "editor-state",
  "multi-instance",
  "script",
  "forms",
])

/** Every topic, for tests and for the one surface that wants the lot. */
export const ALL_TOPICS: readonly Topic[] = TOPICS

/*
  ===========================================================================
   ROUND 83: ONE ACCOUNT OF THE PLATFORM FOR EVERY AI THAT BUILDS A SITE
  ===========================================================================
  The owner: the website builder "does not understand how to do things", and
  it must use "its own judgement, no filter rules of design, no references".
  So this text says what Storelib IS and how its data is read, and nothing
  about what a good site looks like. Every list in it is made from the
  registry the engine itself enforces (controls, filters, script
  capabilities, scheme colours, font roles, storefront hooks, page templates,
  motion islands), so it cannot say something the compiler refuses.

  `storelibKnowledge(opts)` is the one entry point: the website agent's
  system prompt (lib/ai-builder/agent/prompts.ts), its search_knowledge tool
  and the MCP surface read the same words.
*/

/** A page template: stored under `key`, drawn by a live route, with what its sections can read besides their settings. */
export interface PageTemplateInfo {
  key: string
  title: string
  /** Where a visitor meets it. */
  url: string
  /** What its sections can read besides their settings. */
  reads: string
  /** Whether a blank site that sells has to design it itself: nothing else draws it there. */
  required: boolean
}

/** The page templates a website has (lib/ai-builder/agent/site-plan.ts reads this list; the live routes draw them). */
export const PAGE_TEMPLATES: readonly PageTemplateInfo[] = [
  { key: "product", title: "Product page", url: "/products/<slug>", required: true, reads: "product.id, product.title, product.price, product.compare_price, product.description_html (| raw), product.images, product.url; page.product.settings.variants (id, name, price, available, checkout_url), page.product.settings.checkout_url, page.product.settings.available. Text settings may default to {{ product.title }}." },
  { key: "collection", title: "Collection page", url: "/collections/<handle>", required: true, reads: "collection.title, collection.description, collection.image, collection.url; products (this collection's products, each with .id and .settings.title, .settings.price, .settings.url, .settings.image, .settings.checkout_url); page.pagination" },
  { key: "products", title: "Shop (all products)", url: "/products", required: true, reads: "products (every product, same fields as on the collection page); page.filters, page.pagination" },
  { key: "search", title: "Search results", url: "/search", required: true, reads: "page.query (what was searched), products (the results)" },
  { key: "cart", title: "Cart page", url: "/cart", required: false, reads: "your sections are drawn under the cart itself (the lines, totals and checkout are the platform's, in your tokens); use them for reassurance, delivery notes, suggestions" },
  { key: "404", title: "Page not found", url: "(any missing address)", required: false, reads: "nothing special: say the page is not here and offer a way on" },
  { key: "contact", title: "Contact", url: "/contact", required: false, reads: "a published form through a form_picker, or links (mailto:, tel:, social)" },
  { key: "blogs", title: "Blog (list of posts)", url: "/blogs/<handle>", required: false, reads: "blog.title, blog.description, {% for article in blog.articles %} (article.title, .url, .excerpt, .image, .image_alt)" },
  { key: "article", title: "Blog post", url: "/blogs/<handle>/<post>", required: false, reads: "article.title, article.content | raw, article.image, article.image_alt, article.related, article.previous, article.next, blog.title" },
]

/** What a creator sells, by the kind a product carries in the store's data (the product editor's kinds, and communities beside them). */
export const PRODUCT_KINDS: Record<string, string> = {
  digital: "files a buyer downloads after paying (ebooks, templates, presets, audio, video)",
  course: "lessons in modules, watched on Storelib after buying",
  physical: "a thing that ships, with options such as size and colour as variants and stock",
  community: "a free or paid members' space; a paid one bills monthly or yearly and is how a membership is sold",
}

/** The setting type that binds each kind of store data. A value is always an id the store really has. */
export const DATA_BINDINGS: Record<string, string> = {
  product_picker: "one product",
  product_list: "several products, in the order chosen",
  collection_picker: "one collection and its products",
  collection_list: "several collections",
  community_picker: "one community",
  form_picker: "one published form or booking form",
  page_picker: "one page of the site",
  link_list: "a menu, by its handle (main-menu, footer)",
}

export interface StorelibKnowledgeOptions {
  /**
   * Which way of building the text is for. "template": a site standing on one of Storelib's templates, whose
   * sections are placed and filled. "scratch": a site written as its own code components. "both" (default): all of it.
   */
  flow?: "template" | "scratch" | "both"
  /** Leave the file format out, for a reader that never writes a .storelib file. Default true (it is in). */
  format?: boolean
  /** Topic ids (ALL_TOPICS) to put in whole. Default: the ones a whole site needs. */
  topics?: readonly string[]
  /** The storefront hooks (cart, search, menu, switches, forms), from their registry. Default true. */
  hooks?: boolean
  /** The motion islands: "list" (what each is, default), "full" (with markup and params), or false. */
  motion?: "list" | "full" | false
}

/** Every storefront hook by name, and how a site's own cart, search, menu and switches are built from them. */
export function hooksText(): string {
  return `STOREFRONT HOOKS (attributes on your markup; the page fills them with live data and handles them, with no script of yours)
All of them: ${Object.values(STORELIB_HOOKS).join(", ")}.
${HEADLESS_HOOK_GUIDE}`
}

function motionParam(name: string, p: ParamSpec): string {
  if (p.kind === "number") return `${name} ${p.min}-${p.max}${p.unit ? ` ${p.unit}` : ""}`
  if (p.kind === "enum") return `${name} ${p.options.join("|")}`
  if (p.kind === "bool") return `${name} true|false`
  if (p.kind === "text") return `${name} text`
  return `${name} scheme|accent|mono|#hex,#hex`
}

/** The motion islands the platform runs, from their registry (lib/storelib-theme/motion-islands.ts). */
export function motionText(detail: "list" | "full" = "list"): string {
  const lines = MOTION_ISLAND_KINDS.map((k) => {
    const s = MOTION_ISLANDS[k]
    return detail === "full"
      ? `- ${k}: ${s.feel}. Markup: ${s.markup}. Params: ${Object.entries(s.params).map(([n, p]) => motionParam(n, p)).join(", ")}. Reduced motion: ${s.reducedMotion}.`
      : `- ${k}: ${s.feel}`
  })
  return `MOTION ISLANDS (effects the platform runs for a section; available, never required)
A section's own <script> runs in a sandbox and cannot read the scroll or the pointer or draw WebGL. For those, mark an element data-storelib-motion="<island>" and give its params as data-motion-<param>="{{ settings.motion_<param> }}", from schema settings so the creator can change them. The island's own markup is its still state: real content, complete without JavaScript and under reduced motion. No param is an address. A page runs at most ${MAX_GL_ISLANDS} WebGL islands at once; more stay still.${detail === "list" ? ' search_knowledge "motion islands" gives each one\'s markup and params.' : ""}
${lines.join("\n")}`
}

/** The topics a whole website needs in hand, in reading order. The rest are looked up (search_knowledge, knowledgeFor). */
export const SITE_TOPICS: readonly string[] = ["store-binding", "blocks", "rich-settings", "color-scheme", "theme-globals", "typography", "css-scoping", "responsive", "script", "forms", "embed", "assets", "editor-state", "multi-instance", "accessibility", "blog", "own-cart"]

const WHAT_STORELIB_IS = `WHAT STORELIB IS
Storelib is where a creator sells and runs their business online: one store with products, and a website that shows them. The people who use it are creators and small businesses: coaches, trainers, teachers, artists, musicians, designers, writers, shops with physical goods, studios, restaurants, local services. Some sell nothing yet and need a site that says who they are and how to reach them.
- A STORE holds: products (kinds: ${Object.entries(PRODUCT_KINDS).map(([k, v]) => `${k}, ${v}`).join("; ")}), collections (groups of products), communities, published forms and booking forms, a blog, reviews from real buyers, a name, a tagline, a currency, a logo and social links.
- A WEBSITE is that store's site: pages made of sections in order, a header and footer shown on every page, menus, and Theme settings (colours, fonts, spacing, motion). Everything is saved as a draft until the creator publishes it.
- Checkout, the cart, prices, stock, tax, delivery, accounts and orders are the platform's. A site never computes or types any of them; it links to them or marks an element with a hook and the platform does the work.`

const HOW_A_SITE_IS_STORED = `HOW A WEBSITE IS STORED
- A page is a key and an ordered list of placed sections. A placed section is { id, type, settings, blocks, group?, hidden? }. "type" names a section file sections/<type>.storelib. "settings" holds this placement's values by setting id; a setting left out takes the schema's default. "blocks" are its repeating items, each { id, type, settings }, of a block type the section's schema declares.
- The address of page "home" is /; of a page you add, /<key> (on a site built on a Storelib template, /pages/<key>). A link field takes a path that exists on this site, a product's or collection's address, a full https address, mailto: or tel:.
- The frame: sections with group "header" or "footer" are site-wide and are stored on home. One header and one footer are drawn.
- Menus are data, not markup: a header or footer reads a menu through a link_list setting. A page added to the site is added to the main menu. set_menu sets one.
- Theme settings are the site's shared values. Sections read them as CSS variables and scheme colours, so one change reaches every section.`

function storeDataText(): string {
  return `STORE DATA: READ IT, NEVER TYPE IT
The store's real data is given to you with ids. A product's name, price, picture, stock or reviews are never written by hand into a setting, a default or markup: the page reads them live, so a price change or a sold out product is right everywhere at once.
- BINDING SETTINGS choose which real thing a section shows: ${Object.entries(DATA_BINDINGS).map(([k, v]) => `${k} (${v})`).join(", ")}. Their value is an id from the store's data; an id that is not there is refused.
- A PRODUCT, wherever it is read (a product_picker's value, an item of a product_list or of \`products\`): id, title, price and compare_price (already formatted in the store's currency; print them, never do sums), image and images, url (its page on this site), checkout_url (Buy now; empty when it cannot be bought), available, tag ("Sold out" or empty), kind, variants (each id, name, price, available, checkout_url), options (a shipped product's Size, Colour...), fields (its custom fields by name), description_html. In a loop these are on block.settings.<field> with block.id as the product's id; on a product_picker they are settings.<id>.<field>.
- A COLLECTION: id, title, description, image, url, products, products_count.
- THE SHOP: \`shop.name\`, shop.tagline, shop.logo, shop.email, shop.socials (each key, label, url). \`products\` is every published product (on a collection page, that collection's; on search, the results).
- THE CART AND CHECKOUT: routes.cart_url, routes.search_url, routes.account_url (sign in and the customer's account, orders and downloads are the platform's pages). Add to cart, the cart drawer, the cart count, search, wishlist, language and currency are hooks: attributes the page fills and handles.
- REVIEWS: a product card carries block.rating (value, count) only when the store has published reviews. With none, a site shows no rating, star or testimonial.
- FORMS: a published form or booking form is drawn by its id; an email box that collects subscribers is a plain form with a hook.
- THE BLOG: \`blog\` and, on a post's page, \`article\`. Posts are written in the blog manager.
- LANGUAGES AND MARKETS: the page is served in the visitor's language and currency. Prices arrive already converted and formatted. A language or currency switch is a hook, never a typed list.
- PICTURES are image_picker settings holding an address in the creator's media (or a product's own picture, read from the product). Print one with | asset behind {% if %}, with width, height and alt.
- THE STORE'S OWN PICTURES (its logo, product pictures, collection and post covers, the creator's uploads) are listed with ids (pic_…) and their sizes when recorded. A picture setting set to an id gets that picture. A product, collection or post section shows the real pictures through its binding; a made or stock picture never stands for a product, and never sits beside a person's name as their photograph.
- A PICTURE YOU MAKE is made from your description exactly as written: the platform adds only the frame's shape and "no lettering, no logos, no real person". Files are 1536x1024 (3:2), 1024x1536 (2:3) or 1024x1024; the frame the section draws crops the rest. A page serves one of the store's files resized to the width it is drawn at, and reserves its shape from the size in the file's name.
- ONE PICTURE, ONE SPOT. A finished site has no picture in two spots, none of a template's own pictures, alt text in the site's language on every picture that is not decoration, and no empty frame where a picture is missing.`
}

function pageTemplatesText(): string {
  return `PAGE TEMPLATES (pages the platform routes to; each is designed like any page, by key)
${PAGE_TEMPLATES.map((t) => `- ${t.key} (${t.title}, ${t.url}): ${t.reads}`).join("\n")}
A template nobody placed sections on still works: the platform draws its plain working layout in the site's colours and fonts.`
}

/*
  Round 84: THE PAGES THE PLATFORM SERVES ITSELF, AND THE PARTS OF A SITE THAT WORK, as registries. The owner: the AI
  must make "a site with all its pages, the searches and drawers and functionality". A model that does not know that
  /account exists links nowhere for "Sign in"; one that does not know who draws the cart drawer writes a dead one.
  The finish check (lib/ai-builder/agent/site-whole.ts) holds a site to these same facts.
*/

/** Addresses every website has that are not pages or templates to design: the platform draws and runs them. Link to them; never rebuild them. */
export const PLATFORM_PAGES: readonly { url: string; what: string }[] = [
  { url: "/account", what: "the customer's account: orders, downloads, courses, memberships, addresses (routes.account_url). Signed out, it is the sign in page" },
  { url: "/account/login", what: "sign in and sign up, one page" },
  { url: "/wishlist", what: "what the visitor saved with a wishlist heart" },
  { url: "/collections", what: "every collection, as a list" },
  { url: "/blogs", what: "the blog, when it has posts" },
  { url: "/cart", what: "the cart page (routes.cart_url); checkout starts from it or from the cart drawer" },
  { url: "/search", what: "search results (routes.search_url); reads ?q=" },
]

/** The working parts of a site, with who draws each on the two kinds of site. Facts about the platform, read by the prompt and the finish check's messages. */
export const SITE_PARTS: readonly { part: string; own: string; template: string }[] = [
  { part: "Header and footer", own: "components you write, placed once with group header / footer; each reads a menu through a link_list setting", template: "the theme's header and footer sections, on home; their buttons (cart, search, account, language and currency) are settings of those sections" },
  { part: "Menus", own: "data by handle (main-menu, footer), set with set_menu; add_page adds a page's link", template: "the store's menus, set with set_menu; a page is linked at /pages/<key>" },
  { part: "Phone menu", own: "a data-storelib-menu button opens the built-in drawer, or your own data-storelib-menu-panel", template: "the theme's header draws it" },
  { part: "Cart drawer", own: "a data-storelib-cart button opens the built-in drawer; a data-storelib-cart-panel of your own replaces it. Every add to cart opens it", template: "the theme's own drawer; theme settings decide what an add does (drawer or cart page) and what the drawer shows" },
  { part: "Search", own: "a data-storelib-search button opens the built-in window, or your own data-storelib-search-panel; or a form with action /search and a field named q", template: "the theme's search (popup, drawer, centred or a bar in the header), chosen in theme settings" },
  { part: "Search as you type", own: "the search panel, built in or yours, finds products, pages and posts while the visitor types; Enter opens /search", template: "a theme setting switches suggestions on, and another says what they include" },
  { part: "Quick view", own: "there is no hook for it: a card links to the product's page. A section's script can show and hide what its template already drew, and cannot load another product", template: "a theme setting puts a quick view button on product cards" },
  { part: "Wishlist", own: "a data-storelib-wishlist=\"<product id>\" heart saves the product; the list is /wishlist", template: "theme settings switch the hearts and the wishlist on" },
  { part: "Add to cart and Buy now", own: "data-storelib-add-to-cart=\"<product id>\" (data-variant-id for an option); Buy now is a link to checkout_url", template: "the theme's product section and product cards, drawn with the store's real products" },
  { part: "Account", own: "a link to routes.account_url", template: "the header's account button" },
  { part: "Languages and currencies", own: "the locale and currency hooks, shown only when the store has more than one", template: "the theme's own switches, in the header or footer section's settings" },
  { part: "Logo and favicon", own: "theme.logo.url (theme.logo.text is the store's name when there is no picture); the favicon is the site's setting", template: "theme settings logo, mobile_logo and favicon (a picture address each)" },
  { part: "Search titles", own: "set_seo for home and each page you add", template: "set_seo for home and each page you add" },
]

function wholeSiteText(flow: "template" | "scratch" | "both"): string {
  const col = (p: (typeof SITE_PARTS)[number]) => (flow === "template" ? p.template : flow === "scratch" ? p.own : `on a site of your own components: ${p.own}. On a template site: ${p.template}`)
  return `A WHOLE SITE: ITS PAGES AND ITS WORKING PARTS
A page key is stored and drawn at an address: home at /; a page you add at /<key> (on a template site /pages/<key>); a template at the address in PAGE TEMPLATES above (one product template draws every product at /products/<slug>, one collection template every collection at /collections/<handle>, "products" is the whole shop at /products, on a template site /collections/all).
The platform serves these itself on every site. Link to them, never rebuild them:
${PLATFORM_PAGES.map((p) => `- ${p.url}: ${p.what}`).join("\n")}
Policy pages (refund, privacy, terms) are ordinary pages when the site has them; their words are the creator's to write.
WHAT A SITE NEEDS DEPENDS ON WHAT THE STORE HAS. The brief lists it for this store, from its data. In general: every kind of product it sells can be bought from somewhere a visitor can reach; the shop's list at /products shows the store's products and leaves out memberships and community tiers, which are bought from their own product page or a section bound to them; a booking form and a community are reached through a bound section or a link; a blog with posts is linked.
The working parts, and who draws each:
${SITE_PARTS.map((p) => `- ${p.part}: ${col(p)}.`).join("\n")}
AN EMPTY STORE still gets a site that works: sections that show products read them from the store and draw nothing for a visitor while there are none, so the day a product is published it appears, on the shop, in collections and on its own page, with no change to the site. Nothing is typed in to stand for a product.
LANGUAGES AND MARKETS: write in the store's default language; the platform serves the other languages from its translations and converts prices per market. Never type a currency symbol, a converted price or a translated copy of a section.`
}

const ON_A_TEMPLATE = `A SITE ON A STORELIB TEMPLATE
- Its sections are the template theme's own files (sections/<type>.storelib, read only). You build by placing them and setting them: which sections on which page in which order, each section's settings, its blocks (items) and their settings, and the theme's own settings (fonts, colour schemes, spacing, buttons).
- Every section and block has a schema: its setting ids, each with a type and, for a choice, its allowed values. Only those ids exist; a value for another id is refused, and so is a choice that is not offered.
- The template arrives with sample words, sample pictures and sample menus. They belong to no one. The site is finished when every page a visitor can reach says this business's own words and shows none of the template's pictures (each replaced by one of the store's own or one made for this business, or cleared where the section draws well without), and pages it does not need are removed.
- What must stay wired: the header's and footer's menu settings (they point at the store's menus), product and collection settings (they point at real products; left empty a product section shows the store's own products), form settings, and the cart, search and account links the header draws. Change what a section says and how it is laid out; do not replace a live binding with typed text.
- A section of your own (sections/ai_<slug>.storelib) can stand beside the template's sections on any page, and reads the same theme settings.`

const FROM_SCRATCH = `A SITE WRITTEN AS ITS OWN COMPONENTS
- Each section is a file you write: sections/ai_<slug>.storelib (or blocks/ai_<slug>.storelib, snippets/ai_<slug>.storelib). The file's <schema> is what the creator edits in the sidebar, so every word a visitor reads is a setting, every picture an image_picker, every link a url setting, every repeating thing a block type. A schema with no settings is refused.
- The schema's defaults (and its first preset's blocks) are what the section shows when placed, so they are the site's real words.
- A blank site draws no built-in header, footer, cart drawer, search window or switches: the site's own header (schema "kind": "header", "enabled_on": { "groups": ["header"] }, a link_list setting for the menu) and footer ("kind": "footer") are components too, placed with group "header" / "footer". The cart, search and switches are built from the hooks.
- Nothing remote: no <script src>, <link>, @import, iframe (except through the embed filter) or https address typed into a file. Fonts come from Theme settings.
- Read shared values, do not hard code them: scheme colours ({{ scheme.<key> }} on the root as CSS variables), design tokens (var(--t-<name>)), fonts (var(--theme-font-heading), var(--theme-font-body)), page width (var(--theme-page-width)).`

const TRUTH = `WHAT IS TRUE
- Use the store's real content: its name, its products, its pictures, its pages, the creator's own words in the request.
- Never invent a fact: no made up review, testimonial, rating, customer or client count, press mention, award, price, discount, opening hours, address, phone number, team member or year in business. A fact you were not given is left out, with the section written so it reads complete without it.
- Never leave a placeholder (lorem ipsum, "Your text here", a bracketed slot, a note to the owner) where a visitor can read it.`

/**
 * What Storelib is and how a site reads its data, as one text. Platform knowledge only: it never says what a
 * good site looks like.
 */
export function storelibKnowledge(opts: StorelibKnowledgeOptions = {}): string {
  const flow = opts.flow ?? "both"
  const parts: string[] = [WHAT_STORELIB_IS, HOW_A_SITE_IS_STORED, storeDataText(), pageTemplatesText(), wholeSiteText(flow)]
  if (flow !== "scratch") parts.push(ON_A_TEMPLATE)
  if (flow !== "template") parts.push(FROM_SCRATCH)
  if (opts.hooks !== false) parts.push(hooksText())
  if (opts.format !== false) {
    parts.push(`THE SECTION FILE FORMAT\n${CORE_FORMAT}`)
    /* Round 84: every schema key, every setting type with what the template reads from it, and what a finished section has. The whole example file is looked up (search_knowledge "section example"). */
    parts.push(`${sectionSchemaSpec()}\n  search_knowledge "section example" gives one whole file that passes every check, for where each part goes.`)
    const topics = topicsById([...(opts.topics ?? SITE_TOPICS)])
    if (topics) parts.push(topics)
  }
  if (opts.motion !== false) parts.push(motionText(opts.motion ?? "list"))
  parts.push(TRUTH)
  return parts.join("\n\n")
}

/** One part of the knowledge by a word in the question, for a lookup tool: the matching topics, most relevant first. */
export function storelibKnowledgeSearch(query: string, limit = 4): { id: string; title: string; body: string }[] {
  const q = String(query ?? "").slice(0, 400)
  const title = (text: string) => text.split(/[.:\n]/)[0].slice(0, 90)
  const named = TOPICS.filter((t) => q.toLowerCase().includes(t.id) || q.toLowerCase().includes(t.id.replace(/-/g, " ")))
  const matched = TOPICS.filter((t) => !named.includes(t) && t.triggers.test(q))
  const topics = [...named, ...matched].map((t) => ({ id: t.id, title: title(t.text), body: t.text }))
  const out: { id: string; title: string; body: string }[] = []
  const extra: { id: string; title: string; body: string; when: RegExp }[] = [
    /* Round 84: first, so a question about the format is answered with the format itself. */
    { id: "section-example", title: "One whole section file, for where each part goes", body: formatExampleText(), when: /example|sample|whole file|complete (?:section|file)|format example|skeleton|boilerplate|starter/i },
    { id: "section-schema", title: "The section schema: keys, setting types, what a finished section has", body: sectionSchemaSpec(), when: /schema|setting types?|control|preset|block types?|range|select|picker|richtext|what (?:does|can) a setting|complete section/i },
    { id: "store-data", title: "Store data and bindings", body: storeDataText(), when: /data|bind|product|collection|price|variant|review|customer|account|market|language|currency|cart|checkout/i },
    { id: "page-templates", title: "Page templates", body: pageTemplatesText(), when: /template|product page|collection page|search|404|cart page|blog/i },
    { id: "whole-site", title: "A whole site: its pages and working parts", body: wholeSiteText("both"), when: /whole|complete|drawer|search|predictive|quick ?view|wishlist|account|login|market|language|currenc|favicon|logo|seo|route|address|empty store|no products|membership|booking/i },
    { id: "template-site", title: "A site on a Storelib template", body: ON_A_TEMPLATE, when: /template|materia|theme|section|block|demo|sample/i },
    { id: "own-components", title: "A site written as its own components", body: FROM_SCRATCH, when: /component|scratch|blank|header|footer|write|file|schema/i },
    { id: "motion-islands", title: "Motion islands", body: motionText("full"), when: /motion|island|3d|webgl|scrub|pinned|marquee|parallax|cursor|trail|shader|smooth scroll/i },
    { id: "hooks", title: "Storefront hooks", body: hooksText(), when: /hook|drawer|data-storelib|switch|locale|currency|sticky|icon|wishlist/i },
    { id: "storelib", title: "What Storelib is", body: `${WHAT_STORELIB_IS}\n\n${HOW_A_SITE_IS_STORED}`, when: /storelib|store|site|page|menu|creator|what is/i },
  ]
  /* The two format entries answer first when the question is about the format; the topics, then the rest, as before. */
  for (const e of extra.slice(0, 2)) if (e.when.test(q)) out.push({ id: e.id, title: e.title, body: e.body })
  out.push(...topics)
  for (const e of extra.slice(2)) if (e.when.test(q)) out.push({ id: e.id, title: e.title, body: e.body })
  return out.slice(0, Math.max(1, limit))
}
