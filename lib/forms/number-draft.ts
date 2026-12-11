/**
 * A WHOLE NUMBER BEING TYPED (round 89). The availability editor's numbers
 * (length, break, notice, days ahead) put their default back the moment the
 * field was empty, so clearing "30" to type "45" showed "30" again under the
 * cursor. Now what is typed stays as typed: a number in range is saved as it
 * is typed, anything else waits, and leaving the field settles it (empty is
 * the value it had, out of range is the nearest end).
 */

/** The number to save now, or null while the text is not one in range yet. */
export function draftNumber(text: string, min: number, max: number): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= min && n <= max ? n : null
}

/** The number the field ends with when it is left. */
export function settleNumber(text: string, min: number, max: number, fallback: number): number {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return fallback
  return Math.min(max, Math.max(min, Number(t)))
}
