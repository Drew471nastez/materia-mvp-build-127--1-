/**
 * ===========================================================================
 *  A WEBSITE STANDING ON A STORELIB TEMPLATE: WHAT ITS THEME OFFERS
 * ===========================================================================
 * Storelib's templates are built on the Materia theme: its sections are the
 * install's own files (sections/<type>.storelib), its look is the theme's own
 * settings (settings.shopify: fonts, colour schemes, buttons, spacing).
 *
 * Changed on purpose (round 83). This file used to tell the agent to build
 * "like the templates": the closest template as the pattern for the plan, a
 * rule that every planned section cite its Materia model, and rules for how a
 * site should be composed. The owner asked for the model's own judgement and
 * no references, so that is gone. What the agent gets now is a fact sheet:
 *
 *   themeBrief   the sections this install really has, by what they do, and
 *                the theme settings that carry the look, with their current
 *                values. Nothing about which to choose.
 *   offeredOn    which of the install's sections this website is offered
 *                (round 71: the universal ones, its template's own, and what
 *                it already placed).
 */
import { MATERIA_INSTALL_MIN, materiaInstallTypes } from "@/lib/storelib-ai/materia/install"
import { inferSiteTemplate, placedSectionTypes, scopeSectionTypes } from "@/lib/storelib-theme/compat/template-sections"
import { catalogueOverview, materiaTemplate } from "@/lib/storelib-ai/materia"
import type { StoredFile, StoredPage } from "./ports"

export { isMateriaInstall, materiaInstallTypes } from "@/lib/storelib-ai/materia/install"

/**
 * Round 71: the install's Materia sections this website is offered: the universal ones, its template's own (the
 * template the job names, else the one its pages point to) and whatever it already placed; never a retired one.
 */
export function offeredOn(own: readonly string[], pages: readonly StoredPage[], template?: string | null): Set<string> {
  const named = template ? materiaTemplate(template)?.template : undefined
  const scope = { template: named ?? inferSiteTemplate(pages), placed: placedSectionTypes(pages) }
  return new Set(scopeSectionTypes(own, scope))
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

/** The theme's own settings (settings.shopify), or null on a site that has none. */
export function themeValues(settings: Record<string, unknown>): Record<string, unknown> | null {
  return isObj(settings.shopify) ? settings.shopify : null
}

/*
  Round 84: THE THEME'S OWN SETTINGS, AS ITS SCHEMA DECLARES THEM. A template site keeps the theme's
  settings_schema.json among its files (shopify/config/settings_schema.json). Round 83 let set_tokens "theme" change
  a setting but knew only its current value, so a choice outside the ones offered ("search_type": "modal", when the
  theme takes popup, drawer, centered, input_bar or none) was saved and ignored by the theme. Read from the file, a
  setting says its type, its choices and its range, and the brief can say how the cart, search, quick view and
  wishlist are set on THIS theme, by its real ids.
*/
export interface ThemeSettingInfo {
  id: string
  type: string
  label?: string
  /** The group it sits in, as the theme names it (Search, Cart Drawer, Wishlist...). */
  group: string
  options?: string[]
  min?: number
  max?: number
}

export const THEME_SETTINGS_SCHEMA_PATH = "shopify/config/settings_schema.json"

const schemaHeld = new Map<string, Map<string, ThemeSettingInfo>>()

/** The theme's settings by id, from its own schema file. Null when the site has none (not a template site, or the file is not there). */
export function themeSettingsSchema(sources: Record<string, string> | readonly StoredFile[]): Map<string, ThemeSettingInfo> | null {
  const text = Array.isArray(sources) ? (sources as readonly StoredFile[]).find((f) => f.path === THEME_SETTINGS_SCHEMA_PATH)?.text : (sources as Record<string, string>)[THEME_SETTINGS_SCHEMA_PATH]
  if (!text) return null
  const held = schemaHeld.get(text)
  if (held) return held
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    try {
      parsed = JSON.parse(text.replace(/\/\*[\s\S]*?\*\//g, ""))
    } catch {
      return null
    }
  }
  if (!Array.isArray(parsed)) return null
  const out = new Map<string, ThemeSettingInfo>()
  const word = (v: unknown) => (typeof v === "string" ? v : isObj(v) && typeof v.en === "string" ? v.en : "")
  for (const g of parsed as { name?: unknown; settings?: unknown }[]) {
    const group = word(g?.name).replace(/^t:.*$/, "") || "Settings"
    for (const f of Array.isArray(g?.settings) ? (g.settings as Record<string, unknown>[]) : []) {
      if (!f || typeof f.id !== "string" || typeof f.type !== "string") continue
      const options = Array.isArray(f.options) ? (f.options as { value?: unknown }[]).map((o) => (o && (typeof o.value === "string" || typeof o.value === "number") ? String(o.value) : "")).filter(Boolean) : []
      out.set(f.id, { id: f.id, type: f.type, group, ...(word(f.label) && !/^t:/.test(word(f.label)) ? { label: word(f.label).slice(0, 60) } : {}), ...(options.length ? { options } : {}), ...(typeof f.min === "number" ? { min: f.min } : {}), ...(typeof f.max === "number" ? { max: f.max } : {}) })
    }
  }
  if (schemaHeld.size > 40) schemaHeld.clear()
  schemaHeld.set(text, out)
  return out
}

/** Theme settings that decide how the site WORKS (not how it looks): the cart, search, quick view, wishlist, the logo and favicon, the switches. */
const FUNCTION_KEY = /^(?:search_type|search_result|enable_search_suggestion|search_show_trending|action_after_add_cart|cart_drawer_buttons|show_add_cart|show_wishlist|wishlist_mode|wishlist_provider|card_show_quickview|qv_show_wishlist|use_favicon|favicon|logo|mobile_logo|desktop_logo_width|enable_color_swatches|show_currency_code)$|predictive|quick_?view|sticky_header|enable_(?:cart|search|wishlist|quick)/i

/** How this theme's cart, search, quick view, wishlist and identity are set now, each with what it can be set to. Facts from the theme's own schema and values. */
export function themeFunctionLines(values: Record<string, unknown> | null, schema: Map<string, ThemeSettingInfo> | null): string[] {
  if (!values) return []
  const out: string[] = []
  for (const [k, v] of Object.entries(values)) {
    if (out.length >= 28 || !FUNCTION_KEY.test(k)) continue
    if (!(v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") || String(v ?? "").length > 120) continue
    const info = schema?.get(k)
    const kind = info?.options?.length ? ` (one of ${info.options.join("|")})` : info?.type === "image_picker" ? " (a picture address)" : typeof v === "boolean" ? " (true|false)" : ""
    out.push(`${k}=${v === null || v === "" ? '""' : typeof v === "string" ? JSON.stringify(v) : v}${kind}${info?.group ? ` [${info.group}]` : ""}`)
  }
  return out
}

/** Theme settings that carry the look, shown in the brief with their current values. The rest are in list_pages with theme: true. */
const LOOK_KEY = /font|^btn_|button|radius|rounded|page_width|spacing|grid_gap|animation|typography|heading|body_/i

/**
 * What the theme offers this website, as facts: the sections it can place and the theme settings it can change.
 * Empty when the install is not a template site.
 */
export function themeBrief(input: { files: readonly StoredFile[]; pages: readonly StoredPage[]; settings: Record<string, unknown>; template?: string | null }): { text: string; install: boolean; name: string | null } {
  const own = materiaInstallTypes(input.files)
  const install = own.length >= MATERIA_INSTALL_MIN
  if (!install) return { text: "", install, name: null }
  const name = (input.template ? materiaTemplate(input.template)?.name : undefined) ?? null
  /* The catalogue's own "x12" marks how many of Storelib's templates use a section: a popularity hint, left out. */
  const sections = catalogueOverview({ only: offeredOn(own, input.pages, input.template), budget: 3_200 }).replace(/ x\d+\b/g, "")
  const values = themeValues(input.settings)
  const look = values
    ? Object.entries(values)
        .filter(([k, v]) => LOOK_KEY.test(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean") && String(v).length <= 60)
        .slice(0, 48)
        .map(([k, v]) => `${k}=${typeof v === "string" ? JSON.stringify(v) : v}`)
    : []
  const schemes = values && isObj(values.color_schemes)
    ? Object.entries(values.color_schemes)
        .slice(0, 10)
        .map(([id, s]) => {
          const c = isObj(s) && isObj(s.settings) ? s.settings : {}
          const pick = ["background", "text_color", "heading_color", "primary_color", "btn_primary_background", "btn_primary_color"].filter((k) => typeof c[k] === "string" && c[k]).map((k) => `${k} ${String(c[k])}`)
          return `- ${id}: ${pick.join(", ")}`
        })
    : []
  const wiring = themeFunctionLines(values, themeSettingsSchema(input.files))
  const text = [
    `THE THEME THIS SITE STANDS ON${name ? ` (Storelib's "${name}" template)` : ""}`,
    `Its sections are files of this site, read only: sections/<type>.storelib. Place them with set_page_sections, fill them with set_section_settings. list_pages with "page" shows the setting ids and choices of every section on that page; read_file shows a section's whole schema before you place one that is not on a page yet.`,
    sections ? `SECTIONS YOU CAN PLACE, by what they do:\n${sections}` : "",
    schemes.length ? `COLOUR SCHEMES (a section's color_scheme setting takes one of these ids; change a scheme's colours with set_tokens "theme": { "color_schemes": { "<id>": { "<colour key>": "#hex" } } }):\n${schemes.join("\n")}` : "",
    look.length ? `THEME SETTINGS THAT CARRY THE LOOK, as they are now (change with set_tokens "theme": { "<id>": value }; list_pages with "theme": true lists every one):\n${look.join(", ")}` : "",
    /* Round 84: how the theme's cart, search, quick view, wishlist, logo and favicon are set, by its real ids and choices. */
    wiring.length ? `HOW THIS THEME'S CART, SEARCH, QUICK VIEW, WISHLIST, LOGO AND FAVICON ARE SET NOW (theme settings; change with set_tokens "theme"; the header's own cart, search and account buttons are settings of the header section, list_pages "page": "home"):\n${wiring.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
  return { text, install, name }
}
