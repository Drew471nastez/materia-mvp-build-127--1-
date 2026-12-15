import { Metadata } from "next"
import { salesStandings } from "@/lib/products/sales-standings"
import { salesSoldOut } from "@/lib/products/sales-limit"
import { notFound } from "next/navigation"
import { CATEGORY_PAGES } from "@/lib/explore/category-pages"
import { createClient } from "@/lib/supabase/server"
import { CategoryPageClient } from "@/components/explore/category-page-client"
import { jsonLdScript } from "@/lib/seo/json-ld"
import { storelibBreadcrumbJsonLd } from "@/lib/seo/structured-data"
import { STORELIB_OG_IMAGE, storelibAssetUrl } from "@/lib/brand/logo"
import { planIntervals } from "@/lib/memberships/intervals"
import { excludingCommunityProducts } from "@/lib/communities/listing"
import { createAdminClient } from "@/lib/supabase/admin"
import { marketplacePricer } from "@/lib/money/marketplace-server"
import { offChannelAmong } from "@/lib/store/channel-filter"
import { cachedExploreCatalogue } from "@/lib/explore/catalogue-cache"
import { mixSeed } from "@/lib/explore/feed-mix"
import { createPublicReadClient } from "@/lib/supabase/public-read"
import { cardCreator } from "@/lib/explore/card-creator"
import { cardDescription } from "@/lib/explore/card-description"
import { readTwice, type ReadResult } from "@/lib/onepage/bounded-read"

/*
  The list moved to lib/explore/category-pages so that whatever DRAWS a link
  to one of these can ask whether the page exists. It could not before, and
  the explore page's "Show All" button spent a while pointing at
  /explore/for-you — a pill that is a feed, not a category — which is a 404.
*/
const VALID_CATEGORIES: readonly string[] = CATEGORY_PAGES

// Category labels for display
const CATEGORY_LABELS: Record<string, string> = {
  "design": "Design",
  "development": "Development",
  "marketing": "Marketing",
  "business": "Business",
  "ai": "AI",
  "social-media": "Social Media",
  "productivity": "Productivity",
  "photography": "Photography",
  "video": "Video",
  "audio-music": "Audio & Music",
  "education": "Education",
  "ecommerce": "E-commerce",
  "freebies": "Freebies",
  "other": "Other",
}

// Category descriptions for SEO
const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  "design": "Browse premium design templates, UI kits, graphics, fonts, mockups and more. Find the perfect design resources for your next project.",
  "development": "Discover web templates, mobile apps, scripts, plugins and development tools. Build faster with ready-made code resources.",
  "marketing": "Find email templates, ad creatives, landing pages and SEO tools. Ready to adapt for your next campaign.",
  "business": "Get spreadsheets, presentations, documents and contracts. Professional business templates to streamline your workflow.",
  "ai": "Explore AI prompts, ChatGPT templates and automation tools. Leverage AI with curated prompt libraries and tools.",
  "social-media": "Download Instagram templates, TikTok content, YouTube assets and more. Grow your social media presence with stunning templates.",
  "productivity": "Find Notion templates, calendars, planners and checklists. Boost your productivity with organized template systems.",
  "photography": "Discover Lightroom presets, photo overlays, Photoshop actions and stock photos. Enhance your photography with professional tools.",
  "video": "Find video templates, transitions, motion graphics and effects. Create stunning videos with premium assets.",
  "audio-music": "Browse royalty-free music, sound effects, loops and samples. Find the perfect audio for your projects.",
  "education": "Explore online courses, eBooks, tutorials and worksheets. Learn new skills with quality educational content.",
  "ecommerce": "Get store themes, product photography templates and e-commerce tools. Build and grow your online store.",
  "freebies": "Discover free digital products, templates, and resources. Get started with no cost - perfect for trying before you buy.",
  "other": "Browse miscellaneous digital products and resources that don't fit into specific categories.",
}

type Props = {
  params: Promise<{ category: string }>
  searchParams: Promise<{ sub?: string | string[] }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params

  if (!VALID_CATEGORIES.includes(category)) {
    return {
      title: "Category Not Found",
      robots: { index: false, follow: true },
    }
  }

  const label = CATEGORY_LABELS[category] || category
  const description = CATEGORY_DESCRIPTIONS[category] || `Browse ${label} products on Storelib`

  return {
    title: label,
    description,
    openGraph: {
      title: `${label} | Storelib`,
      description,
      type: "website",
      url: `https://storelib.com/explore/${category}`,
      images: [
        {
          url: storelibAssetUrl(STORELIB_OG_IMAGE),
          width: 1200,
          height: 630,
          alt: `${label} on Storelib`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${label} | Storelib`,
      description,
      images: [storelibAssetUrl(STORELIB_OG_IMAGE)],
    },
    alternates: {
      canonical: `https://storelib.com/explore/${category}`,
    },
  }
}

export const dynamic = "force-dynamic"

type Supabase = Awaited<ReturnType<typeof createClient>>

/** How long one try of the catalogue's products read may take, and both tries together. */
const CATALOGUE_ATTEMPT_MS = 4000
const CATALOGUE_READ_MS = 7000

type CatalogueRow = {
  id: string
  title: string | null
  slug: string | null
  description: string | null
  price_cents: number | null
  compare_at_cents: number | null
  pay_what_you_want: boolean | null
  pwyw_min_price_cents: number | null
  thumbnail_url: string | null
  type: string | null
  category: string | null
  creator_id: string | null
  created_at: string | null
  sales_count: number | null
  reviews_count: number | null
  reviews_average: number | null
}

/*
  THE CATALOGUE THIS PAGE DRAWS, ONE COPY FOR EVERYBODY. The newest hundred
  published products with their creators' faces, the same for every visitor
  (category filtering happens in the browser). It was read for each one, four
  round trips in a row; it is held for a minute under Explore's tag now and
  cleared with it (lib/explore/catalogue-cache.ts), read as a signed out
  visitor would read it.
*/
async function readCategoryCatalogue(supabase: Supabase): Promise<any[]> {
  // Fetch ALL published products - same query as the working /explore page
  // Category filtering is done client-side for relevance-based sorting
  /* A product that sells a community tier is found through its community, not here (lib/communities/listing). */
  /*
    Round AL: production logged "[CategoryPage] Products error: products took longer than 20s" 58 times in a week,
    each a render held for the whole read deadline, and it was cut to one try of CATALOGUE_READ_MS. Round AU: then
    "TimeoutError: The operation was aborted due to timeout", one blip and the page had nothing. Now each try ends
    at CATALOGUE_ATTEMPT_MS and a failed one is asked once more inside CATALOGUE_READ_MS (lib/onepage/bounded-read
    readTwice); a read that still fails is thrown, and the page shows the last good catalogue
    (lib/explore/catalogue-cache.ts) or says the products did not load.
  */
  const { data: catalogue, error: productsError } = await readTwice(
    (signal) =>
      excludingCommunityProducts((exclude) => {
        let q = supabase
          .from("products")
          .select("id, title, slug, description, price_cents, compare_at_cents, pay_what_you_want, pwyw_min_price_cents, thumbnail_url, type, category, creator_id, created_at, sales_count, reviews_count, reviews_average")
          .eq("status", "published")
          .neq("type", "physical")
        if (exclude) q = q.is("community_id", null)
        return q.order("created_at", { ascending: false }).limit(100).abortSignal(signal)
      }) as PromiseLike<ReadResult<CatalogueRow[]>>,
    { attemptMs: CATALOGUE_ATTEMPT_MS, budgetMs: CATALOGUE_READ_MS },
  )

  if (productsError) {
    console.error("[CategoryPage] Products error:", productsError.message ?? productsError.code)
    throw new Error(`products: ${productsError.message ?? productsError.code ?? "the read failed"}`) // i18n-ignore: for the log
  }
  // Build products with creator info
  let productsWithCreators: any[] = []

  if (catalogue && catalogue.length > 0) {
    /*
      EVERY READ AFTER THE PRODUCTS STARTS AT ONCE (round 77). The sales
      channels, the creators, their faces, the intervals, the standings and
      the prices were asked one after another: six round trips in a row on
      every miss of the held catalogue. Only the faces need another answer
      (the creators'), so they follow it and everything else runs beside it,
      for the same rows Explore's own page reads them for.
    */
    const ids = catalogue.map((p) => p.id)
    const productCreatorIds = [...new Set(catalogue.map((p) => p.creator_id).filter(Boolean))]
    const creatorsPromise: Promise<any[]> = productCreatorIds.length
      ? Promise.resolve(supabase.from("creators").select("id, user_id, slug, niche_tags").in("id", productCreatorIds)).then(({ data }) => data || [])
      : Promise.resolve([])
    const profilesPromise: Promise<any[]> = creatorsPromise.then(async (creators) => {
      const userIds = [...new Set(creators.map((c) => c.user_id).filter(Boolean))]
      if (!userIds.length) return []
      const { data } = await supabase.from("profiles").select("id, display_name, avatar_url, username").in("id", userIds)
      return data || []
    })
    const [offExplore, productCreators, productCreatorProfiles, intervals, standings, priceOf] = await Promise.all([
      /* Settings › Sales channels: a product its creator took off Explore is not here. */
      offChannelAmong(createAdminClient(), catalogue.map((p) => p.id), "marketplace"),
      creatorsPromise,
      profilesPromise,
      /* A yearly only membership says "/year" on its card (lib/memberships/intervals). */
      planIntervals(supabase, catalogue.filter((p) => p.type === "membership").map((p) => p.id)),
      /* Limit sales: a download whose limited run has gone says Sold out on its card (lib/products/sales-limit), counted on the server. */
      salesStandings(createAdminClient(), ids),
      /* Each card's price as the marketplace shows it: its store's currency, or US dollars once that store is switched over (lib/money/marketplace-server). */
      marketplacePricer(createAdminClient(), catalogue.map((p) => p.creator_id), ids),
    ])
    const products = catalogue.filter((p) => !offExplore.has(p.id))
    // Build products with creator info
    productsWithCreators = products.map((product) => {
      const creator = productCreators.find((c) => c.id === product.creator_id)
      const profile = creator ? productCreatorProfiles.find((p) => p.id === creator.user_id) : null
      return {
        ...product,
        ...(intervals.has(product.id) ? { price_interval: intervals.get(product.id) } : {}),
        ...(salesSoldOut(standings.get(product.id)) ? { sold_out: true } : {}),
        ...priceOf(product),
        /* Plain words for the in page search, never the product page's HTML (lib/explore/card-description). */
        description: cardDescription(product.description),
        /* Its public id, handle and face only: the sign in id it was found by stays on the server (lib/explore/card-creator.ts). */
        creator: cardCreator(creator, profile),
        categories: [],
        categoryName: product.category || null,
        reviews_count: (product as any).reviews_count || 0,
        reviews_average: (product as any).reviews_average || 0,
      }
    })
  }

  return productsWithCreators
}


export default async function CategoryPage({ params, searchParams }: Props) {
  const { category } = await params
  /* Read here so the first HTML is already the subcategory: the heading, the
     pressed pill and the list. It was read in an effect after hydration, so a
     link to ?sub=fonts painted every Design product first and then swapped. */
  const subParam = (await searchParams)?.sub
  const initialSub = typeof subParam === "string" ? subParam : undefined

  if (!VALID_CATEGORIES.includes(category)) {
    notFound()
  }

  /* Held for a minute and cleared by a product save or a takedown (lib/explore/catalogue-cache.ts). An empty or failed read is drawn as it was and never held. */
  /* No catalogue and no last good one: the grid says the products did not load and the browser asks again (components/explore/use-catalogue-retry.ts). */
  let catalogueUnavailable = false
  const productsWithCreators: any[] = await cachedExploreCatalogue(() => readCategoryCatalogue(createPublicReadClient() as unknown as Supabase), "explore-category-catalogue").catch(() => {
    catalogueUnavailable = true
    return []
  })

  const categoryLabel = CATEGORY_LABELS[category] || category

  const categoryDescription = CATEGORY_DESCRIPTIONS[category] || `Browse ${categoryLabel} products on Storelib`

  return (
    /* Explore's ground and container, which the loading screen draws too
       (./loading.tsx), so nothing moves when the products arrive. */
    <div className="explore-ground min-h-screen bg-[#f8f9fa]" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      {/* JSON-LD structured data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "CollectionPage",
                "name": categoryLabel,
                "description": categoryDescription,
                "url": `https://storelib.com/explore/${category}`,
              },
              /* Storelib, Explore, the category (lib/seo/structured-data.ts). */
              storelibBreadcrumbJsonLd([{ name: "Explore", path: "/explore" }, { name: categoryLabel, path: `/explore/${category}` }]),
            ],
          }),
        }}
      />

      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 pt-4 pb-6 sm:pt-5 sm:pb-8">
        <CategoryPageClient
          initialProducts={productsWithCreators}
          catalogueUnavailable={catalogueUnavailable}
          /* The day the list's creators are mixed for, from the server's clock (lib/explore/feed-mix). */
          mixSeed={mixSeed(Date.now())}
          category={category}
          categoryLabel={categoryLabel}
          initialSubcategory={initialSub}
        />
      </div>
    </div>
  )
}
