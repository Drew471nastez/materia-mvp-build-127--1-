/**
 * ===========================================================================
 *  ROUND 84: THE PICTURES ON AN AI-BUILT SITE
 * ===========================================================================
 * "Make sure the sites it creates have images that are not AI slop."
 *
 * What was found, each fixed at its cause and pinned here. No real model and
 * no real image provider: the provider is a fake fetch that records the
 * request and answers a small real PNG.
 *
 *   1. Every request to the image model carried a house look the site's
 *      model never asked for: a style sentence, a lens, a light, the palette,
 *      a mood, "not a stock-photo cliche". Now the request is the model's
 *      description, the frame, and the fixed rule (no lettering, no real
 *      person). Nothing else.
 *   2. A made picture's width and height are in its file name, and a page
 *      reads them back, so it reserves the real shape (it was 1600 by 1600
 *      for every picture setting).
 *   3. The store's own pictures (logo, product pictures, covers, uploads)
 *      are listed to the model with ids, and a picture setting takes an id.
 *   4. A template's own picture left on a finished site is caught.
 *   5. One picture in two spots is caught.
 *   6. A made face beside a person's name, and a made picture standing in
 *      for a product, are caught.
 *   7. With no picture service the build still ends complete, draws no empty
 *      frame, and the summary says which pictures were not made and why.
 *   8. A set of pictures can be asked in one call, each placed by the tool
 *      with its alt text.
 *   9. Ask AI in the editor can make a picture for a slot, and that is a
 *      change (lib/website-builder/agent/act.ts diffDraft).
 *
 * Run: NODE_OPTIONS="--conditions=react-server" npx tsx tests/ai-pictures-r84.test.ts
 */
import { IMAGE_RULES, shapeImagePrompt } from "@/lib/storelib-ai/images/prompt"
import { generateImage, regenerateImage, type ImageDeps } from "@/lib/storelib-ai/images/generate"
import type { Fetch } from "@/lib/storelib-ai/images/providers"
import { saveImageToLibrary } from "@/lib/storelib-ai/images/store"
import { aiImagePathOf, isAiImagePath } from "@/lib/storelib-ai/images/paths"
import type { ImageOrigin, ImageOutcome } from "@/lib/storelib-ai/images/types"
import { pictureId, storePictures, storePicturesBrief } from "@/lib/storelib-ai/images/store-pictures"
import { sizeInAddress } from "@/lib/images/size-in-name"
import { typedValue } from "@/lib/storelib-theme/compat/objects"
import { runtimeCapabilities } from "@/lib/ai-builder/capabilities"
import { picturesBrief, storeDataBrief } from "@/lib/ai-builder/agent/prompts"
import { createToolSet } from "@/lib/ai-builder/agent/tools-impl"
import { runAgentSlice } from "@/lib/ai-builder/agent/loop"
import { memoryStore } from "@/lib/ai-builder/agent/memory-store"
import { newCheckpoint } from "@/lib/ai-builder/agent/state"
import { TOOL_SPECS } from "@/lib/ai-builder/agent/tool-specs"
import { imageSlotIssues } from "@/lib/ai-builder/agent/content-check"
import { altIssues, demoPictureIssues, demoPictureState, inventedProofIssues, pictureIssues, pictureUses, repeatedPictureIssues, skippedPicturesNote } from "@/lib/ai-builder/agent/picture-check"
import type { AgentDeps, AgentJobInput, ImageService } from "@/lib/ai-builder/agent/ports"
import type { RuntimeCapabilities } from "@/lib/ai-builder/runtime-contract"
import { DEFAULT_JOB_BUDGET } from "@/lib/ai-builder/types"
import type { ProviderRequest } from "@/lib/sites/agent/types"
import { MAKE_PICTURE_TOOL, NO_PICTURES, makePicture, type PicturePort } from "@/lib/website-builder/agent/make-picture"
import { applyOp, type ThemeState } from "@/lib/website-builder/agent/operations"
import { diffDraft } from "@/lib/website-builder/agent/act"
import { schemasFromSources } from "@/lib/website-builder/storelib-schemas"
import type { SectionInstance } from "@/lib/website-builder/types"
import { CAPS, HERO, scripted, type Step } from "./ai-builder-agent-fixtures"
import { GALLERY } from "./ai-builder-whole-site-fixtures"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}`}`)
  }
}

/* A real 4x3 PNG: the storage gate reads the bytes. */
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGNocFCAIwacHADRZwqBZaYHGAAAAABJRU5ErkJggg=="
const PNG = new Uint8Array(Buffer.from(PNG_B64, "base64"))
const OWNER = "0f0e0d0c-aaaa-bbbb-cccc-000000000001"
const CREATOR = "c0000000-aaaa-bbbb-cccc-000000000002"
const MEDIA = `https://storelib.com/media/store-builder-images/${OWNER}`

/** The provider port, faked: records each request's body and answers the PNG. */
function fakeProvider() {
  const bodies: { prompt?: string; size?: string }[] = []
  const fetch: Fetch = async (_input, init) => {
    bodies.push(typeof init?.body === "string" ? (JSON.parse(init.body) as { prompt?: string; size?: string }) : {})
    return new Response(JSON.stringify({ created: 1, data: [{ b64_json: PNG_B64 }] }), { status: 200, headers: { "content-type": "application/json" } })
  }
  const saved: { alt: string; origin: ImageOrigin }[] = []
  const deps: ImageDeps = {
    env: { OPENAI_API_KEY: "sk-test-not-a-key" },
    fetch,
    ownOpenAIKey: async () => null,
    noteOwnKey: async () => undefined,
    save: async (input) => {
      saved.push({ alt: input.alt, origin: input.origin })
      const path = `${input.ownerUserId}/ai-images/17000000000${saved.length}-abc.sl4x3.png`
      return { ok: true, url: `https://storelib.com/media/store-builder-images/${path}`, width: 4, height: 3, mediaId: `store-builder-images:${path}`, path }
    },
    log: () => undefined,
    timeoutMs: 500,
    retryDelayMs: 0,
  }
  return { deps, bodies, saved }
}

/* The phrases rounds P to 82 added to every request. None may be sent now. */
const CANNED = [/A real photograph/i, /natural colour/i, /believable and unstaged/i, /\blens\b/i, /\b\d{2,3}mm\b/, /Light:/, /side light/i, /window daylight/i, /Art direction/i, /Mood:/, /Colour:/, /colour cast/i, /Composition:/, /quiet area/i, /Avoid:/, /stock-photo cliche/i, /handshakes/i, /fake smiles/i, /editorial magazine/i, /seamless backdrop/i, /signage/i]

const VOICES = GALLERY.replace(/ai_coach_gallery/g, "ai_coach_voices").replace(/"type": ?"photo"/g, '"type": "testimonial"').replace('{ "type": "text", "id": "caption", "label": "Caption", "default": "" }', '{ "type": "text", "id": "caption", "label": "Caption", "default": "" }, { "type": "text", "id": "name", "label": "Name", "default": "" }')

const section = (id: string, type: string, settings: Record<string, unknown> = {}, blocks: { id: string; type: string; settings: Record<string, unknown> }[] = [], extra: Record<string, unknown> = {}) => ({ id, type, settings, blocks, ...extra }) as unknown as SectionInstance

async function main() {
  /* ── 1. the request ───────────────────────────────────────────────── */
  console.log("\n1. what is sent to the image model")
  {
    const DESCRIPTION = "A ceramicist's hands pulling a tall cylinder on the wheel, wet clay, overcast light from a north window, muted greys and one rust glaze jar behind"
    const p = fakeProvider()
    const out = await generateImage(
      { prompt: DESCRIPTION, aspect: "landscape", creatorId: CREATOR, ownerUserId: OWNER, purpose: "hero", style: "editorial", alt: "Hands shaping clay on a wheel", direction: { imagery: "hard side light, sweat and chalk", mood: ["blunt"], palette: ["#c2410c"], mode: "dark", avoid: ["stock smiles"] } },
      p.deps,
    )
    const sent = String(p.bodies[0]?.prompt ?? "")
    check("a picture was made through the fake provider", out.ok === true && p.bodies.length === 1, out)
    check("the request is the description, the frame and the fixed rule, and nothing else", sent === `${DESCRIPTION}. Frame: 3:2 landscape. ${IMAGE_RULES}`, sent)
    check("none of the canned phrases is sent", CANNED.every((re) => !re.test(sent)), CANNED.filter((re) => re.test(sent)).map(String))
    check("a purpose, a style and an old art direction add nothing", !/hero|editorial|sweat and chalk|blunt|#c2410c|stock smiles|dark page/i.test(sent), sent)
    check("the size asked of the provider is technical, for the aspect", p.bodies[0]?.size === "1536x1024", p.bodies[0])
    check("alt text is kept with the picture as given", out.ok === true && out.alt === "Hands shaping clay on a wheel" && p.saved[0].alt === "Hands shaping clay on a wheel")
    check("the media row keeps the description, not a shaped prompt, and no direction", p.saved[0].origin.prompt === DESCRIPTION && p.saved[0].origin.direction === undefined)

    const over = shapeImagePrompt({ prompt: "Fog over a pine ridge at dawn, the lower third in shadow", aspect: "portrait", textOver: true })
    check("words over the picture is said as a fact about the slot", over === `Fog over a pine ridge at dawn, the lower third in shadow. Frame: 2:3 portrait. Words are laid over this picture on the page. ${IMAGE_RULES}`, over)
    check("the fixed rule is the safety floor only: no lettering, no logos, no real person", /No text, letters, numbers, logos, brand marks or watermarks/.test(IMAGE_RULES) && /No recognisable real person/.test(IMAGE_RULES) && !/cliche|smile|light|lens/i.test(IMAGE_RULES))

    const refused = await generateImage({ prompt: "the Nike logo on a shoe", creatorId: CREATOR, ownerUserId: OWNER }, p.deps)
    check("the safety filter still refuses before any provider is called", refused.ok === false && refused.code === "unsafe" && p.bodies.length === 1, refused)

    /* Regenerate: an older picture's stored direction is not sent either. */
    const origin: ImageOrigin = { source: "ai", provider: "openai", prompt: "a candle on oak", aspect: "square", style: "studio", purpose: "product", width: 1024, height: 1024, createdAt: "x", direction: { imagery: "soft window daylight", palette: ["#fafafa"] } }
    await regenerateImage({ creatorId: CREATOR, ownerUserId: OWNER, origin, alt: "A candle", maxUsd: 1 }, p.deps)
    const again = String(p.bodies[1]?.prompt ?? "")
    check("Regenerate sends the stored description and the frame only", again === `a candle on oak. Frame: 1:1 square. ${IMAGE_RULES}` && CANNED.every((re) => !re.test(again)), again)
    check("the tool no longer offers a style, and says the description is sent as written", !("style" in (TOOL_SPECS.generate_image.parameters as { properties: Record<string, unknown> }).properties) && /sent to the image model as you write it/.test(TOOL_SPECS.generate_image.description))
  }

  /* ── 2. sizes ─────────────────────────────────────────────────────── */
  console.log("\n2. width and height recorded in the file name")
  {
    const uploads: { path: string }[] = []
    const admin = {
      storage: { from: (bucket: string) => ({ upload: async (path: string) => (uploads.push({ path }), { error: null }), getPublicUrl: (p: string) => ({ data: { publicUrl: `https://proj.supabase.co/storage/v1/object/public/${bucket}/${p}` } }) }) },
      from: () => ({ upsert: async () => ({ error: null }) }),
    }
    const origin: ImageOrigin = { source: "ai", provider: "openai", prompt: "a candle", aspect: "landscape", width: 1536, height: 1024, createdAt: "x" }
    const s = await saveImageToLibrary(admin, { ownerUserId: OWNER, creatorId: CREATOR, bytes: PNG, alt: "A candle", origin })
    check("the stored name carries the measured size (4x3 from the bytes, not the 1536x1024 asked)", s.ok === true && /\/ai-images\/\d+-[a-z0-9]+\.sl4x3\.png$/.test(uploads[0].path), uploads)
    check("the address reads back as that size", s.ok === true && sizeInAddress(s.url)?.width === 4 && sizeInAddress(s.url)?.height === 3)
    check("Regenerate still accepts the sized name as the owner's AI picture", s.ok === true && aiImagePathOf(s.url) === uploads[0].path && isAiImagePath(OWNER, uploads[0].path))
    const r = { imageUrl: (v: string) => v } as unknown as Parameters<typeof typedValue>[2]
    const sized = typedValue("image_picker", `${MEDIA}/ai-images/1700-abc.sl1536x1024.jpg`, r) as { width: number; height: number } | null
    const plain = typedValue("image_picker", `${MEDIA}/sections/old.jpg`, r) as { width: number; height: number } | null
    check("a page draws the picture setting at its real shape", sized?.width === 1536 && sized?.height === 1024, sized && { w: sized.width, h: sized.height })
    check("a picture stored before this keeps 1600 by 1600", plain?.width === 1600 && plain?.height === 1600)
  }

  /* ── 3. the store's own pictures ──────────────────────────────────── */
  console.log("\n3. the store's own pictures are listed and placeable")
  const BOWL = "https://storelib.com/media/product-images/c1/p1/bowl.sl1280x1600.webp"
  const BOWL_SIDE = "https://storelib.com/media/product-images/c1/p1/bowl-side.sl1280x1600.webp"
  const UPLOAD = `${MEDIA}/files/studio.sl2400x1600.jpg`
  const LOGO = "https://storelib.com/media/avatars/logo.png"
  const caps: RuntimeCapabilities = runtimeCapabilities({
    store: { name: "Kiln & Co", currency: "USD", brandImage: LOGO, tagline: null },
    products: [{ id: "prod_bowl", type: "product", settings: { title: "Ash glaze bowl", price: "$48.00", url: "/products/ash-glaze-bowl", image: BOWL, images: [BOWL, BOWL_SIDE] } }] as never,
    collections: { tableware: { id: "col_1", title: "Tableware", handle: "tableware", description: "", image: BOWL, url: "/collections/tableware", products_count: 1, products: [] } },
    communities: [],
    forms: {},
    pages: [{ key: "home", title: "Home" }],
    menus: null,
    blogPosts: 1,
    reviews: null,
    username: null,
    mainDomain: "storelib.com",
    social: [],
    uploads: [{ url: UPLOAD, alt: "The studio's kiln room with shelves of bisqueware", name: "studio.jpg" }],
    postCovers: [{ title: "Firing day", image: `${MEDIA}/blog/firing.jpg`, alt: "An open kiln" }],
  })
  {
    const pics = caps.pictures ?? []
    const kinds = pics.map((p) => p.kind)
    check("logo, product pictures, a post cover and an upload are listed, each once", kinds.join() === "logo,product,product,post,upload" && new Set(pics.map((p) => p.url)).size === pics.length, pics.map((p) => `${p.kind}:${p.id}`))
    check("a collection cover that is its first product's picture is not listed twice", pics.filter((p) => p.url === BOWL).length === 1)
    check("each has a stable id, its size from the name and what it shows when known", pics[1].id === pictureId(BOWL) && pics[1].width === 1280 && pics[1].shape === "portrait" && pics[1].of === "Ash glaze bowl" && String(pics[4].alt).startsWith("The studio's kiln room") && pics[4].shape === "landscape", pics)
    const brief = storeDataBrief(caps)
    check("the brief shows them to the model with ids, sizes and what they show", brief.includes(`${pictureId(BOWL)} [product picture of "Ash glaze bowl"; 1280x1600 portrait]`) && brief.includes(`${pictureId(UPLOAD)} [uploaded by the creator; 2400x1600 landscape] shows: The studio's kiln room`) && brief.includes("size not recorded"), brief.split("\n").filter((l) => /pic_/.test(l)))
    check("a store with none is told so plainly", /NO PICTURES OF ITS OWN YET/.test(storePicturesBrief([])) && storePictures({}).length === 0)
    check("the brief says the store's pictures come first, with or without a picture service", /store's own pictures come first/.test(picturesBrief(null)) && /store's own pictures come first/.test(picturesBrief({ generate: "openai", stock: false, maxImages: 16 })))
  }

  const T0 = Date.UTC(2026, 11, 6, 12)
  const job = (over: Partial<AgentJobInput> = {}): AgentJobInput => ({ jobId: "job-r84", creatorId: CREATOR, installId: "install-1", prompt: "A website for my pottery studio.", mode: "blank", options: { generation: "blank" }, budget: { ...DEFAULT_JOB_BUDGET }, startedAt: T0, spentUsd: 0, lastEventSeq: 0, ...over })
  const fakeImages = (opts: { fail?: string } = {}) => {
    const calls: { prompt: string; aspect?: string; alt?: string; textOver?: boolean; direction?: unknown; style?: string }[] = []
    const service: ImageService = {
      available: async () => ({ generate: "openai", stock: false }),
      ceiling: () => 0.07,
      generate: async (input) => {
        calls.push({ prompt: input.prompt, aspect: input.aspect, alt: input.alt, textOver: input.textOver, direction: input.direction, style: input.style })
        const n = calls.length
        await new Promise((r) => setTimeout(r, 5 * (4 - Math.min(3, calls.length))))
        if (opts.fail) return { ok: false, code: "failed", reason: opts.fail, usd: 0 } as ImageOutcome
        return { ok: true, url: `${MEDIA}/ai-images/17000000000${n}-abc.sl1536x1024.jpg`, width: 1536, height: 1024, alt: input.alt ?? "", mediaId: `m${n}`, source: "ai", provider: "openai", usd: 0.05 }
      },
      find: async () => ({ ok: false, code: "no_provider", reason: "No stock photo service is set up here.", usd: 0 }),
    }
    return { service, calls }
  }
  const FILES = { "sections/ai_coach_hero.storelib": HERO, "sections/ai_coach_gallery.storelib": GALLERY, "sections/ai_coach_voices.storelib": VOICES }
  const HOME = () => [
    section("hero-1", "ai_coach_hero", { heading: "Pots made to be used" }),
    section("gal-1", "ai_coach_gallery", { heading: "From the studio" }, [
      { id: "g1", type: "photo", settings: { caption: "Trimming" } },
      { id: "g2", type: "photo", settings: { caption: "Glazing" } },
      { id: "g3", type: "photo", settings: { caption: "Firing" } },
    ]),
  ]
  const tools = (deps: Partial<AgentDeps>, c: RuntimeCapabilities = caps) => {
    const store = memoryStore({ files: FILES, pages: { home: HOME() } })
    const cp = newCheckpoint()
    const set = createToolSet({ job: job({ edit: true }), deps: { store, models: {} as never, capabilities: async () => c, ...deps } as AgentDeps, cp, emit: () => undefined, onFinish: async () => ({ ok: true }), setPhase: () => undefined })
    return { set, store, cp }
  }
  const homeOf = (store: ReturnType<typeof memoryStore>) => store.project.pages.home as unknown as SectionInstance[]

  {
    const t = tools({})
    const placed = await t.set.set_section_settings({ page: "home", sectionId: "hero-1", settings: { photo: pictureId(UPLOAD) } })
    const hero = homeOf(t.store).find((s) => s.id === "hero-1")
    check("a picture setting set to a store picture's id gets that picture", placed.ok === true && hero?.settings?.photo === UPLOAD, { placed, photo: hero?.settings?.photo })
    check("and its alt setting is filled from the picture's own alt text", String(hero?.settings?.photo_alt ?? "").startsWith("The studio's kiln room"), hero?.settings)
    const unknown = await t.set.set_section_settings({ page: "home", sectionId: "hero-1", settings: { photo: "pic_zzzzzzz" } })
    check("an id the store does not have is refused, never drawn as a broken picture", unknown.ok === false && (unknown.issues ?? []).some((i) => i.code === "image.unknown_id"), unknown)
    const prose = await t.set.set_section_settings({ page: "home", sectionId: "hero-1", settings: { photo: "a nice photo of the studio" } })
    check("words in a picture setting are refused", prose.ok === false && (prose.issues ?? []).some((i) => i.code === "image.address"), prose)
    const listed = (await t.set.list_capabilities({})) as RuntimeCapabilities
    const page = (await t.set.list_pages({ page: "home" } as never)) as unknown as { pages: { sections: { id: string; pictures?: { setting: string; id: string; shows?: string; size?: string }[] }[] }[] }
    const heroPics = page.pages[0].sections.find((x) => x.id === "hero-1")?.pictures
    check("list_pages says which picture is in a slot, by id, with what it shows and its size", heroPics?.length === 1 && heroPics[0].setting === "photo" && heroPics[0].id === pictureId(UPLOAD) && heroPics[0].size === "2400x1600" && String(heroPics[0].shows).startsWith("The studio's kiln room"), heroPics)
    check("list_capabilities lists the pictures with their ids", (listed.pictures ?? []).some((p) => p.id === pictureId(BOWL)) && /pictures/.test(TOOL_SPECS.list_capabilities.description))
  }

  /* ── 4. a template's own pictures ─────────────────────────────────── */
  console.log("\n4. a template's demo picture left on a finished site")
  {
    const arrived = [
      { key: "home", sections: [section("h1", "hero-image1", { image: "shopify://shop_images/rail-portrait.webp", heading: "Rail" }), section("s1", "image-with-text", { image: "shopify://shop_images/rail-story.webp" }, [{ id: "b1", type: "column", settings: { image: "https://cdn.example.com/demo/rail-cat.webp" } }])] },
      { key: "product", sections: [section("p1", "main-product", { banner_image: "shopify://shop_images/rail-banner.webp" })] },
    ]
    const state = demoPictureState("Rail", arrived, {})
    check("the pictures a template arrives with are recorded (hashed, no addresses kept)", state.samples.length === 4 && state.samples.every((h) => !/rail|shopify/.test(h)), state)
    const untouched = demoPictureIssues(state, arrived, {})
    check("left as they came: an error on the site's own pages, naming each spot", untouched.some((i) => i.severity === "error" && i.code === "template.demo_picture" && /home › hero-image1 \[h1\] › image/.test(i.message) && /item b1/.test(i.message) && /3 pictures/.test(i.message)), untouched)
    check("on a platform template it is a warning", untouched.some((i) => i.severity === "warning" && i.code === "template.demo_picture_template" && /main-product/.test(i.message)))
    const fixed = [
      { key: "home", sections: [section("h1", "hero-image1", { image: BOWL, heading: "Kiln & Co" }), section("s1", "image-with-text", { image: "" }, [{ id: "b1", type: "column", settings: { image: UPLOAD } }])] },
      { key: "product", sections: [section("p1", "main-product", { banner_image: "" })] },
    ]
    check("replaced by the store's own or cleared: nothing to say", demoPictureIssues(state, fixed, {}).length === 0, demoPictureIssues(state, fixed, {}))
    const hidden = [{ key: "home", sections: [section("h1", "hero-image1", { image: "shopify://shop_images/rail-portrait.webp" }, [], { hidden: true })] }]
    check("a hidden section's picture is not a visitor's problem", demoPictureIssues(state, hidden, {}).length === 0)
    const kept = demoPictureState("Rail", [{ key: "home", sections: [section("h1", "hero-image1", { image: BOWL })] }], {}, new Set([BOWL]))
    check("a picture that is the store's own is never counted as the template's", kept.samples.length === 0)
    check("a job that started from no template has nothing to check", demoPictureIssues(undefined, arrived, {}).length === 0)
  }

  /* ── 5. one picture, two spots ────────────────────────────────────── */
  console.log("\n5. the same picture repeated across slots")
  {
    const A = `${MEDIA}/ai-images/1-a.sl1536x1024.jpg`
    const pages = [
      { key: "home", sections: [section("hero-1", "ai_coach_hero", { photo: A, photo_alt: "A" }), section("gal-1", "ai_coach_gallery", {}, [{ id: "g1", type: "photo", settings: { photo: `${A}?v=2`, alt: "A" } }, { id: "g2", type: "photo", settings: { photo: UPLOAD, alt: "U" } }])] },
      { key: "about", sections: [section("hero-2", "ai_coach_hero", { photo: UPLOAD, photo_alt: "U" })] },
    ]
    const issues = repeatedPictureIssues(pages, FILES)
    check("each repeated picture is an error naming every spot", issues.length === 2 && issues.every((i) => i.severity === "error" && i.code === "image.repeated") && /hero-1/.test(issues[0].message) && /item g1/.test(issues[0].message) && /about › ai_coach_hero \[hero-2\]/.test(issues[1].message), issues)
    const distinct = [{ key: "home", sections: [section("hero-1", "ai_coach_hero", { photo: A }), section("gal-1", "ai_coach_gallery", {}, [{ id: "g1", type: "photo", settings: { photo: UPLOAD } }])] }]
    check("different pictures: nothing", repeatedPictureIssues(distinct, FILES).length === 0)
    const logos = [{ key: "home", sections: [section("hd", "header", { logo: LOGO }, [], { group: "header" }), section("ft", "footer", { logo: LOGO }, [], { group: "footer" }), section("x", "brand-row", { logo_image: LOGO })] }]
    check("a logo in the header, the footer and a section is not a repeat", repeatedPictureIssues(logos, {}).length === 0, repeatedPictureIssues(logos, {}))
    check("on an edit it is a warning: the repeat may have been there before", pictureIssues({ pages, sources: FILES, scoped: true }).filter((i) => i.code === "image.repeated").every((i) => i.severity === "warning"))
  }

  /* ── 6. invented proof ────────────────────────────────────────────── */
  console.log("\n6. made pictures presented as something they are not")
  {
    const FACE = `${MEDIA}/ai-images/9-face.sl1024x1024.jpg`
    const voices = (photo: string, name: string) => [{ key: "home", sections: [section("v1", "ai_coach_voices", { heading: "What customers say" }, [{ id: "t1", type: "testimonial", settings: { photo, alt: "A woman smiling", caption: "Best mugs I own", name } }])] }]
    const invented = inventedProofIssues(voices(FACE, "Maria Jensen"), FILES)
    check("a made face beside a person's name is an error that names the person", invented.length === 1 && invented[0].severity === "error" && invented[0].code === "truth.invented_person" && /Maria Jensen/.test(invented[0].message), invented)
    check("the creator's own photograph beside the name is fine", inventedProofIssues(voices(UPLOAD, "Maria Jensen"), FILES).length === 0)
    check("a made picture with no name beside it is fine", inventedProofIssues(voices(FACE, ""), FILES).length === 0)
    const card = [{ key: "home", sections: [section("c1", "product-cards", {}, [{ id: "p1", type: "card", settings: { image: FACE, title: "Ash glaze bowl", price: "$48" } }])] }]
    const standIn = inventedProofIssues(card, {})
    check("a made picture beside a typed price is a product stand-in", standIn.length === 1 && standIn[0].code === "truth.product_stand_in" && /product binding/.test(standIn[0].message), standIn)
    check("a product's real picture beside a price is fine", inventedProofIssues([{ key: "home", sections: [section("c1", "product-cards", {}, [{ id: "p1", type: "card", settings: { image: BOWL, title: "Ash glaze bowl", price: "$48" } }])] }], {}).length === 0)
    const boundCard = [{ key: "home", sections: [section("hero-1", "ai_coach_hero", { photo: FACE, cta_url: "/" })] }]
    check("a made picture alone in a hero is nobody's business", inventedProofIssues(boundCard, FILES).length === 0)
    check("the tools say so too", /never a made face beside a person's name/.test(TOOL_SPECS.generate_image.description) && /never of this store's products, team or customers/.test(TOOL_SPECS.find_photo.description))
  }

  /* ── 7. no picture service ────────────────────────────────────────── */
  console.log("\n7. no provider: the build still ends well")
  {
    const steps: Step[] = [
      { calls: [["generate_image", { prompt: "A potter at the wheel", purpose: "hero", alt: "A potter at the wheel", place: { page: "home", sectionId: "hero-1", setting: "photo" } }]] },
      { calls: [["set_section_settings", { page: "home", sectionId: "hero-1", settings: { heading: "Pots made to be used, fired in Leeds" } }]] },
      { calls: [["finish", { summary: "The home page heading is rewritten." }]] },
    ]
    let i = 0
    const requests: ProviderRequest[] = []
    const role = {
      id: "fake",
      async complete(req: ProviderRequest) {
        requests.push(req)
        return scripted([steps[i++] ?? { calls: [["finish", { summary: "Done." }]] }]).complete(req)
      },
    }
    const clock = { t: T0 }
    const store = memoryStore({ files: { "sections/ai_coach_hero.storelib": HERO }, pages: { home: [section("hero-1", "ai_coach_hero", { heading: "Pots made to be used", cta_url: "/" })] } })
    const deps: AgentDeps = { store, models: { plan: { provider: role, model: "m" }, loop: { provider: role, model: "m" }, small: { provider: role, model: "m" }, ownKey: false }, capabilities: async () => CAPS, now: () => (clock.t += 1_000) }
    const r = await runAgentSlice(job({ edit: true, prompt: "Rewrite the heading and add a hero photo." }), null, deps, { deadline: T0 + 600_000, maxIterations: 6 })
    const brief = String(r.checkpoint.turns[0]?.text ?? "")
    check("the brief says there is no picture service and that a spot must draw well with none", /no picture service is available in this job/.test(brief) && /no empty frame, no grey box/.test(brief) && /say which pictures the site is missing/.test(brief))
    check("the job ends complete, not failed or partial", r.status === "complete", { status: r.status, summary: r.summary })
    check("the summary says which picture was not made and why", /One picture was not made: hero \(no picture service is set up\)/.test(String(r.summary)), r.summary)
    check("what was skipped is kept on the job", r.checkpoint.images?.skipped?.[0]?.what === "hero" && r.checkpoint.images?.made === 0, r.checkpoint.images)
    const hero = homeOf(store).find((s) => s.id === "hero-1")
    check("the slot holds nothing: no address was invented for it", !hero?.settings?.photo && hero?.settings?.heading === "Pots made to be used, fired in Leeds", hero?.settings)
    const { renderCheckPage } = await import("@/lib/ai-builder/agent/render-check")
    const drawn = await renderCheckPage({ page: "home", sections: homeOf(store), settings: {}, sources: { "sections/ai_coach_hero.storelib": HERO }, routes: new Set(["/"]), capabilities: CAPS } as never)
    check("drawn, the page has no empty frame and no picture tag for the empty slot", !(drawn.issues ?? []).some((x) => x.code === "render.empty_media") && !/<img\b/.test(String((drawn as { html?: string }).html ?? "")), drawn.issues)
    const slots = imageSlotIssues({ pages: [{ key: "home", sections: homeOf(store) }], sources: { "sections/ai_coach_hero.storelib": HERO }, picturesAvailable: false })
    check("the empty slot is a warning to the model, never a blocker", slots.length === 1 && slots[0].severity === "warning" && slots[0].code === "image.text_forward", slots)
    check("several skipped pictures are grouped by why", /3 pictures were not made: hero, gallery \(no picture service is set up\); team \(the site's limit of 16 pictures was reached\)/.test(skippedPicturesNote({ skipped: [{ what: "hero", why: "no picture service is set up" }, { what: "gallery", why: "no picture service is set up" }, { what: "team", why: "the site's limit of 16 pictures was reached" }] })) && skippedPicturesNote({ skipped: [] }) === "" && skippedPicturesNote(undefined) === "")

    const f = fakeImages({ fail: "No picture: OpenAI did not make it. Design this spot without a picture." })
    const t = tools({ images: f.service })
    const out = (await t.set.generate_image({ prompt: "A kiln", purpose: "about" })) as { ok: boolean; reason?: string }
    check("a provider that fails is recorded the same way, in plain words", out.ok === false && t.cp.images?.skipped?.[0]?.what === "about" && /OpenAI did not make it/.test(t.cp.images?.skipped?.[0]?.why ?? "") && !/Design this spot/.test(t.cp.images?.skipped?.[0]?.why ?? ""), t.cp.images)
  }

  /* ── 8. a set in one call, placed with alt text ───────────────────── */
  console.log("\n8. a consistent set in one call")
  {
    const f = fakeImages()
    const t = tools({ images: f.service })
    const SHARED = "Black and white photograph, overcast window light, a potter's studio, shallow focus"
    const out = (await t.set.generate_image({
      shared: SHARED,
      set: [
        { prompt: "Hands trimming the foot of a bowl", alt: "Hands trimming a bowl", purpose: "gallery", place: { page: "home", sectionId: "gal-1", setting: "photo", blockId: "g1" } },
        { prompt: "A brush loading glaze", alt: "A brush loading glaze", purpose: "gallery", place: { page: "home", sectionId: "gal-1", setting: "photo", blockId: "g2" } },
        { prompt: "Shelves of bisqueware beside the kiln", decorative: true, purpose: "gallery", place: { page: "home", sectionId: "gal-1", setting: "photo", blockId: "g3" } },
      ],
    })) as { ok: boolean; pictures: { ok: boolean; id?: string; url?: string; alt?: string; placed?: string; width?: number }[] }
    check("three pictures made from one call, answered in order", out.ok === true && out.pictures.length === 3 && out.pictures.every((p) => p.ok && /^pic_/.test(String(p.id))) && f.calls.length === 3, out)
    check("each request is the shared words then its own, in the model's words, and nothing else", f.calls.some((c) => c.prompt === `${SHARED}. Hands trimming the foot of a bowl`) && f.calls.every((c) => c.prompt.startsWith(SHARED) && c.direction === undefined && c.style === undefined), f.calls)
    const blocks = homeOf(t.store).find((s) => s.id === "gal-1")?.blocks ?? []
    check("every picture went into its own slot: none lost to pictures finishing side by side", blocks.length === 3 && blocks.every((b) => /\/ai-images\//.test(String(b.settings?.photo))) && new Set(blocks.map((b) => b.settings?.photo)).size === 3, blocks.map((b) => b.settings))
    check("alt text is written beside each, in the words given; a decorative picture's is empty", blocks[0].settings?.alt === "Hands trimming a bowl" && blocks[1].settings?.alt === "A brush loading glaze" && blocks[2].settings?.alt === "" && out.pictures[2].alt === "", blocks.map((b) => b.settings?.alt))
    const listed = (await t.set.list_capabilities({})) as RuntimeCapabilities & { made_in_this_job?: { id: string; shows: string; asked: string; placed?: string }[] }
    check("what was made is listed for the next ask: what each shows and where it went", listed.made_in_this_job?.length === 3 && listed.made_in_this_job.every((m) => /home › gal-1 item g\d › photo/.test(String(m.placed)) && m.asked.startsWith("Black and white")), listed.made_in_this_job)
    const reuse = await t.set.set_section_settings({ page: "home", sectionId: "hero-1", settings: { photo: String(out.pictures[0].id) } })
    const pages = [{ key: "home", sections: homeOf(t.store) }]
    check("a made picture is placeable by id too, and using it twice is then caught", reuse.ok === true && repeatedPictureIssues(pages, FILES).length === 1)
    check("a picture with an alt setting left empty is a warning", altIssues([{ key: "home", sections: [section("hero-1", "ai_coach_hero", { photo: UPLOAD, photo_alt: "" })] }], FILES).some((i) => i.code === "image.alt_missing" && i.severity === "warning") && altIssues([{ key: "home", sections: [section("hero-1", "ai_coach_hero", { photo: UPLOAD, photo_alt: "The kiln room" })] }], FILES).length === 0)
    check("the alt is asked for in the site's language", /in the site's language/.test(JSON.stringify(TOOL_SPECS.generate_image.parameters)))
    const wrong = (await t.set.generate_image({ prompt: "A kiln", alt: "A kiln", place: { page: "home", sectionId: "hero-1", setting: "heading" } })) as { ok: boolean; url?: string; not_placed?: string }
    {
      let live = 0
      let peak = 0
      const slow: ImageService = { ...f.service, generate: async (input) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 15)); live--; return f.service.generate(input) } }
      const many = tools({ images: slow })
      const seven = (await many.set.generate_image({ set: Array.from({ length: 7 }, (_, n) => ({ prompt: `Tile ${n + 1}`, alt: `Tile ${n + 1}` })) })) as { pictures: { alt?: string }[] }
      check("a set is made three at a time and answered in the order asked", peak === 3 && seven.pictures.map((x) => x.alt).join() === "Tile 1,Tile 2,Tile 3,Tile 4,Tile 5,Tile 6,Tile 7", { peak, alts: seven.pictures.map((x) => x.alt) })
    }
    check("a place that is not a picture setting: the picture is made and the answer says it was not placed", wrong.ok === true && !!wrong.url && /no picture setting "heading".*photo/.test(String(wrong.not_placed)), wrong)
    check("every use is found through the section's own schema", pictureUses(pages, FILES).length === 4)
  }

  /* ── 9. the editor ────────────────────────────────────────────────── */
  console.log("\n9. Ask AI changes a picture, and that is a change")
  {
    const schemas = schemasFromSources(FILES) as never
    const OLD = `${MEDIA}/ai-images/1700000000001-old.sl1536x1024.jpg`
    const NEW = `${MEDIA}/ai-images/1700000000002-new.sl1536x1024.jpg`
    const before: ThemeState = { sections: [section("hero-1", "ai_coach_hero", { heading: "Pots", photo: OLD, photo_alt: "A potter at the wheel" }), section("gal-1", "ai_coach_gallery", {}, [{ id: "g1", type: "photo", settings: { photo: UPLOAD, alt: "Kiln room" } }])], settings: {} }
    const asked: { prompt: string; aspect: string; alt?: string; textOver?: boolean }[] = []
    const port: PicturePort = {
      make: async (input) => (asked.push(input), { ok: true, url: NEW, alt: input.alt ?? "", width: 1536, height: 1024 }),
      describe: async (url) => (url === OLD ? { prompt: "A potter at the wheel, cool overcast light", aspect: "landscape", alt: "A potter at the wheel" } : null),
    }
    const args = (over: Record<string, unknown>) => JSON.stringify({ sectionId: "hero-1", blockId: "", setting: "photo", prompt: "", alt: "", aspect: "landscape", textOver: false, ...over })
    const read = await makePicture(args({}), before, schemas, port)
    check("asked to change a picture, it first reads what the current one was made from", !read.op && !read.failed && /A potter at the wheel, cool overcast light/.test(read.output) && asked.length === 0, read)
    const made = await makePicture(args({ prompt: "A potter at the wheel, warm late afternoon sun through the window", alt: "A potter at the wheel in warm light", textOver: true }), before, schemas, port)
    check("the description is passed on as written, with the slot's facts", asked.length === 1 && asked[0].prompt === "A potter at the wheel, warm late afternoon sun through the window" && asked[0].aspect === "landscape" && asked[0].textOver === true, asked)
    check("it answers the operation for exactly that slot: the new file and its alt text", made.op?.kind === "update_section" && (made.op as { id: string }).id === "hero-1" && (made.op as { settings: Record<string, unknown> }).settings.photo === NEW && (made.op as { settings: Record<string, unknown> }).settings.photo_alt === "A potter at the wheel in warm light", made)
    const after = applyOp(before, made.op!, schemas)
    const diff = diffDraft({ before, after, name: (s) => s.type })
    check("the canvas state holds the new file and the old one is gone from the slot", after.sections[0].settings?.photo === NEW && after.sections[1].blocks?.[0].settings?.photo === UPLOAD)
    check("it counts as a change: the difference names the section and the picture setting", diff.any === true && diff.changed.length === 1 && diff.changed[0].id === "hero-1" && diff.changed[0].settings.includes("photo"), diff)
    const item = await makePicture(args({ sectionId: "gal-1", blockId: "g1", prompt: "The kiln room at night, one lamp", alt: "The kiln room at night" }), before, schemas, port)
    const afterItem = applyOp(before, item.op!, schemas)
    check("an item's picture is reached by its block id", item.op?.kind === "update_block" && afterItem.sections[1].blocks?.[0].settings?.photo === NEW && afterItem.sections[1].blocks?.[0].settings?.alt === "The kiln room at night" && diffDraft({ before, after: afterItem, name: (s) => s.type }).changed[0]?.blocksChanged === 1, item)
    const own = await makePicture(args({ sectionId: "gal-1", blockId: "g1" }), before, schemas, port)
    check("a creator's own upload: it says nothing is known about what it shows", /creator's own upload/.test(own.output) && !own.op)
    const notPicture = await makePicture(args({ setting: "heading", prompt: "x y z" }), before, schemas, port)
    check("a setting that is not a picture is refused with the real ones", notPicture.failed === true && /photo/.test(notPicture.output) && !notPicture.op, notPicture)
    const locked = await makePicture(args({ prompt: "x y z" }), before, schemas, port, "gal-1")
    check("a locked edit keeps to its section", locked.failed === true && !locked.op)
    const refusedPort: PicturePort = { make: async () => ({ ok: false, reason: "That picture was refused: It names a brand or a logo." }) }
    const refused = await makePicture(args({ prompt: "a shoe" }), before, schemas, refusedPort)
    check("a refusal changes nothing and tells the model to say so", refused.failed === true && !refused.op && /Nothing was changed/.test(refused.output) && diffDraft({ before, after: before, name: (s) => s.type }).any === false, refused)
    const none = await makePicture(args({ prompt: "a kiln" }), before, schemas, undefined)
    check("where pictures cannot be made the tool says so plainly", none.output === NO_PICTURES && none.failed === true && /upload/.test(NO_PICTURES))
    check("the tool's schema is closed and says what is sent", (MAKE_PICTURE_TOOL.parameters as { additionalProperties: boolean }).additionalProperties === false && /sent to the image model as you write it/.test(MAKE_PICTURE_TOOL.description))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    for (const f of failures) console.log(`  - ${f}`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
