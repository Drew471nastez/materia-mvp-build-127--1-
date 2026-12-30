/**
 * ROUND 37: THE ADDRESS A STORE SHIPS FROM, SET AND KEPT
 *
 * Someone could not set their shipping address. Over the journey harness
 * (tests/_journey: the real routes on an in-memory PostgREST with the SQL's
 * keys), each way an address typed in Shipping and delivery was lost or
 * refused:
 *
 *   quick setup   "Ships from" was written only when the location had no
 *                 street, while the card offered it whenever the street OR
 *                 the city was missing; and only to the default location,
 *                 while the card showed the first location when there was
 *                 no default. Either way the typed address went nowhere.
 *   country       a business address in another country was saved under the
 *                 store's country; a state typed as "California" is kept as CA.
 *   names         a second location saved with no name typed was called
 *                 "Home" like the first, and refused as a duplicate name.
 *
 * Run: node scripts/run-push-tests.mjs (in STRICT_SUITES)
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { Journey, type Person } from "./_journey/harness"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 900)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

async function main() {
  const j = await Journey.start()
  const store = async (email: string, slug: string, country: string): Promise<{ person: Person; creatorId: string }> => {
    const person = await j.signUp(email)
    /*
      The session under its `__Host-` name, as a browser holds it now: the old name is no longer read after
      LEGACY_SESSION_CUTOFF_MS (lib/supabase/host-session.ts), and the harness still writes the old one.
    */
    for (const [name, value] of [...person.cookies]) {
      if (name.startsWith("sb-")) {
        person.cookies.delete(name)
        person.cookies.set(`__Host-${name}`, value)
      }
    }
    await j.call("POST /api/onboarding/finalize", { as: person, body: { role: "creator", creatorSlug: slug } })
    const creatorId = j.rows("creators").find((c) => c.username === slug || c.slug === slug)?.id ?? j.rows("creators")[j.rows("creators").length - 1].id
    await j.call("PUT /api/store/settings", { as: person, body: { storeName: slug, defaultCountry: country } })
    await j.call("POST /api/physical/onboarding", { as: person, body: { model: "self" } })
    return { person, creatorId: creatorId as string }
  }
  const locationsOf = (creatorId: string) => j.rows("inventory_locations").filter((l) => l.creator_id === creatorId)
  const settingsOf = (creatorId: string) => j.rows("commerce_settings").find((s) => s.creator_id === creatorId)
  const setup = (country: string, shipFrom: Record<string, unknown>) => ({ country, home: { priceCents: 500, minDays: 2, maxDays: 4 }, abroad: null, shipFrom })

  section("1. Quick setup: a location with a street but no city")
  const ro = await store("ana-shipfrom@example.com", "ana-shipfrom", "RO")
  const roLoc = locationsOf(ro.creatorId)[0]
  check("onboarding made one location, the default", !!roLoc && settingsOf(ro.creatorId)?.default_location_id === roLoc.id, { roLoc, s: settingsOf(ro.creatorId) })
  roLoc.address_line1 = "Strada"
  roLoc.city = null
  const half = await j.call("POST /api/physical/shipping/quick-setup", { as: ro.person, body: setup("RO", { addressLine1: "Strada Florilor 3", city: "Cluj-Napoca", postalCode: "400001" }) })
  const roAfter = locationsOf(ro.creatorId)[0]
  check("the address the card offered is saved", half.status === 200 && roAfter.address_line1 === "Strada Florilor 3" && roAfter.city === "Cluj-Napoca" && roAfter.postal_code === "400001" && roAfter.country === "RO", { status: half.status, json: half.json?.error, roAfter })
  const again = await j.call("POST /api/physical/shipping/quick-setup", { as: ro.person, body: setup("RO", { addressLine1: "Other 9", city: "Iasi" }) })
  check("  and once whole, a second press never replaces it", again.status === 200 && locationsOf(ro.creatorId)[0].address_line1 === "Strada Florilor 3")

  section("2. Quick setup: no default location")
  const de = await store("cy-shipfrom@example.com", "cy-shipfrom", "DE")
  settingsOf(de.creatorId)!.default_location_id = null
  const deMade = await j.call("POST /api/physical/shipping/quick-setup", { as: de.person, body: setup("DE", { addressLine1: "Hauptstrasse 5", city: "Berlin", postalCode: "10115" }) })
  const deLoc = locationsOf(de.creatorId)
  check("the address lands on the store's location", deMade.status === 200 && deLoc.length === 1 && deLoc[0].address_line1 === "Hauptstrasse 5" && deLoc[0].city === "Berlin", { status: deMade.status, deLoc })
  check("  which is now the default", settingsOf(de.creatorId)?.default_location_id === deLoc[0]?.id, settingsOf(de.creatorId))

  section("3. Quick setup: the address's own country, a state by its code")
  const us = await store("bo-shipfrom@example.com", "bo-shipfrom", "US")
  const usMade = await j.call("POST /api/physical/shipping/quick-setup", { as: us.person, body: setup("US", { addressLine1: "1 Market St", city: "San Francisco", region: "California", postalCode: "94105" }) })
  const usLoc = locationsOf(us.creatorId)[0]
  check("California is kept as CA, which labels need", usMade.status === 200 && usLoc?.region === "CA" && usLoc.country === "US", { status: usMade.status, usLoc })
  const ie = await store("di-shipfrom@example.com", "di-shipfrom", "IE")
  const ieMade = await j.call("POST /api/physical/shipping/quick-setup", { as: ie.person, body: setup("IE", { addressLine1: "10 Downing St", city: "London", postalCode: "SW1A 2AA", country: "GB" }) })
  const ieLoc = locationsOf(ie.creatorId)[0]
  check("a business address in the UK is saved in the UK", ieMade.status === 200 && ieLoc?.country === "GB" && ieLoc.city === "London", { status: ieMade.status, ieLoc })
  const fr = await store("ed-shipfrom@example.com", "ed-shipfrom", "FR")
  await j.call("POST /api/physical/shipping/quick-setup", { as: fr.person, body: setup("FR", { addressLine1: "1 rue X", city: "Paris", country: "ZZ" }) })
  check("  a country that is not one falls back to the store's", locationsOf(fr.creatorId)[0]?.country === "FR", locationsOf(fr.creatorId)[0])

  section("4. Locations: a second one with no name typed")
  const second = await j.call("POST /api/physical/locations", { as: ro.person, body: { name: "", kind: "home", country: "RO", addressLine1: "Bulevardul Eroilor 1", city: "Brasov" } })
  check("saved, not refused as a duplicate name", second.status === 200 && second.json?.location?.name === "Home 2" && second.json.location.city === "Brasov", { status: second.status, json: second.json })
  const third = await j.call("POST /api/physical/locations", { as: ro.person, body: { kind: "home", country: "RO", addressLine1: "Strada 2", city: "Sibiu" } })
  check("  and a third is Home 3", third.status === 200 && third.json?.location?.name === "Home 3", third.json)
  const typed = await j.call("POST /api/physical/locations", { as: ro.person, body: { name: "home", kind: "home", country: "RO" } })
  check("a name the person typed that is taken is still refused, and says why", typed.status === 400 && /already have a location with that name/.test(typed.json?.error ?? ""), typed.json)
  const secondId = second.json?.location?.id as string
  const rename = await j.call(`PATCH /api/physical/locations/${secondId}`, { as: ro.person, body: { name: "Home", kind: "home", country: "RO", addressLine1: "Bulevardul Eroilor 1", city: "Brasov" } })
  check("an edit renamed onto another location's name says why", rename.status === 400 && /already have a location with that name/.test(rename.json?.error ?? ""), { status: rename.status, json: rename.json })
  const edit = await j.call(`PATCH /api/physical/locations/${secondId}`, { as: ro.person, body: { name: "", kind: "home", country: "RO", addressLine1: "Bulevardul Eroilor 2", city: "Brasov", region: "BV", postalCode: "500001" } })
  check("an edit with the name left empty saves the address", edit.status === 200 && edit.json?.location?.addressLine1 === "Bulevardul Eroilor 2" && edit.json.location.postalCode === "500001" && edit.json.location.name !== "Home", { status: edit.status, json: edit.json })

  section("5. The card and the form")
  const src = readFileSync("components/physical/shipping-settings.tsx", "utf8")
  const quick = src.slice(src.indexOf("function QuickSetup("), src.indexOf("function ShippingSummary("))
  check("Quick setup shows the location the server writes: the default, else the first in use", /defaultLocationId\) \?\? data\.locations\.find\(\(l\) => l\.active\) \?\? null/.test(quick) && !/data\.locations\[0\]/.test(quick))
  check("Quick setup asks for the state where the country has one", /fromFormat\.region/.test(quick) && /autoComplete="address-level1"/.test(quick))
  const form = src.slice(src.indexOf("function LocationForm("), src.indexOf("/* ── Packages"))
  check("the location form finds a state however it was written", /regionCode\(f\.country, f\.region\)/.test(form))

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (j.serverErrors.length) console.log("server errors:", JSON.stringify(j.serverErrors).slice(0, 900))
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
