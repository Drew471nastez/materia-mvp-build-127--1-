/*
  Materia's layout as one text (round 75).

  The owner's export of round 75 split layout/theme.liquid into snippets
  (head-guards, head-meta, head-performance, head-stylesheets,
  theme-styles-variables, head-late-styles, head-scripts, body-start,
  count-bubbles, body-overlays, body-end). Tests that pin what the layout
  prints read it here: the layout with each of those snippets put back where
  it is rendered, so a pin holds wherever the export moved the code.
*/
import { readFileSync } from "node:fs"
import { join } from "node:path"

export const LAYOUT_SNIPPETS = [
  "head-guards",
  "head-meta",
  "head-performance",
  "head-stylesheets",
  "theme-styles-variables",
  "head-late-styles",
  "head-scripts",
  "body-start",
  "count-bubbles",
  "body-overlays",
  "body-end",
] as const

/** Inlines the layout snippets into a layout's text, reading each from `snippet(name)`. */
export function inlineLayout(layout: string, snippet: (name: string) => string): string {
  return layout.replace(/\{%-?\s*render '([a-z-]+)'[^%]*-?%\}/g, (tag, name: string) =>
    (LAYOUT_SNIPPETS as readonly string[]).includes(name) ? snippet(name) : tag,
  )
}

/** layout/theme.liquid of a theme folder (default: Materia's base), its layout snippets inlined. */
export function materiaLayout(root = join(process.cwd(), "theme-packages", "materia", "base")): string {
  const read = (p: string) => readFileSync(join(root, p), "utf8")
  return inlineLayout(read("layout/theme.liquid"), (name) => read(`snippets/${name}.liquid`))
}
