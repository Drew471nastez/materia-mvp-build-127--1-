/**
 * ===========================================================================
 *  A SECTION AN AI WROTE IS A FIRST-CLASS STORELIB SECTION (round 84)
 * ===========================================================================
 * The owner: "Make sure it is able to create cool sections, understands
 * Storelib, and gives them design settings, schema and blocks."
 *
 * quality.ts refuses a file that is broken and integration.ts refuses live
 * Storelib data typed in by hand. What neither looked at is whether the file
 * is a complete section the way a hand-built one is: offered in Add section,
 * its repeating content as blocks, its pictures sized, its setting types the
 * right ones, and its setting ids the same after an edit as before it.
 *
 * Every finding here is a FACT ABOUT THE FILE with the fix written out. None
 * is about how the section looks. Each is an error or a note on purpose:
 *
 *   ERROR (the file is sent back)
 *     fc-preset          no preset, so Add section never offers it
 *     fc-blocks          the same group of settings numbered three times or
 *                        more (title_1, text_1, title_2, ...): a list the
 *                        creator cannot add to, reorder or shorten
 *     fc-setting-type    a link or a colour held in a text box
 *     fc-renamed         an edit dropped a setting id (or a block type) and
 *                        added another of the same kind: what the creator
 *                        saved under the old id would be stranded
 *     fc-undeclared      (theme Liquid) a setting the schema does not declare
 *
 *   NOTE (kept, and said to the model so the next turn can do it)
 *     fc-name            the name is a stand-in ("Section", the type itself)
 *     fc-category        no category, so Add section files it under Other
 *     fc-range-unit      a range with no unit
 *     fc-image-size      an <img> with no width and height and no
 *                        aspect-ratio anywhere: the page jumps as it loads
 *                        (a note: 20 of Storelib's own sections size their
 *                        pictures from CSS this cannot see)
 *     fc-list            one setting numbered three times (image_1..3)
 *     fc-block-select    blocks drawn with nothing the editor can select
 *     fc-empty-start     words with no default: the section arrives empty
 *     fc-removed         an edit removed a setting that holds saved content
 *     fc-unread          (theme Liquid) a setting the markup never reads
 *     fc-unscoped        (theme Liquid) CSS that styles the whole page
 *     fc-literal-id      (theme Liquid) a fixed id, duplicated on a 2nd copy
 *
 * Conservative on edits: a caller that has the file as it was before
 * (lib/website-builder/agent/compile-feedback.ts) only holds an edit to what
 * the edit itself brought in, so a file that never had a preset is not
 * refused a colour change over it.
 *
 * BOTH FORMATS. A Storelib section (<template>, <style>, <schema>) and a
 * theme's own Liquid section (`<template compat="shopify">` with its schema
 * after it, as a site on a Storelib template holds them) are read into the
 * same view, so a site made from a template gets the same answers.
 *
 * Pure: no I/O. Client safe.
 */
import { parseStorelib } from "@/lib/storelib-theme/storelib/parse"
import { resolveControlType } from "@/lib/storelib-theme/controls/registry"
import { isCompatSource, shopifySchemaOf, splitCompatFile } from "@/lib/storelib-theme/compat/theme"
import type { QualityFinding } from "./quality"

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v)
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : [])
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Controls that hold no value: a heading in the panel, a note, a rule. */
const NO_VALUE = new Set(["header", "paragraph", "divider"])
const TEXTY = new Set(["text", "textarea", "inline_richtext", "richtext"])

export interface SectionView {
  /** "storelib": Storelib's own format. "liquid": a theme's own section, drawn by the theme engine. */
  format: "storelib" | "liquid"
  markup: string
  css: string
  schema: Json
  settings: Json[]
  blocks: Json[]
  presets: Json[]
}

/** One file read into the parts the checks need, or null when it cannot be read (the compiler says why). */
export function sectionView(source: string): SectionView | null {
  if (isCompatSource(source)) {
    const { markup, schema } = splitCompatFile(source)
    if (!schema || Array.isArray(schema)) return null
    /* The theme's own schema is what its Liquid reads; the builder's copy beside it is made from that. */
    const own = shopifySchemaOf(schema as never) as Json
    const s = isObject(own) && (Array.isArray(own.settings) || Array.isArray(own.blocks) || own.name) ? own : (schema as Json)
    const css = [...markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>|\{%-?\s*(?:style|stylesheet)\s*-?%\}([\s\S]*?)\{%-?\s*end(?:style|stylesheet)\s*-?%\}/gi)].map((m) => m[1] ?? m[2] ?? "").join("\n")
    return { format: "liquid", markup, css, schema: s, settings: list(s.settings), blocks: list(s.blocks), presets: list(s.presets) }
  }
  const parsed = parseStorelib(source, "section.storelib")
  if (parsed.ok === false) return null
  let schema: Json
  try {
    const read = JSON.parse(parsed.value.schema.text) as unknown
    if (!isObject(read)) return null
    schema = read
  } catch {
    return null
  }
  return { format: "storelib", markup: parsed.value.template.text, css: parsed.value.style.text, schema, settings: list(schema.settings), blocks: list(schema.blocks), presets: list(schema.presets) }
}

const typeOf = (st: Json) => resolveControlType(String(st.type ?? "")) ?? String(st.type ?? "")
const valued = (st: Json) => typeof st.id === "string" && st.id !== "" && !NO_VALUE.has(typeOf(st))
const stripComments = (text: string) => text.replace(/<!--[\s\S]*?-->/g, " ").replace(/\{#[\s\S]*?#\}/g, " ").replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ")

/** A header, a footer or something drawn over the page: placed by the site, never picked from Add section. */
function isFrame(schema: Json): boolean {
  const kind = String(schema.kind ?? "")
  if (kind === "header" || kind === "footer") return true
  if (/header|footer|announcement|overlay|popup|drawer/i.test(String(schema.category ?? ""))) return true
  const on = isObject(schema.enabled_on) ? schema.enabled_on : null
  return !!on && Array.isArray(on.groups) && on.groups.length > 0
}

/* ── numbered settings that are a list ───────────────────────────────── */

/** `title_2`, `feature2_title`, `t3` → the id without its number, and the number. */
function numbered(id: string): { stem: string; n: number } | null {
  const m = /^(.*?)(?:_|-)?(\d{1,2})(?:(?:_|-)(.*))?$/.exec(id)
  if (!m) return null
  const stem = `${m[1]}#${m[3] ?? ""}`.replace(/^[_-]+|[_-]+$/g, "")
  if (stem === "#") return null
  return { stem, n: Number(m[2]) }
}

/** Settings that repeat by number: how many numbers, and which different settings each number carries. */
export function numberedGroups(settings: Json[]): { indices: number[]; stems: string[]; ids: string[] } {
  const byStem = new Map<string, Map<number, string>>()
  for (const st of settings) {
    if (!valued(st)) continue
    const id = String(st.id)
    /* A heading level (h2), a breakpoint or a ratio is a name with a digit, not a list. */
    if (/^(?:h[1-6]|col(?:umn)?s?_?\d|padding|margin|gap|ratio|opacity)/i.test(id)) continue
    const hit = numbered(id)
    if (!hit) continue
    const at = byStem.get(hit.stem) ?? new Map<number, string>()
    at.set(hit.n, id)
    byStem.set(hit.stem, at)
  }
  const repeated = [...byStem.entries()].filter(([, at]) => at.size >= 3)
  const indices = [...new Set(repeated.flatMap(([, at]) => [...at.keys()]))].sort((a, b) => a - b)
  return { indices, stems: repeated.map(([stem]) => stem), ids: repeated.flatMap(([, at]) => [...at.values()]) }
}

/* ── an edit that renames ────────────────────────────────────────────── */

export interface SavedContent {
  settings?: Record<string, unknown> | null
  blocks?: readonly { type?: string; settings?: Record<string, unknown> | null }[] | null
}

const hasValue = (v: unknown) => v !== undefined && v !== null && v !== ""

/**
 * What an edit did to the ids content is stored under. A setting id is the
 * key the creator's words are saved by, so an id that disappears while
 * another of the same kind appears is a rename, and everything saved under
 * the old one stops being read.
 */
export function strandedByEdit(before: SectionView, after: SectionView, saved: readonly SavedContent[] = []): QualityFinding[] {
  const out: QualityFinding[] = []
  const ids = (settings: Json[]) => new Map(settings.filter(valued).map((st) => [String(st.id), typeOf(st)]))
  const compare = (was: Map<string, string>, now: Map<string, string>, where: string, holds: (id: string) => number, read: string) => {
    const removed = [...was.keys()].filter((id) => !now.has(id))
    const added = [...now.keys()].filter((id) => !was.has(id))
    const taken = new Set<string>()
    for (const old of removed) {
      const kind = was.get(old)
      const twin = added.find((id) => !taken.has(id) && (now.get(id) === kind || (TEXTY.has(String(now.get(id))) && TEXTY.has(String(kind)))))
      const n = holds(old)
      if (twin) {
        taken.add(twin)
        out.push({
          id: `fc-renamed:${where}${old}`,
          severity: "error",
          message: `${where ? `In the "${where.replace(/\.$/, "")}" block, the` : "The"} setting "${old}" is gone and "${twin}" (the same kind) is new: that is a rename, and content is saved under the id${n ? `, so what the creator saved under "${old}" on ${n} section${n === 1 ? "" : "s"} would stop showing` : ""}. Keep the id "${old}" and read ${read}${old}; change its "label" if it should be called something else.`,
        })
      } else if (n) {
        out.push({
          id: `fc-removed:${where}${old}`,
          severity: "warning",
          message: `The setting "${where}${old}" was removed and ${n} section${n === 1 ? "" : "s"} on this site hold${n === 1 ? "s" : ""} content under it, which will no longer show. Say so in your reply, or keep the setting.`,
        })
      }
    }
  }
  compare(ids(before.settings), ids(after.settings), "", (id) => saved.filter((s) => hasValue(s.settings?.[id])).length, "settings.")

  const typesBefore = new Map(before.blocks.map((b) => [String(b.type ?? ""), b]))
  const typesAfter = new Map(after.blocks.map((b) => [String(b.type ?? ""), b]))
  const placed = (type: string) => saved.reduce((n, s) => n + (s.blocks ?? []).filter((b) => b.type === type).length, 0)
  const goneTypes = [...typesBefore.keys()].filter((t) => t && !t.startsWith("@") && !typesAfter.has(t))
  const newTypes = [...typesAfter.keys()].filter((t) => t && !t.startsWith("@") && !typesBefore.has(t))
  for (const gone of goneTypes) {
    const n = placed(gone)
    if (newTypes.length) {
      out.push({
        id: `fc-renamed:block:${gone}`,
        severity: "error",
        message: `The block type "${gone}" is gone and "${newTypes[0]}" is new: that is a rename, and every placed block is stored by its type${n ? `, so the ${n} "${gone}" block${n === 1 ? "" : "s"} the creator already filled would stop showing` : ""}. Keep "type": "${gone}"; change its "name" if it should be called something else.`,
      })
    } else if (n) {
      out.push({ id: `fc-removed:block:${gone}`, severity: "warning", message: `The block type "${gone}" was removed and this site has ${n} of them placed, which will no longer show. Say so in your reply, or keep the block type.` })
    }
  }
  for (const [type, b] of typesAfter) {
    const was = typesBefore.get(type)
    if (!was || !type) continue
    compare(ids(list(was.settings)), ids(list(b.settings)), `${type}.`, (id) => saved.reduce((n, s) => n + ((s.blocks ?? []).some((x) => x.type === type && hasValue(x.settings?.[id])) ? 1 : 0), 0), "block.settings.")
  }
  return out
}

/* ── the checks ──────────────────────────────────────────────────────── */

const GENERIC_NAME = /^(?:(?:new |custom |my |ai |untitled |generated )*(?:section|component|block|untitled)(?: \d+)?|test|example|placeholder)$/i

export interface FirstClassOptions {
  /** The file as it was before this edit, when it is an edit. */
  before?: string | null
  /** The placed sections of this type, with what the creator saved in them. */
  saved?: readonly SavedContent[]
  /**
   * "note" where the writer places its own sections (the website builder puts each on a page itself), so a missing
   * preset is said with the save instead of refusing it. Default "error": in the editor the creator adds a section
   * from Add section, and one with no preset is never offered there.
   */
  preset?: "error" | "note"
  /**
   * "note" where the creator asked for the rename in their own words: it is their call, and the caller hands back the
   * values left under the old id to be moved. Default "error".
   */
  renames?: "error" | "note"
}

/** The creator's own words ask for an id or a block type to be renamed. */
export function asksForRename(words: string | null | undefined): boolean {
  return /\brenam(?:e|es|ed|ing)\b|\bchange\s+(?:the\s+)?(?:setting\s+)?(?:id|ids|key)\b/i.test(words ?? "")
}

/** Every first-class finding for one file. Empty when the file cannot be read: the compiler reports that. */
export function checkFirstClass(source: string, opts: FirstClassOptions = {}): QualityFinding[] {
  const view = sectionView(source)
  if (!view) return []
  const out: QualityFinding[] = []
  const err = (id: string, message: string) => out.push({ id, severity: "error", message })
  const note = (id: string, message: string) => out.push({ id, severity: "warning", message })
  const liquid = view.format === "liquid"
  const markup = stripComments(view.markup)
  const css = stripComments(view.css)
  const frame = isFrame(view.schema)
  const type = String(view.schema.type ?? "")
  const name = String(view.schema.name ?? "").trim()

  /* ── it is offered in Add section, under a name ────────────────────── */
  if (!frame && view.presets.length === 0) {
    const blockType = view.blocks.map((b) => String(b.type ?? "")).find((t) => t && !t.startsWith("@"))
    const fix = `"presets": [{ "name": "${name || "Section"}"${blockType ? `, "blocks": [{ "type": "${blockType}" }, { "type": "${blockType}" }]` : ""} }]`
    const message = `The schema has no preset, so Add section never offers this section and it cannot be added to another page. Add ${fix}: a preset takes each setting's default${blockType ? " and starts with the blocks it lists" : ""}.`
    if (liquid || opts.preset === "note") note("fc-preset", message)
    else err("fc-preset", message)
  }
  if (!liquid && name && GENERIC_NAME.test(name)) {
    note("fc-name", `The section is called "${name}", which is what the creator reads in the sidebar and in Add section. Name it for what it shows, in two or three words ("Class timetable", "Founder's note").`)
  }
  if (!liquid && !frame && !String(view.schema.category ?? "").trim()) {
    note("fc-category", `The schema has no "category", so Add section lists it under Other. Give it the group it belongs in: "hero", "content", "media", "products", "testimonials", "faq", "cta", "forms", "social", "navigation".`)
  }

  /* ── repeating content is blocks ───────────────────────────────────── */
  const groups = numberedGroups(view.settings)
  if (groups.indices.length >= 3) {
    const sample = groups.ids.slice(0, 4).map((id) => `"${id}"`).join(", ")
    const fields = groups.stems.map((s) => s.replace(/#/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_") || "text")
    if (groups.stems.length >= 2) {
      ;(liquid ? note : err)("fc-blocks", `The settings ${sample}... are the same ${groups.stems.length} fields numbered ${groups.indices.length} times: a list the creator cannot add to, shorten or reorder. Make it one block type, "blocks": [{ "type": "item", "name": "Item", "settings": [${fields.slice(0, 3).map((f) => `{ "id": "${f}" ... }`).join(", ")}] }], loop it with {% for block in blocks %} reading block.settings.${fields[0]}, put data-block-id="{{ block.id }}" on each item's root, and start the preset with ${groups.indices.length} blocks.`)
    } else {
      note("fc-list", `The settings ${sample}... are one field numbered ${groups.indices.length} times. If the creator may want more or fewer of them, make it a block type and loop {% for block in blocks %}; fixed slots in a fixed layout can stay settings.`)
    }
  }

  /* ── pictures are sized ────────────────────────────────────────────── */
  {
    const imgs = [...markup.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0])
    const unsized = imgs.filter((t) => !(/\swidth\s*=/.test(t) && /\sheight\s*=/.test(t)))
    /* A theme's own helper (image_tag, a picture snippet) writes the size itself. */
    if (unsized.length && !/aspect-ratio\s*:/.test(css) && !/aspect-ratio\s*:/.test(markup)) {
      const message = `${unsized.length === 1 ? "An <img> has" : `${unsized.length} <img> tags have`} no width and height, and nothing in the CSS gives the frame an aspect-ratio, so the page jumps when the picture loads. Give the img width and height attributes (the picture's own proportions, e.g. width="1200" height="800") or its frame aspect-ratio with object-fit: cover on the img.`
      note("fc-image-size", message)
    }
  }

  /* ── the setting type is what the value is ─────────────────────────── */
  const everySetting: { st: Json; where: string }[] = [...view.settings.map((st) => ({ st, where: "" })), ...view.blocks.flatMap((b) => list(b.settings).map((st) => ({ st, where: `${String(b.type ?? "")}.` })))]
  for (const { st, where } of everySetting) {
    if (!valued(st)) continue
    const id = String(st.id)
    const t = typeOf(st)
    if (!liquid && (t === "text" || t === "textarea") && /(?:^|_)(?:url|href)$/i.test(id)) {
      err(`fc-setting-type:${where}${id}`, `"${where}${id}" holds a link and is declared as "${t}", so the creator types an address by hand and cannot pick a page or a product. A link is { "type": "url", "id": "${id}" }, printed href="{{ ${where ? "block.settings" : "settings"}.${id} | default: '#' | url }}".`)
    }
    if (!liquid && (t === "text" || t === "textarea") && /(?:^|_)colou?r$/i.test(id) && /^#[0-9a-f]{3,8}$/i.test(String(st.default ?? "").trim())) {
      err(`fc-setting-type:${where}${id}`, `"${where}${id}" holds a colour and is declared as "${t}", so the creator types a code instead of picking a colour. A colour is { "type": "color", "id": "${id}", "default": "scheme.text" } (or any scheme colour it should follow, or a hex).`)
    }
    if (!liquid && t === "range" && !String(st.unit ?? "").trim() && /pad|margin|gap|space|spacing|width|height|size|radius|speed|duration|delay|opacity/i.test(id)) {
      const unit = /speed|duration|delay/i.test(id) ? "s" : /opacity/i.test(id) ? "%" : "px"
      note(`fc-range-unit:${where}${id}`, `The range "${where}${id}" has no "unit", so the sidebar shows a bare number. Add "unit": "${unit}" (the unit the CSS gives it).`)
    }
  }

  /* ── blocks can be selected on the canvas ──────────────────────────── */
  const ownBlocks = view.blocks.filter((b) => !String(b.type ?? "").startsWith("@"))
  if (ownBlocks.length && /\{%-?\s*for\s+\w+\s+in\s+(?:section\.)?blocks\b/.test(markup)) {
    const selectable = /data-block-id\s*=|block\.storelib_attributes|block\.shopify_attributes/.test(markup)
    if (!selectable) {
      note("fc-block-select", liquid ? `The blocks are drawn without {{ block.shopify_attributes }} on each block's outer element, so a click on the canvas cannot select one. Add it to the element each block draws.` : `The blocks are drawn without data-block-id="{{ block.id }}" on each block's outer element, so a click on the canvas cannot select one and the sidebar cannot scroll to it. Add it to the element each block draws.`)
    }
  }

  /* ── it arrives with something in it ───────────────────────────────── */
  if (!liquid && !frame && view.presets.length) {
    const presetSettings = isObject(view.presets[0].settings) ? (view.presets[0].settings as Json) : {}
    const empty = view.settings.filter((st) => valued(st) && TEXTY.has(typeOf(st)) && !hasValue(st.default) && !hasValue(presetSettings[String(st.id)])).map((st) => String(st.id))
    const words = view.settings.filter((st) => valued(st) && TEXTY.has(typeOf(st))).length
    if (words > 0 && empty.length === words) {
      note("fc-empty-start", `None of the section's words have a default (${empty.slice(0, 4).join(", ")}), so it arrives blank when added. Give each a default that is this site's real words, or fill them in the preset's "settings".`)
    }
  }

  /* ── a theme's own Liquid: what its engine does not check for it ───── */
  if (liquid) {
    const declared = new Set(view.settings.filter(valued).map((st) => String(st.id)))
    const reads = [...new Set([...markup.matchAll(/\bsection\.settings\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]))]
    for (const id of reads.filter((r) => !declared.has(r)).slice(0, 6)) {
      const near = [...declared].filter((d) => d.includes(id) || id.includes(d)).slice(0, 4)
      err(`fc-undeclared:${id}`, `The markup reads section.settings.${id}, and the schema declares no setting with that id, so it prints nothing. ${near.length ? `Did you mean ${near.map((d) => `"${d}"`).join(" or ")}? ` : ""}Declare { "type": ..., "id": "${id}", "label": ... } in "settings", or read one that exists.`)
    }
    const blockDeclared = new Set(view.blocks.flatMap((b) => list(b.settings).filter(valued).map((st) => String(st.id))))
    if (view.blocks.length && !view.blocks.some((b) => String(b.type ?? "").startsWith("@"))) {
      const blockReads = [...new Set([...markup.matchAll(/\bblock\.settings\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]))]
      for (const id of blockReads.filter((r) => !blockDeclared.has(r)).slice(0, 6)) {
        err(`fc-undeclared:block.${id}`, `The markup reads block.settings.${id}, and no block type in the schema declares a setting with that id, so it prints nothing. Declare it in that block's "settings", or read one that exists.`)
      }
    }
    /* A snippet handed the whole section reads what it needs: an unread setting cannot be told from here. */
    const handsOver = /\{%-?\s*(?:render|include|section)\b/.test(markup) || /section\.settings\s*(?:[|\]%\n]|-?%\})|settings\[|=\s*section\.settings\b/.test(markup)
    if (!handsOver) {
      const unread = [...declared].filter((id) => !new RegExp(`\\bsection\\.settings\\.${esc(id)}\\b`).test(view.markup))
      for (const id of unread.slice(0, 6)) note(`fc-unread:${id}`, `"${id}" is in the sidebar and the markup never reads section.settings.${id}, so changing it does nothing. Use it where it belongs, or remove the setting.`)
    }
    const bare = [...css.replace(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g, "x").matchAll(/(?:^|\})\s*([^{}@]+)\{/g)]
      .flatMap((m) => m[1].split(","))
      /* A line of Liquid that prints CSS of its own (a font face) sits between two rules: the selector is the last line. */
      .map((sel) => sel.trim().split("\n").pop()?.trim() ?? "")
      .find((sel) => /^(?:\*|html|body|:root|h[1-6]|p|a|img|ul|ol|li|button|input|section|div|span)(?::[\w-]+(?:\([^)]*\))?)*$/i.test(sel))
    if (bare) {
      note("fc-unscoped", `The CSS rule "${bare} { ... }" styles every ${bare} on the page, not this section's. Start each selector from the section: #shopify-section-{{ section.id }} ${bare}, or a class this section's outer element carries.`)
    }
    const fixedId = [...markup.matchAll(/\sid\s*=\s*"([^"{}]+)"/g)].map((m) => m[1])[0]
    if (fixedId) note("fc-literal-id", `id="${fixedId}" is the same on every copy of this section, and a page may hold two. Build it from the section: id="${fixedId}-{{ section.id }}", and point every for, href="#..." and aria-controls at the same.`)
  }

  /* ── an edit keeps what the creator saved ──────────────────────────── */
  if (opts.before) {
    const was = sectionView(opts.before)
    if (was) {
      for (const f of strandedByEdit(was, view, opts.saved ?? [])) {
        out.push(opts.renames === "note" && f.id.startsWith("fc-renamed") ? { ...f, severity: "warning", message: `${f.message.split(" Keep ")[0]} The creator asked for the rename: move what is saved under the old id to the new one in every placed section.` } : f)
      }
    }
  }
  return out
}

/** Only what refuses a save. */
export function firstClassErrors(source: string, opts: FirstClassOptions = {}): QualityFinding[] {
  return checkFirstClass(source, opts).filter((f) => f.severity === "error")
}

/** One block for the model: the findings as plain lines. */
export function describeFirstClass(findings: readonly QualityFinding[]): string {
  return findings.map((f) => `- ${f.message}`).join("\n")
}
