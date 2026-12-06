/**
 * ===========================================================================
 *  THE RUN'S QUESTION, MEASURED (round 31)
 * ===========================================================================
 * The real QuestionChoices, mounted by scripts/render-ask-question-r31.tsx in
 * headless Chromium with the app's stylesheet, at the thread's width on a
 * desktop (400), a phone (390) and the narrowest phone (360):
 *
 *   SKIP       every open question has "You decide" after its answers; an
 *              offer under a written section has none
 *   ONE TAP    a press on it sends exactly "You decide", once, and the card
 *              is then answered: every control disabled, the skip drawn as
 *              the one chosen
 *   SIZE       on a phone every control is at least 44px tall; on a desktop
 *              the skip is as tall as an answer beside it
 *   FITS       nothing is wider than its card and nothing scrolls sideways,
 *              with answers long enough to wrap
 *   QUIET      the skip has no border of its own and is not drawn as a
 *              choice: its text is the muted grey, the answers' the ink
 *
 *   node scripts/check-ask-question-r31.mjs      (PROBE_CSS=source without a build; SHOTS=dir for the pictures)
 *
 * Exits 1 when a number is out of bounds, and says which.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { appCss, interFaces } from "./probe-css.mjs"

const root = process.cwd()
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
const SHOTS = process.env.SHOTS || join(root, "scripts/.ask-question-r31-shots")
const ENTRY = process.env.ENTRY || join(root, "scripts/render-ask-question-r31.tsx")
const TAG = process.env.TAG || "after"
/* An older copy of the card has no skip: SKIP=0 measures it for the before pictures. */
const EXPECT_SKIP = process.env.SKIP !== "0"
if (!existsSync(CHROMIUM)) {
  console.error(`\nNo browser at ${CHROMIUM}.\n`)
  process.exit(1)
}
let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got)})`}`)
  if (!ok) broken++
}

const stubs = join(root, ".ask-question-r31-probe")
mkdirSync(stubs, { recursive: true })
mkdirSync(SHOTS, { recursive: true })
const css = await appCss(root)
const inter = interFaces(root)
const { build } = await import("esbuild")
await build({
  entryPoints: [ENTRY],
  bundle: true,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": ".", ...(process.env.PARTS ? { "@/components/website-builder/ask-parts": process.env.PARTS } : {}) },
  loader: { ".css": "empty" },
  outfile: join(stubs, "app.js"),
  logLevel: "error",
  absWorkingDir: root,
  nodePaths: [join(root, "node_modules")],
})
writeFileSync(
  join(stubs, "index.html"),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${inter}</style><style>${css}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#f8f9fa}</style></head><body><div id="root"></div><script>${readFileSync(join(stubs, "app.js"), "utf8").replace(/<\/script/g, "<\\/script")}</script></body></html>`,
)
const url = `file://${join(stubs, "index.html")}`

const browser = await puppeteer.launch({ executablePath: CHROMIUM, headless: true, args: ["--no-sandbox", "--disable-gpu"] })
try {
  for (const view of [
    { name: "desktop", width: 400, phone: false },
    { name: "phone", width: 390, phone: true },
    { name: "narrow", width: 360, phone: true },
  ]) {
    console.log(`\n${view.name} (${view.width}px)`)
    const page = await browser.newPage()
    await page.setViewport({ width: view.width, height: 900, deviceScaleFactor: 2 })
    await page.goto(`${url}${view.phone ? "?phone" : ""}`)
    await page.waitForSelector("#offer [data-ask-option]")
    const read = () =>
      page.evaluate(() => {
        const box = (el) => {
          const r = el.getBoundingClientRect()
          return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, right: r.right, top: Math.round(r.top) }
        }
        const out = {}
        for (const card of document.querySelectorAll("[data-card]")) {
          const skip = card.querySelector("[data-ask-skip]")
          const options = [...card.querySelectorAll("[data-ask-option]")]
          const cardRight = card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight)
          const all = [...options, ...(skip ? [skip] : [])]
          out[card.id] = {
            state: card.querySelector("[data-ask-question]")?.getAttribute("data-ask-question"),
            skip: skip ? { ...box(skip), text: skip.textContent, disabled: skip.disabled, picked: skip.hasAttribute("data-picked"), border: getComputedStyle(skip).borderTopColor, color: getComputedStyle(skip).color, bg: getComputedStyle(skip).backgroundColor } : null,
            options: options.map((o) => ({ ...box(o), disabled: o.disabled, picked: o.hasAttribute("data-picked"), color: getComputedStyle(o).color })),
            over: all.filter((el) => el.getBoundingClientRect().right > cardRight + 0.5).length,
            lastIsSkip: !!skip && all[all.length - 1] === skip,
          }
        }
        out.sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth
        return out
      })
    const before = await read()
    await page.screenshot({ path: join(SHOTS, `question-${TAG}-${view.name}-${view.width}.png`), fullPage: true })
    expect(before.sideways <= 0, "nothing scrolls sideways", before.sideways)
    for (const id of ["open", "long", "picked", "skipped", "typed", "offer"]) expect(before[id].over === 0, `#${id}: every control is inside its card`, before[id].over)
    if (!EXPECT_SKIP) {
      expect(before.open.skip === null, "(older card) an open question has no way past it but to pick or type", before.open.skip)
      await page.close()
      continue
    }
    expect(!!before.open.skip && before.open.lastIsSkip, "an open question ends with You decide", before.open.skip?.text)
    expect(!!before.long.skip, "so does one whose answers wrap")
    expect(before.offer.skip === null, "an offer under a written section has none")
    expect(before.picked.skip === null && before.typed.skip === null, "a question answered another way no longer offers it")
    expect(!!before.skipped.skip && before.skipped.skip.picked && before.skipped.skip.disabled, "a skipped question shows You decide as the one chosen", before.skipped.skip)
    expect(before.skipped.options.every((o) => o.disabled && !o.picked), "and none of its answers as chosen")
    const skip = before.open.skip
    expect(skip.border === "rgba(0, 0, 0, 0)" && skip.bg === "rgba(0, 0, 0, 0)", "it has no border or fill of its own", { border: skip.border, bg: skip.bg })
    expect(skip.color === "rgb(107, 114, 128)" && before.open.options.every((o) => o.color === "rgb(26, 26, 46)"), "its text is the muted grey, the answers' the ink", skip.color)
    if (view.phone) {
      const heights = [...before.open.options, before.open.skip, ...before.long.options, before.long.skip].map((b) => b.h)
      expect(heights.every((h) => h >= 44), "every control is at least 44px tall", Math.min(...heights))
    } else {
      expect(Math.abs(skip.h - before.open.options[0].h) <= 0.5, "it is as tall as an answer", { skip: skip.h, answer: before.open.options[0].h })
    }
    await page.click("#open [data-ask-skip]")
    await page.waitForSelector('#open [data-ask-question="answered"]')
    const after = await read()
    const sent = await page.evaluate(() => window.__answers)
    expect(sent.length === 1 && sent[0] === "You decide", "one press sends exactly You decide, once", sent)
    expect(after.open.skip?.picked && after.open.skip.disabled && after.open.options.every((o) => o.disabled), "and the card is answered: nothing left to press")
    await page.close()
  }
} finally {
  await browser.close()
  rmSync(stubs, { recursive: true, force: true })
}
console.log(broken ? `\n${broken} out of bounds\n` : "\nall within bounds\n")
process.exit(broken ? 1 : 0)
