import { build } from "esbuild"
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { resolve } from "node:path"
import puppeteer from "puppeteer-core"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { pathToFileURL } from "node:url"

const work = resolve(".physical-seller-probe")
mkdirSync(work, { recursive: true })
let browser
let server
try {
  writeFileSync(`${work}/auth.mjs`, `export const READ = {read:true}; export const shopCaller = async (...args) => { globalThis.__callerArgs = args; return globalThis.__caller }; export const physicalJson=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}})`)
  writeFileSync(`${work}/flag.mjs`, 'export const isPhysicalCommerceEnabled=async()=>globalThis.__enabled')
  writeFileSync(`${work}/next.mjs`, 'export const NextResponse=Response')
  await build({ entryPoints: ["app/api/store/physical-status/route.ts"], bundle:true, platform:"node", format:"esm", outfile:`${work}/route.mjs`, alias:{"@/lib/physical/auth":`${work}/auth.mjs`,"@/lib/platform/physical-commerce":`${work}/flag.mjs`,"next/server":`${work}/next.mjs`} })
  const {GET} = await import(pathToFileURL(`${work}/route.mjs`))
  globalThis.__enabled = false
  assert.deepEqual(await (await GET()).json(), {hasPhysicalProducts:false})
  globalThis.__enabled = true
  for (const status of [401,403,503]) {
    globalThis.__caller = new Response(null,{status})
    assert.equal((await GET()).status,status)
  }
  /* Round 37: a store that has started shipping counts too (a fulfilment choice, a zone, a location with an address); only every read failing is a 503. */
  const TABLES = ["products", "commerce_settings", "shipping_zones", "inventory_locations"]
  for (const [rows, failing, status, exists] of [
    [{}, [], 200, false],
    [{ products: [{ id: "draft" }] }, [], 200, true],
    [{ commerce_settings: [{ creator_id: "acting-store" }] }, [], 200, true],
    [{ shipping_zones: [{ id: "z" }] }, [], 200, true],
    [{ inventory_locations: [{ id: "home" }] }, [], 200, true],
    [{ shipping_zones: [{ id: "z" }] }, ["products"], 200, true],
    [{}, TABLES, 503, undefined],
  ]) {
    const seen = {}
    globalThis.__caller = { creatorId: "acting-store", db: { from(table) {
      assert.ok(TABLES.includes(table), table)
      const filters = (seen[table] = [])
      const query = { select() { return this }, eq(k, v) { filters.push(["eq", k, v]); return this }, not(k, op, v) { filters.push(["not", k, op, v]); return this },
        async limit(n) { assert.equal(n, 1); return failing.includes(table) ? { data: null, error: { message: "unavailable" } } : { data: rows[table] ?? [], error: null } } }
      return query
    } } }
    const response = await GET()
    assert.equal(response.status, status)
    assert.equal(response.headers.get("Cache-Control"), "no-store")
    for (const t of TABLES) assert.deepEqual(seen[t][0], ["eq", "creator_id", "acting-store"], t)
    assert.deepEqual(seen.products, [["eq", "creator_id", "acting-store"], ["eq", "type", "physical"]])
    assert.deepEqual(seen.inventory_locations[1], ["not", "address_line1", "is", null])
    if (status === 200) assert.equal((await response.json()).hasPhysicalProducts, exists)
  }
  assert.deepEqual(globalThis.__callerArgs,[["products","settings","store"],{read:true}])
  console.log("PASS route: store scope, drafts, empty store, feature off, auth denials, database failure, private response")
  writeFileSync(`${work}/navigation.js`, 'export const useSearchParams = () => new URLSearchParams(); export const usePathname = () => "/app"; export const useRouter = () => ({push(){},prefetch(){}})')
  writeFileSync(`${work}/link.jsx`, 'import React from "react"; export default function Link({href,children,...rest}){return <a href={href} {...rest}>{children}</a>}; export const useLinkStatus=()=>({pending:false})')
  await build({ entryPoints: ["scripts/render-physical-seller-probe.tsx"], bundle: true, outfile: `${work}/probe.js`, format: "iife", jsx: "automatic", alias: { "@": process.cwd(), "next/navigation": `${work}/navigation.js`, "next/link": `${work}/link.jsx` }, define: { "process.env.NODE_ENV": '"production"' } })
  writeFileSync(`${work}/index.html`, '<!doctype html><meta charset="utf-8"><div id="root"></div><link rel="stylesheet" href="style.css"><script src="probe.js"></script>')
  writeFileSync(`${work}/style.css`, readFileSync(".next-css/globals.css"))
  server = createServer((req, res) => {
    const name = new URL(req.url, "http://localhost").pathname.split("/").pop() || "index.html"
    if (!["index.html", "style.css", "probe.js"].includes(name)) { res.writeHead(404).end(); return }
    res.setHeader("Content-Type", name.endsWith("css") ? "text/css" : name.endsWith("js") ? "text/javascript" : "text/html")
    res.end(readFileSync(`${work}/${name}`))
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  for (const [query, expected] of [["physical=0", "false"], ["physical=1", "true"], ["physical=1&enabled=0", "false"], ["error=1", "false"]]) {
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${query}`)
    await page.waitForSelector("#seller")
    await new Promise((r) => setTimeout(r, 300))
    assert.equal(await page.$eval("#seller", (el) => el.dataset.physical), expected, query)
    if (query.includes("enabled=0")) assert.equal(await page.evaluate(() => document.body.dataset.calls), undefined)
    else assert.equal(await page.evaluate(() => document.body.dataset.calls), "1", "one shared request")
    await page.hover("[data-nav-scroll-frame]")
    await page.waitForSelector("[data-nav-thumb][data-scrollable]")
    const gap = await page.evaluate(() => {
      const nav = document.querySelector(".sidebar-nav")
      const thumb = document.querySelector("[data-nav-thumb]").getBoundingClientRect()
      const row = nav.querySelector("a").getBoundingClientRect()
      return thumb.left - row.right
    })
    assert.ok(gap >= 0, `thumb hit area must not overlap row: ${gap}`)
    await page.screenshot({ path: `${process.env.SHOTS_DIR || "/tmp"}/physical-seller-${expected}-${query.includes("error") ? "error" : query.includes("enabled") ? "off" : "normal"}.png` })
    console.log(`PASS ${query}: physical=${expected}, scrollbar gap=${gap}px`)
    await page.close()
  }
} finally {
  await browser?.close()
  await new Promise((resolve) => server ? server.close(resolve) : resolve())
  rmSync(work, { recursive: true, force: true })
}
