/**
 * The tools as the provider sees them: JSON schemas built from the
 * contract's input shapes (lib/ai-builder/agent-tools.ts AgentToolInputs).
 * Keep the two in step; tests/ai-builder-agent.test.ts checks every name has
 * exactly one spec.
 *
 * Changed on purpose (round 83): the visual concept schema, the creative
 * brief refinements and the starting template browser are gone from what the
 * model is offered. report_progress takes the plan in the model's own words;
 * list_pages can show one page in full; set_tokens reaches a template site's
 * theme settings and the menus.
 */
import type { ToolSpec } from "@/lib/sites/agent/types"
import { AGENT_TOOL_NAMES, type AgentToolName } from "../types"
import { SEARCH_KNOWLEDGE_TOOL } from "./knowledge"
import { DESIGN_BINDINGS, DESIGN_CONTROLS } from "../site-settings"

const PHASES = ["brief", "plan", "build", "verify", "repair", "finish"]
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false })
const str = (description: string) => ({ type: "string", description })

const PLACED_SECTION = obj(
  {
    id: str("An existing section's id keeps that section (its settings and items stay unless you send new ones). Omit for a new one."),
    type: str("The section's type: a component you wrote (ai_<slug>) or a section this site's theme has (list_pages and the brief name them)."),
    settings: { type: "object", description: "Values by setting id. Only ids the section's schema has; a choice only from its allowed values." },
    blocks: { type: "array", description: "The section's items, in order. Left out on a new section: it starts with its preset's items. Sent: these replace its items.", items: obj({ id: { type: "string" }, type: { type: "string" }, settings: { type: "object" } }, ["type"]) },
    group: { type: "string", enum: ["header", "footer", "overlay"], description: "Only for a header, footer or overlay component. Site-wide: shown on every page." },
    hidden: { type: "boolean" },
  },
  ["type"],
)

/* The site plan (lib/ai-builder/agent/site-plan.ts readSitePlan): only read, never judged. */
const SITE_PLAN = {
  type: "array",
  description: "Your plan: the pages and templates the finished site will have, each with its sections in order, in your own words. Send it again whenever it changes.",
  items: obj(
    {
      key: str("Page key or template key, e.g. home, about, product, collection."),
      sections: { type: "array", items: { type: "string" }, description: "One short line per section, in order: what it is and what it is for." },
      reason: str("Optional note on the page."),
    },
    ["key", "sections"],
  ),
}

const MENU_LINKS = { type: "array", items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" }, links: { type: "array", items: { type: "object" } } }, required: ["title", "url"] } }

const MANIFEST = {
  type: "object",
  description: "Optional. The component's editable props; written into the file's <schema> for you (replaces any <schema> in content).",
  properties: {
    type: { type: "string" },
    name: { type: "string" },
    description: { type: "string" },
    category: { type: "string" },
    runtime: { type: "string", enum: ["storelib"] },
    props: { type: "array", items: { type: "object" } },
    items: { type: "array", items: { type: "object" } },
    maxItems: { type: "number" },
    placement: { type: "object" },
    capabilities: { type: "array", items: { type: "string" } },
  },
  required: ["type", "name", "props", "placement", "capabilities", "runtime"],
}

export const TOOL_SPECS: Record<AgentToolName, ToolSpec<AgentToolName>> = {
  list_files: { name: "list_files", description: "List the website's files (paths and when each was saved). Theme files are readable; you write only sections/ai_*, blocks/ai_*, snippets/ai_* .storelib files.", parameters: obj({ prefix: str("Only paths starting with this, e.g. \"sections/\".") }) },
  read_file: { name: "read_file", description: "Read a file's current draft text and its version. Read a file before you edit it. Also reads the theme's own sections, to see exactly what a section draws and which settings it has.", parameters: obj({ path: str("e.g. sections/ai_hero.storelib") }, ["path"]) },
  write_file: { name: "write_file", description: "Write a whole component file (.storelib: <template>, <style scoped>, optional <script>, <schema>). It is compiled and checked first; a file with errors is NOT saved and the errors come back with line numbers. Saved as a draft.", parameters: obj({ path: str("sections/ai_<slug>.storelib or blocks/ai_<slug>.storelib"), content: str("The whole file."), manifest: MANIFEST }, ["path", "content"]) },
  edit_file: { name: "edit_file", description: "Replace one exact piece of a file you have read. `old` must occur exactly once. Checked like write_file. Prefer this for small changes.", parameters: obj({ path: { type: "string" }, old: { type: "string" }, new: { type: "string" } }, ["path", "old", "new"]) },
  delete_file: { name: "delete_file", description: "Delete one of your ai_ component files. Remove it from every page first.", parameters: obj({ path: { type: "string" } }, ["path"]) },
  list_pages: {
    name: "list_pages",
    description:
      "With no arguments: every page and template and the sections on each (id, type, group); templates are listed even before they hold anything, with where a visitor meets them and what their sections can read. " +
      "With `page`: that one page in full: each section's current settings, its items (blocks) with their ids and settings, items inside items too (each by its path, outer/inner), and what its schema allows (can_set: every setting id with its type or its allowed choices; block_types: the same per item type). Read a page this way before changing it. " +
      "With `theme`: true, on a site built on a Storelib template: the theme's own settings and colour schemes, as they are now.",
    parameters: obj({ page: str("A page or template key, e.g. home."), theme: { type: "boolean", description: "true: the theme's own settings instead of pages." } }),
  },
  add_page: { name: "add_page", description: "Add a page a visitor navigates to. It is added to the site's main menu and gets its own search title and description. The answer gives its address.", parameters: obj({ key: str("lowercase letters, digits and dashes, e.g. coaching"), title: str("What the menu and the tab call it."), seo: obj({ title: { type: "string" }, description: { type: "string" } }) }, ["key", "title"]) },
  remove_page: { name: "remove_page", description: "Take a page off the site (not home or a template), with every menu link to it. For a page this site does not need.", parameters: obj({ key: str("The page key, e.g. faqs.") }, ["key"]) },
  set_page_sections: { name: "set_page_sections", description: "Set a page's or a template's sections, in order. A section sent with its id is kept; sections you leave out are removed from that page; header/footer sections (with `group`) are site-wide and only change when you send one. A template (product, collection, products, search, cart, 404, contact, blogs, article) needs no add_page.", parameters: obj({ page: str("Page or template key, e.g. home, about, product, collection"), sections: { type: "array", items: PLACED_SECTION } }, ["page", "sections"]) },
  set_section_settings: { name: "set_section_settings", description: "Change some settings of one placed section; the others keep their values. With blockId, change one of its items instead (an item inside another by its path, outer/inner). To add, remove or reorder items use set_section_blocks. Ids and choices are the schema's (list_pages with `page` shows them); a wrong id is refused with the real ones.", parameters: obj({ page: { type: "string" }, sectionId: { type: "string" }, settings: { type: "object" }, blockId: { type: "string", description: "One item of the section (its block id from list_pages with `page`, or from set_page_sections)." } }, ["page", "sectionId", "settings"]) },
  set_tokens: {
    name: "set_tokens",
    description:
      "Set the site's shared settings. Send any of: " +
      "`tokens`, for your own components: colours become the `site` and `site_inverse` colour schemes; fonts, type scale, corner radius, shadow, spacing and motion become Theme settings; `custom` becomes CSS variables --t-<name>. " +
      "`settings`: the Theme settings the creator sees for a site of your own components, in groups; each comes out as var(--t-<id>). A setting with `token` stands for that token; one without gives `type` (color, range, select, toggle) and a starting `value`. Sending settings replaces the declared list. " +
      "`theme`, on a site built on a Storelib template: the theme's own setting ids with new values, and `color_schemes` by scheme id (list_pages with `theme`: true shows them all). " +
      "Menus have their own tool, set_menu (`menus` here still works: by menu handle, the whole list of that menu's links).",
    parameters: obj({
      tokens: obj({
        colors: obj({ background: { type: "string" }, surface: { type: "string" }, text: { type: "string" }, muted: { type: "string" }, accent: { type: "string" }, accentText: { type: "string" }, border: { type: "string" }, inverse: obj({ background: { type: "string" }, text: { type: "string" }, accent: { type: "string" } }) }),
        fonts: obj({ heading: { type: "string" }, body: { type: "string" }, accent: { type: "string" } }),
        radius: obj({ small: { type: "number" }, medium: { type: "number" }, large: { type: "number" } }),
        spacing: obj({ scale: { type: "number" }, sectionY: { type: "number" }, pageWidth: { type: "number" }, gutter: { type: "number" } }),
        motion: obj({ level: { type: "string", enum: ["none", "subtle", "expressive"] }, style: { type: "string" }, durationMs: { type: "number" }, tier: { type: "string", enum: ["quiet", "balanced", "expressive"], description: "Components read it as var(--t-motion-*)." } }),
        typeScale: obj({ base: { type: "number", description: "Body size in px, 12 to 22." }, ratio: { type: "number", description: "Each heading step, 1.05 to 1.6." } }),
        shadow: { type: "string", enum: ["none", "sm", "md", "lg"] },
        custom: { type: "object", description: "name (no --t-) to CSS value. No url()." },
      }),
      settings: {
        type: "array",
        description: "The site's own Theme settings, in groups.",
        items: obj(
          {
            id: str("Group id, e.g. palette."),
            label: str("What the creator reads, e.g. Palette."),
            settings: {
              type: "array",
              items: obj(
                {
                  id: str("Lowercase, dashes; read as var(--t-<id>)."),
                  label: str("Short and plain."),
                  type: { type: "string", enum: [...DESIGN_CONTROLS] },
                  token: { type: "string", enum: Object.keys(DESIGN_BINDINGS), description: "The token this setting stands for, if any." },
                  value: { description: "Starting value of a setting of the site's own: a colour, a number, an option's value, or true/false." },
                  min: { type: "number" },
                  max: { type: "number" },
                  step: { type: "number" },
                  unit: { type: "string", description: "px, rem, em, %, ms, s, vw, vh, deg or empty." },
                  options: { type: "array", items: obj({ value: { type: "string" }, label: { type: "string" } }, ["value", "label"]) },
                  on: str("A toggle's CSS value when on, default 1."),
                  off: str("A toggle's CSS value when off, default 0."),
                  info: str("One short line of help, optional."),
                },
                ["id", "label"],
              ),
            },
          },
          ["label", "settings"],
        ),
      },
      theme: { type: "object", description: "A template site's own theme settings: { \"<setting id>\": value, \"color_schemes\": { \"<scheme id>\": { \"<colour key>\": \"#hex\" } } }. Only ids the theme has; each value the kind it is now." },
      menus: { type: "object", description: "By menu handle, the whole list of that menu's links: { \"main-menu\": [{ \"title\": \"Shop\", \"url\": \"/products\", \"links\": [...] }] }.", additionalProperties: MENU_LINKS },
    }),
  },
  list_capabilities: { name: "list_capabilities", description: "This store's real data, in full: products (with price, picture, description, variants and Buy now links), collections, communities, published forms, pages with their addresses, menus with their links, reviews and switched-on features, all with ids. Bind only these ids. `pictures` is every picture the store already has (its logo, product pictures, collection and post covers, the creator's uploads) and the ones this job made, each with an id (pic_…), what it is of and its size when recorded: a picture setting set to an id gets that picture. `made_in_this_job` says what each made picture was asked to show and where it went.", parameters: obj({}) },
  bind_data: { name: "bind_data", description: "Point a binding setting (product, products, collection, collections, community, page, menu, form) of a placed section at real ids from the store.", parameters: obj({ page: { type: "string" }, sectionId: { type: "string" }, prop: { type: "string" }, kind: { type: "string", enum: ["product", "products", "collection", "collections", "community", "page", "menu", "form"] }, ids: { type: "array", items: { type: "string" } }, blockId: { type: "string", description: "Bind a setting of one item of the section (a row with its own product)." } }, ["page", "sectionId", "prop", "kind", "ids"]) },
  search_knowledge: SEARCH_KNOWLEDGE_TOOL as ToolSpec<AgentToolName>,
  validate: { name: "validate", description: "Check one file, or (no path) every file you touched and every page: compile, schema, remote imports, bindings, links.", parameters: obj({ path: { type: "string" } }) },
  render_check: { name: "render_check", description: "Draw a page with the template engine and read it: empty sections, leftover template code, pictures without alt, heading order, broken internal links, and runtime errors the editor reported.", parameters: obj({ page: { type: "string" } }, ["page"]) },
  report_progress: {
    name: "report_progress",
    description:
      "Your plan and your progress. With phase \"plan\": `pages` (the pages the finished site will have, with their sections) and `tasks` (your steps, in order); on a new website the site can be changed once `pages` is in. Later: `tasks` set to the steps still open, so the list is always what is left; finish reminds you of any still open. `design` is optional: your own notes on the look you decided, kept and shown to you again if the job resumes.",
    parameters: obj({ phase: { type: "string", enum: PHASES }, label: str("A few plain words for the progress view: what you are doing now."), design: str("Optional. Your own notes on the look and structure you decided."), tasks: { type: "array", items: { type: "string" } }, pages: SITE_PLAN, skip: { type: "array", description: "Parts this store's site would need (the brief lists them by id) that you decided it should not have, each with why. The creator is told.", items: obj({ need: str("The need's id from the brief, e.g. search, cart, sell:course, theme."), reason: str("Why this site should not have it, in a sentence.") }, ["need", "reason"]) } }, ["phase", "label"]),
  },
  /*
    Round P (P1): pictures (lib/storelib-ai/images). Several in one turn are made side by side.
    Changed on purpose (round 84): the description is sent to the image model as written. Nothing about the look is
    added (no style, lens, light, palette or mood), so the tool says what is sent and which facts the model has to
    give; `style` is no longer offered; a set can be asked in one call; a picture can be placed by the tool.
  */
  generate_image: {
    name: "generate_image",
    description:
      "Make an original picture for the site and keep it in the creator's files. Your description is sent to the image model as you write it: only the frame's shape and the rule below are added, nothing about the look. So say everything the picture needs yourself: what it shows, the medium (photograph, illustration, render), the light, the colours (your palette is the one you set with set_tokens), the framing, and where it stays plain if words sit over it. " +
      "The file is made at 1536x1024 (landscape, 3:2), 1024x1536 (portrait, 2:3) or 1024x1024 (square): pick the one nearest the frame the slot draws (its aspect-ratio or ratio setting), since the frame crops the rest. A page serves it resized to the width it is drawn at. " +
      "Never in a picture: words, letters, logos, brands, a real person's likeness. Never a made picture of a product the store sells (its real pictures come through the product binding), and never a made face beside a person's name. " +
      "Answers { id, url, alt, width, height }. With `place`, the tool writes the url and the alt into that slot itself; otherwise set the picture setting to the url or the id. " +
      "For pictures that belong together (a gallery, a row of cards), send `set`: each picture's own description, with `shared` holding what they all have in common in your words; they are made side by side and answered in order. list_capabilities \"made_in_this_job\" shows what earlier pictures were asked to show. Limited per site. Refused or failed: the answer says why.",
    parameters: obj(
      {
        prompt: str("The whole description of one picture, as the image model should read it."),
        aspect: { type: "string", enum: ["landscape", "portrait", "square"], description: "landscape 3:2 (default), portrait 2:3, square 1:1." },
        purpose: str("What it is for, in a word or two (shown in the progress view)."),
        alt: str("Alt text for the page, in the site's language: what the picture shows, under 125 characters."),
        decorative: { type: "boolean", description: "true: the picture is decoration and gets an empty alt." },
        text_over: { type: "boolean", description: "true: words are laid over this picture on the page. Said to the image model as a fact." },
        place: obj({ page: { type: "string" }, sectionId: { type: "string" }, setting: str("The picture setting's id."), blockId: str("For an item of the section: its block id.") }, ["page", "sectionId", "setting"]),
        shared: str("With `set`: what every picture of the set has in common, in your words. Put before each description."),
        set: {
          type: "array",
          description: "Several pictures of one set in one call (at most 12). Each has its own prompt and may have aspect, purpose, alt, decorative, text_over and place.",
          items: obj(
            {
              prompt: str("This picture's own description."),
              aspect: { type: "string", enum: ["landscape", "portrait", "square"] },
              purpose: { type: "string" },
              alt: { type: "string" },
              decorative: { type: "boolean" },
              text_over: { type: "boolean" },
              place: obj({ page: { type: "string" }, sectionId: { type: "string" }, setting: { type: "string" }, blockId: { type: "string" } }, ["page", "sectionId", "setting"]),
            },
            ["prompt"],
          ),
        },
      },
      [],
    ),
  },
  find_photo: {
    name: "find_photo",
    description: "Find a licensed stock photo (Pexels) and keep it in the creator's files with the photographer's credit. Answers { id, url, alt, width, height }; with `place` the tool writes it into that slot. A stock photo is of somebody else's place, people and things: never of this store's products, team or customers. Counts toward the same limit as generate_image.",
    parameters: obj(
      {
        query: str("A few search words: the subject."),
        aspect: { type: "string", enum: ["landscape", "portrait", "square"] },
        purpose: str("What it is for, in a word or two."),
        alt: str("Alt text for the page, in the site's language."),
        decorative: { type: "boolean", description: "true: decoration, with an empty alt." },
        place: obj({ page: { type: "string" }, sectionId: { type: "string" }, setting: { type: "string" }, blockId: { type: "string" } }, ["page", "sectionId", "setting"]),
      },
      ["query"],
    ),
  },
  /* Round 84: menus, a page's search text and one section's items (./tools-impl.ts menuTool, seoTool, blocksTool). */
  set_menu: {
    name: "set_menu",
    description:
      "Set one menu the header or footer draws (a link_list setting names it by its handle: main-menu, footer). `links` replaces the whole menu, in order; or `add` puts links at the end and `remove` takes links out by url or title, leaving the rest. Every url must be an address this site has (a page, a product or collection address, /products, /collections, /cart, /search, /account, /blogs), a full https address, mailto: or tel:; a link to anywhere else is refused with the addresses the site has. On a site built on a Storelib template the menus are the store's and pages are at /pages/<key>.",
    parameters: obj(
      {
        handle: str("The menu's handle, e.g. main-menu or footer. A new handle makes a new menu."),
        links: { ...MENU_LINKS, description: "The whole menu, in order. Each { title, url, links? } (sub links two levels deep)." },
        add: { ...MENU_LINKS, description: "Links to add at the end, when `links` is not sent." },
        remove: { type: "array", items: { type: "string" }, description: "Urls or titles of links to take out, when `links` is not sent." },
        title: str("The menu's own name in the editor, optional."),
      },
      ["handle"],
    ),
  },
  set_seo: {
    name: "set_seo",
    description: "Set what a search result and a shared link show for a page: its title (under 70 characters) and description (under 160). `page` \"home\" sets the site's own. For home and every page you added; a template (product, collection, search...) takes its title from what it shows.",
    parameters: obj({ page: str("home, or a page key."), title: str("Under 70 characters."), description: str("Under 160 characters.") }, ["page"]),
  },
  set_section_blocks: {
    name: "set_section_blocks",
    description:
      "Set the items (blocks) of ONE placed section without touching the rest of the page. `blocks`: the whole list in order (an item sent with its id keeps its settings unless you send new ones; one left out is removed). Or `add` (new items at the end), `remove` (ids) and `order` (ids, first to last). `parentBlockId`: work inside a group item instead of the section's top level. Block types and setting ids are the schema's (list_pages with `page` shows block_types); a wrong one is refused with the real ones. Answers the items' ids in order.",
    parameters: obj(
      {
        page: { type: "string" },
        sectionId: { type: "string" },
        blocks: { type: "array", description: "The whole list of items, in order.", items: { type: "object", properties: { id: { type: "string" }, type: { type: "string" }, settings: { type: "object" }, blocks: { type: "array", items: { type: "object" } } } } },
        add: { type: "array", items: { type: "object", properties: { type: { type: "string" }, settings: { type: "object" }, blocks: { type: "array", items: { type: "object" } } }, required: ["type"] } },
        remove: { type: "array", items: { type: "string" } },
        order: { type: "array", items: { type: "string" } },
        parentBlockId: { type: "string", description: "An item that holds items (its id or path)." },
      },
      ["page", "sectionId"],
    ),
  },
  /* Kept in the contract's name list (lib/ai-builder/types.ts) so older checkpoints replay; no longer offered (TOOL_LIST). */
  list_templates: { name: "list_templates", description: "Not available.", parameters: obj({}) },
  finish: { name: "finish", description: "Say the website is done. Every check runs first: with anything open, finish is refused and you get the exact list to fix.", parameters: obj({ summary: str("Two or three plain sentences for the creator: what was made, and anything they should add themselves."), notes: { type: "array", items: { type: "string" } } }, ["summary"]) },
}

/** Tools in the contract that the model is no longer offered. Changed on purpose (round 83): browsing starting templates is a design reference. */
export const RETIRED_TOOLS: ReadonlySet<AgentToolName> = new Set<AgentToolName>(["list_templates"])

export const TOOL_LIST: ToolSpec<AgentToolName>[] = AGENT_TOOL_NAMES.filter((n) => !RETIRED_TOOLS.has(n)).map((n) => TOOL_SPECS[n])
