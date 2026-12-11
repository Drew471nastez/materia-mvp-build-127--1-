import { platformEmail } from "@/lib/emails/layout"
import { emailLanguage, et } from "@/lib/emails/words"
import { bookingIcs, googleAddUrl, locationWords, type StoredLocation } from "./calendar-file"

/*
  THE BOOKING EMAILS (round AR), in the shared layout (lib/emails/layout).

  The visitor's: confirmed, request received, moved, cancelled. A confirmed
  or moved booking carries an .ics file (the same UID each time, so their
  calendar updates one entry) and an "Add to Google Calendar" link; a
  cancelled one carries the cancelling .ics. Each carries the signed link
  to change or cancel (lib/bookings/manage-token.ts) while the booking is
  active.

  The creator's: moved or cancelled by the visitor. A new booking is the
  existing owner email job (lib/forms/delivery-server.ts).
*/

export type VisitorMailKind = "confirmed" | "requested" | "moved" | "cancelled"

/*
  IN THE STORE'S LANGUAGE (round 91). The visitor's emails were English
  whatever the store's website is written in. Each sentence goes through
  et("…") as a buyer's order emails do (lib/emails/words.ts), so a caller
  that builds it inside inEmailLanguage gets the store's language: its own
  approved translations, then Storelib's curated words
  (lib/checkout-text/dict/booking.ts), then English. The date is written in
  that language too. The owner's emails stay in English.
*/

/** The time, in the email's language ("Montag, 3. März 2026 um 14:00 MEZ"); British English for English, as before. */
export function when(iso: string, tz: string | null | undefined): string {
  const lang = emailLanguage()
  const locale = /^en(-|$)/i.test(lang) ? "en-GB" : lang
  try {
    return new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz || "UTC", timeZoneName: "short" }).format(new Date(iso))
  } catch {
    return new Date(iso).toUTCString()
  }
}

/** Where it happens, its label and its standing sentence in the email's language; the link or address as given. */
function whereIn(location: StoredLocation | null | undefined): { label: string; text: string; url: string | null; meet: boolean } | null {
  const w = locationWords(location)
  if (!w) return null
  const label = w.label === "Video call" ? et("Video call") : w.label === "Phone call" ? et("Phone call") : w.label === "In person" ? et("In person") : w.label
  const text =
    w.text === "The Meet link is sent before the call."
      ? et("The Meet link is sent before the call.")
      : w.text === "The link is sent before the call."
        ? et("The link is sent before the call.")
        : w.text === "You will be called on the number you gave."
          ? et("You will be called on the number you gave.")
          : w.text === "The address is sent before the meeting."
            ? et("The address is sent before the meeting.")
            : w.text
  return { label, text, url: w.url, meet: w.label === "Google Meet" }
}

export interface MailBooking {
  id: string
  startsAt: string
  endsAt: string
  visitorTimezone: string | null
  ownerTimezone: string
  location: StoredLocation | null
  sequence: number
  cancelReason?: string | null
}

export interface MailParts {
  subject: string
  html: string
  text: string
  attachments: { filename: string; content: Uint8Array; contentType: string }[]
}

export function visitorBookingMail(input: {
  kind: VisitorMailKind
  title: string
  booking: MailBooking
  hostName: string
  hostEmail?: string | null
  visitorEmail: string
  manageUrl: string | null
  by?: "owner" | "visitor" | "system"
}): MailParts {
  const { kind, booking: b } = input
  /* Round 91: a visitor whose browser gave no zone reads the time in the booking form's own zone (the host's), never UTC. */
  const at = when(b.startsAt, b.visitorTimezone || b.ownerTimezone)
  const where = kind === "cancelled" ? null : whereIn(b.location)
  const vars = { title: input.title, host: input.hostName, when: at }
  const entry = {
    bookingId: b.id,
    title: et("{title} with {host}", vars),
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    location: b.location,
    organizerName: input.hostName,
    organizerEmail: input.hostEmail || null,
    attendeeEmail: input.visitorEmail,
    sequence: b.sequence,
    cancelled: kind === "cancelled",
    manageUrl: input.manageUrl || undefined,
  }
  const subject = (
    kind === "confirmed" ? et("Confirmed: {title}, {when}", vars) : kind === "requested" ? et("Request received: {title}", vars) : kind === "moved" ? et("New time: {title}, {when}", vars) : et("Cancelled: {title}", vars)
  ).slice(0, 200)
  const heading = kind === "confirmed" ? et("Your booking is confirmed") : kind === "requested" ? et("Your request is in") : kind === "moved" ? et("Your booking has a new time") : et("Your booking is cancelled")
  const paragraphs =
    kind === "confirmed"
      ? [et("{title} with {host}, {when}.", vars)]
      : kind === "requested"
        ? [et("You asked for {title} with {host}, {when}.", vars), et("{host} confirms each request. You will get an email either way.", vars)]
        : kind === "moved"
          ? [et("{title} with {host} is now {when}.", vars)]
          : [
              input.by === "visitor" ? et("{title} with {host}, {when}, is cancelled as you asked.", vars) : et("{title} with {host}, {when}, is cancelled.", vars),
              ...(input.by === "owner" && b.cancelReason ? [et("{host} wrote: {reason}", { host: input.hostName, reason: b.cancelReason })] : []),
            ]
  const facts = [
    { label: et("When"), value: at },
    ...(where ? [{ label: where.label, value: where.text }] : []),
  ]
  const calendar = kind === "confirmed" || kind === "moved"
  const joinable = !!where?.url && /^https:\/\//.test(where.url)
  const addLabel = et("Add to Google Calendar")
  const mail = platformEmail({
    subject,
    heading,
    paragraphs,
    facts: kind === "cancelled" ? null : facts,
    action: joinable && kind !== "requested" ? { label: where!.meet ? et("Join with Google Meet") : et("Join the call"), url: where!.url! } : calendar ? { label: addLabel, url: googleAddUrl(entry) } : null,
    secondary: input.manageUrl && kind !== "cancelled" ? { label: et("Change or cancel"), url: input.manageUrl } : null,
    closing: calendar && joinable ? [{ html: `<a href="${googleAddUrl(entry).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${escapeHtml(addLabel)}</a>. ${escapeHtml(et("The attached file adds it to any other calendar."))}`, text: `${addLabel}: ${googleAddUrl(entry)}` }] : calendar ? [et("The attached file adds it to Apple Calendar, Outlook or any other calendar.")] : undefined,
    fallback: false,
    sender: { kind: "store", name: input.hostName },
  })
  const attachments =
    calendar || kind === "cancelled"
      ? [{ filename: kind === "cancelled" ? "cancelled.ics" : "booking.ics", content: new TextEncoder().encode(bookingIcs(entry)), contentType: kind === "cancelled" ? "text/calendar; method=CANCEL; charset=utf-8" : "text/calendar; charset=utf-8" }]
      : []
  return { subject, html: mail.html, text: mail.text, attachments }
}

function escapeHtml(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function ownerChangeMail(input: { kind: "moved" | "cancelled"; title: string; who: string; booking: MailBooking; previousStart?: string | null; link: string }): MailParts {
  const b = input.booking
  const at = when(b.startsAt, b.ownerTimezone)
  const subject = (input.kind === "moved" ? `Booking moved: ${input.who}, ${at}` : `Booking cancelled: ${input.who}`).slice(0, 200)
  const mail = platformEmail({
    subject,
    heading: input.kind === "moved" ? `${input.who} moved their booking` : `${input.who} cancelled their booking`,
    paragraphs: [input.kind === "moved" ? `${input.title} is now ${at}.` : `${input.title}, ${at}, is cancelled and the time is free again.`],
    facts: [
      ...(input.kind === "moved" && input.previousStart ? [{ label: "Was", value: when(input.previousStart, b.ownerTimezone) }] : []),
      { label: input.kind === "moved" ? "Now" : "When", value: at },
      ...(input.kind === "cancelled" && b.cancelReason ? [{ label: "Reason", value: b.cancelReason }] : []),
    ],
    action: { label: "Open bookings", url: input.link },
    fallback: false,
  })
  return { subject, html: mail.html, text: mail.text, attachments: [] }
}
