import { importTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { writeFileSync } from "node:fs"
void (async () => {
  const t = process.env.T ?? "creator"
  const imported = await importTemplate(`materia/${t}`)
  const b = auditSite(imported, t, false, { own: true })
  const patch = JSON.parse(process.env.P ?? "{}")
  for (const p of Object.values(b.site.pages as unknown as Record<string, { type: string; settings: Record<string, unknown> }[]>)) for (const s of p) if (s.type === "theme-header") s.settings = { ...s.settings, ...patch }
  const out = await answer(b.site, { method: "GET", path: process.env.PATH_ ?? "/", query: new URLSearchParams(), body: null, cart: [] })
  writeFileSync(process.env.OUT ?? "/tmp/claude-0/-home-user-materia-mvp-build-127--1-/147be959-918a-5d75-9be6-62597f3c7a71/scratchpad/r72/u1/out.html", String(out.body))
  process.exit(0)
})()
