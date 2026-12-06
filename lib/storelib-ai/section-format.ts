/**
 * ===========================================================================
 *  THE SECTION SCHEMA, EXACTLY, MADE FROM THE REGISTRIES THAT ENFORCE IT
 *  (round 84)
 * ===========================================================================
 * The owner: "Make sure it ... understands Storelib, and gives them design
 * settings, schema and blocks."
 *
 * A model that writes a section was told the setting types as a row of names
 * (knowledge.ts CORE_FORMAT) and the schema in a paragraph. It then guessed
 * which keys a range takes, what a product_picker hands the template and
 * whether a preset may hold blocks, and the compiler sent the file back. So
 * this is the reference written out once:
 *
 *   schemaKeysText     every key a schema, a setting, a block and a preset
 *                      may hold, from lib/storelib-ai/schema-keys.ts (the
 *                      list the checker refuses unknown keys against)
 *   settingTypesText   every setting type, what it holds, the extra keys it
 *                      reads and whether it can vary by screen, from the
 *                      control registry (lib/storelib-theme/controls)
 *   COMPLETE_SECTION   what a finished section has, each line a fact that
 *                      lib/storelib-ai/first-class.ts or the compiler checks
 *   FORMAT_EXAMPLE     one whole file that compiles and passes every check,
 *                      showing where each part goes. It demonstrates
 *                      STRUCTURE: its few CSS rules are layout plumbing, not
 *                      a look to copy, and it says so.
 *
 * Nothing here says what a good section looks like. tests/
 * section-ai-quality-r84.test.ts compiles the example and holds the lists to
 * the registries.
 *
 * Pure text. Stable for the life of a deployment, so it sits in a cached
 * system prefix.
 */
import { CONTROLS, CONTROL_TYPES } from "@/lib/storelib-theme/controls/registry"
import { BLOCK_KEYS, PRESET_BLOCK_KEYS, PRESET_KEYS, SECTION_KEYS, SETTING_BASE } from "./schema-keys"

const firstSentence = (text: string) => {
  const cut = text.search(/\.(?:\s|$)/)
  /* A worked date in a prompt reads as today's date to a model, and makes a cached prefix look dated: the shape is said in SETTING_VALUES. */
  return (cut < 0 ? text : text.slice(0, cut + 1)).replace(/,? written as [^.]*(?=\.$)/, "").replace(/\s+/g, " ").trim()
}

/** Every setting type on one line: what it holds, its extra keys, whether it takes a value per screen. From the registry. */
export function settingTypesText(): string {
  const lines = CONTROL_TYPES.map((t) => {
    const c = CONTROLS[t]
    const extra = [c.accepts.length ? `keys: ${c.accepts.join(", ")}` : "", c.responsive ? "responsive" : "", c.value === "none" ? "no value" : ""].filter(Boolean).join("; ")
    return `  ${t}: ${firstSentence(c.description)}${extra ? ` [${extra}]` : ""}`
  })
  return `SETTING TYPES (every one there is; any other "type" is refused)\n${lines.join("\n")}`
}

/** The keys each part of a schema may hold. From the list the checker refuses unknown keys against. */
export function schemaKeysText(): string {
  return `SCHEMA KEYS (a key not listed is refused)
  schema: ${SECTION_KEYS.filter((k) => k !== "shopify" && k !== "language_version" && k !== "migrations").join(", ")}
  setting: ${SETTING_BASE.join(", ")}, plus the keys its type lists below, plus "responsive": true where the type allows it
  block: ${BLOCK_KEYS.join(", ")}
  preset: ${PRESET_KEYS.join(", ")}
  preset block: ${PRESET_BLOCK_KEYS.join(", ")}`
}

/** What the template is handed for the types that are not a plain value. */
export const SETTING_VALUES = `WHAT THE TEMPLATE READS (settings.<id> for a section setting, block.settings.<id> inside the block loop)
  text, textarea, number, range, toggle, checkbox, select, radio, alignment, color, font_picker, icon_picker, datetime (an ISO date, or date and time), focal_point: the value itself. A range prints the number only: write the unit in the CSS (padding: {{ settings.padding_top }}px).
  inline_richtext, richtext, html: markup. Print it with | raw: inline_richtext inside the heading element, richtext and html inside a <div>.
  image_picker, video_picker, file_picker: an address. Print it with | asset behind {% if settings.image %}; an <img> also takes width, height and alt. image_gallery: a list of addresses, looped.
  url: an address. Print it with | url: href="{{ settings.button_url | default: '#' | url }}".
  video_url: a link. Print it with | embed as an iframe's src, with "capabilities": ["embed"].
  color_scheme: a scheme's key. Put it on the outermost element as data-scheme="{{ settings.color_scheme }}" and read the scheme's colours as {{ scheme.<key> }}.
  link_list: { handle, title, links }, each link { title, url, links }. Loop settings.menu.links.
  product_picker: the product (title, price, compare_price, image, images, url, checkout_url, available, variants). product_list: a list of them, looped. collection_picker: the collection (title, url, image, products). collection_list: a list. page_picker, community_picker, form_picker: the thing chosen, printed as its address or drawn by its id.
  header, paragraph, divider: only draw in the sidebar. Use header to group the panel (Content, Layout, Style).`

/** What a finished section has. Each line is checked in code; the answer to a file that misses one says which. */
export const COMPLETE_SECTION = `A COMPLETE SECTION (each line is checked; a file that misses one comes back with the line it missed)
  NAME AND PLACE. "name" is what the creator reads in the sidebar and in Add section: two or three words for what it shows. "category" files it in Add section.
  A PRESET. "presets": [{ "name": ... }] is what makes Add section offer it. A preset takes each setting's default; with blocks it lists the blocks it starts with, each with its own "settings". Defaults and preset blocks are the section's real starting content.
  EVERYTHING THE CREATOR WOULD CHANGE IS A SETTING: each piece of text, each picture, each link, the colour scheme, the spacing, the alignment and each layout choice. Every setting is read by the template or the CSS, and every name the template reads is declared: a setting nothing reads, and a read nothing declares, are both refused.
  THE TYPE IS WHAT THE VALUE IS: a link is url (never text), a picture image_picker, a heading inline_richtext, a paragraph richtext, a colour color (its default may be "scheme.heading"), a size range with "min", "max", "step" and "unit", a choice select or radio with "options": [{ "label", "value" }], a product product_picker, products product_list, a collection collection_picker.
  REPEATING CONTENT IS BLOCKS: one block type with its own settings, looped with {% for block in blocks %}, data-block-id="{{ block.id }}" on each block's outer element so the canvas can select it, "limit" or "max_blocks" where the layout has one. Never title_1, title_2, title_3.
  STORE DATA IS BOUND, NOT TYPED: products, collections, prices, menus and forms come through their pickers and the page's own objects.
  PICTURES HAVE A SIZE: width and height on the <img>, or aspect-ratio on its frame with object-fit: cover, so nothing moves when it loads.
  IT WORKS TWICE ON ONE PAGE: no fixed id; ids are built from {{ section.id }}; a script queries inside root.
  IT FITS A PHONE AND A LAPTOP: one column first, wider layouts inside @container.
  WHAT CAN BE CLICKED IS A <button> OR AN <a>; motion stops under prefers-reduced-motion.
  AN EDIT KEEPS EVERY SETTING ID AND BLOCK TYPE. Content is saved under them: a renamed id strands what the creator wrote. Change "label" to rename something in the sidebar; add new ids for new things.`

/**
 * One whole section, for where each part goes. It compiles and passes every
 * check (tests/section-ai-quality-r84.test.ts). The CSS is only what the
 * structure needs.
 */
export const FORMAT_EXAMPLE = `<template>
<section class="fe" data-scheme="{{ settings.color_scheme }}" style="--s-bg: {{ scheme.bg }}; --s-text: {{ scheme.text }}; --s-heading: {{ settings.heading_color }}; --s-border: {{ scheme.border }}; --s-btn: {{ scheme.primary_btn_bg }}; --s-btn-text: {{ scheme.primary_btn_text }}; --s-btn-hover: {{ scheme.primary_btn_hover_bg }}; --s-pt: {{ settings.padding_top }}px; --s-pb: {{ settings.padding_bottom }}px; --fe-gap: {{ settings.gap }}px;">
  <div class="fe__in fe__in--{{ settings.layout }}">
    <div class="fe__copy" style="text-align: {{ settings.align }};">
      <h2 class="fe__h">{{ settings.heading | raw }}</h2>
      {% if settings.body != blank %}<div class="fe__body">{{ settings.body | raw }}</div>{% endif %}
      {% if settings.button_label != blank %}<a class="fe__btn" href="{{ settings.button_url | default: '#' | url }}">{{ settings.button_label }}</a>{% endif %}
    </div>
    {% if settings.image %}
      <figure class="fe__media"><img src="{{ settings.image | asset }}" alt="{{ settings.image_alt }}" width="1200" height="900" loading="lazy" decoding="async"></figure>
    {% elsif page.in_editor %}
      <div class="fe__media fe__media--empty">{{ settings.image_hint }}</div>
    {% endif %}
    <ul class="fe__list">
      {% for block in blocks %}
        <li class="fe__item" data-block-id="{{ block.id }}">
          <h3 class="fe__item-h">{{ block.settings.title | raw }}</h3>
          <div class="fe__item-p">{{ block.settings.text | raw }}</div>
          {% if block.settings.link_label != blank %}<a class="fe__link" href="{{ block.settings.link_url | default: '#' | url }}">{{ block.settings.link_label }}</a>{% endif %}
        </li>
      {% else %}
        {% if page.in_editor %}<li class="fe__item">{{ settings.empty_text }}</li>{% endif %}
      {% endfor %}
    </ul>
  </div>
</section>
</template>

<style scoped>
.fe { container-type: inline-size; background: var(--s-bg); color: var(--s-text); }
.fe__in { display: grid; gap: var(--fe-gap); max-width: var(--theme-page-width, 1200px); margin: 0 auto; padding: var(--s-pt) var(--theme-padding-x, 24px) var(--s-pb); }
.fe__h { margin: 0; color: var(--s-heading); font-family: var(--section-heading-font, var(--theme-font-heading)); font-size: var(--section-heading-size, 32px); line-height: var(--section-heading-line-height, 1.15); }
.fe__media { margin: 0; aspect-ratio: 4 / 3; overflow: hidden; }
.fe__media img { display: block; width: 100%; height: 100%; object-fit: cover; }
.fe__list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--fe-gap); }
.fe__item { border-top: 1px solid var(--s-border); padding-top: 16px; }
.fe__btn { display: inline-block; padding: 12px 20px; background: var(--s-btn); color: var(--s-btn-text); text-decoration: none; transition: background-color 0.2s; }
.fe__btn:hover { background: var(--s-btn-hover); }
@container (min-width: 760px) { .fe__in--split { grid-template-columns: 1fr 1fr; } .fe__in--split .fe__list { grid-column: 1 / -1; grid-template-columns: repeat(3, 1fr); } }
@media (prefers-reduced-motion: reduce) { .fe__btn { transition: none; } }
</style>

<schema>
{
  "schema_version": 1,
  "type": "format_example",
  "name": "Points with picture",
  "category": "content",
  "description": "A heading, a paragraph, a button, a picture and a list of points.",
  "settings": [
    { "type": "header", "id": "hdr_content", "label": "Content" },
    { "type": "inline_richtext", "id": "heading", "label": "Heading", "default": "What is included" },
    { "type": "richtext", "id": "body", "label": "Text", "default": "<p>Six lessons, the worksheets and a group call each month.</p>" },
    { "type": "text", "id": "button_label", "label": "Button label", "default": "See the course" },
    { "type": "url", "id": "button_url", "label": "Button link", "default": "/products" },
    { "type": "image_picker", "id": "image", "label": "Picture" },
    { "type": "text", "id": "image_alt", "label": "Picture description" },
    { "type": "text", "id": "image_hint", "label": "Empty picture note (editor only)", "default": "Choose a picture" },
    { "type": "text", "id": "empty_text", "label": "Empty list note (editor only)", "default": "Add a point" },
    { "type": "header", "id": "hdr_layout", "label": "Layout" },
    { "type": "select", "id": "layout", "label": "Layout", "options": [{ "label": "Stacked", "value": "stack" }, { "label": "Side by side", "value": "split" }], "default": "split" },
    { "type": "alignment", "id": "align", "label": "Text alignment", "default": "left" },
    { "type": "range", "id": "gap", "label": "Gap", "min": 8, "max": 64, "step": 4, "unit": "px", "default": 32 },
    { "type": "range", "id": "padding_top", "label": "Top padding", "min": 0, "max": 160, "step": 4, "unit": "px", "default": 72 },
    { "type": "range", "id": "padding_bottom", "label": "Bottom padding", "min": 0, "max": 160, "step": 4, "unit": "px", "default": 72 },
    { "type": "header", "id": "hdr_style", "label": "Style" },
    { "type": "color_scheme", "id": "color_scheme", "label": "Colour scheme", "default": "white" },
    { "type": "color", "id": "heading_color", "label": "Heading colour", "default": "scheme.heading" }
  ],
  "blocks": [
    { "type": "point", "name": "Point", "limit": 12, "settings": [
      { "type": "inline_richtext", "id": "title", "label": "Title", "default": "Weekly lesson" },
      { "type": "richtext", "id": "text", "label": "Text", "default": "<p>A new lesson every Monday.</p>" },
      { "type": "text", "id": "link_label", "label": "Link label" },
      { "type": "url", "id": "link_url", "label": "Link" }
    ] }
  ],
  "max_blocks": 12,
  "presets": [
    { "name": "Points with picture", "blocks": [
      { "type": "point", "settings": { "title": "Weekly lesson", "text": "<p>A new lesson every Monday.</p>" } },
      { "type": "point", "settings": { "title": "Worksheets", "text": "<p>One to print for each lesson.</p>" } },
      { "type": "point", "settings": { "title": "Group call", "text": "<p>Once a month, recorded.</p>" } }
    ] }
  ]
}
</schema>`

/** The schema reference as one block: keys, setting types, what the template reads, what a finished section has. */
export function sectionSchemaSpec(): string {
  return [schemaKeysText(), settingTypesText(), SETTING_VALUES, COMPLETE_SECTION].join("\n\n")
}

/** The example with what it is for, so it is read as structure. */
export function formatExampleText(): string {
  return `ONE WHOLE SECTION FILE, FOR WHERE EACH PART GOES. It compiles and passes every check. It shows structure only: grouped settings, a block type with a filled preset, a sized picture, a link, the colour scheme, spacing ranges, a layout choice, an editor-only empty state. Its CSS is the least the structure needs and is not a look to copy; the design of your section is yours.\n\n${FORMAT_EXAMPLE}`
}
