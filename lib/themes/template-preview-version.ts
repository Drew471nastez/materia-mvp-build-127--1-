/**
 * A template's preview files, asked for by their content (round 73).
 *
 * A template's prerendered pages (public/theme-previews/<slug>/) and the
 * pictures its preview waits on (public/themes/materia/seo/<slug>/) keep
 * their names from one build to the next, so they were sent max-age=0 and
 * every open of a preview asked the CDN for them again. Each is now asked
 * for with ?v= the hash of what its folder holds, recorded beside the files
 * by scripts/template-preview-versions.mjs, and next.config.mjs keeps an
 * address with a v for a year, immutable: a new build is a new address.
 *
 * An address with no record (an uploaded theme's picture, another folder)
 * is given back as it was.
 */
import VERSIONS from "./template-preview-versions.json"

const RECORD = VERSIONS as Record<string, { site: string | null; pictures: string | null }>

const SITE = /^\/theme-previews\/([\w-]+)\//
const PICTURES = /^\/themes\/materia\/seo\/([\w-]+)\//

/** The content version of the folder an address is in, or null. */
export function previewVersionOf(path: string): string | null {
  const site = SITE.exec(path)
  if (site) return RECORD[site[1]]?.site ?? null
  const pictures = PICTURES.exec(path)
  if (pictures) return RECORD[pictures[1]]?.pictures ?? null
  return null
}

/** The address with ?v=<its folder's version>, keeping any query and hash it had. */
export function versionedPreviewUrl(path: string): string {
  const v = previewVersionOf(path)
  if (!v) return path
  const hashAt = path.indexOf("#")
  const hash = hashAt >= 0 ? path.slice(hashAt) : ""
  const rest = hashAt >= 0 ? path.slice(0, hashAt) : path
  if (/[?&]v=/.test(rest)) return path
  return `${rest}${rest.includes("?") ? "&" : "?"}v=${v}${hash}`
}
