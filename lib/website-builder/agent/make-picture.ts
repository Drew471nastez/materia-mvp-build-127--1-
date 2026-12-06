/**
 * ===========================================================================
 *  ASK AI: "CHANGE THIS PICTURE", "MAKE THE HERO IMAGE WARMER" (round 84)
 * ===========================================================================
 * Before this, Ask AI in the editor had no way to make a picture. Asked to
 * change one, it could only ask the creator to upload a file, or say it was
 * done without touching anything. The editor's Regenerate button remakes a
 * picture from the words it was first made from, so it cannot take a change
 * ("warmer", "without the person") either.
 *
 * `make_picture` is one tool: it names the slot (a section's picture
 * setting, or one of its items'), and the description of the new picture.
 *
 *   - Called with an empty description, it answers what the picture in the
 *     slot was made from (when the AI made it), so "warmer" is written as a
 *     full description that keeps the rest. A creator's own upload has no
 *     such record, and the answer says nothing is known about what it shows.
 *   - Called with a description, it makes the picture, keeps it as a NEW
 *     file beside the old one (so undo still shows the old one), and
 *     answers with the operation that puts its address in the slot, and its
 *     alt text in the slot's alt setting. The loop applies that operation
 *     like any other: the canvas draws it, and the run's difference
 *     (./act.ts diffDraft) holds the changed setting.
 *
 * The description is sent as written (lib/storelib-ai/images/prompt.ts).
 * Who may spend on a picture, how often and how much is the port's: the
 * route gives the store's owner the same limit and cost cap as Regenerate.
 *
 * Pure but for the port.
 */
import type { ToolSpec } from "@/lib/sites/agent/types"
import { blockSpecs, fieldsFor, type ThemeOp } from "./operations"
import type { SchemaMap } from "./schemas"
import type { BlockInstance, SectionInstance } from "../types"

export interface PicturePort {
  /** Make the picture and keep it in the creator's files. Never throws. */
  make: (input: { prompt: string; aspect: "landscape" | "portrait" | "square"; alt?: string; textOver?: boolean }) => Promise<{ ok: true; url: string; alt: string; width: number; height: number } | { ok: false; reason: string }>
  /** What the picture at this address was made from, when the AI made it. */
  describe?: (url: string) => Promise<{ prompt: string; aspect: string; alt: string | null } | null>
}

export const MAKE_PICTURE_TOOL: ToolSpec<string> = {
  name: "make_picture",
  description:
    "Make a new picture for one picture setting and put it there. Use it when the creator asks for a new or different picture, or a change to one (\"warmer\", \"without the laptop\"). " +
    "Your description is sent to the image model as you write it: nothing about the look is added, so say what it shows, the medium, the light and the colours yourself. Never ask for words, logos, brands or a real person in a picture, and never make a picture of a product the store sells: a product's own pictures come from the product. " +
    "To change an existing picture, call it first with prompt \"\": the answer is what that picture was made from. Then call it again with the full new description. " +
    "The new picture is a new file; the old one stays in the creator's files.",
  parameters: {
    type: "object",
    properties: {
      sectionId: { type: "string", description: "The section that holds the picture." },
      blockId: { type: "string", description: 'The item that holds it, or "" when the picture is the section\'s own.' },
      setting: { type: "string", description: "The picture setting's id (an image_picker field from read_section)." },
      prompt: { type: "string", description: 'The whole description of the new picture. "" to read what the current one was made from.' },
      alt: { type: "string", description: 'Alt text in the site\'s language: what the new picture shows. "" for a picture that is decoration.' },
      aspect: { type: "string", enum: ["landscape", "portrait", "square"], description: "landscape 3:2, portrait 2:3, square 1:1: the one nearest the frame the slot draws." },
      textOver: { type: "boolean", description: "true when words are laid over this picture on the page." },
    },
    required: ["sectionId", "blockId", "setting", "prompt", "alt", "aspect", "textOver"],
    additionalProperties: false,
  },
}

export const NO_PICTURES = "Pictures cannot be made from here. Say so in your reply, and that the creator can upload one in the picture's setting in the sidebar. Change nothing else to stand in for it."

function findBlock(blocks: BlockInstance[] | undefined, id: string): BlockInstance | null {
  for (const b of blocks ?? []) {
    if (b.id === id) return b
    const inner = findBlock((b as { blocks?: BlockInstance[] }).blocks, id)
    if (inner) return inner
  }
  return null
}

const ALT_IDS = (setting: string) => [`${setting}_alt`, `${setting}_alt_text`, setting === "image" ? "image_alt" : "", "alt", "alt_text", "image_alt"].filter(Boolean)

export interface MadePictureResult {
  output: string
  op?: ThemeOp
  failed?: boolean
  /** The section the picture went into. */
  sectionId?: string
}

/** One make_picture call: the answer for the model, and the operation that puts the picture in its slot. */
export async function makePicture(argumentsJson: string, state: { sections: SectionInstance[] }, schemas: SchemaMap | undefined, port: PicturePort | undefined, lockedTo?: string): Promise<MadePictureResult> {
  if (!port) return { output: NO_PICTURES, failed: true }
  let args: Record<string, unknown>
  try {
    args = JSON.parse(argumentsJson || "{}") as Record<string, unknown>
  } catch {
    return { output: "The arguments were not JSON. Send sectionId, blockId, setting, prompt, alt, aspect and textOver.", failed: true }
  }
  const s = (k: string) => (typeof args[k] === "string" ? (args[k] as string).trim() : "")
  const sectionId = s("sectionId")
  const blockId = s("blockId")
  const setting = s("setting")
  const section = state.sections.find((x) => x.id === sectionId)
  if (!section) return { output: `There is no section ${sectionId || "(none given)"} on this page. Nothing was changed.`, failed: true }
  if (lockedTo && lockedTo !== sectionId) return { output: `Only the section [${lockedTo}] may change in this edit. Nothing was changed.`, failed: true }
  const block = blockId ? findBlock(section.blocks, blockId) : null
  if (blockId && !block) return { output: `The section ${sectionId} has no item ${blockId}. Nothing was changed.`, failed: true }
  const fields = block ? (blockSpecs(section.type, schemas).find((b) => b.type === block.type)?.fields ?? []) : fieldsFor(section.type, schemas)
  const field = fields.find((f) => f.id === setting)
  const pictureIds = fields.filter((f) => f.type === "image_picker").map((f) => f.id)
  if (!field || field.type !== "image_picker") {
    return { output: `"${setting}" is not a picture setting of this ${block ? "item" : "section"}.${pictureIds.length ? ` Its picture settings: ${pictureIds.join(", ")}.` : " It has no picture setting, so it cannot show one; say so in your reply."} Nothing was changed.`, failed: true }
  }
  const holder = (block ? block.settings : section.settings) ?? {}
  const current = typeof holder[setting] === "string" ? (holder[setting] as string).trim() : ""
  const prompt = s("prompt")
  if (!prompt) {
    if (!current) return { output: "This slot holds no picture yet. Send make_picture again with the full description of the picture to make." }
    const was = port.describe ? await port.describe(current).catch(() => null) : null
    return {
      output: was
        ? `The picture there now was made from this description (${was.aspect}): "${was.prompt}"${was.alt ? `. Its alt text: "${was.alt}"` : ""}. Send make_picture again with the full new description: this one with the change asked for.`
        : "The picture there now is the creator's own upload (or a product's): nothing is recorded about what it shows, and you cannot see it. To replace it, send make_picture again with a full description of the new picture. If the request depends on what the current picture shows, ask the creator.",
    }
  }
  const aspect = args.aspect === "portrait" || args.aspect === "square" ? args.aspect : "landscape"
  const alt = s("alt").slice(0, 200)
  const made = await port.make({ prompt, aspect, ...(alt ? { alt } : {}), ...(args.textOver === true ? { textOver: true } : {}) }).catch(() => ({ ok: false as const, reason: "The picture service failed." }))
  if (made.ok === false) return { output: `No picture was made: ${made.reason} Nothing was changed. Say so plainly in your reply; do not describe the picture as changed.`, failed: true }
  const altId = ALT_IDS(setting).find((id) => id !== setting && fields.some((f) => f.id === id))
  const settings: Record<string, unknown> = { [setting]: made.url, ...(altId ? { [altId]: alt } : {}) }
  const op: ThemeOp = block ? { kind: "update_block", sectionId, blockId: block.id, settings } : { kind: "update_section", id: sectionId, settings }
  return {
    output: `Made a new picture (${made.width}x${made.height}) and put it in ${setting}${altId ? `, with its alt text in ${altId}` : ""}. The old picture is still in the creator's files.`,
    op,
    sectionId,
  }
}
