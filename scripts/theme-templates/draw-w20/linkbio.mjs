/** Theo Marsh (linkbio): a producer's link in bio. Two crops of one real studio photograph (Unsplash, as in Sound packs), and drawn record sleeves and pack covers. */
import { join } from "node:path"
import sharp from "sharp"
import { render, doc } from "./render.mjs"

const F = ["Anton", "Instrument+Sans:wght@400;500;600;700", "IBM+Plex+Mono:wght@400;500"]
const C = { ink: "#141311", sodium: "#ff8a1f", paper: "#f4efe6", grey: "#8d8a84" }
const base = `body{font-family:'Instrument Sans',sans-serif}.a{font-family:'Anton',sans-serif;text-transform:uppercase;letter-spacing:.005em}.m{font-family:'IBM Plex Mono',monospace}`

/** The single's sleeve: street lights going away down a road at night, set in type. */
const kirkgate = (s) => doc(F, `${base}body{background:#0f0e0d;color:${C.paper}}
  .t{position:absolute;left:7%;top:6.5%;right:7%;display:flex;justify-content:space-between;font:500 ${s * 0.024}px 'IBM Plex Mono';letter-spacing:.08em}
  .l{position:absolute;border-radius:50%;background:#ffd9a8}
  .road{position:absolute;left:0;right:0;bottom:0;height:46%;background:linear-gradient(#0f0e0d,#1c1915)}
  h1{position:absolute;left:6%;bottom:5%;margin:0;font:${s * 0.215}px/0.86 'Anton';color:${C.sodium};letter-spacing:-.005em}
  .b{position:absolute;right:7%;bottom:7%;font:500 ${s * 0.022}px 'IBM Plex Mono';text-align:right;line-height:1.5;color:#b9b2a6}`,
  `<div class="road"></div><svg width="${s}" height="${s}" style="position:absolute;inset:0"><g stroke="#3a332b" stroke-width="${s * 0.003}"><line x1="${s * 0.62}" y1="${s * 0.4}" x2="${-s * 0.3}" y2="${s}"/><line x1="${s * 0.62}" y1="${s * 0.4}" x2="${s * 1.4}" y2="${s}"/></g><g stroke="#ff8a1f" stroke-opacity=".5" stroke-width="${s * 0.004}" stroke-dasharray="${s * 0.03} ${s * 0.04}"><line x1="${s * 0.62}" y1="${s * 0.4}" x2="${s * 0.55}" y2="${s}"/></g></svg>${Array.from({ length: 11 }, (_, i) => { const k = Math.pow(0.74, i); const d = s * 0.03 * k + 3; return [-1, 1].map((side) => `<i class="l" style="width:${d}px;height:${d}px;left:${s * 0.62 + side * s * 0.52 * k - d / 2}px;top:${s * 0.4 - s * 0.3 * k - d / 2}px;box-shadow:0 0 ${d * 2.2}px ${d * 0.7}px rgba(255,138,31,.55)"></i>`).join("") }).join("")}
  <div class="t"><span>THEO MARSH</span><span>TM 004</span></div><h1>Kirk<br>gate</h1><div class="b">b/w Low Tide<br>132 BPM</div>`)

/** The drum kit: concrete, sprayed type. */
const drums = (s) => doc(F, `${base}body{background:#9b9892;color:#121110}
  svg{position:absolute;inset:0}
  .t{position:absolute;left:7%;top:7%;font:500 ${s * 0.024}px 'IBM Plex Mono';letter-spacing:.08em}
  h1{position:absolute;left:6%;top:15%;margin:0;font:${s * 0.19}px/0.86 'Anton';text-transform:uppercase}
  .tape{position:absolute;left:6%;bottom:9%;background:${C.sodium};padding:${s * 0.018}px ${s * 0.03}px;font:600 ${s * 0.05}px 'Instrument Sans';transform:rotate(-2deg)}
  .d{position:absolute;right:7%;bottom:9%;text-align:right;font:500 ${s * 0.024}px/1.55 'IBM Plex Mono'}`,
  `<svg width="${s}" height="${s}"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 .4  0 0 0 0 .39  0 0 0 0 .37  0 0 0 .55 0"/></filter><filter id="b"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .2  0 0 0 0 .19  0 0 0 .35 0"/></filter><rect width="100%" height="100%" filter="url(#b)"/><rect width="100%" height="100%" filter="url(#n)"/></svg>
  <div class="t">THEO MARSH · DRUM KIT</div><h1>Wet<br>Concrete</h1><div class="tape">Drums Vol. 2</div><div class="d">214 one shots<br>40 loops<br>130 to 140 BPM</div>`)

/** The record: sleeve with the vinyl half out. */
const vinyl = (w, h, sleeve) => doc(F, `${base}body{background:#e9e4da}
  .rec{position:absolute;width:${h * 0.66}px;height:${h * 0.66}px;left:${w * 0.05 + h * 0.26}px;top:${h * 0.17}px;border-radius:50%;background:repeating-radial-gradient(circle,#161514 0 1.5px,#22201e 1.5px 3px);box-shadow:0 20px 40px -20px rgba(0,0,0,.6)}
  .rec::after{content:"";position:absolute;inset:34%;border-radius:50%;background:${C.sodium}}
  .rec::before{content:"";position:absolute;inset:49%;border-radius:50%;background:#e9e4da;z-index:2}
  .sl{position:absolute;width:${h * 0.72}px;height:${h * 0.72}px;left:${w * 0.05}px;top:${h * 0.14}px;box-shadow:0 30px 50px -24px rgba(0,0,0,.55);overflow:hidden}
  .sl iframe{border:0}`, `<div class="rec"></div><div class="sl"><img src="${sleeve}" style="width:100%;height:100%;display:block"></div>`)

/** A MIDI pack: chords on a piano roll. */
const chords = (s) => { let notes = ""; const r = (i) => [3, 7, 10, 14, 5, 9, 12, 2, 6, 11][i % 10]; for (let bar = 0; bar < 8; bar++) for (let v = 0; v < 4; v++) notes += `<i style="position:absolute;left:${8 + bar * 10.5}%;width:${9.6}%;top:${30 + (r(bar + v * 3) + v * 4) * 1.6}%;height:1.4%;background:${["#ff8a1f", "#ffb15c", "#f4efe6", "#d6cfc2"][v]};border-radius:2px"></i>`; return doc(F, `${base}body{background:#1b1a18;color:${C.paper}}
  .g{position:absolute;left:8%;right:8%;top:28%;bottom:22%;background:repeating-linear-gradient(#232220 0 ${s * 0.016}px,#1e1d1b ${s * 0.016}px ${s * 0.032}px)}
  .t{position:absolute;left:8%;top:7%;font:500 ${s * 0.024}px 'IBM Plex Mono';letter-spacing:.08em;color:#b9b2a6}
  h1{position:absolute;left:8%;top:11%;margin:0;font:${s * 0.11}px/1 'Anton';text-transform:uppercase}
  .d{position:absolute;left:8%;bottom:8%;font:500 ${s * 0.026}px 'IBM Plex Mono';color:#b9b2a6}`, `<div class="t">THEO MARSH · MIDI</div><h1>Garage chords</h1><div class="g"></div>${notes}<div class="d">60 MIDI files · every key · Live, Logic, FL</div>`) }

const plain = (k, t, d, bg, fg) => doc(F, `${base}body{background:${bg};color:${fg}}.c{position:absolute;inset:0;padding:8%;display:flex;flex-direction:column}
  .k{font:500 24px 'IBM Plex Mono';letter-spacing:.08em;text-transform:uppercase;opacity:.8}h1{margin:auto 0 20px;font:118px/0.9 'Anton';text-transform:uppercase}p{font-size:28px;line-height:1.4;margin:0;max-width:88%}`, `<div class="c"><div class="k">${k}</div><h1>${t}</h1><p>${d}</p></div>`)

export async function draw(ROOT) {
  const A = join(ROOT, "theme-packages/materia/templates/linkbio/assets")
  const P = join(ROOT, "scripts/theme-templates/products/linkbio")
  const photo = join(ROOT, "theme-packages/materia/templates/soundpacks/assets/soundpacks-producer.webp")

  /* Real photograph, two crops: the wide picture at the top and the round one. */
  await sharp(photo).extract({ left: 0, top: 250, width: 1000, height: 666 }).modulate({ saturation: 0.9 }).webp({ quality: 84 }).toFile(join(A, "linkbio-portrait.webp"))
  await sharp(photo).extract({ left: 120, top: 440, width: 560, height: 560 }).resize(400, 400).webp({ quality: 86 }).toFile(join(A, "linkbio-avatar.webp"))

  await render(kirkgate(1200), { width: 1200, height: 1200, out: join(A, "linkbio-kirkgate.webp"), fonts: ["40px Anton"] })
  await render(drums(1200), { width: 1200, height: 1200, out: join(A, "linkbio-drums.webp") })
  const sleeve = `data:image/png;base64,${(await sharp(join(A, "linkbio-kirkgate.webp")).resize(800).png().toBuffer()).toString("base64")}`
  await render(vinyl(1200, 1200, sleeve), { width: 1200, height: 1200, out: join(A, "linkbio-vinyl.webp") })

  /* Name and mark. */
  await render(doc(F, `body{background:transparent;display:flex;align-items:center;padding:0 6px}b{font:112px/1 'Anton';color:${C.paper};letter-spacing:.01em;text-transform:uppercase}`, `<b>Theo Marsh</b>`), { width: 700, height: 150, out: join(A, "linkbio-logo.webp"), quality: 95, transparent: true })
  await render(doc(F, `body{background:transparent;display:grid;place-items:center}div{width:480px;height:480px;border-radius:50%;background:${C.sodium};display:grid;place-items:center;font:230px/1 'Anton';color:${C.ink}}`, `<div>TM</div>`), { width: 512, height: 512, out: join(A, "linkbio-mark.webp"), quality: 95, transparent: true })

  /* Sample products and post pictures, 4:5. */
  const wrap = async (fn, out) => { const img = `data:image/png;base64,${(await sharp(fn).resize(900).png().toBuffer()).toString("base64")}`; await render(doc(F, "body{background:#e9e4da}img{position:absolute;left:0;top:112px;width:900px;height:900px}", `<img src="${img}">`), { width: 900, height: 1125, out }) }
  await wrap(join(A, "linkbio-drums.webp"), join(P, "linkbio-drums.webp"))
  await render(drums(900).replace("Drums Vol. 2", "Drums Vol. 2 · inside"), { width: 900, height: 1125, out: join(P, "linkbio-drums-inside.webp") })
  await wrap(join(A, "linkbio-vinyl.webp"), join(P, "linkbio-vinyl.webp"))
  await wrap(join(A, "linkbio-kirkgate.webp"), join(P, "linkbio-vinyl-sleeve.webp"))
  await render(chords(900), { width: 900, height: 1125, out: join(P, "linkbio-chords.webp") })
  await render(chords(900).replace("Garage chords", "60 progressions"), { width: 900, height: 1125, out: join(P, "linkbio-chords-roll.webp") })
  await render(plain("Mixing and mastering", "One track,<br>mixed", "Send stems. A mix and a master back within 7 days, two rounds of changes.", C.sodium, C.ink), { width: 900, height: 1125, out: join(P, "linkbio-mixing.webp") })
  await render(plain("How it works", "Stems in,<br>WAV out", "24 bit stems from bar 1, a reference track, notes. Back in 7 days.", "#1b1a18", C.paper), { width: 900, height: 1125, out: join(P, "linkbio-mixing-how.webp") })
  await render(plain("Download", "Kirkgate<br>b/w Low Tide", "Two tracks, WAV and MP3, with the extended mixes.", "#0f0e0d", C.sodium), { width: 900, height: 1125, out: join(P, "linkbio-download.webp") })
  await wrap(join(A, "linkbio-kirkgate.webp"), join(P, "linkbio-download-sleeve.webp"))
  await render(kirkgate(1500).replace("Kirk<br>gate", "Kirkgate"), { width: 1500, height: 1000, out: join(P, "linkbio-post-field.webp") })
  await render(drums(1500), { width: 1500, height: 1000, out: join(P, "linkbio-post-path.webp") })
  await render(chords(1500), { width: 1500, height: 1000, out: join(P, "linkbio-post-look.webp") })
}
