import { createHash } from "node:crypto"

/**
 * ===========================================================================
 *  WHICH DRAFT AN EDITOR LOADED, SO A SAVE CANNOT WRITE OVER ANOTHER ONE
 * ===========================================================================
 * Round 81. A page's draft and the theme settings were saved last write wins:
 * two tabs, or a phone and a laptop, on the same page each wrote their whole
 * copy, and whichever saved second threw the other's work away without a
 * word.
 *
 * Every read the editor makes of a page or of the settings now carries a
 * `version`, and every save sends back the one it was made from. The server
 * answers 409 with the draft it has when they differ, and writes with a
 * conditional update (where id = X and updated_at = what it just read), so
 * two saves made from the same version cannot both land.
 *
 * The version is the draft's content (sections or settings, the draft when
 * there is one, else the live value), hashed, rather than updated_at:
 *   - Publish moves every draft to the live column, which bumps updated_at
 *     and changes nothing anybody sees. A version made from updated_at would
 *     call every open editor out of date after each publish.
 *   - A save sent again because its answer was lost finds its own content
 *     there and is told it saved, not that somebody else wrote.
 *   - The header and footer copied to a page that already had them writes
 *     nothing (sync-global skips it), so it is no change either.
 * updated_at is still what the write is conditional on, so no column was
 * added. Keys are sorted before hashing: jsonb does not keep the key order a
 * request was sent in.
 */

/** No row yet: a page the server builds from home (the shop, search), or settings never saved. */
export const NO_ROW = "none"

/** JSON with every object's keys sorted, so the same value is the same text whichever order it was written in. */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return "null"
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonicalJson(v))).join(",")}]`
  const o = value as Record<string, unknown>
  const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`
}

export function sameJson(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b)
}

function hashOf(value: unknown): string {
  return `v1:${createHash("sha256").update(canonicalJson(value)).digest("base64url").slice(0, 22)}`
}

type PageRow = { sections?: unknown; draft_sections?: unknown } | null | undefined
type SettingsRow = { settings?: unknown; draft_settings?: unknown } | null | undefined

/** What an editor opening this page would be given: the draft, else the live sections. */
export function pageDraftOf(row: PageRow): unknown {
  return row ? (row.draft_sections ?? row.sections ?? []) : null
}
export function pageVersion(row: PageRow): string {
  return row ? hashOf(pageDraftOf(row)) : NO_ROW
}

export function settingsDraftOf(row: SettingsRow): unknown {
  return row ? (row.draft_settings ?? row.settings ?? {}) : null
}
export function settingsVersion(row: SettingsRow): string {
  return row ? hashOf(settingsDraftOf(row)) : NO_ROW
}

/**
 * Which draft a Publish press did not see: "settings", a page key, or null
 * when every version the editor sent is the one stored. `expect` is
 * `{ settings?: version, pages?: { [page_key]: version } }`; anything else
 * is read as nothing expected (an older editor, Website settings).
 */
export function staleDraft(
  expect: unknown,
  settingsRow: SettingsRow,
  pages: { page_key: string; sections?: unknown; draft_sections?: unknown }[],
): string | null {
  if (!expect || typeof expect !== "object") return null
  const e = expect as { settings?: unknown; pages?: unknown }
  if (typeof e.settings === "string" && e.settings !== settingsVersion(settingsRow)) return "settings"
  if (e.pages && typeof e.pages === "object") {
    for (const [key, version] of Object.entries(e.pages as Record<string, unknown>).slice(0, 50)) {
      if (typeof version !== "string") continue
      if (version !== pageVersion(pages.find((p) => p.page_key === key) ?? null)) return key
    }
  }
  return null
}
