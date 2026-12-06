/**
 * Wave 20: the owner asked for three templates without stock looking
 * pictures. Their pictures are drawn here instead: slides, a line sheet, a
 * worksheet, a DAW arrangement, record sleeves and pack covers.
 *
 *   node scripts/theme-templates/draw-w20/draw.mjs [vslhigh] [plainwork] [linkbio]
 */
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { done } from "./render.mjs"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..")
const want = process.argv.slice(2)
for (const t of ["vslhigh", "plainwork", "linkbio"]) {
  if (want.length && !want.includes(t)) continue
  const { draw } = await import(`./${t}.mjs`)
  await draw(ROOT)
}
await done()
