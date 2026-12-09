/**
 * ===========================================================================
 *  THE PIECES A PAGE IS MADE OF, AND WHERE EACH ONE ALREADY EXISTS
 * ===========================================================================
 * A designer composing a page thinks in parts (an immersive hero, a running
 * line of dates, a lineup, a ticket table) before thinking in components.
 * The assistant was handed thirty nine section types by file name and chose
 * among them by name, so every page came out as the same five: a centred
 * hero, a feature grid, testimonials, a CTA, an FAQ.
 *
 * Each pattern here says what the part is FOR, which built-in section types
 * already draw it, and how to
 * build it as a section of the creator's own when no built-in one fits or
 * when the brief needs something more distinctive. They are primitives to
 * compose and restyle, never a fixed layout: two sites built from the same
 * patterns should still look like two different businesses.
 *
 * `builtIn` names types from themes/default/manifest.json's addable list. A
 * test (tests/agent-intent.test.ts) holds every name here to a real type, so
 * a renamed section cannot leave a pattern pointing at nothing.
 */

export interface DesignPattern {
  id: string
  label: string
  /** What it is for on a page, in one line. */
  purpose: string
  /**
   * Built-in section types that draw it, best first.
   * Changed on purpose (round 85): the "how" beside each (oversized heading, no second button, a hairline) was a
   * look handed to the AI. By the owner's decision it designs by its own judgement, so only the type stays.
   */
  builtIn: { type: string }[]
  /** How to write it as the creator's own section when nothing built in fits the brief. */
  custom: string
}

export const DESIGN_PATTERNS: DesignPattern[] = [
  {
    id: "header",
    label: "Header",
    purpose: "Logo, the main menu and one action. The built-in header on every page.",
    builtIn: [],
    custom: "Never written. Configure the built-in header: layout, sticky, transparent over the hero, colour scheme, logo, the Main menu, one button.",
  },
  {
    id: "announcement",
    label: "Announcement bar",
    purpose: "One short, true line above the header: shipping, the next date, a new release.",
    builtIn: [{ type: "promo_announcement" }],
    custom: "A thin band in the header group with enabled_on groups header; optional marquee of two or three lines.",
  },
  {
    id: "hero_immersive",
    label: "Immersive hero",
    purpose: "The first screen is the experience: a full bleed photo or video with the name and one action laid over it.",
    builtIn: [
      { type: "hero_media" },
      { type: "hero_centered" },
      { type: "cta_banner" },
    ],
    custom: "A section with an image_picker and a video url setting, min-height from a select (80, 100 svh using var(--sl-vh)), an overlay strength range, text placement select (bottom left, centre), huge display heading that can break into two lines, details line (date, place), one or two buttons. Scale the media slowly on load; stop under reduced motion.",
  },
  {
    id: "hero_editorial",
    label: "Editorial hero",
    purpose: "Type and one photograph composed like a magazine spread. For brands where restraint is the message.",
    builtIn: [
      { type: "hero_editorial" },
      { type: "hero_split" },
    ],
    custom: "Asymmetric grid: a tall photograph across seven columns, a small heading and one line set low in the remaining columns, generous whitespace, optional caption.",
  },
  {
    id: "hero_split",
    label: "Split hero",
    purpose: "The promise on one side, the proof or product picture on the other.",
    builtIn: [{ type: "hero_split" }],
    custom: "Two columns from 760px container width, picture can overlap the edge, a details row (price, date, rating that is real).",
  },
  {
    id: "hero_product",
    label: "Product hero",
    purpose: "One product at the top with price and buy.",
    builtIn: [{ type: "hero_product" }],
    custom: "Rarely needed; the built-in one reads the real product.",
  },
  {
    id: "marquee",
    label: "Marquee",
    purpose: "A running line of words, dates, cities or logos that gives a page pace.",
    builtIn: [{ type: "marquee" }],
    custom: "Blocks of type item (text), a direction select, a speed range, a gap range, large display type, items duplicated in markup with aria-hidden on the copy, @keyframes translateX(-50%), paused on hover and under reduced motion.",
  },
  {
    id: "event_spotlight",
    label: "Event spotlight",
    purpose: "The next event: name, date, doors, place, price and the ticket button, with a countdown.",
    builtIn: [{ type: "promo_countdown" }],
    custom: "A poster like layout: a big date block (day number huge, month small), event name, details list, a countdown drawn from a date setting in the script (no fetch), ticket button, photo on the side.",
  },
  {
    id: "schedule",
    label: "Schedule or event list",
    purpose: "Several dates to scan: what, when, where, and a link for each.",
    builtIn: [
      { type: "about_timeline" },
      { type: "multirow" },
    ],
    custom: "Blocks of type event (date, title, place, price, url), drawn as rows with a large date column, hover that lifts the row, a sold out toggle per event.",
  },
  {
    id: "gallery",
    label: "Gallery",
    purpose: "Many pictures that together say what it is like.",
    builtIn: [
      { type: "gallery_scroll" },
      { type: "bento_grid" },
      { type: "media_collage" },
      { type: "media_gallery" },
    ],
    custom: "Masonry or asymmetric grid with spans set per block, hover scale inside an overflow hidden frame, or a horizontal scroll strip with scroll-snap.",
  },
  {
    id: "experience",
    label: "Experience or story beats",
    purpose: "What it is like, told in three or four short beats with pictures.",
    builtIn: [
      { type: "sticky_story" },
      { type: "multirow" },
      { type: "features_image" },
    ],
    custom: "Sticky storytelling: the picture column sticks while short text beats scroll past it.",
  },
  {
    id: "features",
    label: "Features or benefits",
    purpose: "The specific reasons, each one concrete.",
    builtIn: [
      { type: "bento_grid" },
      { type: "feature_tabs" },
      { type: "features_image" },
      { type: "features_grid" },
      { type: "features_cards" },
    ],
    custom: "A list with large numerals or small photos, or a two column split with a sticky heading.",
  },
  {
    id: "outcomes",
    label: "Outcomes",
    purpose: "What someone will be able to do after buying.",
    builtIn: [{ type: "features_grid" }, { type: "text_columns" }],
    custom: "A checklist with large type and a picture of the result.",
  },
  {
    id: "process",
    label: "Process or steps",
    purpose: "How it works, in order.",
    builtIn: [{ type: "sticky_story" }, { type: "features_grid" }, { type: "about_timeline" }],
    custom: "Steps connected by a line that draws itself as you scroll.",
  },
  {
    id: "classes",
    label: "Classes or levels",
    purpose: "The levels or classes on offer and who each is for.",
    builtIn: [{ type: "pricing_table" }, { type: "features_cards" }],
    custom: "Cards with a level badge only if the level is information, the day and time, and a book link.",
  },
  {
    id: "curriculum",
    label: "Curriculum",
    purpose: "The modules of a course and the lessons in each.",
    builtIn: [{ type: "course_curriculum" }],
    custom: "Rarely needed.",
  },
  {
    id: "team",
    label: "Team, hosts or lineup",
    purpose: "The people: DJs, teachers, hosts, founders.",
    builtIn: [{ type: "team_grid" }, { type: "about_founder" }],
    custom: "Portrait cards in a grid with name, role and a hover that reveals a line or social link; for a lineup, names in huge type with photos on hover.",
  },
  {
    id: "creator_profile",
    label: "Creator or teacher profile",
    purpose: "Who is behind it and why them.",
    builtIn: [{ type: "about_founder" }, { type: "about_image" }],
    custom: "Large portrait, a pull quote, two or three credentials.",
  },
  {
    id: "testimonials",
    label: "Testimonials",
    purpose: "What real customers said. Only real ones, or empty slots for the creator to fill.",
    builtIn: [{ type: "testimonial_wall" }, { type: "proof_testimonials" }, { type: "proof_featured" }],
    custom: "A horizontal scroll of quotes with scroll-snap, or one large quote that cycles.",
  },
  {
    id: "proof_logos",
    label: "Logo cloud or press",
    purpose: "Where they have been featured, quiet and in one row.",
    builtIn: [{ type: "logo_cloud" }, { type: "proof_logos" }],
    custom: "A marquee of logos.",
  },
  {
    id: "stats",
    label: "Stats",
    purpose: "Real numbers that matter: members, years, events.",
    builtIn: [{ type: "stats_band" }, { type: "features_grid" }],
    custom: "Big numerals that count up once when they enter the view, from number settings; never invented numbers.",
  },
  {
    id: "comparison",
    label: "Comparison",
    purpose: "This against the alternative.",
    builtIn: [{ type: "comparison_table" }, { type: "text_columns" }, { type: "pricing_table" }],
    custom: "A table with rows as blocks and a highlighted column.",
  },
  {
    id: "pricing",
    label: "Pricing",
    purpose: "The ways to buy, side by side.",
    builtIn: [{ type: "pricing_table" }],
    custom: "Rarely needed.",
  },
  {
    id: "tickets",
    label: "Tickets or entry",
    purpose: "Entry options with price and a buy link each.",
    builtIn: [{ type: "pricing_table" }, { type: "product_grid" }],
    custom: "Ticket stubs: perforated edge drawn in CSS, price large, sold out state.",
  },
  {
    id: "faq",
    label: "FAQ",
    purpose: "The real questions people ask before buying.",
    builtIn: [{ type: "faq_accordion" }, { type: "faq_columns" }, { type: "faq_cta" }],
    custom: "Rarely needed.",
  },
  {
    id: "image_with_text",
    label: "Image with text",
    purpose: "A picture and a paragraph that belong together.",
    builtIn: [{ type: "text_image" }, { type: "about_image" }],
    custom: "Overlapping image and text card, image mask shapes.",
  },
  {
    id: "before_after",
    label: "Before and after",
    purpose: "The effect, shown on a real example.",
    builtIn: [{ type: "media_gallery" }],
    custom: "A comparison slider: two image_pickers, a range input over them that moves a clip-path, keyboard accessible.",
  },
  {
    id: "video",
    label: "Video",
    purpose: "One video that shows it better than words.",
    builtIn: [{ type: "media_video" }],
    custom: "A full width video band with a play button over a poster image.",
  },
  {
    id: "product_grid",
    label: "Product grid",
    purpose: "The real products from the store.",
    builtIn: [{ type: "product_grid" }, { type: "product_featured" }],
    custom: "Never: products come from the store.",
  },
  {
    id: "product_spotlight",
    label: "Product spotlight",
    purpose: "One product given the whole row.",
    builtIn: [{ type: "product_spotlight" }],
    custom: "Rarely needed.",
  },
  {
    id: "collection_grid",
    label: "Collection grid",
    purpose: "The ranges or categories.",
    builtIn: [{ type: "collections_grid" }, { type: "collection_featured" }],
    custom: "Never: collections come from the store.",
  },
  {
    id: "menu",
    label: "Food or drinks menu",
    purpose: "Dishes with prices, in sections.",
    builtIn: [{ type: "text_columns" }],
    custom: "Blocks of type dish (name, description, price) grouped by a category text, dotted leaders between name and price.",
  },
  {
    id: "venue",
    label: "Venue and hours",
    purpose: "Where, when and how to get there.",
    builtIn: [{ type: "contact" }, { type: "text_image" }],
    custom: "Address, hours as a list, a map embed through the embed filter, directions link.",
  },
  {
    id: "newsletter",
    label: "Newsletter",
    purpose: "What you get by signing up and how often.",
    builtIn: [{ type: "newsletter_split" }, { type: "promo_newsletter" }],
    custom: "Rarely needed.",
  },
  {
    id: "cta_final",
    label: "Final call to action",
    purpose: "The page's one action again, at the end.",
    builtIn: [{ type: "cta_banner" }, { type: "cta_split" }, { type: "cta_image" }, { type: "cta_simple" }],
    custom: "A full width band with a huge heading and the button.",
  },
  {
    id: "free_layout",
    label: "Free layout",
    purpose: "A layout no other section has, built from theme blocks: headings, text, buttons, pictures, video and groups of them.",
    builtIn: [{ type: "blocks_section" }],
    custom: "Only when blocks cannot express it.",
  },
  {
    id: "form",
    label: "Form or quiz",
    purpose: "A form the creator already made in Storelib (Audience, Forms), on the page: an enquiry, a booking, an application, a quiz.",
    builtIn: [{ type: "native_form" }],
    custom: "Never: forms are made in Audience, Forms, so their answers arrive in Leads.",
  },
  {
    id: "footer",
    label: "Footer",
    purpose: "Menus, socials, address. The built-in footer on every page.",
    builtIn: [],
    custom: "Never written. Configure the built-in footer.",
  },
]

export function patternById(id: string): DesignPattern | undefined {
  return DESIGN_PATTERNS.find((p) => p.id === id)
}

/** One pattern as a model reads it. */
export function describePattern(p: DesignPattern): string {
  const built = p.builtIn.length ? p.builtIn.map((b) => b.type).join(", ") : "none: see below"
  /* Changed on purpose (round 85): the "Your own" recipe (huge display type, generous whitespace, an asymmetric grid) was a look the AI was handed. By the owner's decision it designs by its own judgement, so only a fact stays: where a part must never be written by hand. */
  const never = /^Never/.test(p.custom) ? `\n  ${p.custom}` : ""
  return `${p.id}: ${p.label}. ${p.purpose}\n  Built in: ${built}${never}`
}

/**
 * Round 84: the pattern ids a plan may name, and the built-in section types that draw each. An index, not advice:
 * the plan's "pattern" is one of these ids, and its "use" may be one of these types.
 */
export function patternIndex(): string {
  return DESIGN_PATTERNS.map((p) => `${p.id}: ${p.label}${p.builtIn.length ? `. Built in: ${p.builtIn.map((b) => b.type).join(", ")}` : ""}`).join("\n")
}

/**
 * Round 84, by the owner's decision (the AI designs by its own judgement): what a build is held to that is not a
 * look. Pictures and people are real or absent, text can be read, motion can stop, a phone fits it, and an empty
 * slot breaks nothing. It replaced the old look defaults in everything Storelib's own AI is sent.
 */
export const BUILD_FACTS = `WHAT HOLDS WHATEVER THE DESIGN IS:
- Images: real slots the creator fills (image_picker with an in editor placeholder of the right shape) or the store's own product pictures. Never stock addresses, never invented people.
- Text at 4.5:1 or better against what is behind it.
- Motion stops under reduced motion.
- Phone: reading order when stacked, 44px tap targets, no sideways scroll.
- Empty states: a section that needs a picture or a product the creator has not added yet shows a quiet placeholder in the editor and nothing broken on the live site.`

/** The whole library, or the named patterns, as text. */
export function describePatterns(ids?: string[]): string {
  const chosen = ids?.length ? DESIGN_PATTERNS.filter((p) => ids.includes(p.id)) : DESIGN_PATTERNS
  return chosen.map(describePattern).join("\n")
}

/* Changed on purpose (round 85): DESIGN_DEFAULTS (rhythm, type, spacing and selling defaults) is gone; nothing read it since round 84, and BUILD_FACTS holds the facts it had. */
