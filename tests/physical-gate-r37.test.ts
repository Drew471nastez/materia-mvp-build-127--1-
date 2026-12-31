/**
 * ROUND 37, "I CAN'T SET MY SHIPPING ADDRESS" FROM /app.
 *
 * Since round 92 Settings showed Shipping and Locations only to a store with a
 * physical product. A seller adding their first one is sent to Settings by
 * "Set where you ship from" (components/physical/product-cards), the Home
 * checklist and the readiness notices, before any physical product is saved:
 * the link landed on Profile and the address had nowhere to go.
 */
import { readFileSync } from "node:fs"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 600)}`}`)
}
const src = (p: string) => readFileSync(p, "utf8")

const settings = src("components/app/settings-form-new.tsx")
const hook = src("components/physical/use-physical-seller.ts")
const status = src("app/api/store/physical-status/route.ts")

console.log("\nThe links that send a seller to Shipping and Locations")
{
  const linkers: [string, RegExp][] = [
    ["components/physical/product-cards.tsx", /tab=shipping&section=locations/],
    ["lib/home/physical-setup.ts", /tab=(shipping|locations)/],
    ["lib/physical/readiness.ts", /tab=(shipping|locations)/],
  ]
  for (const [file, link] of linkers) check(`${file} still links there`, link.test(src(file)))
}

console.log("\nSettings opens a section the link names")
{
  check("a link naming Shipping or Locations counts while physical selling is on",
    /const linkedCommerce = physicalPlatform && !!addressTab && COMMERCE_TABS\.has\(addressTab\)/.test(settings))
  check("  and the sections stay for as long as Settings is open",
    /const \[commerceAsked, setCommerceAsked\] = useState\(linkedCommerce\)/.test(settings) && /if \(linkedCommerce\) setCommerceAsked\(true\)/.test(settings))
  check("  the store's own answer still opens them, and the platform switch still closes them",
    /const physicalCommerce = physicalStatus === true \|\| linkedCommerce \|\| \(physicalPlatform && commerceAsked\)/.test(settings))
  check("  the address is read before the first frame, so the section opens rather than Profile",
    settings.indexOf("const linkedCommerce") > 0 && settings.indexOf("const linkedCommerce") < settings.indexOf("const allowed = (tab"))
  check("a link does not wait for the store check when it already counts",
    /physicalStatus === undefined && !physicalCommerce\) return/.test(settings))
  check("a store with no physical side still sees Refunds, not Returns, and no Shipping",
    /!COMMERCE_TABS\.has\(tab\.id\) \|\| physicalCommerce/.test(settings) && /tab\.id === "returns" && !physicalCommerce/.test(settings))
}

console.log("\nThe store check settles")
{
  check("a failed check with nothing known is no, not a wait forever", /return error \? false : undefined/.test(hook))
  check("the last answer stands while the next page's is read", /keepPreviousData: true/.test(hook))
  check("platform switch off is still no", /if \(!enabled\) return false/.test(hook))
}

console.log("\nA store that has started shipping counts, product or not")
{
  check("a physical product, drafts included", /from\("products"\)\.select\("id"\)\.eq\("creator_id", id\)\.eq\("type", "physical"\)/.test(status))
  check("a way of fulfilling chosen", /from\("commerce_settings"\)[^\n]*\.not\("fulfillment_model", "is", null\)/.test(status))
  check("a shipping zone", /from\("shipping_zones"\)\.select\("id"\)\.eq\("creator_id", id\)/.test(status))
  check("a location with an address (an empty default location made by opening the editor does not count)",
    /from\("inventory_locations"\)[^\n]*\.not\("address_line1", "is", null\)/.test(status))
  check("the reads run at once", /await Promise\.all\(\[/.test(status))
  check("only a store where every read failed is a 503", /reads\.every\(\(r\) => r\.error\)/.test(status) && /, 503\)/.test(status))
  check("the answer keeps its name for every reader", /hasPhysicalProducts: yes/.test(status))
  check("still off when physical selling is off for Storelib", /if \(!\(await isPhysicalCommerceEnabled\(\)\)\) return physicalJson\(\{ hasPhysicalProducts: false \}\)/.test(status))
}

console.log("\nEditing a location keeps what the form does not send")
{
  const route = src("app/api/physical/locations/[id]/route.ts")
  check("holds stock and its place in line are kept unless sent", /if \(!\("holdsInventory" in body\)\) delete row\.holds_inventory/.test(route) && /if \(!\("priority" in body\)\) delete row\.priority/.test(route) && /\.update\(row\)/.test(route))
  const form = src("components/physical/shipping-settings.tsx")
  check("  (the form still sends neither)", !/holdsInventory:/.test(form.slice(form.indexOf("function LocationForm"), form.indexOf("function LocationForm") + 3000)))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
