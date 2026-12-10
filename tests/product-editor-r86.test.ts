/**
 * ===========================================================================
 *  ROUND 86: WHAT A HUNT THROUGH THE PRODUCT EDITOR FOUND, PINNED
 * ===========================================================================
 *
 * 1. Publish published the row as last saved, unchecked. The Status card's
 *    Publish (and the more menu's) set products.status and nothing else.
 *    Edits on the screen (a price just typed) stayed unsaved while the old
 *    row went live, and none of Save's checks ran: a draft kept on the way
 *    to Settings with no file, photo or category went on sale in one press,
 *    and checkout sells a download with no files. Publish is now the bar's
 *    Save (handleSaveChanges): the form saved, checked, and published.
 *
 * 2. The cover changed on its own. The editor opened every product with its
 *    YouTube video first, wherever the creator had put it. A product saved
 *    with a photo first (the photo is the shop's cover) opened with the
 *    video first, and the next Save, of anything, made the YouTube
 *    thumbnail the cover. Measured with the editor's save before the fix:
 *    3 of 3 photo-first orders came back with the YouTube thumbnail as the
 *    cover after one reopen and save. Also, the editor took five YouTube
 *    videos and saved only the first (video_url is one column): it now
 *    takes one.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { MAX_YOUTUBE_VIDEOS, mediaColumns, mediaOf, type MediaItem } from "@/app/(storelib)/app/products/new/editor-form"
import { duplicateRow } from "@/lib/products/duplicate"
import * as editorForm from "@/app/(storelib)/app/products/new/editor-form"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; failures.push(name); console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 700)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const CATALOGS = ["de", "es", "it", "pl", "fr", "pt-BR"].map((l) => read(`lib/i18n/catalog/${l}.ts`))
const translated = (s: string) => CATALOGS.every((c) => c.includes(`\n ${JSON.stringify(s)}:`))

/** The body of a function in a source file, up to the next one at its own indent. */
function bodyOf(src: string, start: string): string {
  const at = src.indexOf(start)
  if (at < 0) return ""
  const rest = src.slice(at + start.length)
  const end = rest.search(/\n {2}(const|function) \w+/)
  return end < 0 ? rest : rest.slice(0, end)
}

console.log("\n1. Publish saves the form and runs Save's checks")
{
  const editor = read("app/(storelib)/app/products/new/product-editor.tsx")
  const toggle = bodyOf(editor, "const handleTogglePublish = async () => {")
  check("the handler is there", toggle.length > 0)
  const goLive = toggle.indexOf("if (!isPublished)")
  const save = toggle.indexOf("await handleSaveChanges()")
  const statusOnly = toggle.indexOf('.update({ status: newStatus })')
  check("going live goes through handleSaveChanges (the bar's Save, with its checks)", goLive >= 0 && save > goLive && save < goLive + 120, toggle.slice(0, 400))
  check("  and returns before the status-only update, which is left to Unpublish", save >= 0 && statusOnly > save && /await handleSaveChanges\(\)\s*\n\s*return\s*\n/.test(toggle))
  const saveChanges = bodyOf(editor, "const handleSaveChanges = async (): Promise<boolean> => {")
  check("handleSaveChanges checks a file, a photo and a category, and saves with publish", /Upload a file/.test(saveChanges) && /Add a photo or video/.test(saveChanges) && /Pick a category/.test(saveChanges) && /saveProduct\(true\)/.test(saveChanges))
  check("Unpublish says so only when a row changed", /\.select\("id"\)/.test(toggle) && /!changedRows\?\.length/.test(toggle))
  check("  in words every catalog has", translated("That did not change. Try again."))
  check("both buttons still call it", (editor.match(/handleTogglePublish/g) ?? []).length >= 3)
}

console.log("\n2. The media list opens as it was saved: the cover stays the cover")
{
  const Y = "https://www.youtube.com/embed/abcdefghijk"
  const Y_THUMB = "https://img.youtube.com/vi/abcdefghijk/hqdefault.jpg"
  const A: MediaItem = { id: "a", type: "image", url: "https://x/a.jpg" }
  const B: MediaItem = { id: "b", type: "image", url: "https://x/b.jpg", original: "https://x/b-original.jpg" }
  const V: MediaItem = { id: "v", type: "video", url: "https://x/u/products/1-a-37s.mp4" }
  const YT: MediaItem = { id: "y", type: "youtube", url: Y }
  const orders: Record<string, MediaItem[]> = {
    "photo, YouTube": [A, YT],
    "photo, YouTube, photo": [A, YT, B],
    "photo, photo, YouTube": [A, B, YT],
    "YouTube, photo": [YT, A],
    "YouTube alone": [YT],
    "video file, YouTube, photo": [V, YT, A],
    "photo, video file": [A, V],
  }
  for (const [name, items] of Object.entries(orders)) {
    const saved = mediaColumns(items)
    const reopened = mediaOf(saved as never)
    const again = mediaColumns(reopened)
    check(`${name}: saved again unchanged, cover ${saved.thumbnail_url}`, JSON.stringify(again) === JSON.stringify(saved), { saved, reopened: reopened.map((m) => m.type), again })
    check(`  the first item opens first`, reopened[0]?.type === items[0].type, reopened.map((m) => m.type))
  }
  check("a YouTube video first is the cover by its thumbnail", mediaColumns([YT, A]).thumbnail_url === Y_THUMB)
  check("a photo first is the cover, never the YouTube thumbnail", mediaColumns([A, YT]).thumbnail_url === A.url)
  check("a photo after the first is saved as uploaded", JSON.stringify(mediaColumns([A, B]).gallery_urls) === JSON.stringify([A.url, B.original]))
  check("an older row with no cover opens with its video first", mediaOf({ video_url: Y, thumbnail_url: null, gallery_urls: ["https://x/a.jpg"] } as never)[0]?.type === "youtube")

  check("one YouTube video, the one video_url holds", MAX_YOUTUBE_VIDEOS === 1)
  const editor = read("app/(storelib)/app/products/new/product-editor.tsx")
  check("the editor saves its media through mediaColumns", /const media = mediaColumns\(mediaItems\)/.test(editor) && /thumbnail_url: media\.thumbnail_url/.test(editor) && /video_url: media\.video_url/.test(editor))
  check("  and has no limit of its own", !/const MAX_YOUTUBE_VIDEOS = /.test(editor))
  check("  a second video is refused in words every catalog has", editor.includes('tt("A product has one YouTube video. Remove this one to add another.")') && translated("A product has one YouTube video. Remove this one to add another."))
}

console.log("\n3. Duplicate copies what the editor shows, not five columns of it")
{
  const original = {
    id: "p1", creator_id: "c1", type: "digital", title: "Presets", slug: "presets", status: "published", archived: false,
    description: "<p>Forty</p>", price_cents: 500, compare_at_cents: null, pay_what_you_want: true, pwyw_min_price_cents: 500, pwyw_suggested_price_cents: 1500,
    thumbnail_url: "https://x/a.jpg", cover_original_url: "https://x/a-original.jpg", gallery_urls: ["https://x/a.jpg", "https://x/b.jpg"], video_url: "https://youtu.be/abcdefghijk",
    whats_included: ["One"], faqs: [{ question: "Q", answer: "A" }], category: "Photography", seo_title: "Presets", seo_description: "Forty presets",
    call_to_action: "Get it", show_sales_badge: true, refund_policy_enabled: true, refund_policy_type: "14_days", custom_fields: [{ key: "pages", value: "40" }],
    sales_count: 12, search_vector: "x", created_at: "2026-01-01",
  }
  const copy = duplicateRow(original, "Presets (Copy)", "abc")
  check("a pay what you want product is copied as pay what you want, at its minimum and suggestion", copy.pay_what_you_want === true && copy.pwyw_min_price_cents === 500 && copy.pwyw_suggested_price_cents === 1500 && copy.price_cents === 500, copy)
  check("  with every photo, the cover as uploaded and the video", JSON.stringify(copy.gallery_urls) === JSON.stringify(original.gallery_urls) && copy.cover_original_url === original.cover_original_url && copy.video_url === original.video_url)
  check("  what is included, questions, category, search line, button, badge, refund line, custom fields", copy.category === "Photography" && (copy.faqs as unknown[]).length === 1 && (copy.whats_included as unknown[]).length === 1 && copy.seo_description === "Forty presets" && copy.call_to_action === "Get it" && copy.show_sales_badge === true && copy.refund_policy_type === "14_days" && Array.isArray(copy.custom_fields))
  check("  as a draft of its own: its title, its address, no id, no sales", copy.status === "draft" && copy.archived === false && copy.title === "Presets (Copy)" && copy.seo_title === "Presets (Copy)" && copy.slug === "presets-copy-abc" && !("id" in copy) && !("sales_count" in copy) && !("search_vector" in copy) && !("created_at" in copy))
  check("a column the original row does not have is not written (an older database)", !("personalization" in copy) && !("sales_limit" in copy))
  check("a copy of a thing that ships ships", duplicateRow({ ...original, type: "physical", requires_shipping: false }, "T", "s").requires_shipping === true)
  const list = read("app/(storelib)/app/products/products-client.tsx")
  const handler = bodyOf(list, "const handleDuplicate = async (product: Product) => {")
  check("the list reads the whole row and inserts duplicateRow", /readForCopy\(supabase, product\.id\)/.test(handler) && /duplicateRow\(/.test(handler) && /\.select\("\*"\)\.eq\("id", productId\)/.test(read("lib/products/duplicate.ts")), handler.slice(0, 500))
  check("  falling back to the list's row when the read fails", /\?\? \(?product/.test(handler))
}

console.log("\n4. Free is free: a product with a priced option is not published as Free")
{
  /* The shop, the product page and checkout price it by its options (lib/pricing/variant-price), so a buyer paid the option's price while the editor and Products said Free. */
  const priced = (editorForm as Record<string, unknown>).freeWithPricedOptions as ((mode: string, variants: Array<{ price: string; payWhatYouWant?: boolean; pwywMinPrice?: string }>) => boolean) | undefined
  check("the rule is there", typeof priced === "function")
  if (priced) {
    check("Free with an option at $9 is refused", priced("free", [{ price: "0" }, { price: "9" }]) === true)
    check("Free with an option sold as pay what you want is refused", priced("free", [{ price: "0", payWhatYouWant: true, pwywMinPrice: "0" }]) === true)
    check("Free with every option at 0 is fine", priced("free", [{ price: "0" }, { price: "" }]) === false)
    check("Free with no options is fine", priced("free", []) === false)
    check("a fixed price with priced options is fine", priced("fixed", [{ price: "9" }]) === false)
  }
  const editor = read("app/(storelib)/app/products/new/product-editor.tsx")
  const saveChanges = bodyOf(editor, "const handleSaveChanges = async (): Promise<boolean> => {")
  check("Save (and so Publish) refuses it, before anything is saved", /freeWithPricedOptions\(priceMode, variants\)/.test(saveChanges) && saveChanges.indexOf("freeWithPricedOptions") < saveChanges.indexOf("saveProduct(true)"))
  check("  in words every catalog has", translated("Free products need every option at 0"))
}

console.log("\n5. Course changes that did not save say so")
{
  const manage = read("lib/courses/manage.ts")
  const caseOf = (name: string) => {
    const at = manage.indexOf(`case "${name}": {`)
    return at < 0 ? "" : manage.slice(at, manage.indexOf("\n    case ", at + 10))
  }
  const rename = caseOf("rename-module")
  check("rename-module throws when the update fails", /const \{ error \} = await db\.from\("course_modules"\)\.update/.test(rename) && /if \(error\) throw new ManageError/.test(rename), rename)
  const delLesson = caseOf("delete-lesson")
  check("delete-lesson removes the row first and throws when it fails, before its files go", /if \(error\) throw new ManageError/.test(delLesson) && delLesson.indexOf("throw new ManageError") < delLesson.indexOf("removeFiles"), delLesson)
  const delModule = caseOf("delete-module")
  check("delete-module the same", /if \(error\) throw new ManageError/.test(delModule) && delModule.indexOf("throw new ManageError") < delModule.indexOf("removeFiles("), delModule)
  const remove = manage.slice(manage.indexOf('case "remove-captions": {'), manage.indexOf('case "remove-attachment": {'))
  check("remove-video and remove-captions throw when the update fails, before the file goes", /if \(error\) throw new ManageError/.test(remove) && remove.indexOf("throw new ManageError") < remove.indexOf("removeFiles"), remove)
  const att = caseOf("remove-attachment")
  check("remove-attachment the same", /if \(error\) throw new ManageError/.test(att) && att.indexOf("throw new ManageError(\"The file") < att.indexOf("removeFiles"), att)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) {
  console.log("Failures:\n  " + failures.join("\n  "))
  process.exit(1)
}
