import { execFileSync } from "node:child_process"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
void (async () => {
  const ref = process.env.REF
  const imported = await importTemplate("materia/creator", ref ? (files) => { for (const rel of ["sections/header.liquid", "assets/header-layout.css"]) { const key = [...files.keys()].find((k) => k === rel || k.endsWith("/" + rel)); console.log("key", rel, key); if (key) files.set(key, execFileSync("git", ["show", `${ref}:theme-packages/materia/base/${rel}`], { maxBuffer: 1 << 26 })) } } : undefined)
  const b = auditSite(imported, "creator", false, { own: true })
  for (const p of Object.values(b.site.pages as unknown as Record<string, { type: string; settings?: Record<string, unknown> }[]>)) for (const s of p) if (s.type === "theme-header") s.settings = { ...(s.settings ?? {}), ...JSON.parse(process.env.EXTRA ?? "{}") }
  const { base, server } = await serve(b, join("scripts", "theme-templates", "products", "creator"))
  const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 })
  await page.goto(base + "/", { waitUntil: "load" })
  console.log(await page.evaluate(() => { const s = document.querySelector("header.header")!.closest(".shopify-section")!; const cs = getComputedStyle(s); return ["--hs-logo-need", "--hs-row1-h", "--hs-logo-ratio", "--hs-logo-width", "--header-bar-height", "--header-height-desktop"].map((n) => n + "=" + cs.getPropertyValue(n)).join(" ") + " h=" + document.querySelector("header.header")!.getBoundingClientRect().height }))
  await browser.close(); server.close(); process.exit(0)
})()
