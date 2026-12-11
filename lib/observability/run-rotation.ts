/**
 * ===========================================================================
 *  A SCHEDULED RUN THAT CANNOT DO EVERY STORE STARTS SOMEWHERE NEW
 * ===========================================================================
 * A sweep that walks a list of stores until its time runs out serves the
 * same ones at the top every run, and never the rest (round 91: review
 * requests, physical readiness). Begun at this run's own point and gone
 * round, every store is reached within a few runs, with nothing stored.
 */

/**
 * Where in a list this run begins, as a fraction: the run's hour since
 * 1970 times the golden ratio, so the starting points of runs in a row spread
 * evenly over the list instead of bunching.
 */
export function startingPoint(now: number): number {
  const hour = Math.floor(now / 3_600_000)
  return (hour * 0.6180339887498949) % 1
}

/** The list begun at that fraction of the way through, and gone round. */
export function rotate<T>(list: T[], at: number): T[] {
  if (list.length < 2) return list
  const i = Math.min(list.length - 1, Math.max(0, Math.floor(at * list.length)))
  return [...list.slice(i), ...list.slice(0, i)]
}

