/**
 * ROUND 37: WHERE A STORE SHIPS FROM, AS THE FORMS IN /app SEND IT
 *
 * A seller could not set their shipping address. scripts/check-ship-from-r37.mjs
 * drives the real forms in a browser; this keeps what it found fixed, over the
 * journey harness (the real routes on an in-memory PostgREST):
 *
 *   state name   a browser's autofill types "New York" before it picks United
 *                States; the location kept "New York" where labels and tax
 *                read "NY". The route now keeps a listed state as its code,
 *                as Quick setup already did, and the form converts it when
 *                the country changes (regionFor).
 *   no state     a US, Canadian or Japanese address saved with its State,
 *                Province or Prefecture left empty went through without a
 *                word, and its first label was refused later. The form now
 *                says what is missing and sends nothing.
 *   prefecture   Tokyo typed before Japan was picked was emptied.
 *   default      Store details › Where orders ship from, two locations and
 *                no default: the list showed the first, Save never appeared,
 *                and the first could not be made the default.
 *   business     the business address's state is a list where the country
 *                has one, kept as its code.
 *
 * Run: node scripts/run-push-tests.mjs (in STRICT_SUITES)
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { Journey, type Person } from "./_journey/harness"
import { regionFor } from "@/lib/physical/regions"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 900)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)

async function main() {
  section("1. The state when the country changes (regionFor)")
  check("New York typed, then United States: NY", regionFor("", "US", "New York") === "NY")
  check("Ontario typed, then Canada: ON", regionFor("", "CA", "Ontario") === "ON")
  check("Tokyo typed, then Japan: kept", regionFor("", "JP", "Tokyo") === "Tokyo")
  check("Co. Dublin typed, then Ireland: kept", regionFor("", "IE", "Co. Dublin") === "Co. Dublin")
  check("NY, then Canada: emptied (not a province)", regionFor("US", "CA", "NY") === "")
  check("NY, then Japan: emptied (a state is not a prefecture)", regionFor("US", "JP", "NY") === "")
  check("a name that is no state, then United States: emptied", regionFor("", "US", "Nowhere") === "")

  section("2. The routes keep a listed state as its code")
  const j = await Journey.start()
  const store = async (email: string, slug: string, country: string): Promise<{ person: Person; creatorId: string }> => {
    const person = await j.signUp(email)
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
  const us = await store("shipfrom-ui-us@example.com", "shipfrom-ui-us", "US")
  const added = await j.call("POST /api/physical/locations", { as: us.person, body: { name: "Brooklyn", kind: "home", country: "US", addressLine1: "350 Fifth Avenue", city: "New York", region: "New York", postalCode: "10118" } })
  check("POST: New York is kept as NY", added.status === 200 && added.json?.location?.region === "NY", { status: added.status, json: added.json })
  const id = added.json?.location?.id as string
  const moved = await j.call(`PATCH /api/physical/locations/${id}`, { as: us.person, body: { name: "Toronto", kind: "home", country: "CA", addressLine1: "290 Bremner Blvd", city: "Toronto", region: "ontario", postalCode: "M5V 3L9" } })
  check("PATCH: ontario is kept as ON", moved.status === 200 && moved.json?.location?.region === "ON", { status: moved.status, json: moved.json })
  const jp = await j.call("POST /api/physical/locations", { as: us.person, body: { name: "Tokyo", kind: "home", country: "JP", addressLine1: "1-1 Chiyoda", city: "Chiyoda-ku", region: "Tokyo", postalCode: "100-0001" } })
  check("a prefecture is kept as typed", jp.status === 200 && jp.json?.location?.region === "Tokyo", jp.json)
  const ie = await j.call("POST /api/physical/locations", { as: us.person, body: { name: "Dublin", kind: "home", country: "IE", addressLine1: "12 Merrion Square", city: "Dublin", region: "Co. Dublin" } })
  check("Ireland with no Eircode is saved", ie.status === 200 && ie.json?.location?.postalCode === null && ie.json.location.region === "Co. Dublin", ie.json)
  const odd = await j.call("POST /api/physical/locations", { as: us.person, body: { name: "Odd", kind: "home", country: "US", addressLine1: "1 Main St", city: "Springfield", region: "Springfield County" } })
  check("a state the list does not know is kept as typed, not lost", odd.status === 200 && odd.json?.location?.region === "Springfield County", odd.json)
  check("no server errors", j.serverErrors.length === 0, j.serverErrors)

  section("3. The forms")
  const ship = readFileSync("components/physical/shipping-settings.tsx", "utf8")
  const form = ship.slice(ship.indexOf("function LocationForm("), ship.indexOf("/* ── Packages"))
  check("the country change keeps the state through regionFor", /set\(\{ country: v, region: regionFor\(f\.country, v, f\.region\) \}\)/.test(form))
  check("a street without its required state or postal code is not sent", /format\.region\?\.required/.test(form) && /format\.postal\.required/.test(form) && /if \(missing\.length\) return tt\("Add the \{field\} to finish the address\."/.test(form))
  check("  only for a place of the store's own", /const missing = !partner && f\.addressLine1\.trim\(\)/.test(form))
  const details = readFileSync("components/app/settings/store-details-panel.tsx", "utf8")
  const orders = details.slice(details.indexOf("function OrdersFrom("))
  check("Where orders ship from starts on the location it shows", /const shown = value && locations\?\.some\(\(l\) => l\.id === value\) \? value : first/.test(orders) && /useState\(shown\)/.test(orders))
  const business = details.slice(details.indexOf("function Business("), details.indexOf("function OrdersFrom("))
  check("the business address's state is a list where the country has one", /regionsOf\(b\.country\)\.length \?/.test(business) && /regionFor\(x\.country, v, x\.region\)/.test(business))

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
