/** Shelf Ready (vslhigh): the video's first slide, the twelve week plan, a line sheet, the pricing worksheet, the logo and the mark. */
import { join } from "node:path"
import { render, doc } from "./render.mjs"

const F = ["Libre+Caslon+Text:ital,wght@0,400;0,700;1,400", "Hanken+Grotesk:wght@400;500;600;700;800", "IBM+Plex+Mono:wght@400;500"]
const C = { paper: "#f6f2ea", ink: "#1c1b18", green: "#24493a", red: "#d9502f", hi: "#ffe066", line: "#d9d2c3", mute: "#6b665c" }
const base = `body{background:${C.paper};color:${C.ink};font-family:'Hanken Grotesk',sans-serif}.serif{font-family:'Libre Caslon Text',serif}.mono{font-family:'IBM Plex Mono',monospace}`

export async function draw(ROOT) {
  const A = join(ROOT, "theme-packages/materia/templates/vslhigh/assets")
  const P = join(ROOT, "scripts/theme-templates/products/vslhigh")

  /* The video's cover: slide four of the talk, as a slide deck shows it. */
  const slide = (w, h) => doc(F, `${base}
    .s{position:absolute;inset:0;background:#fffdf8;padding:${h * 0.075}px ${w * 0.06}px;display:grid;grid-template-columns:1.08fr .92fr;gap:${w * 0.05}px}
    .top{position:absolute;left:${w * 0.06}px;right:${w * 0.06}px;top:${h * 0.05}px;display:flex;justify-content:space-between;font-size:${h * 0.02}px;letter-spacing:.14em;text-transform:uppercase;color:${C.mute};font-weight:600}
    .l{align-self:center;padding-top:${h * 0.03}px}
    h1{font-family:'Libre Caslon Text',serif;font-weight:400;font-size:${h * 0.095}px;line-height:1.04;letter-spacing:-.015em;margin:0}
    h1 em{font-style:normal;background:linear-gradient(transparent 58%,${C.hi} 58%,${C.hi} 92%,transparent 92%)}
    p{font-size:${h * 0.031}px;line-height:1.45;color:#3d3a34;margin:${h * 0.04}px 0 0;max-width:92%}
    .r{align-self:center;border-left:1px solid ${C.line};padding-left:${w * 0.04}px}
    .ct{font-size:${h * 0.022}px;font-weight:700;letter-spacing:.02em;margin-bottom:${h * 0.035}px}
    .row{margin-bottom:${h * 0.034}px}.lab{display:flex;justify-content:space-between;font-size:${h * 0.022}px;margin-bottom:${h * 0.011}px;color:#3d3a34}
    .lab b{font-family:'IBM Plex Mono',monospace;font-weight:500;color:${C.ink}}
    .bar{height:${h * 0.034}px;background:#ebe5d8}.bar i{display:block;height:100%;background:${C.ink}}.bar i.g{background:${C.green}}
    .src{font-size:${h * 0.018}px;color:${C.mute};margin-top:${h * 0.02}px;line-height:1.4}
    .foot{position:absolute;left:${w * 0.06}px;right:${w * 0.06}px;bottom:${h * 0.05}px;display:flex;justify-content:space-between;font-size:${h * 0.02}px;color:${C.mute}}`,
    `<div class="s"><div class="top"><span>Shelf Ready</span><span>04 / 31</span></div>
    <div class="l"><h1>200 cold emails.<br><em>3 stockists.</em></h1><p>What the brands who reached 25 shops sent instead, and why the line sheet went in the first email.</p></div>
    <div class="r"><div class="ct">Replies per 100 emails to independent shops</div>
      <div class="row"><div class="lab"><span>"We'd love to be stocked" + website link</span><b>2</b></div><div class="bar"><i style="width:8%"></i></div></div>
      <div class="row"><div class="lab"><span>Same email + line sheet PDF</span><b>6</b></div><div class="bar"><i style="width:24%"></i></div></div>
      <div class="row"><div class="lab"><span>A note about their shop + line sheet</span><b>11</b></div><div class="bar"><i style="width:44%"></i></div></div>
      <div class="row"><div class="lab"><span>Note + line sheet + free sample box offer</span><b>19</b></div><div class="bar"><i class="g" style="width:76%"></i></div></div>
      <div class="src">Outreach logs from 23 brands in the 2025 intakes, 4,180 emails.</div></div>
    </div>`)
  await render(slide(1600, 900), { width: 1600, height: 900, out: join(A, "vslhigh-poster.webp"), fonts: ["400 40px 'Libre Caslon Text'"] })

  /* The twelve weeks on one printed sheet. */
  const weeks = [
    ["Wholesale prices", "Margins worked out per product", 1, 2],
    ["Line sheet", "Designed, priced, sent for review", 2, 3],
    ["Target list", "150 named shops, one line on each", 3, 4],
    ["Sample boxes", "20 boxes to the best fits", 4, 6],
    ["Outreach rounds", "3 rounds, 50 shops each", 5, 9],
    ["Follow ups", "Day 4 and day 11, written for you", 6, 10],
    ["First orders", "Invoices, packing, payment terms", 7, 12],
    ["Reorders", "The six week check in", 10, 12],
    ["Trade show plan", "Which show, if any, and the budget", 11, 12],
  ]
  const plan = (w, h) => doc(F, `${base}
    body{background:#e9e3d6}
    .sh{position:absolute;left:${w * 0.07}px;right:${w * 0.07}px;top:${h * 0.06}px;bottom:${h * 0.06}px;background:#fffdf8;box-shadow:0 1px 0 #d5cdbc,0 30px 60px -30px rgba(40,30,10,.35);padding:${w * 0.065}px ${w * 0.06}px;transform:rotate(-.6deg)}
    .k{font-size:${w * 0.017}px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;color:${C.green}}
    h2{font-family:'Libre Caslon Text',serif;font-weight:400;font-size:${w * 0.058}px;margin:${w * 0.014}px 0 ${w * 0.01}px;letter-spacing:-.01em}
    .sub{font-size:${w * 0.019}px;color:${C.mute};margin-bottom:${w * 0.045}px}
    .g{display:grid;grid-template-columns:${w * 0.33}px repeat(12,1fr);font-size:${w * 0.0155}px}
    .wk{font-family:'IBM Plex Mono',monospace;color:${C.mute};text-align:center;padding-bottom:${w * 0.012}px;border-bottom:1px solid ${C.ink}}
    .nm{padding:${w * 0.016}px 0;border-bottom:1px solid ${C.line}}.nm b{display:block;font-size:${w * 0.02}px;font-weight:600}.nm span{color:${C.mute}}
    .c{border-bottom:1px solid ${C.line};border-left:1px dashed #e7e1d3;position:relative}
    .b{position:absolute;z-index:1;top:32%;bottom:32%;background:${C.green};border-radius:2px}
    .b.r{background:${C.red}}
    .ft{margin-top:${w * 0.04}px;display:flex;justify-content:space-between;font-size:${w * 0.016}px;color:${C.mute}}
    .hand{font-family:'Libre Caslon Text',serif;font-style:italic;color:${C.red}}`,
    `<div class="sh"><div class="k">Shelf Ready · Spring intake</div><h2>The twelve weeks</h2><div class="sub">Three hours a week from you. One call every Tuesday at 4pm UK time.</div>
    <div class="g"><div class="wk" style="text-align:left">&nbsp;</div>${Array.from({ length: 12 }, (_, i) => `<div class="wk">${i + 1}</div>`).join("")}
    ${weeks.map(([n, s, a, b], i) => `<div class="nm"><b>${n}</b><span>${s}</span></div>${Array.from({ length: 12 }, (_, k) => `<div class="c">${k + 1 === a ? `<i class="b${i === 6 ? " r" : ""}" style="left:6%;width:calc(${(b - a + 1) * 100}% - 12%)"></i>` : ""}</div>`).join("")}`).join("")}
    </div><div class="ft"><span>Week 7 is when most first orders land.</span><span class="hand">Average at week 12: 27 shops</span></div></div>`)
  await render(plan(1080, 1350), { width: 1080, height: 1350, out: join(A, "vslhigh-board.webp") })

  /* A line sheet, the thing every shop buyer asks for first. */
  const prods = [
    ["Fig Leaf", "Candle, 220 g", "FA-01", "$14.00", "$28", "#7b8a5c"],
    ["Smoke & Cedar", "Candle, 220 g", "FA-02", "$14.00", "$28", "#5a4a3c"],
    ["Sea Salt", "Candle, 220 g", "FA-03", "$14.00", "$28", "#9fb3b5"],
    ["Fig Leaf", "Travel tin, 100 g", "FA-11", "$7.50", "$15", "#7b8a5c"],
    ["Matches", "Box of 40", "FA-20", "$4.00", "$8", "#c9573a"],
    ["Refill", "Wax for 2 jars", "FA-30", "$10.00", "$20", "#d9cfb9"],
  ]
  const jar = (c, tin) => tin
    ? `<div style="width:62%;height:30%;margin:auto;position:absolute;inset:0;top:30%;border-radius:50%/18%;background:linear-gradient(90deg,#9c9890,#e4e1da 40%,#a9a59d);box-shadow:0 16px 18px -14px rgba(0,0,0,.5)"><div style="position:absolute;left:18%;right:18%;top:28%;height:36%;background:${c};border-radius:2px"></div></div>`
    : `<div style="width:46%;height:58%;margin:auto;position:absolute;inset:0;top:14%;border-radius:8px 8px 10px 10px;background:linear-gradient(90deg,rgba(255,255,255,.25),rgba(255,255,255,.05) 40%,rgba(0,0,0,.12)),${c};box-shadow:0 18px 20px -16px rgba(0,0,0,.55)"><div style="position:absolute;left:12%;right:12%;top:34%;height:34%;background:#f7f3ea;border-radius:2px;display:grid;place-items:center;font:700 6.5px 'Hanken Grotesk';letter-spacing:.12em;white-space:nowrap;color:#333">FERN&nbsp;&amp;&nbsp;ASH</div><div style="position:absolute;left:44%;top:-9%;width:12%;height:12%;background:#222;border-radius:1px"></div></div>`
  const matches = `<div style="position:absolute;left:24%;right:24%;top:30%;bottom:30%;background:#c9573a;border-radius:2px;box-shadow:0 16px 18px -14px rgba(0,0,0,.5);transform:rotate(-8deg)"><div style="position:absolute;left:0;right:0;bottom:0;height:16%;background:#4a3a32"></div><div style="position:absolute;left:14%;right:14%;top:22%;height:36%;background:#f7f3ea;display:grid;place-items:center;font:700 6.5px 'Hanken Grotesk';letter-spacing:.12em;color:#333">MATCHES</div></div>`
  const sheet = (w, h) => doc(F, `${base}
    body{background:#ddd6c8}
    .p{position:absolute;inset:${h * 0.06}px ${w * 0.05}px;background:#fffdf8;box-shadow:0 30px 60px -32px rgba(40,30,10,.45);display:grid;grid-template-columns:1fr 1fr}
    .pg{padding:${h * 0.06}px ${w * 0.035}px;position:relative}.pg+.pg{border-left:1px solid #ece6d9}
    .hd{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid ${C.ink};padding-bottom:${h * 0.016}px;margin-bottom:${h * 0.03}px}
    .hd b{font-family:'Libre Caslon Text',serif;font-size:${h * 0.034}px;font-weight:700;letter-spacing:.02em}.hd span{font-size:${h * 0.016}px;color:${C.mute};letter-spacing:.12em;text-transform:uppercase}
    .gr{display:grid;grid-template-columns:repeat(3,1fr);gap:${h * 0.03}px ${w * 0.016}px}
    .im{aspect-ratio:1;background:#f1ece2;position:relative}
    .nm{font-size:${h * 0.018}px;font-weight:700;margin-top:${h * 0.012}px}.ds{font-size:${h * 0.0145}px;color:${C.mute};white-space:nowrap}
    .pr{display:flex;justify-content:space-between;font-family:'IBM Plex Mono',monospace;font-size:${h * 0.015}px;margin-top:${h * 0.008}px;border-top:1px solid #ece6d9;padding-top:${h * 0.006}px}
    .tm{font-size:${h * 0.017}px;line-height:1.7}.tm dt{font-weight:700;margin-top:${h * 0.018}px}.tm dd{margin:0;color:#3d3a34}
    .ord{margin-top:${h * 0.03}px;border:1px solid ${C.ink};padding:${h * 0.02}px;font-size:${h * 0.016}px;line-height:1.6}`,
    `<div class="p"><div class="pg"><div class="hd"><b>FERN &amp; ASH</b><span>Wholesale 2027</span></div><div class="gr">
    ${prods.map(([n, d, sku, ws, rrp, c], i) => `<div><div class="im">${i === 4 ? matches : jar(c, i === 3)}</div><div class="nm">${n}</div><div class="ds">${d} · ${sku}</div><div class="pr"><span>WS ${ws}</span><span>RRP ${rrp}</span></div></div>`).join("")}
    </div></div><div class="pg"><div class="hd"><b>Terms</b><span>Page 2 of 2</span></div><dl class="tm">
    <dt>Opening order</dt><dd>$250 minimum, any mix of products</dd><dt>Reorders</dt><dd>$150 minimum. Case packs of 6 candles or 12 tins</dd>
    <dt>Payment</dt><dd>Card on the first order. Net 30 from the second</dd><dt>Lead time</dt><dd>Ships in 5 working days, poured in small batches in Leeds</dd>
    <dt>Testers</dt><dd>One free tester jar per scent with each opening order</dd><dt>Exclusivity</dt><dd>No other stockist within 1 mile of you</dd></dl>
    <div class="ord">Order by email: <b>trade@fernandash.co</b><br>or on Faire, where new shops get $100 off a first order</div></div></div>`)
  await render(sheet(1400, 934), { width: 1400, height: 934, out: join(A, "vslhigh-map.webp") })

  /* The free download: the wholesale pricing worksheet, as it looks in a spreadsheet. */
  const rows = [["Fig Leaf candle", "4.10", "1.20", "0.90", "6.20", "14.00", "28.00", "56%"], ["Travel tin", "1.80", "0.60", "0.45", "2.85", "7.50", "15.00", "62%"], ["Matches, 40", "0.95", "0.30", "0.25", "1.50", "4.00", "8.00", "63%"], ["Refill wax", "3.40", "0.70", "0.60", "4.70", "10.00", "20.00", "53%"], ["Gift set of 3", "12.30", "2.10", "1.80", "16.20", "34.00", "68.00", "52%"]]
  const ws = (w, h) => doc(F, `${base}
    body{background:#e4e8e4}
    .win{position:absolute;inset:${h * 0.07}px ${w * 0.05}px;background:#fff;border-radius:10px;box-shadow:0 30px 60px -30px rgba(10,30,20,.45);overflow:hidden}
    .bar{height:${h * 0.065}px;background:#f3f4f2;border-bottom:1px solid #dde0dc;display:flex;align-items:center;gap:8px;padding:0 18px;font-size:${h * 0.018}px;color:#555}
    .dot{width:12px;height:12px;border-radius:50%;background:#d9dbd7}.ttl{margin-left:14px;font-weight:600;color:#222}
    table{border-collapse:collapse;width:100%;font-size:${h * 0.019}px}
    th,td{border:1px solid #e3e5e1;padding:${h * 0.016}px 14px;text-align:right;white-space:nowrap}
    th{background:#f7f8f6;font-weight:600;color:#333;font-size:${h * 0.016}px}
    td:first-child,th:first-child{text-align:left}
    .n{width:42px;color:#999;text-align:center!important;background:#f7f8f6;font-size:${h * 0.015}px}
    td.k{background:#fff7cc;font-weight:600}td.m{color:${C.green};font-weight:700}
    .note{position:absolute;right:${w * 0.05}px;bottom:${h * 0.11}px;width:${w * 0.27}px;background:${C.hi};padding:16px 18px;font-size:${h * 0.019}px;line-height:1.45;transform:rotate(1.5deg);box-shadow:0 10px 20px -12px rgba(0,0,0,.4)}`,
    `<div class="win"><div class="bar"><i class="dot"></i><i class="dot"></i><i class="dot"></i><span class="ttl">Wholesale pricing worksheet</span><span>· Shelf Ready</span></div>
    <table><tr><th class="n"></th><th>Product</th><th>Materials</th><th>Labour</th><th>Packaging</th><th>Unit cost</th><th>Wholesale</th><th>RRP</th><th>Your margin</th></tr>
    ${rows.map((r, i) => `<tr><td class="n">${i + 2}</td>${r.map((c, j) => `<td class="${j === 5 ? "k" : j === 7 ? "m" : ""}">${j > 0 && j < 7 ? "$" + c : c}</td>`).join("")}</tr>`).join("")}
    ${Array.from({ length: 5 }, (_, i) => `<tr><td class="n">${i + 7}</td>${"<td></td>".repeat(8)}</tr>`).join("")}</table></div>
    <div class="note">Wholesale at least 2x unit cost, RRP 2x wholesale. Under 50% margin, change the price or the product.</div>`)
  await render(ws(1400, 934), { width: 1400, height: 934, out: join(A, "vslhigh-notes.webp") })

  /* The name and the mark. */
  const mark = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 40 40"><rect width="40" height="40" rx="7" fill="${C.green}"/><path d="M9 14h22M9 27h22" stroke="#f6f2ea" stroke-width="2.4"/><rect x="11.5" y="7.5" width="5" height="6.5" fill="#f6f2ea"/><rect x="18.5" y="9.5" width="4" height="4.5" fill="${C.hi}"/><rect x="23.5" y="18.5" width="6" height="8.5" fill="#f6f2ea"/><rect x="12" y="21" width="4.5" height="6" fill="${C.hi}"/></svg>`
  await render(doc(F, "body{background:transparent;display:flex;align-items:center;gap:30px;padding:0 10px}b{font:700 100px 'Libre Caslon Text',serif;color:#1c1b18;letter-spacing:-.01em}", `${mark(124)}<b>Shelf Ready</b>`), { width: 880, height: 168, out: join(A, "vslhigh-logo.webp"), quality: 95, transparent: true })
  await render(doc(F, "body{background:transparent;display:grid;place-items:center}", mark(500)), { width: 512, height: 512, out: join(A, "vslhigh-mark.webp"), quality: 95, transparent: true })

  /* Sample product and post pictures: covers drawn the same way. */
  const cover = (k, t, s, bg, fg, extra = "") => doc(F, `${base}
    body{background:${bg};color:${fg}}.c{position:absolute;inset:0;padding:9% 8%;display:flex;flex-direction:column}
    .k{font-size:22px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;opacity:.8}
    h3{font-family:'Libre Caslon Text',serif;font-weight:400;font-size:74px;line-height:1.04;margin:auto 0 24px;letter-spacing:-.01em}
    p{font-size:25px;line-height:1.45;margin:0;opacity:.85;max-width:88%}${extra}`, `<div class="c"><div class="k">${k}</div><h3>${t}</h3><p>${s}</p></div>`)
  await render(cover("Shelf Ready · 12 weeks", "Into 25 shops<br>by week 12", "Line sheet, wholesale prices, 150 target shops, three outreach rounds and a call every Tuesday.", C.green, "#f6f2ea"), { width: 900, height: 1125, out: join(P, "vslhigh-build.webp") })
  await render(cover("Line sheet review", "A buyer's eyes<br>on your line sheet", "Written notes within 5 working days: prices, minimums, photos, terms and what a buyer will ask.", "#fffdf8", C.ink), { width: 900, height: 1125, out: join(P, "vslhigh-audit.webp") })
  await render(cover("Google Sheets and Excel", "Wholesale pricing<br>worksheet", "Unit cost, wholesale, RRP and margin for every product, in Google Sheets and Excel.", C.hi, C.ink), { width: 900, height: 1125, out: join(P, "vslhigh-kit.webp") })
  await render(sheet(900, 1125).replace("grid-template-columns:1fr 1fr", "grid-template-columns:1fr"), { width: 900, height: 1125, out: join(P, "vslhigh-build-map.webp") })
  await render(plan(900, 1125), { width: 900, height: 1125, out: join(P, "vslhigh-audit-notes.webp") })
  await render(ws(900, 1125), { width: 900, height: 1125, out: join(P, "vslhigh-kit-map.webp") })
  await render(slide(1500, 1000), { width: 1500, height: 1000, out: join(P, "vslhigh-post-map.webp") })
  await render(sheet(1500, 1000), { width: 1500, height: 1000, out: join(P, "vslhigh-post-board.webp") })
  await render(ws(1500, 1000), { width: 1500, height: 1000, out: join(P, "vslhigh-post-table.webp") })
}
