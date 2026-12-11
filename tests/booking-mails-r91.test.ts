/**
 * ===========================================================================
 *  ROUND 91: A VISITOR'S BOOKING EMAILS, IN THE STORE'S LANGUAGE AND ZONE
 * ===========================================================================
 * Run through the real job runner (lib/forms/delivery-server.ts runFormJobs)
 * against the journey's database and Mailgun, so what is checked is the
 * email that left.
 *
 * 1. THE ZONE. A booking whose visitor's browser gave no zone was written in
 *    UTC: "Tuesday 15 December 2026 at 15:00 UTC" for a 10:00 call booked on
 *    a New York form. It now falls back to the booking form's own zone.
 *
 * 2. THE LANGUAGE. Confirmed, request received, moved, cancelled and not
 *    available were English whatever the store's website is written in. They
 *    are now in the store's language, as its order emails are: its own
 *    approved translations, then Storelib's curated words
 *    (lib/checkout-text/dict/booking.ts), then English. An English store's
 *    emails read exactly as before.
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"
import { createAdminClient } from "../lib/supabase/admin"
import { runFormJobs } from "../lib/forms/delivery-server"
import { announceBooking, type AnnounceDeps } from "../lib/bookings/announce"
import { emailSentences, emailWordsIn } from "../lib/markets/checkout-words"
import { CORE_DICTIONARIES } from "../lib/checkout-text/dict/core"
import ro from "../lib/checkout-text/dict/ro"
import { BOOKING_WORDS } from "../lib/checkout-text/dict/booking"
import { readFileSync } from "node:fs"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label); console.log(`  FAIL  ${label}${detail !== undefined ? ` ${JSON.stringify(detail)?.slice(0, 600)}` : ""}`) }
}

const STARTS = "2026-12-15T15:00:00.000Z"
const ENDS = "2026-12-15T15:30:00.000Z"
let n = 0

async function booked(j: Journey, opts: { lang?: string; provider: "booking_confirmed" | "booking_declined" | "visitor_email"; status: string; visitorZone: string | null; formZone: string }) {
  n++
  const owner = await j.signUp(`host${n}@example.com`, { name: "Ana Host" })
  const creator = j.db.insert("creators", { user_id: owner.id, slug: `host${n}`, headline: "Ana Host" }, {})[0]
  if (opts.lang) j.db.insert("store_localization", { creator_id: creator.id, default_language: opts.lang, languages: [], markets: [] }, {})
  const form = j.db.insert("native_forms", { owner_id: owner.id, title: "Intro call", published: { booking: { timezone: opts.formZone } } }, {})[0]
  const visitor = `visitor${n}@example.com`
  const submission = j.db.insert("form_submissions", { owner_id: owner.id, form_id: form.id, form_title: "Intro call", form_revision: 1, answers: [], contact_name: "Vera", contact_email: visitor, status: "new", source_kind: "page", submitted_at: new Date().toISOString() }, {})[0]
  j.db.insert("form_bookings", { owner_id: owner.id, form_id: form.id, submission_id: submission.id, starts_at: STARTS, ends_at: ENDS, status: opts.status, visitor_timezone: opts.visitorZone, location: { kind: "video", value: "https://meet.example.com/abc" }, reschedule_count: 0 }, {})
  const job = j.db.insert("form_integration_jobs", { owner_id: owner.id, form_id: form.id, submission_id: submission.id, provider: opts.provider, state: "ready", attempts: 0, next_attempt_at: new Date(Date.now() - 60_000).toISOString(), locked_until: null }, {})[0]
  await runFormJobs(createAdminClient() as never, { ids: [job.id] })
  return j.net.to(visitor)[0] ?? null
}

async function zone(j: Journey) {
  console.log("\n1. No zone from the visitor's browser: the booking form's own zone, not UTC")
  const confirmed = await booked(j, { provider: "booking_confirmed", status: "confirmed", visitorZone: null, formZone: "America/New_York" })
  check("the confirmation was sent", !!confirmed)
  check("it says 10:00 in New York, not 15:00 UTC", !!confirmed && /10:00/.test(confirmed.subject) && !/15:00/.test(confirmed.subject) && !/UTC/.test(confirmed.text), confirmed?.subject)
  const declined = await booked(j, { provider: "booking_declined", status: "declined", visitorZone: null, formZone: "America/New_York" })
  check("a declined request too", !!declined && /10:00/.test(declined.text) && !/15:00/.test(declined.text), declined?.text?.slice(0, 300))
  const own = await booked(j, { provider: "booking_confirmed", status: "confirmed", visitorZone: "Europe/Bucharest", formZone: "America/New_York" })
  check("a visitor's own zone still wins (17:00 in Bucharest)", !!own && /17:00/.test(own.subject), own?.subject)
}

async function language(j: Journey) {
  console.log("\n2. In the store's language")
  const de = await booked(j, { lang: "de", provider: "booking_confirmed", status: "confirmed", visitorZone: "Europe/Berlin", formZone: "Europe/Berlin" })
  check("a German store's confirmation is German", !!de && de.subject.startsWith("Bestätigt: Intro call") && /Deine Buchung ist bestätigt/.test(de.html) && /Ändern oder absagen/.test(de.html), de?.subject)
  check("  its date is written in German (Dienstag, Dezember)", !!de && /Dienstag/.test(de.subject) && /Dezember/.test(de.subject), de?.subject)
  check("  no English sentence of it is left", !!de && !/Your booking|Change or cancel|Add to Google Calendar|Join the call|The attached file/.test(de.text), de?.text?.slice(0, 400))
  const fr = await booked(j, { lang: "fr", provider: "visitor_email", status: "pending", visitorZone: "Europe/Paris", formZone: "Europe/Paris" })
  check("a French store's request received is French", !!fr && fr.subject === "Demande reçue : Intro call" && /Votre demande est bien reçue/.test(fr.html), fr?.subject)
  const es = await booked(j, { lang: "es", provider: "booking_declined", status: "declined", visitorZone: "Europe/Madrid", formZone: "Europe/Madrid" })
  check("a Spanish store's not available is Spanish", !!es && es.subject === "No disponible: Intro call" && /Esa hora no está disponible/.test(es.html), es?.subject)
  const en = await booked(j, { provider: "booking_confirmed", status: "confirmed", visitorZone: "Europe/London", formZone: "Europe/London" })
  check("an English store's reads as before", !!en && /^Confirmed: Intro call, Tuesday,? 15 December 2026 at 15:00 GMT$/.test(en.subject) && /Your booking is confirmed/.test(en.html), en?.subject)

  /* Moved and cancelled go through lib/bookings/announce.ts. */
  const mails: { subject: string; text: string }[] = []
  const deps: AnnounceDeps = {
    origin: "https://storelib.com",
    notify: async () => undefined,
    email: async (m) => (mails.push({ subject: m.subject, text: m.text }), { success: true }),
    sync: async () => undefined,
    identity: async () => ({ fromName: "Ana Host", sellerEmail: null, replyTo: null }),
    manageUrl: () => "https://storelib.com/b/x",
    language: async () => ({ lang: "pl", words: emailWordsIn("pl", null) }),
  }
  const ctx = { booking: { id: "b1", owner_id: "o1", starts_at: STARTS, ends_at: ENDS, status: "confirmed", visitor_timezone: null, location: null, reschedule_count: 1 }, formTitle: "Intro call", contact: { name: "Vera", email: "v@example.com", phone: null }, answers: [], settings: { timezone: "Europe/Warsaw" } }
  await announceBooking(deps, ctx as never, "moved", "owner")
  check("a moved booking for a Polish store is Polish, in Warsaw time", mails[0]?.subject.startsWith("Nowy termin: Intro call") && /16:00/.test(mails[0].subject), mails[0]?.subject)
  check("the live senders read the store's language", /language: async \(ownerId\)/.test(readFileSync("lib/bookings/announce-server.ts", "utf8")) && /emailLanguageFor\(id\.creatorId, null\)/.test(readFileSync("lib/bookings/announce-server.ts", "utf8")))
}

function catalogue() {
  console.log("\n3. Every booking sentence has its words in every curated language")
  const booking = emailSentences().filter((s) => Object.keys(BOOKING_WORDS.de).includes(s))
  check("the booking sentences are lines of Translate › Order emails", booking.length === 34, booking.length)
  for (const [lang, dict] of [["ro", ro] as const, ...Object.entries(CORE_DICTIONARIES)]) {
    const missing = booking.filter((s) => !dict[s])
    check(`${lang}: all ${booking.length}`, missing.length === 0, missing.slice(0, 4))
  }
}

async function main() {
  const j = await Journey.start()
  await zone(j)
  await language(j)
  catalogue()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
