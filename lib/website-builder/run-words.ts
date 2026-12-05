/**
 * ===========================================================================
 *  A RUN'S WORDS: THE ONE PLACE AN INTERNAL NAME BECOMES A PLAIN ONE
 * ===========================================================================
 * Round 83. The list of steps (./run-steps.ts) is fed by two streams: Ask
 * Storelib's lines (lib/website-builder/agent/loop.ts, already worded by
 * agent/step-labels.ts on the server) and a site build's events
 * (lib/ai-builder/types.ts AgentEvent, worded by ai-site/live-build.ts).
 * Both are passed through here before a word reaches the list, so a tool's
 * own name ("write_section_code"), a file path ("sections/ai_hero.storelib")
 * or a call id never shows, whichever side sent it and whenever it was
 * added:
 *
 *   toolWords    a tool's name as the thing being done: "Writing a section".
 *   plainLabel   any label made safe: a known tool name is worded, a path is
 *                named, anything else that reads as an identifier becomes
 *                "Working on the page". Words pass through untouched.
 *   endStatus    whatever final status a server sends, as one of the seven
 *                the list knows; one it has never heard of is "unknown".
 *
 * Pure: English out, the view translates (tt) what it draws.
 */
import { toolStepLabel, type StepNames } from "./agent/step-labels"
import { toolStep } from "./ai-site/live-build"
import { componentName } from "./ai-site/agent-progress"

/** Said for anything that has no better words: true of every step of a run. */
export const GENERIC_STEP = "Working on the page"

/** No names to hand: "a section", and a type by its own name with spaces. */
const NO_NAMES: StepNames = { section: () => null, type: (type) => type.replace(/[_-]+/g, " ") }

/** A site build's tools the chat's map does not have (lib/ai-builder/types.ts AgentToolName). */
const BUILD_TOOLS = new Set([
  "list_files",
  "read_file",
  "write_file",
  "edit_file",
  "delete_file",
  "add_page",
  "remove_page",
  "set_page_sections",
  "set_section_settings",
  "set_tokens",
  "list_capabilities",
  "bind_data",
  "search_knowledge",
  "validate",
  "render_check",
  "finish",
  "generate_image",
  "find_photo",
  "list_templates",
])

const BUILD_QUIET: Record<string, string> = {
  list_files: "Looking at the website's files",
  read_file: "Reading a section",
  generate_image: "Making a photo",
  find_photo: "Finding a photo",
  list_templates: "Looking at starting templates",
}

/**
 * One tool, by name, as what is being done. `input` is the call's arguments
 * as JSON where the caller has them (the chat's `working` line does not).
 */
export function toolWords(tool: string, input = "{}"): string {
  const name = tool.trim()
  if (!name) return GENERIC_STEP
  if (BUILD_TOOLS.has(name)) return toolStep({ tool: name, summary: "", ok: true }) ?? BUILD_QUIET[name] ?? GENERIC_STEP
  return toolStepLabel(name, input, NO_NAMES)
}

const SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/
const PATH = /(?:^|\s)((?:sections|blocks|templates|snippets|layout|assets|config)\/[\w./-]+|[\w-]+\.(?:storelib|liquid|json|css|js))(?=\s|$|[.,:;])/
const CALL_ID = /^(?:call|toolu|tool|run|msg|step)[_-][A-Za-z0-9_-]{6,}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Whether a label is an identifier rather than words. */
export function looksInternal(text: string): boolean {
  const t = text.trim()
  return SNAKE.test(t) || CALL_ID.test(t) || UUID.test(t) || /^[\[{]/.test(t)
}

/**
 * A label, safe to show. Words are kept as they are (trimmed, one line, at
 * most 120 characters). "write_file sections/ai_hero.storelib" is the
 * tool worded; a bare identifier is the generic step.
 */
export function plainLabel(raw: unknown): string {
  if (typeof raw !== "string") return ""
  const text = raw.replace(/\s+/g, " ").trim()
  if (!text) return ""
  const [head, ...rest] = text.split(" ")
  /* A tool's own summary: its name, snake or spaced, then what it was called with. */
  if (SNAKE.test(head)) {
    const path = PATH.exec(rest.join(" "))
    if (BUILD_TOOLS.has(head)) return toolStep({ tool: head, summary: `${head.replace(/_/g, " ")} ${rest.join(" ")}`.trim(), ok: true }) ?? BUILD_QUIET[head] ?? GENERIC_STEP
    const worded = toolWords(head)
    return path && worded === GENERIC_STEP ? `Working on the ${componentName(path[1])} section` : worded
  }
  if (looksInternal(text)) return GENERIC_STEP
  const path = PATH.exec(text)
  /* A full path in a sentence is named: "Writing sections/ai_hero.storelib" reads "Writing the hero section". A bare file name is how the chat names a code file, and stays. */
  const said = path && path[1].includes("/") ? text.replace(path[1], `the ${componentName(path[1])} section`) : text
  return said.length > 120 ? `${said.slice(0, 117).trimEnd()}...` : said
}

/* ── how a run ended ───────────────────────────────────────────────────── */

export type RunStatus = "working" | "done" | "no_change" | "partial" | "failed" | "stopped" | "unknown"

const STATUS: Record<string, RunStatus> = {
  done: "done",
  complete: "done",
  completed: "done",
  succeeded: "done",
  success: "done",
  ok: "done",
  changed: "done",
  no_change: "no_change",
  nochange: "no_change",
  no_changes: "no_change",
  unchanged: "no_change",
  noop: "no_change",
  no_op: "no_change",
  nothing_changed: "no_change",
  partial: "partial",
  partly: "partial",
  incomplete: "partial",
  failed: "failed",
  failure: "failed",
  error: "failed",
  errored: "failed",
  refused: "failed",
  timeout: "failed",
  timed_out: "failed",
  stopped: "stopped",
  cancelled: "stopped",
  canceled: "stopped",
  aborted: "stopped",
  interrupted: "stopped",
}

/** The final status a server sent, as one the list knows. Never throws; never guesses success. */
export function endStatus(raw: unknown): Exclude<RunStatus, "working"> {
  if (typeof raw !== "string") return "unknown"
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_")
  const known = STATUS[key]
  return known && known !== "working" ? known : "unknown"
}
