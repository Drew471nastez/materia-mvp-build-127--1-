/**
 * ===========================================================================
 *  WHETHER A DOMAIN BEING CONNECTED IS WRITTEN AS THE PRIMARY ONE
 * ===========================================================================
 * The database holds one primary domain per creator and purpose
 * (custom_domains_one_primary, a unique index on (creator_id, purpose) where
 * is_primary). A domain that REPLACES the ones there (Website settings ›
 * Domains and the Publish panel, when the site already has one) was inserted
 * as the primary while the old primary was still in the table: the index
 * refused it, and the creator read "This domain is connected to another
 * Storelib account" about a domain nobody had (round 91).
 *
 * So a replacing domain goes in as not primary, the old ones go, and only
 * then is it made the primary (app/api/domains/route.ts, makePrimary). A
 * domain added beside the others is primary when its purpose has none yet.
 * A community's domain is never a primary: it is that community's alone.
 */
export function insertsAsPrimary(input: { replacing: boolean; community: boolean; samePurpose: readonly { is_primary?: boolean | null }[] }): boolean {
  if (input.community || input.replacing) return false
  return !input.samePurpose.some((r) => r.is_primary === true)
}

/** Made the primary once the domains it replaces are gone: only a replacement, and never a community's. */
export function primaryAfterReplace(input: { replacing: boolean; community: boolean; schema: "current" | "legacy" }): boolean {
  return input.replacing && !input.community && input.schema === "current"
}
