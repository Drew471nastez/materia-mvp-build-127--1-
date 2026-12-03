/**
 * ===========================================================================
 *  THE EDITOR'S SIDE OF "WHICH DRAFT DID YOU LOAD" (round 81)
 * ===========================================================================
 * The server half is lib/website-builder/draft-version.ts: every read of a
 * page or of the settings carries a `version`, and a save that sends back
 * an older one is answered 409 with the draft that is there.
 *
 * This holds what the editor loaded, says what a save sends, reads a 409,
 * and tells the editor's other tabs in this browser when it saved, so a tab
 * left open finds out at once instead of at its next save
 * (BroadcastChannel; a browser without one just learns at the next save).
 * Kept apart from the editor page so it can be tested on its own.
 */

export type DraftVersions = {
  /** Per page key: the version of the draft the editor holds for it. */
  pages: Map<string, string>
  /** The version of the theme settings the editor holds. */
  settings?: string
}

export function newDraftVersions(): DraftVersions {
  return { pages: new Map(), settings: undefined }
}

/** What a save, or a peer, says changed: a page (by key) or the settings. */
export type DraftConflict = { target: "page"; page: string; version?: string } | { target: "settings"; version?: string }

/** A 409 from the sections or settings route, read; null for any other answer. */
export function conflictOf(status: number, body: unknown, page: string): DraftConflict | null {
  if (status !== 409) return null
  const b = (body ?? {}) as { conflict?: unknown; version?: unknown; page_key?: unknown }
  const version = typeof b.version === "string" ? b.version : undefined
  if (b.conflict === "settings") return { target: "settings", version }
  return { target: "page", page: typeof b.page_key === "string" ? b.page_key : page, version }
}

/** The words for the conflict line: what changed. */
export function conflictWhat(c: DraftConflict): string {
  return c.target === "settings" ? "the theme settings" : "this page"
}

/**
 * "Keep mine": the next save is made from the version the server has now,
 * so it lands over it, and a fourth write in between is still caught. When
 * the 409 did not say (an older server), the version is dropped and that
 * one save is written as before.
 */
export function keepMine(v: DraftVersions, c: DraftConflict): void {
  if (c.target === "settings") v.settings = c.version
  else if (c.version) v.pages.set(c.page, c.version)
  else v.pages.delete(c.page)
}

/**
 * The header and footer copied to the other pages (sync-global answers each
 * page's version before and after). A page held at `from` takes `to`: only
 * the header and footer this editor sent changed. A page held at another
 * version keeps it, and its next save is told.
 */
export function adoptSynced(v: DraftVersions, written: unknown): void {
  if (!Array.isArray(written)) return
  for (const w of written as { page_key?: unknown; from?: unknown; to?: unknown }[]) {
    if (typeof w?.page_key !== "string" || typeof w.from !== "string" || typeof w.to !== "string") continue
    if (v.pages.get(w.page_key) === w.from) v.pages.set(w.page_key, w.to)
  }
}

/* ── the other tabs in this browser ───────────────────────────────────── */

export type PeerSaved = { kind: "saved"; tab: string; page?: string; version?: string; settings?: string }

/**
 * What a tab does when another tab of the same site said it saved:
 *   "ignore"    nothing this tab holds changed (or it is this tab's own);
 *   "reload"    something on screen changed and nothing here is unsaved: read it again quietly;
 *   "conflict"  something on screen changed under an unsaved edit: ask which to keep, before a save is refused;
 *   "forget"    another page changed: its cached copy and version go, it is read afresh when opened.
 */
export type PeerAction = { act: "ignore" } | { act: "reload" } | { act: "conflict"; conflict: DraftConflict } | { act: "forget"; page: string }

export function peerAction(msg: unknown, me: string, v: DraftVersions, currentPage: string, unsaved: boolean): PeerAction {
  const m = msg as Partial<PeerSaved> | null
  if (!m || m.kind !== "saved" || typeof m.tab !== "string" || m.tab === me) return { act: "ignore" }
  if (typeof m.settings === "string" && v.settings !== undefined && m.settings !== v.settings) {
    return unsaved ? { act: "conflict", conflict: { target: "settings", version: m.settings } } : { act: "reload" }
  }
  if (typeof m.page === "string" && typeof m.version === "string") {
    const held = v.pages.get(m.page)
    if (held === undefined || held === m.version) return { act: "ignore" }
    if (m.page !== currentPage) return { act: "forget", page: m.page }
    return unsaved ? { act: "conflict", conflict: { target: "page", page: m.page, version: m.version } } : { act: "reload" }
  }
  return { act: "ignore" }
}

/** One channel per site; null where the browser has none. */
export function openDraftChannel(installId: string, onMessage: (data: unknown) => void): { post: (m: PeerSaved) => void; close: () => void } | null {
  if (typeof BroadcastChannel === "undefined") return null
  let ch: BroadcastChannel
  try {
    ch = new BroadcastChannel(`storelib-editor:${installId}`)
  } catch {
    return null
  }
  ch.onmessage = (e: MessageEvent) => onMessage(e.data)
  return {
    post: (m) => {
      try {
        ch.postMessage(m)
      } catch {
        /* A closed channel: the other tab learns at its next save instead. */
      }
    },
    close: () => ch.close(),
  }
}
