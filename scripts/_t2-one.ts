import { importTemplate } from "/home/user/r71-t2/scripts/theme-templates/site"
import { themeOfInstall } from "/home/user/r71-t2/lib/storelib-theme/compat/page"
import { templateOfPage } from "/home/user/r71-t2/lib/storelib-theme/compat/install"
import { sectionMarkup, previewSectionFor, libraryThemeOptions } from "/home/user/r71-t2/components/website-builder/compat/compat-section-preview"
const [tpl, type, preset] = process.argv.slice(2)
async function go() {
const t = await importTemplate(`materia/${tpl}`)
const theme = themeOfInstall(t.files, t.theme.settings, libraryThemeOptions("probe", t.files, () => "probe"))
const page = { template: templateOfPage("home").template, path: "/", designMode: true, host: "", products: [], collections: [], menus: {}, shop: { name: "My store", currency: "USD", moneyFormat: "${{amount}}" }, product: null, collection: null, search: null, pageObject: null, groups: { header: [], footer: [] } } as any
const schema = theme.schemaOf("sections", type) as any
console.log(sectionMarkup(theme, page, previewSectionFor(type, Number(preset ?? 0), schema), t.files, 1200, 800))

}
go()
