/**
 * Round 75: Add block's previews drawn at the width the block really has.
 *
 * The owner: "why do some block previews have so much width, unusual width,
 * bad, not representing the real preview." In an imported theme (Materia
 * among them) a block was drawn alone into the preview frame's <main>, at the
 * page's whole width (1134 at 1440), then scaled to a 410px card: Delivery &
 * warranty pills were a 28px strip with 4.7px text in a 450 by 255 card,
 * Sale countdown an orange bar with 3.5px text.
 *
 *   PLACE   the block is put into its section as the section is now, among
 *           the blocks of its level, so the info column lays it out
 *   CARD    on a computer the card is the block's size (120 by 64 at least),
 *           a block wider than the room takes the room's whole width
 *   NOTES   an icon or "Nothing to show yet" sits on a modest card
 *
 * scripts/check-block-previews-r75.mjs measures every block in the real
 * editor: the width it is laid out at, the scale, the smallest text on screen
 * and how much of the card is empty.
 *
 * Run with:  npm run test:push
 */
import { readFileSync } from "node:fs"
import { PICKER_SIZE, fallbackBlockWidth, fitPreview, previewStrip } from "@/lib/website-builder/block-picker"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    failures.push(label)
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `   ${JSON.stringify(detail).slice(0, 400)}`}`)
  }
}
const code = (p: string) => readFileSync(p, "utf8")
const PICKER = "components/website-builder/editor/block-picker.tsx"

console.log("\nThe card is the block's size (a computer)")
{
  const room = previewStrip({ w: 498, h: 558 }, 24, PICKER_SIZE.inset, 0, 0.5, true)
  check("as wide as the canvas allows, down to 120 by 64", room.w === 450 && room.minW === 120 && room.minH === 64 && room.maxH === 510, room)
  /* The owner's pills, in Materia's info column (396 wide at 1440), one line 28 tall. */
  const pills = fitPreview({ x: 700, y: 400, w: 396, h: 28 }, { w: 1134, h: 900 }, room, 16)
  check("a row of pills in its column: its own size", pills.scale === 1, pills)
  check("  on a card that holds it, not a strip in a big one", pills.paneW === 450 && pills.paneH === 28 + 32 + 2 * PICKER_SIZE.inset, pills)
  const empty = 1 - (pills.width * pills.height) / (pills.paneW * pills.paneH)
  check("  the card at most 60% empty", empty <= 0.6, { empty })
  /* The same row drawn at the page's width, as it was. */
  const before = fitPreview({ x: 0, y: 0, w: 1134, h: 28 }, { w: 1134, h: 28 }, previewStrip({ w: 498, h: 558 }, 24, 20), 16)
  check("  (drawn at the page's width it was a third of its size, in a half-height card)", before.scale < 0.4 && before.paneH === 255, before)
  const narrow = fitPreview({ x: 100, y: 100, w: 60, h: 20 }, { w: 400, h: 300 }, room, 16)
  check("a narrow block: its own size, in the middle of a card no narrower than 120", narrow.scale === 1 && narrow.paneW === 120 && Math.abs(narrow.left - (narrow.paneW - narrow.width) / 2) < 0.01, narrow)
  const wide = fitPreview({ x: 100, y: 100, w: 560, h: 200 }, { w: 800, h: 500 }, room, 16)
  check("a block wider than the room takes all of it: three quarters of its size, not a third", wide.paneW === 450 && wide.width === 450 && Math.abs(wide.scale - 450 / 592) < 1e-9, wide)
  const tall = fitPreview({ x: 700, y: 100, w: 396, h: 1200 }, { w: 1134, h: 2000 }, room, 16)
  check("a block taller than the room keeps its size and shows its top", tall.scale === 1 && tall.window.y === 84 && Math.abs(tall.height - (510 - 2 * PICKER_SIZE.inset)) < 0.5 && tall.paneH === 510, tall)
  const phone = previewStrip({ w: 390, h: 245 }, 14, 12, 0, 0.62)
  check("a phone keeps the canvas's width, so the list under it never moves", phone.minW === phone.w, phone)
}

console.log("\nThe width a block has where it lands, when nothing can be measured")
{
  check("a product section's info column on a wide page: two fifths, 360 to 560", fallbackBlockWidth("main-product", 1134) === 476 && fallbackBlockWidth("product", 1980) === 560 && fallbackBlockWidth("main-product", 800) === 360)
  check("  a phone's page is the column", fallbackBlockWidth("main-product", 390) === 390)
  check("  a list of products, and any other section, its own width", fallbackBlockWidth("related-products", 1134) === 1134 && fallbackBlockWidth("footer", 1134) === 1134 && fallbackBlockWidth("product-grid", 1134) === 1134)
}

console.log("\nThe block in its section (an imported theme)")
{
  const picker = code(PICKER)
  check("the section as it is is drawn once an opening, and kept", /session\.host = sectionMarkup\(ctx\.theme, page, session\.request\.section as unknown as StoredSection/.test(picker) && /frame\.getAttribute\("data-bp-host"\) !== hostKey/.test(picker))
  check("  each block is put into it, the last one taken out first", /main\.querySelector\("\[data-bp-inserted\]"\)\?\.remove\(\)/.test(picker) && /placeBlock\(main, html, session\.request, fallbackBlockWidth\(session\.request\.section\.type, width\)\)/.test(picker))
  check("  among its level's blocks, at its index, in a wrapper with no box", /\(up && main\.contains\(up\) \? up\.getAttribute\("data-block-id"\) : null\) === want/.test(picker) && /wrap\.style\.display = "contents"/.test(picker) && /seen\[at - 1\]\.after\(wrap\)/.test(picker))
  check("  a level with no block yet: in its parent block; no blocks marked: a box of the fallback width", /parentEl!\.appendChild\(wrap\)/.test(picker) && /wrap\.style\.cssText = `width:\$\{fallback\}px;max-width:100%;margin:0`/.test(picker))
  check("  a block that cannot be drawn alone is still its section drawn whole", /if \(html\) session\.whole\.add\(key\)/.test(picker) && /if \(!html \|\| session\.whole\.has\(key\)\)/.test(picker))
  check("  a new document in the frame holds nothing drawn", /frameRef\.current\?\.removeAttribute\("data-bp-host"\)/.test(picker))
  check("the card is sized by the fit, both ways, from the canvas's room", /pane\.style\.width = `\$\{fit\.paneW\}px`/.test(picker) && /const pw = Math\.max\(1, box\.w\)/.test(picker) && /fitPreview\(shown, \{ w: width, h: stageH \}, box, r \? 16 : 0\)/.test(picker))
  check("an icon or a note on a modest card", /function noteCard\(box: PaneBox\)/.test(picker) && /\.\.\.noteCard\(box\)/.test(picker))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) {
  console.log("\nFailures:")
  for (const f of failures) console.log(`  - ${f}`)
  process.exit(1)
}
