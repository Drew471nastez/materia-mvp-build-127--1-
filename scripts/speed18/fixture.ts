/**
 * ===========================================================================
 *  A REALISTIC PLATFORM, SMALL ENOUGH TO HOLD IN MEMORY
 * ===========================================================================
 * Two creators with published websites built from the starter theme (the
 * preset every new creator gets, lib/website-builder/starter-website), each
 * with a shop of 30 products, variants on some, three collections, an About
 * page, a OnePage with product blocks; and a marketplace of 100 products
 * from 40 more creators for Explore. Drafts carry a marker string
 * (`DRAFT_MARKER`) and the second creator's rows carry `OTHER_MARKER`, so a
 * test can look for either in what a cached public page holds.
 */
import { starterRows } from "../_fixtures/native-starter"
import type { Fixture, Row } from "./fake-postgrest"

export const DRAFT_MARKER = "UNPUBLISHED-DRAFT-7f3a"
export const OTHER_MARKER = "OTHER-TENANT-91c2"
export const PRIVATE_MARKER = "PRIVATE-ROW-5d0e"

export const SITE = {
  username: "maya",
  userId: "11111111-1111-4111-8111-111111111111",
  creatorId: "c1111111-1111-4111-8111-111111111111",
  installId: "d1111111-1111-4111-8111-111111111111",
  productSlug: "maya-product-3",
  collectionHandle: "maya-best",
}
export const OTHER = {
  username: "leo",
  userId: "22222222-2222-4222-8222-222222222222",
  creatorId: "c2222222-2222-4222-8222-222222222222",
  installId: "d2222222-2222-4222-8222-222222222222",
  productSlug: "leo-product-3",
}
export const EXPLORE = { creators: 40, products: 100 }
export const ONEPAGE = { slug: "maya", id: "e1111111-1111-4111-8111-111111111111" }

const iso = (minutesAgo: number) => new Date(Date.UTC(2026, 9, 1) - minutesAgo * 60_000).toISOString()
const uuid = (prefix: string, n: number) => `${prefix}${String(n).padStart(6, "0")}-0000-4000-8000-000000000000`

function siteRows(who: typeof SITE | typeof OTHER, marker: string | null) {
  const starter = starterRows(who.creatorId)
  if (!starter) throw new Error("no starter theme")
  const tag = (v: string) => (marker ? `${v} ${marker}` : v)
  const settings = { ...starter.settings, brand_name: tag(`${who.username} studio`), seo_description: tag(`Things ${who.username} makes`) }
  const draftSettings = { ...settings, brand_name: `${who.username} ${DRAFT_MARKER}` }
  const draftOf = (sections: unknown) => JSON.parse(JSON.stringify(sections).replace(/"(Welcome[^"]*|[A-Z][a-z]+ [a-z]+[^"]{0,40})"/, `"${DRAFT_MARKER}"`))
  const about = [
    ...starter.pages[0].sections.filter((s) => s.type === "header"),
    { id: "about-text", type: "rich_text", settings: { heading: tag(`About ${who.username}`), text: "<p>Made by hand.</p>" } },
    ...starter.pages[0].sections.filter((s) => s.type === "footer"),
  ]
  const products: Row[] = Array.from({ length: 30 }, (_, i) => ({
    id: uuid(who === SITE ? "a1" : "a2", i + 1),
    creator_id: who.creatorId,
    title: tag(`${who.username} product ${i + 1}`),
    slug: `${who.username}-product-${i + 1}`,
    description: `<p>${tag("A thing worth having.")}</p>`,
    price_cents: 1500 + i * 100,
    compare_at_cents: i % 4 === 0 ? 2500 + i * 100 : null,
    currency: "usd",
    status: "published",
    type: i % 5 === 0 ? "physical" : "digital",
    thumbnail_url: `https://fixture.supabase.co/storage/v1/object/public/products/${who.username}/${i + 1}.jpg`,
    gallery_urls: [`https://fixture.supabase.co/storage/v1/object/public/products/${who.username}/${i + 1}-b.jpg`],
    whats_included: ["One file"],
    inventory_count: i % 5 === 0 ? 4 : null,
    sales_count: 30 - i,
    reviews_count: i % 3,
    reviews_average: 4.5,
    category: "design",
    created_at: iso(i * 60),
    community_id: null,
    pay_what_you_want: false,
    /* What only the owner may read: never in a public page. */
    private_notes: PRIVATE_MARKER,
  }))
  const variants: Row[] = products
    .filter((_, i) => i % 5 === 0)
    .flatMap((p, i) => ["S", "M", "L"].map((size, j) => ({ id: uuid(who === SITE ? "b1" : "b2", i * 3 + j + 1), product_id: p.id, name: size, price_cents: p.price_cents, active: true, position: j, track_inventory: true, inventory_policy: "deny", options: { Size: size } })))
  const collections: Row[] = ["best", "new", "gifts"].map((h, i) => ({
    id: uuid(who === SITE ? "f1" : "f2", i + 1),
    creator_id: who.creatorId,
    slug: `${who.username}-${h}`,
    title: tag(h),
    status: "published",
    published: true,
    kind: "manual",
    position: i,
    created_at: iso(i),
  }))
  const items: Row[] = collections.flatMap((c, ci) => products.slice(ci * 5, ci * 5 + 8).map((p, k) => ({ collection_id: c.id, product_id: p.id, position: k })))
  return {
    profile: { id: who.userId, email_verified: true, role: "seller", account_type: "seller", username: who.username, display_name: tag(`${who.username} display`), avatar_url: `https://fixture.supabase.co/storage/v1/object/public/avatars/${who.username}.jpg`, email: `${who.username}@${PRIVATE_MARKER}.test`, bio: tag("bio") },
    /* Changed on purpose (wave 19): both stores serve a connected custom domain, which only a paid plan does now (lib/custom-domains/plan-gate.ts), so both are on Grow. */
    creator: { id: who.creatorId, user_id: who.userId, slug: who.username, display_name: tag(who.username), headline: tag("Designer"), bio: tag("I make things"), stripe_account_id: `acct_${PRIVATE_MARKER}`, banned_at: null, niche_tags: ["design"], onboarding_completed: true, subscription_plan_id: "growth", subscription_status: "active" },
    install: { id: who.installId, creator_id: who.creatorId, theme_id: starter.install.theme_id, name: starter.install.name, status: "published", is_custom: false, sort_order: 0, preview_token: `token-${who.username}` },
    settings: { id: uuid(who === SITE ? "91" : "92", 1), install_id: who.installId, settings, draft_settings: draftSettings },
    pages: [
      { id: uuid(who === SITE ? "81" : "82", 1), install_id: who.installId, page_key: "home", sections: starter.pages[0].sections, draft_sections: draftOf(starter.pages[0].sections) },
      { id: uuid(who === SITE ? "81" : "82", 2), install_id: who.installId, page_key: "product", sections: starter.pages[1].sections, draft_sections: draftOf(starter.pages[1].sections) },
      { id: uuid(who === SITE ? "81" : "82", 3), install_id: who.installId, page_key: "about", sections: about, draft_sections: draftOf(about) },
    ],
    products,
    variants,
    collections,
    items,
  }
}

export function buildFixture(): Fixture {
  const a = siteRows(SITE, null)
  const b = siteRows(OTHER, OTHER_MARKER)
  const marketCreators = Array.from({ length: EXPLORE.creators }, (_, i) => ({
    profile: { id: uuid("31", i + 1), username: `seller${i + 1}`, display_name: `Seller ${i + 1}`, avatar_url: null },
    creator: { id: uuid("32", i + 1), user_id: uuid("31", i + 1), slug: `seller${i + 1}`, display_name: `Seller ${i + 1}`, niche_tags: ["design"], banned_at: null },
  }))
  const marketProducts = Array.from({ length: EXPLORE.products }, (_, i) => ({
    id: uuid("33", i + 1),
    creator_id: marketCreators[i % EXPLORE.creators].creator.id,
    title: `Market product ${i + 1}`,
    slug: `market-${i + 1}`,
    description: "<p>Useful.</p>",
    price_cents: 900 + i * 10,
    compare_at_cents: null,
    status: "published",
    type: i % 10 === 0 ? "membership" : "digital",
    thumbnail_url: `https://fixture.supabase.co/storage/v1/object/public/products/m/${i + 1}.jpg`,
    category: ["design", "business", "ai", "education"][i % 4],
    created_at: iso(i * 7),
    sales_count: i % 13,
    reviews_count: i % 4,
    reviews_average: 4.2,
    community_id: null,
    pay_what_you_want: false,
  }))
  /* A draft on the marketplace, which no public list may show. */
  marketProducts.push({ ...marketProducts[0], id: uuid("34", 1), slug: "market-draft", title: `Draft ${DRAFT_MARKER}`, status: "draft", created_at: iso(0) })
  const onepage = {
    id: ONEPAGE.id,
    slug: ONEPAGE.slug,
    status: "published",
    owner_id: SITE.userId,
    seller_id: SITE.creatorId,
    creator_id: SITE.creatorId,
    title: "Maya",
    bio: "Links and things",
    avatar_url: null,
    theme: { preset: "minimal" },
    published_theme: { preset: "minimal" },
    settings: {},
    social_links: [{ platform: "instagram", url: "https://instagram.com/maya" }],
    draft_blocks: [{ id: "x", type: "link", data: { title: DRAFT_MARKER, url: "https://example.com" } }],
    published_blocks: [
      { id: "b1", type: "link", data: { title: "My site", url: "https://maya.storelib.com" }, visible: true },
      ...a.products.slice(0, 3).map((p, i) => ({ id: `p${i}`, type: "product", data: { product_id: p.id, title: p.title, price_cents: p.price_cents }, visible: true })),
      { id: "b2", type: "link", data: { title: "Newsletter", url: "https://example.com/news" }, visible: true },
    ],
    created_at: iso(1000),
    updated_at: iso(10),
  }
  const profiles = [a.profile, b.profile, ...marketCreators.map((c) => c.profile)]
  const creators = [a.creator, b.creator, ...marketCreators.map((c) => c.creator)]
  /* The public views (run-now part 63): the same rows without the private columns. */
  const publicOf = (rows: Row[], hidden: string[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !hidden.includes(k))))
  const fixture: Fixture = {
    tables: {
      profiles_public: publicOf(profiles, ["email"]),
      creators_public: publicOf(creators, ["stripe_account_id"]),
      profiles: [a.profile, b.profile, ...marketCreators.map((c) => c.profile)],
      creators: [a.creator, b.creator, ...marketCreators.map((c) => c.creator)],
      store_theme_installs: [a.install, b.install],
      store_theme_settings: [a.settings, b.settings],
      store_theme_pages: [...a.pages, ...b.pages],
      store_theme_custom_files: [],
      products: [...a.products, ...b.products, ...marketProducts],
      product_variants: [...a.variants, ...b.variants],
      product_options: [],
      product_collections: [...a.collections, ...b.collections],
      product_collection_items: [...a.items, ...b.items],
      product_slug_history: [],
      username_history: [],
      website_addresses: [],
      website_address_history: [],
      custom_domains: [
        { id: uuid("71", 1), creator_id: SITE.creatorId, domain: "mayastudio.com", status: "active", purpose: "website", is_primary: true, created_at: iso(500) },
        { id: uuid("71", 2), creator_id: OTHER.creatorId, domain: "leostudio.com", status: "active", purpose: "website", is_primary: true, created_at: iso(500) },
      ],
      domain_redirects: [],
      site_deployments: [],
      onepages: [onepage],
      onepage_views: [],
      follows: [],
      reviews: [],
      product_channels: [],
      store_channels: [],
      settings: [],
      store_menus: [],
      platform_flags: [{ key: "communities", enabled: true }],
      /* Twelve paid orders of Maya's products, one of Leo's. */
      orders: [
        ...a.products.slice(0, 12).map((p, i) => ({ id: uuid("41", i + 1), creator_id: SITE.creatorId, product_id: p.id, status: "completed", amount_cents: p.price_cents, buyer_email: `buyer${i}@${PRIVATE_MARKER}.test`, created_at: iso(i * 30) })),
        { id: uuid("42", 1), creator_id: OTHER.creatorId, product_id: b.products[0].id, status: "completed", amount_cents: 999, buyer_email: "leo-buyer@example.com", created_at: iso(1) },
      ],
      commerce_checkouts: [],
      analytics_events: [],
      rate_limit_hits: [],
      communities: [
        { id: uuid("51", 1), creator_id: SITE.creatorId, owner_user_id: SITE.userId, slug: "maya-club", name: "Maya Club", tagline: "Making things together", description: "<p>A place to make things.</p>", visibility: "public", access: "free", status: "published", category: "design", language: "en", member_count: 240, post_count: 512, discovery_enabled: true, approval_required: false, default_role: "member", rules: [], faq: [], created_at: iso(5000) },
      ],
      community_tiers: [],
      community_access_products: [],
      community_members: [],
      community_spaces: [],
      /* Maya published her creator page's shop; Leo never did. */
      store_builder_configs: [{ id: uuid("61", 1), creator_id: SITE.creatorId, page_type: "shop", published_config: { globalSettings: { themePreset: "maya-preset" } }, draft_config: { globalSettings: { themePreset: DRAFT_MARKER } }, published_at: iso(100) }],
      product_page_configs: [],
      seo_overrides: [],
      product_channel_listings: [],
      sales_channels: [],
      digital_assets: [],
      inventory_locations: [],
      inventory_levels: [],
      platform_settings: [],
      membership_plans: [],
      site_access: [],
    },
    relations: {
      "store_theme_installs>store_theme_settings": { local: "id", foreign: "install_id", many: false },
      "products>creators": { local: "creator_id", foreign: "id", many: false },
      "product_slug_history>products": { local: "product_id", foreign: "id", many: false },
      "products>product_categories": { local: "id", foreign: "product_id", many: true },
      "product_channel_listings>sales_channels": { local: "channel_id", foreign: "id", many: false },
    },
    rpc: {},
  }
  /* SQL part 257, as it reads these same tables (supabase/sql/run-now/257_site_route_facts.sql). Delete it from `rpc` for a database where the part has not run. */
  fixture.rpc!.site_route_facts = (args) => siteRouteFacts(fixture, String(args.p_name ?? ""))
  return fixture
}

/** What public.site_route_facts(name) answers, over the fixture's tables (and failing where the fixture fails one of them). */
export function siteRouteFacts(f: Fixture, name: string): Record<string, unknown> {
  const t = (table: string) => {
    if (f.fail?.includes(table)) throw new Error(`the database did not answer (${table})`)
    return f.tables[table] ?? []
  }
  const lower = name.toLowerCase()
  const none = { creator_id: null, published: false, compat: false }
  if (!lower) return none
  const profile = t("profiles").find((p) => p.username === lower)
  let creator = profile ? t("creators").find((c) => c.user_id === profile.id) : undefined
  if (!creator) creator = t("creators").find((c) => c.slug === lower)
  if (!creator) return none
  const install = t("store_theme_installs")
    .filter((i) => i.creator_id === creator!.id && i.status === "published")
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))[0]
  const settings = install ? t("store_theme_settings").find((s) => s.install_id === install.id) : undefined
  const kind = ((settings?.settings as { compat?: { kind?: unknown } } | undefined)?.compat?.kind ?? null) as string | null
  const loc = (f.tables.store_localization ?? []).find((l) => l.creator_id === creator!.id) ?? null
  const store = (f.tables.store_settings ?? []).find((s) => s.creator_id === creator!.id)
  const domain = install ? t("custom_domains").find((d) => d.creator_id === creator!.id && d.status === "active" && d.purpose === "website" && d.is_primary === true) : undefined
  return {
    creator_id: creator.id,
    published: !!install,
    compat: kind === "shopify",
    localization: loc,
    store: store ? { default_country: store.default_country ?? null, currency: store.currency ?? null } : null,
    website_domain: domain ? { domain: domain.domain, ssl_status: (domain.ssl_status as string | undefined) ?? null } : null,
  }
}
