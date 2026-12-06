/** Loop to Track (plainwork): an arrangement in a DAW, a lesson frame, before and after, the 128 bar map, the logo, the mark and the sample products. Nothing here is a screenshot of a real program: the window is drawn. */
import { join } from "node:path"
import { render, doc } from "./render.mjs"

const F = ["Archivo:wght@500;600;700;800", "IBM+Plex+Sans:wght@400;500;600", "IBM+Plex+Mono:wght@400;500;600"]
const C = { paper: "#f1efe9", ink: "#151515", orange: "#ff5a1f", win: "#26272a", lane: "#2e2f33", lane2: "#2a2b2e", grid: "#3a3b40", text: "#c9cacf", mute: "#8a8b91" }

/* A seeded random, so every drawing is the same each time. */
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }

/** Tracks: name, colour, midi?, clips as [startBar, endBar] on 128 bars. */
const TRACKS = [
  ["Kick", "#ff8a3d", false, [[1, 17], [33, 65], [81, 121]]],
  ["Clap", "#ffb340", false, [[25, 33], [33, 65], [81, 113]]],
  ["Hats", "#e6d84a", false, [[9, 65], [73, 121]]],
  ["Open hat", "#d9e65a", false, [[41, 65], [89, 113]]],
  ["Perc", "#9fd46b", false, [[33, 65], [89, 113]]],
  ["Bass", "#4fc3c8", true, [[33, 65], [81, 113]]],
  ["Sub", "#36a7b5", true, [[33, 65], [97, 113]]],
  ["Chords", "#6e9cff", true, [[17, 33], [65, 81], [81, 113]]],
  ["Pad", "#8f86ff", true, [[1, 17], [65, 81], [113, 129]]],
  ["Vox chop", "#c38bff", false, [[29, 33], [49, 65], [73, 81], [97, 113]]],
  ["FX", "#ff7aa8", false, [[29, 33], [77, 81], [109, 113], [121, 129]]],
]
const SECTIONS = [["Intro", 1], ["Build", 17], ["Drop", 33], ["Break", 65], ["Drop 2", 81], ["Outro", 113]]

function clipInner(color, midi, wpx, h, r) {
  if (midi) {
    let notes = ""
    const n = Math.max(2, Math.floor(wpx / 7))
    for (let i = 0; i < n; i++) {
      const y = 15 + Math.floor(r() * 5) * ((h - 22) / 5)
      notes += `<i style="position:absolute;left:${(i / n) * 100}%;width:${70 / n}%;top:${y}px;height:2px;background:rgba(0,0,0,.55)"></i>`
    }
    return notes
  }
  let d = `M0 ${h / 2 + 4}`
  const steps = Math.max(8, Math.floor(wpx / 2.2))
  for (let i = 0; i <= steps; i++) { const a = (0.25 + r() * 0.75) * (h - 20) / 2; d += ` L${(i / steps) * 100} ${h / 2 + 4 - a} L${(i / steps) * 100 + 0.4} ${h / 2 + 4 + a}` }
  return `<svg viewBox="0 0 100 ${h}" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%"><path d="${d}" stroke="rgba(0,0,0,.5)" stroke-width="0.35" fill="none" vector-effect="non-scaling-stroke"/></svg>`
}

/** The arrangement window. from/to: the bars in view. */
export function daw({ w, h, from = 1, to = 129, title = "Sunday Loop v14 (arranged).als", tracks = TRACKS, sections = SECTIONS, chrome = true, seed = 7, rowH }) {
  const r = rng(seed)
  const head = Math.round(w * 0.13)
  const top = chrome ? 74 : 30
  const rh = rowH ?? Math.floor((h - top - 10) / tracks.length)
  const span = to - from
  const x = (bar) => ((bar - from) / span) * 100
  const bars = []
  const stepBar = span > 64 ? 8 : span > 24 ? 4 : 1
  for (let b = from; b <= to; b += stepBar) bars.push(b)
  const lanes = tracks.map(([name, col, midi, clips], i) => {
    const cl = clips.filter(([a, b]) => b > from && a < to).map(([a, b]) => {
      const A = Math.max(a, from), B = Math.min(b, to)
      const wpx = ((B - A) / span) * (w - head)
      return `<div style="position:absolute;left:${x(A)}%;width:calc(${x(B) - x(A)}% - 1px);top:2px;bottom:2px;background:${col};border-radius:2px;overflow:hidden"><div style="height:12px;background:rgba(0,0,0,.18);font:500 9px 'IBM Plex Sans';color:rgba(0,0,0,.75);padding:0 4px;white-space:nowrap;overflow:hidden">${name}</div><div style="position:absolute;inset:12px 0 0;background:rgba(255,255,255,.22)">${clipInner(col, midi, wpx, rh - 16, r)}</div></div>`
    }).join("")
    return `<div style="display:flex;height:${rh}px;border-bottom:1px solid #1d1e21"><div style="width:${head}px;flex:none;background:#323337;display:flex;align-items:center;gap:8px;padding:0 10px;border-right:1px solid #1d1e21"><i style="width:4px;align-self:stretch;margin:6px 0;background:${col};border-radius:2px"></i><span style="font:500 ${Math.min(13, rh * 0.32)}px 'IBM Plex Sans';color:${C.text};flex:1">${name}</span><span style="font:500 10px 'IBM Plex Mono';color:${C.mute}">${(-(i * 1.7 + 3)).toFixed(1)}</span></div><div style="position:relative;flex:1;background:${i % 2 ? C.lane2 : C.lane}">${cl}</div></div>`
  }).join("")
  const grid = bars.map((b) => `<i style="position:absolute;top:0;bottom:0;left:${x(b)}%;width:1px;background:${C.grid}"></i>`).join("")
  const ruler = bars.map((b) => `<span style="position:absolute;left:calc(${x(b)}% + 3px);top:3px;font:500 10px 'IBM Plex Mono';color:${C.mute}">${b}</span>`).join("")
  const locs = sections.filter(([, b]) => b >= from && b < to).map(([n, b]) => `<span style="position:absolute;left:${x(b)}%;top:15px;display:flex;align-items:center;gap:4px;font:600 10px 'IBM Plex Sans';color:#111;background:#e8e8e8;padding:1px 6px 1px 4px;border-radius:0 3px 3px 0;white-space:nowrap">&#9656; ${n}</span>`).join("")
  return `<div style="position:absolute;inset:0;background:${C.win};overflow:hidden">
    ${chrome ? `<div style="height:44px;display:flex;align-items:center;gap:14px;padding:0 14px;background:#1d1e21;border-bottom:1px solid #111;font:500 12px 'IBM Plex Mono';color:${C.text}">
      <span style="display:flex;gap:6px"><i style="width:11px;height:11px;border-radius:50%;background:#4a4b50"></i><i style="width:11px;height:11px;border-radius:50%;background:#4a4b50"></i><i style="width:11px;height:11px;border-radius:50%;background:#4a4b50"></i></span>
      <span style="background:#2d2e32;padding:4px 8px;border-radius:3px">124.00</span><span>4 / 4</span>
      <span style="background:#2d2e32;padding:4px 8px;border-radius:3px">&#9654; &nbsp;&#9632; &nbsp;<b style="color:${C.orange}">&#9679;</b></span>
      <span style="background:#2d2e32;padding:4px 8px;border-radius:3px">${from}. 1. 1</span>
      <span style="margin-left:auto;font-family:'IBM Plex Sans';color:${C.mute}">${title}</span></div>` : ""}
    <div style="position:relative;height:${top - (chrome ? 44 : 0)}px;margin-left:${head}px;background:#202124;border-bottom:1px solid #111">${ruler}${locs}</div>
    <div style="position:relative">${lanes}<div style="position:absolute;top:0;bottom:0;left:${head}px;right:0;pointer-events:none;mix-blend-mode:screen;opacity:.35">${grid}</div></div>
  </div>`
}

const base = `body{background:${C.paper};color:${C.ink};font-family:'IBM Plex Sans',sans-serif}`

export async function draw(ROOT) {
  const A = join(ROOT, "theme-packages/materia/templates/plainwork/assets")
  const P = join(ROOT, "scripts/theme-templates/products/plainwork")

  /* Hero: the finished arrangement, in a window on the page's paper. */
  const hero = (w, h, pad = 0.05) => doc(F, `${base}body{background:#e6e2d8}.f{position:absolute;inset:${h * pad}px ${w * pad}px;border-radius:10px;overflow:hidden;box-shadow:0 40px 80px -40px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.25)}`, `<div class="f">${daw({ w: w * (1 - pad * 2), h: h * (1 - pad * 2) })}</div>`)
  await render(doc(F, base, daw({ w: 1600, h: 1200 })), { width: 1600, height: 1200, out: join(A, "plainwork-hero.webp"), fonts: ["500 12px 'IBM Plex Mono'"] })

  /* The lesson's cover: bars 25 to 41 of the reference, with the title as the lesson shows it. */
  const lesson = (w, h) => doc(F, `${base}
    .lt{position:absolute;left:${w * 0.04}px;bottom:${h * 0.07}px;background:${C.paper};padding:${h * 0.03}px ${w * 0.025}px;max-width:62%;box-shadow:0 20px 40px -20px rgba(0,0,0,.6)}
    .lt small{display:block;font:600 ${h * 0.022}px 'IBM Plex Mono';letter-spacing:.06em;color:${C.orange};text-transform:uppercase}
    .lt b{display:block;font:700 ${h * 0.058}px/1.08 'Archivo';letter-spacing:-.01em;margin-top:${h * 0.012}px}
    .mk{position:absolute;border:3px solid ${C.orange};border-radius:4px}`,
    `${daw({ w, h, from: 17, to: 49, chrome: true, title: "Lesson 2.3 reference map.als", seed: 3 })}
    <div class="mk" style="left:${w * 0.13 + (w * 0.87) * (12 / 32) - 4}px;top:${74 - 4}px;width:${(w * 0.87) * (8 / 32) + 8}px;bottom:${h * 0.02}px"></div>
    <div class="lt"><small>Module 2 · Lesson 3 · 12 min</small><b>Map a reference track, bar by bar</b></div>`)
  await render(lesson(1600, 900), { width: 1600, height: 900, out: join(A, "plainwork-table.webp") })

  /* Before and after: the loop you have, the track you finish. */
  const loopOnly = TRACKS.map(([n, c, m]) => [n, c, m, [[1, 9]]])
  const ba = (w, h) => doc(F, `${base}
    .p{position:absolute;left:${w * 0.05}px;right:${w * 0.05}px;border-radius:8px;overflow:hidden;box-shadow:0 24px 50px -28px rgba(0,0,0,.6)}
    .l{position:absolute;left:${w * 0.05}px;font:700 ${h * 0.034}px 'Archivo';letter-spacing:-.01em}.l span{font:500 ${h * 0.022}px 'IBM Plex Mono';color:#6a675f;margin-left:12px;letter-spacing:0}`,
    `<div class="l" style="top:${h * 0.045}px">Before <span>8 bars, played 400 times</span></div>
     <div class="p" style="top:${h * 0.11}px;height:${h * 0.33}px">${daw({ w: w * 0.9, h: h * 0.33, chrome: false, tracks: loopOnly, sections: [["Loop", 1]], seed: 5 })}</div>
     <div class="l" style="top:${h * 0.5}px">After <span>128 bars, 4:08, six sections</span></div>
     <div class="p" style="top:${h * 0.565}px;height:${h * 0.39}px">${daw({ w: w * 0.9, h: h * 0.39, chrome: false, seed: 9 })}</div>`)
  await render(ba(1400, 1400), { width: 1400, height: 1400, out: join(A, "plainwork-portfolio.webp") })

  /* The free download: the 128 bar map, printed. */
  const rows = [["Intro", "1 to 16", "Kick, hats, a filtered chord", "DJs mix in here. Keep it to drums for 16 bars"], ["Build", "17 to 32", "Chords open up, clap at 25", "Take the kick out at 29. Riser on the last 4"], ["Drop", "33 to 64", "Bass, full drums, vox chop at 49", "Change one thing every 8 bars"], ["Break", "65 to 80", "Chords alone, then the vocal", "Remove the kick and bass. Something new appears"], ["Drop 2", "81 to 112", "Everything, plus one new part", "Not a copy of drop 1: swap the hat, move the chop"], ["Outro", "113 to 128", "Drums and FX", "Mirror the intro so the next track can come in"]]
  const map = (w, h) => doc(F, `${base}body{background:#d9d4c8}
    .sh{position:absolute;inset:${h * 0.07}px ${w * 0.08}px;background:#fffdf8;padding:${h * 0.07}px ${w * 0.06}px;box-shadow:0 30px 60px -30px rgba(0,0,0,.4);transform:rotate(-.7deg)}
    .k{font:600 ${h * 0.022}px 'IBM Plex Mono';color:${C.orange};letter-spacing:.06em;text-transform:uppercase}
    h2{font:800 ${h * 0.07}px/1 'Archivo';letter-spacing:-.02em;margin:${h * 0.015}px 0 ${h * 0.04}px}
    table{width:100%;border-collapse:collapse;font-size:${h * 0.021}px}td{padding:${h * 0.016}px 8px;border-top:1px solid #ddd6c8;vertical-align:top;line-height:1.35}
    td:first-child{font:700 ${h * 0.024}px 'Archivo';width:15%}td:nth-child(2){font:500 ${h * 0.019}px 'IBM Plex Mono';width:14%;color:#6a675f}td:last-child{color:#555}
    .bar{display:flex;height:${h * 0.03}px;margin:0 0 ${h * 0.03}px}.bar i{display:block;border-right:2px solid #fffdf8}`,
    `<div class="sh"><div class="k">Loop to Track · Free download</div><h2>The 128 bar map</h2>
    <div class="bar">${[["#ff8a3d", 16], ["#ffb340", 16], ["#4fc3c8", 32], ["#6e9cff", 16], ["#c38bff", 32], ["#9fd46b", 16]].map(([c, n]) => `<i style="background:${c};width:${(n / 128) * 100}%"></i>`).join("")}</div>
    <table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table></div>`)
  await render(map(1500, 1000), { width: 1500, height: 1000, out: join(A, "plainwork-cafe.webp") })

  /* Logo and mark. */
  const mark = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 40 40"><rect width="40" height="40" rx="8" fill="${C.ink}"/><rect x="7" y="10" width="7" height="5" rx="1" fill="${C.orange}"/><rect x="7" y="17.5" width="13" height="5" rx="1" fill="#f1efe9"/><rect x="7" y="25" width="26" height="5" rx="1" fill="#f1efe9"/></svg>`
  await render(doc(F, `body{background:transparent;display:flex;align-items:center;gap:26px;padding:0 10px}b{font:800 92px 'Archivo';color:${C.ink};letter-spacing:-.03em}`, `${mark(116)}<b>Loop to Track</b>`), { width: 940, height: 160, out: join(A, "plainwork-logo.webp"), quality: 95, transparent: true })
  await render(doc(F, "body{background:transparent;display:grid;place-items:center}", mark(500)), { width: 512, height: 512, out: join(A, "plainwork-mark.webp"), quality: 95, transparent: true })

  /* Sample products and post pictures. */
  const cover = (k, t, s, bg, fg, art = "") => doc(F, `${base}body{background:${bg};color:${fg}}
    .c{position:absolute;inset:0;padding:9% 8%;display:flex;flex-direction:column}.k{font:600 22px 'IBM Plex Mono';letter-spacing:.06em;text-transform:uppercase;color:${C.orange}}
    h3{font:800 92px/0.98 'Archivo';letter-spacing:-.03em;margin:auto 0 22px}p{font-size:25px;line-height:1.45;margin:0;opacity:.85;max-width:90%}
    .art{position:absolute;left:8%;right:8%;top:15%;height:43.5%;border-radius:6px;overflow:hidden}`, `<div class="c"><div class="k">${k}</div>${art ? `<div class="art">${art}</div>` : ""}<h3>${t}</h3><p>${s}</p></div>`)
  await render(cover("Self paced · 34 lessons", "Loop to Track", "Arranging in Ableton Live, from an 8 bar loop to a finished track. 5 hours 10 minutes.", C.ink, "#f1efe9", daw({ w: 907, h: 470, chrome: false, seed: 11 })), { width: 1080, height: 1080, out: join(P, "plainwork-course.webp") })
  await render(cover("Ableton Live 11 and 12", "Lesson<br>project files", "The six Live sets from the lessons, with every sample and preset, so you can take each arrangement apart.", "#2b2c30", "#f1efe9", daw({ w: 756, h: 405, chrome: false, seed: 4, from: 25, to: 57 })), { width: 900, height: 1125, out: join(P, "plainwork-templates.webp") })
  await render(cover("Free download", "The 128<br>bar map", "One page: six sections, what comes in and what goes out, for house, garage and techno.", "#fffdf8", C.ink), { width: 900, height: 1125, out: join(P, "plainwork-rate.webp") })
  await render(cover("1 track, 20 minutes", "Track<br>feedback", "Send a bounce and the Live set. Callum records 20 minutes of notes on your arrangement within a week.", C.orange, C.ink), { width: 900, height: 1125, out: join(P, "plainwork-review.webp") })
  await render(hero(900, 1125, 0.06), { width: 900, height: 1125, out: join(P, "plainwork-course-syllabus.webp") })
  await render(lesson(1500, 1000), { width: 1500, height: 1000, out: join(P, "plainwork-post-quiet-month.webp") })
  await render(ba(1500, 1000).replace(/<\/body>/, "</body>"), { width: 1500, height: 1000, out: join(P, "plainwork-post-rate.webp") })
  await render(map(1500, 1000), { width: 1500, height: 1000, out: join(P, "plainwork-post-follow-up.webp") })
}
