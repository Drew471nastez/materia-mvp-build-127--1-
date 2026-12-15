/**
 * ===========================================================================
 *  ROUND 92: A PUBLISHED WEBSITE'S PAGE WAITS FOR EACH READ ONLY ONCE
 * ===========================================================================
 * Two waits a live page of an imported theme made in a row that it can make
 * side by side, with nothing it draws changed:
 *
 *   - the website's languages, rates, translations and the products shown in
 *     their own words (lib/markets/compat.ts localizeCompatSite)
 *   - a release's theme files that are late, and the rows read after them
 *     (lib/website-builder/compat-site.ts): the late read is no longer let go
 *     when the rows are asked, and whichever answers first is drawn
 *
 * STORELIB_SITE_SPEED_OFF=1 puts both back as they were before round 92.
 */

/** The kill switch for round 92's reads. */
export function siteSpeedOff(env: Record<string, string | undefined> = process.env): boolean {
  return env.STORELIB_SITE_SPEED_OFF === "1"
}

/**
 * A theme's files from whichever of two reads answers first with files: the
 * release's (`late`, already past its own wait; null when it could not be
 * read) or the rows' (`rows`, which throws when it fails).
 *
 * A release read with no files leaves the rows to answer. The rows' failure
 * is thrown as soon as it comes: the release's read, still under way then,
 * is not waited for past the rows' own bound, so a page never waits longer
 * than it did before.
 */
export function firstFiles<F>(late: Promise<F | null>, rows: Promise<F>): Promise<F> {
  return new Promise<F>((resolve, reject) => {
    late.then(
      (files) => {
        if (files) resolve(files)
      },
      () => {},
    )
    /* A promise settles once: whichever of these comes first is the answer. */
    rows.then(resolve, reject)
  })
}
