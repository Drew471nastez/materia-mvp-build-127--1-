/**
 * ROUND 37, "I CAN'T SET MY SHIPPING ADDRESS" AT CHECKOUT
 *
 *   pay waits      the Storelib checkout's Pay stayed grey with no word when
 *                  one field was empty (most often the state, which Safari's
 *                  autofill leaves alone); it now names that field
 *   eircode        lib/address/format has Ireland's Eircode optional; the
 *                  form and the server asked for it anyway, so an Irish
 *                  buyer without theirs could not pay
 *   no postcode    "0" or "N/A" in an optional postal code (Hong Kong, the
 *                  Emirates) was refused; it is dropped instead
 *   carrier zones  a zone priced by Shippo or EasyPost said "Shipping isn't
 *                  available to United States" before the postal code was
 *                  typed; it now asks for the address. A country with no
 *                  postal codes is asked of the carrier with its city
 *   saved state    a signed in buyer's saved "California" shows as the
 *                  state chosen on the website checkout's select
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fakeDb } from "./_fake-db"
import { readAddress } from "@/lib/physical/address"
import { addressFormat } from "@/lib/address/format"
import { regionCode } from "@/lib/physical/regions"
import { priceCheckout, quoteCheckout } from "@/lib/physical/checkout-pricing-server"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 700)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

const SHOP = "37370000-0000-4000-8000-000000000001"
const MUG = "37370000-0000-4000-8000-0000000000a1"
const MUG_V = "37370000-0000-4000-8000-0000000000b1"

function shop(rates: Record<string, unknown>[]) {
  const rate = (r: Record<string, unknown>) => ({ creator_id: SHOP, active: true, position: 0, tiers: [], min_value: null, max_value: null, free_over_cents: null, min_days: null, max_days: null, price_cents: 0, ...r })
  return fakeDb({
    products: [{ id: MUG, creator_id: SHOP, title: "Mug", slug: "mug", type: "physical", status: "published", price_cents: 2000, thumbnail_url: null, requires_shipping: true, weight_grams: 400, taxable: true, track_inventory: false, continue_selling: false, fulfillment_location_id: null, fulfillment_method: "self", shipping_profile_id: null }],
    product_variants: [{ id: MUG_V, product_id: MUG, name: "Default", price_cents: 2000, weight_grams: 400, track_inventory: false, inventory_policy: "deny", requires_shipping: true, taxable: true, active: true, fulfillment_location_id: null, fulfillment_method: null }],
    commerce_settings: [{ creator_id: SHOP, unit_system: "metric", tax_mode: "none" }],
    inventory_locations: [],
    inventory_levels: [],
    shipping_profiles: [{ id: "general", creator_id: SHOP, name: "General", is_default: true, created_at: "2026-01-01" }],
    shipping_zones: [
      { id: "z-us", creator_id: SHOP, profile_id: "general", name: "United States", countries: ["US"], regions: [], rest_of_world: false },
      { id: "z-hk", creator_id: SHOP, profile_id: "general", name: "Hong Kong", countries: ["HK"], regions: [], rest_of_world: false },
      { id: "z-fr", creator_id: SHOP, profile_id: "general", name: "France", countries: ["FR"], regions: [], rest_of_world: false },
    ],
    shipping_rates: rates.map(rate),
    shipping_packages: [],
  })
}

type Priced = Extract<Awaited<ReturnType<typeof priceCheckout>>, { ok: true }>
async function quote(db: ReturnType<typeof shop>, address: { country: string; region?: string | null; postalCode?: string | null; city?: string | null }) {
  const priced = await priceCheckout(db as never, { items: [{ productId: MUG, variantId: MUG_V, quantity: 1 }], shopId: SHOP })
  if (priced.ok === false) throw new Error(`priced: ${priced.error}`)
  return quoteCheckout(db as never, priced as Priced, { country: address.country, region: address.region ?? null, postalCode: address.postalCode ?? null, city: address.city ?? null })
}

async function main() {
  section("1. The server reads the address by the country's own rules")
  const base = { name: "Aoife Byrne", line1: "1 Main Street", city: "Galway" }
  const ie = readAddress({ ...base, country: "IE" })
  check("Ireland without an Eircode is a delivery address", ie.ok === true, ie)
  check("  and the form labels it optional, from the same rule", addressFormat("IE").postal.required === false && addressFormat("IE").postal.label === "Eircode")
  const ieCode = readAddress({ ...base, country: "IE", postalCode: "h91 x2y3" })
  check("  an Eircode given is kept, in capitals", ieCode.ok === true && ieCode.address.postalCode === "H91 X2Y3", ieCode)
  const hk = readAddress({ name: "Wing Chan", line1: "8 Finance Street", city: "Central", country: "HK", postalCode: "N/A" })
  check("Hong Kong with \"N/A\" in the optional postal code: taken, without one", hk.ok === true && hk.address.postalCode === null, hk)
  const ae = readAddress({ name: "Sara Ali", line1: "Villa 4", city: "Dubai", region: "Dubai", country: "AE", postalCode: "0" })
  check("the Emirates with \"0\": taken, without one", ae.ok === true && ae.address.postalCode === null, ae)
  const usBad = readAddress({ name: "Pat Lee", line1: "1 Market St", city: "San Francisco", region: "CA", country: "US", postalCode: "1" })
  check("a code the US needs is still checked", usBad.ok === false && usBad.field === "postalCode", usBad)
  const usNone = readAddress({ name: "Pat Lee", line1: "1 Market St", city: "San Francisco", region: "CA", country: "US" })
  check("  and still asked for", usNone.ok === false && usNone.field === "postalCode", usNone)
  const usNoState = readAddress({ name: "Pat Lee", line1: "1 Market St", city: "San Francisco", country: "US", postalCode: "94105" })
  check("the state is still asked for where the post needs it", usNoState.ok === false && usNoState.field === "region", usNoState)
  const gb = readAddress({ name: "Sam Hart", line1: "10 Downing St", city: "London", country: "GB", postalCode: "sw1a 2aa" })
  check("a UK postcode passes as typed", gb.ok === true, gb)

  section("2. A zone priced by the carrier asks for the address, never says it isn't available")
  const carrier = shop([
    { id: "c-us", zone_id: "z-us", name: "USPS Priority", kind: "carrier", carrier: "shippo", service_code: null },
    { id: "c-hk", zone_id: "z-hk", name: "Courier", kind: "carrier", carrier: "shippo", service_code: null },
    { id: "f-fr", zone_id: "z-fr", name: "Standard", kind: "flat", price_cents: 900 },
  ])
  const early = await quote(carrier, { country: "US", region: "CA" })
  check("United States, no ZIP code yet: asked for, flagged needsAddress", early.quote.ok === false && (early.quote as { needsAddress?: boolean }).needsAddress === true && /Enter your address/.test((early.quote as { error: string }).error), early.quote)
  const noCity = await quote(carrier, { country: "US", region: "CA", postalCode: "94105" })
  check("  ZIP code in, no city yet: still asked for", noCity.quote.ok === false && (noCity.quote as { needsAddress?: boolean }).needsAddress === true, noCity.quote)
  const full = await quote(carrier, { country: "US", region: "CA", postalCode: "94105", city: "San Francisco" })
  check("  the whole address and still no carrier price: the shop's own words, not needsAddress", full.quote.ok === false && !(full.quote as { needsAddress?: boolean }).needsAddress, full.quote)
  const hkEarly = await quote(carrier, { country: "HK" })
  check("Hong Kong, no city yet: asked for", hkEarly.quote.ok === false && (hkEarly.quote as { needsAddress?: boolean }).needsAddress === true, hkEarly.quote)
  const hkCity = await quote(carrier, { country: "HK", city: "Central" })
  check("  with its city, no postal code asked for (the post has none)", hkCity.quote.ok === false && !(hkCity.quote as { needsAddress?: boolean }).needsAddress, hkCity.quote)
  const fr = await quote(carrier, { country: "FR" })
  check("a flat rate zone prices at once, with nothing typed", fr.quote.ok === true && fr.option?.priceCents === 900, fr.quote)
  const flatOnly = shop([{ id: "f-us", zone_id: "z-us", name: "Standard", kind: "flat", price_cents: 500 }])
  const nowhere = await quote(flatOnly, { country: "HK" })
  check("no zone at all for the country: not available, as before", nowhere.quote.ok === false && !(nowhere.quote as { needsAddress?: boolean }).needsAddress, nowhere.quote)

  const rates = read("lib/integrations/shipping/checkout-rates-server.ts")
  check("the carrier is asked without a postal code where the country has none", /!input\.destination\.postalCode && addressFormat\(input\.destination\.country\)\.postal\.required/.test(rates))
  check("both quote answers carry needsAddress", /needsAddress: q\.quote\.needsAddress === true/.test(read("app/api/physical/checkout/quote/route.ts")) && /needsAddress: \(q\.quote as \{ needsAddress\?: boolean \}\)\.needsAddress === true/.test(read("lib/checkout/site-quote-server.ts")))
  check("an imported theme's estimator asks for the zip", /needsAddress\b[^\n]*!address\.zip\) return \{ ok: false, field: "zip", message: "can't be blank" \}/.test(read("lib/storelib-theme/compat/cart-pricing-server.ts")))

  section("3. The pages")
  const physical = read("app/(storelib)/checkout/physical/physical-checkout.tsx")
  check("Storelib checkout: Pay names the field it waits for", /const missingHint =/.test(physical) && /region: `Choose your \$\{regionWord\} to continue\.`/.test(physical) && /missingHint \? `\$\{missingHint\} ` : ""/.test(physical))
  check("  every field the form can wait on has words", ["email", "country", "name", "company", "line1", "line2", "city", "region", "phone", "postalCode"].every((k) => new RegExp(`\\b${k}: [\`"]`).test(physical.slice(physical.indexOf("const missingHint"), physical.indexOf("const canPay")))))
  check("  the postal code is required by the country's own rule", /addressFormat\(address\.country\)\.postal\.required && !address\.postalCode\.trim\(\)\) return "postalCode"/.test(physical) && !/postalCodeRequired/.test(physical))
  check("  a carrier zone reads as a question, not a refusal", /quote\.delivery\.needsAddress \? \(/.test(physical) && /data-needs-address=""/.test(physical))
  const site = read("app/(storelib)/checkout/site/site-checkout.tsx")
  check("website checkout: the same postal rule and the same question", /addressFormat\(address\.country\)\.postal\.required && !address\.postalCode\.trim\(\)\) return missing\("postal"/.test(site) && /data-needs-address=""/.test(site) && !/postalCodeRequired/.test(site))
  check("  a saved state written out is the select's code", /regionCode\(country, region\) \?\? region/.test(site) && regionCode("US", "California") === "CA" && regionCode("CA", "Québec") === "QC" && regionCode("US", "CA") === "CA")
  check("  the new sentence is in Translate › Checkout's list", /"Enter your address to see delivery options\."/.test(read("lib/markets/checkout-words.generated.ts")))

  /* Address quotes ask again as the buyer types; a shared phone network must not run them out, and they no longer spend the code tries. */
  for (const p of ["app/api/physical/checkout/quote/route.ts", "app/api/checkout/site/route.ts"]) {
    const route = read(p)
    check(`${p}: quotes count in their own bucket, 400 per 10 minutes`, /bucket: "checkout-quote", subjects: \[addressSubject\(request\)\], windows: \[\{ limit: 400, seconds: 600 \}\]/.test(route) && !/bucket: "coupon", subjects: \[addressSubject\(request\)\], windows: \[\{ limit: 120/.test(route))
  }
  check("  a wrong code at the Storelib checkout still counts as a code try", /bucket: "coupon", subjects: \[addressSubject\(request\)\], windows: LIMITS\.coupon/.test(read("app/api/physical/checkout/quote/route.ts")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
