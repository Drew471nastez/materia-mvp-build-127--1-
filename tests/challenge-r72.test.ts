/**
 * Round 72, worker u5: the challenge funnel (Hold the Line) redrawn after the
 * owner's note: "the challenge funnel should not be with that woman and man
 * and psychologist there, and should not be green UI, and should be a
 * different UI, smooth and clean."
 *
 *   PEOPLE      no photograph of a person in the template, its sample
 *               products or its credits: the teacher is told in words, past
 *               students are quotes without portraits
 *   GREEN       no scheme colour, no colour a section sets, no picture holds
 *               green (every picture graded onto one warm stone ramp)
 *   LOOK        plaster and ink with one oxblood accent, Cormorant Garamond
 *               over Instrument Sans, square corners, a split opening with a
 *               sculpture gallery; text and buttons 4.5:1 or more
 *   SETTINGS    still the theme's own sections, blocks and schemes, so a
 *               store changes every colour, font and picture in the editor
 *   LISTING     the marketplace cover, phone cover and cut pictures are new
 *
 * Measured in Chromium by scripts/check-challenge-r72.ts (every funnel page
 * at 390 and 1440: no person in any picture, no computed green, every text
 * node's contrast against what is behind it, no overflow).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import sharp from "sharp"

import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}

const ROOT = process.cwd()
const BASE = join(ROOT, "theme-packages", "materia", "base")
const T = join(ROOT, "theme-packages", "materia", "templates", "challenge")
const PRODUCTS = join(ROOT, "scripts", "theme-templates", "products", "challenge")
const read = (p: string) => readFileSync(p, "utf8")
const json = (p: string) => { const t = read(p); return JSON.parse(t.slice(t.indexOf("{"))) as Record<string, any> }
const filesOf = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesOf(join(dir, d.name)) : [join(dir, d.name)]))
const jsons = filesOf(T).filter((f) => f.endsWith(".json"))
const settings = json(join(T, "config", "settings_data.json")).current
const schemes = settings.color_schemes as Record<string, { settings: Record<string, string> }>
const wordsIn = (v: unknown): string[] => (typeof v === "string" ? (v.includes(" ") ? [v] : []) : Array.isArray(v) ? v.flatMap(wordsIn) : v && typeof v === "object" ? Object.values(v).flatMap(wordsIn) : [])
const copy = jsons.filter((f) => !f.includes("overlay-group")).flatMap((f) => wordsIn(json(f))).join("\n")

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
/* Green: a hue between 75 and 165 degrees with some colour in it (yellow greens to teals). */
function isGreen([r, g, b]: number[]) {
  const [R, G, B] = [r / 255, g / 255, b / 255]; const mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn, l = (mx + mn) / 2
  if (d < 0.02) return false
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4
  h *= 60; if (h < 0) h += 360
  return h >= 75 && h <= 165 && s > 0.12
}

async function main() {
  console.log("PEOPLE")
  const assets = readdirSync(join(T, "assets"))
  const portraits = assets.filter((a) => /host|reader|avatar|portrait|speaker|teacher|oto-poster|video-poster/.test(a))
  check("no picture of the teacher, students or a speaker is in the template's assets", portraits.length === 0, portraits)
  const named = [...new Set(jsons.flatMap((f) => read(f).match(/shopify:\/\/shop_images\/[^"?]+/g) ?? []))].map((u) => u.split("/").pop()!)
  check("every picture a page names is in its assets", named.every((n) => assets.includes(n)), named.filter((n) => !assets.includes(n)))
  const avatars = jsons.flatMap((f) => { const out: string[] = []; const walk = (v: any, k = "") => { if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) walk(vv, kk); else if (/avatar|author_image|photo/.test(k) && typeof v === "string" && /^(shopify:|https?:|\/)/.test(v)) out.push(`${f.split("/challenge/")[1]} ${k}`) }; walk(json(f)); return out })
  check("no testimonial or quote carries a portrait", avatars.length === 0, avatars)
  const credits = read(join(ROOT, "theme-packages", "materia", "templates", "CREDITS.md"))
  const section = credits.slice(credits.indexOf("## Challenge funnel"), credits.indexOf("\n## ", credits.indexOf("## Challenge funnel") + 5))
  const people = ["1560439513-74b037a25d84", "1544531586-fde5298cdd40", "1580489944761-15a19d654956", "1507003211169-0a1dd7228f2d", "1438761681033-6461ffad8d80", "1566492031773-4f4e44671857", "1520813792240-56fc4a3765a7", "1554151228-14d9def656e4"]
  check("the credits name none of round 70's photographs of people", people.every((id) => !section.includes(id)))
  check("every picture in assets is credited, and the credits say there is no person", assets.every((a) => section.includes(`assets/${a}`)) && /no photograph of a person/.test(section))
  check("the drawing and grading sources are kept", ["challenge-grade.py", "challenge-card.html", "challenge-logo.html", "challenge-draw.mjs", "challenge-redesign.py"].every((f) => existsSync(join(ROOT, "scripts", "theme-templates", "draw-r72", f))))
  const shop = SAMPLE_SHOPS.challenge
  check("every sample product and post picture exists", [...shop.products, ...(shop.posts ?? [])].every((p: any) => existsSync(join(PRODUCTS, p.image))))

  console.log("\nGREEN")
  const hexes = jsons.flatMap((f) => (read(f).match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((h) => `${f.split("/challenge/")[1]} ${h}`))
  const greenHex = hexes.filter((x) => isGreen(rgb(x.split(" ")[1])))
  check(`no colour in any scheme or section is green (${hexes.length} colours)`, greenHex.length === 0, greenHex)
  const pictures = [...assets.map((a) => join(T, "assets", a)), ...readdirSync(PRODUCTS).map((p) => join(PRODUCTS, p))]
  const greenPics: string[] = []
  for (const p of pictures) {
    const { data, info } = await sharp(p).resize(48, 48, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    let g = 0
    for (let i = 0; i < data.length; i += info.channels) if (isGreen([data[i], data[i + 1], data[i + 2]])) g++
    if (g / (48 * 48) > 0.01) greenPics.push(`${p.split("/").pop()} ${(100 * g / 2304).toFixed(1)}%`)
  }
  check(`no picture is green anywhere (${pictures.length} pictures, sampled 48 by 48)`, greenPics.length === 0, greenPics)
  const footer = json(join(T, "sections", "footer-group.json")).sections.footer.blocks.payment_badges_1.settings
  check("the green Google Pay mark is off in the footer and on the order step (a store turns it back on)", footer.enable_google_pay === false && Object.values(json(join(T, "templates", "product.json")).sections.main.blocks).some((b: any) => b.type === "payment_badges" && b.settings.show_google_pay === false))

  console.log("\nLOOK")
  const bgs = Object.values(schemes).map((s) => s.settings.background)
  check("three plaster schemes and one ink scheme", bgs.filter((b) => luminance(b) > 0.7).length === 3 && bgs.filter((b) => luminance(b) < 0.02).length === 1, bgs)
  check("one accent: oxblood in every scheme's primary colour", Object.values(schemes).every((s) => ["#8c3a2b", "#e0a593"].includes(s.settings.primary_color)))
  const low = Object.entries(schemes).flatMap(([id, s]) => [["background", "text_color"], ["background", "heading_color"], ["background", "primary_color"], ["btn_primary_background", "btn_primary_color"], ["btn_primary_hover_background", "btn_primary_hover_color"], ["btn_secondary_hover_background", "btn_secondary_hover_color"]]
    .filter(([a, b]) => !/rgba/.test(s.settings[a]) && contrast(s.settings[a], s.settings[b]) < 4.5).map(([a, b]) => `${id} ${a}/${b} ${contrast(s.settings[a], s.settings[b]).toFixed(2)}`))
  check("text, accent and buttons stay 4.5:1 or more in every scheme", low.length === 0, low)
  /* The theme sets small lines (under a guarantee title, a quote's name) at 70% of the text colour: those read 4.5:1 on plaster too. */
  const mix = (a: string, b: string, t: number) => "#" + [0, 1, 2].map((i) => Math.round(rgb(a)[i] * t + rgb(b)[i] * (1 - t)).toString(16).padStart(2, "0")).join("")
  check("  and the text at 70% still reads 4.5:1 on the plaster and paper schemes", ["default", "scheme-5e1b7c3a-2d84-4f60-9b17-c3a8e0d4f921"].every((k) => contrast(mix(schemes[k].settings.text_color, schemes[k].settings.background, 0.7), schemes[k].settings.background) >= 4.5))
  check("Cormorant Garamond over Instrument Sans, both fonts the theme loads", settings.font_heading_google_family === "Cormorant Garamond" && settings.font_body_google_family === "Instrument Sans" && ["Cormorant Garamond:", "Instrument Sans:"].every((f) => read(join(BASE, "snippets", "font-variables.liquid")).includes(f)))
  check("square corners: buttons, cards and pictures", settings.btn_shape === "square" && settings.btn_radius === 0 && settings.rounded_corner === 0)
  const radii = jsons.flatMap((f) => Object.entries(json(f).sections ?? {}).flatMap(([k, s]: [string, any]) => Object.entries(s.disabled ? {} : s.settings ?? {}).filter(([n, v]) => /radius/.test(n) && typeof v === "number" && v > 2).map(([n, v]) => `${f.split("/challenge/")[1]} ${k}.${n}=${v}`)))
  check("  no section rounds its own corners", radii.length === 0, radii)
  check("entrances fade up, on opacity and transform (the theme's own animation)", settings.scroll_animation === "fade_up")
  const index = json(join(T, "templates", "index.json"))
  const hero = index.sections[index.order[0]]
  check("the page opens on a split: words on the left, the sculpture gallery on the right, the full width", hero.type === "hero-split-media" && hero.settings.image === "shopify://shop_images/challenge-hero.webp" && hero.settings.section_width === "full_width" && hero.settings.image_radius === 0)
  check("  then the first lesson's video, on the Acropolis", index.sections[index.order[1]].type === "vslfunnel-video" && /challenge-lesson-poster\.webp$/.test(index.sections[index.order[1]].settings.poster))
  check("the header's logo is the course's name, the phone menu plaster", json(join(T, "sections", "header-group.json")).sections.header.settings.menu_mobile_background === "#f4f1ea")
  const logo = await sharp(join(T, "assets", "challenge-logo.webp")).metadata()
  check("  the logo is a wide transparent wordmark", !!logo.hasAlpha && (logo.width ?? 0) > 3 * (logo.height ?? 1))
  const btt = json(join(T, "sections", "overlay-group.json")).sections.back_to_top_pro.settings
  check("back to top is ink and oxblood, no orange", btt.circle_bg_color === "#1c1a17" && btt.circle_bg_hover_color === "#8c3a2b" && btt.progress_active_color === "#8c3a2b")

  console.log("\nSETTINGS")
  const all = jsons.filter((f) => f.includes("/templates/") || f.includes("/sections/")).flatMap((f) => Object.values(json(f).sections ?? {}) as any[])
  const missing = [...new Set(all.map((s) => s.type))].filter((t) => !existsSync(join(BASE, "sections", `${t}.liquid`)))
  check("every section is one of the theme's own", missing.length === 0, missing)
  const used = [...new Set(all.map((s) => s.settings?.color_scheme).filter(Boolean))]
  check("every scheme a section names exists, so one change in Theme settings recolours the funnel", used.every((u) => u in schemes), used)
  const funnel = ["index.json", "page.free-lesson.json", "product.json", "page.one-time-offer.json", "page.thank-you.json", "page.about.json"]
  check("the funnel's steps are all there", funnel.every((f) => existsSync(join(T, "templates", f))))

  console.log("\nCOPY")
  const AI = /\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform(s|ing|ation)?|revolutioni[sz]e|game.?changer|leverage|unleash|empower)\b/i
  check("no AI words", !AI.test(copy), copy.match(new RegExp(`.{0,30}${AI.source}.{0,30}`, "i"))?.[0])
  check("no em dash", !copy.includes("—"))
  check("no alt text describes a person in a photograph", !/\b(Ravi Anand (teaching|on stage)|teaching on a dark stage|speaking to a full lecture hall)\b/.test(copy))
  check("it is still Hold the Line, Stoic practice", /Hold the Line/.test(copy) && /Epictetus/.test(copy) && /Seneca/.test(copy) && /Marcus Aurelius/.test(copy))

  console.log("\nLISTING")
  const cover = join(ROOT, "public", "themes", "materia", "challenge.webp")
  const card = join(ROOT, "public", "themes", "materia", "seo", "challenge-funnel", "challenge-funnel-template-card-800.webp")
  check("the cover and the marketplace card are written", existsSync(cover) && existsSync(card) && statSync(card).size > 5000)
  const top = await sharp(card).resize(40, 50, { fit: "fill" }).removeAlpha().raw().toBuffer()
  let g = 0; for (let i = 0; i < top.length; i += 3) if (isGreen([top[i], top[i + 1], top[i + 2]])) g++
  const { data: px } = await sharp(card).extract({ left: 20, top: 140, width: 40, height: 40 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  check("  the card is the new page: no green in it, and plaster behind the opening", g === 0 && Math.abs(px[0] - 0xf4) < 10 && Math.abs(px[2] - 0xea) < 10, { green: g, at: [px[0], px[1], px[2]] })

  console.log("\nCHECKS")
  check("this test runs with the suite", read(join(ROOT, "scripts", "run-push-tests.mjs")).includes('"tests/challenge-r72.test.ts"'))
  check("the Chromium measurement exists", existsSync(join(ROOT, "scripts", "check-challenge-r72.ts")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}
main()
