/**
 * Round 86 (scripts/check-editor-live-parity-r86.mjs EDIT=): every setting of
 * every section and block on every page set to a value that is not its
 * default, as a creator who went through the builder would leave them, and
 * one block and one section in three hidden. VARIANT=0,1,2 picks which
 * option of a select, which end of a range, and which way a checkbox goes.
 */
const V = Number(process.env.VARIANT ?? 1)
const pick = (f, i) => {
  switch (f.type) {
    case "select": case "radio": { const o = (f.options ?? []).map((x) => x.value); return o.length ? o[(o.indexOf(f.default) + 1 + V) % o.length] : undefined }
    case "checkbox": return V % 2 === 0 ? !f.default : !!f.default === false ? true : false
    case "range": case "number": { const min = Number(f.min ?? 0), max = Number(f.max ?? 100), step = Number(f.step ?? 1); const v = V === 0 ? min : V === 1 ? max : min + Math.round((max - min) / 2 / step) * step; return f.type === "range" ? v : v }
    case "color": return ["#c0392b", "#1abc9c", "#2c3e50"][V % 3]
    case "color_background": return ["#fde2e4", "#e2f0cb", "#cddafd"][V % 3]
    case "color_scheme": return undefined
    case "font_picker": return ["playfair_display_n4", "lato_n7", "roboto_mono_n4"][V % 3]
    case "text": case "inline_richtext": return typeof f.default === "string" && f.default ? `${f.default} edited ${i}` : undefined
    default: return undefined
  }
}
export default function edit(built) {
  const { site, theme } = built
  let n = 0
  const set = (folder, type, settings) => {
    const schema = theme.schemaOf(folder, type) ?? {}
    for (const [i, f] of (schema.settings ?? []).entries()) {
      if (!f?.id) continue
      const v = pick(f, i)
      if (v !== undefined) settings[f.id] = v
    }
    return schema
  }
  for (const list of Object.values(site.pages)) {
    for (const s of list ?? []) {
      s.settings = { ...(s.settings ?? {}) }
      set("sections", s.type, s.settings)
      for (const b of s.blocks ?? []) {
        b.settings = { ...(b.settings ?? {}) }
        set("blocks", b.type, b.settings)
        if (process.env.HIDE && ++n % 3 === 0) b.hidden = true
      }
      if (process.env.HIDE && s.group !== "header" && s.group !== "footer" && ++n % 3 === 0) s.hidden = true
    }
  }
  /* The theme's own settings too: every one of settings_schema.json's. */
  const schema = JSON.parse(theme.files["shopify/config/settings_schema.json"] ?? "[]")
  for (const group of schema) for (const [i, f] of (group.settings ?? []).entries()) {
    if (!f?.id || f.type === "color_scheme_group") continue
    const v = pick(f, i)
    if (v !== undefined) theme.settingsValues[f.id] = v
  }
}
