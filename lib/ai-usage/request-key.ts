/**
 * A retry's key (wave 19, lib/ai-usage/quota.ts): the editor may send the same
 * x-ai-request-id with a request it repeats after a dropped connection, and
 * the same key is the same reserved AI edit, never a second one. Anything
 * that is not a plain id is no key (each request is its own edit).
 */
export function aiRequestKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const v = raw.trim()
  return /^[A-Za-z0-9_-]{8,80}$/.test(v) ? `req:${v}` : null
}
