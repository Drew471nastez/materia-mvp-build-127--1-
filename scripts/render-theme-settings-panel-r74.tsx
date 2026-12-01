/**
 * The Theme settings list of an imported theme (compat-theme-settings.tsx),
 * mounted on its own for scripts/check-theme-settings-panel-r74.mjs. The
 * theme's files are what the check put on window.__FILES; a field is drawn
 * as its label, which is enough to see which group holds what.
 */
import { useState } from "react"
import { createRoot } from "react-dom/client"
import { CompatThemeSettings } from "@/components/website-builder/compat/compat-theme-settings"
import type { SchemaField } from "@/lib/website-builder/types"

function Panel() {
  const [open, setOpen] = useState<string | null>((window as unknown as { __OPEN?: string }).__OPEN ?? null)
  return (
    <div style={{ width: "var(--w)", height: "100vh", background: "#fff", borderRight: "1px solid #e5e7eb" }}>
      <CompatThemeSettings
        installId="probe"
        values={(window as unknown as { __VALUES: Record<string, unknown> }).__VALUES}
        open={open}
        onOpen={(name) => setOpen(name === "__back__" ? null : name)}
        onChange={() => {}}
        renderField={(field: SchemaField) =>
          field.type === "header" ? <p className="px-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{String((field as { content?: string; label?: string }).content ?? field.label ?? "")}</p>
            : <div className="flex h-9 items-center px-1 text-[13px]">{field.label ?? field.id}</div>}
        back={(label, onBack) =>
          label === "Theme settings" ? (
            <div className="shrink-0 border-b border-border px-4 py-3">
              <p className="text-sm font-semibold">Theme settings</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Materia&apos;s own settings</p>
            </div>
          ) : (
            <button type="button" onClick={onBack} className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4 text-sm font-semibold">{label}</button>
          )
        }
      />
    </div>
  )
}

createRoot(document.getElementById("app")!).render(<Panel />)
