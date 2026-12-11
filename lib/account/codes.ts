import { randomInt, timingSafeEqual } from "node:crypto"

/**
 * One time codes for changes to an account: a new email address, deleting
 * the account.
 *
 * SIX DIGITS IS A MILLION GUESSES, and nothing counted them. A code was
 * valid for fifteen minutes and a wrong one cost nothing, so a script could
 * walk the space. Now every wrong code is counted against the code it was
 * aimed at, and after MAX_CODE_ATTEMPTS it is thrown away: a new one has to
 * be sent, and sending is rate limited on its own.
 *
 * Codes come from the operating system's random source (they came from
 * Math.random, which is not meant to be unpredictable) and are compared in
 * constant time.
 */

export const MAX_CODE_ATTEMPTS = 5

export function newCode(): string {
  return String(randomInt(100000, 1000000))
}

export function codeMatches(expected: string | null | undefined, given: string | null | undefined): boolean {
  const a = Buffer.from(String(expected ?? ""))
  const b = Buffer.from(String(given ?? "").trim())
  if (a.length === 0 || a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** What to say when a code is wrong, given how many wrong tries it has had now. */
export function wrongCodeMessage(attemptsAfterThisOne: number): string {
  const left = MAX_CODE_ATTEMPTS - attemptsAfterThisOne
  if (left <= 0) return "Too many wrong codes. Ask for a new one."
  return left === 1 ? "That code is not right. One try left." : `That code is not right. ${left} tries left.`
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type CodeDb = { from: (table: string) => any }

/**
 * ONE TRY, TAKEN BEFORE THE CODE IS COMPARED (round 90). The count used to
 * be written after the comparison, as the count read plus one, so guesses
 * sent together all read the same count, were all compared, and the right
 * one among them went through: forty at once were forty guesses, not five.
 *
 * Now the try is taken first, by a write that holds only while the count is
 * still the one read (as lib/site-accounts/codes.ts does). A guess that
 * loses that race is refused without being compared. After the last try the
 * code is thrown away. A row from before the count existed (no attempts
 * column) is compared as before.
 *
 *   right   the code matched and a try was taken for it
 *   wrong   `tries` is the count after this one
 */
export async function spendCodeTry(db: CodeDb, table: string, row: { id: string; attempts?: unknown }, matches: () => boolean): Promise<{ right: true } | { right: false; tries: number }> {
  const counted = "attempts" in row
  const tries = typeof row.attempts === "number" ? row.attempts : 0
  if (tries >= MAX_CODE_ATTEMPTS) {
    await db.from(table).delete().eq("id", row.id)
    return { right: false, tries }
  }
  if (counted) {
    const take = db.from(table).update({ attempts: tries + 1 }).eq("id", row.id)
    const { data, error } = await (row.attempts === null || row.attempts === undefined ? take.is("attempts", null) : take.eq("attempts", tries)).select("id")
    /* Another guess took this try first: this one is not compared. A failed write is not a free guess either. */
    if (error || !Array.isArray(data) || data.length !== 1) return { right: false, tries: tries + 1 }
  }
  if (matches()) return { right: true }
  if (tries + 1 >= MAX_CODE_ATTEMPTS) await db.from(table).delete().eq("id", row.id)
  return { right: false, tries: tries + 1 }
}
