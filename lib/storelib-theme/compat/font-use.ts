/**
 * ===========================================================================
 *  A FONT LIBRARY STYLESHEET ONLY FOR A FONT THE PAGE USES (round 71)
 * ===========================================================================
 * The engine links a font library stylesheet for every font picker value in
 * the theme's settings (./page.ts, `fontStylesheets`), because `font_face`
 * draws no rule of its own. A theme often keeps a picker it reads only in
 * one mode: Materia's "Font library" pickers (font_body_system and
 * font_heading_system) count only when Font source is Font library, and its
 * templates use a pairing or More fonts. Measured on the clothing template's
 * live home page (scripts/check-speed-r71.ts): Open Sans and Poppins linked,
 * two render blocking stylesheets from another host, and neither name used
 * by a single rule.
 *
 * A linked family is kept when its name appears anywhere else in the page
 * (a rule, a CSS variable, a style attribute, settings printed for a
 * script), so a theme that sets `font-family: {{ font.family }}` keeps its
 * font. Left exactly as it is:
 *   - in the builder, whose canvas swaps these links as a picker changes
 *     (./canvas-bridge.ts);
 *   - for a theme with a Liquid asset (theme.css.liquid and the like): its
 *     rules are drawn into a file of their own, not this page, so the page
 *     cannot say which family they name.
 */

const FONT_LINK = /<link\b[^>]*\bdata-storelib-font\b[^>]*>/gi

function familyOf(tag: string): string | null {
  const href = /\bhref="([^"]*)"/i.exec(tag)?.[1]
  if (!href) return null
  const m = /[?&](?:amp;)?family=([^:&]+)/.exec(href)
  if (!m) return null
  try {
    return decodeURIComponent(m[1].replace(/\+/g, " ")).trim() || null
  } catch {
    return null
  }
}

/** Whether a theme's files hold an asset drawn by Liquid, whose rules the page cannot read. */
export function hasLiquidAsset(files: Record<string, string>): boolean {
  for (const p of Object.keys(files)) if (/^assets\/.+\.liquid$/i.test(p)) return true
  return false
}

/** The page without the font library links whose family nothing else on the page names. */
export function withUsedFontLinks(html: string): { html: string; dropped: string[] } {
  const tags = html.match(FONT_LINK)
  if (!tags?.length) return { html, dropped: [] }
  const rest = html.replace(FONT_LINK, "").toLowerCase()
  const dropped: string[] = []
  const out = html.replace(FONT_LINK, (tag) => {
    const family = familyOf(tag)
    if (!family || rest.includes(family.toLowerCase())) return tag
    dropped.push(family)
    return ""
  })
  return { html: out, dropped }
}
