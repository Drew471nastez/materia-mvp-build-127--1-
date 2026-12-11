/**
 * ===========================================================================
 *  ROUND 90: A SIX DIGIT ACCOUNT CODE GETS FIVE GUESSES, ALSO AT ONCE
 * ===========================================================================
 * The codes that change an account's email (/api/auth/verify-email-change)
 * and delete an account (/api/auth/delete-account, action "verify") counted
 * a wrong guess AFTER comparing it, by writing the count it had read plus
 * one. Guesses sent together all read the same count, were all compared,
 * and the right one among them went through: forty guesses at once were
 * forty guesses, not five. Neither route has a limit of its own besides.
 *
 * A try is now taken before the code is compared, by a write that holds
 * only while the count is still the one read (as the website sign in codes
 * already do, lib/site-accounts/codes.ts). A guess that loses that race is
 * refused without being compared. Called here through the real route
 * handlers over the journeys' in-memory PostgREST (tests/_journey).
 */
import "./_journey/env"
import { Journey } from "./_journey/harness"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; failures.push(name); console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 700)}` : ""}`) }
}

const RIGHT = "481516"
const later = () => new Date(Date.now() + 15 * 60_000).toISOString()
/* Forty wrong guesses and the right one, all sent before any answer. */
const guesses = () => [...Array.from({ length: 40 }, (_, i) => String(100000 + i)), RIGHT]

async function main() {
  const j = await Journey.start()
  /* Accepted: the codes got past the compare, so the answer is not a wrong-code 400 or a 429.
     Changed on purpose (round 90): the journey does not run Auth, so the change itself fails and the
     route marks the code unused again; the row's verified flag no longer shows that the codes matched. */
  const accepted = (res: { status: number }) => res.status !== 400 && res.status !== 429

  /* ── Changing the account's email ──────────────────────────────────── */
  {
    const me = await j.signUp("owner-r90@example.com")
    j.rows("email_change_codes").push({ id: crypto.randomUUID(), user_id: me.id, new_email: "new-r90@example.com", code: "222222", current_email_code: RIGHT, verified: false, attempts: 0, expires_at: later(), created_at: new Date().toISOString() })
    const answers = await Promise.all(guesses().map((g) => j.call("POST /api/auth/verify-email-change", { as: me, body: { code: "222222", currentCode: g } })))
    /* The route marks the code verified once both codes matched, before it asks Auth to change the address. */
    const accepted = j.rows("email_change_codes").some((r) => r.user_id === me.id && r.verified === true)
    check("email change: forty guesses at once and the right one: the right one is not accepted", !accepted && answers.every((a) => a.status === 400), answers.map((a) => a.status))
  }
  {
    const me = await j.signUp("owner2-r90@example.com")
    j.rows("email_change_codes").push({ id: crypto.randomUUID(), user_id: me.id, new_email: "new2-r90@example.com", code: "222222", current_email_code: RIGHT, verified: false, attempts: 0, expires_at: later(), created_at: new Date().toISOString() })
    const wrong = await j.call("POST /api/auth/verify-email-change", { as: me, body: { code: "222222", currentCode: "000001" } })
    check("email change: one wrong code at a time is counted, four tries left", wrong.status === 400 && /4 tries left/.test(String(wrong.json?.error)), wrong.json)
    const right = await j.call("POST /api/auth/verify-email-change", { as: me, body: { code: "222222", currentCode: RIGHT } })
    check("email change: the right code typed after a wrong one is accepted", accepted(right), right.status)
  }
  {
    /* A code row from before the attempts column was given a value: an empty count is a count of none. */
    const me = await j.signUp("owner3-r90@example.com")
    j.rows("email_change_codes").push({ id: crypto.randomUUID(), user_id: me.id, new_email: "new3-r90@example.com", code: "222222", current_email_code: RIGHT, verified: false, attempts: null, expires_at: later(), created_at: new Date().toISOString() })
    const right = await j.call("POST /api/auth/verify-email-change", { as: me, body: { code: "222222", currentCode: RIGHT } })
    check("email change: a row with no count yet takes the right code", accepted(right), right.status)
  }

  /* ── Deleting the account ──────────────────────────────────────────── */
  {
    const me = await j.signUp("delete-r90@example.com")
    j.rows("account_delete_codes").push({ id: crypto.randomUUID(), user_id: me.id, code: RIGHT, verified: false, attempts: 0, expires_at: later(), created_at: new Date().toISOString() })
    const answers = await Promise.all(guesses().map((g) => j.call("POST /api/auth/delete-account", { as: me, body: { action: "verify", code: g } })))
    const accepted = j.rows("account_delete_codes").some((r) => r.user_id === me.id && r.verified === true)
    check("delete account: forty guesses at once and the right one: the right one is not accepted", !accepted && answers.every((a) => a.status === 400), answers.map((a) => a.status))
  }
  {
    const me = await j.signUp("delete2-r90@example.com")
    j.rows("account_delete_codes").push({ id: crypto.randomUUID(), user_id: me.id, code: RIGHT, verified: false, attempts: 0, expires_at: later(), created_at: new Date().toISOString() })
    const wrong = await j.call("POST /api/auth/delete-account", { as: me, body: { action: "verify", code: "000001" } })
    check("delete account: a wrong code is counted", wrong.status === 400 && /4 tries left/.test(String(wrong.json?.error)), wrong.json)
    const row = j.rows("account_delete_codes").find((r) => r.user_id === me.id)
    check("delete account: the count is on the code", row?.attempts === 1, row)
  }

  /*
    ── The sign up code and the device code (lib/auth/code-guard.ts) ──
    These count wrong tries in rate_limit_hits and had the same race: the
    count was read, the code compared, and the wrong one recorded after. A
    try is now recorded first and counted with the others, and a sixth is
    refused without being compared. Each guess comes from its own address,
    as a script spreading them out would, so the per address limit is not
    what stops it. A guess that got past the code check is any answer that
    is not 400 or 429 (the journey's Auth cannot finish what follows).
  */
  const fromEverywhere = (i: number) => ({ "x-forwarded-for": `198.51.100.${i + 1}` })
  {
    const me = await j.signUp("confirm-r90@example.com", { confirmed: false })
    j.rows("verification_codes").push({ id: crypto.randomUUID(), user_id: me.id, email: "confirm-r90@example.com", code: RIGHT, expires_at: later(), used_at: null, created_at: new Date(Date.now() - 1000).toISOString() })
    const answers = await Promise.all(guesses().map((g, i) => j.call("POST /api/auth/confirm-email", { as: me, body: { userId: me.id, code: g }, headers: fromEverywhere(i) })))
    const through = answers.filter((a) => a.status !== 400 && a.status !== 429)
    check("sign up code: forty guesses at once and the right one: the right one is not let through", through.length === 0, answers.map((a) => a.status))
  }
  {
    const me = await j.signUp("confirm2-r90@example.com", { confirmed: false })
    j.rows("verification_codes").push({ id: crypto.randomUUID(), user_id: me.id, email: "confirm2-r90@example.com", code: RIGHT, expires_at: later(), used_at: null, created_at: new Date(Date.now() - 1000).toISOString() })
    for (let i = 0; i < 4; i++) await j.call("POST /api/auth/confirm-email", { as: me, body: { userId: me.id, code: String(200000 + i) }, headers: fromEverywhere(i) })
    const right = await j.call("POST /api/auth/confirm-email", { as: me, body: { userId: me.id, code: RIGHT }, headers: fromEverywhere(9) })
    check("sign up code: the right code as the fifth try is still checked", right.status !== 400 && right.status !== 429, right)
  }
  {
    const orderId = crypto.randomUUID()
    j.rows("verification_codes").push({ id: crypto.randomUUID(), order_id: orderId, email: "buyer-r90@example.com", code: RIGHT, expires_at: later(), used_at: null, created_at: new Date(Date.now() - 1000).toISOString() })
    const answers = await Promise.all(guesses().map((g, i) => j.call("POST /api/security/confirm-device", { body: { orderId, code: g }, headers: fromEverywhere(i) })))
    const through = answers.filter((a) => a.status !== 400 && a.status !== 429)
    check("device code: forty guesses at once and the right one: the right one is not let through", through.length === 0, answers.map((a) => a.status))
  }
  {
    const orderId = crypto.randomUUID()
    j.rows("verification_codes").push({ id: crypto.randomUUID(), order_id: orderId, email: "buyer2-r90@example.com", code: RIGHT, expires_at: later(), used_at: null, created_at: new Date(Date.now() - 1000).toISOString() })
    for (let i = 0; i < 4; i++) await j.call("POST /api/security/confirm-device", { body: { orderId, code: String(300000 + i) }, headers: fromEverywhere(i) })
    const right = await j.call("POST /api/security/confirm-device", { body: { orderId, code: RIGHT }, headers: fromEverywhere(9) })
    check("device code: the right code as the fifth try is still checked", right.status !== 400 && right.status !== 429, right)
  }

  console.log(`\naccount-codes-r90: ${passed} passed, ${failed} failed`)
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
