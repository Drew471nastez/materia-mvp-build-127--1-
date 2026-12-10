/**
 * ===========================================================================
 *  A PASSWORD RESET SIGNS EVERY OTHER DEVICE OUT, EVEN IF THE TAB CLOSES
 * ===========================================================================
 * Round 87. The reset page changed the password and showed "Password reset
 * successfully. Redirecting to login...", and only three seconds later, in
 * a timer, signed the account out everywhere (signOut scope "global"). A
 * person who closed the tab on the success screen, which is what a success
 * screen invites, never reached that line: every other session, the one
 * somebody who took the account is using included, stayed signed in with
 * a refresh token that kept working. Supabase does not end other sessions
 * when a password changes; that call is the only thing that does.
 *
 * Now the sign out everywhere is made right after the password changes and
 * before the success screen, bounded so a slow Auth never holds it; the
 * three seconds only wait to move on to the login.
 */
import { readFileSync } from "node:fs"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: string) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label + (detail ? ` (${detail})` : "")); console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ""}`) }
}

const page = readFileSync("app/(storelib)/(auth)/reset-password/page.tsx", "utf8")
const start = page.indexOf("const handleSubmit = async")
const end = page.indexOf("const handleOpenInApp")
const submit = start >= 0 && end > start ? page.slice(start, end) : ""

console.log("\nThe reset form's submit")
check("the submit handler is found", submit.length > 0)
const update = submit.indexOf("supabase.auth.updateUser(")
const everywhere = submit.indexOf('signOut({ scope: "global" })')
const success = submit.indexOf('setPhase("success")')
const timer = submit.indexOf("setTimeout(")
check("the password is changed first", update >= 0 && update < everywhere, `update ${update}, signOut ${everywhere}`)
check("every device is signed out before the success screen shows", everywhere >= 0 && success >= 0 && everywhere < success, `signOut ${everywhere}, success ${success}`)
check("  not in the timer a closed tab never runs", timer < 0 || everywhere < timer, `signOut ${everywhere}, timer ${timer}`)
check("  and a slow Auth never holds the screen", /Promise\.race\(\[\s*supabase\.auth\.signOut\(\{ scope: "global" \}\)/.test(submit))
check("the login still opens after the pause", /setTimeout\([\s\S]*withCarry\("\/login", carry\)/.test(submit) && /withCarry\("\/welcome", carry\)/.test(submit))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`)
  process.exit(1)
}
