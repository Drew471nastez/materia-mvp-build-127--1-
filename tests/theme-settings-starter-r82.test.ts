/**
 * ===========================================================================
 *  ROUND 82: STARTER CONTENT, ITS OWN TAB, ABOVE GENERAL
 * ===========================================================================
 *   npx tsx tests/theme-settings-starter-r82.test.ts
 *
 * The owner: in Theme settings, starter content is its own tab, called
 * Starter content, listed above General. Materia's settings_schema.json has
 * had that group first since round 74, but a website made before round 72
 * keeps the file it was made with, where the demo pictures switch sits in
 * General under a "Starter content" heading. The editor's list now gathers
 * starter content into one group, first, whatever file the website has
 * (lib/storelib-theme/platform-settings.ts, starterContentFirst). Every id
 * and value stays as it is: only the list the editor draws changes.
 *
 * Browser half: scripts/check-theme-settings-starter-r82.mjs.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { buildSettingsPanel } from "@/lib/storelib-theme/compat/schema-sync"
import { STARTER_GROUP, compatThemeGroups, declaredIds, starterContentFirst, type PanelGroup } from "@/lib/storelib-theme/platform-settings"
import type { SchemaField } from "@/lib/website-builder/types"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")
const f = (type: string, id: string, label: string) => ({ type, id, label }) as SchemaField
const names = (gs: PanelGroup[]) => gs.map((g) => g.name)
const ids = (g: PanelGroup | undefined) => (g?.settings ?? []).map((s) => s.id)
const labels = (g: PanelGroup | undefined) => (g?.settings ?? []).map((s) => s.label)

console.log("\nMateria as it ships: Starter content first, as the file has it\n")
{
  const data = read("theme-packages/materia/base/config/settings_data.json")
  const values = JSON.parse(data.slice(data.indexOf("{"))).current
  const built = buildSettingsPanel(read("theme-packages/materia/base/config/settings_schema.json"), values, (v, fb) => (typeof v === "string" ? v : fb))
  const panel = JSON.parse(built.ok ? built.panel : "[]") as PanelGroup[]
  const shown = compatThemeGroups(panel)
  check("Starter content is the first row, General the second", shown[0]?.name === STARTER_GROUP && shown[1]?.name === "General", names(shown).slice(0, 3))
  check("it holds the demo pictures switch", JSON.stringify(ids(shown[0])) === JSON.stringify(["show_demo_pictures"]), ids(shown[0]))
  check("every other group as the file has it, in its order", JSON.stringify(names(shown).slice(1, panel.length)) === JSON.stringify(names(panel).slice(1)))
  const have = declaredIds(shown)
  check("every setting of the file is still listed", [...declaredIds(panel)].every((id) => have.has(id)))
}

console.log("\nA website made before round 72: the switch in General, under a Starter content heading\n")
{
  const old: PanelGroup[] = [
    { name: "General", settings: [f("header", "hdr_1", "Favicon"), f("image_picker", "favicon", "Favicon"), f("header", "hdr_3", "Starter content"), f("checkbox", "show_demo_pictures", "Show demo pictures"), f("header", "hdr_5", "Store information"), f("text", "store_email", "Store email")] },
    { name: "Typography", settings: [f("font_picker", "type_body_font", "Body")] },
  ]
  const shown = starterContentFirst(old)
  check("Starter content is listed first, above General", JSON.stringify(names(shown)) === JSON.stringify([STARTER_GROUP, "General", "Typography"]), names(shown))
  check("it holds the switch, without the heading its name already says", JSON.stringify(ids(shown[0])) === JSON.stringify(["show_demo_pictures"]), ids(shown[0]))
  check("General keeps everything else, and no Starter content heading", JSON.stringify(labels(shown[1])) === JSON.stringify(["Favicon", "Favicon", "Store information", "Store email"]), labels(shown[1]))
  check("the switch is the same object: id, label, default and info as the file has them", shown[0].settings[0] === old[0].settings[3])
  check("the file's own groups are not changed", old[0].settings.length === 6)
  const valued = (gs: PanelGroup[]) => JSON.stringify(gs.flatMap((g) => g.settings).filter((s) => s.type !== "header").map((s) => s.id).sort())
  check("every setting that holds a value, before and after (only the heading goes)", valued(old) === valued(shown) && !declaredIds(shown).has("hdr_3"))
}

console.log("\nThe switch on its own somewhere else, and a theme with none\n")
{
  const loose: PanelGroup[] = [
    { name: "General", settings: [f("header", "hdr_1", "Demo"), f("checkbox", "show_demo_pictures", "Show demo pictures"), f("header", "hdr_2", "Favicon"), f("image_picker", "favicon", "Favicon")] },
  ]
  const shown = starterContentFirst(loose)
  check("moved to Starter content, first", shown[0]?.name === STARTER_GROUP && ids(shown[0]).join() === "show_demo_pictures", names(shown))
  check("a heading left with nothing under it goes with it", JSON.stringify(labels(shown[1])) === JSON.stringify(["Favicon", "Favicon"]), labels(shown[1]))

  const alone: PanelGroup[] = [{ name: "Demo", settings: [f("checkbox", "show_demo_pictures", "Show demo pictures")] }, { name: "General", settings: [f("text", "a", "A")] }]
  check("a group emptied by the move is not listed", JSON.stringify(names(starterContentFirst(alone))) === JSON.stringify([STARTER_GROUP, "General"]), names(starterContentFirst(alone)))

  const late: PanelGroup[] = [{ name: "General", settings: [f("text", "a", "A")] }, { name: "starter content", settings: [f("checkbox", "enable_demo_images", "Demo images")] }]
  check("a theme's own Starter content group, wherever it is, is listed first", JSON.stringify(names(starterContentFirst(late))) === JSON.stringify([STARTER_GROUP, "General"]), names(starterContentFirst(late)))

  const none: PanelGroup[] = [{ name: "General", settings: [f("text", "a", "A")] }, { name: "Colors", settings: [f("color", "c", "C")] }]
  check("a theme with no starter content: no Starter content row", JSON.stringify(names(compatThemeGroups(none)).slice(0, 2)) === JSON.stringify(["General", "Colors"]))
  const empty: PanelGroup[] = [{ name: "Starter content", settings: [] }, ...none]
  check("an empty Starter content group is not listed", !names(starterContentFirst(empty)).includes(STARTER_GROUP), names(starterContentFirst(empty)))
}

console.log("\nThe editor draws the name in the creator's language\n")
{
  const ui = read("components/website-builder/compat/compat-theme-settings.tsx")
  check("the row and the group's back row both read groupLabel", /\{groupLabel\(g\.name\)\}/.test(ui) && /back\(groupLabel\(group\.name\)/.test(ui))
  check("groupLabel writes Starter content through tt", /name === STARTER_GROUP \? tt\("Starter content"\)/.test(ui))
  for (const lang of ["de", "es", "fr", "it", "pl", "pt-BR"]) {
    check(`${lang} has Starter content`, /\n "Starter content": "[^"]+",\n/.test(read(`lib/i18n/catalog/${lang}.ts`)))
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
