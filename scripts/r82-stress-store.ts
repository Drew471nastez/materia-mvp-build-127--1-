/**
 * The store scripts/check-editor-stress-r82.mjs keeps for the editor it drives: a Materia template as
 * scripts/r68-template-compat.ts converts it, or a native Storelib theme's pages built from the section
 * schemas' presets, and the versions the routes hand out (lib/website-builder/draft-version.ts).
 */
import { SECTION_SCHEMAS } from "@/lib/website-builder/section-schemas"
import { pageVersion, settingsVersion, sameJson } from "@/lib/website-builder/draft-version"
import { load } from "./r68-template-compat"

export { load, pageVersion, settingsVersion, sameJson }

const IMAGEY = new Set(["image_picker", "image_gallery"])
function instance(type: string, i: number) {
  const schema = SECTION_SCHEMAS[type]
  const preset = schema.presets?.[0]
  const settings: Record<string, unknown> = { ...(preset?.settings ?? {}) }
  for (const f of schema.fields ?? []) {
    if (IMAGEY.has(f.type) && settings[f.id] === undefined) settings[f.id] = ""
    if (!settings[f.id] && (f.id === "heading" || f.id === "title")) settings[f.id] = `${schema.name} ${i}`
  }
  const blocks = (preset?.blocks ?? []).map((b, j) => ({ id: `${type}-${i}-b${j}`, type: b.type, settings: { ...(b.settings ?? {}) } }))
  return { id: `${type}-${i}`, type, name: schema.name, settings, blocks }
}

/** A native theme's pages: home and an About page, each with the header and the footer. */
export function nativePages(): Record<string, unknown[]> {
  const home = ["header", "hero_centered", "features_grid", "text_rich", "proof_testimonials", "faq_accordion", "cta_simple", "footer"]
  const about = ["header", "text_image", "text_rich", "footer"]
  return { home: home.map(instance), about: about.map((t, i) => instance(t, i + 20)) }
}
