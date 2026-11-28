import { importTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { answer } from "../lib/storelib-theme/compat/site"
async function main() {
  const t0 = Date.now()
  const imp = await importTemplate("materia/creator")
  console.log("import", Date.now() - t0, Object.keys(imp.theme.settings).slice(0, 20))
  const s = imp.theme.settings as Record<string, unknown>
  console.log(typeof s.shopify, s.shopify && Object.keys(s.shopify as object).length)
  const built = auditSite(imp, "creator", false)
  const t1 = Date.now()
  const out = await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
  console.log("render", Date.now() - t1, out.status, String(out.body).length)
}
main()
