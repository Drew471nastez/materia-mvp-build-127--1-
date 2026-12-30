/**
 * ROUND 37, SAVED ADDRESSES: "someone is unable to set a shipping address".
 * A buyer's address book on a creator's website (lib/site-accounts/addresses,
 * app/api/site-account/addresses, the /account and /account/addresses
 * pages) and the seller's Edit shipping address on an order
 * (components/physical/order-panel.tsx, lib/physical/orders-server
 * updateAddress), checked across countries and as people paste and autofill.
 */
import { readFileSync } from "node:fs"
import { readAddress } from "@/lib/physical/address"
import { changeBook, cleanAddress, type SavedAddress } from "@/lib/site-accounts/addresses"
import { themeAddressPost } from "@/lib/storelib-theme/compat/site"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 900)}`}`)
}
const section = (t: string) => console.log(`\n${t}\n`)
const src = (p: string) => readFileSync(p, "utf8")

const base = { name: "Pat Buyer", line1: "1 Main Street", city: "Springfield" }

section("1. Countries: what each asks for, and nothing more")
{
  const cases: [string, Record<string, unknown>, boolean][] = [
    ["US with a state code", { ...base, country: "US", region: "CA", postalCode: "94107" }, true],
    ["US with the state written out (autofill)", { ...base, country: "US", region: "California", postalCode: "94107-1234" }, true],
    ["US without a state is refused", { ...base, country: "US", postalCode: "94107" }, false],
    ["UK postcode, no region", { ...base, country: "GB", postalCode: "sw1a 1aa" }, true],
    ["Hong Kong, no postal code", { ...base, country: "HK" }, true],
    ["UAE with its emirate, no postal code", { ...base, country: "AE", region: "Dubai" }, true],
    ["Canada with a province", { ...base, country: "CA", region: "Ontario", postalCode: "M5V 2T6" }, true],
    ["Australia with a state", { ...base, country: "AU", region: "NSW", postalCode: "2000" }, true],
    ["Japan with a prefecture", { ...base, country: "JP", region: "Tokyo", postalCode: "100-0001" }, true],
    ["Brazil with a state", { ...base, country: "BR", region: "SP", postalCode: "01310-100" }, true],
    ["Mexico with a state", { ...base, country: "MX", region: "CDMX", postalCode: "06600" }, true],
    ["India with a state", { ...base, country: "IN", region: "Delhi", postalCode: "110001" }, true],
    ["Italy, province optional", { ...base, country: "IT", postalCode: "00184" }, true],
    ["a long name and street", { name: "A".repeat(200), line1: "B".repeat(400), city: "C", country: "DE", postalCode: "10115" }, true],
  ]
  for (const [name, input, ok] of cases) {
    const r = cleanAddress(input)
    check(name, r.ok === ok, r)
  }
  const ca = cleanAddress({ ...base, country: "US", region: "california", postalCode: "94107" })
  check("  the book keeps a written out state as its code, which checkout's state list fills in", ca.ok && ca.address.region === "CA", ca)
}

section("2. Pasted and autofilled values")
{
  /* iOS Contacts wraps a copied number in U+202D ... U+202C. */
  const ios = readAddress({ ...base, country: "US", region: "TX", postalCode: "73301", phone: "\u202d+1 (512) 555\u20110100\u202c" })
  check("a phone pasted from iOS Contacts is taken, not 'Check the phone number'", ios.ok && ios.address.phone === "+15125550100", ios)
  const zw = readAddress({ ...base, line1: "\u200b1 Main Street\ufeff", country: "GB", postalCode: "SW1A 1AA", phone: "07700\u2212900123" })
  check("  invisible marks and a minus sign dash are dropped", zw.ok && zw.address.line1 === "1 Main Street" && zw.address.phone === "07700-900123", zw)
  const persian = readAddress({ ...base, name: "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645", country: "DE", postalCode: "10115" })
  check("  a joiner inside a name's own script is kept", persian.ok && persian.address.name.includes("\u200c"), persian)
  const bad = readAddress({ ...base, country: "US", region: "TX", postalCode: "73301", phone: "call me" })
  check("  a phone that is not a number is still refused", bad.ok === false && bad.field === "phone", bad)
  const empty = readAddress({ ...base, country: "US", region: "TX", postalCode: "73301", phone: "  " })
  check("  an empty optional phone is no phone", empty.ok && empty.address.phone === null, empty)
}

section("3. The book: add, edit, default")
{
  let n = 0
  const id = () => `id${++n}`
  const fields = { ...base, country: "GB", postalCode: "SW1A 1AA" }
  const first = changeBook([], { kind: "save", id: null, fields, makeDefault: false }, id)
  check("the first address is the default", first.ok && first.book.length === 1 && first.book[0].default, first)
  const book = first.ok ? first.book : ([] as SavedAddress[])
  const second = changeBook(book, { kind: "save", id: null, fields: { ...fields, line1: "2 High Street" }, makeDefault: true }, id)
  check("  a second made default takes it from the first", second.ok && second.book.filter((a) => a.default).length === 1 && second.book[1].default, second)
  const edited = changeBook(second.ok ? second.book : [], { kind: "save", id: "id1", fields: { ...fields, line1: "1a Main Street" }, makeDefault: false }, id)
  check("  editing one keeps its default flag as it was", edited.ok && edited.book[0].line1 === "1a Main Street" && !edited.book[0].default && edited.book[1].default, edited)
  const refused = changeBook(book, { kind: "save", id: null, fields: { ...fields, postalCode: "" }, makeDefault: false }, id)
  check("  a refusal names its field, for the message beside it", refused.ok === false && refused.why === "postal", refused)
}

section("4. A theme's own address form (Shopify fields)")
{
  const post = themeAddressPost("/account/addresses", { "address[first_name]": "Pat", "address[last_name]": "Buyer", "address[address1]": "1 Main Street", "address[city]": "Austin", "address[province]": "Texas", "address[zip]": "73301", "address[country]": "United States", "address[default]": "1" })
  check("names read to codes, default kept", !!post && post.kind === "address" && post.fields.country === "US" && post.makeDefault, post)
  const saved = post && post.kind === "address" ? cleanAddress({ ...post.fields, postalCode: post.fields.postal_code }) : null
  check("  and the book takes it", !!saved && saved.ok && saved.address.region === "TX", saved)
}

section("5. A refused form without script opens again where it was")
{
  const route = src("app/api/site-account/addresses/route.ts")
  const site = src("lib/storelib-theme/compat/site.ts")
  check("the route sends a refusal back with edit=address or edit=address:<id>", /editing \? `address:\$\{editing\}` : "address"/.test(route))
  check("  /account/addresses reads both, not only edit=new and edit=<id>", /edit === "address" \? "new" : edit\?\.startsWith\("address:"\) \? edit\.slice\("address:"\.length\) : edit/.test(site))
}

section("6. The seller's Edit shipping address")
{
  const panel = src("components/physical/order-panel.tsx")
  const editor = panel.slice(panel.indexOf("function AddressEditor("), panel.indexOf("export function BuyerNoteCard"))
  check("the editor is filled once as it opens, not again while open", /const wasOpen = React\.useRef\(false\)/.test(editor) && /if \(open && !wasOpen\.current\)/.test(editor) && /wasOpen\.current = open/.test(editor))
  check("  no effect refills it on every new address object", !/if \(open\) \{\s*setForm\(start\(\)\)/.test(editor))
  const server = src("lib/physical/orders-server.ts")
  const update = server.slice(server.indexOf("export async function updateAddress("), server.indexOf("export async function cancelOrder("))
  check("  a typed state is kept as its code, as checkout stores it", /regionCode\(read\.address\.country, read\.address\.region\)/.test(update))
  check("  checked as checkout checks it, in the same country", /readAddress\(input\.address/.test(update) && /Keep the same country/.test(update))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
