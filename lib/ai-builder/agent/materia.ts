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
  const text = [
    `THE THEME THIS SITE STANDS ON${name ? ` (Storelib's "${name}" template)` : ""}`,
    `Its sections are files of this site, read only: sections/<type>.storelib. Place them with set_page_sections, fill them with set_section_settings. list_pages with "page" shows the setting ids and choices of every section on that page; read_file shows a section's whole schema before you place one that is not on a page yet.`,
    sections ? `SECTIONS YOU CAN PLACE, by what they do:\n${sections}` : "",
    schemes.length ? `COLOUR SCHEMES (a section's color_scheme setting takes one of these ids; change a scheme's colours with set_tokens "theme": { "color_schemes": { "<id>": { "<colour key>": "#hex" } } }):\n${schemes.join("\n")}` : "",
    look.length ? `THEME SETTINGS THAT CARRY THE LOOK, as they are now (change with set_tokens "theme": { "<id>": value }; list_pages with "theme": true lists every one):\n${look.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
  return { text, install, name }
}
