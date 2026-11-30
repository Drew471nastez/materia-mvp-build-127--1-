/**
 * ===========================================================================
 *  A SCHEMA WRITTEN ONE SETTING TO A LINE (round 73)
 * ===========================================================================
 * An imported section's `<schema>` is two schemas (the panel's and the
 * theme's own, under "shopify"), and JSON.stringify(schema, null, 2) wrote
 * each option of each setting of each block on lines of their own, indented
 * as deep as they sit. On Materia that indentation was 7.2 MB of the 15.9 MB
 * of schema text a website holds (main-product.storelib: 1.5 MB, of which
 * 0.75 MB spaces and line breaks): stored for every website, read from the
 * database to open the editor, sent, and split into lines and scanned by
 * every reader of the file.
 *
 * Written here as people write schemas by hand: the structure on its own
 * lines, and anything small or flat (a setting, an option, a preset's
 * values) on one line. The same JSON (JSON.parse gives the same value), a
 * third smaller on Materia, and still read one setting per line in the code
 * editor.
 */

/** Below this many characters on one line, a value is written on that line whatever it holds. */
const ONE_LINE = 120

const flat = (v: unknown): boolean => {
  if (v === null || typeof v !== "object") return true
  const items = Array.isArray(v) ? v : Object.values(v as Record<string, unknown>)
  return items.every((x) => x === null || typeof x !== "object" || (Array.isArray(x) && x.every((y) => y === null || typeof y !== "object")))
}

function write(v: unknown, indent: string): string {
  const one = JSON.stringify(v)
  if (one === undefined || flat(v) || one.length + indent.length <= ONE_LINE) return one
  const inner = `${indent}  `
  if (Array.isArray(v)) return `[\n${v.map((x) => `${inner}${write(x, inner) ?? "null"}`).join(",\n")}\n${indent}]`
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined && typeof x !== "function" && typeof x !== "symbol")
  return `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${write(x, inner)}`).join(",\n")}\n${indent}}`
}

/** The schema's JSON, structure on its own lines and each flat or short value on one. JSON.parse gives back the same value. */
export function schemaJsonText(schema: unknown): string {
  return write(schema, "")
}
