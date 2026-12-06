/**
 * ===========================================================================
 *  THE THEME MARKETPLACE AS A SEARCH ENGINE READS IT (round 58)
 * ===========================================================================
 * storelib.com/themes, a page per template at /themes/<slug> and a page per
 * category at /themes/category/<category>. This file holds the words each
 * of those pages is found by: the title, the description, the H1, an
 * answer first summary, who a template is for, what is in it, and the
 * questions people ask before they pick one.
 *
 * WHERE THE FACTS COME FROM. The listings stay in marketplace-shared.ts
 * (CODE_TEMPLATES and the table rows over them); the library's marketplace
 * popup reads that file and nothing here changes what it shows. A feature
 * claimed below is one the template's own files have:
 * tests/theme-seo-r58.test.ts reads theme-packages/materia/templates/<t>
 * and fails when a template is said to have a section or a page it does not.
 *
 * TITLES. The owner's list, keyword first, no theme name in front, under
 * about sixty characters. Three course templates, three intents: a school
 * of several courses (Course), one course on one long page with its
 * curriculum and plans (Online course), and a sales page for one offer
 * (Course landing). No two pages here share a title or a primary keyword.
 *
 * A LISTING THIS FILE DOES NOT KNOW (one uploaded in /admin/themes) still
 * gets a page that reads properly: its own name in a plain title, its
 * category's page as its parent, and the facts every template shares.
 *
 * Pure and client safe; the pages pass what the browser needs as props.
 */
import { slugWords, themeImageDirOf, themeImagePathOf, writtenImageStem, type ThemeImageKind } from "./theme-image-names"
import {
  CODE_TEMPLATES,
  CODE_THEME_PACKAGE,
  MARKETPLACE_PATH,
  categoryLabel,
  listingPath,
  tierLabel,
  type ThemeListing,
} from "./marketplace-shared"

/* ── What a template can have ─────────────────────────────────────────── */

/**
 * The features the marketplace filters by. Each is something a person
 * looks for when they choose a template, and each is checked against the
 * template's files (FEATURE_EVIDENCE in the test).
 */
export const THEME_FEATURES = [
  { key: "video", label: "Video section" },
  { key: "reviews", label: "Customer reviews" },
  { key: "faq", label: "FAQ section" },
  { key: "signup", label: "Email signup" },
  { key: "pricing", label: "Pricing plans" },
  { key: "curriculum", label: "Curriculum or chapters" },
  { key: "booking", label: "Book a call page" },
  { key: "lookbook", label: "Lookbook page" },
  { key: "shipping", label: "Shipping page" },
  { key: "licence", label: "Licence page" },
  { key: "podcast", label: "Podcast or show" },
  { key: "dark", label: "Dark design" },
] as const

export type ThemeFeature = (typeof THEME_FEATURES)[number]["key"]

export function featureLabel(key: ThemeFeature): string {
  return THEME_FEATURES.find((f) => f.key === key)?.label ?? key
}

/* ── The categories, each a page ──────────────────────────────────────── */

export interface ThemeSeoCategory {
  slug: string
  /** The sidebar's word for it. */
  name: string
  title: string
  description: string
  h1: string
  /** Answer first: what is on this page, in two sentences. */
  intro: string
  primaryKeyword: string
  secondaryKeywords: string[]
  /** The templates on it, in the order shown (code templates; an uploaded listing joins through LISTING_CATEGORY_TO_SEO). */
  members: string[]
  faqs: { q: string; a: string }[]
}

export const THEME_SEO_CATEGORIES: readonly ThemeSeoCategory[] = [
  {
    slug: "online-store",
    name: "Online stores",
    title: "Online Store Website Templates | Storelib",
    description: "Online store templates for Storelib: clothing, merch, posters and a general shop. Free to use, built for phones, with product pages and checkout included.",
    h1: "Online store website templates",
    intro: "These templates are for shops that sell products: clothes, merch, prints and anything that ships. Each one comes with a home page, product and collection pages, a cart and a shipping page.",
    primaryKeyword: "online store website template",
    secondaryKeywords: ["ecommerce website template", "online shop template", "store website design"],
    members: ["storelib-default", "clothing", "merch", "streetwear", "space-clothing", "posters", "retro-merch", "xp-merch"],
    faqs: [
      { q: "Can I sell physical products with these templates?", a: "Yes. Storelib sells products that ship as well as digital ones, and every template here has a shipping page for your delivery and returns terms." },
      { q: "Which template should I start with?", a: "Storelib Default if you want a plain shop that suits most products. Clothing or Lifestyle label for a fashion brand, Poster shop for prints, Merch, Retro desktop or XP shop for a creator's merch." },
    ],
  },
  {
    slug: "fashion",
    name: "Clothing and fashion",
    title: "Fashion and Clothing Store Templates | Storelib",
    description: "Website templates for clothing brands and fashion labels on Storelib, with lookbook pages, size friendly product pages and a free plan to start.",
    h1: "Fashion and clothing store templates",
    intro: "Eight templates for selling clothes: Clothing, Lifestyle label, Night shop, Merch, Caps and tees, Print on demand, Outerwear label and Redline. Four of them include a lookbook page for showing a collection on people.",
    primaryKeyword: "fashion website template",
    secondaryKeywords: ["clothing store website template", "apparel website template", "streetwear website template"],
    members: ["clothing", "streetwear", "space-clothing", "merch", "caps-tees", "print-on-demand", "outerwear", "streetwear-drop"],
    faqs: [
      { q: "Do these templates support sizes and colours?", a: "Yes. Product options such as size and colour are set on the product in Storelib, and the product page shows a picker for them." },
      { q: "What is a lookbook page?", a: "A page of large photos that shows a collection worn or styled, linking to the products in it. Clothing, Lifestyle label, Night shop and Redline include one." },
    ],
  },
  /* Round 30: the streetwear store search, beside fashion (the other two of this round are after digital products). */
  {
    slug: "streetwear",
    name: "Streetwear",
    title: "Streetwear Store Templates | Storelib",
    description: "Streetwear store templates on Storelib for brands selling hoodies, tees, caps and jackets: drops, lookbooks, size pickers and print on demand.",
    h1: "Streetwear store templates",
    intro: "Four templates for streetwear and casual clothing brands: Redline with its rail of garments and weekly drop countdown, Outerwear label for jackets and knitwear, Print on demand for tees printed to order, and Caps and tees for a small headwear and t-shirt label.",
    primaryKeyword: "streetwear store template",
    secondaryKeywords: ["streetwear website template", "streetwear brand website", "clothing drop website"],
    members: ["streetwear-drop", "outerwear", "print-on-demand", "caps-tees"],
    faqs: [
      { q: "Can I run a limited drop?", a: "Yes. Redline has a drop countdown, and any of these templates can show a countdown or an announcement bar for a release date." },
      { q: "Do these templates show sizes and colours?", a: "Yes. Size and colour are options on the product, and the product page shows a picker for each; Outerwear label also shows colour swatches on the cards." },
    ],
  },
  {
    slug: "digital-products",
    name: "Digital products",
    title: "Templates for Selling Digital Downloads | Storelib",
    description: "Website templates for selling digital downloads on Storelib: ebooks, sample packs, Notion templates, art books and other files, delivered after payment.",
    h1: "Templates for selling digital downloads",
    intro: "Twelve templates for selling files: a general digital product store, a creator shop of Notion and Canva templates, presets and ebooks, a Notion template shop, a sales page for one Notion template, a Notion creator's website, two music sample pack stores, a cookbook shop, an ebook sales page, an art book store and a store for LUTs and video editing assets. Buyers get their download as soon as they pay.",
    primaryKeyword: "digital download store template",
    secondaryKeywords: ["sell digital products website", "digital product website template", "website to sell downloads"],
    members: ["digital-products", "digital-studio", "templates-shop", "notion-sales-page", "notion-creator", "notion-template-shop", "sample-packs", "sound-packs", "ebooks", "author-book", "art-books", "lut-shop"],
    faqs: [
      { q: "How are files delivered to buyers?", a: "Storelib delivers the file after payment, on the receipt page and by email. The template only shows the product; delivery works the same on every template." },
      { q: "Can I add a licence for my files?", a: "Yes. Digital products and Sample packs include a licence page you can edit, and any template can have one added in the editor." },
    ],
  },
  /*
    Round 30, the owner: "per use-purpose keyword landing coverage". Three
    searches people make that no page answered as a group: a website for
    selling Notion templates, an ebook website and a streetwear store. Each
    is a page of the templates that really are that, with its own questions.
  */
  {
    slug: "notion-templates",
    name: "Notion templates",
    title: "Website Templates for Selling Notion Templates | Storelib",
    description: "Templates for a Notion template website on Storelib: a template store, a shop by category, a sales page for one template, a maker's own site and a studio shop.",
    h1: "Website templates for selling Notion templates",
    intro: "Five templates for people who make Notion templates and sell them: a store with a searchable FAQ, a shop with shelves by category, a sales page for one template, a template maker's own site and a studio shop that also sells Canva files and presets. Buyers get the duplicate link or the file after they pay.",
    primaryKeyword: "notion template website",
    secondaryKeywords: ["website to sell notion templates", "notion template store template", "notion creator website"],
    members: ["templates-shop", "notion-template-shop", "notion-sales-page", "notion-creator", "digital-studio"],
    faqs: [
      { q: "How do buyers get a Notion template?", a: "You add the duplicate link or a file to the product, and Storelib shows it to the buyer after payment, on the receipt page and by email." },
      { q: "Which one fits my shop?", a: "Many templates in one store: Notion templates or the shop with category shelves. One template you want to sell on one long page: Notion sales page. A site about you and your templates: Notion creator. Notion templates beside Canva files and presets: Digital studio." },
    ],
  },
  {
    slug: "ebooks",
    name: "Ebooks",
    title: "Ebook Website Templates | Storelib",
    description: "Ebook website templates on Storelib: a sales page for one book, a small shop for a cookbook in ebook and print, and a store for digital art and photo books.",
    h1: "Ebook website templates",
    intro: "Three templates for writers and artists who sell books as downloads: a long sales page for one ebook, a shop for a cookbook in ebook and hardback, and a store for digital art and photo books with a look inside the spreads. The file goes to the buyer as soon as they pay.",
    primaryKeyword: "ebook website template",
    secondaryKeywords: ["sell ebooks website", "ebook store template", "author website template"],
    members: ["author-book", "ebooks", "art-books"],
    faqs: [
      { q: "Can I sell a PDF and a printed copy of the same book?", a: "Yes. Each edition is a product option or a product of its own; the ebook is delivered after payment and a printed copy ships like any other product." },
      { q: "Can readers see inside the book before buying?", a: "Yes. The sales page shows open pages, and Art books has a spreads section where you choose which pages to show." },
    ],
  },
  {
    slug: "courses",
    name: "Courses",
    title: "Website Templates for Course Creators | Storelib",
    description: "Nine Storelib templates for selling online courses: a course school, one page course sites, a sales page, funnels, video sales letters and a live cohort.",
    h1: "Website templates for course creators",
    intro: "Nine ways to sell a course. Course is a small school, Online course puts one course on one long page, Course landing is a sales letter for one offer, Digital Renaissance is a funnel with bonuses and a guarantee, and Video sales letter (dark) and VSL funnel (light) lead with a video. Challenge funnel sells a five day challenge with an order bump and a one time offer. Cohort course sells a live cohort with dates and seats, and Self paced course is a calm page with a syllabus and one price.",
    primaryKeyword: "course creator website template",
    secondaryKeywords: ["online course templates", "course website design", "sell online courses website"],
    members: ["landing-page", "online-course", "course-landing", "digital-renaissance", "vsl-course", "vsl-funnel", "challenge-funnel", "cohort-course", "self-paced-course"],
    faqs: [
      { q: "Which course template fits me?", a: "Selling several courses: Course. One course with a curriculum and price tiers on one page: Online course. One offer you want to sell hard: Course landing. A launch with editions, bonuses and a guarantee: Digital Renaissance. A sales video you already have: Video sales letter on a dark page, or VSL funnel on a light one with modules and prices." },
      { q: "Are the courses hosted on Storelib?", a: "Yes. You build the course in Storelib and the template links to it. Students sign in to watch after they buy." },
    ],
  },
  {
    slug: "coaching",
    name: "Coaching",
    title: "Coach and Consultant Website Templates | Storelib",
    description: "Website templates for coaches and consultants on Storelib: a coaching site with prices, a business coach with a show, a fitness coach and a video sales letter.",
    h1: "Website templates for coaches",
    intro: "Templates for people who sell their time and expertise. They show who you are, what working together costs and how to book, and they sell programmes or guides beside it.",
    /* Round 30: the search people make is "coach website template"; consultant stays beside it. */
    primaryKeyword: "coach website template",
    secondaryKeywords: ["consultant website template", "coach website design", "life coach website"],
    members: ["coach", "personal-trainer", "coach-creator", "fitness", "creator-landing", "vsl-course", "high-ticket-vsl"],
    faqs: [
      { q: "Can clients book a call from the site?", a: "Coach and Video sales letter include a book a call page, and you put your booking link or calendar on it." },
      { q: "Can I sell programmes as well as sessions?", a: "Yes. Programmes, guides and courses are Storelib products, and each template has sections that list them with their prices." },
    ],
  },
  {
    slug: "landing-pages",
    name: "Landing pages",
    title: "Landing Page Templates for Creators | Storelib",
    description: "Landing page templates on Storelib for one product, one course or one person: ebook pages, course sales pages, video sales letters and personal pages.",
    h1: "Landing page templates",
    intro: "Templates built around one thing to sell or one person to introduce. Each is a long single page that walks a visitor from the headline to the buy button, with the rest of the site behind it.",
    primaryKeyword: "landing page template",
    secondaryKeywords: ["sales page template", "single product landing page", "creator landing page"],
    members: ["ebooks", "author-book", "notion-sales-page", "course-landing", "digital-renaissance", "vsl-course", "vsl-funnel", "creator-landing", "online-course", "coach", "challenge-funnel", "high-ticket-vsl", "link-in-bio"],
    faqs: [
      { q: "Is a landing page template a whole website?", a: "Yes. The home page is the landing page, and the template also has product, about, contact and FAQ pages you can keep or hide." },
      { q: "Can I use my own domain?", a: "Yes. A Storelib website can be published on a domain you own." },
    ],
  },
  {
    slug: "creators",
    name: "Creators",
    title: "Creator Website Templates | Storelib",
    description: "Website templates for creators on Storelib: a content creator home, a personal brand site, merch shops, sample packs, art books and posters.",
    h1: "Website templates for creators",
    intro: "Templates for people with an audience who sell what they make: merch, music, prints, books or themselves. Each has room for your story beside the products.",
    primaryKeyword: "creator website template",
    secondaryKeywords: ["website for content creators", "influencer website template", "artist store template"],
    members: ["content-creator", "creator-landing", "coach-creator", "merch", "xp-merch", "sample-packs", "art-books", "posters", "retro-merch", "link-in-bio"],
    faqs: [
      { q: "Do I need my own domain to start?", a: "No. A Storelib website is live on a storelib.com address as soon as you publish, and you can connect your own domain later." },
      { q: "Can I tell my own story on these templates?", a: "Yes. Each one has an about page, and you can add a story or image with text section to the home page in the editor." },
    ],
  },
]

export const THEME_CATEGORY_BASE = `${MARKETPLACE_PATH}/category`
export const themeCategoryPath = (slug: string) => `${THEME_CATEGORY_BASE}/${encodeURIComponent(slug)}`

export function seoCategory(slug: string | null | undefined): ThemeSeoCategory | null {
  return THEME_SEO_CATEGORIES.find((c) => c.slug === slug) ?? null
}

/** An uploaded listing's category (marketplace-shared THEME_CATEGORIES) to the category page it belongs on. */
export const LISTING_CATEGORY_TO_SEO: Record<string, string> = {
  general: "online-store",
  fashion: "fashion",
  creators: "creators",
  digital: "digital-products",
  ebooks: "digital-products",
  design: "digital-products",
  music: "digital-products",
  software: "digital-products",
  photography: "digital-products",
  courses: "courses",
  coaching: "coaching",
  fitness: "coaching",
}

/** Every category page a listing appears on, its own first. */
export function categoriesOf(listing: Pick<ThemeListing, "slug" | "category">): ThemeSeoCategory[] {
  const known = THEME_SEO.find((t) => t.slug === listing.slug)
  if (known) return [known.primaryCategory, ...THEME_SEO_CATEGORIES.filter((c) => c.members.includes(listing.slug)).map((c) => c.slug)].filter((s, i, a) => a.indexOf(s) === i).map((s) => seoCategory(s)!).filter(Boolean)
  const own = seoCategory(LISTING_CATEGORY_TO_SEO[listing.category] ?? "online-store")
  return own ? [own] : []
}

/** The listings on one category page, in its order, with uploaded ones of that kind after. */
export function listingsInCategory(listings: readonly ThemeListing[], slug: string): ThemeListing[] {
  const cat = seoCategory(slug)
  if (!cat) return []
  const inOrder = cat.members.map((m) => listings.find((l) => l.slug === m)).filter((l): l is ThemeListing => !!l)
  const others = listings.filter((l) => !cat.members.includes(l.slug) && categoriesOf(l).some((c) => c.slug === slug))
  return [...inOrder, ...others]
}

/* ── One template ─────────────────────────────────────────────────────── */

export interface ThemeSeo {
  slug: string
  /** The whole <title>, as written. */
  title: string
  description: string
  h1: string
  /** Answer first: what it is and who it is for, two sentences. */
  intro: string
  primaryCategory: string
  primaryKeyword: string
  secondaryKeywords: string[]
  bestFor: string[]
  features: ThemeFeature[]
  /** Pages beyond home, product, collection, cart, about, contact and FAQ, each named by its file (page.<handle>.json). */
  extraPages: { handle: string; label: string }[]
  /** Questions about this template; the shared facts are added after them (themeFaqs). */
  faqs: { q: string; a: string }[]
}

export const THEME_SEO: readonly ThemeSeo[] = [
  {
    slug: "storelib-default",
    title: "Free Ecommerce Website Template | Storelib",
    description: "Storelib Default is a free ecommerce website template: a clean shop with a product grid, category banners, FAQ and newsletter signup. Ready on phones.",
    h1: "Free ecommerce website template",
    intro: "Storelib Default is a clean, general shop template for any kind of product. It opens with a split hero, then your products in a carousel, category banners, a benefits row, FAQ and a newsletter signup.",
    primaryCategory: "online-store",
    primaryKeyword: "free ecommerce website template",
    secondaryKeywords: ["free online store template", "simple ecommerce website", "free shop website template"],
    bestFor: ["A first online shop that should look finished on day one", "Stores with products in several categories", "Brands that want a neutral design to put their own photos in"],
    features: ["video", "faq", "signup", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "What can I sell with Storelib Default?", a: "Physical products, digital downloads, courses and memberships. The product grid shows whatever you add in Storelib, with its price and picture." }],
  },
  {
    slug: "clothing",
    title: "Clothing Brand Website Template | Storelib",
    description: "A clothing brand website template with a slideshow, collection banners, a featured product with size picker and a lookbook page. Free on Storelib.",
    h1: "Clothing brand website template",
    intro: "Clothing is a template for a fashion brand that sells its own collections. It leads with a full width slideshow, then products, collection banners, a featured product with its size picker and a lookbook page.",
    primaryCategory: "fashion",
    primaryKeyword: "clothing brand website template",
    secondaryKeywords: ["clothing store website template", "apparel brand website", "fashion brand website design"],
    bestFor: ["Independent clothing brands with seasonal collections", "Labels that shoot their own campaign photos", "Shops that sell sizes and colours"],
    features: ["signup", "lookbook", "shipping"],
    extraPages: [{ handle: "lookbook", label: "Lookbook" }, { handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Can I feature one product on the home page?", a: "Yes. Clothing has a featured product section with the price, the size and colour picker and the buy button right on the home page." }],
  },
  {
    slug: "merch",
    title: "Merch Store Website Template | Storelib",
    description: "A merch store website template for creators and bands: product carousel, categories, an offer bar, customer reviews and a photo gallery. Free on Storelib.",
    h1: "Merch store website template",
    intro: "Merch is a template for a creator, band or community selling its own merch. It has a bold hero, a product carousel, scrolling text, shop by category, an offer bar, reviews and a photo gallery.",
    primaryCategory: "creators",
    primaryKeyword: "merch store website template",
    secondaryKeywords: ["merch website template", "band merch store", "creator merch shop"],
    bestFor: ["YouTubers, streamers and podcasters with merch", "Bands and artists selling shirts and prints", "Communities with a drop or a limited run"],
    features: ["reviews", "signup", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Can I announce a sale or a drop?", a: "Yes. The offer bar under the categories holds a short message and a link, and you can change it whenever a drop starts." }],
  },
  {
    slug: "digital-products",
    title: "Digital Product Store Website Template | Storelib",
    description: "A website template for selling digital products: a product grid, how it works steps, a video section, FAQ and a licence page. Free on Storelib.",
    h1: "Digital product store website template",
    intro: "Digital products is a template for selling downloads such as presets, guides, fonts or templates. It explains what buyers get in a few steps, shows a video and answers questions before they ask.",
    primaryCategory: "digital-products",
    primaryKeyword: "digital product store template",
    secondaryKeywords: ["sell digital products website", "digital download website template", "digital shop template"],
    bestFor: ["Designers selling presets, fonts or assets", "Writers selling guides and workbooks", "Anyone moving a download shop off a marketplace"],
    features: ["video", "faq", "signup", "licence"],
    extraPages: [{ handle: "licence", label: "Licence" }],
    faqs: [{ q: "Is there a page for my licence terms?", a: "Yes. The template includes a licence page you can edit, linked from the footer." }],
  },
  {
    slug: "art-books",
    title: "Art Book Store Website Template | Storelib",
    description: "An art book store template with a two image hero, subjects, a look inside the spreads, reader quotes and a video. For digital art books. Free on Storelib.",
    h1: "Art book store website template",
    intro: "Art books is a template for selling digital art and photo books. Its two image hero, subject tiles and a look inside the spreads let people see the pages before they buy.",
    primaryCategory: "digital-products",
    primaryKeyword: "art book store template",
    secondaryKeywords: ["photo book website template", "sell digital art books", "artist book shop website"],
    bestFor: ["Illustrators and photographers selling books", "Small publishers of digital art books", "Artists selling zines as PDFs"],
    features: ["video", "reviews"],
    extraPages: [],
    faqs: [{ q: "Can buyers see inside a book before buying?", a: "Yes. The spreads section shows pages side by side, and you choose which ones to show." }],
  },
  {
    slug: "ebooks",
    title: "Ebook Landing Page Template | Storelib",
    description: "An ebook landing page template, shown as a cookbook: the cover, what is inside, ebook or hardback side by side, reader reviews, FAQ and an email signup.",
    h1: "Ebook landing page template",
    intro: "Cookbook is a landing page for selling one book, set up here as a cookbook in ebook and hardback. It shows the cover, a look inside, the two editions side by side, reader reviews beside the book they are about, an FAQ and a signup for new recipes.",
    primaryCategory: "landing-pages",
    primaryKeyword: "ebook landing page template",
    secondaryKeywords: ["cookbook website template", "sell an ebook website", "recipe book landing page"],
    bestFor: ["Cooks and food writers selling a cookbook", "Authors with an ebook and a printed edition", "Newsletter writers turning recipes or posts into a book"],
    features: ["video", "reviews", "faq", "signup", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Can I sell the ebook and a printed copy?", a: "Yes. The comparison shows both editions side by side, the ebook is delivered after payment and the shipping page covers the printed one." }],
  },
  {
    slug: "fitness",
    title: "Fitness Coaching Website Template | Storelib",
    description: "A fitness coaching website template with a bold hero, benefits, programmes for sale, steps, client results and FAQ. Free on Storelib.",
    h1: "Fitness coaching website template",
    intro: "Fitness is a template for personal trainers and online fitness coaches. It sells training programmes, explains how coaching works in steps and shows client testimonials.",
    primaryCategory: "coaching",
    primaryKeyword: "fitness coaching website template",
    secondaryKeywords: ["personal trainer website template", "online fitness coach website", "gym coach website"],
    bestFor: ["Personal trainers moving clients online", "Coaches selling training plans", "Yoga and pilates teachers with programmes"],
    features: ["reviews", "faq"],
    extraPages: [],
    faqs: [{ q: "Can I sell training plans as downloads?", a: "Yes. A plan can be a digital product, a course or a membership in Storelib, and the programmes section lists them." }],
  },
  {
    slug: "landing-page",
    title: "Online Course Website Template | Storelib",
    description: "An online course website template for a small course school: a flagship course, more courses beside it, student reviews and FAQ. Free on Storelib.",
    h1: "Online course website template",
    intro: "Course is a website for a small online school. A flagship course leads, the rest of your courses sit beside it, and student reviews and an FAQ answer what people ask before they enrol.",
    primaryCategory: "courses",
    primaryKeyword: "online course website template",
    secondaryKeywords: ["course school website", "website for multiple courses", "online academy template"],
    bestFor: ["Teachers with more than one course", "Course creators building a school brand", "Educators adding courses over time"],
    features: ["reviews", "faq"],
    extraPages: [],
    faqs: [{ q: "How is this different from the Online course template?", a: "Course is built for several courses, with one leading. Online course puts a single course on one long page with its curriculum and price tiers." }],
  },
  {
    slug: "creator-landing",
    title: "Personal Brand Website Template | Storelib",
    description: "A personal brand website template: a hello hero, how you help, your story, shelves of what you sell and a newsletter page. Free on Storelib.",
    h1: "Personal brand website template",
    intro: "Creator Landing is a personal home page for a creator or expert. It says hello, shows how you help and tells your story, then lists what you sell on shelves and invites people to your newsletter.",
    primaryCategory: "creators",
    primaryKeyword: "personal brand website template",
    secondaryKeywords: ["personal website template", "creator website template", "link in bio website"],
    bestFor: ["Creators who sell several things under their own name", "Writers and educators with a newsletter", "Experts who want one page that explains them"],
    features: ["video", "signup"],
    extraPages: [{ handle: "newsletter", label: "Newsletter" }],
    faqs: [{ q: "Can I use it instead of a link in bio page?", a: "Yes. It works as a single page for everything you make, and Storelib also has OnePage if you want something shorter." }],
  },
  {
    slug: "streetwear",
    title: "Lifestyle Clothing Brand Website Template | Storelib",
    description: "A lifestyle clothing brand template with a full screen hero, large promo banners, a weekly offer countdown, fabric facts and a lookbook page. Free on Storelib.",
    h1: "Lifestyle clothing brand website template",
    intro: "Lifestyle label is a template for a clothing brand built on its imagery. Full screen photos and large promo banners carry the page, with products, a weekly offer countdown and fabric facts in between.",
    primaryCategory: "fashion",
    primaryKeyword: "lifestyle clothing brand website template",
    secondaryKeywords: ["streetwear website template", "lifestyle brand website", "clothing label website"],
    bestFor: ["Streetwear and lifestyle labels", "Brands with strong campaign photography", "Drops and collections told through images"],
    features: ["lookbook", "shipping"],
    extraPages: [{ handle: "lookbook", label: "Lookbook" }, { handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "How is it different from the Clothing template?", a: "Lifestyle label lets large photos and banners lead. Clothing is more of a shop, with a slideshow, collection banners and a featured product." }],
  },
  {
    slug: "sample-packs",
    title: "Music Sample Pack Store Template | Storelib",
    description: "A sample pack store template for producers: a studio photo hero, pack cards with previews, a release spotlight, a free pack page, a licence page and FAQ.",
    h1: "Music sample pack store template",
    intro: "Sample packs is a template for producers selling sounds. A studio photo opens the page, packs sit in cards with a preview player, a new release gets a spotlight of its own, and a free pack page and licence page answer the two things buyers check first.",
    primaryCategory: "digital-products",
    primaryKeyword: "sample pack store template",
    secondaryKeywords: ["sell sample packs website", "beat store template", "music producer website template"],
    bestFor: ["Producers selling sample packs and loops", "Sound designers selling presets", "Beat makers with a free pack to share"],
    features: ["reviews", "faq", "signup", "licence"],
    extraPages: [{ handle: "free", label: "Free pack" }, { handle: "licence", label: "Licence" }],
    faqs: [{ q: "Can I give away a free pack for an email?", a: "Yes. The template has a free pack page and an email signup section, so people can join your list when they take the free pack." }],
  },
  {
    slug: "templates-shop",
    title: "Notion Template Store Website Template | Storelib",
    description: "A website template for selling Notion templates: a how to use section, features, products, reviews, a searchable FAQ and a video. Free on Storelib.",
    h1: "Notion template store website template",
    intro: "Notion templates is a store for people who sell Notion, Figma or spreadsheet templates. It shows how to use a template step by step, lists the products and answers questions in a searchable FAQ.",
    primaryCategory: "digital-products",
    primaryKeyword: "notion template store website",
    secondaryKeywords: ["sell notion templates website", "template shop website", "digital template store"],
    bestFor: ["Notion creators with a set of templates", "Designers selling Figma kits", "Anyone selling spreadsheets and planners"],
    features: ["video", "reviews", "faq", "signup"],
    extraPages: [{ handle: "how-it-works", label: "How it works" }],
    faqs: [{ q: "How do buyers get a Notion template?", a: "You add the duplicate link or a file to the product, and Storelib shows it to the buyer after payment." }],
  },
  {
    slug: "space-clothing",
    title: "Dark Ecommerce Website Template | Storelib",
    description: "A dark ecommerce website template: products float on a night sky with a soft glow, with a lookbook page. For clothing and design led shops. Free on Storelib.",
    h1: "Dark ecommerce website template",
    intro: "Night shop is a dark store template. Products float on a night sky with a soft glow, so a small collection looks like a gallery rather than a catalogue.",
    primaryCategory: "fashion",
    primaryKeyword: "dark ecommerce website template",
    secondaryKeywords: ["dark theme online store", "black website template store", "minimal dark shop template"],
    bestFor: ["Small collections that should look like a gallery", "Brands with a dark or night look", "Drops of a few products at a time"],
    features: ["lookbook", "shipping", "dark"],
    extraPages: [{ handle: "lookbook", label: "Lookbook" }, { handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Does a dark template work for a large catalogue?", a: "It suits a few products best. With many products, Clothing or Storelib Default are easier to browse." }],
  },
  {
    slug: "posters",
    title: "Art Print & Poster Store Website Template | Storelib",
    description: "An art print and poster store template with pastel wavy bands, framed prints, image links, an FAQ and a newsletter. Free on Storelib.",
    h1: "Art print and poster store website template",
    intro: "Poster shop is a template for selling art prints and posters. Framed prints sit between pastel wavy bands, image links lead to collections and an FAQ covers sizes and shipping.",
    primaryCategory: "online-store",
    primaryKeyword: "poster store website template",
    secondaryKeywords: ["art print shop website", "sell posters online template", "illustration shop website"],
    bestFor: ["Illustrators selling prints", "Poster shops with several collections", "Artists selling both prints and downloads"],
    features: ["faq", "signup", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Can I sell prints as downloads too?", a: "Yes. A print can be a physical product, a digital file or both, each with its own price." }],
  },
  {
    slug: "coach",
    title: "Coaching Website & Landing Page Template | Storelib",
    description: "A coaching website template, shown as a running coach: training plans, how it works, client stories, a photo wall, FAQ and a book a call page.",
    h1: "Coaching website and landing page template",
    intro: "Coach is a website for a coach who sells plans and calls, shown here as a running coach. It leads with a bold photo, then the training plans, the steps from the first call, client stories, a photo wall and an FAQ.",
    primaryCategory: "coaching",
    primaryKeyword: "coaching website template",
    secondaryKeywords: ["running coach website", "personal trainer website template", "coaching landing page"],
    bestFor: ["Running, fitness and sports coaches", "Coaches who sell training plans beside calls", "Clubs and coaches with a race or event calendar"],
    features: ["video", "reviews", "faq", "booking"],
    extraPages: [{ handle: "book", label: "Book a call" }],
    faqs: [{ q: "Can I sell plans as well as calls?", a: "Yes. Plans are Storelib products listed on the home page with their prices, and the book a call page holds your booking link for anyone who wants to talk first." }],
  },
  /* Templates round 25: a personal strength coach (Mateo Ruiz), online and in person. */
  {
    slug: "personal-trainer",
    title: "Personal Trainer Website Template | Storelib",
    description: "A personal trainer website template: a split hero, coaching offers with prices, before and after, testimonials, a booking page, an application and a quiz.",
    h1: "Personal trainer website template",
    intro: "Personal trainer is a black and white website for one coach who trains clients online and in person. It opens on the coach beside a tall heading, then three offers with prices, before and after, testimonials and a free call. Storelib booking pages, an application form and a quiz have pages of their own.",
    primaryCategory: "coaching",
    primaryKeyword: "personal trainer website template",
    secondaryKeywords: ["online coaching website", "strength coach website", "personal training booking page"],
    bestFor: ["Personal trainers with clients online and in person", "Strength coaches selling programs beside coaching", "Coaches who start every client with a free call"],
    features: ["reviews", "faq", "signup", "pricing", "booking"],
    extraPages: [{ handle: "book-a-call", label: "Book a free call" }, { handle: "apply", label: "Apply for coaching" }, { handle: "find-your-plan", label: "Find your plan quiz" }],
    faqs: [
      { q: "How is this different from the Fitness and Running coach templates?", a: "Fitness is a bold dark template that sells training programmes. Running coach is built around race plans and a group run. Personal trainer is for one coach selling their own time: a black and white site with three offers and their prices, before and after, testimonials, a free call to book, an application form and a quiz that points people to the right offer." },
      { q: "Can clients book the free call on the site?", a: "Yes. The book a call page holds a Storelib booking form, and every button on the site that says Book a free call leads to it." },
      { q: "Can I add a quiz and a community?", a: "Yes. The Find your plan page holds a Storelib quiz, the Apply page a Storelib form, and the community is a monthly product that gives members access, sold beside the coaching." },
    ],
  },
  {
    slug: "vsl-course",
    title: "Video Sales Letter Landing Page Template | Storelib",
    description: "A video sales letter template: your sales video on a dark page, logos, who it is for, results, reviews, FAQ and a book a call page. Free on Storelib.",
    h1: "Video sales letter landing page template",
    intro: "Video sales letter is a dark landing page that leads with your sales video. Under it come logos, who the offer is for, results, reviews and FAQ, with a call to book after each part.",
    primaryCategory: "courses",
    primaryKeyword: "video sales letter template",
    secondaryKeywords: ["vsl landing page", "vsl funnel template", "video sales page template"],
    bestFor: ["Course creators with a sales video", "High ticket coaching offers sold on a call", "Programmes with a waitlist or application"],
    features: ["video", "reviews", "faq", "booking", "dark"],
    extraPages: [{ handle: "book-a-call", label: "Book a call" }],
    faqs: [{ q: "Do I need a sales video to use it?", a: "The page is built around one, so it works best with a video. Without one, the hero can hold a picture and a headline instead." }],
  },
  {
    slug: "vsl-funnel",
    title: "VSL Funnel Template for an Online Course | Storelib",
    description: "A video sales funnel for one course: the free lesson with your own cover picture, who it is for, the weeks, the teacher, reviews, prices, refund and FAQ.",
    h1: "Video course funnel template",
    intro: "VSL funnel is a sales page that opens with your video and your own cover picture, shown here as Kitty, an eight week money course for adults, in black, white and yellow. Under it come who it is for, the eight weeks, the teacher, student quotes, two prices with a refund, questions and a book a call page.",
    primaryCategory: "courses",
    primaryKeyword: "video course funnel template",
    secondaryKeywords: ["light vsl landing page", "course sales funnel template", "sales video landing page"],
    bestFor: ["Teachers selling one course with a free lesson on video", "Cohort courses that open a group once or twice a year", "Teachers who offer a short call before people join"],
    features: ["video", "reviews", "faq", "signup", "pricing", "curriculum", "booking"],
    extraPages: [{ handle: "book-a-call", label: "Book a call" }],
    faqs: [
      { q: "How is it different from Video sales letter?", a: "Video sales letter is a dark, short page built to send people to a call. VSL funnel is longer and mostly light: under the video it lists the weeks, shows two prices with a refund and has a free email signup, so people can buy without a call." },
      { q: "Can I use my own cover picture for the video?", a: "Yes. You choose the picture that shows until play is pressed, and the video can be a file you upload or a YouTube or Vimeo link." },
    ],
  },
  {
    slug: "notion-sales-page",
    title: "Notion Template Sales Page Template | Storelib",
    description: "A sales page template for one Notion template: a hero over your workspace, the pages inside as cards, the offer with editions, a comparison and FAQ.",
    h1: "Sales page template for one Notion template",
    intro: "Notion sales page is a long landing page for selling a single Notion template, shown here as Creator OS, a content planner for creators. It opens on the workspace under a label with the Notion logo, shows each page inside on a card, then the template to buy, a with and without comparison, buyer notes and questions.",
    primaryCategory: "digital-products",
    primaryKeyword: "notion template sales page",
    secondaryKeywords: ["sell a notion template", "notion template landing page", "notion product page template"],
    bestFor: ["Creators selling one Notion template or system", "Notion makers launching a new template with a bundle", "Anyone selling a content planner or tracker built in Notion"],
    features: ["reviews", "faq"],
    extraPages: [],
    faqs: [
      { q: "How is it different from Notion templates?", a: "Notion templates is a store for a catalogue of templates, with a product grid and a how it works page. Notion sales page sells one template on one long page: your screenshots, the pages inside, the offer with its editions and questions, with the other products a click away." },
      { q: "Can I show my own Notion screenshots?", a: "Yes. Every screenshot is a picture you replace in the editor, and the cards take as many pages as your template has." },
    ],
  },
  /* Templates round 25: Notion creator, a Notion template maker's website with a templates page. */
  {
    slug: "notion-creator",
    title: "Notion Template Creator Website Template | Storelib",
    description: "A website template for a Notion template creator: a drawn avatar, template cards, free templates, how duplicating works, buyer reviews, FAQ and a list.",
    h1: "Website template for Notion template creators",
    intro: "Notion creator is a personal website for someone who makes and sells Notion templates, shown here as Margin, business templates by Nora Lind. It opens on a line drawn avatar over a large heading, then the templates as cards, how duplicating works, free ones, buyer notes and questions, with a templates page by type.",
    primaryCategory: "digital-products",
    primaryKeyword: "notion template creator website",
    secondaryKeywords: ["sell notion templates website", "notion creator portfolio", "notion template store design"],
    bestFor: ["Creators selling several Notion templates, free and paid", "Notion makers who want their own site instead of a marketplace page", "Anyone selling CRMs, planners, trackers or bundles built in Notion"],
    features: ["reviews", "faq", "signup"],
    extraPages: [],
    faqs: [
      { q: "How is it different from Notion templates and Notion sales page?", a: "Notion templates is a shop for a catalogue, with a guided tour of one workspace and a how it works page. Notion sales page sells one template on one long page. Notion creator is the creator's own website: your avatar first, every template as a card with free ones beside paid ones, a templates page with premium, free, on sale and bundles, and a blog and email list." },
      { q: "Can I give templates away for free?", a: "Yes. Price a template at $0 and buyers check out without paying and get the same duplicate link by email. The free templates section lists them on their own." },
    ],
  },
  /* Templates round 26: Digital studio, a small design studio selling several kinds of downloads. Round 28: rebuilt as one creator's shop of Notion and Canva templates, presets, ebooks, planners and a course. */
  {
    slug: "digital-studio",
    title: "Digital Products Store Template for Creators | Storelib",
    description: "A store template for creators selling Notion and Canva templates, Lightroom presets, ebooks, planners and courses, with categories, bundles and instant download.",
    h1: "Store template for creators selling digital products",
    intro: "Digital studio is a shop for one creator selling several kinds of downloads, shown as Halfmoon. It opens on device mockups of the products, then categories, best sellers, bundles, how instant download works, the maker, reviews and questions.",
    primaryCategory: "digital-products",
    primaryKeyword: "digital products store template for creators",
    secondaryKeywords: ["sell notion and canva templates website", "lightroom presets shop template", "ebook and planner store design"],
    bestFor: ["Creators selling Notion templates, Canva templates and presets side by side", "Shops with planners, printables and ebooks, plus bundles and a free download", "Creators who sell a short course beside their templates"],
    features: ["reviews", "faq", "signup", "licence"],
    extraPages: [{ handle: "licence", label: "Licence" }],
    faqs: [
      { q: "How is it different from Digital products?", a: "Digital products is a general download store in white and yellow with a collage hero, a video and a starter bundle. Digital studio is one creator's shop of the products people buy most: a hero of device mockups, six categories (Notion, Canva, presets, ebooks, planners, courses), best sellers, bundles, how instant download works and the maker." },
      { q: "Can I sell an option, such as a bigger pack or a setup video?", a: "Yes. Add an option to the product, for example 60 posts and 60 posts and 30 stories, with its own price. The product page shows it as a picker above Add to cart and Buy now." },
    ],
  },
  /* Templates round 29: Octavo (New Leaf until round 30), a Notion template shop by one maker after the owner's cleanslatetemplates.com reference. */
  {
    slug: "notion-template-shop",
    title: "Notion Template Shop Website Template | Storelib",
    description: "A shop template for a Notion template maker: templates on shelves by category, a player that shows them in use, and a page per template with its screenshots.",
    h1: "Notion template shop website template",
    intro: "Octavo is a shop for a Notion template maker, shown with study, planning and home templates. It opens on a fan of template pages, then a player of them in use, shelves by category, how buying works, buyer notes and the maker. Each template's page is built from the product and its Notion screenshots.",
    primaryCategory: "digital-products",
    primaryKeyword: "notion template shop website",
    secondaryKeywords: ["sell notion templates by category", "notion template store with product pages", "study and planner template shop"],
    bestFor: ["Makers with a dozen or so Notion templates in a few categories", "Template shops that want a page per template with what is inside", "Study, planning and productivity creators with low priced templates and a free one"],
    features: ["reviews", "signup"],
    extraPages: [],
    faqs: [
      { q: "How is it different from Notion creator and Notion templates?", a: "Notion creator is a personal site led by the creator's photo. Notion templates is a catalogue with a guided tour of one workspace. Octavo is a shop of many small templates filed by category, with a player that shows each one in use, and a product page written from each template's own description and pictures." },
      { q: "How does the product page know what to show?", a: "It reads the product. The category comes from where it is filed, the picture beside the price is its desktop and phone screenshot, and What's inside makes a row for every Heading 3 in its description, with the product's next pictures beside them." },
    ],
  },
  {
    slug: "sound-packs",
    title: "Dark Sound Pack Store Website Template | Storelib",
    description: "A dark store template for a sample pack label: a grid of pack covers, previews that play on every card, demos with BPM and key, bundles and a support page.",
    h1: "Dark sound pack store website template",
    intro: "Sound packs is a dark store for producers who sell sample packs, with something to play everywhere. A straight grid of the label's pack covers opens it, every pack card plays its preview, and each pack page has a demo, a table of its sounds, the folders inside as tabs and the DAWs it works in.",
    primaryCategory: "digital-products",
    primaryKeyword: "sound pack store website template",
    secondaryKeywords: ["sample pack website with audio previews", "sell loops and one shots online", "producer store template"],
    bestFor: ["Sample labels with several packs and free ones", "Producers who want buyers to hear every sound first", "Sound designers selling bundles of packs"],
    features: ["reviews", "signup", "pricing", "licence"],
    extraPages: [{ handle: "licence", label: "Licence" }, { handle: "support", label: "Support" }],
    faqs: [
      { q: "How is it different from the Sample packs template?", a: "Sample packs opens on a studio photo with a release spotlight and pack cards that each carry a small player, in violet. Sound packs is closer to a sound library: a grid of pack covers in one series design, pack rows with a play button on each cover, a table of demos with file names, BPM and key, bundle prices, and pack pages built around a demo player and a table of the pack's sounds." },
      { q: "Can I upload my own previews?", a: "Yes. Every player takes an audio file you upload in the editor, an mp3, wav, m4a or ogg. The waveform is read from the file the first time it plays, or you can paste its peaks so it shows before anyone presses play." },
    ],
  },
  {
    slug: "online-course",
    title: "One Page Online Course Website Template | Storelib",
    description: "A one page website template for one online course: key facts, who it is for, a curriculum that opens, price tiers, reviews, FAQ and a contact form.",
    h1: "One page online course website template",
    intro: "Online course puts a single course on one long page, shown here as a Canva design course for small business owners. Key facts and who it is for come first, then a curriculum that opens module by module, price tiers, reviews, FAQ and a contact form.",
    primaryCategory: "courses",
    primaryKeyword: "one page course website",
    secondaryKeywords: ["single course website template", "course curriculum page", "online course selling website"],
    bestFor: ["Creators selling one main course", "Courses with several price tiers", "Cohort courses that take questions before enrolling"],
    features: ["reviews", "faq", "pricing", "curriculum"],
    extraPages: [],
    faqs: [{ q: "Can I offer more than one price?", a: "Yes. The pricing section shows your tiers side by side, each with its own price and button." }],
  },
  {
    slug: "course-landing",
    title: "Online Course Sales Page Template | Storelib",
    description: "A course sales page template for one offer, shown as a reformer Pilates course: who it is for, the weeks, the teacher, reviews, the course to buy and FAQ.",
    h1: "Online course sales page template",
    intro: "Course landing is a sales page for one course, shown here as a six week online reformer Pilates course. It moves from who it is for and how a week works through the teacher and reviews to the course itself, with its price, options and refund, then questions.",
    primaryCategory: "landing-pages",
    primaryKeyword: "course sales page template",
    secondaryKeywords: ["online course landing page", "pilates course website", "program sales page"],
    bestFor: ["A launch of one course or programme", "Fitness teachers, coaches and skill teachers", "Creators driving ads or emails to one page"],
    features: ["video", "reviews", "faq"],
    extraPages: [],
    faqs: [
      { q: "How is it different from Online course?", a: "Course landing is written as a sales page for one offer, sold as one product with its options and a refund. Online course is a site for the course itself, with facts and a curriculum first." },
      { q: "Where does the price come from?", a: "The offer near the end of the page is your course product, so its picture, price, options and buy buttons come from the product you add in Storelib." },
    ],
  },
  {
    slug: "retro-merch",
    title: "Retro Desktop Website Template | Storelib",
    description: "A retro desktop website template: products open in windows on an old computer desktop, with a taskbar, a Start menu and quick view. Free on Storelib.",
    h1: "Retro desktop website template",
    intro: "Retro desktop turns a merch shop into an old computer desktop. Products open in windows, the taskbar has a Start menu, and quick view and added to cart appear as dialogs.",
    primaryCategory: "creators",
    primaryKeyword: "retro desktop website template",
    secondaryKeywords: ["windows 95 website template", "90s website template", "retro merch store"],
    bestFor: ["Creators and bands with a playful brand", "Small merch drops", "Game, music and internet culture shops"],
    features: ["shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Is it only for merch?", a: "It is laid out as a merch shop, but the windows hold any Storelib product, so it also suits music, zines or downloads from a brand with a sense of humour." }],
  },
  /* Templates round 21 (main), round 58 integration: the five templates main added, each read from its own files. */
  {
    slug: "author-book",
    title: "Ebook Sales Page Template for One Book | Storelib",
    description: "An ebook sales page template: the book on a dark hero, open spreads, who it is for, reader quotes, what the book covers, the author, editions and FAQ.",
    h1: "Ebook sales page template",
    intro: "Ebook is a sales page for one book, shown here as a copywriting handbook in three editions with a typographic cover. The book comes first on a dark hero, then open pages, who it is for, reader quotes, what it covers, the author and a free chapter.",
    primaryCategory: "digital-products",
    primaryKeyword: "ebook sales page template",
    secondaryKeywords: ["sell an ebook online", "nonfiction book website", "book launch website"],
    bestFor: ["Authors selling a nonfiction ebook", "Teachers and coaches turning a method into a book", "Writers offering a free chapter by email"],
    features: ["video", "reviews", "faq", "signup"],
    extraPages: [{ handle: "newsletter", label: "Free chapter" }],
    faqs: [{ q: "How is it different from the Cookbook template?", a: "Ebook sells one book with one long sales page, open spreads and a free chapter by email. Cookbook is a small shop for several books, each in ebook and print." }],
  },
  {
    slug: "content-creator",
    title: "Content Creator Website Template | Storelib",
    description: "A content creator website template: a hero with your photo, start here steps, a featured product, courses and tools, reviews, a weekly letter and FAQ.",
    h1: "Content creator website template",
    intro: "Content creator is a home for a creator who teaches online. New visitors get three places to start, then a featured product, the courses and tools with prices, reviews, a signup for the weekly letter and your socials.",
    primaryCategory: "creators",
    primaryKeyword: "content creator website template",
    secondaryKeywords: ["youtuber website template", "newsletter creator website", "creator course website"],
    bestFor: ["YouTubers who sell courses", "Newsletter writers with digital products", "Educators who teach a skill online"],
    features: ["video", "reviews", "faq", "signup"],
    extraPages: [{ handle: "newsletter", label: "Newsletter" }],
    faqs: [{ q: "How is it different from Creator Landing?", a: "Content creator is built for someone who publishes every week, with a featured product, courses with prices and a letter signup. Creator Landing is a quieter personal page with shelves of what you sell." }],
  },
  {
    slug: "coach-creator",
    title: "Business Coach Website Template | Storelib",
    description: "A business coach website template: a portrait hero, programmes, pricing cards linked to products, a podcast, client stories, a free worksheet and FAQ.",
    h1: "Business coach website template",
    intro: "Coach creator is a personal brand site for a coach who also runs a show. A large portrait introduces you, then programmes with pricing cards linked to products, the podcast, client stories and a free worksheet.",
    primaryCategory: "coaching",
    primaryKeyword: "business coach website template",
    secondaryKeywords: ["coach personal brand website", "coach podcast website", "life coach website"],
    bestFor: ["Coaches with a podcast or video show", "Coaches who sell group programmes", "Consultants who grow a list with a free worksheet"],
    features: ["video", "reviews", "faq", "signup", "podcast", "pricing"],
    extraPages: [{ handle: "programmes", label: "Programmes" }, { handle: "podcast", label: "Podcast" }, { handle: "worksheet", label: "Free worksheet" }],
    faqs: [{ q: "How is it different from the Coach template?", a: "Coach creator is for a coach who is also a creator: a show, programmes and a free worksheet. Coach is built around plans you sell and a call to book." }],
  },
  {
    slug: "digital-renaissance",
    title: "Course Sales Funnel Website Template | Storelib",
    description: "A black and gold course sales funnel template: the offer, who it is for, six modules, bonuses, reviews, editions with prices, a guarantee and FAQ.",
    h1: "Course sales funnel website template",
    intro: "Digital Renaissance is a black and gold sales funnel for a course launch. It moves from the offer and who it is for through the modules, bonuses and reviews to the editions, a money back guarantee and questions.",
    primaryCategory: "courses",
    primaryKeyword: "course sales funnel template",
    secondaryKeywords: ["course launch page", "digital product launch website", "online course funnel"],
    bestFor: ["Course launches with a date", "Courses with several editions and a guarantee", "Experts teaching a practical skill online"],
    features: ["video", "reviews", "faq", "pricing", "curriculum", "dark"],
    extraPages: [],
    faqs: [{ q: "How is it different from Course landing?", a: "Digital Renaissance is a dark funnel with modules, bonuses, editions and a guarantee. Course landing is a lighter sales page with one price." }],
  },
  {
    slug: "xp-merch",
    title: "Y2K Merch Store Website Template | Storelib",
    description: "A Y2K merch store template on a sunny early 2000s desktop: glossy windows, a taskbar, quick view and cart windows, a guestbook and a help window.",
    h1: "Y2K merch store website template",
    intro: "XP shop puts a merch shop on a sunny early 2000s desktop. Products open in glossy blue windows, the taskbar sits at the foot, and reviews appear as a guestbook beside a help window you can search.",
    primaryCategory: "creators",
    primaryKeyword: "y2k website template",
    secondaryKeywords: ["2000s website template", "nostalgic merch store", "desktop style online shop"],
    bestFor: ["Merch drops from a playful brand", "Print on demand clothing and stickers", "Creators whose audience grew up online"],
    features: ["reviews", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "How is it different from Retro desktop?", a: "XP shop is a bright early 2000s desktop with glossy windows and a hill under a blue sky. Retro desktop is an older computer desktop with a taskbar and a Start menu." }],
  },
  {
    slug: "caps-tees",
    title: "Caps and T-Shirt Store Website Template | Storelib",
    description: "A caps and t-shirt store template: the latest products first, shop by category, the brand story, trust points, press logos and your socials.",
    h1: "Caps and t-shirt store website template",
    intro: "Caps and tees is a shop for a small headwear and t-shirt brand. Products come first, with Add to cart showing when you point at a card, then categories with photos, the story behind the brand, delivery and returns points, press logos and your socials.",
    primaryCategory: "fashion",
    primaryKeyword: "t-shirt store website template",
    secondaryKeywords: ["hat store website", "apparel brand website", "small clothing brand website"],
    bestFor: ["Small cap and t-shirt brands", "Clothing drops from a creator or club", "Brands that sell a few core products in many colours"],
    features: ["video", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Can a product come in several colours and sizes?", a: "Yes. Colour and size are options on the product in Storelib, and the product page shows a picker for each." }],
  },
  {
    slug: "print-on-demand",
    title: "Print on Demand Store Website Template | Storelib",
    description: "A print on demand store template for tees and hoodies: campaign slides, photo strips, collections, new arrivals, the brand story, signup and reviews.",
    h1: "Print on demand store website template",
    intro: "Print on demand is a shop for a clothing brand whose tees and hoodies are printed when ordered. Campaign slides and photo strips sit between the collections and new arrivals, with a signup, customer reviews and collections behind every menu link below.",
    primaryCategory: "fashion",
    primaryKeyword: "print on demand website template",
    secondaryKeywords: ["print on demand store", "custom t-shirt website", "hoodie brand website"],
    bestFor: ["Print on demand clothing brands", "Designers selling prints on tees and hoodies", "Sports, college and team style apparel"],
    features: ["video", "reviews", "signup", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Does it say that items are made to order?", a: "Yes. The shipping page and product details say how long printing takes before an order ships, and you change the wording to match your supplier." }],
  },
  {
    slug: "outerwear",
    title: "Streetwear Outerwear Store Website Template | Storelib",
    description: "A streetwear template for an outerwear label: a moving photo hero, a mega menu with pictures, trending pieces, category banners and an Instagram strip.",
    h1: "Streetwear outerwear store website template",
    intro: "Outerwear label is a shop for a streetwear brand that sells jackets, puffers and knitwear. Editorial photographs scroll slowly behind a big condensed heading, the menu opens into a mega menu with collection pictures, every menu link opens a collection, and a giant wordmark closes the page above the footer.",
    primaryCategory: "fashion",
    primaryKeyword: "streetwear store website template",
    secondaryKeywords: ["outerwear brand website", "jacket store website", "urban clothing brand website"],
    bestFor: ["Streetwear and outerwear labels", "Jacket, puffer and knitwear brands", "Clothing drops with a strong photo story"],
    features: ["video", "shipping"],
    extraPages: [{ handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Can the product cards show colours?", a: "Yes. When a product has a Colour option, its swatches show on the card and the product page shows a picker for colour and size." }],
  },
  {
    slug: "streetwear-drop",
    title: "Redline Streetwear Store Website Template | Storelib",
    description: "A red streetwear store template that opens on a clothing rail of hoodies, tees and jackets, with a drop countdown, try the look pins and a shop by category grid.",
    h1: "Redline streetwear store website template",
    intro: "Redline is a streetwear store that opens on a rail of hoodies, tees and jackets: click one and it lifts into a window with its photos, sizes and Add to cart. Shop by category tiles, a weekly drop countdown, Try the look, a lookbook and a customer photo grid follow.",
    primaryCategory: "fashion",
    primaryKeyword: "streetwear brand website template",
    secondaryKeywords: ["streetwear brand website", "hoodie brand website", "clothing rail website"],
    bestFor: ["Streetwear labels that release in drops", "Hoodie, tee and jacket brands", "Brands with cut out photos of their garments"],
    features: ["lookbook", "shipping", "faq"],
    extraPages: [{ handle: "lookbook", label: "Lookbook" }, { handle: "shipping", label: "Shipping" }],
    faqs: [{ q: "Do I need special photos for the rail?", a: "Cut out photos look best: each garment on its hanger with the background removed, saved as transparent PNG or WebP. Without them the rail hangs your product photos as tidy cards." }, { q: "How does Try the look work?", a: "Upload a cut out photo of a full outfit, pick up to four products and move a pin onto each piece. Shoppers tap a pin to see the piece and can add the whole look to the bag at once." }],
  },
  /* Templates round 68: LUT shop, Coldframe, LUT packs and video editing assets by one colourist. */
  {
    slug: "lut-shop",
    title: "LUT and Video Editing Asset Store Template | Storelib",
    description: "A dark store template for LUT packs and editing assets: before and after sliders, where a LUT goes in each editor, transitions, overlays and sound effects.",
    h1: "LUT and video editing asset store template",
    intro: "LUT shop is a dark store for colourists and editors who sell LUT packs, transitions, overlays and sound effects, shown as Coldframe. A log frame and its grade sit under a line you drag, then the packs, where a LUT goes in each editor, bundles, the maker and a licence page.",
    primaryCategory: "digital-products",
    primaryKeyword: "lut store website template",
    secondaryKeywords: ["sell luts online", "video editing assets store", "color grading presets shop"],
    bestFor: ["Colourists and filmmakers selling LUT packs", "Editors selling transitions, overlays and sound effects beside their looks", "Creators who want buyers to see a before and after first"],
    features: ["reviews", "faq", "signup", "licence", "dark"],
    extraPages: [{ handle: "licence", label: "Licence" }],
    faqs: [
      { q: "Can buyers compare before and after?", a: "Yes. The home page has a slider for each look: a log frame on one side and the graded frame on the other, with a line to drag. You choose the two pictures in the editor." },
      { q: "How is it different from Digital studio and Sound packs?", a: "Digital studio is a light shop for templates, presets and ebooks. Sound packs is a dark store built around audio previews. LUT shop is built around pictures: before and after sliders, pack covers that show the look, and a section on where the files go in each video editor." },
    ],
  },
  /* Templates round 68: Challenge funnel, Letterday (round 70: Hold the Line, a Stoic practice course), a five day challenge sold on a sales page with an opt-in, an order bump, a one time offer and a thank you page. */
  {
    slug: "challenge-funnel",
    title: "Five Day Challenge Funnel Template | Storelib",
    description: "A challenge funnel template: a sales page with video and days, a free lesson opt-in, an order step with an order bump, a one time offer and a thank you page.",
    h1: "Five day challenge funnel template",
    intro: "Challenge funnel sells a paid five day challenge, shown as Hold the Line, five days of Stoic practice on a quiet plaster and ink page. A sales page with a video, the five days and a refund leads to an order step with an order bump, a one time offer and a thank you page, with a free lesson opt-in page beside it.",
    primaryCategory: "courses",
    primaryKeyword: "challenge funnel template",
    secondaryKeywords: ["5 day challenge sales page", "order bump and upsell funnel", "challenge landing page template"],
    bestFor: ["Coaches and creators running a paid challenge every month", "Anyone with a small offer, an order bump and an upsell", "Teachers who give the first lesson away to build a list"],
    features: ["video", "reviews", "faq"],
    extraPages: [{ handle: "free-lesson", label: "Free lesson" }, { handle: "one-time-offer", label: "One time offer" }, { handle: "thank-you", label: "Thank you" }],
    faqs: [
      { q: "How does the order bump work?", a: "The order step is the challenge's own product page. Under the price, a box offers a second product with a tick: ticked, both go to checkout together. You pick the product in the editor." },
      { q: "Can I change every colour and font?", a: "Yes. Every section reads the theme's four colour schemes and its fonts, so changing a scheme or a font in the theme settings changes the whole funnel." },
    ],
  },
  /* Templates round 31: Cohort course (Take One, six weeks of publishing YouTube videos with Idris Lund), a live cohort sold with dates, seats and two ways to join. */
  {
    slug: "cohort-course",
    title: "Cohort Course Website Template | Storelib",
    description: "A cohort course template in black and yellow: a hero with dates and seats, the weeks as a rail of cards, free lessons, two ways to join, a refund and FAQ.",
    h1: "Cohort course website template",
    intro: "Cohort course sells a live course that runs on fixed dates, shown as Take One, six weeks of publishing YouTube videos. The hero carries the start date and the seats, the weeks scroll as a rail of cards, and four free lessons, two ways to join and a refund through week two close the page.",
    primaryCategory: "courses",
    primaryKeyword: "cohort course template",
    secondaryKeywords: ["live cohort landing page", "cohort based course website", "bootcamp website template"],
    bestFor: ["Teachers who run a live group a few times a year", "Creators teaching video, writing or design in weekly steps", "Bootcamps with a start date and a set number of seats"],
    features: ["video", "reviews", "faq", "pricing"],
    extraPages: [],
    faqs: [
      { q: "Where do the dates and seats go?", a: "In the bar above the header, the hero's label and its three facts, and the last banner. Each is a text setting, so a new cohort means changing a few lines." },
      { q: "Can the weeks be modules instead?", a: "Yes. Each card on the rail is a block with a label, a title, a few lines and two rows you name yourself. Add, remove or reorder them in the editor." },
    ],
  },
  /* Templates round 31: Self paced course. Wave 20: Loop to Track, arranging in Ableton Live with Callum Reid, laid out like a Teachable or Podia course page: the course in a window beside its facts, the syllabus lesson by lesson, a free lesson, one price and a 30 day refund. */
  {
    slug: "self-paced-course",
    title: "Self Paced Course Website Template | Storelib",
    description: "A self paced course template: the course facts beside a picture of the work, a syllabus with every lesson and its length, a free lesson, one price, a 30 day refund and FAQ.",
    h1: "Self paced course website template",
    intro: "Self paced course sells one course people take in their own time, shown as Loop to Track, a course on arranging music in Ableton Live. The course sits beside its facts (lessons, hours, software, access), the syllabus opens module by module with every lesson's length and the free previews marked, one whole lesson plays on the page, and the course is sold at one price with a 30 day refund.",
    primaryCategory: "courses",
    primaryKeyword: "self paced course template",
    secondaryKeywords: ["evergreen course sales page", "course syllabus page template", "music production course website"],
    bestFor: ["Teachers with one finished course that is always open", "Producers, designers and makers teaching software or a craft", "Courses sold at one price with a free lesson up front"],
    features: ["video", "reviews", "faq", "signup"],
    extraPages: [],
    faqs: [
      { q: "How do I write the syllabus?", a: "Each module is a block with a title, a line and a list of lessons, one per line: the lesson, its length and the word preview if it is free. The counts beside each module add themselves up." },
      { q: "Can I sell more than one edition?", a: "Yes. The offer shows the course product with its options, so an edition with feedback or a call is a second option on the same product." },
    ],
  },
  /* Templates round 31 (FUNNEL): High ticket VSL. Wave 20: Shelf Ready, a 12 week wholesale program for small product brands run by Dana Whitlock, sold the way coaching and consulting offers are: a talk with chapters, who should and should not apply, a case study with numbers, the program on one sheet and an application instead of a buy button. */
  {
    slug: "high-ticket-vsl",
    title: "High Ticket VSL Landing Page Template | Storelib",
    description: "A high ticket VSL template with an application: the offer in the headline, a video with chapters, who it is for and not for, a case study, the program on one sheet, a guarantee and FAQ.",
    h1: "High ticket VSL landing page template",
    intro: "High ticket VSL sells one program that people apply for, shown as Shelf Ready, a 12 week wholesale program for small product brands. The headline names the result and the time, the talk has chapters, a case study gives the numbers, the program is written out on one sheet with its price, and every button opens a short application.",
    primaryCategory: "coaching",
    primaryKeyword: "high ticket vsl template",
    secondaryKeywords: ["high ticket sales page template", "coaching application funnel", "group program sales page"],
    bestFor: ["Coaches and consultants selling one program by application", "Group programs with intakes, places and a closing date", "Offers explained in a talk before anyone applies"],
    features: ["video", "reviews", "faq"],
    extraPages: [{ handle: "apply", label: "Apply" }],
    faqs: [
      { q: "Where does the video go?", a: "In the first section. Upload a file or paste a YouTube or Vimeo link, add a cover picture, and write the chapters as blocks with a time and a title. Pressing a chapter jumps the video to that time." },
      { q: "Can people buy without applying?", a: "Yes. Every button is a link setting. Point them at the program's product instead of the application page, and the bar at the bottom of a phone follows the same link." },
    ],
  },
  /* Templates round 31 (FUNNEL): Link in bio. Wave 20: Theo Marsh, a producer and DJ, on one column the way musicians' link pages are built: the new release, the drum kit, the next shows, the record, mixing, the radio show and the mailing list. */
  {
    slug: "link-in-bio",
    title: "Link in Bio Website Template for Creators | Storelib",
    description: "A link in bio template with a shop behind it: one column with a photo, where to follow, the new release, products, show dates, bookings and a mailing list.",
    h1: "Link in bio website template",
    intro: "Link in bio is the one page a creator puts in a profile, shown as Theo Marsh, a producer and DJ. One column holds a photo, the name and one line, icons to follow, the new single with Pre-save and Bandcamp buttons, a drum kit, the next three shows, the record, mixing and mastering, the radio show and the mailing list, with a full shop behind it.",
    primaryCategory: "creators",
    primaryKeyword: "link in bio template",
    secondaryKeywords: ["link in bio website with shop", "musician link in bio page", "producer website template"],
    bestFor: ["Musicians, producers and DJs with releases, shows and a shop", "Creators who want one link that also sells", "Anyone replacing a list of links with a page of their own"],
    features: ["signup"],
    extraPages: [{ handle: "newsletter", label: "Mailing list" }, { handle: "work-with-me", label: "Mixing and mastering" }],
    faqs: [
      { q: "How do I change the links?", a: "Each link is a block with a title, a line under it, a small picture and a tag. Give it an address, or pick a product and it opens that product and shows its price. Group labels split the list into parts like Shows and More." },
      { q: "How do I feature a new release?", a: "Add a feature card: a square cover, a short line, a title and up to two buttons, such as Pre-save and Bandcamp. Pick a product instead and the card opens it with its price." },
    ],
  },
]

export function themeSeoFor(slug: string): ThemeSeo | null {
  return THEME_SEO.find((t) => t.slug === slug) ?? null
}

/* ── What every template shares, and the page's words for any listing ── */

/** The pages every template ships with besides its own (each template's templates/ folder). */
export const SHARED_PAGES = ["Home", "Product", "Collection", "Cart", "About", "Contact", "FAQ", "Blog"]

export interface ThemePageCopy {
  title: string
  description: string
  h1: string
  intro: string
  bestFor: string[]
  features: ThemeFeature[]
  pages: string[]
  faqs: { q: string; a: string }[]
  primaryCategory: ThemeSeoCategory | null
  /** The facts an answer engine quotes: price, what is included, where it runs. */
  facts: { label: string; value: string }[]
}

const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}.`)

export function themePageCopy(listing: ThemeListing): ThemePageCopy {
  const seo = themeSeoFor(listing.slug)
  const cats = categoriesOf(listing)
  const price = tierLabel(listing)
  const free = listing.tier === "free"
  const name = listing.name
  const pages = seo ? [...SHARED_PAGES, ...seo.extraPages.map((p) => p.label)] : SHARED_PAGES
  const priceFact = free ? "Free on every Storelib plan" : listing.tier === "pro" ? "Included with the Grow and Pro plans" : `${price}, one time`
  const facts = [
    { label: "Price", value: priceFact },
    { label: "Works with", value: "Storelib websites, with your Storelib products, checkout and domain" },
    { label: "Pages included", value: pages.join(", ") },
    { label: "Made by", value: listing.author },
  ]
  const shared = [
    free
      ? { q: `Is the ${name} template free?`, a: "Yes. It is free on every Storelib plan, including Free, which has no monthly fee. Storelib takes a fee per sale on each plan; the pricing page lists them." }
      : { q: `What does the ${name} template cost?`, a: `${priceFact}.` },
    { q: `How do I start a website with ${name}?`, a: "Press Use this template. It is added to your Storelib website library, where you change the words, pictures and colours in the editor and publish when it is ready. Without an account you sign in or sign up first, then it is added." },
    { q: "Will it work on phones?", a: "Yes. Every section is laid out for phones as well as computers, and the gallery on this page shows the home page on both." },
  ]
  if (seo) {
    return {
      title: seo.title,
      description: seo.description,
      h1: seo.h1,
      intro: seo.intro,
      bestFor: seo.bestFor,
      features: seo.features,
      pages,
      faqs: [...seo.faqs, ...shared],
      primaryCategory: seoCategory(seo.primaryCategory),
      facts,
    }
  }
  const kind = categoryLabel(listing.category).toLowerCase()
  const intro = listing.description?.trim() || `${name} is a ${kind} website template for Storelib by ${listing.author}.`
  return {
    title: cut(`${name} Website Template | Storelib`, 70),
    description: cut(`${name} is a ${kind} website template for Storelib by ${listing.author}. ${free ? "Free to use." : `${priceFact}.`} Preview it and add it to your website library.`, 160),
    h1: `${name} website template`,
    intro,
    bestFor: [],
    features: [],
    pages,
    faqs: shared,
    primaryCategory: cats[0] ?? null,
    facts,
  }
}

/* ── Related templates ────────────────────────────────────────────────── */

/**
 * Categories that sit next to each other: a visitor looking at one is the
 * likeliest to want the others. Fashion and online stores share shoppers;
 * courses, coaching and landing pages share the people who sell expertise.
 */
export const NEIGHBOUR_CATEGORIES: Readonly<Record<string, readonly string[]>> = {
  "notion-templates": ["digital-products", "landing-pages", "creators"],
  ebooks: ["digital-products", "landing-pages", "creators"],
  streetwear: ["fashion", "online-store", "creators"],
  fashion: ["online-store", "creators"],
  "online-store": ["fashion", "creators"],
  creators: ["online-store", "fashion", "digital-products"],
  "digital-products": ["landing-pages", "creators", "courses"],
  courses: ["landing-pages", "coaching", "digital-products"],
  coaching: ["courses", "landing-pages", "creators"],
  "landing-pages": ["courses", "digital-products", "coaching"],
}

/** How many related templates a template's page shows (marketplace round 24: more than three, a full row of six). */
export const RELATED_COUNT = 6

/**
 * Up to `n` other listings, closest first (marketplace round 24, the owner:
 * "for a fashion template, all the fashion templates before anything else;
 * the same category first, then related categories"):
 *   0  in this template's own category, in that category's own order; a
 *      template in the fashion category counts fashion as its own too, so
 *      Merch (filed under creators) shows the clothing templates first;
 *   1  shares any other category with it, the more shared the sooner;
 *   2  in a neighbouring category (NEIGHBOUR_CATEGORIES);
 *   3  the rest, in the featured order.
 */
export function relatedListings(listing: ThemeListing, all: readonly ThemeListing[], n = RELATED_COUNT): ThemeListing[] {
  const mine = categoriesOf(listing).map((c) => c.slug)
  /* A template that sells clothes is a fashion template first, wherever else it is filed (Merch is filed under creators); then its own category. */
  const homes = [...(mine.includes("fashion") ? ["fashion"] : []), mine[0]].filter((s, i, a): s is string => !!s && a.indexOf(s) === i)
  const near = new Set(homes.flatMap((h) => NEIGHBOUR_CATEGORIES[h] ?? []))
  const rank = (l: ThemeListing) => {
    const theirs = categoriesOf(l).map((c) => c.slug)
    const shared = theirs.filter((s) => mine.includes(s)).length
    const home = homes.findIndex((h) => theirs.includes(h))
    if (home >= 0) {
      const at = seoCategory(homes[home])?.members.indexOf(l.slug) ?? -1
      return [0, home, at < 0 ? 999 : at]
    }
    if (shared) return [1, -shared, 0]
    if (theirs.some((s) => near.has(s))) return [2, 0, 0]
    return [3, 0, 0]
  }
  return all
    .filter((l) => l.slug !== listing.slug)
    .map((l, i) => ({ l, r: rank(l), i }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.i - b.i)
    .slice(0, n)
    .map((x) => x.l)
}

/* ── Pictures ─────────────────────────────────────────────────────────── */

/**
 * The pictures scripts/build-theme-seo-images.mjs cuts from each code
 * template's full page screenshots (templateCoverPath): a card at 4:5 in
 * two widths, the top of the home page at 8:5 for the gallery, the top of
 * the phone page, and the 1200 by 630 share card. All WebP, the share card
 * JPEG because that is what every network reads.
 */
export const SEO_IMAGE_DIR = `/themes/${CODE_THEME_PACKAGE}/seo`
export const CARD_WIDTHS = [480, 800] as const
export const CARD_RATIO = { w: 4, h: 5 } as const
/* The covers are 1200 wide (scripts/build-theme-template-covers.ts), so the hero is never enlarged. */
export const HERO_SIZE = { w: 1200, h: 750 } as const
export const PHONE_SIZE = { w: 390, h: 844 } as const
export const OG_SIZE = { w: 1200, h: 630 } as const

export interface ThemeImages {
  card: { src: string; srcSet: string; width: number; height: number } | null
  hero: { src: string; width: number; height: number } | null
  phone: { src: string; width: number; height: number } | null
  og: { src: string; width: number; height: number } | null
  /** The full page screenshots, for anyone who wants to see the whole page. */
  fullDesktop: string | null
  fullPhone: string | null
}

/**
 * WHAT A PICTURE'S FILE IS CALLED (round 30, the owner: "image alt text and
 * file names"). A search engine reads a picture's file name as a light hint
 * of what it shows, so the SEO pictures are named for what the template is
 * and what it is called, the way its alt text says it: the template's
 * primary keyword, then its name, e.g. t-shirt-store-website-template-caps-
 * and-tees-hero.webp. Each template's pictures sit in a folder named by its
 * address (SEO_IMAGE_DIR/<slug>/), so a rename leaves nothing stale behind:
 * scripts/build-theme-seo-images.mjs empties the folder before it writes.
 * The paths and the record of what was written are ./theme-image-names.ts.
 */
export { slugWords }
/** The file stem a template's SEO pictures should have now: its primary keyword, then its name (left out where the keyword already ends with it). */
export function themeImageStem(slug: string): string {
  const seo = themeSeoFor(slug)
  const name = CODE_TEMPLATES.find((t) => t.slug === slug)?.name ?? slug
  const keyword = slugWords(seo?.primaryKeyword ?? `${name} website template`)
  const own = slugWords(name)
  return keyword.endsWith(own) || keyword.startsWith(`${own}-`) ? keyword : `${keyword}-${own}`
}

/** The folder a code template's SEO pictures are in. */
export const themeImageDir = (slug: string) => themeImageDirOf(slug)

/**
 * One SEO picture's address: the card at a width, the hero, the phone's
 * first screen, the share card or the whole page for the card's hover. By
 * the stem the pictures were last written under (theme-image-names.ts), so
 * a page always names files that exist; tests/theme-seo-r58 fails when a
 * stem no longer says what the template is now.
 */
export function themeImagePath(slug: string, kind: ThemeImageKind): string {
  return themeImagePathOf(slug, kind, writtenImageStem(slug) ?? themeImageStem(slug))
}

/** The overlay folder of a code template (its pictures are named by it), or null for an uploaded listing. */
export function templateOf(listing: Pick<ThemeListing, "slug" | "codePackage">): string | null {
  const t = CODE_TEMPLATES.find((c) => c.slug === listing.slug)
  if (!t) return null
  return listing.codePackage === `${CODE_THEME_PACKAGE}/${t.template}` ? t.template : null
}

export function themeImages(listing: ThemeListing): ThemeImages {
  const t = templateOf(listing)
  if (t) {
    const card = (w: number) => themeImagePath(listing.slug, `card-${w}`)
    return {
      card: { src: card(CARD_WIDTHS[0]), srcSet: CARD_WIDTHS.map((w) => `${card(w)} ${w}w`).join(", "), width: CARD_WIDTHS[1], height: (CARD_WIDTHS[1] * CARD_RATIO.h) / CARD_RATIO.w },
      hero: { src: themeImagePath(listing.slug, "hero"), ...dims(HERO_SIZE) },
      phone: { src: themeImagePath(listing.slug, "phone"), ...dims(PHONE_SIZE) },
      og: { src: themeImagePath(listing.slug, "og"), ...dims(OG_SIZE) },
      fullDesktop: listing.screenshots[0] ?? listing.cover,
      fullPhone: listing.screenshots[1] ?? null,
    }
  }
  /* An uploaded listing: its own cover, at a size the page does not know, drawn in a frame of fixed shape so nothing moves. */
  const cover = listing.cover ?? listing.screenshots[0] ?? null
  return {
    card: cover ? { src: cover, srcSet: "", width: 800, height: 1000 } : null,
    hero: cover ? { src: cover, ...dims(HERO_SIZE) } : null,
    phone: listing.phoneCover ?? listing.screenshots[1] ? { src: (listing.phoneCover ?? listing.screenshots[1])!, ...dims(PHONE_SIZE) } : null,
    og: cover?.startsWith("https://") ? { src: cover, ...dims(OG_SIZE) } : null,
    fullDesktop: cover,
    fullPhone: listing.phoneCover ?? listing.screenshots[1] ?? null,
  }
}

function dims(s: { w: number; h: number }) {
  return { width: s.w, height: s.h }
}

/** Alt text that says what the picture shows, not that it is a picture. */
export function themeAlt(listing: Pick<ThemeListing, "name">, view: "card" | "hero" | "phone" | "og", h1?: string): string {
  const what = h1 ? h1.charAt(0).toLowerCase() + h1.slice(1) : "website template"
  if (view === "phone") return `${listing.name} ${what}, home page on a phone`
  if (view === "og") return `${listing.name}, a ${what} for Storelib`
  return `${listing.name} ${what}, home page on a computer`
}

/* ── What the marketplace page sends to the browser ───────────────────── */

/** One card's worth of a listing, with what the filters read. */
export interface MarketplaceCard {
  slug: string
  name: string
  href: string
  tier: ThemeListing["tier"]
  priceCents: number
  price: string
  categoryName: string
  categories: string[]
  features: ThemeFeature[]
  sortOrder: number
  createdAt: string
  image: ThemeImages["card"]
  alt: string
}

export function marketplaceCard(l: ThemeListing): MarketplaceCard {
  const copy = themePageCopy(l)
  const cats = categoriesOf(l)
  return {
    slug: l.slug,
    name: l.name,
    href: listingPath(l.slug),
    tier: l.tier,
    priceCents: l.priceCents,
    price: tierLabel(l),
    categoryName: cats[0]?.name ?? categoryLabel(l.category),
    categories: cats.map((c) => c.slug),
    features: copy.features,
    sortOrder: l.sortOrder,
    createdAt: l.createdAt,
    image: themeImages(l).card,
    alt: themeAlt(l, "card", copy.h1),
  }
}

/** The category copy the browser swaps in when a category is chosen without a page load. */
export interface MarketplaceCategoryCopy {
  slug: string
  name: string
  path: string
  title: string
  h1: string
  intro: string
}

export function marketplaceCategoryCopy(c: ThemeSeoCategory): MarketplaceCategoryCopy {
  return { slug: c.slug, name: c.name, path: themeCategoryPath(c.slug), title: c.title, h1: c.h1, intro: c.intro }
}

/** /themes itself. */
export const MARKETPLACE_SEO = {
  title: "Website Templates for Stores, Courses and Creators | Storelib",
  description: "Free website templates for online stores, courses, coaching and digital products. Preview each one on a computer and a phone, then use it on Storelib.",
  h1: "Website templates",
  intro: (count: number) =>
    `Storelib has ${count} website templates for online stores, courses, coaching and digital products. Each is a whole website with its pages, works on phones and sells through Storelib checkout.`,
  primaryKeyword: "website templates",
  secondaryKeywords: ["free website templates", "website builder templates", "online store templates"],
}

/* ── The sitemap ──────────────────────────────────────────────────────── */

/**
 * The marketplace's addresses for storelib.com/sitemap/pages.xml
 * (lib/seo/sitemaps.ts pagesSitemap): every category page that has a
 * template on it, with its cards' pictures, and every template's page with
 * its pictures for Google Images (each picture's words are the alt text on
 * the page and its file name, themeImageStem: the image sitemap carries
 * only the address, as Google reads it now). Absolute addresses; no date, because nothing here records when a
 * template's page last changed (lib/seo/indexing: a lastmod is left out
 * when nothing real is known).
 */
export function themeSitemapEntries(listings: readonly ThemeListing[], origin = "https://storelib.com"): { url: string; images?: string[] }[] {
  const abs = (p: string) => (/^https?:\/\//i.test(p) ? p : `${origin}${p}`)
  /* Round 30: a category page with the card pictures it shows, the largest of each, so Google Images finds them on the page that lists them too. */
  const cardOf = (l: ThemeListing) => {
    const c = themeImages(l).card
    return c ? (c.srcSet.split(", ").at(-1)?.split(" ")[0] || c.src) : null
  }
  const cats = THEME_SEO_CATEGORIES.map((c) => ({ c, inIt: listingsInCategory(listings, c.slug) }))
    .filter(({ inIt }) => inIt.length > 0)
    .map(({ c, inIt }) => {
      const images = inIt.map(cardOf).filter((s): s is string => !!s).map(abs)
      return { url: abs(themeCategoryPath(c.slug)), ...(images.length ? { images } : {}) }
    })
  const pages = listings.map((l) => {
    const img = themeImages(l)
    const images = [img.hero?.src, img.phone?.src, img.og?.src].filter((s): s is string => !!s).map(abs)
    return { url: abs(listingPath(l.slug)), ...(images.length ? { images } : {}) }
  })
  return [...cats, ...pages]
}
