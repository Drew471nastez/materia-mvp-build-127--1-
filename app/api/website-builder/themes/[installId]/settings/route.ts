import { sanitizeThemeSettings } from "@/lib/website-builder/sanitize-sections"
import { websiteInstallCaller } from "@/lib/team/website"
import { NextResponse } from "next/server"
import { revalidatePublishedSite } from "@/lib/website-builder/published-site"
import { translationsChanged } from "@/lib/markets/translate-queue"
import { z } from "zod"
import { LIMITS, rateLimit } from "@/lib/api/rate-limit"
import { BODY_LIMITS, readEditorBody } from "@/lib/website-builder/request-body"
import { dbFailure, isDuplicate } from "@/lib/website-builder/write-retry"
import { syncDesignMdFromSettings } from "@/lib/website-builder/design-md-sync"
import { NO_ROW, sameJson, settingsDraftOf, settingsVersion } from "@/lib/website-builder/draft-version"

type Params = { params: Promise<{ installId: string }> }

// Settings is a free-form record of theme values; cap the overall size
// by limiting key count / nested depth implicitly via JSON shape.
const SettingsBodySchema = z.object({
  settings: z.record(z.unknown()).optional(),
  draft_settings: z.record(z.unknown()).optional(),
  mode: z.enum(["draft", "publish"]).optional(),
  /* The version of the settings this save was made from (lib/website-builder/draft-version.ts). Absent: written as before. */
  base_version: z.string().min(1).max(64).optional(),
})

/* The owner, or a team member with Website working in the store (lib/team/website): the site in the URL must be the store's. */
/* Round 50: a GET takes the request's read answer (lib/auth/route-user readerForRequest: Supabase Auth, or the token's verified signature when Auth is slow), as every other read does since round 49. A change still needs Auth itself. Row level security applies to every query either way. */
async function getCreatorInstall(installId: string, read = false) {
  const c = await websiteInstallCaller(installId, "id, creator_id", { read })
  if (c.error !== null) return { error: c.error, status: c.status, supabase: null }
  // The creator id comes back too: a write that lands on the LIVE `settings`
  // column changes the website, so the cached published site has to go.
  return { error: null, status: 200, supabase: c.supabase, creatorId: c.creatorId, userId: c.userId }
}

// GET /api/website-builder/themes/[installId]/settings
export async function GET(_req: Request, { params }: Params) {
  const { installId } = await params
  const { error, status, supabase } = await getCreatorInstall(installId, true)
  if (error || !supabase) return NextResponse.json({ error }, { status })

  const { data, error: fetchErr } = await supabase
    .from("store_theme_settings")
    .select("*")
    .eq("install_id", installId)
    .maybeSingle()

  /* The database's own words go to the log, never to the browser. */
  if (fetchErr) {
    console.error("[theme-settings] failed", { code: fetchErr.code })
    return dbFailure(fetchErr, "Could not load that. Try again.")
  }
  return NextResponse.json({ settings: data, version: settingsVersion(data) })
}

// PUT /api/website-builder/themes/[installId]/settings
// body: { settings?: object, draft_settings?: object }
// When saving from the visual editor, pass draft_settings.
// When publishing, pass settings (and clear draft_settings).
export async function PUT(req: Request, { params }: Params) {
  const { installId } = await params
  const { error, status, supabase, creatorId, userId } = await getCreatorInstall(installId)
  if (error || !supabase) return NextResponse.json({ error }, { status })

  /* Per person, after they are known, sized for autosave in two tabs: LIMITS.siteSave. */
  const limited = await rateLimit({
    bucket: "site-settings-save",
    subjects: [`user:${userId}`],
    windows: LIMITS.siteSave,
    message: "Too many saves in a short time. Wait a moment, then keep editing.",
  })
  if (limited) return limited

  /* Read up to a cap rather than whatever arrives: lib/website-builder/request-body.ts. */
  const read = await readEditorBody(req, BODY_LIMITS.settings)
  if (read.ok === false) return read.response
  if (read.invalid) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  const body = read.json
  const parsed = SettingsBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", issues: parsed.error.issues },
      { status: 400 },
    )
  }
  const parsedSettings = parsed.data
  /**
   * The announcement bar's message and the other theme settings the theme
   * itself puts into the page are HTML, and the same rule applies to them as
   * to a section's rich text: nothing that can execute reaches the database.
   * See lib/website-builder/sanitize.ts.
   */
  const settings = parsedSettings.settings ? sanitizeThemeSettings(parsedSettings.settings) : undefined
  const draft_settings = parsedSettings.draft_settings ? sanitizeThemeSettings(parsedSettings.draft_settings) : parsedSettings.draft_settings
  const mode = parsedSettings.mode
  const base = parsedSettings.base_version

  const update: Record<string, unknown> = {}

  if (mode === "publish" && settings) {
    update.settings = settings
    update.draft_settings = null
  } else if (draft_settings !== undefined) {
    update.draft_settings = draft_settings
  } else if (settings) {
    update.settings = settings
  }

  /*
    NOT OVER SETTINGS THIS EDITOR NEVER SAW (round 81): the same rule as a
    page's sections (sections/route.ts, lib/website-builder/draft-version.ts).
    A save that says which version it was made from is written only over
    that version, conditional on the updated_at read here; otherwise it is
    answered 409 with the settings that are there. Without base_version it
    is written as before.
  */
  const checked = base !== undefined
  type SettingsRow = { id?: string; updated_at?: string; settings?: unknown; draft_settings?: unknown } & Record<string, unknown>
  const { data: existing, error: lookupErr } = await supabase
    .from("store_theme_settings")
    .select(checked ? "id, updated_at, settings, draft_settings" : "id")
    .eq("install_id", installId)
    .maybeSingle()
  /* Round 50: a lookup that failed is not "no settings row": read as one, the insert below met the row that was there and the save failed. */
  if (lookupErr) {
    console.error("[theme-settings] failed", { code: lookupErr.code })
    return dbFailure(lookupErr, "Could not save the settings. Try again.")
  }
  const found = existing as SettingsRow | null

  const conflict = (row: SettingsRow | null) =>
    NextResponse.json(
      { error: "The theme settings changed in another tab or device.", conflict: "settings", version: settingsVersion(row), settings: sanitizeThemeSettings((settingsDraftOf(row) ?? {}) as Record<string, unknown>) },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    )
  /* What this save writes is already there: the same save sent again after its answer was lost. */
  const alreadyThere = (row: SettingsRow | null) => {
    if (!row) return false
    if (update.draft_settings !== undefined) return sameJson(row.draft_settings, update.draft_settings)
    return update.settings !== undefined && sameJson(row.settings, update.settings) && (update.draft_settings === undefined || row.draft_settings == null)
  }
  const readAgain = async (): Promise<SettingsRow | null> => {
    const { data } = await supabase.from("store_theme_settings").select("*").eq("install_id", installId).maybeSingle()
    return (data as SettingsRow | null) ?? null
  }
  const savedAlready = (row: SettingsRow | null) => NextResponse.json({ settings: row, version: settingsVersion(row) })

  if (checked && settingsVersion(found) !== base) {
    if (alreadyThere(found)) return savedAlready(await readAgain())
    return conflict(found)
  }

  let result
  if (found) {
    let write = supabase
      .from("store_theme_settings")
      .update(update)
      .eq("install_id", installId)
    /* where install_id = X and updated_at = what was read: a save that landed in between makes this match nothing. */
    if (checked) write = write.eq("updated_at", found.updated_at as string)
    const { data, error: updateErr } = await write.select()
    /* The database's own words go to the log, never to the browser. */
    if (updateErr) {
      console.error("[theme-settings] failed", { code: updateErr.code })
      return dbFailure(updateErr, "Could not save the settings. Try again.")
    }
    const rows = (data ?? []) as SettingsRow[]
    if (rows.length === 0) {
      const now = await readAgain()
      if (alreadyThere(now)) return savedAlready(now)
      return conflict(now)
    }
    result = rows[0]
  } else {
    let { data, error: insertErr } = await supabase
      .from("store_theme_settings")
      .insert({ install_id: installId, ...update })
      .select()
      .single()
    /* The same save sent again after its answer was lost (round 50): the row the first try made is written to, not refused. Made from "no row yet", only when that row holds this same save (round 81). */
    if (insertErr && isDuplicate(insertErr)) {
      if (checked && base === NO_ROW) {
        const now = await readAgain()
        if (alreadyThere(now)) return savedAlready(now)
        return conflict(now)
      }
      ;({ data, error: insertErr } = await supabase
        .from("store_theme_settings")
        .update(update)
        .eq("install_id", installId)
        .select()
        .single())
    }
    /* The database's own words go to the log, never to the browser. */
    if (insertErr) {
      console.error("[theme-settings] failed", { code: insertErr.code })
      return dbFailure(insertErr, "Could not save the settings. Try again.")
    }
    result = data
  }

  /* Round O (O2): a site with a DESIGN.md gets its front matter written again from the settings just saved (the draft; never fails this save). */
  const savedDraft = update.draft_settings
  if (savedDraft && typeof savedDraft === "object") await syncDesignMdFromSettings(supabase, installId, savedDraft as Record<string, unknown>)

  /**
   * Whenever the LIVE column was written, whichever branch above decided to
   * write it. Keyed on `update.settings` rather than on `mode`, because one
   * of those branches writes it without being asked to publish.
   */
  if (update.settings !== undefined && creatorId) {
    await revalidatePublishedSite(creatorId)
    /* The theme's own words and search engine text, translated in a few minutes (lib/markets/translate-queue.ts). */
    translationsChanged(creatorId)
  }

  /* The version the next save of the settings is made from. */
  return NextResponse.json({ settings: result, version: settingsVersion(result as { settings?: unknown; draft_settings?: unknown } | null) })
}
